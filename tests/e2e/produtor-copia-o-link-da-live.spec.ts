import { WEBINAR_COPY } from "../../src/lib/webinar-copy";
import { defaultOpenLink, webinarEntryPath } from "../../src/server/webinars/open-link-model";
import { limparWebinarios, seedEscolaDeTeste } from "../fixtures/escola-de-teste.mjs";
import { createLocalAdminClient, unwrap } from "../support/local-db.mjs";
import { LIVE_AO_VIVO_DE_TESTE, expect, salaFalsaDoJitsi, seedLiveAoVivoDeTeste, test, zerarHistoricoDeWebinarios } from "./fixtures";

// O Copiar link da live no topo do console (docs/30 D150; docs/31 §22; docs/18 §3), o caminho principal do pedido do
// produtor de 05/12/2026 ("no console deve ter a opção de copiar o link da live quando ela é aberta ao público"), nos
// dois navegadores: com o link aberto desligado o topo nao tem o botao; o produtor liga o link aberto no webinario
// (aqui, direto no banco, como o editor grava), abre o console de novo, clica em Copiar link da live, ve "Link copiado"
// e o que foi para a area de transferencia e o endereco do formulario (/webinarios/<slug>/entrar) no endereco do app.
// A area de transferencia do navegador e trocada por uma de mentira que guarda o texto (o WebKit do Playwright nao
// deixa ler a de verdade).

const { id, sessaoId, slug } = LIVE_AO_VIVO_DE_TESTE;
const CONSOLE = `/admin/comunicacao/webinarios/${id}/sala?sessao=${sessaoId}`;
const v2 = WEBINAR_COPY.consoleV2;

type JanelaComCopias = Window & { __copiasDoTeste?: string[] };

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const db = createLocalAdminClient();
  await seedEscolaDeTeste(db);
  await limparWebinarios(db);
  await zerarHistoricoDeWebinarios();
  await seedLiveAoVivoDeTeste(db, { status: "scheduled" });
});

test.afterAll(async () => {
  await limparWebinarios(createLocalAdminClient());
  await zerarHistoricoDeWebinarios();
});

test.describe("produtor", () => {
  test.use({ storageState: "tests/e2e/.auth/produtor.json" });

  test("o topo do console so tem o Copiar link da live com o link aberto ligado; o clique copia o endereco do formulario e avisa Link copiado", async ({ page }) => {
    await page.setViewportSize({ height: 800, width: 1280 });
    await page.addInitScript(() => {
      const copias: string[] = [];
      (window as JanelaComCopias).__copiasDoTeste = copias;
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          writeText: async (text: string) => {
            copias.push(text);
          }
        }
      });
    });
    await salaFalsaDoJitsi(page);
    const topo = page.locator('[data-console-slot="top"]');
    const botao = topo.getByRole("button", { exact: true, name: v2.copiarLinkDaLive });

    // Link aberto desligado (a live de teste nasce assim): o topo sem o botao.
    await page.goto(CONSOLE);
    await page.waitForLoadState("networkidle");
    await expect(topo.getByRole("button", { exact: true, name: v2.atualizar })).toBeVisible();
    await expect(topo.locator("[data-console-copy-link]")).toHaveCount(0);

    // O produtor liga o link aberto no webinario (o que o card Quem pode grava em room_settings.openLink).
    const db = createLocalAdminClient();
    const lido = unwrap(await db.from("webinars").select("room_settings").eq("id", id).single(), "Lendo o room_settings da live de teste") as { room_settings: Record<string, unknown> | null };
    const original = lido.room_settings ?? {};
    unwrap(await db.from("webinars").update({ room_settings: { ...original, openLink: { ...defaultOpenLink(), enabled: true } } }).eq("id", id), "Ligando o link aberto");

    try {
      await page.reload();
      await page.waitForLoadState("networkidle");
      await expect(botao).toBeVisible();

      await botao.click();
      await expect(page.getByText(v2.linkCopiado, { exact: true })).toBeVisible();
      await expect(topo.locator('[data-console-copy-link="circle"]')).toHaveAttribute("data-copied", "");
      const copias = await page.evaluate(() => (window as JanelaComCopias).__copiasDoTeste ?? []);
      expect(copias).toEqual([`${new URL(page.url()).origin}${webinarEntryPath(slug)}`]);
      expect(copias[0]).toMatch(new RegExp(`/webinarios/${slug}/entrar$`));

      // O visto sai sozinho, e o botao continua la para a proxima copia.
      await expect(topo.locator('[data-console-copy-link="circle"]')).not.toHaveAttribute("data-copied", "", { timeout: 10_000 });
      await expect(botao).toBeVisible();
    } finally {
      unwrap(await createLocalAdminClient().from("webinars").update({ room_settings: original }).eq("id", id), "Voltando o room_settings da live de teste");
    }
  });
});
