"use client";

// O iframe da sala ao vivo (docs/30 §5.4, §6.3, §8.4 e D2/D18), um hook so para a sala do aluno
// (src/components/member/webinars/room) e o console da equipe (src/components/admin/v2/communication/webinars/
// session-console): carrega o external_api.js do Jitsi proprio (https://<dominio>/external_api.js, nunca meet.jit.si)
// por um <script> com o nonce da pagina (a CSP com 'strict-dynamic' de src/proxy.ts aceita sem origem nova em
// script-src), monta o JitsiMeetExternalAPI dentro do `container` com o token, a sala e o configOverwrite do papel
// (src/lib/jitsi-room-config.ts), repassa os sinais combinados (JITSI_LISTENED_EVENTS, ou a lista `events` de quem
// monta: o console acrescenta CONSOLE_EXTRA_EVENTS) para `onEvent` e devolve `executeCommand` para os botoes nossos. O
// token novo (pedido antes do `exp`) NAO remonta a sala no ar: ele fica para a proxima montagem (retry ou queda), assim
// a live nunca cai por troca de token. Nenhuma frase de tela aqui.

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { JITSI_IFRAME_ALLOW, JITSI_LISTENED_EVENTS, aboutSimulatedParticipant, externalApiUrl, meetOrigin, type JitsiListenedEvent } from "@/lib/jitsi-room-config";

/** O pedaco do IFrame API que usamos (o mesmo que o duble salaFalsaDoJitsi de tests/e2e/fixtures.ts imita). */
export type JitsiMeetApi = {
  addListener(event: string, listener: (payload: unknown) => void): void;
  dispose(): void;
  executeCommand(command: string, ...args: unknown[]): void;
  /** { audioInput, audioOutput, videoInput }: as listas de aparelhos (sem a permissao, sem rotulo e sem id). */
  getAvailableDevices?(): Promise<unknown>;
  /** Quem compartilha a tela agora: resolve { sharingParticipantIds } (nunca uma lista solta). */
  getContentSharingParticipants?(): Promise<{ sharingParticipantIds?: unknown }>;
  /** { audioInput, audioOutput, videoInput }: o aparelho em uso de cada tipo. */
  getCurrentDevices?(): Promise<unknown>;
  getIFrame?(): HTMLIFrameElement | null;
  getParticipantsInfo?(): unknown[];
  /** As salas e quem esta nelas, com o papel de cada um (a sala do aluno le quem ja era moderador ao entrar). */
  getRoomsInfo?(): Promise<unknown>;
  /** O microfone do proprio participante esta mudo; sem faixa de microfone (o navegador recusou ou ainda pede), verdadeiro. */
  isAudioMuted?(): Promise<boolean>;
  /** 'output': o navegador deixa trocar o alto-falante (falso no Safari). */
  isDeviceChangeAvailable?(deviceType?: "input" | "output"): Promise<boolean>;
  isMultipleAudioInputSupported?(): Promise<boolean>;
  /** A moderacao daquele tipo esta ligada (sem o tipo, a de audio). */
  isModerationOn?(mediaType?: "audio" | "video"): Promise<boolean>;
  /**
   * A moderacao daquele tipo segura o participante (ligada, e ele nao e moderador nem foi aprovado): o Ligar câmera
   * recusado pela equipe nao pede nada ao navegador, e a permissao da camera continua "prompt".
   */
  isParticipantForceMuted?(participantId: string, mediaType?: "audio" | "video"): Promise<boolean>;
  /** O proprio participante compartilha a tela agora. */
  isSharingScreen?(): Promise<boolean>;
  removeListener?(event: string, listener: (payload: unknown) => void): void;
  /**
   * Os tres trocam o aparelho: com rotulo, o iframe procura o PRIMEIRO de rotulo identico; com o rotulo vazio, usa o id
   * (setDeviceArgs manda so o id). Respondem falso quando o aparelho nao esta na lista do iframe.
   */
  setAudioInputDevice?(label: string, deviceId: string): Promise<unknown> | void;
  setAudioOutputDevice?(label: string, deviceId: string): Promise<unknown> | void;
  setVideoInputDevice?(label: string, deviceId: string): Promise<unknown> | void;
};

type JitsiMeetConstructor = new (domain: string, options: Record<string, unknown>) => JitsiMeetApi;

declare global {
  interface Window {
    JitsiMeetExternalAPI?: JitsiMeetConstructor;
  }
}

export type JitsiStatus = "idle" | "loading" | "joining" | "joined" | "left" | "failed";

