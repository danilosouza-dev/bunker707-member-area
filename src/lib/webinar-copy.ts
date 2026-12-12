// Frases dos Webinarios (docs/30 §2.7 e §1.2), do aluno e do admin, num arquivo so. As guardas de frases da
// Comunicacao (tests/comunicacao-admin-modelo.test.mjs e tests/pop-ups-v3b1-frases.test.mjs) nao leem este
// arquivo, de proposito: o Webinario usa "Sessão", "lembrete" e, na fase 4, "Oferta" na tela. A guarda propria
// e tests/webinarios-frases.test.mjs (PROIBIDAS_WEBINARIO em src/lib/webinar-copy.ts, abaixo).
// Modulo puro: os unicos imports sao as frases da fase 4, uma por frente, em src/lib/webinar-copy-v4/ (cada frente e
// dona do seu arquivo e nenhuma edita este); entram aqui em WEBINAR_COPY.paineis, .exportar, .oferta, .simulacao,
// .seguimento, .assistente, .vertical, .jit e .traducao, e a guarda le tudo junto. A sala do aluno V2 (docs/31 §1)
// entra do mesmo jeito em WEBINAR_COPY.salaV2, e o console V2 de quem apresenta (docs/31 V2-13 a V2-15) em .consoleV2.
// A "Na tela" (docs/31 §12: fixadas, banner e QR Code) entra em WEBINAR_COPY.naTela, e as pessoas que comentam com a
// pergunta simulada (docs/31 §13.1) em WEBINAR_COPY.pessoas.

import { ASSISTENTE_COPY } from "./webinar-copy-v4/assistente";
import { CONSOLE_V2_COPY } from "./webinar-copy-v4/console-v2";
import { EXPORTAR_COPY } from "./webinar-copy-v4/exportar";
import { JIT_COPY } from "./webinar-copy-v4/jit";
import { LINK_ABERTO_COPY } from "./webinar-copy-v4/link-aberto";
import { NA_TELA_COPY } from "./webinar-copy-v4/na-tela";
import { OFERTA_COPY } from "./webinar-copy-v4/oferta";
import { PAINEIS_COPY } from "./webinar-copy-v4/paineis";
import { PESSOAS_COPY } from "./webinar-copy-v4/pessoas";
import { SALA_V2_COPY } from "./webinar-copy-v4/sala-v2";
import { SEGUIMENTO_COPY } from "./webinar-copy-v4/seguimento";
import { SIMULACAO_COPY } from "./webinar-copy-v4/simulacao";
import { TRADUCAO_COPY } from "./webinar-copy-v4/traducao";
import { VERTICAL_COPY } from "./webinar-copy-v4/vertical";

/** Palavras que nunca entram num rotulo do Webinario (docs/30, Resumo e §10.1). */
export const PROIBIDAS_WEBINARIO = [
  "campanha",
  "público",
  "audiência",
  "evento",
  "webinar",
  "simulive",
  "host",
  "lobby",
  "broadcast",
  "stream",
  "gatilho",
  "trigger",
  "impressão",
  "home",
  "template",
  "layout",
  "jitsi"
] as const;

