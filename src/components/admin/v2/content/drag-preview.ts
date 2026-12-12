import { setCustomNativeDragPreview } from "@atlaskit/pragmatic-drag-and-drop/element/set-custom-native-drag-preview";
import { DRAG_PREVIEW_DROP_ATTRIBUTES, DRAG_PREVIEW_STRIP, dragPreviewOffset, type DragPointer } from "./tree-model";

// Previa de arrastar da aba Conteudo: o que segue o mouse e a propria linha (a aula) ou o proprio
// cabecalho (o modulo), do tamanho que tem na tela e presa no ponto em que foi pega, como nas fileiras
// da Vitrine (pedido do produtor, 12/12/2026: "ele não visualiza o que a gente está arrastando em si").
//
// Por que uma copia, e nao a foto que o navegador tira do elemento (o que a Vitrine usa): o Chrome
// monta a imagem do arrasto com a caixa que envolve o elemento E todos os descendentes dele. A caixa de
// selecao de cada aula (Checkbox do Base UI, sem `name`) guarda um <input> invisivel com
// `position: fixed; top: 0; left: 0`, ou seja, um descendente no canto de cima da janela. A caixa do
// modulo ia entao do canto da janela ate o fim do modulo, e o Chrome pintava tudo o que ha nela: o
// produtor via uma copia da tela inteira seguindo o mouse. A copia daqui sai sem esses campos, entao a
// imagem e so a linha.

type ShowDragPreviewInput = {
  /** Onde o mouse estava ao pegar: a copia nasce presa nesse ponto da linha. */
  input: DragPointer;
  nativeSetDragImage: DataTransfer["setDragImage"] | null;
  /** O que aparece na previa: a linha da aula, ou o cabecalho do modulo (as aulas dele vao junto). */
  source: HTMLElement;
};

/** A cor de fundo do cartao em que a linha esta (a linha em si e transparente). */
function surfaceBehind(element: HTMLElement, fallback: string) {
  for (let node: HTMLElement | null = element; node; node = node.parentElement) {
    const color = window.getComputedStyle(node).backgroundColor;

    if (color && color !== "transparent" && color !== "rgba(0, 0, 0, 0)") {
      return color;
    }
  }

  return fallback;
}

export function showContentDragPreview({ input, nativeSetDragImage, source }: ShowDragPreviewInput) {
  const sourceRect = source.getBoundingClientRect();
  const styles = window.getComputedStyle(source);
  const token = (name: string, fallback: string) => styles.getPropertyValue(name).trim() || fallback;

  setCustomNativeDragPreview({
    getOffset: ({ container }) => {
      const rect = container.getBoundingClientRect();

      return dragPreviewOffset(input, sourceRect, { height: rect.height, width: rect.width });
    },
    nativeSetDragImage,
    render: ({ container }) => {
      // A linha da aula e um <li>: a copia dela mora numa lista.
      const card = document.createElement(source.tagName === "LI" ? "ul" : "div");
      const copy = source.cloneNode(true) as HTMLElement;

      for (const field of Array.from(copy.querySelectorAll(DRAG_PREVIEW_STRIP))) {
        field.remove();
      }

      for (const node of [copy, ...Array.from(copy.querySelectorAll<HTMLElement>("*"))]) {
        for (const attribute of DRAG_PREVIEW_DROP_ATTRIBUTES) {
          node.removeAttribute(attribute);
        }
      }

      // A copia ocupa o cartao inteiro: a borda de baixo da linha e a do cartao.
      Object.assign(copy.style, { borderBottomWidth: "0", margin: "0", opacity: "1", width: "100%" });
      Object.assign(card.style, {
        background: surfaceBehind(source, token("--surface-1", "#161617")),
        border: `1px solid ${token("--border-strong", "#3a3a3c")}`,
        borderRadius: "8px",
        boxSizing: "border-box",
        color: styles.color,
        fontFamily: styles.fontFamily,
        listStyle: "none",
        margin: "0",
        overflow: "hidden",
        padding: "0",
        width: `${Math.round(sourceRect.width)}px`
      });
      card.setAttribute("aria-hidden", "true");
      card.setAttribute("data-content-drag-preview", "");
      card.append(copy);
      container.append(card);
    }
  });
}
