import type { Page } from "@playwright/test";
import { expect, test, zerarAreaDeMembros } from "./fixtures";
import { WEBINARIO_DE_TESTE, limparWebinarios, seedWebinarioDeTeste } from "../fixtures/escola-de-teste.mjs";
import { createLocalAdminClient } from "../support/local-db.mjs";

// A fileira "Lives" da home e uma fileira da Vitrine como as outras (docs/17, Area de membros, e docs/30 §1.1):
// o produtor a move para baixo e a oculta em Area de membros › Vitrine, e a home da aluna obedece. Ocultar a
// fileira so a tira da home: a live continua em /webinarios.

const { titulo } = WEBINARIO_DE_TESTE;
const PRODUTOR = "tests/e2e/.auth/produtor.json";

// A home le a Vitrine de um cache (docs/17 §2.3), entao as conferencias da home recarregam ate 90 s (abrirHomeAte).
test.describe.configure({ mode: "serial", timeout: 150_000 });

test.beforeAll(async () => {
  const db = createLocalAdminClient();
  await zerarAreaDeMembros();
  await limparWebinarios(db);
  await seedWebinarioDeTeste(db);
});

test.afterAll(async () => {
  await zerarAreaDeMembros();
  await limparWebinarios(createLocalAdminClient());
});

function fileiras(page: Page) {
  return page.getByRole("list", { name: "Fileiras da home, na ordem em que aparecem" }).getByRole("listitem");
}

/** Abre o ⋯ da fileira Lives (clica de novo ate o menu abrir: o primeiro clique pode chegar antes da hidratacao). */
async function abrirMenuDaFileiraDeLives(page: Page) {
  const itens = page.getByRole("menuitem");

  await expect(async () => {
    if ((await itens.count()) === 0) {
      await page.getByRole("button", { exact: true, name: "Ações de Lives" }).click();
    }
    await expect(itens.first()).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });

  return itens;
}

/**
 * Escolhe uma acao no ⋯ da fileira Lives e espera o menu sumir. Sem a espera, o proximo "abrir o menu" ainda
 * encontra os itens do menu que esta fechando (a animacao de saida), e o clique seguinte cai num item que some.
 */
async function escolherNoMenuDaFileiraDeLives(page: Page, acao: string) {
  const itens = await abrirMenuDaFileiraDeLives(page);

  await itens.filter({ hasText: acao }).click();
  await expect(page.getByRole("menuitem")).toHaveCount(0);
}

/**
 * Abre a home e recarrega ate ela mostrar o que a Vitrine publicada manda. A home le a Vitrine de um cache
 * (docs/17 §2.3): publicar pela tela marca o cache como velho, e a primeira visita depois disso ainda pode receber
 * a ordem anterior, enquanto o servidor busca a nova. Ja o zerarAreaDeMembros mexe direto no banco, sem avisar o
 * cache, que so se renova sozinho depois de 60 s (o caso da segunda tentativa deste arquivo).
 */
async function abrirHomeAte(page: Page, conferir: () => Promise<void>) {
  await page.goto("/");

  await expect(async () => {
    try {
      await conferir();
    } catch (error) {
      await page.reload();
      throw error;
    }
  }).toPass({ intervals: [500, 1_000, 2_000, 5_000], timeout: 90_000 });
}

/** Onde comecam, na home, a fileira Lives e a fileira Minhas compras. */
async function toposDasFileiras(page: Page) {
  const lives = page.getByRole("region", { name: "Lives" });
  await expect(lives.getByRole("link", { name: `Abrir ${titulo}` })).toBeVisible({ timeout: 3_000 });

  return {
    compras: (await page.getByRole("heading", { name: "Minhas compras" }).boundingBox())!.y,
    lives: (await lives.boundingBox())!.y
  };
}

async function publicarVitrine(page: Page) {
  await page.getByRole("button", { name: "Publicar vitrine" }).click();
  await expect(page.getByText("Vitrine publicada. Os alunos já veem a nova ordem.")).toBeVisible();
}

test.describe("aluna, antes de a equipe mexer", () => {
  test("a fileira Lives abre a home, acima de Minhas compras", async ({ page }) => {
    await abrirHomeAte(page, async () => {
      const topos = await toposDasFileiras(page);
      expect(topos.lives).toBeLessThan(topos.compras);
    });
  });
});

test.describe("produtor move a fileira", () => {
  test.use({ storageState: PRODUTOR });

  test("Lives aparece na lista da Vitrine, no topo e visivel, sem Excluir, e desce duas posicoes", async ({ page }) => {
    await page.goto("/admin/area-de-membros");
    await expect(fileiras(page).first()).toContainText("Lives");
    await expect(fileiras(page).first()).toContainText("Automática · Lives · Todos os alunos");
    await expect(fileiras(page).first()).toContainText("Visível");

    const itens = await abrirMenuDaFileiraDeLives(page);
    await expect(itens.filter({ hasText: "Ocultar da home" })).toBeVisible();
    await expect(itens.filter({ hasText: "Excluir" })).toHaveCount(0);
    await itens.filter({ hasText: "Mover para baixo" }).click();
    await expect(page.getByRole("menuitem")).toHaveCount(0);
    await expect(fileiras(page).nth(1)).toContainText("Lives");

    await escolherNoMenuDaFileiraDeLives(page, "Mover para baixo");
    await expect(fileiras(page).nth(2)).toContainText("Lives");
    await expect(fileiras(page).nth(1)).toContainText("Minhas compras");

    await publicarVitrine(page);
  });
});

test.describe("aluna, depois de a fileira descer", () => {
  test("a fileira Lives fica abaixo de Minhas compras", async ({ page }) => {
    await abrirHomeAte(page, async () => {
      const topos = await toposDasFileiras(page);
      expect(topos.compras).toBeLessThan(topos.lives);
    });
  });
});

test.describe("produtor oculta a fileira", () => {
  test.use({ storageState: PRODUTOR });

  test("Ocultar da home deixa a fileira na lista como Oculta, e publica", async ({ page }) => {
    await page.goto("/admin/area-de-membros");
    await expect(fileiras(page).nth(2)).toContainText("Lives");

    await escolherNoMenuDaFileiraDeLives(page, "Ocultar da home");
    await expect(fileiras(page).nth(2)).toContainText("Oculta");

    await publicarVitrine(page);
  });
});

test.describe("aluna, depois de a fileira ser ocultada", () => {
  test("a home fica sem a fileira Lives, e a live continua em /webinarios", async ({ page }) => {
    await abrirHomeAte(page, async () => {
      await expect(page.getByRole("heading", { name: "Minhas compras" })).toBeVisible({ timeout: 3_000 });
      await expect(page.getByRole("region", { name: "Lives" })).toHaveCount(0, { timeout: 1_000 });
    });

    await page.goto("/webinarios");
    await expect(page.getByRole("heading", { level: 3, name: titulo })).toBeVisible();
  });
});
