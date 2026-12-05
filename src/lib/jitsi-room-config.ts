// A sala ao vivo no navegador, a parte pura (docs/30 §5.4, §6.2, §6.3, §8.1, §8.4 e D26): o hostname do Jitsi
// proprio (nunca meet.jit.si), o endereco do external_api.js, o `allow` do iframe, o configOverwrite por papel
// (aluno sem chat, enquetes e reacoes do Jitsi, sempre mudo ao entrar, camera ate 360p e so com allow_student_camera;
// apresentador e co-apresentador com o palco em 720p ou 1080p e a tela a 30 ou 15 quadros), os sinais do IFrame API
// que a pagina escuta, a traducao de um sinal para o lote de POST .../room-events (so codigos, nunca texto: docs/30
// §5.1) e quando pedir outro token. Sem imports: o next.config.ts (Permissions-Policy), o hook
// src/components/webinars/use-jitsi-meet.ts, as telas e os testes (node --test) carregam este arquivo direto.
// Nenhuma frase de tela aqui (elas ficam em src/lib/webinar-copy.ts) e nada cita o Jitsi para o aluno (D2).

/** O hostname do Jitsi proprio quando WEBINAR_MEET_DOMAIN nao veio no build (so para a Permissions-Policy; A9). */
export const DEFAULT_MEET_DOMAIN = "meet.bunker707.com.br";

/** Os papeis da sala (o mesmo ROOM_ROLES de src/server/webinars/jitsi-token.ts, repetido para nao puxar node:crypto). */
export type LiveRoomRole = "co_host" | "host" | "student" | "team";

/** O que o card Qualidade e o card Sala decidem para o iframe (docs/30 §2.2 e D26). */
export type LiveEmbedSettings = { allowStudentCamera: boolean; screenFps: 15 | 30; stage: 720 | 1080 };

/** O tema da sala (docs/31 V2-12): a escolha da pessoa, guardada no navegador dela; escuro por padrao. */
export type LiveRoomTheme = "dark" | "light";
/**
 * Os layouts do video que o motor permite (docs/31 V2-16): o palco com a coluna de miniaturas, o palco com a fileira
 * embaixo, a grade (tile view, ligada por comando depois de entrar) e o palco duplo (ate 2 no palco, stage filmstrip).
 */
export type LiveRoomLayout = "grid" | "stage" | "stage_bottom" | "stage_duo";
/** O visual pedido por pessoa (docs/31 §3): entra no iframe pelo interfaceConfig e, o tema, pelo hash (o CSS da instancia le). */
export type LiveEmbedLook = { layout?: LiveRoomLayout | null; theme?: LiveRoomTheme | null };
export const DEFAULT_LOOK: Readonly<Required<{ [K in keyof LiveEmbedLook]: NonNullable<LiveEmbedLook[K]> }>> = { layout: "stage", theme: "dark" };
const ROOM_THEMES: readonly LiveRoomTheme[] = ["dark", "light"];
const ROOM_LAYOUTS: readonly LiveRoomLayout[] = ["grid", "stage", "stage_bottom", "stage_duo"];
/**
 * O fundo atras do video grande nos dois temas: preto, como num player. Aparece quando sobra espaco: na tela
 * compartilhada (nunca cortada) e quando a camera precisaria de mais de 30 % de zoom para preencher o palco.
 */
export const STAGE_BACKGROUND = "#000000";
/**
 * A coluna de miniaturas (Palco, Palco duplo e a grade), conferido na tag fixada (docs/31 §3): `filmstrip.initialWidth`
 * grava a largura na entrada e, com a coluna "redimensionavel" (o puxador fica invisivel pelo CSS da instancia) e pelo
 * menos 180 px, o motor estreita o video grande em vez de cobrir a borda dele com as miniaturas (LargeVideo.web.tsx).
 * Com a coluna redimensionavel a miniatura remota tem sempre 120 px de altura e a local tem largura / 16:9 (floor), por
 * isso 213 px (119 x 120). A coluna e redimensionavel sem toque sempre, e com toque so a partir de 920 px (ai o
 * puxador ocupa 21 px, nao 9). O motor limita a coluna a (largura do iframe - 800), mas so quando a janela redimensiona
 * (CLIENT_RESIZED), nao na entrada: ao abrir, a coluna fica com 213 px em qualquer largura; depois do primeiro resize o
 * iframe precisa de 1013 px para a coluna inteira e, abaixo de 980 px, as miniaturas voltam a flutuar sobre o video
 * (resizeFilmStrip muda so a largura atual; no proximo resize o motor volta a esta). A pagina trata isso na fase 1:
 * mede o iframe e esconde a coluna (toggleFilmStrip) abaixo de FILMSTRIP_COLUMN_MIN_FRAME.
 */
export const FILMSTRIP_COLUMN_WIDTH = 213;
/**
 * A menor largura do iframe com a coluna de miniaturas inteira ao lado do video grande (docs/31 V2-A5): o motor limita
 * a coluna a (largura - 800) depois do primeiro resize, entao abaixo de 1013 px a sala esconde a coluna (toggleFilmStrip)
 * e o video grande fica com a largura toda; no celular (o iframe de cerca de 374 px) ela tambem some.
 */
export const FILMSTRIP_COLUMN_MIN_FRAME = 800 + FILMSTRIP_COLUMN_WIDTH;
/** A altura das miniaturas na fileira embaixo (FILM_STRIP_MAX_HEIGHT vale como altura no horizontal); 16:9. */
export const THUMBNAIL_HEIGHT = 120;
export const THUMBNAIL_RATIO = 16 / 9;
/**
 * A chave que leva o tema no hash do iframe (`#config.bunkerTheme="light"`). O app descarta chaves fora da whitelist,
 * mas o hash fica na URL e o custom-config.js da instancia o le antes do app subir (docs/31 §3).
 */