export const WEBINAR_COPY = {
  aluno: {
    adicionarCalendario: "Adicionar ao calendário",
    aguardando: "Aguardando o apresentador",
    aguardandoTexto: "O apresentador já vai começar.",
    apresentador: "Apresentador",
    assistirReplay: "Assistir o replay",
    baixarArquivo: "Baixar arquivo",
    cancelada: "Essa live foi cancelada.",
    cancelarVaga: "Cancelar minha vaga",
    comecaEm1h: "Começa em 1 h: Entrar",
    duracao: "Duração",
    emAndamento: "Em andamento",
    emBreve: "em breve",
    encerrada: "Essa live acabou.",
    encerradaReplayEmBreve: "Essa live acabou. O replay fica pronto em algumas horas.",
    entrar: "Entrar",
    erroCancelar: "Não foi possível cancelar a vaga. Tente de novo.",
    erroCarregar: "Algo falhou ao buscar as lives. Tente de novo em alguns instantes.",
    erroCarregarTitulo: "Não foi possível carregar as lives",
    erroVaga: "Não foi possível garantir a vaga. Tente de novo.",
    escolhaSessao: "Escolha a sessão.",
    esgotado: "As vagas acabaram. O replay fica disponível depois.",
    fecharAviso: "Fechar aviso",
    garantirVaga: "Garantir vaga",
    googleAgenda: "Google Agenda",
    horarioBrasilia: "horário de Brasília",
    liveAoVivo: "Live ao vivo",
    liveGravada: "Live gravada",
    /** O que vem acima do titulo da pagina /webinarios (o titulo ja diz "Lives"). */
    eyebrow: "Ao vivo e replays",
    lives: "Lives",
    // O aluno le sempre "Lives" (pedido do produtor, 12/12/2026): o menu, a pagina e a fileira da pagina inicial com o
    // mesmo nome. "Webinários" fica so no admin, como o nome da ferramenta.
    menu: "Lives",
    menuDescricao: "Lives ao vivo e gravadas da escola",
    naoDisponivel: "Esta live não está disponível para você.",
    outlook: "Outlook",
    /**
     * A pagina do webinario no padrao da area (docs/31 V2-17, 10/11/2026): o caminho do topo, os nomes dos fatos para o
     * leitor de tela e as tres linhas de "Como funciona" (antes) e "Antes de entrar" (com a sala aberta). So o que vale
     * para a Live ao vivo e para a gravada, com qualquer configuracao da sala.
     */
    pagina: {
      antesDeEntrar: "Antes de entrar",
      caminho: "Você está em",
      comoFunciona: "Como funciona",
      inicio: "Início",
      passos: {
        antes: [
          "Na hora, o botão Entrar aparece nesta página e a sala abre em tela cheia.",
          "Chat, perguntas e enquetes ficam ao lado do vídeo.",
          "Você entra só assistindo, com câmera e microfone desligados."
        ],
        naHora: [
          "Ligue o som do aparelho antes de entrar.",
          "Chat, perguntas e enquetes ficam ao lado do vídeo.",
          "Para voltar a esta página, use o Sair dentro da sala."
        ]
      }
    },
    previaSemGravar: "No modo de visualização, nada é gravado.",
    proximaLive: "Próxima live",
    proximas: "Próximas",
    quando: "Quando",
    replay: "Replay",
    replayDisponivel: "Replay disponível",
    replays: "Replays",
    selo: { aoVivo: "Ao vivo", replay: "Replay", sessao: "Sessão", vagaGarantida: "Vaga garantida" },
    semLives: "Nenhuma live marcada por enquanto. Quando houver, ela aparece aqui e na página inicial.",
    semLivesTitulo: "Nenhuma live marcada",
    semVaga: "Esta live não precisa de vaga: é só entrar na hora.",
    sessoes: "Sessões",
    situacoes: {
      cancelled: "Cancelado",
      ended: "Encerrada",
      live: "Ao vivo",
      registered: "Vaga garantida",
      scheduled: "Agendado",
      sold_out: "Vagas esgotadas",
      waiting: "Aguardando o apresentador"
    },
    subtitulo: "As lives da escola: garanta sua vaga e receba os lembretes 1 dia e 1 hora antes.",
    tentarDeNovo: "Tentar de novo",
    titulo: "Lives",
    vagaGarantidaToast: "Vaga garantida. Avisamos você 1 dia e 1 hora antes.",
    vagaCanceladaToast: "Vaga cancelada.",
    vagasGarantidas: (n: number) => `${n} ${n === 1 ? "aluno" : "alunos"} com vaga garantida`,
    verComoParticipar: "Ver como participar",
    verNaAula: "Ver na aula",
    verTodas: "Ver todas"
  },
  sino: {
    /** "Amanhã às 20:00: {título}. Sua vaga está garantida." */
    h24: (titulo: string, hora: string) => `Amanhã às ${hora}: ${titulo}. Sua vaga está garantida.`,
    /** O de 24 h que saiu atrasado, no dia: "Hoje às 20:00: {título}. Sua vaga está garantida." */
    hoje: (titulo: string, hora: string) => `Hoje às ${hora}: ${titulo}. Sua vaga está garantida.`,
    h1: (titulo: string) => `Começa em 1 hora: ${titulo}. Entre pela área de membros.`,
    comecou: (titulo: string) => `Começou agora: ${titulo}. Entrar.`,
    cancelada: (titulo: string) => `Live cancelada: ${titulo}.`,
    remarcada: (titulo: string, quando: string) => `A live mudou para ${quando}: ${titulo}. Sua vaga continua garantida.`,
    replay: (titulo: string) => `Replay disponível: ${titulo}.`,
    tituloLembrete: "Lembrete da live",
    tituloComecou: "Começou agora",
    tituloCancelada: "Live cancelada",
    tituloRemarcada: "A live mudou de hora",
    tituloReplay: "Replay disponível",
    /* Fase 3: o plano B de §7.4 (servidor da sala fora do ar) e o aviso da maquina do gravador esquecida (6 h, §6.7). */
    planoB: (titulo: string, hora: string) => `A live ${titulo} de hoje mudou: assista à sessão gravada às ${hora}. Entrar.`,
    tituloPlanoB: "A live de hoje mudou",
    gravadorEsquecido: (titulo: string) => `O gravador da live ${titulo} está ligado há mais de 6 horas. Confira e devolva a máquina.`,
    tituloGravadorEsquecido: "Gravador ligado há 6 h"
  },
  email: {
    h24Assunto: (hora: string, titulo: string) => `Amanhã às ${hora}: ${titulo}`,
    hojeAssunto: (hora: string, titulo: string) => `Hoje às ${hora}: ${titulo}`,
    h1Assunto: (titulo: string) => `Começa em 1 hora: ${titulo}`,
    canceladaAssunto: (titulo: string) => `Live cancelada: ${titulo}`,
    h24Corpo: (nome: string, titulo: string, data: string, hora: string) =>
      `Olá, ${nome}. Sua vaga está garantida para ${titulo}, amanhã, ${data} às ${hora} (horário de Brasília). Entre pela área de membros pelo botão abaixo. Para não receber lembretes desta live, cancele sua vaga na página dela.`,
    hojeCorpo: (nome: string, titulo: string, hora: string) =>
      `Olá, ${nome}. Sua vaga está garantida para ${titulo}, hoje às ${hora} (horário de Brasília). Entre pela área de membros pelo botão abaixo.`,
    h1Corpo: (nome: string, titulo: string, hora: string) =>
      `Olá, ${nome}. ${titulo} começa às ${hora} (horário de Brasília). Entre pela área de membros pelo botão abaixo.`,
    canceladaCorpo: (nome: string, titulo: string) => `Olá, ${nome}. A live ${titulo} foi cancelada.`,
    botaoEntrar: "Entrar na área de membros",
    canceladaMotivo: (motivo: string) => `Motivo: ${motivo}`,
    tituloLembrete: "Lembrete da live",
    rodapeLembrete:
      "Você recebeu este e-mail porque garantiu vaga nesta live na área de membros da Bunker707. Para não receber mais lembretes dela, cancele sua vaga na página da live.",
    rodapeCancelada: "Você recebeu este e-mail porque tinha vaga garantida nesta live na área de membros da Bunker707.",
    /* Fase 3 (§5.3): a gravacao da live nao chegou a Bunny (upload_failed), para quem produz. */
    gravacaoFalhouAssunto: (titulo: string) => `A gravação não subiu: ${titulo}`,
    gravacaoFalhouCorpo: (titulo: string, erro: string) =>
      `A gravação da live ${titulo} não chegou à Bunny (${erro}). O arquivo continua na máquina do gravador: copie o arquivo e ligue o vídeo pelo console da live em Enviar gravação antes de devolver a máquina.`,
    gravacaoFalhouBotao: "Abrir o console da live",
    gravacaoFalhouRodape: "Você recebeu este e-mail porque cuida das lives na área de membros da Bunker707.",
    /* 12/12/2026 (D160): um aluno fez uma pergunta no replay, para quem apresenta a live responder depois. */
    perguntaReplayAssunto: (titulo: string) => `Pergunta nova no replay: ${titulo}`,
    perguntaReplayCorpo: (nome: string, titulo: string) => `${nome} fez uma pergunta no replay da live ${titulo}:`,
    perguntaReplayDepois:
      "A resposta por escrito aparece no replay, junto da pergunta, e o aluno é avisado pelo sino. Pode haver outras perguntas esperando: este aviso chega no máximo uma vez por hora para cada replay.",
    perguntaReplayBotao: "Responder no console",
    perguntaReplayRodape: "Você recebeu este e-mail porque cuida das lives na área de membros da Bunker707."
  },
  admin: {
    abas: { gravadas: "Lives gravadas", lista: "Webinários", aoVivo: "Lives ao vivo" },
    abrirConsole: "Abrir o console",
    abrirSala: "Abrir a sala",
    arquivar: "Arquivar",
    cancelar: "Cancelar",
    comecarParaTodos: "Começar para todos",
    desarquivar: "Desarquivar",
    duplicar: "Duplicar",
    encerrarLive: "Encerrar live",
    excluir: "Excluir",
    novo: "Novo webinário",
    publicar: "Publicar",
    salvar: "Salvar",
    semDados: "Sem dados no período",
    semLivesAoVivo: "Sem lives ao vivo ainda",
    situacoes: {
      archived: "Arquivado",
      cancelled: "Cancelado",
      draft: "Rascunho",
      ended: "Encerrado",
      in_progress: "Em andamento",
      scheduled: "Agendado"
    },
    tipos: { live: "Live ao vivo", simulated: "Live gravada" },
    verRelatorio: "Ver relatório"
  },
  /** A sala da Live gravada e do Replay (docs/30 §1.3, §1.6, §2.7 e §8.5): frases do aluno. */
  sala: {
    abas: { chat: "Chat", chatDaLive: "Chat da live", enquetes: "Enquetes", participantes: "Participantes", perguntas: "Perguntas" },
    aguardandoEquipe: "Aguardando a equipe",
    /** Legado: so o nome das perguntas e respostas gravadas como anonimas antes de 10/11/2026 (D64); ninguem mais pergunta assim. */
    anonima: "Anônima",
    aoVivo: "Ao vivo",
    assistindo: (n: number) => (n === 1 ? "1 assistindo" : `${n} assistindo`),
    assistirDeNovo: "Assistir de novo",
    ativarSom: "Ativar som",
    chatDesligado: "O chat está desligado nesta sessão.",
    chatSoEquipe: "Só a equipe escreve agora.",
    comecaEm: (texto: string) => `Começa em ${texto}`,
    /** O texto exato do aceite, versao 2 (docs/30 §8.5 e D64): sem anonimo e sem apelido. */
    consentimento:
      "Ao enviar mensagens neste chat, você autoriza que o seu primeiro nome com a inicial do sobrenome, a sua foto de perfil e o texto da mensagem apareçam para os outros alunos durante esta sessão e nas reexibições dela. Você pode remover as suas mensagens a qualquer momento em Perfil › Privacidade.",
    consentimentoBotao: "Entendi e quero participar",
    consentimentoPendente: "Para participar do chat, aceite as regras uma vez.",
    curtir: "Curtir",
    descurtir: "Tirar a curtida",
    dispensada: "Dispensada",
    encerrada: "Essa live acabou.",
    encerradaReplay: "Essa live acabou. O replay fica pronto em algumas horas.",
    enquete: { encerrada: "Encerrada", enviar: "Enviar", respondida: "Resposta enviada", resultado: "Resultado", semResultado: "A equipe ainda não compartilhou o resultado." },
    entradaAtrasada: "Essa sessão já passou da hora de entrar. Veja a próxima sessão ou o replay.",
    enviar: "Enviar",
    escreva: "Escreva uma mensagem",
    fazerPergunta: "Fazer uma pergunta",
    filtros: { respondidas: "Respondidas", todas: "Todas" },
    fixada: "Fixada pela equipe",
    modoLento: (segundos: number) => `Você pode enviar de novo em ${segundos} s`,
    naoComecou: "Essa sessão ainda não abriu. Volte na hora marcada.",
    ordem: { maisRecentes: "Mais recentes", maisVotadas: "Mais votadas" },
    perguntaEnviada: "Pergunta enviada.",
    reagir: "Reagir",
    reconectando: "Reconectando…",
    removerMinhasMensagens: "Remover minhas mensagens",
    removidaPelaEquipe: "mensagem removida pela equipe",
    respondidaAoVivo: "Respondida ao vivo",
    respondidaPorEscrito: "Respondida por escrito",
    sair: "Sair",
    sairConfirmar: "Sair da sala?",
    sairConfirmarTexto: "O vídeo para e você volta para a página da live.",
    /* O papel no chat e no palco; "Co-apresentador" e uma frase so, sem feminino (docs/31 V2-A12). */
    selos: { apresentador: "Apresentador", assistente: "Assistente", coApresentador: "Co-apresentador", equipe: "Equipe" },
    sessao: "Sessão",
    sessaoDas: (hora: string) => `Sessão das ${hora}`,
    tentarDeNovo: "Tentar de novo",
    tempoNoAr: (texto: string) => `Ao vivo · ${texto}`,
    voltar: "Voltar",
    /* Fase 2a, a sala no navegador (chaves a mais so deste grupo). */
    curtidas: (n: number) => (n === 1 ? "1 curtida" : `${n} curtidas`),
    erroCarregarChat: "O chat não carregou. Tente de novo.",
    erroEnviar: "Não foi possível enviar. Tente de novo.",
    mensagensNovas: (n: number) => (n === 1 ? "1 mensagem nova" : `${n} mensagens novas`),
    reacoes: { clap: "Palmas", fire: "Fogo", laugh: "Risos", like: "Curtir", love: "Amei", wow: "Uau" },
    semEnquetes: "Nenhuma enquete aberta.",
    semMensagens: "Ainda não há mensagens.",
    semPerguntas: "Nenhuma pergunta ainda.",
    semVideo: "O vídeo desta sessão ainda não está disponível.",
    suaPergunta: "Sua pergunta",
    /* Correcoes da revisao (A12 e D10): a vaga obrigatoria com limite e o aceite antes da primeira pergunta. */
    aceiteParaPerguntar: "Para perguntar, aceite as regras do chat uma vez.",
    vagaObrigatoria: "Essa live tem vagas limitadas: só entra quem garantiu a vaga. Garanta a sua na página da live."
  },
  /**
   * A sala da Live ao vivo (fase 3; docs/30 §1.3, §1.4, §2.7, §8.5 e §9): frases do aluno e de quem esta no palco pela
   * pagina do aluno (co-apresentador). Nenhuma cita o motor de video (D2).
   */
  aoVivo: {
    abrindo: "Abrindo a sala…",
    aguardandoAdmissao: "Aguardando a equipe deixar você entrar…",
    abaixarMao: "Abaixar a mão",
    agoraNao: "Agora não",
    alunosNaSala: (n: number) => (n === 1 ? "1 aluno na sala" : `${n} alunos na sala`),
    atalhoEnquete: "E: abre a enquete aberta",
    atalhoMao: "M: levanta ou abaixa a mão",
    atalhoReagir: "R: abre as reações",
    atalhos: "Atalhos do teclado",
    avisoCamera:
      "Esta sessão está sendo gravada. Ao ligar a câmera, a sua imagem entra na gravação, que pode ser reexibida para outros alunos, e o consumo de dados aumenta. Você pode continuar só assistindo e participando pelo chat.",
    avisoCameraConsumo: "A câmera envia cerca de 0,3 GB por hora.",
    avisoMicrofone:
      "Esta sessão está sendo gravada. Ao ativar o microfone, a sua voz entra na gravação, que pode ser reexibida para outros alunos. Você pode recusar e continuar participando pelo chat.",
    banido: "Você não pode entrar nas lives desta área. Fale com a equipe pelo suporte.",
    barra: "Controles da sala",
    camera: "Câmera",
    cameraBloqueada: "A câmera dos alunos está desligada nesta live.",
    cameraFalhou: "Não conseguimos abrir a sua câmera. Confira se ela está ligada e se outro programa não está usando.",
    cameraFechadaPelaEquipe: "A equipe fechou a sua câmera.",
    cameraNegada: "O navegador bloqueou a câmera. Libere o acesso nas permissões do site.",
    /** O pedido da camera do navegador ficou sem resposta (fechado no X, ou ainda aberto) no fim do prazo. */
    cameraSemResposta: "A câmera não foi liberada no navegador. Toque em Câmera e escolha Permitir.",
    /** O painel Configurações da barra (docs/30 §1.3): som, alto-falante, microfone, câmera, qualidade e atalhos. */
    config: {
      altoFalante: "Alto-falante",
      altoFalanteAguardando: "O alto-falante aparece aqui depois que você falar na live.",
      cameraAguardando: "Ligue a câmera pela barra para escolher qual usar.",
      /** O aviso da camera aceito, mas o navegador ainda sem a permissao (o pedido aberto, fechado no X ou bloqueado). */
      cameraSemPermissao: "A câmera aparece aqui quando o navegador liberar o acesso. Se ele bloqueou, libere nas permissões do site.",
      /** Quem apresenta, com a camera nunca ligada neste navegador (sem a permissao, nenhuma camera com id). */
      cameraNaBarraDoVideo: "Ligue a câmera na barra do vídeo para escolher qual usar.",
      desfocar: "Desfocar o fundo",
      espelhar: "Espelhar a minha imagem",
      fechar: "Fechar",
      foraDaSala: "As escolhas de som e de vídeo aparecem aqui quando você entrar na sala.",
      /** As acoes sem estado de quem apresenta (a barra do video tambem muda o ruido, o fundo e o espelho dele). */
      fundoTirar: "Tirar o efeito do fundo",
      inverterImagem: "Inverter a minha imagem",
      maisFundos: "Mais opções de fundo",
      microfoneAguardando: "O microfone aparece aqui depois que o apresentador liberar a sua fala e você tocar em Falar.",
      /** Depois do Falar, mas o navegador ainda sem a permissao (o pedido aberto, fechado no X ou bloqueado). */
      microfoneSemPermissao: "O microfone aparece aqui quando o navegador liberar o acesso. Se ele bloqueou, libere nas permissões do site.",
      qualidade: "Qualidade do vídeo",
      qualidadeAutomatica: "Automática",
      qualidadeEconomizar: "Economizar dados",
      qualidadeEconomizarTexto: "Recebe o vídeo com menos definição. Ajuda no 4G.",
      reduzirRuido: "Reduzir ruído",
      ruidoDesligar: "Desligar a redução de ruído",
      ruidoLigar: "Ligar a redução de ruído",
      /** O nome de um aparelho que o navegador ainda nao nomeou. */
      reserva: {
        altoFalante: (n: number) => `Alto-falante ${n}`,
        camera: (n: number) => `Câmera ${n}`,
        microfone: (n: number) => `Microfone ${n}`
      },
      semAparelho: "Nenhum aparelho encontrado neste navegador.",
      volume: "Volume",
      volumeValor: (n: number) => `${n}%`
    },
    configuracoes: "Configurações",
    desligarCamera: "Desligar câmera",
    emBreve: "A sala ao vivo ainda não está disponível. Volte em breve.",
    entrarNaSala: "Entrar na sala",
    erroAbrir: "Não foi possível abrir a sala. Tente de novo.",
    falar: "Falar",
    gravando: "Gravando",
    levantarMao: "Levantar a mão",
    ligarCamera: "Ligar câmera",
    microfone: "Microfone",
    microfoneFalhou: "Não conseguimos abrir o seu microfone. Confira se ele está ligado e tente de novo.",
    microfoneLiberado: "O apresentador liberou o seu microfone.",
    microfoneNegado: "O navegador bloqueou o microfone. Libere o acesso nas permissões do site.",
    /** O pedido do microfone do navegador ficou sem resposta (fechado no X, ou ainda aberto) no fim do prazo. */
    microfoneSemResposta: "O microfone não foi liberado no navegador. Toque em Microfone e escolha Permitir.",
    microfoneSilenciado: "A equipe silenciou o seu microfone.",
    /** O microfone sozinho (docs/31 caminho A): o titulo do aviso de gravacao no primeiro abrir. */
    microfoneSozinhoTitulo: "Esta live deixa você abrir o microfone.",
    /**
     * O microfone sozinho ainda fechado no motor (a moderacao de audio ligada ou ainda nao lida; o console de quem
     * apresenta a desliga quando a politica liga): a mesma frase no motivo do botao, na dica e no aviso. Desde 11/11/2026
     * (D84) nao ha mais teto de alunos falando, entao a frase nao fala em sala cheia.
     */
    microfoneLotado: "O microfone da turma ainda não foi aberto. Tente daqui a pouco.",
    maoLevantada: "Mão levantada",
    modoCinema: "Modo cinema",
    naoConseguimosVoltar: "Não conseguimos voltar.",
    noPalco: "No palco",
    palco: "Vídeo da live",
    removido: "Você foi removido desta live.",
    salaFechada: "A sala está cheia ou fechada. Fique aqui: avisamos quando abrir.",
    silenciadoAte: (hora: string) => `Você está sem escrever no chat até ${hora}.`,
    silenciadoAteOFim: "Você está sem escrever no chat até o fim desta live.",
    som: "Som",
    telaCheia: "Tela cheia",
    /** O toque em Câmera / Microfone esperando a troca daquele aparelho no painel (o botao segue com o estado real). */
    trocandoCameraDesliga: "Trocando a câmera. Ela desliga quando a troca terminar.",
    trocandoCameraLiga: "Trocando a câmera. Ela liga quando a troca terminar.",
    trocandoMicrofoneDesliga: "Trocando o microfone. Ele desliga quando a troca terminar.",
    trocandoMicrofoneLiga: "Trocando o microfone. Ele liga quando a troca terminar."
  },
  /** A faixa do topo de todas as paginas (fase 3; docs/30 §1.1, §1.5 e §2.7). */
  faixa: {
    aoVivoAgora: "Ao vivo agora",
    comecaEm1h: "Começa em 1 h: Entrar",
    comecaEmMin: (minutos: number) => `Começa em ${minutos} min: Entrar`,
    dispensar: "Dispensar por hoje",
    entrar: "Entrar",
    maisAoVivo: (n: number) => `+${n} ao vivo`,
    rotulo: "Live ao vivo agora"
  },
  /**
   * O console da equipe na Live ao vivo (fase 3; docs/30 §1.4, §2.4, §2.9, §6.4 e §6.7): os botoes nossos que comandam
   * a sala, o gravador por hora e o "Alinhar chat". A situacao do gravador segue os nomes do card Gravacao (§2.2).
   */
  consoleAoVivo: {
    acoes: (nome: string) => `Mais ações para ${nome}`,
    ajuste: "Ajuste do chat",
    biblioteca: "Biblioteca (número)",
    desfazer: "Desfazer",
    desligarGravador: "Desligar o gravador",
    duracaoMinutos: "Duração do vídeo (minutos)",
    enderecoPlayer: "Endereço do player",
    /** O exemplo dentro do campo vazio do Endereço do player (o placeholder). */
    enderecoPlayerExemplo: "https://iframe.mediadelivery.net/embed/…",
    gravacao: "Gravação",
    gravacaoNoNavegador: "Gravando no navegador",
    /** A gravacao no computador de quem apresenta (docs/30 D142; console-local-recording.tsx e use-local-recording.ts). */
    gravacaoLocal: {
      apagar: "Apagar deste computador",
      apagarEnviado: "O vídeo já foi enviado e continua na Bunny. Só a cópia deste computador será apagada.",
      apagarFalhou: "Não foi possível apagar o arquivo. Tente de novo.",
      apagarNaoEnviado: "Este arquivo ainda não foi enviado. Apagado, ele não volta: baixe antes se ainda precisar.",
      apagarTitulo: "Apagar esta gravação do computador?",
      arquivo: (duracao: string, mb: number) => `${duracao}, ${mb} MB.`,
      baixar: "Baixar",
      enviado: "Enviado.",
      enviando: (porcento: number) => `Enviando a gravação para a Bunny: ${porcento}%. Deixe esta aba aberta.`,
      enviandoCurto: "Enviando",
      enviarAgora: "Enviar agora",
      envioFalhou: "O envio da gravação parou. O arquivo continua neste computador: clique em Enviar agora para continuar.",
      espaco: (horas: number) => `Espaço neste computador para cerca de ${String(horas).replace(".", ",")} h de gravação.`,
      falhou: (motivo: string) => `A gravação neste computador não começou: ${motivo}.`,
      falhouSemMotivo: "A gravação neste computador não começou.",
      gravando: "Gravando",
      gravandoDetalhe: (tempo: string, mb: number, quadros: number | null, perdidos: number) =>
        `${tempo}, ${mb} MB${quadros === null ? "" : `, ${quadros} quadros por segundo`}${perdidos > 0 ? `, ${perdidos} perdidos` : ""}.`,
      gravandoLinha: (tempo: string) => `Gravando neste computador: ${tempo}.`,
      gravar: "Gravar neste computador",
      indisponivel: "Entre na sala pelo Chrome no computador para gravar aqui.",
      junto: "Gravar também neste computador quando eu clicar em Gravar.",
      microfone: (texto: string) => `Microfone: ${texto}`,
      naoEnviado: "Ainda não enviado.",
      outraAba: "Esta gravação está sendo enviada em outra aba.",
      parada: "Parada",
      parar: "Parar a gravação",
      semDisco: "Não foi possível guardar a gravação neste computador. Confira o espaço livre no disco.",
      texto: "Grava a câmera, a tela e as vozes direto deste computador, na qualidade original. Depois da live, o vídeo vai sozinho para a Bunny e entra no lugar do vídeo do servidor, que fica de reserva.",
      titulo: "Gravação neste computador"
    },
    mensagemDoChat: "Mensagem do chat",
    microfoneLiberado: "Microfone liberado",
    microfoneSozinho: "Permitir que o aluno abra o microfone sozinho",
    /** Sem teto desde 11/11/2026 (D84): todo aluno pode falar, e a equipe silencia quem precisar. */
    microfoneSozinhoTexto: "Todos os alunos podem abrir o microfone ao mesmo tempo. A equipe silencia uma pessoa ou todos quando precisar.",
    noVideo: (texto: string) => `No vídeo: ${texto}`,
    removidosESilenciados: "Removidos, silenciados e banidos",
    semGravacao: "Nenhum vídeo ligado a esta sessão ainda.",
    soOApresentador: "Só o apresentador grava a live.",
    soQuemPublica: "Só quem publica webinários pode fazer isso.",
    video: "Vídeo (id)",
    voce: "Você",
    /** As recusas das Server Actions da sala (live-actions.ts). */
    recusas: {
      alreadyRecording: "A gravação desta sessão já foi pedida.",
      bunnyMissing: "O envio para a Bunny não está configurado neste ambiente. Baixe o arquivo e envie pela biblioteca.",
      bunnyUnreachable: "A Bunny não respondeu. Tente de novo em alguns minutos: o arquivo continua neste computador.",
      attachInvalid: "Cole o endereço do player da Bunny ou informe a biblioteca e o vídeo.",
      closed: "Essa sessão não aceita mais ações da equipe.",
      notEndable: "Só uma live na espera ou no ar encerra.",
      notLive: "Só a Live ao vivo tem sala.",
      notOpenable: "Só uma live agendada abre a sala.",
      notPublished: "Só um webinário publicado abre a sala.",
      notRecording: "Só uma live na espera ou no ar grava.",
      notStartable: "Só uma live agendada ou na espera começa.",
      presenterOnly: "Só o apresentador e os co-apresentadores mudam o microfone da turma.",
      recorderNotReleasable: "O gravador não pode ser desligado agora: espere o envio do vídeo terminar.",
      recordingMissing: "Essa gravação não existe mais.",
      /** Silenciar, remover e banir por pessoa no Replay (a Na tela, R5: vale na Live ao vivo e na gravada). */
      replay: "No Replay ninguém é silenciado, removido nem banido.",
      sessionMissing: "Essa sessão não existe mais.",
      staffTarget: "Ninguém da equipe é removido, silenciado nem banido.",
      videoTaken: "Esse vídeo já está ligado a outra gravação."
    },
    abaixarMao: "Abaixar a mão",
    abaixarTodas: "Abaixar todas as mãos",
    abrirSala: "Abrir a sala",
    admitir: "Admitir",
    admitirTodos: "Admitir todos",
    alinharChat: "Alinhar chat",
    alinharPrevia: "Escolha uma mensagem e veja o vídeo naquele ponto.",
    alinharSalvo: "Chat alinhado.",
    alinharErro: "Não foi possível alinhar o chat. Tente de novo.",
    alinharSegundos: (segundos: number) => (segundos === 0 ? "Sem ajuste" : `${segundos > 0 ? "+" : "−"}${Math.abs(segundos)} s`),
    ancora: (hora: string) => `A gravação começou às ${hora}`,
    abrirSalaTexto: "Abra a sala para a equipe entrar antes dos alunos (Sessão de prática).",
    banido: "Banido de todas as lives",
    banir: "Banir",
    banirConfirmar: "Banir de todas as lives?",
    banirConfirmarTexto: "O aluno sai da sala e não entra em nenhuma live até a equipe desfazer.",
    cancelar: "Cancelar",
    comecarParaTodos: "Começar para todos",
    /** O botao Configurações da barra de quem apresenta (docs/30 §1.4): microfone, alto-falante e câmera desta sala. */
    configuracoes: "Configurações",
    confirmar: "Confirmar",
    convidarPalco: "Convidar ao palco",
    desfazerBanimento: "Desfazer banimento",
    destacar: "Destacar",
    destrancar: "Destrancar a sala",
    diferencaArquivo: (segundos: number) => `O arquivo começou ${segundos} s depois do clique`,
    disparoAusente: "O pedido automático do gravador não está ligado neste ambiente. Grave no navegador ou peça a máquina à equipe técnica.",
    disparoFalhou: "O pedido do gravador falhou. Tente de novo em instantes.",
    encerrarConfirmar: "Encerrar a live para todos?",
    encerrarConfirmarTexto: "A gravação para, a sala fecha e todos vão para a tela Encerrada.",
    encerrarLive: "Encerrar live",
    enviarGravacao: "Enviar gravação",
    erroAcao: "Não foi possível fazer isso agora. Tente de novo.",
    esperando: (n: number) => (n === 1 ? "1 pessoa esperando para entrar" : `${n} pessoas esperando para entrar`),
    enviarGravacaoTexto: "Envie o arquivo pela biblioteca da Bunny e cole aqui o endereço do player (ou a biblioteca e o vídeo).",
    fecharCamera: "Fechar câmera",
    fecharCameras: "Fechar todas as câmeras",
    gravacaoLigada: "Vídeo ligado à sessão.",
    gravacaoNaoPreparada: "Gravação não preparada para esta live",
    gravacaoPronta: "Gravação pronta",
    gravar: "Gravar",
    gravarNoNavegador: "Gravar no navegador",
    gravarNaFila: "A gravação começa sozinha quando o gravador ficar pronto.",
    gravarDeNovo: "A gravação anterior já está na Bunny. Pode gravar de novo.",
    // O Gravar para Live gravada (docs/30 A63 e D125): o circulo ao lado do Gravar.
    liveGravada: "Live gravada",
    gravarLiveGravada: "Gravar para Live gravada: só a tela compartilhada e a voz de quem apresenta",
    gravandoLiveGravada: "Gravando para a Live gravada: só a tela compartilhada",
    gravandoSala: "Gravando a sala. Pare a gravação para gravar a Live gravada.",
    gravandoParaLiveGravada: "Gravando para a Live gravada: pare a gravação para gravar a sala.",
    gravadorSoTela: "O gravador está gravando só a tela compartilhada e a voz de quem apresenta.",
    gravadorSala: "O gravador está gravando a sala, como os alunos veem.",
    liberar: "Liberar",
    ligarVideoBunny: "Ligar um vídeo da Bunny",
    maquinaHa: (horas: string) => `Máquina ligada há ${horas}`,
    motivo: "Motivo (opcional)",
    nenhumaMao: "Ninguém levantou a mão.",
    ninguemEsperando: "Ninguém esperando para entrar.",
    pararGravacao: "Parar gravação",
    prepararGravacao: "Preparar gravação",
    preparandoGravacao: (minutos: number) => `Preparando a gravação, ${minutos} min`,
    preparandoGravacaoSemMedida: "Preparando a gravação, em alguns minutos",
    preparoSemResposta: "O gravador não ficou pronto. Prepare de novo ou grave no navegador.",
    pular: "Pular",
    removerDaSala: "Remover da sala",
    removido: "Removido da sala",
    salaEmBreve: "A sala ao vivo ainda não está configurada neste ambiente.",
    salaDeEspera: "Sala de espera",
    salaDeEsperaLigada: "Sala de espera ligada: admita quem chegar.",
    salaTrancada: "Sala trancada: quem chega espera.",
    semParticipantes: "Ninguém na sala ainda.",
    semGravadorHoje: "Sem gravador hoje: gravar no navegador",
    sessaoDePratica: "Sessão de prática: só a equipe está na sala até Começar para todos.",
    silenciar: "Silenciar",
    silenciarNoChat: { 5: "Silenciar 5 min", 15: "Silenciar 15 min", 60: "Silenciar 60 min", fim: "Silenciar até o fim" },
    silenciado: (hora: string) => `Sem escrever até ${hora}`,
    silenciadoAteOFim: "Sem escrever até o fim",
    silenciarTodos: "Silenciar todos",
    testarSala: "Testar sala",
    tirarDestaque: "Tirar destaque",
    tirarPalco: "Tirar do palco",
    trancar: "Trancar a sala",
    gravador: {
      gone: "Apagado",
      none: "Não preparado",
      preparing: "Preparando",
      ready: "Pronto",
      recording: "Gravando",
      unavailable: "Sem gravador hoje",
      upload_failed: "Falhou no envio",
      uploaded: "Pronto na Bunny",
      uploading: "Enviando para a Bunny"
    }
  },
  /**
   * O motivo guardado em webinar_recording_events.error_message e webinar_recordings.error_message (fase 3; docs/30
   * §5.3 e §6.7), que o console mostra: o webhook do gravador e a consulta da Bunny no tick.
   */
  gravacao: {
    bunnyDesistiu: (horas: number) => `A Bunny não terminou de processar o vídeo em ${horas} horas.`,
    bunnyEnvioFalhou: "O envio do vídeo para a Bunny não terminou.",
    bunnyErro: "A Bunny não conseguiu processar o vídeo.",
    bunnySemVideo: "O vídeo não existe mais na Bunny.",
    corrida: "Outro pedido mudou o gravador antes deste.",
    foraDeOrdem: "Pedido fora de ordem ou repetido: o gravador já tinha passado deste ponto.",
    salaDiferente: "A sala informada não é a sala desta sessão.",
    sessaoDesconhecida: "Sessão desconhecida.",
    soLiveAoVivo: "Só a Live ao vivo tem gravador."
  },
  /** Perfil › Privacidade (docs/30 §8.5): o aluno retira o aceite e apaga o que escreveu. */
  privacidade: {
    confirmar: "Remover de todas as lives?",
    confirmarTexto: "Suas mensagens, perguntas e respostas de enquete somem de todas as sessões e dos replays. Isso não tem volta.",
    feito: (n: number) => (n === 1 ? "1 mensagem removida." : `${n} mensagens removidas.`),
    nadaParaRemover: "Você ainda não escreveu em nenhuma live.",
    texto: "O que você escreve no chat das lives aparece para os outros alunos durante a sessão e nos replays, com o seu primeiro nome e a inicial do sobrenome.",
    titulo: "Chat das lives"
  },
  /** A aba Relatório do webinário (docs/30 §3.4): rótulos dos números e dos blocos. */
  relatorio: {
    assistiramReplay: "Assistiram o replay",
    ateOFim: "Até o fim",
    compareceram: "Compareceram",
    curva: "Presentes minuto a minuto",
    enquetes: "Enquetes",
    faltaram: "Não vieram",
    /** Bloco Vagas (§3.4, fase 4b): quem garantiu vaga e nao veio vira o "Para quem" de um aviso novo. */
    avisarQuemFaltou: "Avisar quem não veio",
    avisarQuemFaltouDica: "Abre um aviso novo para quem garantiu vaga em qualquer sessão desta live e não entrou em nenhuma, com as regras “Participação em lives” já no “Para quem”.",
    /** O botao desligado enquanto uma hora marcada ainda vai acontecer ou esta no ar (as regras valem para a live inteira). */
    avisarQuemFaltouDepois: "Disponível quando todas as sessões desta live terminarem.",
    maioresQuedas: "Maiores quedas",
    maisQuentes: "Mais quentes",
    mensagens: "Mensagens",
    mensagensPorMinuto: "Mensagens por minuto",
    origemDaVaga: "De onde veio a vaga",
    perguntas: "Perguntas",
    picoDePresentes: "Pico de presentes",
    reacoes: "Reações",
    roteiro: "Roteiro: entraram / faltaram",
    semDados: "Os números aparecem depois da primeira sessão.",
    simulacao: "Simulação",
    taxaDeComparecimento: "Taxa de comparecimento",
    tempoMaximo: "Tempo máximo assistido",
    tempoMedio: "Tempo médio assistido",
    topComentadores: "Quem mais comentou",
    vagasGarantidas: "Vagas garantidas",
    // A tela (fase 2c): cabecalho, seletor de sessao, blocos, lista por aluno e o CSV.
    titulo: "Relatório",
    descricao: "Os números da sessão escolhida, só de alunos. Atualiza a cada minuto.",
    editar: "Editar webinário",
    sessaoLabel: "Sessão",
    sessaoKinds: { live: "Live ao vivo", replay: "Replay", simulated: "Sessão" },
    situacaoSessao: { ended: "Encerrada", live: "Em andamento" },
    emAndamento: "Em andamento: a curva lê as amostras ao vivo e muda a cada minuto.",
    baixarCsv: "Baixar CSV",
    csvNota: "A lista por aluno, com nome e e-mail, nas colunas do relatório Attendee do Zoom.",
    verComoTabela: "Ver como tabela",
    verComoGrafico: "Ver como gráfico",
    blocos: { alunos: "Lista por aluno", chat: "Chat", enquetes: "Enquetes", perguntas: "Perguntas", presenca: "Presença", replay: "Replay", simulacao: "Simulação", vagas: "Vagas" },
    pico: "Pico",
    mediaPresentes: "Média de presentes",
    minuto: "Minuto",
    presentes: "Presentes",
    sairam: (n: number) => (n === 1 ? "1 saiu" : `${n} saíram`),
    semQuedas: "Nenhuma queda registrada.",
    curvaResumo: (pico: number, minuto: string, media: number) => `Pico de ${pico} às ${minuto}; média de ${media} presentes.`,
    curvaVazia: "Ninguém mandou sinal de presença ainda.",
    colunas: {
      aluno: "Aluno",
      ateOFim: "Até o fim",
      enquetes: "Enquetes",
      entradas: "Entradas",
      entrou: "Entrou",
      mensagens: "Mensagens",
      ofertaClicada: "Oferta clicada",
      perguntas: "Perguntas",
      pontuacao: "Pontuação",
      reacoes: "Reações",
      saiu: "Saiu",
      tempo: "Tempo na sessão",
      vaga: "Vaga"
    },
    sim: "Sim",
    nao: "Não",
    vagaGarantidaCurta: "Vaga garantida",
    semVaga: "Sem vaga",
    semOrigem: "Sem link de origem",
    definicoes: {
      ateOFim: "95 % do vídeo, sobre quem esteve",
      compareceram: "pelo menos 30 s na sala",
      enquetes: "opções marcadas",
      mensagens: "só alunos",
      perguntas: "na aba Perguntas",
      pico: (minuto: string) => `no melhor momento (${minuto})`,
      reacoes: "na barra do aluno",
      replay: "desde que o replay abriu",
      taxa: "presentes com vaga ÷ vagas garantidas",
      tempoMedio: "minutos por aluno presente",
      vagasGarantidas: "Garantir vaga"
    },
    seloAoVivo: 'Selo "Ao vivo"',
    /** A primeira linha do bloco Simulacao na Live ao vivo (R7): sem o selo da gravada, so quem decidiu. */
    simulacaoDaLive: "Simulação da live",
    ligado: "ligado",
    desligado: "desligado",
    decididoPor: (nome: string, data: string) => `decidido por ${nome} em ${data}`,
    semDecisao: "sem decisão registrada",
    avisoSimulacao: "Estes números são da simulação e não entram em nenhum outro número.",
    roteiroEntraram: (n: number) => (n === 1 ? "1 comentário do roteiro entrou" : `${n} comentários do roteiro entraram`),
    roteiroFaltaram: (n: number) => (n === 1 ? "1 não disparou" : `${n} não dispararam`),
    roteiroProntos: (n: number) => (n === 1 ? "1 item pronto no roteiro" : `${n} itens prontos no roteiro`),
    perguntasStatus: { answered: "Respondidas", dismissed: "Dispensadas", open: "Abertas" },
    feitas: "Feitas",
    maisVotadas: "Mais votadas",
    votos: (n: number) => (n === 1 ? "1 voto" : `${n} votos`),
    respondidaPor: (nome: string) => `respondida por ${nome}`,
    reacoesNomes: { clap: "Palmas", fire: "Fogo", laugh: "Risos", like: "Curtir", love: "Amei", wow: "Uau" },
    formulaQuentes: "mensagem 1 (até 50), pergunta 2, reação 0,5, enquete 1 e cada 10 min presente 1; de 0 a 100 pelo maior da sessão.",
    pontos: (n: number) => `${n} pts`,
    mensagensDe: (n: number) => (n === 1 ? "1 mensagem" : `${n} mensagens`),
    alunoSemNome: "Aluno",
    replayVistos: "Vistos",
    replayAssistido: "Assistido, em média",
    /** Legado: enquetes de antes de 10/11/2026 (D64) marcadas como anonimas; as novas guardam sempre quem respondeu. */
    anonima: "Anônima: só as barras.",
    semRespostas: "Ninguém respondeu ainda.",
    semMensagens: "Nenhuma mensagem de aluno nesta sessão.",
    semReacoes: "Nenhuma reação nesta sessão.",
    semPerguntas: "Nenhuma pergunta nesta sessão.",
    semEnquetes: "Nenhuma enquete nesta sessão.",
    semAlunos: "Ninguém esteve nesta sessão nem garantiu vaga.",
    semSessoes: "Nenhuma sessão começou ainda.",
    dispositivo: { desktop: "computador", mobile: "celular" },
    carregando: "Carregando o relatório"
  },
  /* Fase 4 (docs/30 §11): uma chave por frente, cada uma no seu arquivo de src/lib/webinar-copy-v4/. */
  paineis: PAINEIS_COPY,
  exportar: EXPORTAR_COPY,
  oferta: OFERTA_COPY,
  simulacao: SIMULACAO_COPY,
  seguimento: SEGUIMENTO_COPY,
  assistente: ASSISTENTE_COPY,
  vertical: VERTICAL_COPY,
  jit: JIT_COPY,
  traducao: TRADUCAO_COPY,
  /* A sala do aluno V2 (docs/31 §1): src/lib/webinar-copy-v4/sala-v2.ts. */
  salaV2: SALA_V2_COPY,
  /* O console V2 de quem apresenta (docs/31 V2-13 a V2-15): src/lib/webinar-copy-v4/console-v2.ts. */
  consoleV2: CONSOLE_V2_COPY,
  /* A "Na tela" (docs/31 §12): src/lib/webinar-copy-v4/na-tela.ts. */
  naTela: NA_TELA_COPY,
  /* As pessoas que comentam e a pergunta simulada (docs/31 §13.1): src/lib/webinar-copy-v4/pessoas.ts. */
  pessoas: PESSOAS_COPY,
  /* O link aberto (docs/30 §14): src/lib/webinar-copy-v4/link-aberto.ts. */
  linkAberto: LINK_ABERTO_COPY
} as const;

export type WebinarCopy = typeof WEBINAR_COPY;
