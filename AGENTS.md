# Bunker707 Member Area Instructions

## Project Scope

This workspace is for the Bunker707 student member area.

The product is a closed member platform for an AI school. It is not a public storefront and does not include internal checkout in the MVP. Sales happen through external platforms such as Hotmart, Ticto, TikTok, or similar providers. The app receives external events and controls internal access through entitlements.

Current focus: student experience.

Do not prioritize admin/professor dashboard unless the user explicitly asks for it.

## Source Of Truth

Before making product, UX, architecture, or implementation decisions, read the relevant docs:

- `README.md`
- `docs/01-visao-produto.md`
- `docs/02-area-aluno-ux.md`
- `docs/03-referencia-astron.md`
- `docs/04-arquitetura-tecnica.md`
- `docs/05-modelo-dados.md`
- `docs/06-seguranca-operacao.md`
- `docs/07-roadmap-mvp.md`
- `docs/08-backlog-inicial.md`
- `docs/09-decisoes-abertas.md`
- `docs/11-inventario-coleta-astron.md`
- `docs/12-design-system-bunker707.md`
- `docs/13-padroes-engenharia.md`
- `docs/16-auditoria-tecnica-2026-10-01.md`
- `docs/17-admin-produtor-redesign.md` (proposta de reconstrucao da area do produtor; vale para qualquer trabalho em `/admin`; desde 28/11/2026, a fileira Lives da home e uma fileira da Vitrine, que a equipe oculta, mostra e move como as outras)
- `docs/18-padrao-de-testes.md` (padrao de testes, dados de teste e rotina: toda PR de funcionalidade ou correcao traz teste de comportamento)
- `docs/19-infra-hetzner-e-email.md` (infra propria na Hetzner, custos verificados, e-mail transacional no Resend e cronograma; vale para qualquer trabalho de deploy, e-mail ou infra)
- `docs/20-runbook-hetzner.md` (servidor proprio na Hetzner: `infra/`, Dockerfile, deploy, backup, incidentes; nada cobrado e criado sem ok do produtor no chat; desde 26/11/2026, o §8D: `PROVEDOR=netcup` com os servidores fixos na netcup, o gravador por hora na Vultr e o backup no Cloudflare R2; desde 27/11/2026, o §8E: na Hetzner o backup vai para o Storage Box e para o R2, nos dois)
- `docs/21-retomada-migracao-hetzner.md` (estado da migracao para a Hetzner e proximos passos, na ordem; ler primeiro ao retomar esse trabalho; desde 03/11/2026 a producao fica guardada em snapshot, secao 10; desde 26/11/2026, com a Hetzner bloqueada, a producao vai para netcup, Vultr e R2, secao 12)
- `docs/22-comunicacao-notificacoes-e-pop-ups.md` (Comunicacao v1: sino do aluno, avisos e pop-ups criados pela equipe, segmentos por regras, envio pelo tick e limites fixos; desde 28/11/2026, as regras de vencimento do acesso, "Acesso perto de vencer" e "Acesso vencido", com a receita dos avisos de 90, 30 e 7 dias no §3.1; vale para qualquer trabalho em Comunicacao, sino ou pop-ups)
- `docs/23-comunicacao-v2-fluxos.md` (Comunicacao v2: quem envia e icone de cada notificacao, tempo no sino, audio ouvido, notificacoes seguintes no editor e Fluxos com regras num motor so no tick, visitas de pagina e o limite de 3 por dia; vale para qualquer trabalho em Comunicacao, sino, notificacoes seguintes ou fluxos)
- `docs/24-comunicacao-v3a-sino-e-avisos.md` (Comunicacao v3a: CRUD dos avisos no menu, editar e excluir a notificacao enviada, "Mostrar de novo" no pop-up "Uma vez", lixeira do aluno, cartao clicavel, Mudar resposta, reacoes, enquetes, regras novas e o sino numa consulta so com a primeira pagina guardada no navegador; vale para qualquer trabalho em Comunicacao, sino, avisos, reacoes ou enquetes)
- `docs/25-comunicacao-v3b1-pop-ups.md` (Comunicacao v3b-1: onde o pop-up aparece e onde nunca, ao abrir a pagina ou ao concluir uma aula, quantas vezes para cada aluno escolhido pela equipe sem limite fixo entre pop-ups, o "Volta em" do Lembrar depois, Como fechar, um de cada vez e nunca com o nosso player tocando, mapa + plano + `POST /api/popups/[id]/show` e a memoria de 1 minuto do navegador; vale para qualquer trabalho em pop-ups, Comunicacao ou no player da pagina da aula)
- `docs/26-comunicacao-design-do-pop-up.md` (Design do pop-up: o card Design com Padrão ou Personalizado, video curto ou imagem que some num degrade, texto por zonas, blocos selo/titulo/texto/botoes/audio/espaco, fontes enviadas sem Google na hora, cores e degrades, X e links, previa de celular e computador, dica de contraste, `popup_design` + `communication_fonts` + buckets de video e fontes, zod no salvar e no ler; vale para qualquer trabalho no visual do pop-up, no card Design do editor, nos envios de video e fonte ou no `MemberPopupCard`)
- `docs/27-comunicacao-design-livre.md` (Design Livre do pop-up: a terceira opcao Livre do card Design, o editor de tela cheia no estilo do Elementor com Elementos, Camadas, desenho com arrastar/alcas/guias, Conteudo/Estilo/Avancado, Pop-up, Revisar, desfazer/refazer e "Salvar rascunho" sem fechar o editor, elementos soltos ou na sequencia, o `PopupFreeCard` num pedaco proprio, o pop-up inteiro encolhido no celular com piso de 12 px, `mode: "free"` na mesma coluna `popup_design` sem migracao, so caminhos dos nossos buckets com o endereco montado pela origem conferida, o contrato do JSON (§9) para a IA; o acabamento L1.1 (§13): Copiar e colar o design, as instrucoes para a IA geradas do §9, "Usar o design Personalizado", o quarto modelo e a dica "texto no celular" so quando o piso muda o encaixe; vale para qualquer trabalho no Livre, no card Design, no `PopupFreeCard`, ou nos envios de imagem do Livre)
- `docs/28-comunicacao-modelos.md` (Modelos da Comunicacao: a aba Modelos com Notificacao, Pop-up e Design (Personalizado ou Livre), "Salvar como modelo" no editor e no ⋯, "Novo aviso" com modelos e "Usar" que abre o aviso preenchido sem gravar, o modo modelo do editor e a pagina do modelo de Design, "Meus modelos" no card Design e a aba Modelos do editor Livre, `communication_templates` (migracao `202610250001`) com payload versao 1 lido parte por parte, datas que nunca entram, o salvar que nunca apaga arquivo e a limpeza lendo os modelos pelo jsonb cru; vale para qualquer trabalho em modelos, no card Design, no editor do aviso ou na limpeza de arquivos)
- `docs/29-comunicacao-v3b2-momentos-relatorio-e-players.md` (Comunicacao v3b-2: a hora marcada ao vivo (com `Começa: Em uma data` o pop-up abre na hora para quem ja esta na pagina, plano ate 24 h antes, 409 `not_started` com uma segunda tentativa, despertador pela hora de parede, sem pedido em laco), os momentos "No primeiro acesso" (decidido no recalculo do segmento, com a marca `first_access_at` e os produtos em `popup_access_products`) e "Ao concluir um curso" (a virada pela rota de progresso, conferida no `show`), o relatorio do pop-up (`communication_popup_report`, indice parcial em `student_events`, cache de 60 s), a ponte por `postMessage` com o Bunny, o Vimeo e o Mux (origens exatas, sem SDK, o fim do video conclui a aula, o pop-up espera o video parar), a politica que impede o aluno de gravar linhas de avisos no historico, as faixas do recalculo em :07/:22/:37/:52, a migracao `202610260001` antes do merge e a regra de nao publicar os momentos novos com o app de antes no ar (R1); vale para qualquer trabalho em pop-ups, momentos do pop-up, relatorio do pop-up, recalculo do segmento ou no player da pagina da aula)
- `docs/30-webinarios.md` (Webinarios: Live ao vivo no Jitsi proprio sem marca d'agua (cx23 agora, cx33 depois; Jibri por hora em servidor separado, gravacao em 1080p), Live gravada com o chat original por offset e todas as funcoes do Hot Webinar por fases, chat/reacoes/enquetes/perguntas/presenca no nosso banco, paineis "Lives ao vivo" e "Lives gravadas" com CSV nos nomes do Zoom, regra de qualidade por tamanho na tela (palco 720p/1080p, tela 1080p a 30 quadros, miniaturas ate 360p), CDC/LGPD, fases 1 a 4 e decisoes D1-D26; desde 10/11/2026, a foto do perfil na sala (o aceite do chat na versao 2, D62; desde 13/11/2026 a foto enviada pelo Perfil aparece sempre que existir, sem depender do aceite, tambem na miniatura do motor, com o `mod_bunker_presence_guard` no Prosody, D115) e o fio das Perguntas (`webinar_question_replies`, migracao `202611100001`, D63), e ninguem participa como anonimo nem com apelido: todo aluno aparece com o primeiro nome e a inicial do sobrenome, o pedido antigo de anonimo e recusado e o que foi gravado antes continua como estava, sem migracao (D64); a Na tela (a mensagem e a enquete fixadas em toda aba do painel, um banner e um QR Code por sessao no palco largo ou na faixa abaixo do palco, o estado na consulta de 5 s do chat pelo carimbo da sessao, `webinar_screen_items` + `webinar_screen_displays` + `webinar_screen_report`, migracao `202611100002`, a rota `screen-events`, o bloco Na tela do relatorio, link so em mensagem da equipe e a moderacao por pessoa tambem na Live gravada, D65 a D73) e a lista do que o Zoom tem e ainda falta (§2.10); desde 11/11/2026, a Simulacao e o roteiro tambem na Live ao vivo (o zero no `started_at`, a faixa pela duracao prevista, as regras travadas no ar, o tick que solta os itens so depois do comeco e no maximo 5 min atrasados, o Novo comentario do console com Enviar agora sem item, a frase da live do CDC obrigatoria, nunca o selo Ao vivo da gravada, o check `webinar_sessions_simulation_live_v7`) e a foto de quem comenta (`persona_avatar_path` no item e na mensagem scripted, so do nosso bucket; o D62 atualizado), na mesma migracao `202611100002`, com o bloco Simulacao do relatorio da live a parte (D74); desde 12/11/2026, a rodada v9 (D85 a D91): a resposta escrita de uma pergunta so no fio dela, nunca no chat; mudar os participantes simulados e salvar a Simulacao sem a frase e sem a caixa na tela (o servidor grava a frase sozinho; o "Comeca quando voce entra" ainda pede); O que abre o link no banner (`link_target`); Responder como (Meu nome, Equipe, Outro nome; `answer_author` e `author_as`); Mostrar na tela o comentario ou a pergunta (`webinar_screen_comments`, so a referencia, um por vez), tudo na migracao `202611150001`; os participantes simulados que variam sozinhos pela semente (a chave `vary` no jsonb, sem migracao) e as miniaturas Lateral, Embaixo e Esconder guardadas no navegador; desde 12/11/2026, a tarde, a rodada v10 (D92 a D97): Marcar como vista nas Perguntas do console (`thread_seen_at` e `thread_seen_by`, migracao `202611160001`), o Responder do aluno no fim do fio, o painel do console de volta a 514 px, Embaixo recarregando so o video (sozinho com o microfone e a camera desligados, pelo menu com algo no ar, na proxima entrada com a sala trancada), o console sem o aviso da mao levantada do motor e a live encerrada sem o dialogo do motor (`notifyOnConferenceDestruction` falso); e a rodada v11 (D98 a D104): curtir a resposta e o fio de uma pergunta, pelos alunos e pela equipe (`webinar_question_likes`, migracao `202611170001`), o aviso de resposta nova no item Perguntas da sala, a mao levantada no palco do console desenhada pela pagina (o selo e o aviso com Ver fila) e a fila com Proximo, a troca das miniaturas que sai da sala de video antes de recarregar, a opcao de nao mostrar aos alunos quantas pessoas estao na sala (`room_settings.showPresentCount`) a janela A live foi encerrada da propria pagina quando a live acaba com o aluno na sala, e a regra de nao tirar nada do motor sem o nosso equivalente; e a rodada v12 (D105 a D107, sem migracao): as miniaturas so com Lateral e Esconder (o Embaixo saiu, e com ele a recarga do video: nada tira a pessoa da sala de video por causa das miniaturas), o numero de mensagens novas no item Chat do console enquanto o Chat nao esta na tela, e a chave Mostrar quantas pessoas estao na sala tambem no console, no alto da entrada Presença (que passa a existir sempre na live e na gravada), com o sinal de presenca de 15 s relendo a chave a parte e dizendo se o numero esta escondido (`presentHidden`); desde 13/11/2026, o gravador por hora que funciona de ponta a ponta (a saude do Jibri perguntada por dentro do container, §6.7) e o replay que vira aula (§6.8, D108 a D114, sem migracao): o card Publicar replay como aula com o modulo pela lista do produto, no editor e no painel Gravação do console, a aula publicada que nasce sozinha quando o replay nasce ou pelo Publicar replay do encerrado, uma aula por webinario (`lesson-replay-<id>`), sempre por ultimo no modulo, e a retencao que nao apaga o video que virou aula; no mesmo dia, o Jicofo sem dar papel a ninguem (`JICOFO_ENABLE_AUTH=0` no compose do motor, D116: com a autenticacao dele ligada, todo token valido virava moderador no motor, o do aluno tambem; o `smoke.sh` confere); desde 13/11/2026, a lista de pessoas que comentam e uma so da escola (D117: o nome unico na escola, a origem nula quando o webinario sai, o Duplicar sem copiar a lista, as repetidas juntadas pela migracao `202611180001`), o roteiro do editor em linhas fechadas, uma aberta por vez, com a busca e a caixa com rolagem a partir de 9 mensagens (D118), e a lista de pessoas fechada numa linha que abre em Gerenciar pessoas (D119); no mesmo dia, os participantes simulados nas miniaturas da Live ao vivo (D120 e §6.9: as pessoas que comentam da lista da escola, com foto e depois sem foto, em cada grupo primeiro as do roteiro daquele webinario, e nomes genericos, ate 300, na ordem quem modera, alunos de verdade, simulados com foto, simulados sem foto; quem desenha e o proprio motor, pelo `infra/jitsi/web/bunker707-plateia.js`, sem conexao por simulado; a lista em `GET /api/webinars/[id]/audience`, a pagina manda ao iframe e descarta os sinais de um simulado, o console so repassa ao gravador; sem migracao; so chega ao servidor pelo `deploy-meet`) e quem sai e volta a Live ao vivo (D121 e D122: o historico do chat de quem entra, as 200 mensagens mais novas da sessao antes da primeira janela, por `GET /api/webinars/[id]/chat?sessao=&before=`, so na live; e a miniatura que nao se repete: quando a conexao cai sem o motor se despedir o Prosody guarda a sessao por 60 s, o `mod_bunker_ghost_guard` tira a entrada antiga da mesma conta do token quando ela entra de novo, so a que caiu, e o Sair da sala espera o aviso de saida do motor ate 1,5 s antes de tirar o iframe, `createRoomLeave`; sem migracao; o modulo so chega ao servidor pelo `deploy-meet`); desde 14/11/2026, o console que nao fica preso quando um pedido fica sem resposta (D123: toda acao da mesa passa pelo `settleAction` de `src/lib/action-result.ts`, e a chamada que lanca vira erro comum com os botoes de volta; visto no reinicio automatico dos servidores as 05:30 UTC, A58); desde 14/11/2026, a coluna de miniaturas da Live gravada (D124, ligada pela `RECORDED_AUDIENCE_COLUMN` desde a Live gravada de um video so, D125: a propria pagina desenha ao lado do video a miniatura do proprio aluno e os participantes simulados daquele segundo, pela mesma lista de `GET /api/webinars/[id]/audience`, so com a Simulacao ligada, o video no ar, no computador e no desenho normal, nunca no Replay; o video encolhe pela `--room-video-right`; a gravacao que vira Live gravada sai sem miniaturas, A61; sem migracao, so o app); o plano A da Live gravada (A62: a camera e a tela em pecas separadas, remontadas na gravada) foi abandonado em 15/11/2026 depois de tres testes em producao (10 a 19 quadros por segundo), e o arquivo do gravador, o receptor e a previa sairam da instancia, ficando so a CPU do gravador no campo `cpu` do aviso de fim (docs/20 §8B.10); no lugar, a Live gravada de um video so (D125: o circulo Live gravada ao lado do Gravar no console grava so a tela compartilhada de quem modera, preto sem compartilhamento e so a voz de quem modera, pelo modo na presenca de quem modera lido pelo `infra/jitsi/web/bunker707-gravacao.js` no gravador, ou o video pronto enviado pela equipe, com a simulacao do ao vivo em volta e a coluna de miniaturas de D124 ligada; o Gravar de novo na mesma live, com a maquina que so volta quando a live acaba, A64; a retencao que nao apaga o video de uma Live gravada); e o video gravado com 30 quadros por segundo (A65: os testes do plano A na Bunny com uma imagem nova a cada 3 ou 4 quadros; D126: o VP8 primeiro na camera e na tela, no lugar do AV1 padrao da imagem, que segurava o envio de quem apresenta; a linha `bunker707-fluidez` do gravador a cada 10 s, mandada pelo `finalize.sh` no campo `fluidez` do aviso de fim); desde 23/11/2026, o link aberto (§14, D127 a D134: quem nao e aluno entra por `/webinarios/<slug>/entrar` com o que a equipe escolheu pedir, como convidado preso aquele webinario, nunca aluno; `profiles.is_guest` e `webinar_guests` na migracao `202611190001`; as guardas negam o convidado fora do webinario dele, `allowGuest`; com o link ligado nada simulado aparece); desde 05/12/2026, a versao do meio em 720p e o 1080p a 8 Mbit/s (D149: os tamanhos das tres versoes do video de quem apresenta sao fixos no motor, e o `infra/jitsi/web/bunker707-degraus.js` troca as duas menores por 360p e 720p; `VIDEOQUALITY_BITRATE_FULL` e `_SCREEN` a 8 Mbit/s e `_HIGH` a 2,5 no `.env` do motor, que o `deploy-meet` atualiza; `minHeightForQualityLvl` em 240 e 480 so para miniaturas, grade e palco duplo; a conta de banda nova no §7.1; so chega ao servidor pelo `deploy-meet`); desde 05/12/2026, o Copiar link da live no topo do console, so com o link aberto ligado, o webinario publicado e nao cancelado (D150: `openLinkSharePath`, `webinar.openLinkPath`, sem migracao); desde 05/12/2026, o aplicativo Live Bunker707 do Mac (`services/live-mac`, D145) com o microfone limpo pelo Isolamento de Som da Apple em duas passagens (D151), a camera flutuante por cima da tela compartilhada (D152), o desenho na tela com a prancheta na mesa digitalizadora (D153) e as cenas com o botao Apresentacao dentro do console, desenhado so pelo aplicativo, sem mudar o site (D154: cena e uma coisa, quadro e outra); vale para qualquer trabalho em webinarios, lives, sala ao vivo, live gravada, roteiro de chat, simulacao, perguntas, Na tela, Jitsi, Jibri, link aberto, no aplicativo Live Bunker707 ou nos paineis de lives)
- `docs/31-webinarios-redesign-v2.md` (Redesign V2 dos webinarios, aprovado em 31/10/2026: plano A com o iframe do motor estilizado por CSS na instancia, sala do aluno sem Minimizar, selos Ao vivo e Gravando no palco, barra de circulos, painel com tres abas e recolher, chat no estilo do Zoom, enquete no meio do palco, temas claro e escuro so na sala e no console, console em tela cheia com a barra de quem apresenta nossa, pagina do webinario, celular, os quatro layouts do motor, e as funcoes novas: comentario em destaque no palco, roteiro e simulacao na live ao vivo, tela compartilhada com permissao e a correcao da moderacao de tela; o console no estilo do YouTube e a saida protegida do console com a sala no ar (§10); os ajustes do teste do produtor de 10/11/2026 (§11): a pagina do webinario no padrao da pagina do curso, os seletores numa pilula so, os campos do console sem o contorno afastado e o botao do menu da miniatura; a Na tela (§12): as camadas do palco e a ordem, a area das fixadas no painel no lugar do bloco da aba Chat, as pilulas com o painel fechado, a faixa abaixo do palco (menos de 640 px, capa e a doca do vertical) e a entrada Na tela do console com a Previa; a rodada v9 de 12/11/2026 (§14): as pilulas do palco com a foto e 8 s, o painel de 320 a 400 px com transicao de 220 ms, o banner com O que abre o link, o cartao do comentario na tela, Responder como, Variar sozinho no controle, as miniaturas no menu Visão do vídeo (Embaixo so vale quando o video carrega) e a folha do motor com a mao levantada e os pontos de audio (so chega ao servidor pelo `deploy-meet`, com o ok do produtor); a rodada v10 de 12/11/2026 (§15): Embaixo valendo na hora, Marcar como vista, o painel do console mais largo e o Variar sozinho com uma linha por regra, o Responder no fim do fio, e os avisos e os dialogos do motor vestidos pela folha; a rodada v11 de 12/11/2026 (§16): a frase Mudando as miniaturas de lugar, o numero das respostas novas no trilho, o polegar na resposta e no fio, o selo das maos no palco do console, a chave Mostrar quantas pessoas estao na sala e a janela A live foi encerrada; a rodada v12 de 12/11/2026 (§17): as miniaturas sem o Embaixo, o contador no item Chat do trilho do console, a chave do numero de pessoas no alto da Presença e o selo dos presentes que abre a Presença e termina em so a equipe ve; o roteiro e as pessoas com muita gente de 13/11/2026 (§18): a lista da escola, as linhas fechadas do roteiro com a busca e a lista de pessoas numa linha; os participantes simulados nas miniaturas (§19): desenhados pelo motor como quem esta com a camera desligada, depois dos alunos de verdade, nunca no palco nem no video do console; as miniaturas na Live gravada (§20): a coluna de 213 px desenhada pela pagina ao lado do video, com a miniatura do proprio aluno no alto; o Copiar link da live no topo do console (§22): o circulo com a dica ate 1535 px e a pilula dai em diante, depois do Atualizar; vale sobre o docs/30 onde houver conflito, para qualquer trabalho na sala, no console, na pagina do webinario, na Na tela ou nos temas da sala)
- `docs/32-produto-licenciado.md` (PROPOSTA em discussao, com as respostas do produtor de 10 e 11/11/2026 marcadas no texto (nome Bunker Members; Painel com e-mail e senha, D40; chaves criadas pelo fluxo de infra, D41; o Emissor e o Painel num servidor so deles desde o comeco, `bunker707-licencas`, o mais barato da Hetzner, D39; o produto vendido e ensaiado como cliente novo num servidor vazio da Hetzner, `bunker707-teste`, criado para o ensaio e apagado depois, e depois na Contabo e em outros provedores; a `dev` continua na Vercel com o Supabase da nuvem; o teste de cliente novo roda inteiro nos nossos servidores, sem a Vercel, com a nossa escola de producao ligada para vender e conectada ao Emissor pela etapa `conectar-licencas`, D42): vender a area de membros como produto licenciado instalado no servidor do comprador, com o nome provisorio Area Bunker; Licenca anual com Anos adicionais ou vitalicia, uma Licenca para uma area de membros num endereco, sem Instalacao de teste; Chave de ativacao de uso unico, licenca assinada presa ao endereco e conferencia diaria pelo tick; tres degraus (Aviso, Admin limitado, Escola congelada), que valem tambem para a Licenca anual vencida depois de 15 dias de carencia; o Admin limitado nunca barra o que a lei e a seguranca pedem, a Escola congelada barra todo acesso novo e o aluno que ja esta dentro nao perde o que tem; o Emissor no repositorio privado proprio `bunker-licensing`, com o Painel de licencas da equipe em `licencas.bunker707.com.br` e a tela Planos em que o produtor escolhe o que esta a venda (o Ano adicional de 12 meses nunca desliga com Licenca anual de pe), e o Verificador em `src/server/licensing`; lote fundador instalado pela equipe antes da venda aberta; uma imagem para todos e o Pacote da versao; instalador de um comando, assistente de dominio e kit da IA; modulos de pagamento unico vendidos a parte numa loja dentro da nossa area, ligados pela Licenca e declarados num manifesto, com os Webinarios como o primeiro; a compra aplicada a Licenca pelo codigo no checkout, pelo e-mail ou pelo resgate; o §7.1 sobre a copia alterada (tirar a conferencia custa horas a quem sabe; conferencia que conta o que esta rodando, radar por denuncia, Node sem arquivo carregado antes e, so com o Emissor em servidor proprio, a marca do comprador em cada pacote); marca branca; kit de recuperacao e clausula de continuidade; decisoes D1-D42, abertas A1-A36 e o que rodou e nao rodou no §16; ler antes de qualquer trabalho em licencas, no instalador, na entrega das versoes, na marca branca, nos modulos vendidos a parte ou na venda da area como produto)

Update docs when decisions change.

Use `docs/11-inventario-coleta-astron.md` as the detailed UX/functionality reference from the Astron Academy walkthrough. Do not copy personal data, proprietary text, brand assets, or a literal visual clone.

## Product Rules

- The student area comes first.
- Use a streaming-inspired home: hero, overlapping first row, carousels, vertical cards.
- Use a hamburger menu that opens a sidebar.
- Cards should be vertical, not horizontal.
- The platform should show only content the student can access.
- Internal entitlements are the source of truth for access.
- Payment provider data is input, not authorization truth.
- Track student behavior from the start.

## Recommended Stack

- Next.js App Router
- TypeScript
- Tailwind CSS
- shadcn/ui
- Supabase Postgres with RLS
- Supabase Auth
- Mux or Bunny Stream for video
- PostHog for product analytics
- Sentry for monitoring
- Trigger.dev or Inngest for background jobs
- Hetzner in production (since 26/11/2026 moving to netcup + Vultr + Cloudflare R2 with `PROVEDOR=netcup`, docs/20 §8D; Hetzner becomes staging if it comes back) (`main`, `deploy-membros`; kept in snapshot until launch since 03/11/2026: `restaurar` before any deploy or test there, `snapshot` with `CONFIRMAR=apagar` after, docs/20 §4A.7 and docs/21 §10); Vercel + Supabase cloud as the test environment (`dev`, team-created accounts only). Flow: task branch -> PR to `dev` -> producer tests -> PR `dev` -> `main` -> deploy (`CONTRIBUTING.md`)

## Engineering Conventions

- Prefer clear modular code over premature abstractions.
- Keep provider integrations behind adapters.
- Keep access logic separate from payment provider parsing.
- Do not put service keys in browser code.
- Do not host video files in the app server.
- Use mock data for UI-first prototypes when the backend is not ready.
- Add RLS for exposed Supabase tables.
- Treat webhooks as untrusted until validated.
- Make webhook processing idempotent.
- Record raw webhook payloads for audit and reprocessing.

## Repository Standards

- This workspace uses one private GitHub repository for the member area and CMS.
- Treat `main` as the trunk branch; enable GitHub branch protection when the account plan allows it.
- Use Conventional Commits: `feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `ci`, `build`, `perf`, or `revert`.
- Before opening or merging work, run `npm run verify`.
- Keep repo workflow rules in `CONTRIBUTING.md` and `docs/13-padroes-engenharia.md`.
- Never commit local backups, build artifacts, `.env` files, provider service keys, access tokens, raw personal data, or private webhook payloads.

## Suggested App Modules

```txt
src/
  app/
    api/
      webhooks/
      progress/
      search/
      support/
  server/
    auth/
    db/
    access/
    content/
    progress/
    events/
    payments/
    video/
    support/
    jobs/
```

## MVP Priority

1. App shell.
2. Home.
3. Sidebar/hamburger.
4. Vertical cards and carousels.
5. Minhas compras.
6. Course/trail page.
7. Lesson page with player and playlist.
8. Progress.
9. Entitlements.
10. Search, profile and support.

Community, member wall, conversations, ranking, certificates, AI lesson assistant and admin dashboard are later phases unless explicitly requested.
