import assert from "node:assert/strict";
import test from "node:test";
import "./support/transpile-tsx.mjs";

// O Copiar link da live no topo do console (docs/30 D150; docs/31 §22; pedido do produtor de 05/12/2026: "no console
// deve ter a opção de copiar o link da live quando ela é aberta ao público"). Prova o comportamento (docs/18): o botao
// aparece so com o link aberto valendo (ligado, publicado e nao cancelado), o que vai para a area de transferencia e o
// endereco do "Link para mandar" do editor, e quando o navegador recusa o console recebe o link para mostrar escrito.

const { createElement } = await import("react");
const { renderToStaticMarkup } = await import("react-dom/server");
const { ConsoleTopBar } = await import("../src/components/admin/v2/communication/webinars/session-console/console-top-bar.tsx");
const { copyOpenLink } = await import("../src/components/admin/v2/communication/webinars/session-console/use-console-open-link.ts");
const linkModel = await import("../src/server/webinars/open-link-model.ts");
const { PROIBIDAS_WEBINARIO, WEBINAR_COPY } = await import("../src/lib/webinar-copy.ts");

const v2 = WEBINAR_COPY.consoleV2;
const ORIGEM = "https://membros.exemplo.test";
const ENDERECO = `${ORIGEM}/webinarios/live-de-agentes/entrar`;
const aberto = (extra = {}) => ({ cancelledAt: null, openLink: { enabled: true }, slug: "live-de-agentes", status: "published", ...extra });

function topo(extra = {}) {
  return renderToStaticMarkup(
    createElement(ConsoleTopBar, {
      actions: [{ enabled: true, id: "lock" }, { enabled: true, id: "end_live" }],
      busyKey: null,
      canWrite: true,
      className: "",
      clockLabel: "",
      editorHref: "/admin/comunicacao/webinarios/w",
      onAction() {},
      onChangeSession() {},
      onLock() {},
      onRefresh() {},
      onToggleTheme() {},
      poll: { notice: "", offline: false },
      presentLabel: null,
      reading: false,
      reportHref: "/admin/comunicacao/webinarios/w/relatorio",
      roomLocked: false,
      sessionId: "s",
      sessions: [{ id: "s", kind: "live", scheduledAt: "2026-12-05T23:00:00.000Z", status: "live" }],
      theme: "dark",
      title: "Live de agentes",
      ...extra
    })
  );
}

test("o caminho do link: so com o link aberto ligado, o webinario publicado e nao cancelado (as condicoes em que o formulario abre para quem recebe)", () => {
  assert.equal(linkModel.openLinkSharePath(aberto()), "/webinarios/live-de-agentes/entrar");
  assert.equal(linkModel.openLinkSharePath(aberto()), linkModel.webinarEntryPath("live-de-agentes"), "o mesmo endereco do Link para mandar do editor");

  assert.equal(linkModel.openLinkSharePath(aberto({ openLink: { enabled: false } })), null, "link desligado");
  assert.equal(linkModel.openLinkSharePath(aberto({ openLink: null })), null, "webinario de antes, sem a chave");
  assert.equal(linkModel.openLinkSharePath({ slug: "live-de-agentes", status: "published" }), null, "sem a chave lida");
  assert.equal(linkModel.openLinkSharePath(aberto({ status: "draft" })), null, "rascunho: o endereco ainda muda com o titulo (D135)");
  assert.equal(linkModel.openLinkSharePath(aberto({ status: "archived" })), null, "arquivado");
  assert.equal(linkModel.openLinkSharePath(aberto({ cancelledAt: "2026-12-05T20:00:00.000Z" })), null, "cancelado: o formulario nao abre");
});

test("o endereco inteiro: a origem do navegador e o caminho, sem barra dobrada", () => {
  assert.equal(linkModel.openLinkShareUrl(ORIGEM, "/webinarios/live-de-agentes/entrar"), ENDERECO);
  assert.equal(linkModel.openLinkShareUrl(`${ORIGEM}/`, "/webinarios/live-de-agentes/entrar"), ENDERECO);
});

test("copiar: o texto que vai para a area de transferencia e o endereco do link aberto", async () => {
  const escritos = [];
  const feito = await copyOpenLink({
    clipboard: {
      async writeText(text) {
        escritos.push(text);
      }
    },
    origin: ORIGEM,
    path: linkModel.openLinkSharePath(aberto())
  });

  assert.deepEqual(escritos, [ENDERECO], "uma escrita so, com o endereco inteiro");
  assert.deepEqual(feito, { ok: true, url: ENDERECO });
});

test("a area de transferencia recusou, ou nao existe (uma janela embutida): o jeito antigo de copiar recebe o mesmo endereco", async () => {
  const recusa = {
    async writeText() {
      throw new Error("NotAllowedError");
    }
  };
  const pelaSelecao = [];
  const copiou = (text) => {
    pelaSelecao.push(text);
    return true;
  };

  assert.deepEqual(await copyOpenLink({ clipboard: recusa, fallback: copiou, origin: ORIGEM, path: "/webinarios/live-de-agentes/entrar" }), { ok: true, url: ENDERECO });
  assert.deepEqual(await copyOpenLink({ clipboard: undefined, fallback: copiou, origin: ORIGEM, path: "/webinarios/live-de-agentes/entrar" }), { ok: true, url: ENDERECO });
  assert.deepEqual(pelaSelecao, [ENDERECO, ENDERECO]);

  // Com a area de transferencia aceitando, o jeito antigo nem e chamado.
  const escritos = [];
  await copyOpenLink({ clipboard: { async writeText(text) { escritos.push(text); } }, fallback: copiou, origin: ORIGEM, path: "/webinarios/live-de-agentes/entrar" });
  assert.deepEqual([escritos, pelaSelecao.length], [[ENDERECO], 2]);
});

