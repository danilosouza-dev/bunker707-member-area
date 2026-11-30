// Geometria do iframe oficial do YouTube no player da aula.
//
// O player embutido escolhe a qualidade automatica pelo tamanho do proprio viewport em pixels
// CSS (verificado em 2026-10-14: com 540 px de altura e devicePixelRatio 2 ele ficou em 720p,
// entao o fator de pixels fisicos nao entra na conta). Com um palco de ~500 px de altura ele
// fica em 720p. Para o "Automático" chegar a Full HD, o iframe e renderizado com pelo menos
// 1080 px CSS de altura e reduzido com `transform: scale()` ate caber no palco: o documento de
// dentro nao enxerga a transformacao e continua acreditando no tamanho grande.
//
// A largura segue a regra que ja existia (3x a largura do palco, centralizada) para manter os
// cantos do player do YouTube fora da area visivel.
//
// Como encolher (verificado em 2026-11-29): no Chrome o `transform: scale()` deixa uma linha escura
// fina no meio do video sempre que o meio do iframe cai em meio pixel (palco de altura impar ou
// quebrada), porque o iframe e desenhado em pedacos no tamanho grande e so depois encolhido. Com
// `zoom` o Chrome desenha o iframe direto no tamanho final e o documento de dentro continua com
// 1080 px CSS de altura, entao a linha some e o Full HD fica. No Safari o `zoom` nao chega ao
// documento de dentro (ele passa a enxergar o tamanho pequeno e cai para 480p), e la o `scale()`
// nao deixa linha: por isso o modo e escolhido pelo comportamento medido do navegador.

export const youTubeEmbedTargetHeight = 1080;
export const youTubeEmbedWidthMultiplier = 3;

export type YouTubeEmbedFrameGeometry = {
  /** Altura interna do iframe, em pixels CSS. */
  height: number;
  /** Fator aplicado em `transform: scale()`; 1 quando o palco ja e grande o bastante. */
  scale: number;
  /** Largura interna do iframe, em pixels CSS. */
  width: number;
};

/** "zoom" onde o `zoom` do iframe chega ao documento de dentro (Chrome e parentes); "transform" no resto. */
export type YouTubeEmbedShrinkMode = "transform" | "zoom";

export type YouTubeEmbedFrameStyle = {
  height: string;
  transform: string;
  transformOrigin?: "top center";
  width: string;
  zoom?: string;
};

export function getYouTubeEmbedFrameGeometry({
  saveData = false,
  stageHeight,
  stageWidth,
  targetHeight = youTubeEmbedTargetHeight
}: {
  /** `navigator.connection.saveData`: o aluno pediu economia de dados, entao nao forcamos resolucao. */
  saveData?: boolean;
  stageHeight: number;
  stageWidth: number;
  targetHeight?: number;
}): YouTubeEmbedFrameGeometry | null {
  if (
    !Number.isFinite(stageHeight) ||
    !Number.isFinite(stageWidth) ||
    stageHeight <= 0 ||
    stageWidth <= 0
  ) {
    return null;
  }

  const minimumHeight = saveData ? 0 : Math.ceil(targetHeight);
  const height = Math.max(Math.round(stageHeight), minimumHeight);
  const scale = stageHeight / height;
  const width = Math.round((stageWidth * youTubeEmbedWidthMultiplier) / scale);

  return { height, scale, width };
}

export function getYouTubeEmbedFrameStyle(
  geometry: YouTubeEmbedFrameGeometry,
  mode: YouTubeEmbedShrinkMode = "transform"
): YouTubeEmbedFrameStyle {
  if (mode === "zoom") {
    // Com `zoom` o navegador encaixa a caixa do iframe em pixels inteiros. Num palco de altura quebrada
    // (427,5 px) ela ficaria meio pixel menor que o palco, com o fundo preto aparecendo embaixo: o zoom
    // sobe ate o proximo pixel inteiro e o palco corta a sobra.
    const coveredHeight = Math.ceil(geometry.height * geometry.scale - 1e-6);

    return {
      height: `${geometry.height}px`,
      transform: "translateX(-50%)",
      width: `${geometry.width}px`,
      zoom: (coveredHeight / geometry.height).toFixed(6)
    };
  }

  return {
    height: `${geometry.height}px`,
    transform: `translateX(-50%) scale(${geometry.scale.toFixed(6)})`,
    transformOrigin: "top center",
    width: `${geometry.width}px`
  };
}

/**
 * Mede, com um iframe vazio e escondido, se o `zoom` do iframe chega ao documento de dentro: com
 * 100 px de largura e `zoom: 0.5`, o documento de dentro continua com 100 px no Chrome e passa a
 * ter 50 px no Safari. Qualquer duvida fica em "transform", que funciona em todo navegador.
 */
export function detectYouTubeEmbedShrinkMode(doc: Document | undefined = typeof document === "undefined" ? undefined : document): YouTubeEmbedShrinkMode {
  if (!doc?.body) return "transform";

  let mode: YouTubeEmbedShrinkMode = "transform";
  const probe = doc.createElement("iframe");

  try {
    probe.setAttribute("aria-hidden", "true");
    probe.tabIndex = -1;
    probe.style.cssText = "position:fixed;left:0;top:0;width:100px;height:100px;border:0;visibility:hidden;pointer-events:none;zoom:0.5";
    doc.body.appendChild(probe);

    // A largura de fora primeiro (calcula o layout da pagina). A de dentro vem do documento: no Safari
    // o `innerWidth` da janela de dentro continua 100 mesmo com o documento em 50 px.
    const outerWidth = probe.getBoundingClientRect().width;
    const innerWidth = probe.contentDocument?.documentElement?.clientWidth ?? 0;

    if (Math.abs(innerWidth - 100) < 1 && Math.abs(outerWidth - 50) < 1) mode = "zoom";
  } catch {
    mode = "transform";
  } finally {
    probe.remove();
  }

  return mode;
}

let pageShrinkMode: YouTubeEmbedShrinkMode | null = null;

/** O modo desta pagina, medido uma vez so (para `useSyncExternalStore`; no servidor vale "transform"). */
export function getPageYouTubeEmbedShrinkMode(): YouTubeEmbedShrinkMode {
  if (typeof document === "undefined" || !document.body) return "transform";

  pageShrinkMode ??= detectYouTubeEmbedShrinkMode(document);

  return pageShrinkMode;
}
