"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { openLinkShareUrl } from "@/server/webinars/open-link-model";

// O Copiar link do topo do console (docs/30 D150; pedido do produtor de 05/12/2026: "no console deve ter a opção de
// copiar o link da live quando ela é aberta ao público"). O endereco e o do "Link para mandar" do editor: a origem do
// navegador e o caminho do link aberto (openLinkShareUrl), lida no clique. Copiado, o botao mostra o visto por 2 s e
// quem chama mostra o aviso; se o navegador recusar a area de transferencia (uma janela embutida, a pagina sem https), o
// jeito antigo de copiar entra no lugar e, se nem ele der, quem chama mostra o link escrito, para copiar a mao.

/** Quanto tempo o visto fica no botao depois de copiar. */
export const CONSOLE_LINK_COPIED_MS = 2_000;

export type OpenLinkCopy = { ok: boolean; url: string };

/**
 * O jeito antigo de copiar (um campo fora da tela, selecionado, e o comando copiar do navegador), para onde a area de
 * transferencia nova nao existe ou recusa (uma janela embutida, como a do aplicativo do Mac). Devolve se copiou.
 */
export function copyWithSelection(text: string): boolean {
  if (typeof document === "undefined") {
    return false;
  }

  const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const field = document.createElement("textarea");
  field.value = text;
  field.readOnly = true;
  field.setAttribute("aria-hidden", "true");
  field.tabIndex = -1;
  field.style.cssText = "position:fixed;top:0;left:-9999px;opacity:0";
  document.body.appendChild(field);

  try {
    field.select();
    field.setSelectionRange(0, text.length);
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    field.remove();
    // O foco volta ao botao (o campo o tinha levado).
    active?.focus({ preventScroll: true });
  }
}

/**
 * Copia o link aberto: devolve o endereco e se copiou. Primeiro a area de transferencia do navegador; sem ela, ou se
 * ela recusar, o jeito antigo (`fallback`).
 */
export async function copyOpenLink(input: {
  clipboard: Pick<Clipboard, "writeText"> | null | undefined;
  fallback?: (text: string) => boolean;
  origin: string;
  path: string;
}): Promise<OpenLinkCopy> {
  const url = openLinkShareUrl(input.origin, input.path);

  if (input.clipboard) {
    try {
      await input.clipboard.writeText(url);
      return { ok: true, url };
    } catch {
      // Recusou: tenta o jeito antigo.
    }
  }

  return { ok: input.fallback ? input.fallback(url) : false, url };
}

/**
 * O botao do topo: `copy` nulo sem o link aberto (o botao nao aparece); `copied` enquanto o visto esta no botao.
 * `onDone` recebe o resultado de cada clique (o aviso de copiado, ou o link escrito quando nao deu).
 */
export function useConsoleOpenLink(path: string | null, onDone: (result: OpenLinkCopy) => void): { copied: boolean; copy: (() => void) | null } {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);
  const onDoneRef = useRef(onDone);

  useEffect(() => {
    onDoneRef.current = onDone;
  });

  useEffect(
    () => () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    },
    []
  );

  const copy = useCallback(() => {
    if (!path) {
      return;
    }

    void copyOpenLink({ clipboard: window.navigator.clipboard, fallback: copyWithSelection, origin: window.location.origin, path }).then((result) => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      setCopied(result.ok);
      if (result.ok) {
        timerRef.current = window.setTimeout(() => {
          timerRef.current = null;
          setCopied(false);
        }, CONSOLE_LINK_COPIED_MS);
      }
      onDoneRef.current(result);
    });
  }, [path]);

  return { copied, copy: path ? copy : null };
}