test("nenhum jeito de copiar deu certo: nao copiou, e o console recebe o link para mostrar escrito", async () => {
  const recusa = {
    async writeText() {
      throw new Error("NotAllowedError");
    }
  };

  assert.deepEqual(await copyOpenLink({ clipboard: recusa, fallback: () => false, origin: ORIGEM, path: "/webinarios/live-de-agentes/entrar" }), { ok: false, url: ENDERECO });
  assert.deepEqual(await copyOpenLink({ clipboard: recusa, origin: ORIGEM, path: "/webinarios/live-de-agentes/entrar" }), { ok: false, url: ENDERECO });
  assert.deepEqual(await copyOpenLink({ clipboard: undefined, origin: ORIGEM, path: "/webinarios/live-de-agentes/entrar" }), { ok: false, url: ENDERECO });
  assert.ok(v2.linkNaoCopiado(ENDERECO).includes(ENDERECO), "a faixa traz o link inteiro");
});

test("o topo do console com o link aberto: o circulo com a dica ate 1535 px e a pilula com o texto dai em diante, depois do Atualizar e antes dos botoes da sessao", () => {
  const markup = topo({ onCopyLink() {} });
  const circulo = markup.match(/<button[^>]*data-console-copy-link="circle"[^>]*>/)?.[0] ?? "";
  const pilula = markup.match(/<button[^>]*data-console-copy-link="pill"[^>]*>([\s\S]*?)<\/button>/);

  assert.ok(circulo, "o circulo existe");
  assert.match(circulo, new RegExp(`aria-label="${v2.copiarLinkDaLive}"`), "o circulo diz o que copia");
  assert.match(circulo, /type="button"/);
  assert.match(markup, /<span class="[^"]*\b2xl:hidden\b[^"]*"[^>]*><button[^>]*data-console-copy-link="circle"/, "o circulo (com a dica) some a partir de 1536 px");
  assert.ok(pilula, "a pilula existe");
  assert.match(pilula[0], /class="[^"]*\bmax-2xl:hidden\b/, "a pilula so a partir de 1536 px");
  assert.equal(pilula[1].replace(/<svg[\s\S]*?<\/svg>/g, "").trim(), v2.copiarLink, "o texto da pilula");
  assert.ok(v2.copiarLinkDaLive.startsWith(v2.copiarLink), "o nome do circulo comeca pelo texto da pilula");
  assert.doesNotMatch(markup, /data-copied/, "antes de copiar, sem o visto");

  // A ordem no grupo da direita: o seletor, o Atualizar, o Copiar link, os botoes da sessao e o Tema por ultimo.
  const grupo = markup.slice(markup.lastIndexOf('<div class="flex min-w-0 items-center gap-2 max-lg:-mx-1'));
  const posicao = (trecho) => {
    const at = grupo.indexOf(trecho);
    assert.ok(at >= 0, `o grupo da direita tem ${trecho}`);
    return at;
  };
  const ordem = [posicao('id="console-session"'), posicao(`aria-label="${v2.atualizar}"`), posicao('data-console-copy-link="circle"'), posicao('data-console-copy-link="pill"'), posicao(WEBINAR_COPY.consoleAoVivo.encerrarLive)];
  assert.deepEqual(ordem, [...ordem].sort((a, b) => a - b), "o Copiar link nao e o primeiro do grupo nem passa dos botoes da sessao");
  assert.ok(markup.trimEnd().endsWith("</div></header>"), "o grupo da direita continua o ultimo filho do topo");
  assert.match(markup, /<header[^>]*data-console-slot="top"/);
});

test("o topo do console sem o link aberto: o botao nao aparece", () => {
  for (const semLink of [topo(), topo({ onCopyLink: null }), topo({ linkCopied: true })]) {
    assert.doesNotMatch(semLink, /data-console-copy-link/);
    assert.ok(!semLink.includes(v2.copiarLink));
  }
});

test("copiado: o visto no botao (o nome do botao nao muda; o aviso Link copiado e do console)", () => {
  const copiado = topo({ linkCopied: true, onCopyLink() {} });
  assert.equal((copiado.match(/data-copied=""/g) ?? []).length, 2, "o circulo e a pilula");
  assert.match(copiado, new RegExp(`aria-label="${v2.copiarLinkDaLive}"[^>]*data-console-copy-link="circle"|data-console-copy-link="circle"[^>]*aria-label="${v2.copiarLinkDaLive}"`));
  assert.equal(v2.linkCopiado, "Link copiado");
});

test("as frases do Copiar link passam pela lista de palavras que a tela nao usa", () => {
  for (const frase of [v2.copiarLink, v2.copiarLinkDaLive, v2.linkCopiado, v2.linkNaoCopiado("")]) {
    for (const palavra of PROIBIDAS_WEBINARIO) {
      assert.ok(!frase.toLowerCase().includes(String(palavra).toLowerCase()), `"${frase}" nao usa "${palavra}"`);
    }
  }
});