// O external_api.js do motor; folgado para a internet lenta (o prazo de entrada da sala tem o teto dele).
const SCRIPT_TIMEOUT_MS = 60_000;
const loaders = new Map<string, Promise<JitsiMeetConstructor>>();

/** O nonce da pagina: o passado pelo servidor ou o de um <script> que ja tem (o Next carimba os dele). */
function pageNonce(explicit?: string | null): string | undefined {
  if (explicit) {
    return explicit;
  }
  const tagged = document.querySelector<HTMLScriptElement>("script[nonce]");
  return tagged?.nonce || tagged?.getAttribute("nonce") || undefined;
}

/** Carrega o external_api.js uma vez por dominio (a segunda montagem reaproveita). */
export function loadJitsiExternalApi(domain: string, explicitNonce?: string | null): Promise<JitsiMeetConstructor> {
  if (window.JitsiMeetExternalAPI) {
    return Promise.resolve(window.JitsiMeetExternalAPI);
  }
  const cached = loaders.get(domain);
  if (cached) {
    return cached;
  }
  const promise = new Promise<JitsiMeetConstructor>((resolve, reject) => {
    const script = document.createElement("script");
    const timer = window.setTimeout(() => reject(new Error("external_api_timeout")), SCRIPT_TIMEOUT_MS);
    script.src = externalApiUrl(domain);
    script.async = true;
    const nonce = pageNonce(explicitNonce);
    if (nonce) {
      script.nonce = nonce;
    }
    script.onload = () => {
      window.clearTimeout(timer);
      if (window.JitsiMeetExternalAPI) {
        resolve(window.JitsiMeetExternalAPI);
      } else {
        reject(new Error("external_api_missing"));
      }
    };
    script.onerror = () => {
      window.clearTimeout(timer);
      reject(new Error("external_api_failed"));
    };
    document.head.appendChild(script);
  }).catch((error: unknown) => {
    loaders.delete(domain);
    throw error;
  });
  loaders.set(domain, promise);
  return promise;
}

export type UseJitsiMeetInput<E extends string = JitsiListenedEvent> = {
  configOverwrite: Record<string, unknown>;
  /** Onde o iframe entra (o palco). */
  container: RefObject<HTMLElement | null>;
  domain: string | null;
  /** Falso = nada e montado (sem token, sala fechada, aluno removido, aba de pre-visualizacao). */
  enabled: boolean;
  /**
   * Os sinais escutados, lidos na montagem. Sem a lista, JITSI_LISTENED_EVENTS (a sala do aluno); o console passa
   * [...JITSI_LISTENED_EVENTS, ...CONSOLE_EXTRA_EVENTS] com E = ConsoleListenedEvent. Trocar a lista nao remonta.
   */
  events?: readonly E[];
  interfaceConfigOverwrite?: Record<string, unknown>;
  jwt: string | null;
  nonce?: string | null;
  /** Cada sinal da lista com o payload cru do IFrame API (quem usa filtra; so codigos vao ao servidor). */
  onEvent?: (name: E, payload: unknown) => void;
  room: string | null;
};

export type UseJitsiMeet = {
  api: RefObject<JitsiMeetApi | null>;
  /** Manda um comando ao iframe; falso quando ainda nao ha sala montada. */
  executeCommand: (command: string, ...args: unknown[]) => boolean;
  /**
   * Quando (Date.now) a pagina do motor terminou de carregar no iframe de agora (o evento load: o programa do motor ja
   * baixou); nulo sem iframe ou ainda carregando. A sala do aluno conta o prazo de entrada a partir dai.
   */
  frameLoadedAt: number | null;
  /**
   * O interfaceConfigOverwrite com que o iframe de agora foi montado (nulo sem iframe). O motor le essas chaves so na
   * montagem: a pagina compara com o que ela quer agora para saber o que so vale depois de recarregar (a fileira de
   * miniaturas embaixo, VERTICAL_FILMSTRIP; rodada v9, docs/30 D91).
   */
  mountedInterfaceConfig: Readonly<Record<string, unknown>> | null;
  /** O id do proprio participante no Jitsi (do videoConferenceJoined), para filtrar mao levantada e papel. */
  participantId: string | null;
  /**
   * Manda uma mensagem a pagina do iframe (window.postMessage, so para a origem do nosso motor); falso sem iframe
   * montado. So os participantes simulados usam (docs/30 D120): a lista vai ao arquivo da instancia, que a desenha.
   */
  postToFrame: (message: unknown) => boolean;
  /** Remonta a sala com o token mais novo ("Tentar de novo" ou depois de uma queda). */
  retry: () => void;
  status: JitsiStatus;
};