export const THEME_HASH_KEY = "bunkerTheme";

/** O visual conferido: valor desconhecido ou ausente vira o padrao (escuro, palco). */
export function normalizeLook(look?: LiveEmbedLook | null): { layout: LiveRoomLayout; theme: LiveRoomTheme } {
  const theme = look?.theme && ROOM_THEMES.includes(look.theme) ? look.theme : DEFAULT_LOOK.theme;
  const layout = look?.layout && ROOM_LAYOUTS.includes(look.layout) ? look.layout : DEFAULT_LOOK.layout;
  return { layout, theme };
}

/** Teto da camera do aluno e da Equipe fora do palco (D26). */
export const STUDENT_CAMERA_MAX_HEIGHT = 360;
/** Cada um recebe no maximo o palco + 8 miniaturas (custom-config.js: channelLastN = 9). */
export const CHANNEL_LAST_N = 9;
/**
 * O que o iframe precisa para camera, microfone, tela, som, tela cheia e a escolha do alto-falante (docs/30 §6.3 e
 * §8.4): `speaker-selection` deixa o iframe trocar a saida de som (setAudioOutputDevice) nos navegadores que pedem
 * essa permissao; o padrao da pagina para ela ja e a propria origem, entao a Permissions-Policy nao muda.
 */
export const JITSI_IFRAME_ALLOW = "camera; microphone; display-capture; autoplay; fullscreen; speaker-selection";
/** Pede outro join-token este tanto antes do `exp` (docs/30 §5.4: a pagina faz isso sozinha). */
export const TOKEN_REFRESH_BEFORE_MS = 5 * 60_000;
/** Depois de quantas tentativas a sala mostra "Não conseguimos voltar. Tentar de novo" (docs/30 §1.3). */
export const RECONNECT_ATTEMPTS = 3;

const HOSTNAME = /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const FOREIGN_MEET = /(^|\.)(jit\.si|8x8\.vc|jitsi\.net)$/;

