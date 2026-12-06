import assert from "node:assert/strict";
import test from "node:test";
import "./support/transpile-tsx.mjs";

// Os selos do palco deixam ver o que esta atras (docs/30 D155, docs/31 §23; docs/18 §2.2), no Node com react-dom/server:
// a aula vai inteira dentro da imagem (a tela, a camera flutuante, o desenho), e o selo fixo por cima dela nao pode
// tapar nada. Cada selo continua no lugar de sempre, com o fundo translucido e sem desfoque; o "ao vivo" e o ponto
// vermelho com o tempo, sem a palavra, e a frase inteira fica no title e para o leitor de tela; nenhum selo recebe o
// toque. Vale para a sala do aluno (ao vivo e gravada) e para o console, que usam as mesmas pecas.

const { createElement } = await import("react");
const { renderToStaticMarkup } = await import("react-dom/server");
const { RoomStageBadges, RoomStagePill } = await import("../src/components/member/webinars/room/room-stage-badges.tsx");

const render = (props) => renderToStaticMarkup(createElement(RoomStageBadges, { assistantOn: false, presenterName: null, recording: false, topLeft: null, ...props }));
const textOf = (markup) => markup.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
/** As classes de cada pilula: todo span que tem fundo (as pilulas; os pontos sao aria-hidden e ficam de fora). */
const pills = (markup) =>
  [...markup.matchAll(/<span(?![^>]*aria-hidden)[^>]*class="([^"]*\bbg-[^"]*)"[^>]*>/g)].map((m) => m[1]).filter((classes) => classes.includes("rounded-full"));

const TRANSLUCENT = /(^|\s)(bg-black\/35|bg-room-on-video-bg\/60)(\s|$)/;
const present = { count: "1.234", label: "1.234 assistindo agora" };
const everything = {
  assistantOn: true,
  present,
  presenterName: "Danilo S.",
  recording: true,
  topLeft: { kind: "on_air", label: "Ao vivo · 00:42:10", short: "00:42:10" },
  topRight: createElement(RoomStagePill, { "data-room-badge": "hands" }, "2")
};

test("todo selo do palco e translucido e sem desfoque: o tempo no ar, quem assiste, o Gravando, quem apresenta, o Assistente e a pilula do console", () => {
  const classes = pills(render(everything));
  assert.equal(classes.length, 6, "os seis selos: o tempo no ar, quem assiste, o Gravando, quem apresenta, a pilula do console e o Assistente");
  for (const pill of classes) {
    assert.match(pill, TRANSLUCENT, `o fundo deixa ver o que esta atras: ${pill}`);
    assert.doesNotMatch(pill, /(^|\s)(bg-room-accent|bg-black|bg-room-on-video-bg|bg-black\/(60|[7-9]\d|100))(\s|$)/, `nenhum fundo fechado: ${pill}`);
    assert.doesNotMatch(pill, /backdrop-blur/, "sem desfoque: o desfoque esconderia a imagem atras do selo");
    assert.match(pill, /(^|\s)pointer-events-none(\s|$)/, "o toque passa para o video");
  }
});

test("os outros selos do momento tambem: a Sessão das 20:00, o Replay, o Aguardando o apresentador e a frase do console fora do ar", () => {
  for (const topLeft of [{ kind: "session", timeLabel: "20:00" }, { kind: "replay" }, { kind: "waiting" }, { kind: "label", label: "Começa em 4:59" }]) {
    const classes = pills(render({ topLeft }));
    assert.equal(classes.length, 1, topLeft.kind);
    assert.match(classes[0], TRANSLUCENT, topLeft.kind);
    assert.doesNotMatch(classes[0], /backdrop-blur/, topLeft.kind);
  }
});

test("na Live ao vivo o 'ao vivo' e o ponto vermelho com o tempo, sem a palavra na tela; a frase inteira fica no title e para o leitor de tela", () => {
  const markup = render({ topLeft: everything.topLeft });
  const selo = markup.match(/<span class="([^"]*)" data-testid="room-on-air" title="([^"]*)">([\s\S]*?)<\/span><\/span>/);
  assert.ok(selo, "o selo do tempo no ar");
  const [, classes, title, inside] = selo;
  assert.equal(title, "Ao vivo · 00:42:10", "a frase inteira no title");
  assert.doesNotMatch(classes, /bg-room-accent/, "a pilula nao e vermelha: o vermelho cheio tapava a imagem");
  assert.match(inside, /^<span aria-hidden="true" class="[^"]*\bbg-room-accent\b[^"]*">/, "primeiro o ponto vermelho");
  // O que aparece e so o tempo: tirando o que e so do leitor de tela, nao sobra a palavra.
  const visible = `${inside}</span>`.replace(/<span class="sr-only">[\s\S]*?<\/span>/g, "");
  assert.equal(textOf(visible), "00:42:10", "na tela, so o tempo");
  assert.match(inside, /<span class="sr-only">Ao vivo · 00:42:10$/, "o leitor de tela ouve a frase inteira");
});

test("na Live gravada com o Ao vivo ligado pela equipe (D10), o mesmo desenho: o ponto vermelho e o tempo, a palavra so para o leitor de tela", () => {
  const markup = render({ topLeft: { getOffsetMs: () => 65_000, kind: "recorded_on_air" } });
  const selo = markup.match(/<span class="([^"]*)" data-testid="room-on-air" title="Ao vivo">([\s\S]*?)<\/span><\/span>/);
  assert.ok(selo, "o selo do tempo no ar, com Ao vivo no title");
  const [, classes, inside] = selo;
  assert.match(classes, TRANSLUCENT);
  assert.doesNotMatch(classes, /bg-room-accent/);
  assert.match(inside, /^<span aria-hidden="true" class="[^"]*\bbg-room-accent\b[^"]*"><\/span><span class="sr-only">Ao vivo · <\/span><span class="tabular-nums">[0-9:]+$/);
});

test("o Gravando continua com o ponto vermelho piscando e a palavra, e quem assiste com o icone e o numero", () => {
  const markup = render({ present, recording: true });
  assert.match(markup, /data-testid="live-recording" title="Gravando"><span aria-hidden="true" class="[^"]*\bbg-room-accent\b[^"]*motion-safe:animate-pulse[^"]*"><\/span>Gravando<\/span>/);
  assert.match(markup, /data-testid="room-present" title="1\.234 assistindo agora"><svg[^>]*lucide-users[^>]*>[\s\S]*?<\/svg><span aria-hidden="true">1\.234<\/span><span class="sr-only">1\.234 assistindo agora<\/span><\/span>/);
});

test("os selos ficam onde sempre ficaram, por cima do palco: em cima a esquerda, embaixo a esquerda e, no console, em cima a direita", () => {
  const markup = render(everything);
  assert.match(markup, /<div class="[^"]*\babsolute left-2 top-2 z-20\b[^"]*lg:left-4 lg:top-4[^"]*" data-room-badges="top">/);
  assert.match(markup, /<span class="[^"]*\babsolute bottom-\[calc\(0\.5rem\+var\(--room-video-bottom,0px\)\)\] left-2 z-20\b[^"]*" data-room-badge="presenter">/);
  assert.match(markup, /<div class="[^"]*\babsolute right-\[calc\(var\(--room-video-right\)\+8px\)\] top-2 z-20\b[^"]*" data-room-badges="top-right">/);
});