export function useJitsiMeet<E extends string = JitsiListenedEvent>(input: UseJitsiMeetInput<E>): UseJitsiMeet {
  const { container, domain, enabled, room } = input;
  const api = useRef<JitsiMeetApi | null>(null);
  const latest = useRef(input);
  const [mountKey, setMountKey] = useState(0);
  const [status, setStatus] = useState<JitsiStatus>("idle");
  const [participantId, setParticipantId] = useState<string | null>(null);
  const [mountedInterfaceConfig, setMountedInterfaceConfig] = useState<Readonly<Record<string, unknown>> | null>(null);
  const [frameLoadedAt, setFrameLoadedAt] = useState<number | null>(null);

  useEffect(() => {
    latest.current = input;
  });

  const ready = enabled && Boolean(domain && room && input.jwt);

  useEffect(() => {
    const host = container.current;
    if (!ready || !domain || !room || !host) {
      return;
    }
    let disposed = false;
    let instance: JitsiMeetApi | null = null;

    loadJitsiExternalApi(domain, latest.current.nonce)
      .then((JitsiMeet) => {
        if (disposed) {
          return;
        }
        const current = latest.current;
        instance = new JitsiMeet(domain, {
          configOverwrite: current.configOverwrite,
          height: "100%",
          interfaceConfigOverwrite: current.interfaceConfigOverwrite ?? {},
          jwt: current.jwt,
          parentNode: host,
          roomName: room,
          width: "100%"
        });
        api.current = instance;
        setMountedInterfaceConfig(current.interfaceConfigOverwrite ?? {});
        // A nossa lista (com speaker-selection, para o alto-falante do painel Configurações) no lugar da do external_api.js.
        const iframe = instance.getIFrame?.();
        if (iframe) {
          iframe.setAttribute("allow", JITSI_IFRAME_ALLOW);
          iframe.addEventListener("load", () => {
            if (!disposed) {
              setFrameLoadedAt(Date.now());
            }
          });
        }
        setStatus("joining");
        // Sem a lista, a da sala (o E padrao e o JitsiListenedEvent dela).
        const events = current.events ?? (JITSI_LISTENED_EVENTS as readonly string[] as readonly E[]);
        for (const name of events) {
          const signal: string = name;
          instance.addListener(signal, (payload) => {
            // O motor avisa a entrada e a saida de um participante simulado (docs/30 D120) como as de uma pessoa: o
            // sinal para aqui, antes de qualquer conta da pagina (quem esta na sala, os papeis, o que vai ao servidor).
            if (disposed || aboutSimulatedParticipant(payload)) {
              return;
            }
            if (signal === "videoConferenceJoined") {
              const id = payload && typeof payload === "object" ? (payload as Record<string, unknown>).id : null;
              setParticipantId(typeof id === "string" ? id : null);
              setStatus("joined");
            } else if (signal === "videoConferenceLeft" || signal === "readyToClose") {
              setStatus("left");
            } else if (signal === "errorOccurred") {
              const error = payload && typeof payload === "object" ? ((payload as Record<string, unknown>).error ?? payload) : null;
              if (error && typeof error === "object" && (error as Record<string, unknown>).isFatal === true) {
                setStatus("failed");
              }
            }
            latest.current.onEvent?.(name, payload);
          });
        }
      })
      .catch(() => {
        if (!disposed) {
          setStatus("failed");
        }
      });

    return () => {
      disposed = true;
      api.current = null;
      setMountedInterfaceConfig(null);
      setFrameLoadedAt(null);
      setParticipantId(null);
      setStatus("idle");
      try {
        instance?.dispose();
      } catch {
        // A sala ja tinha fechado.
      }
    };
    // O token nao entra aqui de proposito: trocar o token nao derruba a sala no ar (ver o cabecalho).
  }, [container, domain, mountKey, ready, room]);

  const executeCommand = useCallback((command: string, ...args: unknown[]) => {
    if (!api.current) {
      return false;
    }
    try {
      api.current.executeCommand(command, ...args);
      return true;
    } catch {
      return false;
    }
  }, []);

  const postToFrame = useCallback(
    (message: unknown) => {
      const target = api.current?.getIFrame?.()?.contentWindow ?? null;
      if (!target || !domain) {
        return false;
      }
      try {
        target.postMessage(message, meetOrigin(domain));
        return true;
      } catch {
        return false;
      }
    },
    [domain]
  );

  const retry = useCallback(() => setMountKey((key) => key + 1), []);

  // Montando (o script ainda carrega ou a sala acabou de ser pedida de novo): "loading".
  return { api, executeCommand, frameLoadedAt, mountedInterfaceConfig, participantId, postToFrame, retry, status: ready ? (status === "idle" ? "loading" : status) : "idle" };
}
