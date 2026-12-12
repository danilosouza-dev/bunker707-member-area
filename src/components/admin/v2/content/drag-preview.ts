import { pointerOutsideOfPreview } from "@atlaskit/pragmatic-drag-and-drop/element/pointer-outside-of-preview";
import { setCustomNativeDragPreview } from "@atlaskit/pragmatic-drag-and-drop/element/set-custom-native-drag-preview";
import type { DragPreviewText } from "./tree-model";

// Previa de arrastar da aba Conteudo: um cartao pequeno com o nome do que esta sendo movido, no lugar
// da foto que o navegador tira do elemento.
//
// Por que nao a foto do navegador: o Chrome monta a imagem do arrasto com a caixa que envolve o
// elemento E todos os descendentes dele. A caixa de selecao de cada aula (Checkbox do Base UI, sem
// `name`) guarda um <input> invisivel com `position: fixed; top: 0; left: 0`, ou seja, um descendente
// no canto de cima da janela. A caixa do modulo ia entao do canto da janela ate o fim do modulo, e o
// Chrome pintava tudo o que ha nela: o produtor via uma copia da tela inteira seguindo o mouse
// (12/12/2026). O cartao daqui nao depende do que existe dentro da linha.

type ShowDragPreviewInput = {
  nativeSetDragImage: DataTransfer["setDragImage"] | null;
  /** A linha arrastada: as cores e a fonte do admin sao lidas dela (o cartao nasce no <body>, fora do admin). */
  source: HTMLElement;
  text: DragPreviewText;
};

/** Largura maxima do cartao: acima de 280 px o Windows desenha a previa quase transparente. */
const PREVIEW_MAX_WIDTH = 260;

export function showContentDragPreview({ nativeSetDragImage, source, text }: ShowDragPreviewInput) {
  const styles = window.getComputedStyle(source);
  const token = (name: string, fallback: string) => styles.getPropertyValue(name).trim() || fallback;

  setCustomNativeDragPreview({
    getOffset: pointerOutsideOfPreview({ x: "12px", y: "8px" }),
    nativeSetDragImage,
    render: ({ container }) => {
      const card = document.createElement("div");
      const title = document.createElement("span");
      const detail = document.createElement("span");
      const ellipsis = { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } as const;

      Object.assign(card.style, {
        background: token("--surface-2", "#1c1c1e"),
        border: `1px solid ${token("--border-strong", "#3a3a3c")}`,
        borderRadius: "8px",
        boxSizing: "border-box",
        display: "flex",
        flexDirection: "column",
        fontFamily: styles.fontFamily,
        gap: "2px",
        maxWidth: `${PREVIEW_MAX_WIDTH}px`,
        padding: "8px 12px"
      });
      Object.assign(title.style, {
        ...ellipsis,
        color: token("--text-primary", "#f5f5f7"),
        fontSize: "13px",
        fontWeight: "600",
        lineHeight: "18px"
      });
      Object.assign(detail.style, {
        ...ellipsis,
        color: token("--text-secondary", "#a1a1a6"),
        fontSize: "12px",
        lineHeight: "16px"
      });
      title.textContent = text.title;
      detail.textContent = text.detail;
      card.append(title, detail);
      container.append(card);
    }
  });
}