/** O hostname do Jitsi proprio a partir do ambiente (WEBINAR_MEET_DOMAIN), em minusculas; invalido ou de terceiro = nulo. */
export function meetDomainOf(value: string | null | undefined): string | null {
  const text = (value ?? "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/+$/, "");
  if (!HOSTNAME.test(text) || FOREIGN_MEET.test(text)) {
    return null;
  }
  return text;
}

/** A origem exata do Jitsi proprio (Permissions-Policy, conferencia de mensagens). */
export function meetOrigin(domain: string): string {
  return `https://${domain}`;
}

/** O external_api.js sempre do nosso hostname, nunca de meet.jit.si (D2, D18). */
export function externalApiUrl(domain: string): string {
  return `${meetOrigin(domain)}/external_api.js`;
}

/** A Permissions-Policy das paginas da sala: camera, microfone e tela para a propria origem e o Jitsi proprio (I10). */
export function meetPermissionsAllowList(domain: string | null): string {
  return domain ? `(self "${meetOrigin(domain)}")` : "()";
}

/**
 * A barra do iframe por papel na pagina da sala (docs/30 §6.3; a superficie "room" de liveConfigOverwrite): o
 * apresentador e o co-apresentador que entram pela pagina do aluno usam a do iframe (microfone, camera, tela, mao,
 * participantes, gravar so o host, seguranca, fundo, configuracoes e sair; a engrenagem abre so a aba de aparelhos,
 * liveInterfaceConfigOverwrite); aluno e Equipe usam so a nossa. No console (a superficie "console"), quem apresenta
 * tambem usa a nossa barra (docs/31 V2-14) e o liveConfigOverwrite troca esta lista pela vazia (ou so pelo botao de
 * tela do motor, consoleScreenShareMode). Os controles de Zoom (silenciar todos, fechar cameras, liberar, remover,
 * trancar, destacar) sao botoes nossos que chamam executeCommand.
 */
export function toolbarButtonsFor(role: LiveRoomRole, settings: Pick<LiveEmbedSettings, "allowStudentCamera">): string[] {
  switch (role) {
    case "host":
      return ["microphone", "camera", "desktop", "raisehand", "participants-pane", "recording", "security", "select-background", "settings", "hangup"];
    case "co_host":
      return ["microphone", "camera", "desktop", "raisehand", "participants-pane", "security", "select-background", "settings", "hangup"];
    default:
      // Aluno e Equipe: a barra e a NOSSA (Reagir, Levantar a mão, Câmera, Microfone depois de liberado, Tela cheia,
      // Som, Configurações com os aparelhos depois do consentimento), que chama executeCommand e a api. Assim o primeiro clique na camera passa pelo aviso de gravacao (docs/30 §8.5,
      // D4) e o microfone pelo Falar / Agora não; a barra do iframe some. `allowStudentCamera` decide o NOSSO botao
      // (e o apresentador liga a moderacao de video no webinario sem camera de aluno).
      void settings;
      return [];
  }
}

/**
 * A altura maxima do video que cada papel envia (D26): palco 720p/1080p, o resto 360p. As versoes menores que saem junto
 * (360p e 720p com o palco em 1080p, D149) e as taxas de cada uma nao passam por aqui: sao da instancia do motor
 * (infra/jitsi/web/bunker707-degraus.js e os VIDEOQUALITY_BITRATE_* do .env dela).
 */
export function sendHeightFor(role: LiveRoomRole, settings: Pick<LiveEmbedSettings, "stage">): number {
  return role === "host" || role === "co_host" ? settings.stage : STUDENT_CAMERA_MAX_HEIGHT;
}

/** Apresentador e co-apresentador: a barra do iframe, a engrenagem so com os aparelhos e a barra sempre visivel. */
function presents(role: LiveRoomRole | null | undefined): boolean {
  return role === "host" || role === "co_host";
}

/** Onde o iframe entra: a pagina da sala (o aluno, e quem apresenta por ela) ou o console de quem apresenta. */
export type LiveEmbedSurface = "console" | "room";

/** O motor calado na pagina da sala (V2-20): sem avisos, sem o selo do topo e, para a plateia, sem o som da mao. */
function roomEngineQuiet(audience: boolean): Record<string, unknown> {
  return {
    conferenceInfo: { alwaysVisible: [], autoHide: [] },
    ...(audience ? { disabledSounds: ["RAISE_HAND_SOUND"] } : {}),
    notifications: []
  };
}

/**
 * O que o motor deixa de mostrar no console de quem apresenta (teste do produtor de 12/11/2026, docs/30 D95; docs/31
 * §15.5): o aviso "{nome} Gostaria de participar." com o "Ver participantes" (a mao levantada: a chave
 * `notify.raisedHand`, lida em base/participants/middleware.ts da tag fixada) e o selo do motor no topo do video (o
 * "✋ 1" amarelo das maos e o da gravacao, conferenceInfo). O console ja mostra os dois por conta propria: o numero na
 * aba Mãos e no botao da barra, e os selos Ao vivo e Gravando do palco. Os outros avisos do motor continuam (a gravacao
 * que nao comecou, a tela negada, V2-A59), vestidos pela folha da instancia; o som da mao continua para quem apresenta.
 */
export const CONSOLE_DISABLED_NOTIFICATIONS: readonly string[] = ["notify.raisedHand"];

function consoleEngineTrim(): Record<string, unknown> {
  return {
    conferenceInfo: { alwaysVisible: [], autoHide: [] },
    disabledNotifications: [...CONSOLE_DISABLED_NOTIFICATIONS]
  };
}

/**
 * Quem desenha o Compartilhar tela de quem apresenta no console (docs/31 V2-14 e V2-A39): o nosso circulo da barra
 * (toggleShareScreen pelo IFrame API) ou o botao de tela do proprio motor (toolbarButtons ["desktop"], que aparece ao
 * passar o mouse no video).
 */
export type ConsoleScreenShareMode = "engine" | "ours";

const CHROMIUM = /\b(?:Chrome|Chromium)\/\d/;
const NOT_CHROMIUM = /\b(?:Firefox|FxiOS)\//;
/** O celular e o tablet: o Chrome do Android traz "Chrome/" mas nao tem getDisplayMedia. */
const MOBILE = /\b(?:Android|Mobile)\b/;

/**
 * O Compartilhar tela de quem apresenta no console, pelo navegador (docs/31 V2-A39), ate o spike da tela (§5.3)
 * confirmar ou trocar: o nosso circulo so nos navegadores de computador com Chromium (Chrome, Edge, Opera, Brave, que
 * trazem "Chrome/" no userAgent), onde o getDisplayMedia pedido pelo comando dentro do iframe de outra origem foi
 * conferido; no Firefox, no Safari, em todo navegador do iPhone e do iPad (o Chrome de la e WebKit, "CriOS/") e no
 * Android, o botao do proprio motor. No celular e no tablet nao ha tela compartilhada: sem getDisplayMedia o motor nao
 * age no comando nem mostra o botao dele (isDesktopSharingEnabled), e o nosso circulo seria um botao que nao faz nada.
 * Sem o userAgent, o do motor, que funciona em todos. O recurso tambem conta: sem o getDisplayMedia na pagina
 * (`displayMedia` falso), o do motor, mesmo com o userAgent de computador (o Chrome do Android ou do tablet no "site para
 * computador" manda o de Linux, sem Android nem Mobile). Lido uma vez no navegador, nunca no servidor.
 */
export function consoleScreenShareMode(userAgent: string | null | undefined, features: { displayMedia?: boolean } = {}): ConsoleScreenShareMode {
  const agent = typeof userAgent === "string" ? userAgent : "";
  if (features.displayMedia === false) {
    return "engine";
  }
  return CHROMIUM.test(agent) && !NOT_CHROMIUM.test(agent) && !MOBILE.test(agent) ? "ours" : "engine";
}

/**
 * O que o ⋮ da miniatura do motor avisa em vez de fazer, no console de quem apresenta (docs/31 V2-14 e V2-A29): o
 * "Pedir para ligar o microfone" vira o nosso Liberar e o Remover passa pelo nosso servidor (o registro da sessao)
 * antes do kickParticipant. O motor manda o participantMenuButtonClick { key, participantId, preventExecution }.
 */
export const CONSOLE_PARTICIPANT_MENU_BUTTONS = [
  { key: "ask-unmute", preventExecution: true },
  { key: "kick", preventExecution: true }
] as const;

/**
 * O configOverwrite do iframe (docs/30 §5.4, §6.3, §8.1 e D26). O chat, as enquetes e as reacoes do Jitsi ficam
 * sempre desligados (D5: sao os nossos); todo mundo entra mudo e com a camera fechada; o aluno nao tem menu sobre
 * ninguem nem silencia ninguem; o nome vem do token. `startSilent` nunca entra: ele corta o som que o aluno RECEBE.
 * A barra de quem apresenta fica sempre visivel (`toolbarConfig.alwaysVisible`): as setinhas de microfone e camera e a
 * engrenagem nao somem depois de alguns segundos.
 * Aluno e Equipe entram com `disableInitialGUM`: sem ele o Jitsi captura o microfone na entrada (so para as
 * estatisticas) e o navegador pede a permissao antes do aviso de gravacao e antes de o apresentador liberar (§1.3,
 * §8.5); o toggleAudio depois do Falar e o toggleVideo depois do aviso da camera pedem a permissao na hora certa. O
 * aluno bate sozinho na sala de espera (`lobby.autoKnock`): com a sala trancada ou a Sala de espera ligada, ele fica
 * na fila sem precisar achar o botao do iframe.
 * No console (`surface` "console", docs/31 V2-14), o Apresentador e o co-apresentador usam a NOSSA barra: o iframe
 * deles fica sem a barra do motor (`toolbarButtons` vazio, ou so o botao de tela do motor onde o nosso circulo nao
 * vale, `screenShare` "engine"), sem o `toolbarConfig` e sem os atalhos (o ESPACO, que liga o microfone enquanto
 * aperta, e o F, que esconderia a coluna de todos pelo seguir a visao), e o ⋮ da miniatura avisa o Liberar e o Remover
 * em vez de faze-los (CONSOLE_PARTICIPANT_MENU_BUTTONS). A pagina da sala (`surface` "room", o padrao) fica como era,
 * inclusive para quem apresenta por ela.
 */
export function liveConfigOverwrite(
  role: LiveRoomRole,
  settings: LiveEmbedSettings,
  lookInput?: LiveEmbedLook | null,
  surface: LiveEmbedSurface = "room",
  screenShare: ConsoleScreenShareMode = "ours"
): Record<string, unknown> {
  const height = sendHeightFor(role, settings);
  const student = role === "student";
  const audience = role === "student" || role === "team";
  const look = normalizeLook(lookInput);
  // Quem apresenta no console: a barra e nossa (docs/31 V2-14).
  const ourPresenterBar = surface === "console" && presents(role);
  return {
    ...(audience ? { disableInitialGUM: true } : {}),
    ...(student ? { lobby: { autoKnock: true } } : {}),
    // O tema vai no hash para o CSS da instancia (docs/31 §3); o app ignora a chave, que fica fora da whitelist.
    [THEME_HASH_KEY]: look.theme,
    breakoutRooms: { hideAddRoomButton: true, hideAutoAssignButton: true, hideJoinRoomButton: true },
    channelLastN: CHANNEL_LAST_N,
    // Na pagina da sala, nenhum aviso do motor na tela, para nenhum papel (docs/31 V2-20, a sala no estilo do YouTube):
    // os que importam viram o aviso da pagina (RoomSnackbar) pelo notificationTriggered, que o motor manda mesmo com o
    // aviso escondido (notifications/actions.ts:143-145 da tag fixada; configWhitelist.ts:190). Sai tambem o selo do
    // motor no topo (o "✋ 1" das maos e o de gravacao: conferenceInfo, configWhitelist.ts:80), que o palco ja tem nos
    // selos da pagina, e, para o aluno e a Equipe, o som da mao de cada aluno para a turma (disabledSounds,
    // configWhitelist.ts:102). Tudo na montagem, sem mexer na instancia. O console nao cala os avisos (ninguem la ouve o
    // notificationTriggered, e quem apresenta continua vendo a gravacao que nao comecou e a tela negada, V2-A59): ele so
    // tira o aviso da mao levantada e o selo do motor no topo, que ja mostra por conta propria (consoleEngineTrim, D95).
    ...(surface === "room" ? roomEngineQuiet(audience) : consoleEngineTrim()),
    // Sem o dialogo "A chamada foi encerrada" do motor quando quem apresenta encerra a live (teste do produtor de
    // 12/11/2026, docs/30 D97; docs/31 §15.6): com a chave em falso o motor so desliga e avisa o readyToClose
    // (base/conference/middleware.web.ts e conference.js da tag fixada; configWhitelist.ts:192), e a pagina mostra a
    // tela dela de live encerrada. Vale na sala e no console (o co-apresentador tambem via o dialogo).
    notifyOnConferenceDestruction: false,
    // O nome/selo que o motor escreve na base do video grande (StageParticipantNameLabel) sai: os selos do palco sao da
    // pagina (docs/31 V2-4).
    hideDominantSpeakerBadge: true,
    // Sem a grade automatica do motor: com 3 ou mais pessoas ele abriria a grade sozinho, e o "seguir a visao" do host a
    // levaria a todos. A Grade e por comando (setTileView), e o valor explicito vence esta chave (video-layout/functions.any.ts).
    disableTileView: true,
    // O indicador de conexao nas miniaturas: esta chave do config vale sempre; CONNECTION_INDICATOR_DISABLED e a legada.
    connectionIndicators: { disabled: true },
    // A coluna com a largura fixada na entrada (o video grande ao lado, nao por baixo) e, no palco duplo, 2 no palco;
    // a fileira embaixo com o tamanho do interfaceConfig.
    filmstrip:
      look.layout === "stage_bottom"
        ? { disableResizable: true, stageFilmstripParticipants: 1 }
        : { alwaysShowResizeBar: false, disableResizable: false, initialWidth: FILMSTRIP_COLUMN_WIDTH, stageFilmstripParticipants: look.layout === "stage_duo" ? 2 : 1 },
    // A grade mostra no maximo o que cada um recebe (o palco + 8 miniaturas, D26).
    tileView: { numberOfVisibleTiles: CHANNEL_LAST_N },
    constraints: { video: { height: { ideal: height, max: height, min: 180 } } },
    desktopSharingFrameRate: { max: settings.screenFps, min: 5 },
    // Quem apresenta fala sem o ganho automatico e sem a reducao de ruido do navegador (docs/30 D144; pedido do produtor de
    // 25/11/2026): o ganho subia o som entre as falas (a respiracao saia 18 dB mais alta, com a fala quase igual) e a
    // reducao estraga a voz de quem usa um bom microfone. O cancelamento de eco fica. O aluno fica como estava.
    ...(presents(role) ? { disableAGC: true, disableNS: true } : {}),
    disableChat: true,
    disableDeepLinking: true,
    disableInviteFunctions: true,
    disablePolls: true,
    disableReactions: true,
    disableRemoteMute: student,
    // Sem o "Flip" no menu da propria miniatura para o aluno e a Equipe: o espelho so pelo nosso painel, que guarda a
    // escolha na pagina (o iframe guarda o localFlipX dele e a api nao deixa ler; MIRROR_STORAGE_KEY).
    ...(audience ? { disableLocalVideoFlip: true } : {}),
    disableSelfView: false,
    // Sem atalhos do iframe para o aluno e a Equipe: a camera e o microfone so pela nossa barra (o aviso de gravacao).
    // No console, quem apresenta tambem fica sem eles: o microfone e a camera pela nossa barra.
    disableShortcuts: audience || ourPresenterBar,
    hideConferenceSubject: true,
    hideConferenceTimer: true,
    hideDisplayName: false,
    // So `prejoinConfig.enabled` esta na whitelist da tag fixada; o `prejoinPageEnabled` antigo era ignorado.
    prejoinConfig: { enabled: false },
    readOnlyName: true,
    // Sem conversa privada pelo menu da miniatura (D5: o chat e o nosso); "disablePrivateChat" na raiz nao existe na tag.
    remoteVideoMenu: { disableGrantModerator: true, disableKick: student || role === "team", disablePrivateChat: "all", disabled: student },
    // O Liberar e o Remover do ⋮ da miniatura pelos nossos (so no console de quem apresenta).
    ...(ourPresenterBar ? { participantMenuButtonsWithNotifyClick: CONSOLE_PARTICIPANT_MENU_BUTTONS.map((button) => ({ ...button })) } : {}),
    resolution: height,
    startWithAudioMuted: true,
    startWithVideoMuted: true,
    ...(presents(role) && !ourPresenterBar ? { toolbarConfig: { alwaysVisible: true } } : {}),
    toolbarButtons: ourPresenterBar ? (screenShare === "engine" ? ["desktop"] : []) : toolbarButtonsFor(role, settings)
  };
}

/**
 * O interfaceConfigOverwrite (so chaves da lista permitida do IFrame API; a marca sai pelo custom-interface_config.js).
 * Quem apresenta abre a engrenagem do iframe so na aba de aparelhos (`SETTINGS_SECTIONS: ['devices']`: sem as abas de
 * moderador, perfil e idioma, que o console ja decide). O aluno e a Equipe nao tem engrenagem (a barra deles e a nossa);
 * sem o papel (a chamada antiga), o mesmo do aluno.
 */
export function liveInterfaceConfigOverwrite(role?: LiveRoomRole | null, lookInput?: LiveEmbedLook | null): Record<string, unknown> {
  const look = normalizeLook(lookInput);
  return {
    // O visual da V2 (docs/31 §3): a camera preenche o palco cortando ate 30 % (both + MAXIMUM_ZOOMING_COEFFICIENT da
    // tag) e o que sobra e preto liso (sem a copia desfocada do video por tras), sem o indicador de conexao nem o
    // rotulo de qualidade, as miniaturas em 16:9, e a fileira na coluna (palco, grade, palco duplo) ou embaixo.
    // Legada (a tag so a traduz quando o config nao define connectionIndicators); o configOverwrite manda a chave nova.
    CONNECTION_INDICATOR_DISABLED: true,
    DEFAULT_BACKGROUND: STAGE_BACKGROUND,
    DISABLE_JOIN_LEAVE_NOTIFICATIONS: true,
    DISABLE_VIDEO_BACKGROUND: true,
    FILM_STRIP_MAX_HEIGHT: THUMBNAIL_HEIGHT,
    LOCAL_THUMBNAIL_RATIO: THUMBNAIL_RATIO,
    // MOBILE_APP_PROMO fica fora da whitelist do iframe (a tag ignora); a instancia ja desliga no custom-interface_config.js.
    REMOTE_THUMBNAIL_RATIO: THUMBNAIL_RATIO,
    ...(presents(role) ? { SETTINGS_SECTIONS: ["devices"] } : {}),
    SHOW_CHROME_EXTENSION_BANNER: false,
    VERTICAL_FILMSTRIP: look.layout !== "stage_bottom",
    VIDEO_LAYOUT_FIT: "both",
    VIDEO_QUALITY_LABEL_DISABLED: true
  };
}

/** Os sinais do IFrame API que a pagina escuta (docs/30 §6.3); os comandos ficam com quem comanda a sala. */
export const JITSI_LISTENED_EVENTS = [
  "videoConferenceJoined",
  "videoConferenceLeft",
  "participantJoined",
  "participantLeft",
  "participantRoleChanged",
  "raiseHandUpdated",
  "dominantSpeakerChanged",
  "audioMuteStatusChanged",
  "videoMuteStatusChanged",
  "moderationParticipantApproved",
  // A equipe recolheu o microfone (o "Tirar do palco" e o Silenciar do console mandam rejectParticipant de audio): o
  // Microfone sai da barra do aluno mesmo ja desligado, quando nenhum mudo chega (docs/31 V2-19). Nao vai ao servidor
  // (toRoomEvent devolve nulo): o silencio da equipe ja vira linha pelo audioMuteStatusChanged.
  "moderationParticipantRejected",
  "recordingStatusChanged",
  "knockingParticipant",
  // O "Abaixar a mão" do console chega ao aluno por sendEndpointTextMessage (o IFrame API nao abaixa a mao de outro).
  "endpointTextMessageReceived",
  "errorOccurred",
  "readyToClose",
  // O painel Configurações (use-jitsi-devices.ts): a lista de aparelhos mudou (um fone entrou ou saiu) e o navegador
  // recusou o microfone ou a camera (o aviso na barra). Nenhum dos tres vai ao servidor (toRoomEvent devolve nulo).
  "deviceListChanged",
  "micError",
  "cameraError",
  // A visao do video (docs/31 V2-16 e V2-A5): a grade ligada ou desligada (o setTileView do aluno, ou o seguir a visao da
  // equipe) e a coluna de miniaturas na tela ou escondida (o toggleFilmStrip pela largura do iframe). O botao da barra
  // diz o que o motor mostra; nenhum dos dois vai ao servidor (toRoomEvent devolve nulo).
  "tileViewChanged",
  "filmstripDisplayChanged",
  // Quem esta no video grande mudou (o destaque da equipe, o orador, a tela compartilhada): o selo "{nome} ·
  // Apresentador" do palco so fica com alguem da equipe ali (docs/31 V2-4). O motor manda sem dados (o id fica no IFrame
  // API); nao vai ao servidor (toRoomEvent devolve nulo).
  "largeVideoChanged",
  // Um aviso que o motor teria mostrado (o configOverwrite manda notifications: [], e o motor avisa mesmo assim): so as
  // chaves da lista fechada viram o aviso da pagina (engineNoticeOf, room-snackbar-model.ts), nunca o texto do motor.
  // Dispara pouco, e nao vai ao servidor (toRoomEvent devolve nulo). Os sinais so do console ficam em CONSOLE_EXTRA_EVENTS.
  "notificationTriggered",
  // A moderacao de audio ou de video ligou ou desligou ({ enabled, mediaType }): o microfone sozinho (docs/31 caminho
  // A) so abre com a de audio desligada, e o console de quem apresenta a desliga quando a politica liga (sem teto desde
  // 11/11/2026, D84). Dispara pouco (so quando a equipe muda a moderacao) e nao vai ao servidor (toRoomEvent devolve nulo).
  "moderationStatusChanged"
] as const;
export type JitsiListenedEvent = (typeof JITSI_LISTENED_EVENTS)[number];

/**
 * Os sinais que so o console de quem apresenta escuta, alem dos da sala: o console monta com
 * [...JITSI_LISTENED_EVENTS, ...CONSOLE_EXTRA_EVENTS] e a pagina do aluno nao os registra (cada sinal registrado passa
 * pela fila da sala em toda pagina de aluno). Nenhum vai ao servidor (toRoomEvent devolve nulo).
 * - contentSharingParticipantsChanged: os ids donos das faixas de tela nao mudas, no payload { data: string[] }
 *   (API.js:1742-1747 da tag stable-11248), para o vigia da tela do console (docs/31 §5.4).
 * - screenSharingStatusChanged: a propria tela de quem apresenta ({ on, details }), o estado do Compartilhar tela da
 *   barra (docs/31 V2-14); o seletor de tela cancelado nao avisa nada.
 * - participantMuted: o mudo de cada faixa remota ({ id, isMuted, mediaType }), que sai uma vez por faixa na entrada e
 *   a cada troca (a lista de Pessoas do console); numa sala cheia, sao muitos, por isso so o console registra.
 * - participantMenuButtonClick: o ⋮ da miniatura avisou um item em vez de faze-lo ({ key, participantId,
 *   preventExecution }, CONSOLE_PARTICIPANT_MENU_BUTTONS).
 */
export const CONSOLE_EXTRA_EVENTS = ["contentSharingParticipantsChanged", "screenSharingStatusChanged", "participantMuted", "participantMenuButtonClick"] as const;
export type ConsoleListenedEvent = JitsiListenedEvent | (typeof CONSOLE_EXTRA_EVENTS)[number];

/**
 * O sinal que o console manda (sendEndpointTextMessage, com o texto JSON { type }) para o aluno abaixar a propria mao:
 * o IFrame API nao tem comando para abaixar a mao de outro participante (docs/30 §1.4).
 */
export const LOWER_HAND_SIGNAL = "bunker707:lower-hand";

/**
 * O sinal que o console do Apresentador manda a todos (sendEndpointTextMessage com o destino vazio, texto JSON
 * { type, on }) quando a reserva "Gravar no navegador" liga ou desliga: a gravacao local so avisa o navegador de quem
 * grava, e o selo Gravando do aluno precisa aparecer na hora (a sessao relida tambem traz, em ate 60 s).
 */
export const RECORDING_SIGNAL = "bunker707:recording";

/**
 * Os participantes simulados desenhados pelo proprio motor (docs/30 D120): o tipo da mensagem que a pagina manda ao
 * iframe (window.postMessage, aceita pelo infra/jitsi/web/bunker707-plateia.js so de quem montou o iframe), o teto de
 * miniaturas e o formato do id de cada simulado. Os tres sao os mesmos do arquivo da instancia (a guarda confere).
 */
export const AUDIENCE_FRAME_MESSAGE = "bunker707:plateia";
export const AUDIENCE_TILES_MAX = 300;
const SIMULATED_PARTICIPANT_ID = /^sim[pg][0-9a-z]{1,16}$/;

/** O id e de um participante simulado (nunca de uma pessoa na sala: os ids do motor sao 8 caracteres de 0-9a-f). */
export function isSimulatedParticipantId(value: unknown): value is string {
  return typeof value === "string" && SIMULATED_PARTICIPANT_ID.test(value);
}

/**
 * O sinal do iframe fala de um participante simulado (o `id` do payload): a pagina o descarta antes de qualquer conta.
 * O motor avisa a entrada e a saida de cada simulado como avisa as de uma pessoa, e nada na pagina (a lista de quem
 * esta na sala, os papeis, a mao, o que vai ao servidor) pode contar um deles.
 */
export function aboutSimulatedParticipant(payload: unknown): boolean {
  return Boolean(payload) && typeof payload === "object" && isSimulatedParticipantId((payload as Record<string, unknown>).id);
}

/** Uma pessoa simulada como a pagina a conhece: o id no nosso formato, o nome e a foto (so do nosso bucket) ou nula. */
export type AudienceTilePerson = { id: string; name: string; photoUrl: string | null };

/**
 * A mensagem para o iframe: a lista inteira que vale agora, na ordem (a foto primeiro, quem montou a lista ja ordenou).
 * `relay`: o console de quem modera nao desenha ninguem; o arquivo da instancia so repassa a lista ao gravador.
 */
export function audienceFrameMessage(people: readonly AudienceTilePerson[], relay = false): { people: { id: string; name: string; photo: string }[]; relay?: true; type: string } {
  const list = people.slice(0, AUDIENCE_TILES_MAX).map((person) => ({ id: person.id, name: person.name, photo: person.photoUrl ?? "" }));
  return relay ? { people: list, relay: true, type: AUDIENCE_FRAME_MESSAGE } : { people: list, type: AUDIENCE_FRAME_MESSAGE };
}

/**
 * O modo da gravacao (docs/30 A63 e D125): "sala", a gravacao de sempre (a pagina do motor como ela e), ou "tela", o
 * Gravar para Live gravada (so a tela compartilhada e a voz de quem modera). O console manda o modo ao iframe antes de
 * gravar (RECORDING_MODE_MESSAGE, aceito pelo infra/jitsi/web/bunker707-gravacao.js so de quem montou o iframe), e o
 * iframe avisa o modo que o gravador aplicou (RECORDING_APPLIED_MESSAGE). Os dois tipos sao os mesmos do arquivo da
 * instancia (o teste confere).
 */
export type RecordingMode = "sala" | "tela";
export const RECORDING_MODE_MESSAGE = "bunker707:gravacao";
export const RECORDING_APPLIED_MESSAGE = "bunker707:gravacao-aplicada";

/** A mensagem que pede o modo ao iframe. */
export function recordingModeMessage(mode: RecordingMode): { modo: RecordingMode; type: string } {
  return { modo: mode, type: RECORDING_MODE_MESSAGE };
}

/**
 * O modo que o gravador aplicou, pela mensagem do iframe: "sala", "tela" ou nulo (sem gravador na sala); undefined
 * quando a mensagem nao e esse aviso (outro tipo, ou um modo que nao existe).
 */
export function appliedRecordingModeOf(data: unknown): RecordingMode | null | undefined {
  if (!data || typeof data !== "object" || (data as { type?: unknown }).type !== RECORDING_APPLIED_MESSAGE) {
    return undefined;
  }
  const mode = (data as { modo?: unknown }).modo;
  return mode === "sala" || mode === "tela" ? mode : mode === null ? null : undefined;
}

/**
 * A gravacao no computador de quem apresenta, mandada pelo console (docs/30 D142): o console manda os pedidos ao iframe
 * (LOCAL_RECORDING_MESSAGE, aceitos pelo infra/jitsi/web/bunker707-local.js so de quem montou o iframe) e recebe o estado
 * e os pedacos do arquivo. O tipo e o mesmo do arquivo da instancia (a guarda confere).
 */
export const LOCAL_RECORDING_MESSAGE = "bunker707:gravacao-local";
export type LocalRecordingRequest = "comecar" | "guardado" | "ola" | "parar" | "sem-disco";

export function localRecordingMessage(pedido: LocalRecordingRequest, nome?: string): { nome?: string; pedido: LocalRecordingRequest; type: string } {
  return nome === undefined ? { pedido, type: LOCAL_RECORDING_MESSAGE } : { nome, pedido, type: LOCAL_RECORDING_MESSAGE };
}

export type LocalRecordingFrameState = {
  bytes: number;
  /** O microfone em uso e o tratamento que o navegador aplicou, em texto; nulo com o microfone desligado. */
  mic: string | null;
  /** Quem esta no iframe modera e o navegador grava. */
  ready: boolean;
  recording: boolean;
  fps: number | null;
  lost: number;
  seconds: number;
};

export type LocalRecordingFrameEvent =
  | { kind: "chunk"; bytes: ArrayBuffer; name: string }
  | { kind: "end"; name: string; report: string; seconds: number }
  | { kind: "counts"; line: string; name: string; notes: string | null }
  | { kind: "failed"; name: string | null; reason: string }
  | { kind: "open"; name: string; type: string }
  | { kind: "started"; name: string }
  | { kind: "state"; state: LocalRecordingFrameState };

const LOCAL_RECORDING_FRAME_NAME = /^gravacao-local-\d{4}-\d{2}-\d{2}-\d{6}\.(mp4|webm)$/;

function countOf(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0;
}

/** O aviso do iframe sobre a gravacao no computador; undefined quando a mensagem nao e esse aviso (ou veio torta). */
export function localRecordingEventOf(data: unknown): LocalRecordingFrameEvent | undefined {
  if (!data || typeof data !== "object" || (data as { type?: unknown }).type !== LOCAL_RECORDING_MESSAGE) {
    return undefined;
  }
  const raw = data as Record<string, unknown>;
  const name = typeof raw.nome === "string" && LOCAL_RECORDING_FRAME_NAME.test(raw.nome) ? raw.nome : null;
  switch (raw.tipo) {
    case "estado":
      return {
        kind: "state",
        state: {
          bytes: countOf(raw.bytes),
          fps: typeof raw.quadros === "number" && Number.isFinite(raw.quadros) ? raw.quadros : null,
          lost: countOf(raw.perdidos),
          mic: typeof raw.microfone === "string" ? raw.microfone.slice(0, 400) : null,
          ready: raw.pode === true,
          recording: raw.gravando === true,
          seconds: countOf(raw.segundos)
        }
      };
    case "abrir":
      return name ? { kind: "open", name, type: typeof raw.formato === "string" ? raw.formato.slice(0, 80) : "" } : undefined;
    case "comecou":
      return name ? { kind: "started", name } : undefined;
    case "pedaco":
      return name && raw.bytes instanceof ArrayBuffer ? { bytes: raw.bytes, kind: "chunk", name } : undefined;
    case "contas":
      return name && typeof raw.linha === "string" ? { kind: "counts", line: raw.linha.slice(0, 400), name, notes: typeof raw.notas === "string" ? raw.notas.slice(0, 2000) : null } : undefined;
    case "fim":
      return name ? { kind: "end", name, report: typeof raw.relatorio === "string" ? raw.relatorio.slice(0, 20_000) : "", seconds: countOf(raw.segundos) } : undefined;
    case "falhou":
      return { kind: "failed", name, reason: typeof raw.motivo === "string" ? raw.motivo.slice(0, 200) : "" };
    default:
      return undefined;
  }
}

/** Os nomes que POST .../room-events aceita (o mesmo ROOM_EVENT_NAMES de src/server/webinars/live-schemas.ts). */
export type RoomEventSignal =
  | "audioMuteStatusChanged"
  | "errorOccurred"
  | "participantRoleChanged"
  | "raiseHandUpdated"
  | "recordingStatusChanged"
  | "videoConferenceJoined"
  | "videoConferenceLeft"
  | "videoMuteStatusChanged";

export type RoomEventItem = { at: string; data?: Record<string, boolean | number | string | null>; name: RoomEventSignal };

const PARTICIPANT_ID = /^[0-9a-z-]{1,40}$/i;
const ERROR_CODE = /^[a-z0-9._-]{1,80}$/i;

function field(payload: unknown, key: string): unknown {
  return payload && typeof payload === "object" ? (payload as Record<string, unknown>)[key] : undefined;
}

function code(value: unknown): string | null {
  return typeof value === "string" && ERROR_CODE.test(value) ? value : null;
}

/**
 * Um sinal do iframe para o lote de POST .../room-events: so os codigos combinados (docs/30 §5.1), nunca nome, texto ou
 * mensagem de erro. A mao levantada e o papel valem so quando sao do proprio participante (`ownId`); o resto vira nulo.
 * `extra.consented` acompanha a primeira camera ligada (o aceite do aviso de gravacao, D4).
 */
export function toRoomEvent(name: string, payload: unknown, input: { extra?: { consented?: boolean }; nowIso: string; ownId: string | null }): RoomEventItem | null {
  const at = input.nowIso;
  const id = field(payload, "id");
  const mine = typeof id === "string" && input.ownId !== null && id === input.ownId;
  switch (name) {
    case "videoConferenceJoined": {
      const participantId = typeof id === "string" && PARTICIPANT_ID.test(id) ? id : null;
      return { at, data: { participantId }, name };
    }
    case "videoConferenceLeft":
      return { at, name };
    case "raiseHandUpdated":
      return mine ? { at, data: { raised: Boolean(field(payload, "handRaised")) }, name } : null;
    case "audioMuteStatusChanged":
      return { at, data: { muted: field(payload, "muted") === true }, name };
    case "videoMuteStatusChanged":
      return { at, data: { consented: input.extra?.consented === true, muted: field(payload, "muted") === true }, name };
    case "participantRoleChanged": {
      const role = field(payload, "role");
      return mine && (role === "moderator" || role === "participant" || role === "none") ? { at, data: { role }, name } : null;
    }
    case "recordingStatusChanged":
      return { at, data: { on: field(payload, "on") === true }, name };
    case "errorOccurred": {
      const error = field(payload, "error") ?? payload;
      return { at, data: { code: code(field(error, "name")) ?? code(field(error, "type")) ?? "unknown", fatal: field(error, "isFatal") === true }, name };
    }
    case "deviceListChanged":
    case "micError":
    case "cameraError":
    case "moderationParticipantRejected":
    case "tileViewChanged":
    case "filmstripDisplayChanged":
    case "largeVideoChanged":
    case "notificationTriggered":
    case "moderationStatusChanged":
      // So a tela usa (a lista do painel Configurações, o aviso na barra, o microfone recolhido pela equipe, a visao do
      // video, a coluna de miniaturas, quem esta no video grande, o aviso do motor e a moderacao de audio do microfone
      // sozinho): o servidor nao aceita estes nomes.
      return null;
    default:
      return null;
  }
}

/** Quando pedir outro token (ms a partir de agora): 5 min antes do `exp`, nunca antes de 10 s. */
export function tokenRefreshDelayMs(expiresAtIso: string, nowMs: number): number {
  const exp = new Date(expiresAtIso).getTime();
  if (!Number.isFinite(exp)) {
    return 60_000;
  }
  return Math.max(10_000, exp - TOKEN_REFRESH_BEFORE_MS - nowMs);
}
