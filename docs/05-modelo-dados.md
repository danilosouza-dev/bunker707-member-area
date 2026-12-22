# Modelo de Dados Inicial

Este e um modelo conceitual para o MVP. O schema final pode ser ajustado durante a implementacao.

## Entidades principais

```txt
users
profiles
external_accounts
products
product_combos
product_combo_items
entitlements
courses
formations
formation_courses
bootcamps
modules
lessons
lesson_materials
lesson_comments
lesson_comment_reactions
lesson_comment_reports
lesson_comment_moderation_actions
lesson_comment_blocked_words
content_release_rules
material_access_rules
content_drafts
content_versions
admin_roles
admin_functions
admin_activity_log
lesson_progress
course_progress
product_progress
learning_tasks
learning_task_submissions
saved_items
student_events
webhook_events
email_outbox
email_webhook_events
campaigns
notifications
campaign_deliveries
integration_settings
ai_agents
ai_agent_scopes
support_tickets
```

## Usuarios e perfil

### users

Representa a identidade autenticada. No MVP atual vem de Supabase Auth.

Campos conceituais:

- id;
- auth_provider;
- auth_provider_user_id;
- email;
- created_at;
- updated_at.

### profiles

Dados editaveis do aluno.

- id;
- user_id/id do Supabase Auth;
- email;
- full_name;
- avatar_url;
- phone;
- birth_date;
- document;
- created_at;
- updated_at.

## Acesso

### external_accounts

Relaciona um aluno a plataformas externas.

- id;
- user_id;
- provider: hotmart, ticto, tiktok, manual;
- external_customer_id;
- email_used_in_purchase;
- created_at.

### products

Representa um produto/plano interno da Bunker707.

- id;
- type: formation, standalone_course, mentorship, webinar, generic_product, bootcamp, platform_access;
- name;
- slug;
- description;
- target_type: formation, standalone_course, mentorship, webinar, product, bootcamp, platform;
- target_id;
- active;
- created_at.

### product_combos

Combos sao pacotes internos que agrupam produtos existentes. Eles nao criam checkout dentro da plataforma.

- id;
- name;
- description;
- status: active, draft, paused;
- default_cohort_id ou cohort_name;
- created_at;
- updated_at.

Regra: quando uma venda externa corresponde a um combo, o processamento do webhook deve resolver os produtos incluidos e criar/atualizar entitlements internos para cada alvo liberado. O combo em si nao substitui entitlement.

Implementacao atual:

- `product_combos` e `product_combo_items` possuem migration propria;
- o CRM usa rota administrativa `/api/admin/combos` para criar, editar e remover combos;
- combos sao persistidos somente no Supabase; sem banco configurado, o CRM deve falhar explicitamente.

### product_combo_items

Relaciona um combo aos produtos que ele libera.

- id;
- combo_id;
- product_id;
- target_type;
- target_id;
- created_at.

Regras:

- combo pode incluir cursos, formacoes, mentorias, webinarios, produtos genericos e bootcamps;
- remover um item do combo nao deve revogar automaticamente acessos ja concedidos sem uma operacao administrativa explicita;
- desde 28/11/2026 cada item tem prazo proprio (`access_unit`, `access_amount`; nulos = para sempre) e o pacote aceita o item "todas as formacoes" (`product_combos.all_formations`): ver "Prazo de acesso por curso e todas as formacoes" na secao Webhooks;
- a auditoria deve registrar alteracoes em combos ativos.

### entitlements

Permissoes reais do aluno.

- id;
- user_id;
- source_provider;
- source_event_id;
- product_id;
- target_type: platform, formation, standalone_course, mentorship, webinar, product, bootcamp;
- target_id;
- status: active, suspended, revoked, expired;
- starts_at;
- ends_at;
- created_at;
- updated_at.

Regra: a interface nunca deve liberar conteudo apenas por dados de pagamento. Sempre consultar entitlement.

Implementacao atual:

- `entitlements` existe como tabela interna com RLS;
- aluno autenticado pode ler somente seus proprios entitlements;
- cliente nao pode criar, editar ou remover entitlement;
- webhooks, CRM e operacoes manuais devem alterar entitlements apenas via servidor/admin.
- a area do aluno aplica entitlements ativos por usuario autenticado para liberar cards, paginas e `Minhas compras`;
- enquanto o CRM manual e a tabela de entitlements coexistirem, o backend tambem reconhece os cursos ativos vinculados ao aluno por email/id e sincroniza esses cursos para `entitlements` quando o usuario Auth ja existe;
- quando um curso/produto ou aluno sai do CRM manual, os entitlements gerenciados pela origem `admin-student:*` sao marcados como `revoked`; entitlements criados por webhooks externos nao sao apagados por essa rotina;
- o modo de preview de acesso e ferramenta administrativa: so aparece para a equipe da escola toda (papel em `admin_roles` sem escopo por curso; o Professor nao) e nao altera a experiencia de alunos comuns. Na area do aluno, a equipe abre conteudo sem compra; o Professor, so os cursos dele.
- `starts_at` e o inicio da contagem das regras de liberacao "depois da compra/inscricao": a data mostrada ao aluno (`Liberação em 08/01/2026`) e a liberacao real saem da mesma conta (`resolveReleaseState` em `src/server/access/release-policy.ts`), usando o acesso ativo mais antigo que vale para o conteudo, no fuso de Sao Paulo.
- ponto de extensao da garantia (sem migracao nesta fase): quando o pipeline de webhooks gravar o fim da garantia da compra (Hotmart: `purchase.warranty_expire_date`), entra uma coluna opcional `warranty_ends_at` em `entitlements` (migracao `202610130002+`), enviada em `getReleasePolicyEntitlements` (`src/server/db/platform-store.ts`). A conta ja aceita esse campo e so o usa quando a regra pedir `anchor: "warranty_end"`; sem a data gravada, volta para `starts_at`.

## Home configuravel

### home_sections

- id;
- title editavel pelo aluno, normalizado e limitado a 160 caracteres;
- subtitle;
- order_index;
- section_type: continue_watching, content_carousel, content_structure;
- visibility: students, non_students, all;
- content_source: manual, entitlement_products, selected_content_structure, sellable_products, upcoming_products, recent_lessons;
- layout: continue, vertical, compact, immersive;
- source_content_id: curso, formacao ou bootcamp usado quando `section_type` for `content_structure`;
- is_active;
- created_at;
- updated_at.

### home_section_items

- section_id;
- content_id;
- order_index.

Registra a selecao manual ordenada de cards de uma secao. A chave composta `section_id + content_id` evita duplicacao e a exclusao da secao remove seus itens em cascata.

Regras:

- `purchases` deve listar produtos com entitlement ativo do aluno, agrupando formacoes, bootcamps e cursos avulsos;
- `showcase`/`sellable_products` lista somente produtos vendaveis aos quais o aluno ainda nao tem acesso;
- produtos com entitlement ativo, gratuitos ou ja liberados para o aluno sao removidos dessa fonte durante a resolucao da Home;
- produtos restantes sem entitlement aparecem bloqueados na UI;
- `upcoming_products` pode listar produtos futuros, novidades e listas de espera;
- `content_structure` mostra os modulos de um curso/bootcamp ou os cursos internos de uma formacao escolhida pelo produtor;
- `content_structure` aceita layout `compact` ou `immersive` e pode aparecer para alunos com ou sem entitlement ativo; sem acesso, o conteudo mostra acao `Comprar` e os cards internos preservam bloqueio;
- o botao `Comprar` pode abrir o modal de detalhes ou o link externo de compra, conforme configuracao do CMS;
- modulos dentro de `course_modules` continuam respeitando regras de compra, entitlement, drip/agendamento e podem aparecer bloqueados;
- a regra `visibility` define se a secao aparece apenas para alunos/compradores, apenas para nao compradores/visitantes ou para todos.

Estado de rollout: a migration relacional `202607100003_home_sections.sql` define essas duas tabelas. Ate sua aplicacao no Supabase remoto, a configuracao publicada e gravada em `platform_settings` com chave `homeSections`, usando a mesma estrutura `HomeSectionConfig[]`. Esse fallback e uma representacao transitoria da configuracao e nunca participa da decisao de acesso.

## Login configuravel

Estado atual (2026-10-11): a configuracao publicada fica em `platform_settings.loginPage` (ver "Area de membros do admin v2" abaixo), editada em Area de membros > Login. A tabela `login_page_settings` abaixo continua sendo o desenho futuro; nenhuma migracao a cria ainda.

### login_page_settings

Configuracao visual da tela de login escolhida pelo produtor na area `Personalizacao` do CRM.

- id;
- template: split_visual_right, split_visual_left, center_glass, side_glass_right;
- logo_url;
- background_image_url;
- side_image_url;
- panel_tone: dark, light, glass;
- form_surface: transparent, bordered, panel;
- form_position: left, right, center;
- title;
- subtitle;
- support_link_url;
- enabled_providers: google, apple, email_password;
- is_active;
- created_at;
- updated_at.

Regras:

- esta tabela controla apenas apresentacao e provedores visiveis;
- a liberacao de conteudo continua dependendo de `entitlements`;
- nenhuma chave de provedor de auth deve ser salva ou exposta nessa configuracao;
- imagens e textos devem ser tratados como conteudo customizavel, nao como regra de autenticacao.

## Personalizacao administrativa

A area `Personalizacao` do CRM e uma camada de edicao visual sobre configuracoes existentes:

- `login_page_settings` para a tela de login;
- `content_page_settings` para paginas de cursos, formacoes, bootcamps, mentorias, webinarios e produtos;
- `home_sections` para a vitrine/home, incluindo hero, fileiras, cards/secoes, ordem, origem dos conteudos e visibilidade;
- dados de modulos e aulas para ajustar como a estrutura interna aparece dentro da pagina do curso.

Campo de transicao implementado dentro de `content_page_settings.settings`:

- `parentFormationId`: formacao principal de um curso com `commerce_scope = included_content`.

Um curso interno deve apontar para exatamente uma formacao principal antes de ser publicado para consumo. O entitlement da formacao libera somente cursos internos cujo `parentFormationId` corresponde a ela; paginas e modais tambem listam apenas os cursos explicitamente associados. O campo representa a futura relacao `formation_courses` e nunca e aceito como autorizacao fornecida pelo browser.

Regras:

- personalizacao altera apresentacao, texto, imagens, ordem e preview, mas nao concede acesso;
- a home/vitrine editavel deve ser uma representacao fiel da home real do aluno em modo editor, com controles discretos sobre banner, textos e secoes;
- o editor da home deve consumir as mesmas `home_sections`/`homeRows` resolvidas pela home publicada, preservando variantes como `continue_watching`, `vertical` e `content_structure`;
- `continue_watching` deve usar thumbnails/resume frames de aulas e proporcao horizontal de video, nao capas verticais de cursos;
- a renderizacao final continua filtrando por `entitlements`, regras de liberacao e visibilidade da secao;
- cursos internos de formacao continuam fora da vitrine como produto vendavel separado;
- checkout interno continua fora do escopo do MVP.

Regras de produto e acesso:

- formacao e produto vendavel;
- curso, mentoria, webinario, produto generico e bootcamp tambem podem ser itens vendaveis ou gratuitos;
- bootcamp e produto vendavel;
- curso avulso e produto vendavel;
- curso interno de formacao nao e produto vendavel separado;
- ao comprar uma formacao, o aluno tem acesso a todos os cursos internos dessa formacao;
- a vitrine deve listar produtos vendaveis, nunca cursos internos de formacao;
- o webhook de pagamento cria/atualiza entitlement no produto comprado, nao em cada curso interno isoladamente.

## Turmas

### cohorts

Turmas podem existir por produto, combo ou operacao manual. Quando nenhum nome for definido, a interface administrativa assume `Turma A` como padrao de cadastro.

Campos conceituais:

- id;
- product_id opcional;
- combo_id opcional;
- name;
- starts_at;
- status;
- created_at.

### cohort_memberships

- id;
- user_id;
- cohort_id;
- entitlement_id;
- role: student, mentor, professor;
- created_at.

Regras:

- turma organiza experiencia, comunicacao e liberacoes extras;
- turma nao deve autorizar acesso sozinha; ela complementa entitlements ativos.

## Comentarios e moderacao

### lesson_comments

- id;
- content_id;
- lesson_id;
- author_id;
- author_name, author_username, author_avatar_url e author_role como snapshot de exibicao. `author_role` e gravado no envio: `producer` para quem da equipe monta modulos e aulas (dono, Administrador, Editor, Professor ou funcao com essa permissao; etiqueta `Professor`), `moderator` para o resto da equipe (Suporte, Analista...; etiqueta `Moderador`) e `student` para quem nao tem papel (etiqueta `Aluno`). Comentarios antigos mantem o papel gravado;
- parent_comment_id;
- body;
- status: pending, approved, hidden, spam;
- moderation_note, moderated_by e moderated_at;
- analysis_status: pending, processing, completed, failed;
- analysis_result jsonb e analyzed_at;
- deleted_at e deleted_by para remocao preservando rastreabilidade quando esse fluxo for habilitado;
- created_at;
- updated_at.

### lesson_comment_reactions

- comment_id;
- user_id;
- reaction: like, fire, insight, love, clap, laugh, wow, rocket, eyes, check;
- created_at;
- updated_at;
- chave primaria composta por comment_id e user_id, permitindo uma reacao ativa por aluno em cada comentario.

### lesson_comment_reports

- id;
- comment_id;
- reporter_id;
- reason opcional;
- created_at;
- unicidade por comment_id e reporter_id para tornar a denuncia idempotente.

### lesson_comment_moderation_actions

- id;
- comment_id;
- actor_id;
- action: approved, hidden, marked_spam, restored;
- previous_status;
- next_status;
- note;
- created_at.

### lesson_comment_blocked_words

- id;
- word;
- normalized_word;
- message;
- active;
- created_by e updated_by;
- created_at;
- updated_at.

Regras:

- comentarios e respostas podem ser filtrados por produto, tipo e status;
- palavras bloqueadas impedem o envio e mostram mensagem clara ao aluno;
- termos sao comparados sem diferenca de caixa/acentos e com limite de palavra ou frase, evitando falso positivo por substring;
- a moderacao preserva ator, estado anterior, estado seguinte, observacao e horario;
- denuncias nao ocultam automaticamente o comentario, evitando censura por abuso; elas elevam o item para a fila `Em revisao`;
- corpos de comentarios permanecem na tabela de dominio; `student_events` recebe ids, tipo, tamanho e contexto, sem copiar o texto para analytics;
- os campos de analise existem desde a coleta, mas o job/IA que preenche sentimento, temas e insights continua uma etapa futura.

## Integracoes

### integration_settings

Implementada na migracao `202610170003_sales_webhooks.sql` (17/10/2026), uma linha por plataforma (as tres ja inseridas pela migracao).

- id uuid;
- provider: hotmart, ticto, kiwify (unico);
- status: not_configured, configured, needs_attention;
- webhook_url (o endereco mostrado ao produtor, informativo);
- secret (o SHA-256 em hexadecimal do token que a plataforma manda em cada pedido; Hotmart: hottok. O token em si nunca e gravado: um dump nao permite forjar uma venda. So o servidor le, por `fetchIntegrationSecret`; a tela nunca recebe a coluna);
- secret_status: missing, set (consistente com `secret` por check);
- secret_updated_at;
- events jsonb (lista dos eventos da plataforma que mudam acesso, para a tela dizer o que marcar la);
- last_sync_at, last_error;
- created_at, updated_at.

Regras:

- segredos reais de webhook ficam somente no servidor: a coluna `secret` guarda o hash do token numa tabela so de `service_role`, e `saveSalesSecret` (settings.sales) grava sem devolver; depois de salvo, a tela mostra apenas "Token guardado em <data>" e o botao Trocar;
- dados de plataforma externa sao entrada para processamento, nao fonte de autorizacao;
- cada provider deve ter adapter proprio (`src/server/payments/adapters.ts`); plataforma sem adaptador aparece como "Em configuracao", nunca "Conectada".

## Agentes de IA

### ai_provider_configs

- provider: gemini, openai, anthropic;
- default_model;
- is_default;
- enabled;
- priority do provedor;
- status;
- daily_question_limit por aluno nas ultimas 24 horas, somando Tutor IA e IA Diretor; conferido no banco por `start_tutor_question_atomic` (que le esta coluna) e `start_platform_guide_question_atomic`, sob a mesma trava por aluno, na transacao que grava a pergunta (migracao `202612200001`);
- monthly_question_limit da plataforma;
- max_output_tokens;
- context_max_characters;
- temperature;
- last_tested_at;
- created_by, updated_by, created_at, updated_at.

Esta tabela representa a politica de modelo e limites do provedor, nao uma credencial unica. `vault_secret_id` e `key_last_four` permanecem nullable durante a compatibilidade com a configuracao BYOK antiga; migrations idempotentes movem cada segredo legado para o pool. Alteracoes e testes de politica geram `ai_provider_config_events` sem registrar a chave.

### ai_provider_connections

Cada linha e uma credencial elegivel no Bunker AI LB. Um mesmo provedor pode ter varias conexoes.

- provider: gemini, openai, anthropic;
- auth_mode: `api_key` ou `account_gateway`;
- label e `credential_hint` mascarada;
- `vault_secret_id` somente para API, ou `gateway_auth_id`, `gateway_auth_index` e `gateway_auth_name` somente para conta;
- status: active, paused, needs_attention, connecting;
- priority;
- consecutive_failures;
- health_tier: healthy, draining, probing;
- probe_success_streak;
- cooldown_until;
- last_error_at, last_error_code e mensagem sanitizada;
- last_tested_at e last_used_at;
- created_by, updated_by, created_at e updated_at.

Regras:

- a constraint separa conexoes de API e de conta: uma linha nunca pode ter os dois tipos de segredo;
- chaves de API ficam no Supabase Vault e apenas os ultimos caracteres aparecem na dica mascarada;
- conexoes equivalentes sao ordenadas por prioridade, saude e menor `last_used_at`, permitindo round-robin;
- falha atualiza cooldown/backoff e saude; sucesso em modo de prova exige uma sequencia antes de recuperar `healthy`;
- remover uma conexao apaga seu segredo de API, quando houver, mas `ai_messages.connection_id` usa `on delete set null` para preservar o consumo historico.

### ai_provider_connection_events e ai_account_link_sessions

`ai_provider_connection_events` audita criacao, edicao, teste, pausa, retomada, remocao, OAuth e resultados de runtime sem armazenar credenciais nem corpos de conversa.

`ai_account_link_sessions` representa uma tentativa curta de conectar conta:

- pertence ao administrador/produtor em `actor_id`;
- guarda provider, label, state do gateway e IDs existentes antes do login;
- status: pending, completed, failed, cancelled;
- expira em cinco minutos e registra erro sanitizado/conclusao;
- o callback so e aceito para URL HTTP local exibida pelo provedor, com codigo/erro e `state` compativel.

### lesson_transcripts e content_chunks

- `lesson_transcripts` guarda versoes por aula, origem `youtube`, `upload` ou `paste`, formato, idioma, texto, cues, checksum e versao ativa;
- a mesma transcricao ativa nao e importada novamente quando o checksum nao mudou;
- `content_chunks` divide a versao em trechos ordenados com `start_seconds`, `end_seconds`, texto e indice de busca;
- SRT, VTT e legendas do YouTube preservam tempo; TXT nao recebe timestamps inventados;
- `lesson_ai_profiles` guarda resumo, capitulos, topicos, FAQ, modelo e estado da analise da versao ativa.

### ai_agents

- id;
- name;
- scope: comments, lesson_tutor, platform_guide;
- status: draft, training, active, paused;
- instructions;
- auto_reply;
- training_sources jsonb;
- last_trained_at;
- created_at;
- updated_at.

### ai_agent_scopes

- id;
- ai_agent_id;
- product_id;
- module_id;
- lesson_id;
- created_at.

### ai_conversations

- id;
- user_id;
- agent_type: `lesson_tutor` ou `platform_guide`;
- lesson_id;
- lesson_title_snapshot;
- content_id_snapshot;
- title;
- summary e summarized_message_count para evolucao do contexto longo;
- student_deleted_at para exclusao logica solicitada pelo aluno;
- created_at;
- updated_at;
- last_message_at.

### ai_messages

- id;
- conversation_id;
- user_id;
- role: user, assistant, system;
- body;
- status: pending, completed, failed;
- citations jsonb: fontes verificadas da legenda usadas na resposta, com `verified`, identificador, trecho, tempo real e inicio de seek ja ajustado 3 segundos para tras; citacoes legadas sem verificacao nao habilitam navegacao no player;
- provider;
- model;
- connection_id: conexao que concluiu a resposta, preservada como nullable se a conexao for removida;
- provider_attempts: sequencia sanitizada de tentativas e fallbacks, sem segredo ou corpo;
- gateway_request_id: correlacao tecnica retornada pelo gateway quando aplicavel;
- input_tokens;
- output_tokens;
- client_request_id para envio idempotente;
- message_sequence: ordem canonica, positiva e unica dentro da conversa, atribuida pelo banco antes de cada insert;
- created_at.

Regras:

- `lesson_tutor` e o professor de uma aula especifica e usa somente o contexto autorizado daquela aula;
- `platform_guide` identifica a IA Diretor, que conhece somente a estrutura, os assuntos e os conteudos autorizados ao aluno para localizar aulas e aconselhar trilhas; ela nunca reutiliza silenciosamente um chat do Tutor IA;
- o tutor de aula usa o pool real de APIs e contas atras de adapters server-side;
- respostas automaticas devem ficar desligadas por padrao ate treinamento e revisao;
- agentes nao podem revelar conteudo sem entitlement ativo para o aluno.
- cada conversa do Tutor pertence a exatamente um aluno e uma aula; conversas da IA Diretor pertencem a um aluno e nao possuem escopo de aula;
- o mesmo aluno pode criar varios chats independentes para a mesma aula;
- o aluno pode renomear qualquer conversa ativa que lhe pertença; chats excluidos logicamente nao podem ser renomeados;
- mensagens sao persistidas em ordem e permanecem disponiveis sem expiracao automatica, permitindo consultar ou continuar qualquer chat anterior;
- continuar um chat reutiliza apenas o historico daquela conversa; chats diferentes da mesma aula nao compartilham mensagens entre si;
- conversas de alunos diferentes nunca compartilham historico, mesmo quando pertencem a mesma aula.
- excluir um chat preenche `student_deleted_at` somente depois de validar ownership; o registro e suas mensagens permanecem no Supabase, mas deixam de ser listados, abertos ou usados como contexto para novas perguntas;
- conversas excluidas logicamente podem alimentar apenas analises internas autorizadas e agregadas; um pedido de exclusao de dados pessoais deve apagar ou anonimizar o conteudo conforme a politica de privacidade aplicavel;
- transcricoes e tabelas do tutor ficam com RLS habilitado e sem privilegio direto para `anon` ou `authenticated`; as APIs server-side aplicam sessao, ownership e entitlement antes de usar o contexto;
- remover uma aula preserva a conversa e as mensagens historicas por snapshot, mas impede novas perguntas sem uma aula acessivel;
- referencias da IA Diretor ficam persistidas em `ai_messages.citations`, mas os links sao construidos pelo servidor somente depois de validar que o identificador opaco pertence ao conjunto autorizado recuperado para aquela resposta;
- `content_items.publication_status` controla publicacao editorial sem sobrecarregar `content_items.status`, que continua representando o estado pedagogico/comercial exibido na experiencia. O backfill preserva os itens existentes como `published`; novos itens usam `draft` ate a escolha explicita no CMS.

### Agregacao de consumo de IA

`get_ai_usage_summary(days, agent_type)` agrega somente mensagens de assistente persistidas no periodo e pode separar `lesson_tutor` de `platform_guide`. O retorno administrativo inclui:

- totais de respostas, falhas, conversas, alunos ativos, aulas e tokens de entrada/saida;
- consumo por tipo de agente;
- consumo por tutor/aula;
- consumo por aluno, ordenado por tokens para formar o ranking de quem mais usa IA no periodo;
- consumo por provedor/modelo, conexao e modo de autenticacao;
- serie diaria.

O ranking e uma visao de consumo, nao uma classificacao pedagogica. Ele deve ficar restrito ao produtor/admin, permitir periodo e filtro de agente e usar nome/email apenas na tela autorizada; exportacoes e analises amplas devem preferir identificadores ou dados agregados.

## CMS administrativo

O CMS em `/admin` grava dados por uma camada server-side persistida em Supabase Postgres/RLS. A fonte de verdade de runtime e sempre Supabase: nao existe fallback em `.data`, seed automatico, mock ou modo local para manter o app navegavel. Um Supabase vazio deve continuar vazio; cadastros reais entram pelo CMS, APIs, webhooks ou migrations controladas.

O menu principal do CMS deve manter Produto/Aluno/Operacao separados: Visao geral, Alunos, Produtos, Combos, Estrutura, Comunidade, Moderacao, Agentes de IA, Personalizacao e Configuracoes > Integracoes. Regras de liberacao nao ficam em uma tela solta; elas sao campos do proprio item editado, seja formacao, curso, mentoria, webinario, produto, modulo, aula ou material.

O primeiro fluxo de criacao do CMS deve funcionar como um construtor LMS:

1. criar o item educacional: formacao, curso, mentoria, webinario, produto ou bootcamp;
2. definir capa, descricao, modelo de acesso, limite de estudantes e link externo de compra quando houver;
3. no mesmo fluxo, avancar para a criacao de trilhas/modulos;
4. no mesmo fluxo, adicionar aulas dentro dos modulos;
5. em cada nivel, configurar regra de entrega/publicacao.

O produtor pode salvar apenas o primeiro passo e voltar depois para completar modulos e aulas. A aba Estrutura continua existindo como visao operacional, mas o cadastro principal do Catalogo deve permitir montar o conteudo sem trocar de tela.

O construtor CRUD do Catalogo deve abrir em um modal central sobre a listagem. Criar ou editar item, curso, modulo ou aula nao deve transformar a pagina inteira em formulario nem navegar para uma pagina separada; o contexto operacional do catalogo permanece visivel por baixo do modal. Modulos e aulas podem ser excluidos individualmente no mesmo fluxo, sempre com confirmacao explicita.

As exclusoes de estrutura sao fisicas e persistidas no Supabase. Excluir um modulo tambem exclui suas aulas. As FKs removem comentarios e seus registros dependentes em cascata; a camada server-side limpa favoritos e os IDs da aula em `completed_lesson_ids`, `lesson_reactions` e `lesson_watch_states`, e triggers no banco repetem essa garantia dentro da transacao da exclusao. `student_events` continua append-only para preservar o historico comportamental e de auditoria.

Campos planejados/adicionados ao item educacional:

- access_model: closed ou free;
- max_students: numero maximo de estudantes ou nulo para ilimitado;
- purchase_url: pagina de vendas ou checkout externo para itens bloqueados;
- purchase_target: same_tab ou new_tab;
- release_rule: regra de entrega/publicacao.
- cover_url/image: capa vertical enviada pelo produtor, preferencialmente em 720 x 1040 px nesta fase;
- hero media opcional via `content_page_settings.hero`, com tamanho definido de 1920 x 720 px para pagina propria do curso/produto; desde 14/10/2026 o mesmo `hero` aceita `mediaType: "video"` com `mediaSrc` = link direto do arquivo (.mp4/.webm/.mov) ou link canonico do YouTube (nesse caso com `youtubeId`), `poster` = a imagem de destaque e `videoOptions` = { autoplay, startWithSound, loop, soundButton, volumeSlider, pauseButton, timeline, hideBranding, nativeControls } (ausentes = padroes em src/lib/hero-video.ts); o modal da home usa essa mesma midia no topo.
- coursePresentationMode em `content_page_settings`: `module_cards` para curso com cards de modulos ou `lesson_playlist` para `Card unico`.
- homeModuleSection em `content_page_settings`: quando `enabled`, a home do aluno pode mostrar o nome do curso, capa pequena e os modulos desse curso como secao propria.
- lockedActionMode em `content_page_settings`: `details_modal` para abrir modal em conteudo sem acesso ou `external_link` para abrir o link externo de compra configurado em `purchase_url`.

Regras de entrega/publicacao:

- immediate: disponivel imediatamente;
- fixed_date: publicar/liberar em data e hora especificas;
- after_enrollment: liberar X horas ou dias apos a inscricao/entitlement do aluno;
- after_purchase: equivalente operacional para eventos externos de compra/entitlement;
- after_previous_lesson: liberar apos aula anterior;
- activity_required: liberar apos avaliacao, comentario, tarefa ou outra atividade.

Na area do aluno, conteudos bloqueados por compra devem abrir o modal de detalhes e mostrar CTA de compra externa configurada. Conteudos bloqueados por regra de entrega devem mostrar overlay com cadeado no card, modulo ou thumbnail da aula, informando quando o conteudo sera liberado para aquele aluno.

Para teste local/admin, a area de membros pode ser renderizada em modos de preview: sessao atual, produtor/admin, aluno com acesso e aluno sem acesso. O modo com acesso remove bloqueios de compra/entitlement, mas nao remove bloqueios de regra de entrega ou data. O modo sem acesso mostra a vitrine com produtos bloqueados e deixa `Minhas compras` sem produtos liberados.

### content_drafts

Rascunhos editaveis de produtos, cursos, modulos, aulas, materiais e configuracoes da home.

- id;
- owner_type: product, formation, course, bootcamp, module, lesson, material, home_section, login_page_settings, content_page_settings;
- owner_id;
- draft_payload jsonb;
- status: draft, review, scheduled, published, archived;
- created_by;
- updated_by;
- created_at;
- updated_at.

### content_versions

Historico de publicacao para auditoria e rollback.

- id;
- owner_type;
- owner_id;
- version_number;
- published_payload jsonb;
- published_by;
- published_at;
- change_summary.

### admin_roles

Equipe do admin com Supabase Auth: uma linha por pessoa, com uma ou mais funcoes e permissoes extras (docs/17 §2.3).

- id;
- user_id (unico, `auth.users` com `on delete cascade`);
- role: owner (Dono, exclusivo), admin, editor, instructor (Professor), support ou analyst quando a pessoa tem so essa funcao pronta e nenhum extra, e custom quando combina funcoes, usa funcao personalizada ou tem extras;
- permissions jsonb (objeto, ate 16 KB). Dono: `{}`. Funcao pronta sozinha: `{}`, ou `{ "productIds": [...] }` quando alguma permissao vale so nos cursos (Professor). `custom`: `{ "functions": [...], "actions": [...], "scopedActions": [...], "productIds": [...] }`, com `functions` = chaves das funcoes prontas (`admin`, `editor`, `instructor`, `support`, `analyst`) e ids de `admin_functions`, `actions` = permissoes extras so desta pessoa, `scopedActions` = quais extras valem so nos cursos e `productIds` = cursos escolhidos. Linha `custom` antiga, so com `actions`, vale como "so permissoes extras". O servidor descarta acao desconhecida, funcao que nao existe e id invalido ao ler; papel pronto nunca le extras;
- created_at;
- updated_at (gravacao condicional da tela de Equipe).

Regras de admin_roles (migracao `202610160001`):

- escrita so pelo servidor (`service_role`, depois de `settings.team`); o navegador le so a propria linha;
- gatilho `guard_last_admin_owner`: remover, rebaixar ou apagar a conta do ultimo dono falha (`last_owner`), com trava nas linhas de dono para dois pedidos ao mesmo tempo nao removerem os dois ultimos;
- permissoes efetivas sao calculadas a cada requisicao (`loadAdminAccess` em `src/server/auth/admin-access.ts`, que le a linha e as funcoes personalizadas citadas e chama `resolveAdminAccess` em `src/server/auth/roles.ts`): mudar ou remover alguem, ou mudar uma funcao personalizada, vale na proxima requisicao da pessoa;
- funcoes e extras se somam, e a escola toda vence "so nos cursos"; extra que as funcoes ja dao igual nao e gravado;
- erro ao ler as funcoes personalizadas da pessoa deixa a pessoa sem admin ate a leitura voltar (nunca com mais acesso); funcao que nao existe mais nao da nada;
- curso criado por quem cria so nos proprios cursos entra em `permissions.productIds` por `admin_add_course_to_member_scope(user_id, product_id)` (migracao `202610170001`): um UPDATE so, com a linha travada, que mexe so na lista de cursos (nao desfaz o que o dono mudou ao mesmo tempo) e respeita o teto de 100 cursos.

### admin_functions

Funcoes personalizadas da equipe (migracao `202610170001`, docs/17 §2.3): o dono junta funcoes prontas e marca permissoes, cada uma na escola toda ou so nos cursos de cada pessoa.

- id uuid;
- name (2 a 60 caracteres, unico sem diferenciar maiusculas e espacos nas pontas);
- description (ate 240 caracteres);
- actions text[] (1 a 40 permissoes, ja com os pre-requisitos);
- scoped_actions text[] (quais valem so nos cursos de cada pessoa; sempre dentro de `actions`);
- created_by (`auth.users`, `on delete set null`);
- created_at;
- updated_at (gatilho `set_updated_at`; gravacao condicional da tela).

Regras de admin_functions:

- RLS ligado e sem politica; `anon` e `authenticated` sem acesso. So o servidor (`service_role`, depois de `settings.team`) le e grava;
- Equipe (`settings.team`) e chaves de venda (`settings.sales`) nunca entram numa funcao;
- funcao com alguem nela nao e excluida (a pessoa perderia permissoes sem ver); a contagem usa `admin_roles.permissions->functions`;
- funcao citada numa pessoa e que nao existe mais nao da nada (falha fechada).

### admin_activity_log

Auditoria de acoes sensiveis do CMS.

- id;
- actor_user_id;
- action;
- target_type;
- target_id;
- metadata jsonb;
- created_at.

Regras:

- somente usuarios com papel administrativo em `admin_roles` podem acessar `/admin`;
- APIs `/api/admin/*` tambem exigem papel administrativo;
- edicoes de conteudo devem gerar log;
- alteracoes de entitlement, regra de liberacao e webhook reprocessado devem ser auditaveis;
- chaves de provedores, service role e segredos de webhook nunca ficam no browser.

### CRM de alunos

A tela administrativa de alunos deve ser uma visao operacional sobre `users`, `profiles`, `external_accounts`,
`products`, `entitlements`, `product_progress`, `student_events` e `webhook_events`.

Dados exibidos por aluno:

- listagem operacional enxuta: foto/avatar, nome, email, ultimo acesso, status, engajamento e produtos;
- detalhe do aluno: nome, email, foto/avatar, categoria, origem, primeiro acesso, ultimo acesso e quantidade de acessos;
- telefone, documento, cidade/UF, tags e observacoes continuam editaveis quando forem necessarios para suporte, mas nao devem poluir a listagem padrao;
- origem principal: hotmart, ticto, tiktok, kiwify ou manual;
- identificador externo do comprador/aluno quando existir;
- cursos, formacoes e bootcamps comprados, sempre representados por entitlements internos;
- capas dos produtos comprados devem aparecer compactas na listagem, sem abrir uma linha extra que desalinhe a tabela;
- clicar nos produtos da listagem deve levar ao detalhe do aluno, onde a lista completa de produtos fica organizada;
- turma/coorte de cada produto comprado, com regras de conteudo por segmento e extras opcionais;
- uma turma pode ter conteudo base igual ao produto principal e extras exclusivos que nao aparecem nas demais turmas;
- turma e categoria ajudam a segmentar liberacao, suporte e campanhas dentro do mesmo produto;
- status de acesso: active, suspended, revoked ou expired;
- progresso por produto e ultima atividade;
- engajamento derivado de acessos, progresso e atividade, exibido como nenhum, baixo, medio, alto ou altissimo;
- tags operacionais para suporte, segmentacao e acompanhamento.

Regras:

- adicionar aluno manualmente deve criar ou vincular perfil e gerar entitlement de origem `manual`;
- cadastro manual deve oferecer convite por email como padrao e senha temporaria como alternativa operacional;
- senha temporaria pode ser gerada automaticamente ou definida pelo admin, mas nao deve ser persistida no CMS;
- quando senha temporaria for usada, o usuario em Supabase Auth deve receber `must_change_password = true` em `user_metadata`;
- no primeiro acesso, alunos com `must_change_password = true` sao enviados para `/alterar-senha` antes de acessar aulas;
- compras de Hotmart, Ticto, TikTok, Kiwify ou plataformas similares entram por webhooks/adaptadores e atualizam entitlements;
- remover um aluno pelo CRM nao deve apagar historico bruto de webhook nem eventos de auditoria, mas deve revogar os entitlements criados pela propria operacao manual do CRM;
- a listagem por curso deve consultar alunos que possuem entitlement para o produto ou curso selecionado;
- filtros de CRM podem combinar origem, status, produto/curso, texto livre, tags e atividade.
- o modal de aluno deve bloquear o scroll da pagina de fundo via primitiva `Dialog`, sem efeito manual no `body`, e deixar a rolagem apenas na camada externa do modal;
- turmas podem liberar conteudos extras exclusivos por produto, sem expor esses extras para outras turmas.
- a navegacao lateral do CMS deve abrir e fechar pelo hamburger, seguindo o padrao de drawer da area do aluno.

## Conteudo

### courses

- id;
- sale_scope: standalone, formation_internal;
- product_id: obrigatorio apenas quando `sale_scope = standalone`;
- title;
- slug;
- description;
- cover_url;
- hero_url;
- hero_media_type: image, video;
- hero_badge;
- hero_title;
- hero_description;
- hero_cta_label;
- hero_cta_url;
- hero_visibility_config: controla exibicao opcional de selo, titulo, descricao e CTA;
- page_presentation_mode: module_cards, lesson_playlist;
- module_open_mode: lesson_page, expand_lessons;
- internal_card_action_mode: button, implicit;
- instructor_name;
- instructor_handle;
- instructor_avatar_url;
- level_label;
- duration_label;
- short_promise;
- status: draft, published, archived;
- order_index;
- created_at;
- updated_at.

### formations

Formacoes agrupam cursos internos e sao produtos vendaveis.

- id;
- title;
- slug;
- description;
- cover_url;
- hero_url;
- hero_media_type: image, video;
- hero_badge;
- hero_title;
- hero_description;
- hero_cta_label;
- hero_cta_url;
- hero_visibility_config: controla exibicao opcional de selo, titulo, descricao e CTA;
- course_open_mode: course_page_modules, course_lesson_format;
- internal_card_action_mode: button, implicit;
- status;
- order_index.

### formation_courses

Relaciona cursos internos a uma formacao. Esses cursos nao sao vendidos separadamente.

- id;
- formation_id;
- course_id;
- order_index;
- created_at.

Regra:

- `courses.sale_scope = formation_internal` deve existir em `formation_courses`;
- `courses.sale_scope = formation_internal` nao deve ter produto direto na vitrine;
- `courses.sale_scope = standalone` pode ter produto proprio e aparecer na vitrine.

Estado atual de implementacao: a mesma relacao esta persistida em `content_page_settings.settings.parentFormationId`. Quando `formation_courses` for materializada no schema de runtime, a migracao deve ser idempotente, validar referencias orfas e manter leitura compativel ate todos os registros serem convertidos.

### bootcamps

Bootcamps sao produtos vendaveis com estrutura propria de modulos/aulas ou relacao com cursos, conforme desenho final.

- id;
- product_id;
- title;
- slug;
- description;
- cover_url;
- status;
- order_index.

### modules

- id;
- owner_id: id da formacao, curso, mentoria, webinario, produto ou bootcamp ao qual pertence;
- owner_kind;
- title;
- description;
- image/capa;
- order_index;
- status.

Capas devem armazenar URL de objeto no bucket `content-assets`; Data URL/Base64 e aceita apenas como formato temporario de entrada no servidor e e convertida antes do `upsert`.

### lessons

- id;
- module_id;
- title;
- slug;
- description;
- video_provider;
- video_asset_id;
- video_url;
- video_embed_code;
- duration_seconds;
- thumbnail_url;
- status;
- order_index;
- published_at.

Thumbnails seguem a mesma regra de Storage: a coluna guarda URL, nunca o binario codificado. Imagens aceitas no upload de CMS sao JPG, PNG ou WebP, com limite de 8 MB.

No CMS, o cadastro de aula deve expor pelo menos: titulo, descricao, duracao, thumbnail, tipo de player/origem do video, URL ou ID do asset e codigo embed quando o player for externo/customizado. O app nao hospeda videos; ele referencia YouTube, Vimeo, Bunny Stream, Mux, URL propria segura ou codigo embed informado pelo produtor.

Na area do aluno, listas de aulas devem usar somente imagem associada a aula: thumbnail oficial do video quando disponivel ou `thumbnail_url` cadastrada para a aula. A falta de thumbnail propria nao deve ser preenchida automaticamente com capa do modulo ou imagem generica.

### lesson_materials

- id;
- lesson_id;
- title;
- file_url;
- file_type;
- access_rule_id: opcional, quando o material exigir uma condicao extra para download;
- generated_by_ai;
- ai_material_type: strategic_summary, infographic, transcript_notes, checklist, other;
- order_index;
- created_at.

Regra:

- materiais comuns podem ser baixados normalmente quando o aluno tem acesso a aula;
- materiais bonus podem exigir regra individual configurada no CMS, como avaliacao da aula, comentario, percentual minimo assistido ou outra atividade;
- a regra e por material, nao por aba inteira de materiais.

Estado atual (migracao `202610130001_lesson_materials.sql`, ainda nao aplicada em todos os bancos): colunas `id`, `lesson_id`, `title`, `description`, `file_url` (so https), `file_type` (pdf, spreadsheet, document, presentation, image, archive, audio, video, link, other), `file_size_bytes`, `unlock_rule` (`none`, `lesson_rated`, `lesson_progress` + `unlock_threshold`), `generated_by_ai`, `status` (draft, published, deleted), `sort_order`, `created_by`, `created_at`, `updated_at`. RLS ligada sem politica para aluno: o servidor le com a chave de servico depois de validar o acesso a aula e so devolve o endereco quando a regra do material foi cumprida (`src/server/member-area/lesson-materials.ts`, `src/lib/lesson-materials.ts`). Banco sem a tabela: a aula e a pagina Materiais mostram estado vazio. O cadastro de materiais no admin e a proxima etapa.

### content_release_rules

Regras configuraveis no CMS para liberar formacoes, cursos, modulos, aulas ou materiais. No produto, essas regras sao editadas dentro do item correspondente, nao como uma area isolada da navegacao principal.

- id;
- owner_type: formation, course, bootcamp, module, lesson, material;
- owner_id;
- rule_type: fixed_date, days_after_entitlement_start, days_after_course_start, lesson_progress_percent, lesson_completed, rating_submitted, comment_submitted, task_completed, manual;
- config jsonb;
- is_active;
- created_at;
- updated_at.

Estado atual: a regra fica no proprio item como `release_rule` (`ReleaseRuleConfig` em `src/lib/platform-types.ts`: `mode`, `delayValue`, `delayUnit` em horas ou dias, `fixedDate`, `requirement`). Campo opcional `anchor` (`access_start`, padrao, ou `warranty_end`) diz de onde conta o atraso de `after_enrollment`/`after_purchase`; nenhuma tela do admin grava `warranty_end` ainda.

Exemplos:

- liberar um modulo 7 dias depois da compra;
- liberar uma aula em uma data fixa;
- liberar um material bonus apenas depois de avaliacao da aula;
- liberar um arquivo depois de comentario ou atividade concluida.

### material_access_rules

Opcionalmente materializa regras especificas de materiais para consultas rapidas e auditoria.

- id;
- lesson_material_id;
- required_event_type: lesson_rating_submitted, lesson_comment_created, lesson_progress_reached, lesson_completed, task_completed;
- required_threshold;
- message_locked;
- created_at;
- updated_at.

## Progresso

### lesson_progress

- id;
- user_id;
- lesson_id;
- status: not_started, in_progress, completed;
- progress_seconds;
- progress_percent;
- resume_frame_url: opcional, quando o provider/adapter conseguir salvar uma imagem do ponto em que o aluno parou;
- completed_at;
- last_watched_at;
- lesson_reactions: mapa por aula com a avaliacao do aluno (`not-for-me`, `liked` ou `loved`) quando o progresso estiver agregado por conteudo no MVP;
- lesson_watch_states: mapa por aula com `progress_seconds`, `progress_percent`, `max_progress_percent`, `duration_seconds`, `resume_frame_url`, `status` e `last_watched_at` quando o progresso estiver agregado por conteudo no MVP;
- updated_at.

Regra de MVP:

- `Continue assistindo` deve ser derivado de aulas com `lesson_watch_states.status = in_progress` e percentual maior que 0;
- `progress_percent` representa a posicao atual para retomada/home/modulo e pode regredir se o aluno voltar o video; `max_progress_percent` preserva regras como liberar avaliacao apos 30%;
- a imagem de `Continue assistindo` deve priorizar `resume_frame_url` quando existir, depois thumbnail oficial do video, depois thumbnail cadastrada da aula ou imagem do modulo;
- aulas concluidas nao entram em `Continue assistindo`;
- a home nao renderiza fileiras sem itens depois de aplicar acesso, regras de liberacao e progresso do aluno.

### tv_sessions

Sessao temporaria criada quando um aluno autorizado usa `Assistir na TV`.

- id;
- user_id;
- content_id;
- lesson_id;
- pairing_code: codigo aleatorio de seis caracteres, unico e de curta duracao;
- pairing_expires_at;
- receiver_token_hash: SHA-256 do token entregue uma unica vez ao receptor;
- status: pending, connected, ended;
- current_time_seconds;
- duration_seconds;
- playback_state: unstarted, buffering, paused, playing, ended;
- last_command;
- command_revision;
- receiver_command_revision;
- connected_at;
- receiver_last_seen_at;
- expires_at;
- ended_at;
- created_at;
- updated_at.

Regras:

- a tabela usa RLS e revoga acesso direto de `anon` e `authenticated`; somente APIs server-side manipulam sessoes;
- o codigo pode ser pareado apenas enquanto a sessao esta `pending`, sem token e dentro da validade. A funcao de conexao usa bloqueio transacional para impedir consumo duplo;
- o token bruto existe somente no receptor durante a sessao do navegador; o banco persiste apenas o hash;
- cada comando incrementa uma revisao monotona, e a TV informa a ultima revisao aplicada;
- o heartbeat da TV atualiza presenca, posicao e estado, e alimenta `lesson_progress` do aluno dono da sessao;
- criacao, conexao, comandos e encerramento geram `student_events` auditaveis sem gravar o token.

### course_progress

Pode ser calculado, mas uma tabela materializada ajuda dashboards e home.

- id;
- user_id;
- course_id;
- completed_lessons_count;
- total_lessons_count;
- progress_percent;
- last_lesson_id;
- completed_at;
- updated_at.

### product_progress

Representa progresso contextual em um produto vendavel ou liberado, como formacao, curso avulso ou bootcamp. Nao deve ser confundido com um progresso global do aluno na escola inteira.

- id;
- user_id;
- product_id;
- target_type: formation, standalone_course, bootcamp;
- target_id;
- lessons_completed_count;
- lessons_total_count;
- lesson_progress_percent;
- tasks_completed_count;
- tasks_total_count;
- practical_progress_percent;
- overall_progress_percent;
- completion_status: not_started, in_progress, completed;
- completed_at;
- updated_at.

Regra:

- `lesson_progress_percent` mede consumo de aulas;
- `practical_progress_percent` mede execucao de quizzes, desafios, projetos e tarefas;
- `overall_progress_percent` deve ser calculado pelas regras do produto, podendo considerar apenas aulas ou exigir tarefas obrigatorias;
- nao usar um percentual global unico no sidebar como fonte principal de progresso.

### learning_tasks

Representa atividades praticas configuraveis dentro de cursos, modulos, aulas, formacoes ou bootcamps.

- id;
- owner_type: formation, course, bootcamp, module, lesson;
- owner_id;
- task_type: quiz, challenge, project, checklist, external_submission;
- title;
- description;
- required_for_completion;
- order_index;
- status: draft, published, archived;
- created_at;
- updated_at.

### learning_task_submissions

Registra resposta, entrega ou conclusao de uma atividade pratica por aluno.

- id;
- user_id;
- learning_task_id;
- status: not_started, submitted, passed, failed, reviewed;
- score;
- submitted_url;
- submitted_text;
- reviewed_at;
- completed_at;
- updated_at.

Regra:

- quizzes, desafios e projetos devem alimentar progresso pratico e eventos do aluno;
- tarefas obrigatorias podem bloquear a conclusao real de um curso, formacao ou bootcamp, conforme configuracao.

### saved_items

Lista de itens salvos/favoritados pelo aluno.

- id;
- user_id;
- target_type: formation, standalone_course, mentorship, webinar, product, bootcamp, module, lesson, material;
- target_id;
- collection_label: favoritos, assistir_depois, jornada;
- created_at;

Regra:

- o aluno pode salvar formacoes, cursos, bootcamps, modulos, aulas e materiais;
- salvar um item nao concede acesso, apenas cria uma referencia pessoal;
- itens bloqueados podem ser salvos como interesse/favorito, mas continuam dependendo de entitlement para consumo.

Implementacao atual:

- `saved_items` existe em migration Supabase com RLS por `user_id`;
- a rota `/api/saved-items` alterna salvar/remover para o usuario autenticado;
- cards da home, modal de detalhes e pagina de aula consomem `isSaved` retornado pelo backend.

## Eventos

Regra de produto: toda interacao relevante do aluno deve ser persistivel e virar dado real no Supabase para CRM, dashboards, segmentacao, suporte, recomendacao e IA futura. A interface nao deve tratar interacoes do aluno como mock quando fizerem parte de um fluxo de produto.

### student_events

Tabela append-only para comportamento do aluno.

- id;
- user_id;
- event_type;
- entity_type;
- entity_id;
- metadata jsonb;
- session_id;
- occurred_at.

Politicas atuais:

- aluno autenticado pode inserir somente evento com `user_id = auth.uid()` e, desde a migracao `202610260001` (Comunicacao v3b-2, abaixo), nunca com `entity_type = 'campaign'` (as linhas dos avisos so saem pelo servidor, com a service role) e, desde a `202610280001` (webinarios), nunca com `entity_type = 'webinar'`;
- aluno pode ler somente os proprios eventos;
- eventos de login ja usam `user_signed_in` no fluxo de email/senha e OAuth.

Indices: alem dos de sempre, `student_events_campaign_idx` em `(entity_id, event_type) where entity_type = 'campaign'` (so as linhas dos avisos; o relatorio do pop-up, migracao `202610260001`). Retencao: a de 24 meses prometida no `docs/17` §2.4 **ainda nao existe** para esta tabela (`202610170004_personal_data_retention.sql` nao a cobre); quando chegar, o relatorio "Desde a publicacao" do pop-up encolhe (`docs/29` §9.1, D2).

Exemplos de event_type:

- user_signed_in;
- user_session_started;
- home_viewed;
- course_opened;
- lesson_started;
- lesson_progress_updated;
- lesson_retention_point_recorded;
- lesson_abandoned;
- lesson_resumed;
- lesson_completed;
- lesson_completion_toggled;
- lesson_rating_submitted;
- lesson_comment_created;
- lesson_comment_reply_created;
- lesson_comment_mention_created;
- lesson_comment_reacted;
- lesson_comment_reaction_removed;
- lesson_comment_reported;
- notification_read;
- notification_clicked;
- notification_responded;
- notification_audio_started;
- notification_audio_completed;
- message_impressed;
- message_clicked (num pop-up Livre, desde o L4b, `metadata.button` diz qual botao: `cta` ou `link:<id do botao no design>`, conferido contra o design no servidor; so ids, sem texto; o relatorio do pop-up ainda nao separa por botao, `docs/27` §13.10 e `docs/29` §2.6);
- message_closed;
- message_dismissed;
- message_snoozed;
- webinar_registered, webinar_joined, webinar_left, webinar_chat_sent, webinar_reaction_sent, webinar_question_sent, webinar_poll_answered, webinar_chat_consented e webinar_camera_toggled (webinarios, `docs/30` §4.7; so pelo servidor, `entity_type = 'webinar'`, `entity_id` = a sessao);
- webinar_room_joined (`participant_id`), webinar_room_left, webinar_hand_raised (`raised`), webinar_mic_toggled (`on`), webinar_room_role (`role`) e webinar_room_error (`code`, `fatal`): os sinais do iframe da sala ao vivo (fase 3, `POST /api/webinars/[id]/room-events`), so com codigos, `offset_ms` do servidor e `at`; `webinar_camera_toggled` ganha `consented` (o aceite do aviso de gravacao);
- webinar_offer_clicked (`offer_id`, `variant`, `offset_ms`; `entity_id` = a sessão), webinar_jit_entered (`created`, `slot`, `webinar_id`; `entity_id` = a sessão do horário) e webinar_chat_language_set (`language`; `entity_id` nulo): fase 4 dos webinários (`docs/30` §4.7), só pelo servidor;
- saved_item_created;
- saved_item_removed;
- material_access_blocked;
- material_downloaded;
- content_release_unlocked;
- search_performed;
- support_requested.

Metadados importantes para CRM/dashboard:

- percentual assistido por aula;
- segundo exato de abandono/retomada;
- trechos com maior retencao;
- origem da conclusao: player, botao principal, check da playlist ou regra automatica;
- tipo de reacao escolhida/removida em aula ou comentario;
- comentario pai quando a interacao for resposta;
- usuarios mencionados por `@nickname` em comentario ou resposta;
- notificacoes e pop-ups: so ids e rotulos curtos (`notification_id`, `campaign_id`, `kind`, `response`, `all`), nunca o texto do aviso ou do comentario;
- origem do item salvo/removido: card, pagina de aula, pagina de conteudo ou material;
- frequencia de login e sessoes;
- cliques relevantes em aula, materiais, TV, salvar, comentarios e avaliacoes.

Nomes da Comunicacao (decisao de 20/10/2026, `docs/22` §4.4): o sino usa `notification_*` com `entity_type = notification` (o id da linha em `notifications`) e o pop-up usa os `message_*` previstos no `docs/17` §2.5 com `entity_type = campaign` (o id do aviso). Quem grava sao as rotas do aluno (`src/app/api/notifications/**`, `src/app/api/popups/**`), em melhor esforco: falha vira log e a resposta nao muda. `notification_created` nao existe: a propria linha em `notifications` (com `created_at`) e o registro da entrega. Abrir o sino (marcar como vistas) nao grava evento. Comunicacao v2 (21/10/2026, `docs/23` §5.1): `notification_audio_started` (primeiro play; substitui o `notification_read` que o play gravava) e `notification_audio_completed` (44 de 48 trechos ouvidos), uma vez cada por notificacao, `entity_type = notification`, `metadata.campaign_id`; o progresso do audio nao grava evento. Visitas de pagina nao sao eventos: ficam em `member_page_visits` (secao Comunicacao).

## youtube_course_imports

Registra a origem idempotente de cursos criados por playlist.

- `playlist_id`: chave primaria externa validada;
- `playlist_url`: URL canonica da playlist;
- `course_id`: curso interno unico;
- `last_manifest`: ultimo manifesto relido e validado no servidor, incluindo `organizationMode`, intervalos solicitados, conformidade da nomenclatura e arvore final;
- `created_at` e `updated_at`.

As aulas importadas usam `video_config.provider = youtube` e `assetId = videoId`. Importar nao cria `entitlements` e sempre redefine `content_items.publication_status` para `draft`.

No modo manual, `moduleRanges` armazena somente a intencao administrativa (`title`, `startPosition`, `endPosition`). A arvore persistida nunca e aceita diretamente do navegador: o servidor baixa novamente a playlist, confere cobertura integral e constroi os modulos com os videos atuais.

Reimportar a mesma playlist marca como `deleted` (com `deleted_at`) os modulos e aulas que sairam dela, em vez de `archived` (migracao `202610110010`).

## Catalogo do admin v2 (fase 1 de Produtos)

Migracoes `202610110010_catalog_v2_listing_and_soft_delete.sql` e `202610110011_catalog_v2_rpcs.sql`. Leituras e escritas em `src/server/catalog/**` (Server Actions com zod, escrita de uma linha por vez, `invalidateCatalog` depois de gravar).

### content_items.listing

- `listing text not null default 'listed'`, check `listing in ('listed', 'hidden')`;
- "Quem pode ver" = `access_model` + `listing`: "So quem tem acesso" = `closed` + `listed`; "Todos os alunos" = `free` + `listed`; "Oculto por enquanto" = `closed` + `hidden`;
- e coluna (e nao chave de `content_page_settings.settings`) porque filtra consultas da vitrine, de Minhas compras e da lista do admin, precisa de check no banco e nao pode ser apagada por quem regrava o JSON de apresentacao;
- oculto fica fora da vitrine (Produtos a venda, Em breve, secoes padrao e a lista "disponivel para comprar"), aparece em Minhas compras e na pagina do produto para quem tem acesso e responde como inexistente para quem nao tem;
- campos legados derivados a cada escrita nova: `is_locked` (= fechado), `status` (`Liberado` se aberto, senao `Bloqueado`; nunca `Em breve`), `purchase_label` (texto proprio, ou "Comprar" se fechado com link). "Em breve" e "Novo" sao calculados, nunca gravados.

### Status de modulos e aulas

- `course_modules.status` e `lessons.status` em `published`, `draft` ou `deleted` (check no banco); valores antigos fora disso viraram `draft` (`archived` virou `deleted`);
- excluir no admin novo = `status = 'deleted'` + `deleted_at` + `deleted_by` (referencia `auth.users`, `on delete set null`), com "Desfazer" que restaura o status anterior. Nada e apagado de verdade nesta fase: progresso, comentarios e avaliacoes da aula sobrevivem;
- a area do aluno so le `status = 'published'`; o admin le tudo menos `deleted`;
- aula nova nasce `published` dentro de produto em Rascunho e `draft` dentro de produto ja Publicado ou Arquivado;
- `course_modules.meta` ("N aulas") conta so aulas nao excluidas e e atualizado ao criar, excluir, restaurar e mover;
- desde 14/12/2026, nenhuma tela le contagem gravada: `content_items.lessons_label` (nasce "0 aulas" e so a importacao do YouTube regravava), `course_modules.meta` (conta o rascunho) e o numero de `course_modules.eyebrow` ("Módulo 03", que nao acompanhava reordenar nem excluir) sao calculados na leitura por `src/server/catalog/derived-labels.ts`, chamado em `readSupabaseDatabase` (`platform-store.ts`). O produto soma as aulas dos modulos dele; a Formacao soma tambem as dos cursos incluidos; o modulo conta as aulas dele e ganha o numero pela posicao no produto. O aluno recebe so o publicado, entao rascunho nao entra na conta. `eyebrow` com texto que nao seja "Módulo N" fica como foi gravado. As tres colunas continuam sendo gravadas, mas ja nao decidem o que aparece;
- indices `lessons (module_id, status, sort_order)` e `course_modules (owner_id, status, sort_order)`.

### Formacao

Curso incluido = `content_items.commerce_scope = 'included_content'` + `content_page_settings.settings.parentFormationId`, ordenado por `sort_order`. Remover da formacao devolve o curso como avulso em Rascunho (`sellable_product`, bucket `courses`); publicar a formacao publica junto os cursos incluidos em Rascunho.

### RPCs (security invoker, so `service_role`)

- `admin_product_list(p_kinds, p_status, p_search, p_offset, p_limit)`: pagina da lista de Produtos ja filtrada, com aulas (total e publicadas; Formacao soma os cursos incluidos), alunos com acesso ativo agora e `total_count`;
- `admin_reorder_product_content(p_content_id, p_modules)`: reescreve a ordem de modulos e aulas (inclusive entre modulos) numa transacao; conjunto de ids diferente do banco levanta `stale_structure` (a acao responde 409);
- `admin_product_cohorts(p_content_id)`: turmas com matricula ativa no produto e quantidade de alunos;
- `admin_product_students_with_access(p_content_id)`: alunos distintos com acesso ativo agora;
- `admin_patch_product_settings(p_content_id, p_set, p_unset)` (migracao `202610110012`): muda so as chaves pedidas de `content_page_settings.settings` num UPDATE atomico (`(settings - p_unset) || p_set`); sem chaves, a linha sai. Nenhuma escrita do admin novo le e regrava o JSON inteiro;
- `admin_add_course_to_formation`, `admin_remove_course_from_formation`, `admin_reorder_formation_courses`: `commerce_scope`, `sort_order` e `parentFormationId` do curso mudam na mesma transacao, com a formacao travada; conjunto divergente levanta `stale_structure` (409);
- `admin_save_combo(...)`: dados do pacote e troca de `product_combo_items` na mesma transacao. Desde 28/11/2026 o app chama `admin_save_combo_v2(...)` (migracao `202611280001`), que tambem grava o prazo de cada item e o item "todas as formacoes".

Reordenar aceita a estrutura que ja existe ate o limite da importacao de playlist (100 modulos, 500 aulas por modulo); os limites de criacao (50 modulos, 100 aulas por modulo) valem so para criar.

`import_youtube_course` mantem `publication_status` e a capa de um curso que ja existe, so marca como excluidas aulas `yt-lesson-<playlist>-*` que sairam da playlist, nao republica aulas em Rascunho nem as excluidas pelo produtor (`deleted_by` preenchido) e nao esconde modulo da playlist que ainda tem aula criada pelo produtor. O admin novo recusa importar de novo uma playlist que ja virou curso, na tela e no banco: `admin_import_new_youtube_course` (migracao `202610170001`) trava a playlist e levanta `playlist_already_imported` antes de chamar `import_youtube_course`.

### Imagens do produto

Thumbnail do card (WebP 2:3, ate 720×1080; imagem menor sai no tamanho dela, sem ampliar) e imagem de topo (WebP 1920×720) sao recortadas no navegador; o servidor confere a medida no cabecalho do WebP, envia ao Storage (`content-assets`, caminho `content/{id}/{cover|hero}`) e grava so o caminho publico do arquivo, `/storage/v1/object/public/content-assets/...` (thumbnail em `content_items.image`, topo em `content_page_settings.settings.hero`); a leitura devolve a URL publica montada com o endereco do Supabase configurado (docs/32 §11.5, `src/server/db/storage-paths.ts`). Endereco antigo inteiro continua valendo na leitura. A capa propria dos modulos usa a mesma medida. Data URL nunca chega ao banco.

### Edicao concorrente

Toda edicao do admin novo envia o `updated_at` lido; a gravacao filtra por ele. Nenhuma linha afetada = 404 se o registro nao existe (ou foi excluido), senao 409 "Alterado em outro lugar ha instantes".

### Deploy antes da migracao

O codigo pode ir para producao antes das migracoes `202610110010`, `202610110011`, `202610110012` e `202610110020`. A area do aluno e o admin legado nao dependem delas: `listing` e lido como opcional (ausente = listado), `.neq('status', 'deleted')` nao muda nada enquanto nao ha linha `deleted`, e nenhuma rota REST chama RPC nova. As telas novas do admin que dependem delas (Produtos, Comunidade) trocam os dados pelo aviso "Esta tela precisa da atualizacao do banco (migracoes 202610110010-0020)": `failOnError`/`assertNoDbError` convertem erro de coluna, tabela ou funcao inexistente (42703, 42P01, 42883, PGRST202/204/205) em `PendingMigrationError` (`src/server/db/pending-migration.ts`). O contador da Comunidade no menu some ate a `202610110020` existir. Pacotes nao dependem das migracoes: sem `admin_save_combo`, salvar grava em passos, como antes. Ordem de aplicacao: `202610110010` → `202610110011` → `202610110012` → `202610110020`.

## Comunidade do admin v2 (fase 1)

Migracao `202610110020_community_v1.sql`. Leituras em `src/server/community/queries.ts` (RPCs, uma pagina por vez) e Server Actions em `src/server/community/actions.ts` e `rules.ts` (`runAdminAction` com `community.reply` ou `community.moderate`).

### lesson_comments: resolvido

- `resolved_at timestamptz` e `resolved_by uuid` (referencia `auth.users`, `on delete set null`): o professor tira a pergunta da fila "Precisam de resposta" sem responder; "Desfazer" limpa as duas colunas. Responder pela fila ja resolve junto;
- a area do aluno nao le estas colunas;
- indices parciais: fila (raiz de aluno, aprovada, nao excluida, nao resolvida, por `created_at`), respostas de professor/moderador por pergunta, `(status, created_at desc)` para a aba Comentarios e `ai_conversations (lesson_id)` para perguntas ao Tutor IA por aula.

### community_quick_replies

- `id`, `title` (1-60), `body` (1-2000, com `{nome}` e `{aula}`), `sort_order`, `created_by`, `updated_by`, `created_at`, `updated_at` (trigger `set_updated_at`);
- RLS ligada e nenhum acesso para `anon`/`authenticated`: so o servidor (`service_role`) le e grava, depois de conferir o papel.

### Views internas (so `service_role`)

- `community_open_questions`: pergunta sem resposta = comentario raiz de aluno, `approved`, sem `deleted_at`, nao resolvido e sem resposta visivel de professor/moderador;
- `community_report_state`: denuncia aberta = comentario visivel com denuncia mais nova que a ultima acao de moderacao.

Toda contagem da Comunidade usa estas definicoes e ignora aula ou modulo `deleted` e comentario com `deleted_at`.

### RPCs (security invoker, `search_path` fixo, so `service_role`)

- `community_lesson_scope(p_content_id)`: aulas visiveis de um produto (formacao inclui os cursos incluidos);
- `community_unanswered(...)`, `community_stats(...)`, `community_comment_list(...)`, `community_reported_comments(...)`, `community_top_commenters(...)`, `community_lesson_rows(...)`: fila, quatro numeros do topo, aba Comentarios, Denuncias, Top alunos (28 dias) e Aulas, sempre paginadas no banco;
- `community_filter_options()`: produtos e aulas para os filtros;
- `community_overdue_count(p_hours)`: perguntas sem resposta ha mais de `p_hours` horas (contador do menu e alerta de Hoje).

## Area de membros do admin v2 (login, destaque, modulos)

Rodada de 2026-10-11 (`docs/17`, "Registro da rodada Area de membros"). Sem migracao nova: tudo usa `platform_settings`, `content_page_settings` (pela RPC `admin_patch_product_settings` da `202610110012`) e `course_modules.image`. Leituras e Server Actions em `src/server/member-area/**` e `src/server/catalog/module-cover-actions.ts`.

### platform_settings: versao por chave

- `updated_at` e a versao de cada chave. A tabela nao tem gatilho: toda gravacao carimba a coluna (Server Actions novas por `writePlatformSettingGuarded` e as gravacoes do `platform-store.ts`: `publishHomeSections`, `updatePlatformAppearance`, `updateAdminDashboardCollections`);
- quem edita le a versao junto com o valor e manda de volta ao gravar: `UPDATE ... WHERE key = ? AND updated_at = ?` (ou `INSERT` quando a chave nao existia). Nenhuma linha afetada (ou chave criada no meio) = 409 "Esta configuracao mudou em outra tela ha instantes";
- `PUT /api/admin/home-sections` aceita `expectedUpdatedAt` (confere antes de gravar) e responde `{ data, sectionsUpdatedAt }`. A Vitrine nova e, desde esta rodada, a Vitrine do admin antigo (campo `homeSectionsUpdatedAt` de `AdminDashboardData`) mandam a versao. Sem o campo, a rota grava como antes;
- gatilho de `updated_at` no banco fica sugerido para a fase 6 (pegaria SQL manual).

### platform_settings.loginPage

JSON validado por zod (`src/server/member-area/login-model.ts`); chave ausente ou invalida = o login padrao (o `/login` nunca quebra).

- `version`: 1;
- `template`: `split-visual-right`, `split-visual-left`, `center-glass`, `side-glass-right`;
- `panelTone`: `dark`, `glass`, `light` (Escuro, Translucido, Claro);
- `sideImage` e `backgroundImage`: `{ url, alt }`. `url` e link https (Storage) ou imagem padrao do app (`/login/...`), `null` = imagem padrao; `alt` ate 160. Os modelos divididos usam `sideImage` (1200 x 1500), os modelos sobre a imagem usam `backgroundImage` (1920 x 1080); trocar de modelo nao apaga a outra;
- `quote` (ate 160) e `quoteDetail` (ate 240): frase da imagem, so nos modelos divididos;
- `formTitle` (ate 80) e `formSubtitle` (ate 200), opcionais;
- `supportLabel` (ate 60), `supportLinkLabel` (ate 40) e `supportHref`: so `https://` ou `mailto:`; `null` esconde a linha de ajuda;
- `googleEnabled`: mostra o botao "Entrar com Google" (Apple fica fora).

A logo do login nao fica aqui: vem de `platform_settings.branding` (Marca). Nenhuma chave de provedor de auth e gravada. O `/login` le `loginPage` e `branding` com `unstable_cache` (tags `member-area-login` e `catalog`, revalidacao de 1 h); publicar chama `updateTag("member-area-login")`. O parametro `?template=` do endereco nao muda mais o visual.

### platform_settings.hero (campos novos)

`HomeHeroConfig` ganhou, sem quebrar o que existia:

- `cta`: `{ href, label, target }`. `href` e caminho interno da area (comeca com uma `/`, nunca `//`, `/\`, espaco ou `/api`; ate 512) ou link `https://`; `label` ate 32; `target` `same_tab` ou `new_tab`. Produto grava `/conteudo/{id}`;
- `poster`: capa do video (obrigatoria quando `mediaType = video`; mesma medida da imagem, 1920 x 720);
- `glowColor`: cor da luz de fundo atras do destaque (`#rrggbb`); ausente = automatica, medida na imagem no navegador do aluno (13/10/2026);
- `visibility.cta`: mostra o botao.

`image` continua sendo a imagem (`mediaType = image`) ou o link do video (`.mp4`, `.webm`, `.mov`, so https). Texto escondido continua guardado. Chaves desconhecidas (ex.: `purpose`) sao preservadas pela gravacao. A home normaliza o que esta gravado (`resolveHomeHero`) e descarta botao com link inseguro, inclusive o que o admin antigo ou SQL manual gravarem.

### platform_settings.homeSections (fileira de modulos)

A fileira de modulos de um produto e uma secao `content_structure` (`contentSource = selected_content_structure`, `sourceContentId` = produto). A tela Modulos liga (`isActive`) ou cria (layout `compact`, `visibility = all`, antes de "Produtos a venda", senao depois de "Minhas compras", senao no fim) e troca o `title` (ate 80). Vitrine nunca publicada: a primeira gravacao fixa a ordem padrao atual mais a fileira. Desligar mantem titulo e posicao.

### content_page_settings

- `coursePresentationMode` (`module_cards` ou `lesson_playlist`): gravado pela tela Modulos e pela aba Detalhes com `admin_patch_product_settings` (so essa chave). Formacao nao tem (abre nos cursos dela);
- `homeModuleSection`: espelho usado so como padrao de uma vitrine nunca publicada. A fonte da verdade da fileira e `homeSections`; com a Vitrine publicada, a home ignora esta chave.

### course_modules.image (capa do modulo)

WebP 720 x 1040 recortado no navegador, conferido no servidor e enviado ao Storage (`content-assets`, `content/{produto}/modules/{modulo}/...`); so a URL fica na coluna. "Usar a capa do produto" grava de novo a capa atual do produto (a coluna e `not null`; o modulo ja nasce com uma copia dela). Gravacao com `updated_at` lido (409 se mudou).

### Storage

Pastas novas no bucket `content-assets`, nome do arquivo pelo hash do conteudo: `platform/home-hero`, `platform/login-side`, `platform/login-background`. Teto conferido no cabecalho do WebP: 230 KB para destaque e capas, 420 KB para as imagens do login. Imagem enviada e depois descartada fica sem referencia (limpeza fica para depois).

### Admin antigo (removido em 14/10/2026)

O admin antigo (`/admin/legado`, `src/components/admin-dashboard.tsx`, rotas `/api/admin/{students,content,modules,lessons,combos,cohorts,collections,youtube-playlists}`) saiu do projeto. Existe um admin so (`src/app/admin/(v2)`). As tabelas `students`, `student_courses` e `student_access_logs` foram derrubadas pela migracao `202610140001_remove_legacy_admin_students.sql`; a funcao `admin_product_cohorts` mantem a assinatura e devolve vazio ate existir vinculo aluno x turma no modelo novo. Alunos passaram a ser `auth.users` + `profiles` + `entitlements` (ver "Alunos" em `docs/17` §1.7).

## Alunos (entrega 2, 15/10/2026, migracao 202610150001)

- `admin_audit_log(id, actor_id -> auth.users set null, action, entity_type, entity_id, count, metadata jsonb <= 4 KB, occurred_at)`: quem fez o que no admin (acesso, exportacao, importacao, exclusao). Append-only: o servidor so insere e le (`grant select, insert` para `service_role`). Metadata guarda ids e contagens; nunca nome, busca digitada ou e-mail, exceto a prova da exclusao.
- `student_segments(id, name unico sem maiusculas, params jsonb <= 2 KB, created_by, created_at, updated_at)`: segmentos salvos da lista de Alunos; `params` e a forma canonica dos filtros do endereco, revalidada ao abrir.
- `cohort_memberships(id, user_id -> auth.users cascade, product_id -> content_items cascade, cohort_id -> cohorts cascade, created_by, created_at; unique (user_id, product_id))`: uma turma por aluno por produto. `cohorts.name` ganhou indice unico por `lower(name)`. `admin_product_cohorts` conta so alunos com acesso aberto ao produto (sem a equipe). Modelo diferente do previsto em §cohort_memberships (sem `entitlement_id`): `grantProductAccess` garante um acesso por (aluno, produto).
- `profiles.last_sign_in_at`: copiado de `auth.users` pelo gatilho `on_auth_user_signed_in` (`sync_profile_last_sign_in`, security definer, nunca lanca erro). `authenticated` so atualiza `full_name, phone, avatar_url` em `profiles`.
- `student_daily_activity(user_id -> auth.users cascade, day, content_id, seconds_watched, lessons_completed, approximate, updated_at; pk (user_id, day, content_id))`: estudo real por dia, gravado por `record_student_activity` (no maximo 30 s e 50 aulas por chamada; dia em America/Sao_Paulo) depois de cada progresso confirmado. Backfill aproximado a partir de `lesson_watch_states.lastWatchedAt`.
- RPCs `admin_lifecycle_weeks(p_weeks)` (<= 26 linhas prontas: novos, retidos, recuperados, inativos por semana) e `admin_lifecycle_week_members(p_week_start, p_group)` (ate 1000 ids), ambas `security invoker`, so `service_role`.

## Webhooks

Migracao `202610170003_sales_webhooks.sql` (17/10/2026). Fluxo em `docs/04-arquitetura-tecnica.md`, secao Webhooks externos; tela em `docs/17` §1.10. Nada aqui e lido pelo navegador: RLS ligado, nada para `anon`/`authenticated`, so `service_role`.

### webhook_events

Guarda o evento bruto de plataformas externas (so depois do token conferido) e o resultado do processamento.

- id uuid;
- provider: hotmart, ticto, kiwify;
- external_event_id (id do evento na plataforma; Hotmart: `id` do payload, ou `transaction:evento` sem ele; Ticto, que nao manda id de evento: `transaction.hash:item.product_id:status:status_date`, ou `order.hash` no lugar da transacao; sem `status_date`, um digest do payload sem o token; acima de 200 caracteres, `sha256:<hex>` da chave inteira);
- event_type (nome como a plataforma manda, ex.: `PURCHASE_APPROVED` na Hotmart, `authorized` na Ticto);
- normalized_type: purchase_approved, refund, chargeback, subscription_canceled, other;
- payload jsonb (<= 512 KB; so os campos permitidos: envelope, produto, compra, assinatura e e-mail, nome e telefone do comprador; token, documento, endereco, afiliados e comissoes nunca entram; evento que nao muda acesso guarda so o envelope; exclusao do aluno deixa so o envelope com `anonymized: true`; na Ticto, a mesma regra: envelope, pedido, transacao, produto e oferta, bumps, assinaturas e nome, e-mail e telefone do comprador, sem token, link de login direto, CPF/CNPJ, endereco, cartao, produtor, afiliados e comissoes);
- transaction_id (migracao `202610170005`; id da compra na plataforma, igual em todos os eventos da mesma venda; indice (provider, transaction_id); a migracao preenche as linhas anteriores a ela a partir de `payload.data.purchase.transaction`);
- processing_started_at (migracao `202610170005`; inicio do processamento ou do reprocesso; reenvio de evento preso em `received` reivindica a linha por update condicional nesta coluna);
- signature_valid;
- processing_status: received, processed, failed, ignored;
- outcome: access_granted, access_revoked, access_suspended, access_restored (migracao `202610170008`), ignored, failed;
- outcome_detail (motivo escrito, <= 500);
- buyer_email, external_product_id, external_product_name (para a lista da tela, mesmo sem ligacao);
- product_id, combo_id (alvo resolvido, sem chave estrangeira: o historico fica se o produto sair);
- user_id -> auth.users (set null);
- received_at, processed_at;
- error_message (<= 2.000);
- anonymized_at: quando a retencao de 12 meses apagou payload, buyer_email e error_message (migracao 202610170004).
- amount_cents e currency (migração `202610300003`, `docs/30` M8): o valor da venda em centavos e a moeda (três letras), lidos pelo adaptador da plataforma; só a receita dos painéis e do relatório do webinário os lê, nunca a regra de acesso; evento que não muda acesso fica sem eles.

Obrigatorio:

- idempotencia por provider + external_event_id (indice unico; repetido responde 200 sem reprocessar);
- guardar payload bruto;
- nao confiar no payload sem validacao: o acesso so muda por `entitlements`, via `src/server/students/access.ts`.

Retencao: 12 meses depois de `received_at` (docs/17 §2.4), `public.prune_personal_data()` (secao Retencao de dados pessoais) troca `payload` por `{}`, anula `buyer_email` e `error_message` e marca `anonymized_at`. A linha fica: `provider` + `external_event_id` continuam barrando o evento repetido, `transaction_id` e `normalized_type` (migracao `202610170005`) continuam barrando a compra reenviada depois de reembolso ou chargeback (`hasClosingEventForTransaction`), e a tela de Vendas mostra "Dados apagados (12 meses)" sem o botao Reprocessar (`canReprocessSaleEvent` olha `anonymized_at`; a acao responde 409).

### sales_product_links

Codigo do produto na plataforma de venda ligado a um produto ou a um pacote da escola.

- id uuid;
- provider: hotmart, ticto, kiwify;
- external_product_id (Hotmart: o numero do produto, `data.product.id`; Ticto: o id do produto, `item.product_id`, qualquer que seja a oferta; os order bumps da Ticto, `bumps[].product_id`, sao ligados do mesmo jeito, cada um ao proprio produto ou pacote);
- product_id -> content_items (cascade) ou combo_id -> product_combos (cascade), exatamente um;
- access_unit, access_amount (migracao `202611280001`): o prazo de quem compra o produto sozinho por este codigo; nulos = para sempre;
- created_by, created_at, updated_at.

Indices unicos: (provider, external_product_id), (provider, product_id) e (provider, combo_id), inteiros (nulos nao conflitam) para o upsert do servidor. Gravado por "Codigo do produto na Hotmart" e "Codigo do produto na Ticto" em Produtos > Acesso e venda (`updateProductAccess`, `catalog.access`) e em Pacotes (`saveCombo`); um codigo por plataforma em cada alvo, e o mesmo numero pode existir nas duas plataformas. Codigo ja ligado a outro alvo e recusado no campo antes de gravar o produto ou o pacote (`assertSalesLinksAvailable`). Venda de pacote libera todos os produtos dele; reembolso ou chargeback de pacote tira todos (docs/17 §1.6.8); pacote em rascunho ou pausado nao libera nada.

### entitlements.source_event_id nas vendas

Compra pela plataforma grava `source_provider` = `hotmart` ou `ticto` e `source_event_id` = id da compra (Hotmart: `purchase.transaction`; Ticto: `transaction.hash`; sem ele, o id do evento). Quando um evento libera mais de um produto (pacote), cada linha leva o sufixo `:<produto>` (indice unico `(user_id, source_event_id)`). `warranty_expire_date` chega normalizado (`warrantyEndsAt`) mas ainda nao e gravado: a coluna `warranty_ends_at` continua o ponto de extensao descrito em §entitlements.

### sale_grants

Migracao `202610170008_sale_grants.sql`. Vinculo venda -> acesso: um acesso (um por aluno e produto) pode ser sustentado por mais de uma venda, ou ter nascido da equipe e so ganhado prazo numa venda; `source_event_id` guarda uma origem so.

- id uuid;
- provider; transaction_id (a compra; igual a `entitlements.source_event_id` da venda, sem o sufixo do produto);
- subscription_code (Hotmart: `subscriber.code`; Ticto: `subscriptions[0].id`; cobrancas da mesma assinatura nao sustentam o acesso umas das outras; o cancelamento fecha todos os vinculos da assinatura e a reativacao da Ticto, `uncanceled`, reabre o vinculo que ele fechou);
- user_id -> auth.users (cascade); entitlement_id -> entitlements (cascade); product_id;
- opened: true quando a venda abriu o acesso (nao existia ou estava fechado); false quando so estendeu um acesso aberto;
- previous_ends_at: prazo que o acesso tinha antes (so quando estendeu), para o reembolso devolver;
- term_unit, term_amount, purchased_at (migracao `202611280001`): o prazo que a venda deu neste acesso e a data da compra aprovada; nulos = para sempre (toda venda anterior);
- webhook_event_id -> webhook_events (set null); closed_at, closed_by (refund, chargeback, subscription_canceled, admin);
- created_at (o vinculo mais antigo do acesso e o que manda na decisao).

`closed_by = admin`: a equipe revogou, suspendeu, reativou ou reabriu o acesso (`src/server/students/access.ts`); TODOS os vinculos dele, abertos ou ja fechados por uma venda, passam a `admin` e deixam de mandar nos reembolsos (o reembolso repetido de uma compra antiga nao fecha o que a equipe acabou de reabrir).

Indices: unico (provider, transaction_id, entitlement_id); (entitlement_id); (provider, subscription_code). So `service_role`. Nenhum dado pessoal (so ids). Regras de decisao em `decideEntitlementAfterSale` (`src/server/payments/model.ts`) e em docs/04. A mesma migracao acrescenta o resultado `access_restored` ("Prazo devolvido") em `webhook_events.outcome` e preenche um vinculo (`opened = true`) para cada acesso ativo que uma compra aprovada ja registrada em `webhook_events` liberou antes da tabela existir (pelo `transaction_id` da 0005; nada em producao hoje).

### Prazo de acesso por curso e todas as formacoes (migracao `202611280001`, 28/11/2026)

Decisao do produtor em 28/11/2026. O pacote da plataforma de venda e um produto com codigo proprio e produtos dentro; aqui, cada curso dentro do pacote pode ter prazo proprio (exemplo dele: Black Friday com 5 cursos para sempre e 5 por 1 ano na mesma compra). Ninguem comprou ainda: nada retroativo.

**O que a pesquisa mostrou** (ajuda oficial da Hotmart, da Ticto e da Kiwify, consultada em 28/11/2026):

- nenhuma das tres avisa por webhook quando o prazo de acesso de uma compra unica acaba. Os eventos sao compra aprovada, reembolso, chargeback e os de assinatura (cancelada, atrasada, renovada). O prazo de acesso delas vale so na area de membros delas. Por isso o prazo e contado AQUI, em `entitlements.ends_at`;
- nenhuma documenta soma ou reinicio do prazo em compra repetida. A Ticto tem a "extensao" de assinatura, que soma (anual + 6 meses = 1 ano e 6 meses); foi a regra que o produtor escolheu para todas as compras;
- na Hotmart, o Combo Fixo da os produtos que estavam no combo na hora da compra, e o Combo Flexivel (so assinatura) tambem da os que entrarem depois. Aqui, o pacote continua como o Combo Fixo (D7: nada retroativo) e "todas as formacoes" faz o papel do Flexivel, so para formacoes.

O webhook de pedido 2.0.0 da Hotmart, lido no mesmo dia (https://developers.hotmart.com/docs/pt-BR/2.0.0/webhook/purchase-webhook/):

- nao existe campo de duracao nem de fim do acesso no payload. As datas sao `product.warranty_date` (garantia), `purchase.approved_date`, `purchase.order_date` e `purchase.date_next_charge` (assinatura). As APIs de produtos, de ofertas e de alunos do Club tambem nao devolvem prazo de acesso;
- a venda de um combo chega como UM evento: `data.product` e o proprio combo e `data.product.content.products[]` lista os produtos de dentro (`id`, `ucode`, `name`). Aqui quem manda e o pacote cadastrado (o codigo do combo ligado ao pacote), nao essa lista. O adaptador (`redactHotmartPayload`) guarda do produto so `id` e `name`: a lista de dentro NAO e gravada hoje;
- `purchase.offer.code` identifica a oferta, e o mesmo produto pode ser vendido em ofertas com prazos diferentes. O vinculo de venda daqui e por codigo do PRODUTO (um por plataforma em cada alvo): nao distingue oferta, e o codigo da oferta tambem nao e gravado.

Proximos passos possiveis, fora desta entrega: guardar `content.products[]` e avisar o produtor quando a lista do combo na Hotmart e a do pacote daqui nao baterem; ligar o prazo ao codigo da oferta, para o mesmo produto vendido com prazos diferentes (hoje a saida e um pacote por oferta, cada um com o proprio codigo de produto na plataforma).

**O prazo** e um par (unidade, quantidade): `days`, `months` ou `years` e um inteiro de 1 a 3650. Os dois nulos = para sempre (o padrao, igual ao que sempre foi). E o MESMO campo em quatro lugares:

- `product_combo_items.access_unit` / `access_amount`: o prazo daquele produto dentro do pacote;
- `sales_product_links.access_unit` / `access_amount`: o prazo de quem compra o produto sozinho por aquele codigo. A tela tem um prazo so por produto, gravado nos codigos dele (Hotmart e Ticto); em codigo de pacote a coluna nao e usada;
- `product_combos.all_formations` (boolean, padrao false) + `all_formations_unit` / `all_formations_amount`: o item especial "Todas as formacoes (as de hoje e as que vierem)" e o prazo dele;
- `sale_grants.term_unit` / `term_amount` + `purchased_at`: o prazo que aquela venda deu naquele acesso e a data da compra aprovada, de onde ele conta. Vinculo antigo (sem prazo) = para sempre, e `purchased_at` nulo vale `created_at`.

Regras (puras, em `src/server/access/access-term.ts`; o plano de uma venda para um acesso em `src/server/payments/sale-access.ts`):

- o termino = data da compra aprovada + prazo, ate o fim daquele dia no fuso da escola (23:59:59.999 de Sao Paulo). Dias sao 24 h; meses e anos andam no calendario e, quando o dia nao existe no mes de chegada, param no ultimo dia dele;
- compra repetida SOMA: quem tem acesso aberto com data de termino fica com o termino atual + o prazo comprado (ainda tem 3 meses e compra 1 ano = 1 ano e 3 meses). Quem ja venceu (ou teve o acesso tirado) conta a partir da compra. "Para sempre" vence qualquer prazo, dos dois lados. Nenhuma venda encurta;
- a concessao manual pela equipe nao mudou: fica o maior prazo (`nextAccessEndOnGrant`), e "sem prazo" vence data;
- a mesma compra processada de novo (reprocesso, reenvio, outro aviso da mesma compra) nao soma duas vezes: o vinculo ja gravado manda, com o prazo e a data que ele guardou;
- reembolso e chargeback: a regra de sempre (`decideEntitlementAfterSale`), mais uma. Quando outra compra paga ainda sustenta o acesso e a venda desfeita tinha somado prazo, a conta do termino e refeita so com as compras que sobraram, na ordem em que foram feitas, a partir do que o aluno tinha antes da primeira (`replaySaleTerms`). Vale para a compra mais nova reembolsada (volta o termino de antes) e para a mais antiga (sobra o prazo da outra, contado da compra dela). O termino so muda quando o que esta gravado e o que as vendas explicam: se a equipe mudou a data depois, fica como esta (com uma excecao: a venda mais nova desfeita, que guardou o `previous_ends_at`, devolve exatamente ele);
- quando o prazo de um curso vence, fecha so aquele curso. O acesso nao e apagado nem revogado (`status` continua `active`, com `ends_at` no passado); as regras que ja existiam em `lesson-access.ts`, `learning-catalog.ts` e `platform-store.ts` negam no servidor. A area do aluno marca o item vencido com `accessEndedAt` e `accessEndedLabel` ("Seu acesso terminou em dd/mm/aaaa") e ele continua aparecendo, fechado, pelo bloqueio que ja existia (`isLocked`), inclusive quando o produto esta "Oculto por enquanto". Acesso revogado ou suspenso (reembolso, equipe) nao ganha a frase.

#### all_formations_grants

A venda de "acesso a todas as formacoes". Os acessos continuam em `entitlements` (a unica verdade); esta tabela diz quem recebe as formacoes publicadas depois, ate quando, de que venda veio e com que turma.

- id uuid; user_id -> auth.users (cascade);
- provider, transaction_id (a compra, igual a `sale_grants.transaction_id`), subscription_code, webhook_event_id -> webhook_events (set null);
- combo_id -> product_combos (set null); cohort_name (a turma do pacote na hora da compra, ex.: Black 2026);
- term_unit, term_amount (nulos = para sempre); purchased_at;
- ends_at: ate quando o aluno recebe formacoes novas, e o termino de cada formacao que entra depois. E um so por aluno: a soma das concessoes abertas dele, na ordem das compras; refeito quando uma entra, sai ou volta. Nulo = para sempre;
- status (`active`, `closed`), closed_at, closed_by (refund, chargeback, subscription_canceled, admin);
- formation_ids text[]: as formacoes que a concessao ja cobriu. A que esta na lista nao entra de novo (a formacao que a equipe tirou de um aluno nao volta sozinha);
- created_at, updated_at.

Indices: unico (provider, transaction_id, user_id); parcial (ends_at) onde `status = 'active'`; (user_id); (provider, subscription_code). RLS ligada, nada para `anon` e `authenticated`, so `service_role`. Nenhum dado pessoal (so ids e o nome da turma).

Como vira acesso (`src/server/payments/all-formations.ts`):

- **na venda** (`process-sale.ts`): as formacoes publicadas e vendidas como produto (`kind = Formacao`, `commerce_scope = sellable_product`, `publication_status = published`) entram como produtos daquela compra, com o prazo do item e vinculo em `sale_grants`, e a concessao e gravada (`recordAllFormationsGrant`). So formacoes: mentorias, bootcamps, cursos avulsos e outros tipos nunca entram por este item. O produto que tambem esta listado no pacote fica com o maior dos dois prazos;
- **ao publicar uma formacao** (`publishProduct`): `materializeAllFormations` da a formacao a quem tem concessao aberta e valendo, com o termino da concessao, com vinculo da MESMA compra e sem e-mail de compra. Espera ate 4 s; o resto fica com o tick. Nunca derruba a publicacao;
- **no tick** (`todas-as-formacoes`, `src/server/jobs/all-formations-job.ts`): a rede de seguranca. Sem concessao aberta, uma consulta; com concessao e nada faltando, duas; ate 40 acessos por rodada;
- **reembolso, chargeback e cancelamento**: fecham a concessao (`closeAllFormationsGrantsOfSale`) e, pelos vinculos da compra, tiram tudo o que ela abriu (inclusive as formacoes que entraram depois) sem tirar o que o aluno tem por outra compra. Depois disso nenhuma formacao nova entra por ela.

`admin_save_combo_v2(p_combo_id, p_create, p_name, p_description, p_cohort_name, p_status, p_items jsonb, p_all_formations, p_all_formations_unit, p_all_formations_amount)`: `security invoker`, so `service_role`; grava o pacote, o item "todas as formacoes" e os itens com o prazo de cada um (`[{ productId, unit, amount }]`) na mesma transacao. O pacote so com "todas as formacoes" vale sem itens. A `admin_save_combo` antiga continua no banco, sem uso pelo app.

Importacao de alunos (a migracao de outras plataformas, `src/server/students/import-model.ts`): cada linha aceita a data de termino, ou "vitalício", por produto: depois do nome na celula de Produtos (`Curso A = 31/12/2027 | Curso B = vitalício`) ou na coluna Término, que vale para os produtos da linha sem termino proprio. O que nao traz termino segue o "Acesso até" da tela. Vai para o servidor em `productEndsAt` (id -> `AAAA-MM-DD` ou nulo) e vira `ends_at` no fim daquele dia. Sem migracao.

**Deploy:** a migracao `202611280001` entra ANTES do app (aplicar antes do merge). Sem ela, a venda de pacote falha com o erro do banco e fica para Reprocessar (nunca libera sem o prazo), e a tela de Pacotes nao abre. Fora desta entrega: adaptador da Kiwify, avisos antes de vencer (Comunicacao), oferta so para quem tem outro produto, e a turma do pacote virar `cohort_memberships` na venda (hoje fica guardada no pacote e na concessao).

Nao conferido em banco de verdade nesta maquina (sem Supabase local): a migracao e as consultas rodam nos testes de integracao da CI (`tests/integration/prazo-de-acesso.test.mjs`). Nao conferido com payload real: se a Ticto manda a data do pedido ORIGINAL nas cobrancas seguintes de uma assinatura (o prazo contaria do pedido original, e a soma compensa enquanto o acesso estiver aberto).

### admin_access_origins(p_start, p_end, p_content_id)

RPC `security invoker`, so `service_role`: acessos criados na janela por `source_provider` (hotmart, manual...), sem a equipe, com as mesmas regras de `admin_access_buckets`. Alimenta o rodape de "Novos acessos" no Hoje ("3 pela Hotmart · 2 pela equipe").

## Jobs

### job_runs

Registro de cada execucao do tick de minuto (`POST /api/jobs/tick`) e de cada job do registro (`src/server/jobs/registry.ts`). Migracao `202610100001_jobs_cron.sql`.

- id uuid, chave primaria;
- job: nome do job (`tick` para o proprio tick; demais em kebab-case);
- status: running, succeeded, failed;
- started_at;
- finished_at: nulo somente enquanto `status = running` (check no banco);
- attempts: comeca em 1; reservado para retentativas e dead-letter apos 3 falhas;
- error: mensagem truncada em 2.000 caracteres pela aplicacao (limite de 4.000 no banco);
- metadata jsonb (objeto): no tick, `source`, `scheduled_at`, `ran`, `failed`, `skipped`; nos jobs, `tick_run_id`.

Indices: `(job, started_at desc)` para historico por job e indice parcial em `started_at` para `status = running`, usado pelo tick para marcar como `failed` execucoes presas ha mais de 15 minutos.

Seguranca: RLS ligada sem policies e `revoke all` de `anon` e `authenticated`; somente o servidor (service role) le e grava.

Retencao: `public.prune_job_history()`, agendada diariamente, apaga linhas com sucesso apos 30 dias e com falha apos 90 dias.

Agendamentos (`cron.job`): `bunker707-jobs-tick` (a cada minuto, chama `public.enqueue_jobs_tick()`), `bunker707-jobs-history-prune` (diario) e `bunker707-personal-data-prune` (diario, chama `public.prune_personal_data()`; secao Retencao de dados pessoais). Segredos no Vault: `jobs_tick_url` e `jobs_tick_token`.

## E-mail transacional

Migracao `202610170002_email_outbox.sql`. Fluxo e regras em `docs/04-arquitetura-tecnica.md`, secao E-mail transacional.

### email_outbox

Fila de saida: quem dispara (venda por webhook, Adicionar aluno, importacao) insere uma linha; o job `email-outbox` do tick envia.

- id uuid, chave primaria;
- kind: `welcome` (boas-vindas) ou `purchase` (acesso liberado por compra);
- user_id -> auth.users (set null ao excluir a conta);
- to_email, subject, html, text: o e-mail pronto, montado pelo template na hora de enfileirar (`to_email` e `html` ficam nulos so depois da retencao; check no banco);
- idempotency_key: unica (`welcome:<user_id>`, `purchase:<provedor>:<evento>:<user_id>`); a mesma chave vai ao provedor;
- status: queued, sending (reservada por um tick), sent, failed, bounced, complained;
- attempts: tentativas feitas; na quinta falha passageira a linha vira `failed`;
- next_attempt_at: quando pode sair (espera crescente depois de uma falha passageira);
- last_error: motivo da ultima falha, do bounce ou da reclamacao (ate 2.000 caracteres);
- provider, provider_message_id: quem enviou e o id devolvido (o webhook localiza a linha por ele);
- sent_at, delivered_at, bounced_at;
- metadata jsonb (<= 4 KB): so ids e rotulos curtos (`password_hint`, `product_ids`, `source_provider`, `source_event_id`);
- created_at, updated_at (gatilho `set_updated_at`);
- anonymized_at: quando a retencao apagou to_email, html, text e last_error (migracao 202610170004).

Indices: parcial em `next_attempt_at` para `status in (queued, sending)` (o que o job busca), parcial em `sent_at` (limite diario), parcial em `provider_message_id` (webhook) e `(user_id, created_at desc)`.

Seguranca: RLS ligada sem policies, `revoke all` de `anon` e `authenticated`; so o servidor (service role) le e grava. O HTML guardado tem o e-mail e o nome do aluno: e dado pessoal. A exclusao da conta anula `user_id`; a retencao por idade (secao Retencao de dados pessoais) anula `to_email`, `html`, `text` e `last_error` 90 dias depois de criada a linha enviada e 180 dias nos demais casos, mantendo `kind`, `status`, `idempotency_key`, datas e `metadata`.

### email_webhook_events

Payload bruto de cada evento do provedor, para auditoria e reprocesso.

- id uuid;
- provider (`resend`) + event_id (cabecalho `svix-id`): unicos; o mesmo evento entregue de novo nao e aplicado duas vezes;
- event_type (`email.delivered`, `email.bounced`, `email.complained`, `email.failed`, ...);
- provider_message_id: `data.email_id` do payload;
- payload jsonb (<= 64 KB), received_at, processed_at;
- outbox_id -> email_outbox (set null): a linha que o evento alterou, quando havia;
- error: falha ao aplicar, se houve.

Seguranca: RLS ligada sem policies, nada para `anon`/`authenticated`; so o servidor insere e atualiza. Eventos de e-mails que nao sairam da fila (Auth do Supabase pelo mesmo Resend) ficam so registrados. Retencao: apagados 90 dias depois de `received_at` pela mesma rotina (secao Retencao de dados pessoais); o payload traz o destinatario, e `delivered_at`, `bounced_at` e `last_error` ja ficaram em `email_outbox`.

## Comunicacao (avisos, sino e pop-ups)

Migracao `202610200001_communication_v1.sql` (20/10/2026). Produto e regras em `docs/22`; fluxo em `docs/04` (Implementado: Comunicacao v1); seguranca em `docs/06` (secao Comunicacao). Nada aqui e lido pelo navegador: RLS ligado nas tres tabelas, `revoke all` de `anon`/`authenticated`, so `service_role` le e grava, depois de o TypeScript conferir sessao (rotas do aluno) ou permissao (Server Actions do admin). Sem enum: texto + check.

Substitui o desenho de `docs/17` §2.4 para a fase 5 (comparacao em `docs/17` §2.4, Atualizacao de 20/10/2026): sem `audiences`/`student_facts` (o segmento fica em `campaigns.audience` e e avaliado em TypeScript), sem `message_events` (os eventos vao para `student_events`) e sem `campaign_daily_stats` (os numeros saem de RPC).

### campaigns

Cada aviso da equipe: notificacao no sino (`kind = inbox`) ou pop-up na home (`kind = popup`).

- id uuid;
- kind (`inbox` | `popup`) e status. Notificacao: `draft`, `pending_approval`, `scheduled`, `sending`, `sent`, `canceled`; pop-up: `draft`, `pending_approval`, `active`, `paused`, `ended` (check `campaigns_status_by_kind`). "Agendado" e "Encerrado" de um pop-up `active` antes ou depois da janela sao derivados na leitura (`situationOf`);
- conteudo: `title` (1 a 80; o pop-up para em 60 no schema), `body` (ate 600; pop-up 240), `image_url` + `image_alt` (ate 160), `audio_url` + `audio_mime` + `audio_duration_seconds` (1 a 600 no banco; 300 no schema) + `audio_peaks` (jsonb, lista de ate 96), `cta_label` (ate 30) + `cta_href` + `cta_target` (`same_tab` | `new_tab`), `response_mode` (`none` | `accept_decline`) + `accept_label`/`decline_label` (ate 24). Checks: URL de imagem e audio `https?://` sem espaco; audio completo (`campaigns_audio_complete`), botao completo (`campaigns_cta_complete`), resposta so na notificacao (`campaigns_response_inbox_only`);
- `audience` jsonb (<= 16 KB; padrao `{"kind":"everyone"}`): o segmento, `{ kind: "rules", root: { match: "all" | "any", items: [...] } }` com um nivel de grupo dentro do principal, ate 20 regras (formato em `src/server/communications/audience-model.ts`); `audience_count`, `audience_counted_at` e `audience_refreshed_at` (ultimo recalculo do pop-up pelo job);
- agenda: `send_at` (notificacao: quando sai ou saiu), `starts_at`/`ends_at` (janela do pop-up; nula = desde a publicacao / sem fim; check `ends_at > starts_at`), `popup_repeat` (`once` | `until_action`), `allow_snooze`;
- envio: `dispatch_started_at` (reserva do envio), `dispatch_attempts`, `last_error` (ate 2.000), `sent_at` (envio da notificacao; no pop-up, a primeira publicacao), `recipients_count`;
- aprovacao e autoria: `requested_by`/`requested_at`, `approved_by`/`approved_at`, `created_by`, `updated_by`, `deleted_by` (todos -> auth.users set null). `approved_at` fica preenchido quando um dono ou admin aprovou o pedido ou publicou direto com `messaging.publish_large`, e vazio nas outras publicacoes: sem ele, a notificacao agendada que passou de 500 alunos na hora do envio volta para `pending_approval` (com `requested_by` = quem agendou, `requested_at` = agora e `send_at` vazio) em vez de sair (`docs/22` §2.3); `audience_refreshed_at` vazio pede o recalculo do pop-up no proximo tick;
- `created_at`, `updated_at` (versao do editor), `deleted_at` (exclusao logica).

Indices: `campaigns_due_idx (send_at)` parcial nas notificacoes `scheduled`/`sending` nao excluidas (o job), `campaigns_live_popups_idx (starts_at)` parcial nos pop-ups `active` nao excluidos e `campaigns_list_idx (created_at desc)` nao excluidos. Gatilho `set_campaigns_updated_at` com a funcao `touch_campaign_version()`: muda `updated_at` so quando algo alem de `audience_count`, `audience_counted_at` e `audience_refreshed_at` muda, para o recalculo do job nao derrubar com 409 quem esta com o editor aberto (funcao sem execute para ninguem).

### notifications

Caixa do sino, uma linha por aluno.

- id uuid; `user_id` -> auth.users (cascade);
- kind: `notice` (aviso da equipe), `comment_reply`, `comment_mention`; `campaign_id` -> campaigns (cascade) so no `notice` (check `notifications_notice_has_campaign`); `is_test` (teste da equipe, fora dos numeros);
- `actor_id` -> auth.users (set null): quem respondeu, nas automaticas;
- `title` (ate 200), `body` (ate 600), `href` (ate 2.048), `payload` jsonb (<= 4 KB). O `notice` nao guarda conteudo: o sino junta o aviso pela chave. As automaticas guardam o trecho da resposta (ate 280, espacos colapsados), o link da aula (`/conteudo/{conteudo}/aulas/{modulo}?lessonId={aula}`) e o payload `{ contentId, lessonId, moduleId, commentId, parentCommentId, lessonTitle }`;
- `dedupe_key` (1 a 200): `campaign:<aviso>`, `campaign-test:<aviso>`, `comment-reply:<resposta>`, `comment-mention:<resposta>`; unica por aluno (`notifications_user_dedupe_idx`, sem filtro parcial para o `upsert ... onConflict "user_id,dedupe_key"` com `ignoreDuplicates`);
- `seen_at` (abriu o sino com ela na lista; zera o numero), `read_at` (abriu ou marcou como lida), `clicked_at`, `response` (`accepted` | `declined`) + `responded_at`; checks: lida so depois de vista, clicada so depois de lida, resposta completa e so depois de vista;
- `created_at`.

Indices: `(user_id, created_at desc, id desc)` (a lista e o cursor), parcial `(user_id) where seen_at is null` (o numero), parcial `(campaign_id)` e parcial `(seen_at)` nas de aviso que nao sao teste (os numeros do periodo).

### campaign_deliveries

Estado do pop-up por aluno; chave `(campaign_id, user_id)`, os dois com cascade.

- `eligible`: o aluno esta no segmento agora (o job recalcula a cada 15 minutos enquanto o pop-up esta no ar; quem sai vira `false`, a linha fica);
- `impressions`, `first_seen_at`, `last_seen_at` (check: primeira vez so com ultima), `clicked_at`, `dismissed_at` ("Nao mostrar de novo"), `snoozed_until` + `snooze_count` (0 a 10 no banco; o servidor para em 2);
- `created_at`, `updated_at` (gatilho `set_updated_at`).

Indices: `(user_id, last_seen_at desc)` (o limite de 24 h) e parcial `(first_seen_at)` (os numeros do periodo). A equipe nunca tem linha aqui.

### RPCs (security invoker, `search_path` fixo, so `service_role`)

- `communication_comment_counts()`: comentarios aprovados e nao excluidos de alunos (`author_role = student`, fora quem esta em `admin_roles`) por autor, em 7, 30 e 90 dias e no total. Alimenta a regra "Comentarios" do segmento; sem ela (banco sem a migracao) todos contam zero;
- `communication_campaign_stats(p_campaign_ids uuid[])`: por aviso, para quem, viram, clicaram, fecharam sem clicar, Nao mostrar de novo, Lembrar depois, aceitaram, recusaram e voltaram a estudar em 7 dias. Notificacao: linhas de `notifications` sem teste (viram = `seen_at`); pop-up: `campaign_deliveries` (para quem = elegivel ou ja viu; viram = `first_seen_at`). "Voltaram a estudar": viu e, em `student_daily_activity` do dia em que viu ate 7 dias depois (fuso de Sao Paulo), somou pelo menos 600 s assistidos ou 1 aula concluida (`docs/17` §1.11);
- `communication_overview(p_start, p_end)`: os quatro numeros do topo da lista. Ativos agora (pop-ups `active` dentro da janela + notificacoes `scheduled`/`sending`), vistos no periodo (notificacoes de aviso sem teste com `seen_at` no periodo + pop-ups com `first_seen_at` no periodo, avisos excluidos fora), cliques entre eles e quem voltou a estudar. A taxa de clique e calculada no TypeScript (nula sem vistos).

### Storage

- bucket publico `communication-audio` (criado pela migracao, `on conflict` atualiza): ate 10 MB, so `audio/mpeg`, `audio/mp4`, `audio/x-m4a`, `audio/aac`, `audio/ogg`, `audio/webm`, `audio/wav`, `audio/x-wav`; arquivos em `campaigns/{sha256 24}.{ext}`, enviados pela chave de servico (sem policy em `storage.objects`);
- imagens dos avisos: pasta `communications/images` no `content-assets` (WebP 1280 x 720, ate 420 KB, nome pelo hash, como as outras pastas da secao Area de membros);
- audio ou imagem trocados no editor ficam sem referencia (limpeza fica para depois).

### Retencao e exclusao

- o sino mostra so os ultimos 90 dias (filtro na leitura);
- `public.prune_communication_history()` (security definer, `search_path` fixo; `service_role` executa, `anon`/`authenticated` nao) apaga `notifications` com `created_at` de mais de 24 meses e `campaign_deliveries` com `updated_at` de mais de 24 meses de pop-up que nao esta mais no ar (encerrado, inclusive pelo fim da janela, excluido ou que nunca foi publicado; o estado de pop-up `active` ou `paused` fica, senao o recalculo recriaria a linha e o "Não mostrar de novo" deixaria de valer) (`docs/17` D8) e devolve `{ notifications, campaign_deliveries }`. Agendada todo dia as 06:41 UTC (`bunker707-communication-prune`), depois das limpezas de jobs e de dados pessoais;
- conta excluida leva as linhas dela em `notifications` e `campaign_deliveries` (cascade); como autora de resposta (`actor_id`) ou de aviso (`created_by` etc.), vira nula;
- `campaigns` nao entra na retencao: aviso nao tem dado pessoal de aluno (exclusao logica pela equipe).

### Deploy antes da migracao

Pode: o sino responde vazio, marcar como vista ou lida nao faz nada, clique, resposta e eventos do pop-up respondem 404, o pop-up nao aparece, o job `comunicacao` registra "migracao 202610200001 pendente" e termina sem erro, e as telas de Comunicacao mostram o aviso de atualizacao do banco (`src/server/db/pending-migration.ts`).

### Comunicacao v2 (migracao `202610200002`, 21/10/2026)

Produto e regras em `docs/23`. Idempotente, sem `drop ... if exists` nem `drop constraint`; gatilhos com `create or replace trigger`; checks novos em blocos `if not exists`. Todas as tabelas novas com RLS ligado, `revoke all` de `anon`/`authenticated` e escrita so do servidor.

**campaigns** (colunas novas, todas nulas = comportamento da v1):

- `sender_user_id` -> auth.users (set null): quem envia (pessoa da equipe); nulo = a escola. Fora de `admin_roles` na hora de ler = a escola;
- `icon` + `icon_color`: ids do catalogo do app (`message-meta.ts`); o banco confere so o formato (`campaigns_icon_v2`: os dois juntos, `^[a-z][a-z0-9_]{1,23}$` e `^[a-z]{3,12}$`), para o catalogo mudar sem migracao;
- `validity_minutes` (60 a 129.600 na v2; desde a `202610220002`, 5 a 129.600 pelo check `campaigns_validity_v3`, e o `campaigns_validity_v2` saiu) ou `valid_until` (exclusivos); os dois nulos = 90 dias;
- `flow_id` -> communication_flows (cascade) + `flow_node_id` (sem FK de proposito: a versao nasce antes do passo): conteudo de um passo de fluxo, situacao so `draft`, `sent` ou `canceled` (`campaigns_flow_message_v2`), fora da lista de avisos (`campaigns_notice_list_idx` parcial em `flow_id is null`). Num fluxo no ar, mudar o conteudo cria outra linha (versao) ja `sent`, com `sent_at`;
- `campaigns_inbox_only_v2`: quem envia, tempo no sino e passo de fluxo so na notificacao (`inbox`); o pop-up ganha so o icone.

**notifications** (colunas novas):

- `expires_at` NOT NULL: fim no sino desta linha. O app calcula (menor entre a data, a chegada + o tempo, a chegada + 90 dias e, com `expire_with_anchor`, o fim da notificacao de referencia daquele aluno); o gatilho `set_notifications_expiry` poe `created_at + 90 dias` quando a linha chega sem ele (comentarios e codigo da v1); check `notifications_expires_v2` (`expires_at > created_at`; o teste para mim usa pelo menos agora + 1 h). As linhas existentes ganharam `created_at + 90 dias` na migracao;
- `opened_at`: abriu de verdade (cartao, Ver mais, audio, botao, resposta, leitura por id); "Marcar todas" e abrir o sino nao gravam;
- `audio_started_at`, `audio_heard` (48 caracteres `0`/`1`, OU acumulado), `audio_heard_percent` (0 a 100), `audio_completed_at` (44 trechos ou mais). Check `notifications_engagement_v2`: audio comecado so com aberta, ouvido so com comecado, mascara e porcentagem juntas. **Sem** "aberta implica lida": o app sempre grava `read_at` junto com `opened_at`, e a linha aberta pode voltar a nao lida (os testes da v1 fazem isso direto na tabela);
- `flow_id` -> communication_flows (**cascade**: com `set null`, apagar de verdade um fluxo com linhas entregues deixava `flow_node_id` sem `flow_id` por um instante e o check `notifications_flow_v2` recusava; o app nunca apaga fluxo, so exclui com `deleted_at`) + `flow_node_id` -> communication_flow_nodes (set null); check `notifications_flow_v2` (passo so com fluxo e `kind = notice`). `dedupe_key = flow:<passo>`: uma vez por aluno, dividida pelas versoes do passo;
- indices: `notifications_user_auto_idx (user_id, created_at desc)` parcial nas de fluxo sem teste (o limite diario), parciais `(flow_node_id)` e `(flow_id)` (relatorio).

**communication_flows**: o fluxo.

- `name` (1 a 80); `origin` (`builder` = Comunicacao > Fluxos; `notice` = as notificacoes seguintes de um aviso, com `source_campaign_id` -> campaigns cascade, unico entre os nao excluidos; check `communication_flows_origin`);
- `status` (`draft`, `pending_approval`, `active`, `paused`, `ended`; `ended_at` junto, check `communication_flows_ended`) e `ended_reason` (`team`, `finished`, `source_withdrawn`, `source_deleted`);
- `entry_audience` jsonb (o formato de `campaigns.audience`, <= 16 KB; ignorado no `notice`) e `entry_mode` (`current`, `current_and_new`, `new_only`); `goal` jsonb (Objetivo; nulo = sem); `watched_page_keys text[]` (ate 50; calculadas pelo app ao salvar);
- colunas do job: `entry_count`, `entry_counted_at`, `entry_refreshed_at` (ultima faixa de 15 min conferida; nula = entrada pendente), `entry_completed_at` (`notice`: todos os que receberam ja entraram), `goal_swept_at`, `last_error`;
- `revision` (muda a cada gravacao da tela), `activated_at`, `paused_at`, aprovacao (`requested_by/_at`, `approved_by/_at`), autoria (`created_by`, `updated_by`, `deleted_by`, todos set null), `created_at`, `updated_at` (versao do editor), `deleted_at`;
- gatilho `set_communication_flows_version` (`touch_flow_version()`): o que o job grava (contagem, faixas, varredura, erro) nao muda `updated_at`, para o editor aberto nao levar 409. Indices: fonte unica, `communication_flows_live_idx (entry_refreshed_at nulls first)` nos ativos e a lista do construtor.

**communication_flow_nodes**: a arvore de passos.

- `flow_id` (cascade), `parent_id` (cascade), `branch` (`yes`/`no` abaixo de Condicao), `kind` (`entry`, `message`, `condition`; uma entrada por fluxo), `position`;
- quando: `anchor` (`previous`, `sent`, `expires`), `anchor_node_id` (a notificacao de referencia), `offset_minutes` (0 a 86.400, de 5 em 5; `expires` a partir de 15);
- notificacao: `campaign_id` (a versao atual do conteudo), `filter` jsonb ("So para quem..."), `expire_with_anchor` ("Ate a notificacao principal sumir", so com `sent`/`expires`);
- condicao: `condition` jsonb, `wait_until_true` + `max_wait_minutes` (15 a 43.200);
- `removed_at` (passo removido; os numeros ficam), `created_at`, `updated_at`. Checks de coerencia em `communication_flow_nodes_*`;
- `born_first_level` (migracao `202610210001`): o passo foi criado como filho da entrada (gatilho `set_communication_flow_nodes_first_level` no insert; subir de nivel depois, com a condicao-pai removida, nao muda). O complemento das notificacoes seguintes (7.3) so vale para esses passos, e so para quem entrou antes de o passo ser criado.

**communication_flow_runs**: a passagem de cada aluno, chave `(flow_id, user_id)` (uma vez por fluxo); `status` (`active`, `done`, `goal`, `ended`, `baseline` = ja combinava ao ativar um fluxo "so quem entrar depois" e nunca entra), `entered_at`, `finished_at`.

**communication_flow_tasks**: o trabalho do motor, chave `(node_id, user_id)` (nunca roda duas vezes).

- `status` (`pending`, `running`, `done`, `skipped`, `canceled`) e `result` (`sent`, `yes`, `no`, `filtered`, `goal`, `expired`, `cap`, `failed`, `removed`, `withdrawn`, `flow_ended`, `source_withdrawn`);
- `anchor_at` (base do "quando" deste aluno; o horario real e sempre recalculado dele), `due_at` (proxima conferencia), `deadline_at`, `not_before` (para onde o limite diario ou o intervalo de 1 h empurrou o envio; so a aplicacao grava), `deferrals` (adiamentos pelo limite), `flow_active` (copia de "o fluxo esta ativo", mantida pela RPC de situacao para as sondagens lerem so o indice parcial), `attempts`, `claimed_at` (reserva), `last_error`, `notification_id` (set null), `finished_at`;
- indices parciais: vencidas e reservadas so de fluxo ativo, abertas por (fluxo, aluno), varredura do Objetivo e presas.

**member_page_visits**: chave `(user_id, page_key)`; `page_key` normalizada (`home`, `purchases`, `saved`, `materials`, `journey`, `continue`, `profile`, `support`, `content:<id>`, `checkout:<id>`; check com a mesma expressao do app), `first_visited_at`, `last_visited_at` (check `member_page_visits_order`: a ultima nunca antes da primeira; o app grava as duas com a propria hora na primeira visita e depois so avanca a ultima). Gravada so para as chaves de fluxos ativos ou pausados; indice `(page_key, last_visited_at desc)`.

**RPCs** (security invoker, `search_path` fixo, so `service_role`; numeracao do `docs/23` §3): 7.1 `communication_claim_flow_tasks` (reserva com `skip locked` e carimbo `greatest(p_now, clock_timestamp())`; a que caiu 5 vezes vira falha), 7.2 `communication_enroll_flow`, 7.3 `communication_enroll_notice_recipients` (entrada das seguintes depois de o aviso estar `sent` e complemento de uma seguinte nova), 7.4 `communication_apply_flow_results` (aplica um lote numa transacao: envio uma vez, limite diario com trava por aluno, filhos), 7.5 `communication_save_flow` (arvore com versao conferida e as regras de edicao no ar; recusa pai ou ancora fora da arvore enviada), 7.6 `communication_wake_flow_tasks`, 7.7 `communication_flow_stats`, 7.8 `communication_flow_node_stats`, 7.9 `communication_flow_batch_facts` (um jsonb por lote: notificacoes, visitas, acessos, passagens e equipe), 7.10 `communication_campaign_engagement` (abriram, comecaram o audio, ouviram ate o fim), 7.11 `communication_record_notification_audio`, 7.12 `communication_overview` (mesmo retorno; ativos contam os fluxos no ar), 7.13 `communication_change_flow_state`, 7.14 `communication_withdraw_flow_step` e 7.15 `communication_release_flow_tasks` (devolve um lote que falhou antes de aplicar, devolvendo a tentativa). `communication_campaign_stats` nao muda. A `202610210001` troca 7.1 (a tarefa presa que vira falha fecha a passagem sem nada aberto), 7.2 e 7.4 (`revision` do fluxo em cada entrada e decisao: mudou no meio, ninguem entra / a tarefa volta como `stale_version`) e 7.3 (complemento so de passo que nasceu de primeiro nivel, criado depois da passagem), com as mesmas assinaturas. Embed entre `campaigns` e `communication_flows` so com a dica da FK (`campaigns!communication_flows_source_campaign_id_fkey(...)` ou `communication_flows!campaigns_flow_id_fkey(...)`): sao duas relacoes.

**Retencao**: `prune_communication_history()` (mesmo agendamento das 06:41 UTC) passa a apagar tambem tarefas terminadas ha mais de 24 meses (as pendentes ficam), passagens de fluxos encerrados ou excluidos terminadas ha mais de 24 meses (no fluxo no ar, a passagem garante "uma vez por aluno") e visitas com a ultima ha mais de 24 meses, e devolve `{ notifications, campaign_deliveries, flow_tasks, flow_runs, page_visits }`. Conta excluida leva passagens, tarefas e visitas (cascade).

**Branding**: `platform_settings.branding.schoolIcon` (texto; ausente = `/brand/icon-bunker.svg`): o Icone da escola da Marca. Toda gravacao da aparencia espalha o branding atual, para trocar a logo ou o estilo nao apagar o icone.

**Deploy**: a 0002 vai **antes** do deploy que a usa (no Supabase da nuvem antes do merge na `dev`; na Hetzner o `deploy-membros` aplica as migracoes antes de trocar o app). Nao ha caminho de volta para as colunas da v1: sem ela, o sino e o pop-up respondem vazio, a rota do audio responde 404, o job registra "migracao 202610200001 pendente ou 202610200002 pendente" e termina, as telas mostram o aviso (`202610200002`), e envios, cliques e respostas nao funcionam. A migracao sozinha nao quebra o app da v1 (colunas novas nulas, `expires_at` pelo gatilho).

### Comunicacao v3a (migracao `202610220001`, 22/10/2026)

Produto e regras em `docs/24`. Aditiva e idempotente: sem `drop` e sem `delete from` (tudo pelo MCP, secao por secao), checks novos em blocos `if not exists`, nenhum gatilho novo. As `202610200001`, `202610200002` e `202610210001` nao mudam (o teste de guarda confere os hashes). RLS das tres tabelas ja ligado; cada RPC nova `security invoker`, `search_path` fixo, `revoke all` de `public`/`anon`/`authenticated` e `execute` so para `service_role`.

**campaigns** (colunas novas; o padrao e o comportamento da v2):

- `cta_display` (`button` padrao, `button_and_card`, `card`): como o aluno chega ao destino. Check `campaigns_cta_display_v3`: os dois ultimos so na notificacao com `cta_href`; no `card`, `cta_label` e o texto ao lado da seta;
- `allow_reactions` (padrao `false`: tudo o que ja existia fica sem reacoes; o app manda `true` nas notificacoes, seguintes e passos novos). Check `campaigns_reactions_v3`: so notificacao;
- `poll` jsonb: `{ question, options: [{ id, label }], multiple, showResults, closesAt }`. Check `campaigns_poll_v3`: objeto ate 4 KB, 2 a 6 opcoes, `closesAt` nulo ou ISO UTC canonico (`2026-10-25T21:00:00.000Z`, comparado como texto, sem cast que possa falhar) e `response_mode = 'none'` (nao convive com Aceitar/Recusar). Sem trava de tipo: a v3b poe enquete no pop-up sem tirar o check. O conteudo (textos, ids `^[a-z0-9]{1,12}$`, opcoes diferentes) e conferido pelo app (`interactions-model.ts`);
- `edited_at`, `edited_by` -> auth.users (set null): ultima edicao de uma notificacao enviada ou de um pop-up no ar ou pausado (o relatorio mostra `Editado`). `touch_campaign_version` nao muda (as colunas novas sao edicoes e mudam `updated_at`).

**notifications** (colunas novas, nulas ou 0):

- `hidden_at`: o aluno excluiu do proprio sino. Fora da lista, dos numeros e das marcacoes; continua "recebeu" e "viu" nos relatorios e nas regras;
- `reaction` + `reacted_at` (check `notifications_reaction_v3`: juntos, so `notice`, id `^[a-z][a-z_]{1,15}$`; o catalogo e do app: like, love, fire, clap, laugh, wow);
- `response_changed_at` + `response_changes` (0 a 1.000; check `notifications_response_change_v3`): mudou a resposta; `responded_at` continua sendo a primeira;
- `poll_choice text[]` (1 a 6 ids, so `notice`) + `poll_voted_at` + `poll_changes` (0 a 1.000; check `notifications_poll_v3`): o voto; nulo = nao votou ou tirou o voto;
- `interaction_writes` (0 a 1.000; check `notifications_interaction_writes_v3`): escritas do aluno que mudaram a linha (reagir, votar, excluir/desfazer, responder). Os eventos dessas escritas param em 20 por linha;
- indice `notifications_poll_tally_idx (campaign_id) where poll_choice is not null and not is_test`: a contagem de uma enquete le so as linhas de quem votou.

**campaign_deliveries** (colunas novas): `reshown_at` (ultimo "Mostrar de novo para quem ja viu" que valeu para o aluno; informativo), `impressions_before_reshow` e `snoozes_before_reshow` (check `campaign_deliveries_reshow_v3`: entre 0 e `impressions` / `snooze_count`). A regra "Uma vez" conta so o que veio depois (`impressions - impressions_before_reshow > snooze_count - snoozes_before_reshow`); com zero e a regra da v1. Os numeros do relatorio continuam nas colunas da v1.

**RPCs novas** (so `service_role`):

- 4.1 `communication_visible_notifications(p_user_id, p_now, p_id default null)`: a regra de "aparece no sino" num lugar so (do aluno, ultimos 90 dias, antes do fim, nao excluida por ele; aviso enviado e nao excluido, o teste da equipe aparece; comentario aprovado e nao apagado, e o respondido tambem). Devolve a linha com o que as conferencias precisam (`sent_at`, `response_mode`, `has_audio`, `allow_reactions`, `poll`, `interaction_writes`). Usada pela lista, pelos numeros, por "Marcar todas", "abriu o sino" e por toda conferencia de uma linha;
- 4.2 `communication_poll_tally(p_campaign_id)`: `{ counts, voters }` das linhas sem teste, pelo indice parcial;
- 4.3 `communication_inbox_page(p_user_id, p_filter, p_cursor_created_at, p_cursor_id, p_limit, p_now)`: `{ items, unseen, unread }` numa chamada: as `limit + 1` linhas (o cursor), o aviso, quem envia (`sender_on_team`, `sender_profile`), o autor do comentario (`actor_profile`, `reply`) e `poll_tally` so para quem votou ou com a enquete encerrada pela data (os numeros com o teto de 100 e 500 da v1);
- 4.4 `communication_inbox_counts(p_user_id, p_now)`: `{ unseen, unread }`;
- 5.1 `communication_respond_notification(p_user_id, p_notification_id, p_response, p_now)`: primeira resposta ou troca, com `{ first, changed, response, writes }`;
- 5.2 `communication_vote_notification_poll(p_user_id, p_notification_id, p_option_ids, p_now)`: grava, troca ou tira o voto (`[]`), soma `poll_changes` e `interaction_writes` e devolve a contagem so depois de um voto com resultado visivel;
- 5.3 `communication_reshow_popup(p_campaign_id, p_now, p_max, p_apply)`: conta (sem gravar) ou aplica o "Mostrar de novo" so no pop-up `active`/`paused` em "Uma vez" (nulo fora disso; `refused` acima de `p_max`); conta so quem ainda esta no segmento, viu, nao clicou, nao escolheu "Nao mostrar de novo" e nao veria de novo em "Uma vez"; aplicar grava `impressions_before_reshow = impressions`, `snooze_count` e `snoozes_before_reshow` = `least(snooze_count, 1)`, `snoozed_until = null` e `reshown_at`; devolve `{ count, reshown, refused }`;
- 5.4 `communication_message_interactions(p_campaign_ids, p_flow_id)`: por aviso ou passo, `hidden`, reacoes por emoji, votos por opcao, quem votou, quem mudou o voto e a resposta (o relatorio e o do fluxo);
- 5.6 `communication_notice_citations(p_campaign_ids)`: quantos avisos que ainda contam o segmento (rascunho, aguardando, agendado, pop-up no ar ou pausado) e quantos fluxos nao encerrados citam cada notificacao em alguma regra (`audience`, `entry_audience`, `goal`, `filter`, `condition`), fora o fluxo das seguintes dela;
- 5.5 (a 7.9 `communication_flow_batch_facts`, mesma assinatura da `202610200002`): as linhas de notificacao do lote trazem tambem `reaction`, `poll_choice` e `hidden_at`.

`communication_campaign_stats`, `communication_campaign_engagement`, `communication_overview`, `communication_flow_node_stats` e `prune_communication_history` nao mudam. Retencao: as colunas novas vivem em linhas que ja saem aos 24 meses; conta excluida leva tudo (cascade).

**Deploy**: a 0003 vai **antes** do deploy que a usa (no Supabase da nuvem antes do merge na `dev`, `docs/24` §12; na Hetzner o `deploy-membros` aplica as migracoes antes de trocar o app). Sem ela, o app da v3a responde o sino vazio e as escritas novas 404 (`isMissingCommunicationSchema`). A migracao sozinha nao atrapalha o app da v2 (colunas com padrao; nenhuma linha fica excluida antes das rotas novas).

### Comunicacao v3a, ajustes (migracao `202610220002`, 22/10/2026)

Produto em `docs/24` §10. Arquivo novo (a `202610220001` ja esta na nuvem e nao muda; o teste de guarda `comunicacao-v3a-ajustes.guard` confere o hash). Secoes 1 a 4 aditivas e idempotentes, pelo MCP: sem `delete`, sem gatilho, coluna e constraint com `if not exists`. A secao 5 e a unica que tira alguma coisa e vai sozinha, por ultimo.

**campaigns**:

- `allow_hide boolean not null default true`: o aluno pode excluir a notificacao do proprio sino ("Permitir que o aluno exclua do sino"). Tudo o que ja existia continua com a lixeira. Muda depois do envio (`SENT_EDITABLE_COLUMNS`); num passo de fluxo no ar, mudar cria versao nova. No pop-up nao tem efeito (o app grava sempre `true`). A rota de excluir confere (403 `Esta notificação não pode ser excluída.`); o "Desfazer" vale sempre;
- check `campaigns_validity_v3`: `validity_minutes` nulo ou de 5 a 129.600, exclusivo com `valid_until` (o mesmo da v2 com o minimo em 5). Secao 5: `alter table public.campaigns drop constraint if exists campaigns_validity_v2;` (o de 60 minutos). Enquanto a 5 nao roda, o check antigo continua valendo e o banco recusa menos de 60 minutos.

**RPCs trocadas** (mesma assinatura, `create or replace`, permissoes repetidas: so `service_role`):

- `communication_poll_tally(p_campaign_id)`: num passo de fluxo (`flow_node_id` preenchido) soma os votos de todas as versoes do passo (como o relatorio, 5.4 da 0001); fora de fluxo, a do aviso. Continua sem os testes e pelo indice `notifications_poll_tally_idx`;
- `communication_inbox_page(...)`: o objeto `campaign` de cada item leva `allow_hide` (o app le como `allowHide`; ausente ou nulo = `true`; comentario sempre `true`).

**Deploy**: como a 0001, **antes** do deploy que a usa (no Supabase da nuvem antes do merge na `dev`, `docs/24` §12, passo 8). Sem ela, salvar avisos falha (o app grava `allow_hide` em todo aviso) e a pagina do sino sai sem `allow_hide` (todo cartao com o "⋯", como antes); sem a secao 5, o banco recusa menos de 60 minutos.

### Comunicacao v3b-1 (migracao `202610220003`, 22/10/2026)

Produto em `docs/25`. Pop-ups com paginas, momento, frequencia escolhida pela equipe, "Volta em" do Lembrar depois e como fechar. Arquivo novo (as `202610200001`, `202610200002`, `202610210001`, `202610220001` e `202610220002` ja estao na nuvem e nao mudam; o teste de guarda `comunicacao-v3b1.guard` confere os hashes). Seis secoes aditivas e idempotentes, todas pelo MCP: sem `drop`, sem `delete`, sem gatilho, toda constraint dentro de `if not exists`; nao ha secao para o SQL Editor.

**campaigns** (padroes = o comportamento de antes; nenhuma linha e reescrita):

- `popup_pages text[] default {home}` (onde aparece: `any`, `home`, `purchases`, `saved`, `materials`, `journey`, `continue`, `profile`, `support`, `content:*`/`content:<id>`, `lesson:*`/`lesson:<id>`; uma formacao vale tambem para os cursos dela, o app expande) e `popup_exclude_pages text[] default {}` (nunca nestas paginas, sem `any`; a excecao vence);
- `popup_trigger text default 'page_load'` (`page_load`, `lesson_completed`; o check ja aceita `at_start`, `first_login` e `course_completed`, os dois ultimos usados desde a v3b-2, abaixo; `at_start` continua sem uso) e `popup_delay_seconds smallint default 3` (0 a 600);
- `popup_frequency text` (`once` ou `repeat`; **nulo = pop-up de antes**, lido de `popup_repeat`: `once` = Uma vez, `until_action` = 1 dia entre uma vez e outra, ate clicar), `popup_every_minutes` (1 a 129.600), `popup_max_per_day` (1 a 100), `popup_max_total` (2 a 1.000) e `popup_stop_on` (`click` ou `never`);
- `popup_close text default 'any'` (`any` ou `x_only`) e `popup_snooze_minutes integer default 1440` (5 a 10.080);
- checks `campaigns_popup_pages_v3b` (ate 20 de cada, formato pela funcao `communication_popup_pages_ok`, so paginas de aula com `lesson_completed`), `campaigns_popup_trigger_v3b`, `campaigns_popup_frequency_v3b` (`popup_repeat` coerente: `once` so com Uma vez, `until_action` com Mais de uma vez; a v3a e as abas antigas leem essa coluna), `campaigns_popup_close_v3b`, `campaigns_popup_snooze_v3b` e `campaigns_popup_only_v3b` (notificacao e passo de fluxo sempre com os padroes: nada de pop-up vaza para o sino). O app grava `popup_repeat` e `popup_frequency` sempre juntos (`popupSettingsToColumns`); a linha passa para o formato novo quando e salva.

**campaign_deliveries**: `day_impressions smallint default 0` (vezes no dia de Sao Paulo de `last_seen_at`; so vale quando `last_seen_at` e de hoje e depois do ultimo "mostrar de novo"; uma linha vista hoje antes da v3b-1 conta 1). O check `campaign_deliveries_popup_v3b` (0 a 1.000) entra `not valid` na secao 3 e e validado sozinho na secao 4 (le a tabela sem segurar leituras e escritas).

**Funcoes** (so `service_role`, `security invoker`, assinatura exata):

- `communication_popup_pages_ok(text[], boolean)`: formato das paginas (os checks chamam). A expressao e o mesmo texto de `POPUP_PAGE_PATTERN` (`popup-display-model.ts`; o teste de guarda compara);
- `communication_record_popup_impression(p_user_id, p_campaign_id, p_expected_updated_at, p_now, p_day_start)`: uma abertura; atualiza `impressions`, `day_impressions`, `first_seen_at` e `last_seen_at` **so se** `updated_at` ainda e o lido (compare-and-set: clique, lembrete, dispensa, recalculo, reinicio ou outra abertura no meio recusam), a linha e elegivel, sem `dismissed_at`, e o pop-up esta no ar; devolve `{ impressions, day_impressions }` ou nulo. Nenhuma regra de frequencia no SQL (moram em `popup-display-model.ts`);
- `communication_reshow_popup` (v3a, mesma assinatura e retorno): sai a trava `popup_repeat = 'once'` (vale em qualquer "Quantas vezes"); com `popup_stop_on = 'never'` entra tambem quem clicou.

RLS como estava (ligada, nada para `anon`/`authenticated`). Nenhum indice novo: o plano le a chave primaria `(campaign_id, user_id)` com `user_id = ? and campaign_id in (<= 60)`; `show` e os eventos leem uma linha pela chave. `communication_campaign_stats`, `communication_overview` e `prune_communication_history` nao mudam; a coluna nova vive em linhas que ja saem aos 24 meses (menos pop-ups no ar). Eventos: `message_impressed` ganha `page` e `trigger`, `message_closed` ganha `via` (so ids e codigos).

**Deploy**: **antes** do merge na `dev` (Supabase da nuvem, `docs/25` §10 passo 1; na Hetzner o `deploy-membros` aplica as migracoes antes de trocar o app). Sem ela, o app novo mostra o aviso de banco desatualizado no admin (as colunas novas estao em `CAMPAIGN_COLUMNS`), responde `popups: null` no resumo e 404 no `show`, e o job `comunicacao` do tick falha (para notificacoes agendadas, seguintes e fluxos). A migracao sozinha nao atrapalha o app da v3a. Depois do merge, nao editar pop-ups pela previa de uma PR mais antiga (salvar um "Mais de uma vez" como o "Uma vez" da v3a fere `campaigns_popup_frequency_v3b`).


### Design do pop-up (migracao `202610230001`, 22/10/2026)

Produto em `docs/26`. O pop-up "Personalizado" (midia com video ou imagem que some num degrade, selo, titulo de 1 a 4 linhas, texto, botoes com estilo livre e fontes enviadas). Arquivo novo (as `202610200001` ... `202610220003` nao mudam; o teste de guarda `popup-design.guard` fixa o sha256 da nova e confere os hashes das antigas). Tres secoes aditivas e idempotentes, todas pelo MCP: sem `drop`, `delete`, gatilho ou funcao; constraint dentro de `if not exists`; nada para o SQL Editor.

**campaigns**: `popup_design jsonb` (nulo = **Padrão**, o visual de antes; nenhuma linha e reescrita). Check `campaigns_popup_design_v1`: nulo, ou `kind = 'popup'` com objeto, `version` numerica (com `coalesce`, para um objeto sem `version` nao passar) e `pg_column_size <= 32768`. O formato fino (versao 1: `card`, `media`, `text`, `blocks[]`, `close`, `links`, `fonts[]`) mora no zod `popup-design-schema.ts`, conferido ao salvar **e** ao ler (invalido ou de outra versao = Padrão). O video guarda `{ path, url, mimeType }` e a url e recalculada do caminho pelo servidor; fontes enviadas so pelo id. O design nao cita o aviso (pode virar modelo salvo sem migracao). `CAMPAIGN_COLUMNS` le a coluna; a notificacao nunca tem design (o app tira a chave; o check recusa).

Desde 23/10/2026 (sem migracao; a versao continua 1): `media.fade` ganhou `end` (20 a 100, % da altura da midia em que o degrade fica total; `height` continua o comprimento da passagem, que comeca em `max(0, end - height)`); o zod le o design sem `end` como 100, entao o design ja salvo fica igual. `card.background` ganhou `{ kind: "image", url, position: "top" | "center" | "bottom", dim: 0..80, color }`, com a url so do objeto publico `content-assets/communications/images/<24 hex>.webp` (onde o `uploadNoticeImage` grava), recalculada do caminho pelo servidor como a do video (`docs/26` §3.1).

**communication_fonts** (nova; a biblioteca de fontes enviadas pela equipe):

| Coluna | Tipo | Regra |
|---|---|---|
| `id` | uuid | chave |
| `name` | text | 1 a 60 caracteres (o que a equipe ve no seletor) |
| `family_key` | text | `^bf_[a-f0-9]{12}$`, unico (a familia no CSS do aluno; nunca o nome do produtor) |
| `file_path` | text | `^fonts/[a-f0-9]{24}\.(woff2\|woff\|ttf\|otf)$` (24 hex do sha256: o mesmo arquivo nao duplica; unico entre as nao excluidas) |
| `format` | text | `woff2`, `woff`, `truetype`, `opentype` (pelos primeiros bytes) |
| `weight` | smallint | 100 a 900, de 100 em 100 (so rotula o seletor; o FontFace vale `100 900`) |
| `style` | text | `normal` ou `italic` |
| `size_bytes` | integer | 1 a 2.097.152 |
| `created_by` | uuid | `auth.users`, `on delete set null` |
| `created_at`, `deleted_at` | timestamptz | excluir = `deleted_at` (o arquivo fica: pop-up gravado nunca perde a fonte) |

Indices: `family_key` unico; `file_path` unico onde `deleted_at is null`; `name` onde `deleted_at is null` (a lista). RLS ligado e **sem politica**; `revoke all` de `anon`/`authenticated`; so `service_role`. O aluno recebe so `{ family, format, id, style, url, weight }` das fontes do pop-up que esta abrindo (resolvidas pelo servidor, sem olhar `deleted_at`). Excluir uma fonte em uso por pop-up nao excluido (`popup_design @> {"fonts":[id]}`) e recusado (409). `limparComunicacao` (testes) apaga as fontes das contas de teste.

**Storage**: buckets publicos `communication-fonts` (2 MB; `font/woff2`, `font/woff`, `font/ttf`, `font/otf`; objetos `fonts/<24 hex>.<ext>`, `cacheControl` de 1 ano) e `communication-popup-video` (15 MB; `video/mp4`, `video/webm`; objetos `videos/<uuid>.<mp4|webm>`, enviados pelo navegador por endereco assinado). Arquivos orfaos (video trocado, fonte excluida) saem do Storage 30 dias depois de ficarem sem uso, desde 23/10/2026 (secao Limpeza dos arquivos sem uso, abaixo).

**Deploy**: **antes** do merge na `dev` (`docs/26` §11 passo 1). Sem ela, o app novo mostra o aviso de banco desatualizado no admin (`popup_design` esta em `CAMPAIGN_COLUMNS`) e a lista de pop-ups no ar falha. A migracao sozinha nao atrapalha o app da v3b-1.

### Design Livre do pop-up (sem migracao, 23/10/2026)

Produto em `docs/27` (o formato do JSON na §9 de la). O Livre mora na mesma coluna `campaigns.popup_design`, com `mode: "free"` e `version` propria (1); o Personalizado e o objeto sem `mode`. O check `campaigns_popup_design_v1` vale para os dois (o `pg_column_size` mede o jsonb sem compressao: ~21 KB de JSON de verdade); o zod do Livre limita por uma estimativa por cima do jsonb (ate 30.000 bytes) e a 32 elementos. Leitura pelo roteador `popup-design-router.ts` (`parseStoredPopupDesign`, `popupDesignKindOf`, `storedPopupDesignFontIds`, `storedPopupDesignAssetPaths`); Livre invalido no banco nao aparece para o aluno e abre como Padrao no editor.

- **Rascunho** (`NoticeDraft`): `freeDesign` ao lado de `design`, no maximo um nao nulo; gravar `popup_design = freeDesign ?? design ?? null`. Regra das duas chaves ao salvar: um pedido com uma so das chaves zera a outra; sem nenhuma, fica o gravado (uma aba antiga do admin troca o Livre em vez de grava-lo por baixo).
- **Aluno**: `PopupItem.freeDesign` (sem `locked` e `name`) com `fonts`; `title`/`body` do proprio design, `image` e `icon` nulos; `PopupPlanItem.design = "free"` so nos Livres. Cache da lista no ar: chave `["communications-live-popups", "design2"]`.
- **Arquivos**: o design guarda so caminhos (`assets[].path`): imagens em `content-assets/communications/free/<24 hex>.webp` (novas, por `uploadPopupFreeImage`) ou `communications/images/` (a do aviso); video em `communication-popup-video/videos/<uuid>.<mp4|webm>`. O endereco e montado na hora pela origem conferida do Supabase. Arquivo novo e conferido pelos bytes ao salvar (e as medidas da imagem sao as do servidor). Sem bucket novo.
- **Fontes**: `fonts` na raiz, como no Personalizado (a fonte "em uso" continua achada por `popup_design @> { fonts: [id] }`).
- **Auditoria**: `popup_design: "free" | "custom" | "default"` e `communication.free_image_uploaded` (`{ height, size_bytes, width }`).
- **Contorno e marca-texto** (L6b, 26/10/2026; `docs/27` §9.3 e §13.11.2): `textStyle.stroke` (`{ color, width }`, espessura de 1 a 8) no estilo do texto e no estilo da parte, e `style.mark` (`{ color, padding?, radius? }`, respiro e cantos de 0 a 24) so nas partes do Titulo e do Texto. Chaves opcionais com `version: 1`, sem migracao e sem coluna nova: a forma canonica tira os padroes (o respiro `[2, 6]`, os cantos 4 e o contorno da parte igual ao do elemento), entao um design sem elas e gravado igual, byte a byte, e a estimativa do jsonb ja conta as chaves no teto de 30.000. Nada em `devices.mobile`. O schema recusa o contorno com a letra em degrade.
- **Cores ao passar o mouse** (L6c, 26/10/2026; `docs/27` §9.3 e §13.11.3): `hover` no Botao (`{ fill?, color?, borderColor? }`, o fundo so cor ou degrade) e nos Links (`{ color? }`). Chave opcional com `version: 1`, sem migracao e sem coluna nova: a forma canonica tira o objeto vazio (com as cores em minusculas e a pintura canonica no fundo), entao um design sem ela e gravado igual, byte a byte, e a estimativa do jsonb ja conta a chave no teto de 30.000. Nada em `devices.mobile`. O schema recusa a cor do texto ao passar o mouse com a letra em degrade.
- **Deploy**: nenhuma migracao; so o app. Voltar o deploy depois do PR do celular separado (L3) deixa invalidos os designs salvos com `devices` ate o deploy novo voltar (`docs/27` §9.1); o mesmo vale para as chaves do L6 (o contorno e o marca-texto desde o L6b, as cores ao passar o mouse desde o L6c): a nota "Antes de voltar para uma imagem anterior ao L6 do Livre" fica no `docs/20` §9.

### Limpeza dos arquivos sem uso (migracao `202610240001`, 23/10/2026)

Produto em `docs/22` §4.6 (Retencao). Video, imagem, audio e fonte da Comunicacao que nada mais usa saem do Storage 30 dias depois de ficarem sem uso. Arquivo novo (as `202610200001` ... `202610230001` nao mudam). Uma secao aditiva e idempotente, pelo MCP: sem `drop`, `delete` nem funcao; nada para o SQL Editor.

**communication_media_orphans** (nova; os arquivos sem uso e desde quando):

| Coluna | Tipo | Regra |
|---|---|---|
| `bucket` | text | `communication-popup-video`, `communication-fonts`, `communication-audio` ou `content-assets` (neste, so caminhos `communications/%`: o check `communication_media_orphans_content_assets` nunca deixa a tabela citar uma capa) |
| `path` | text | 1 a 512 caracteres, sem `/` no comeco nem `..` |
| `first_orphan_at` | timestamptz | primeira rodada em que o arquivo foi visto sem uso (padrao `now()`) |
| `claimed_at` | timestamptz | reserva da rodada que esta apagando o arquivo (null = livre); a linha so sai depois da remocao no Storage, e o envio do mesmo arquivo espera; com 15 min ou mais, esquecida e solta |

Chave `(bucket, path)`; indice em `first_orphan_at` (os vencidos saem pelos mais antigos). RLS ligado e **sem politica**; `revoke all` de `anon`/`authenticated`; so `service_role`. Quem escreve e o job `comunicacao-limpeza-de-arquivos` do tick (uma vez por dia, 06:53 UTC): marca o que ficou sem uso, apaga a linha (livre) do que voltou a ser usado ou sumiu do Storage, e apaga do Storage (pela API, nunca por SQL) o que esta marcado ha 30 dias ou mais, ate 500 por rodada: reserva (`claimed_at`, so na marca vencida e livre), remove e so entao tira a linha; falha solta a reserva. O envio do mesmo audio, imagem ou fonte (nome pelo conteudo) confere a marca antes de enviar: a livre sai, a reservada faz o envio esperar a remocao terminar (`docs/22` §4.6). "Em uso" (`src/server/communications/media-refs.ts`): `image_url`, `audio_url` e o design (Personalizado: video e imagem do fundo do cartao; Livre: `assets[].path`) de todo aviso, pop-up e passo de fluxo nao excluido; toda fonte da biblioteca e a excluida que um aviso nao excluido ainda cita em `fonts`; modelos (o gancho `loadTemplateMediaUse`, vazio ate os Modelos existirem). Notificacao nao guarda arquivo (a de aviso conta pelo aviso). As contagens de cada rodada ficam em `job_runs.metadata.media_cleanup` (so numeros).

**Deploy**: antes do deploy que traz o job (sem a tabela, o job registra "migracao pendente" e termina sem erro; o tick continua verde).

### Modelos da Comunicacao (migracao `202610250001`, 25/10/2026)

Produto em `docs/28`. A equipe guarda a configuracao de uma notificacao, de um pop-up ou so do design (Personalizado ou Livre) para comecar avisos novos. Arquivo novo (as `202610200001` ... `202610240001` nao mudam; o teste de guarda `comunicacao-modelos.guard` confere o texto e os hashes das antigas). Uma secao aditiva e idempotente, pelo MCP: sem `drop`, `delete` nem funcao nova; o unico gatilho usa a funcao que ja existe `public.set_updated_at()`, criado dentro de `do $$ ... if not exists`; nada para o SQL Editor. O texto `popup_design` nunca aparece nela (guarda do Livre).

**communication_templates** (nova):

| Coluna | Tipo | Regra |
|---|---|---|
| `id` | uuid | chave (`gen_random_uuid()`) |
| `kind` | text | `inbox` (Notificacao), `popup` (Pop-up) ou `design` (so o design); nao muda depois de criado |
| `design_mode` | text | `custom` ou `free`; nulo na notificacao e no pop-up Padrão; obrigatorio no `design` (check `communication_templates_design_mode`) |
| `name` | text | 1 a 80 caracteres sem espacos nas pontas (o app apara); nao precisa ser unico; nunca vai para a auditoria |
| `payload` | jsonb | versao 1, formato e limites em `src/server/communications/template-model.ts`; check `communication_templates_payload_v1`: objeto, `version` numerica (com `coalesce`), `kind` igual a coluna e `pg_column_size <= 1048576` (o app para em 768 KB pela estimativa por cima, `docs/28` D14) |
| `created_by`, `updated_by`, `deleted_by` | uuid | `auth.users`, `on delete set null` (toda linha semeada por teste leva uma conta `@bunker707.test`) |
| `created_at`, `updated_at` | timestamptz | `updated_at` pelo gatilho `set_communication_templates_updated_at` (a versao do editor: 409 "mudou em outra tela") |
| `deleted_at` | timestamptz | excluir = `deleted_at` (some da lista e dos seletores; o arquivo sem outro uso sai pela limpeza 30 dias depois) |

Indices: `updated_at desc` e `(kind, design_mode, updated_at desc)`, os dois onde `deleted_at is null`. RLS ligado e **sem politica**; `revoke all` de `anon`/`authenticated`; `grant select, insert, update, delete` so ao `service_role`. O aluno nunca le (nenhuma rota do aluno nem `/api` importa os modulos de modelo; guarda). Limite de 200 modelos nao excluidos, conferido pelo app antes de gravar (duas gravacoes ao mesmo tempo podem passar de 200 por um; nada quebra). Nunca vao para o payload: data e hora de envio, janela do pop-up, "ate uma data", fim marcado da enquete, situacao, aprovacao, "mostrar de novo", ids de aviso ou de fluxo, numeros e versao de linha (`docs/28` §2.6). O payload e lido parte por parte (parte invalida volta ao padrao com uma nota no editor); a limpeza le o jsonb cru.

**Arquivos**: o modelo segura o video, as imagens, o audio e as fontes que cita (`templateMediaUse` em `media-refs.ts`, lido por `loadTemplateMediaUse` no job da limpeza); excluir uma fonte citada por modelo nao excluido e recusado (409). O fim do envio do video so apaga o recusado recente que nenhum aviso ou modelo cita; o salvar nunca apaga (`docs/28` D16).

**Auditoria**: `communication.template_saved`, `.template_renamed`, `.template_duplicated`, `.template_deleted` (`entity_type: "communication_template"`) e `communication.template_used` (`entity_type: "campaign"`), so com ids encontrados no banco, codigos e contagens.

**Deploy**: **antes** do merge na `dev` (`docs/28` §11 passo 1). Sem a tabela, a aba Modelos mostra "migracao pendente", o "Novo aviso" continua um link e a limpeza segue sem modelos (so a tabela ausente vale como "nenhum modelo"). A migracao sozinha nao atrapalha o app de antes.

### Comunicacao v3b-2 (migracao `202610260001`, 23/10/2026)

Produto em `docs/29`. Hora marcada ao vivo, momentos "No primeiro acesso" (`first_login`) e "Ao concluir um curso" (`course_completed`), relatorio do pop-up e players de fora. Arquivo novo (as migracoes ate a `202610250001` nao mudam; o teste de guarda `comunicacao-v3b2.guard` confere os hashes e fixa o sha256 da nova, `44566be5...f3b76ae8`). Cinco secoes aditivas e idempotentes, todas pelo MCP, uma por chamada e na ordem; a 5 sozinha (se o MCP travar no `alter policy`, pelo SQL Editor). Sem `drop`, `delete`, gatilho nem `create policy`; constraint dentro de `if not exists`; o texto da coluna do design nunca aparece (guarda do Livre).

**campaigns**: `popup_access_products text[] not null default {}`: no momento "No primeiro acesso", os produtos (ids de `content_items`) cujo acesso ganho depois do comeco do pop-up conta como primeiro acesso; o acesso a plataforma inteira vale para todos; vazio = "A primeira vez na area". Check `campaigns_popup_access_v3b2`: `communication_popup_products_ok(popup_access_products)` e lista nao vazia so com `kind = 'popup'` e `popup_trigger = 'first_login'` (notificacao, passo de fluxo e os outros momentos sempre vazios). Quem e "aluno novo" e decidido pelo app no recalculo do segmento (`dispatch.ts`), nunca no banco. O comentario de `popup_trigger` passa a descrever os quatro momentos (`first_login` e `course_completed` ja passavam no check da `202610220003`; `course_completed` so com paginas de aula pelo `campaigns_popup_pages_v3b`). `CAMPAIGN_COLUMNS` le a coluna nova; a lista no ar (`LIVE_POPUP_COLUMNS`) nao.

**campaign_deliveries**: `first_access_at timestamptz` (nulo): o recalculo do "No primeiro acesso" grava quando habilitou a linha por o aluno ser candidato. So a linha marcada continua elegivel depois de o aluno entrar na area (enquanto estiver no segmento e, com produtos, com acesso aberto a um deles ou a plataforma); uma linha habilitada por um app sem esta regra (que le `first_login` como `page_load`) sai no recalculo seguinte. Nulo nos outros momentos e nas notificacoes; o `upsert` do app de antes nao toca a coluna.

**student_events**: indice parcial `student_events_campaign_idx` em `(entity_id, event_type) where entity_type = 'campaign'` (1,95 MB para 264 mil linhas de avisos em 2,66 milhoes, medido; nao e `concurrently`: enquanto monta, as escritas na tabela esperam, ~2,3 s para 2,66 a 3,3 milhoes de linhas; conte as linhas antes). A politica `Students can create own events` (da `202606150003`) muda so a condicao, por `alter policy`: `with check (auth.uid() = user_id and coalesce(entity_type, '') <> 'campaign')`. O navegador so grava `entity_type: "auth"`; as funcoes que gravam no banco sao `security definer`; as rotas gravam com a service role.

**Funcoes** (so `service_role`, revogadas de `public`/`anon`/`authenticated`, assinatura exata conferida na guarda):

- `communication_popup_products_ok(p_products text[]) returns boolean` (`immutable`, `search_path = pg_catalog`): ate 20, sem nulo, cada id em `^[A-Za-z0-9_-]{1,240}$` (o mesmo texto de `POPUP_PRODUCT_ID`), conferido um por um com `unnest` (um `array_to_string` aceitaria `{''}` e `{'a,b'}`);
- `communication_popup_report(p_campaign_id uuid) returns table (metric text, item text, total bigint, students bigint)` (`stable`, `security invoker`, `search_path = pg_catalog, public`): os numeros do relatorio de um pop-up. Linhas `opened`, `opened_kind` (`home`, `purchases`, `saved`, `materials`, `journey`, `continue`, `profile`, `support`, `content`, `lesson`, `other`), `opened_product` (por id), `opened_trigger` (os quatro momentos e `other`), `outcome` (`clicked`, `dismissed`, `snoozed`, `closed_x`, `closed_outside`, `closed_esc`, `closed_page`, `closed_unknown`), `outcomes`, `times` (`1`, `2`, `3-5`, `6-10`, `11+`), `viewers`, `max`, `median`. Conta so aluno com linha vista (`impressions > 0`), nunca a equipe de hoje (`admin_roles`) e nunca mais vezes do que a linha diz (`least(n, impressions)` por aluno e item); pagina, momento e jeito conferidos com as listas do app (`POPUP_PAGE_KEY`, `POPUP_TRIGGERS`, `POPUP_CLOSE_VIAS`; o resto vira `other`/`closed_unknown`; sem pagina = `home`, sem momento = `page_load`). Uma leitura do historico pelo indice parcial e uma passada por aluno, **sem juntar tabelas grandes** (a linha por aluno entra no mesmo agrupamento por `union all`); medida em `docs/29` §7.2.

RLS de `campaigns` e `campaign_deliveries` como estava; nenhuma tabela nova. Eventos: nenhum novo; `message_impressed.trigger` pode ser `first_login` ou `course_completed`. `prune_communication_history` e as outras RPCs nao mudam.

**Deploy**: **antes** do merge na `dev` (`docs/29` §10; `docs/21` §9.5); na Hetzner o `deploy-membros` aplica antes de trocar o app. Sem ela, `CAMPAIGN_COLUMNS` quebra o admin de avisos e o job `comunicacao` do tick (como na v3b-1). A migracao sozinha nao atrapalha o app de antes. **Nao publicar nem editar "No primeiro acesso" ou "Ao concluir um curso" enquanto o app do ambiente rodar a versao de antes** (`docs/29` R1).

### Webinarios v1 (migracao `202610280001`, 28/10/2026)

Fase 1 dos webinarios (`docs/30` §4): `webinars` (a peca editada no admin: tipo `live`/`simulated`, titulo, capa, apresentador, acesso `everyone`/`product`/`audience`/`either` com `product_id` e `audience` jsonb no formato das campanhas, Garantir vaga com `capacity`, lembretes e textos, o que avisar na pagina inicial, `scheduled_at` e `duration_minutes`, `allow_student_camera`, `quality` e `room_settings` jsonb, `auto_record`, `replay_lesson_target`, prazos de guarda, `published_at`/`cancelled_at`), `webinar_sessions` (cada hora marcada: `live`, `simulated` ou `replay`, com `status`, `recording_anchor_at`, `chat_mode` e `chat_slow_mode_seconds`), `webinar_presenters` (co-apresentadores e Equipe da sala, chave `(webinar_id, user_id)`), `webinar_recordings` (o video da Bunny de uma sessao) e `webinar_registrations` (a vaga garantida por aluno e sessao, com as marcas de cada lembrete e o `calendar_token`). Todas sem politica para `authenticated` (so service_role). A mesma migracao poe o kind `webinar` em `notifications` (D27 do `docs/30`), altera a politica de insert de `student_events` para recusar `entity_type = 'webinar'`, cria o indice parcial `student_events_webinar_idx` e a funcao `webinar_report(p_session_id)` (so vagas ate a fase 2).

### Webinarios v2 (migracao `202610290001`, 29/10/2026)

Fase 2 dos webinarios, a Live gravada (`docs/30` §4.2 a §4.6, D29 a D32), tudo so do `service_role` (RLS ligada, revoke de `anon` e `authenticated`; o aluno so pelas rotas `/api/webinars/[id]/...`): `webinar_chat_consents` (o aceite do chat, uma linha por aluno: `consent_version`, `display_mode`, `nickname`, `consented_at`, `revoked_at`; desde 10/11/2026, `docs/30` D64, o app so grava `display_mode = 'first_name_initial'` e `nickname` nulo, e uma linha antiga com `nickname` ou `anonymous` conta como sem aceite); `webinar_recording_transcripts` (uma por gravacao: `cues` jsonb no formato de `lesson_transcripts`, `checksum`); `webinar_chat_script_items` (o roteiro: `trigger_kind` at_offset/on_phrase/manual, `offset_ms`, `phrase` + `phrase_delay_ms`, `resolved_offset_ms`, persona, `status`); `webinar_chat_messages` (`webinar_id`, `session_id`, `offset_ms` em relacao ao zero do video da sessao, `role`, `source` original/audience/team/scripted/ai, `master` = a linha mestre que as sessoes gravadas repetem, `approved`, `pinned_at`, exclusao com `deleted_reason` student/team/consent_revoked; unico `(session_id, script_item_id)`); `webinar_reactions`; `webinar_polls` (modelo sem sessao e copia lancada com `template_poll_id`, `results_shared_at`), `webinar_poll_options`, `webinar_poll_answers` (unico `(poll_id, user_id)`); `webinar_questions` + `webinar_question_votes` (pk `(question_id, user_id)`); `webinar_presence_samples` (pk `(session_id, user_id, bucket)`, balde de 30 s, sem id) e `webinar_attendance` (o resumo por aluno feito no fim). Em `webinar_sessions`: `show_live_badge`, `simulation_decided_by/at`, `simulation_ack_text` (a frase do CDC, `docs/30` §8.6), `presence_curve` (congelada no fim), `script_fired_at`, `pinned_message_id`; em `webinar_recordings`: `purge_due_at`.

Funcoes (todas so `service_role`): `webinar_chat_window(sessao, de, ate, aluno)` (a janela do chat em ms: as linhas da sessao, as pendentes so do proprio aluno, mais a linha mestre da sessao de origem deslocada pela `anchor_offset_ms` da gravacao na leitura); `webinar_open_session(sessao, agora)` (status `live`, `started_at` = hora marcada na gravada, solta o roteiro pronto como mensagens `scripted` uma vez); `webinar_close_session(sessao, agora)` (resume as amostras em `webinar_attendance`, congela `presence_curve` e encerra; pode rodar de novo); `webinar_report(sessao)` (o corpo completo, mesma assinatura da v1: vagas, presenca, quedas, chat, mais quentes, reacoes, perguntas, enquetes, replay e roteiro; so alunos; le a curva congelada quando a sessao encerrou); `webinar_attendees(sessao)` (a lista por aluno, base do CSV); `prune_webinar_history()` as 06:47 UTC (amostras 90 dias depois do fim; chat, reacoes, perguntas e respostas por `chat_retention_days`, menos a linha mestre, que so sai de webinario arquivado ou excluido; a gravacao marcada em `purge_due_at` por `recording_retention_days`). Guarda: `tests/webinarios-v2.guard.test.mjs`.

### Webinarios v3 (migracao `202610290002`, 29/10/2026)

Fase 3 dos webinarios, a sala ao vivo (`docs/30` §4.1, §4.2, §5.3, §6.5 e §6.7; decisoes D33 a D39), aditiva e idempotente, em seis secoes pelo MCP, sem `drop`, `delete` nem politica; tudo so do `service_role` (RLS ligada, revoke de `anon` e `authenticated`; o aluno so pelas rotas `/api/webinars/[id]/...`):

- `webinar_sessions` ganha `room_name` (a sala do Jitsi proprio, `w-<webinario>-<16 letras>`, check do formato e indice unico parcial; gerada ao publicar ou ao abrir a sala, vai so dentro do token), `recorder_status` (`none` / `preparing` / `ready` / `recording` / `uploading` / `uploaded` / `upload_failed` / `unavailable` / `gone`, padrao `none`), `recorder_requested_at` (o pedido da maquina do gravador), `recorder_release_requested_at` (o pedido de devolucao; o job repete a cada 2 h sem `gone`), `recorder_alerted_at` (o aviso de 6 h ja saiu), `recording_requested_at` (o "Gravar" na fila enquanto a maquina prepara) e `room_locked` (sala trancada); o check `webinar_sessions_live_only_v3` deixa sala, gravador e tranca so na sessao `live`; indice `(recorder_status, scheduled_at) where kind = 'live'` para o job das gravacoes;
- `webinar_recordings` ganha `checked_at` (a ultima consulta do job a Bunny) e `purged_at` (apagada na Bunny pela retencao), com os indices parciais da codificacao (`status = 'processing'`) e da retencao (`purge_due_at` vencido e ainda nao apagada);
- `webinar_session_bans`: quem foi removido da sala (`kicked`, ate o fim da sessao) ou silenciado no chat (`muted`, com `until_at` de 5 / 15 / 60 min ou nulo = ate o fim; so o `muted` tem hora, check `webinar_session_bans_until_v3`), com `by_user_id` e `reason` (ate 200); chave `(session_id, user_id, kind)`, indices `(user_id)` e `(session_id, kind)`;
- `webinar_user_bans`: banido de todos os webinarios ate a equipe desfazer (desfazer apaga a linha); uma linha por aluno (`user_id` pk), com a sessao em que aconteceu (`on delete set null`), `by_user_id` e `reason`;
- `webinar_recording_events`: cada chamada do webhook do gravador (`POST /api/webhooks/recorder`), bruta e idempotente: `session_id` (nulo quando a sessao nao existe: o pedido fica como `ignored`), `state` (`ready` / `recording` / `uploaded` / `upload_failed` / `unavailable` / `gone`), `room`, `file_name`, `payload` jsonb ate 64 KB, `signature_valid`, `processing_status` (`pending` / `processed` / `ignored` / `failed`), `received_at`, `processed_at`, `error_message`; unico `(session_id, state, coalesce(file_name, '')) where session_id is not null`;
- `webinar_mark_recording_anchor(p_session_id uuid, p_now timestamptz)` -> jsonb `{ changed, anchor, rebased, recorderStatus, reason }`: grava `recording_anchor_at` uma vez (`FOR UPDATE`; de novo: `reason = 'already'`; sessao que nao e `live` na espera ou no ar: `'not_live'`; inexistente: erro `P0002`), poe o gravador em `recording`, zera `recording_requested_at` e recalcula pela ancora o `offset_ms` do chat, das reacoes, das perguntas e das respostas e o `open_offset_ms` das enquetes da sessao (o que veio antes fica negativo). A presenca nao muda (conta desde `started_at`). `security invoker`, so `service_role`.

Guarda: `tests/webinarios-v3.guard.test.mjs` (o hash do arquivo, o texto das migracoes anteriores, as secoes, as tabelas so do service_role e os checks iguais as listas do app). Aplicar na nuvem de teste antes do merge (`docs/21` §9.8, com a `202610290003` logo depois). O app novo le as colunas novas em toda leitura de sessao: sem a migracao, as paginas de webinario mostram o aviso de migracao pendente.

### Webinarios v4 (migrações `202610300002` a `202610300007`, 29/10/2026; renumeradas em 30/10/2026)

Fase 4 dos webinários (`docs/30` §4.1 a §4.7, decisões D43 a D59): os painéis, a Oferta A/B/C/D com a conversão, o follow-up, a Simulação completa, o Assistente de IA com os atendentes, o "Começa quando você entra" e a tradução. Seis migrações, uma por parte e a dos ajustes da revisão, depois da `202610300001` (Quem pode por regras) e sem buraco, aplicadas nesta ordem na nuvem de teste antes do merge (`docs/21` §9.10, 30/10/2026; na produção, nenhuma ainda): `202610300002` (4a), `202610300003` (4b), `202610300004` (4c), `202610300005` (4e), `202610300006` (4f) e `202610300007` (ajustes); a 4d, Sala Live vertical, não tem dado novo nem migração. Todas aditivas e idempotentes, em seções numeradas pelo MCP, sem `drop`, `delete` nem política; tabelas novas só do `service_role` (RLS ligada, revoke de `anon` e `authenticated`; o aluno só pelas rotas `/api/webinars/...`), com `set_updated_at` onde há `updated_at`. O app novo exige a `202610300005` em toda leitura de sessão (lê `webinar_sessions.jit`), e o aviso geral (`WEBINARS_MIGRATION`) aponta a mais nova, a `202610300007`, que a inclui; cada parte tem a própria constante em `src/server/webinars/db.ts` para o aviso de migração pendente.

- **4a, `202610300002_webinars_v4a_paineis`**: o índice `webinar_sessions_kind_scheduled_idx (kind, scheduled_at)` e a função `webinar_panel(p_kind text, p_start timestamptz, p_end timestamptz, p_session_ids uuid[] default null)` (`p_kind` = `live`, `simulated` ou `all`; devolve `session_id`, `metric`, `item`, `total` e `students` por sessão do período, mais as linhas do período inteiro com os únicos, para os painéis "Lives ao vivo" e "Lives gravadas"), `security invoker`, só `service_role`. Três seções. Guarda: `tests/webinarios-v4a.guard.test.mjs`.
- **4b, `202610300003_webinars_v4b_ofertas`**:
  - `webhook_events` ganha `amount_cents` (bigint, check `webhook_events_amount_cents_v4`: nulo ou de 0 a 100 bilhões) e `currency` (check `webhook_events_currency_v4`: três letras maiúsculas): o valor da venda lido pelo adaptador da plataforma (Hotmart `data.purchase.price`, Ticto), gravado junto do evento; nunca decide acesso (`process-sale.ts` não lê) e a situação que não muda acesso fica sem o valor;
  - `webinar_offers`: a Oferta do webinário (`webinar_id` em cascata, `product_id` da escola que a venda libera, `title`, `trigger_kind` `at_offset` / `manual` / `never`, `show_at_offset_ms` obrigatório no `at_offset`, `visible_minutes` 1 a 600 ou nulo = até o fim, `deadline_minutes` 1 a 1440, `attribution_days` 1 a 30 com padrão 7, `status` `draft` / `active` / `archived`, `created_by`); índice único `webinar_offers_one_active_idx (webinar_id) where status <> 'archived'` (uma Oferta não arquivada por webinário);
  - `webinar_offer_variants`: A, B, C e D (`label` único por oferta, `enabled`, `headline` até 120, `badge`, `price_from_label`, `price_label`, `coupon`, `checkout_url` e `image_url` só `https://`, `weight` 1 a 100);
  - `webinar_offer_displays`: o que cada sessão mostrou de verdade (único `(session_id, offer_id)`; `show_offset_ms` / `hide_offset_ms` no relógio do vídeo, `shown_at`, `hidden_at`, `deadline_at`, `shown_by`, `hidden_by` e o `snapshot` das variantes até 16 KB);
  - `webinar_offer_clicks`: o clique do aluno (`variant_id` / `variant_label`, `session_id`, `user_id` em cascata, `offset_ms`, `click_token` único de 16 a 64 caracteres que vai no link como `?b7=`, `clicked_at`) e a conversão (`converted_sale_grant_id` -> `sale_grants` set null, `converted_at`; único `(offer_id, converted_sale_grant_id)`: uma venda conta para um clique só);
  - `webinar_sessions` ganha `simulated_count_rule`, `simulated_joins`, `simulated_sale_notices` (jsonb, zod no salvar e no ler), `simulation_summary` (congelado no fim pelo job `webinar-simulation-summaries`) e `simulation_seed` (inteiro sorteado ao criar a linha); checks `webinar_sessions_simulation_not_live_v4` (a sessão `live` nunca tem regra simulada; desde a `202611100002` trocado pelo `webinar_sessions_simulation_live_v7`, abaixo) e `webinar_sessions_simulation_shape_v4`;
  - funções (só `service_role`): `webinar_offer_variant(user, oferta)` (md5 de aluno e oferta, os 8 primeiros hexadecimais módulo a soma dos pesos ligados, na ordem A a D; o app repete a conta em `offerVariantFor`), `webinar_offer_conversions(p_now, p_limit)` (o job `webinar-offer-conversions`: liga cada venda de `sale_grants` ao último clique do mesmo aluno no mesmo produto antes dela e dentro de `attribution_days`, só cliques dos últimos 31 dias; devolve quantas ligou) e `webinar_follow_up_facts(uuid[])` (por aluno e webinário: garantiu vaga, compareceu, viu o replay, viu a oferta, saiu antes dela, clicou, comprou; sem a equipe e sem a Simulação; base das ações do follow-up da regra Participação em lives dos segmentos, `docs/22` §3, que tira daqui só viu o replay, viu a oferta, saiu antes, clicou e comprou: vaga e presença vêm de `communication_webinar_facts`); `webinar_report` e `webinar_panel` recriadas com o corpo de antes mais as linhas `offer*` (reais) e o bloco `sim_*` separado.
  - Nove seções. Guarda: `tests/webinarios-v4b.guard.test.mjs`.
- **4c, `202610300004_webinars_v4c_assistente`**: `webinars.assistant_settings` (jsonb, check `webinars_assistant_settings_v4`) e `webinar_sessions.assistant_reply_all`; `webinar_assistant_knowledge` (as perguntas e respostas cadastradas por webinário, `position`); `webinar_attendants` (quem atende na sessão, pk `(session_id, user_id)`, `status` `online` / `away`, `last_seen_at`); `webinar_ai_requests` (um pedido ao Assistente por alvo, único `(target_kind, target_id)`; `status` `pending` / `answered` / `skipped` / `failed`, `skip_reason`, `reply_message_id`, `provider`, `model`, `error_code`; `webinar_id`, `session_id` e `user_id` em cascata); em `webinar_questions`: `assigned_to`, `assigned_at`, `answer_source` (check `webinar_questions_answer_source_v4`) e `handoff_requested_at`; em `webinar_chat_messages`: `assigned_to`, `assigned_at`, `handoff_requested_at`, `edited_at` e `edited_by`; os índices da fila das perguntas; `webinar_report` recriada com as linhas `ai / replies`, `ai / avg_seconds`, `ai / edited`, `ai / deleted` e `ai / handoffs`. Sete seções. Guarda: `tests/webinarios-v4c.guard.test.mjs`.
- **4e, `202610300005_webinars_v4e_just_in_time`**: `webinars.jit_settings` (jsonb com zod no salvar e no ler: ligado, uma sessão a cada 15 / 30 / 60 min, a janela de horas de São Paulo, a Entrada atrasada e a Simulação copiada; check `webinars_jit_settings_v4`: objeto de até 64 KB); `webinar_sessions.jit` (check `webinar_sessions_jit_simulated_v4`: só em sessão `simulated`; índice único `webinar_sessions_jit_slot_idx (webinar_id, scheduled_at) where jit`, uma sessão por horário); `webinar_chat_window` recriada (o corpo da `202610290001`) com a turma do dia nas sessões `jit` (as linhas `audience` aprovadas das outras sessões `jit` do mesmo webinário no mesmo dia de São Paulo, pelo offset). Quatro seções. Guarda: `tests/webinarios-v4e.guard.test.mjs`.
- **4f, `202610300006_webinars_v4f_traducao`**: `webinar_viewer_prefs` (uma linha por aluno, `chat_language` `pt` / `en` / `es` ou nulo = como foi escrito; em cascata com a conta); `webinar_text_translations` (pk `(source_hash, language)`, `source_hash` = sha256 do texto normalizado, `source_language` `pt` / `en` / `es` / `other`, `body` até 2000, `provider`; sem autor nem mensagem: a mesma frase traduz uma vez para todas as sessões); `webinar_chat_messages.language` (check `webinar_chat_messages_language_v4`: o idioma em que a mensagem foi escrita, quando se sabe). Três seções. Guarda: `tests/webinarios-v4f.guard.test.mjs`.

- **Ajustes da revisão, `202610300007_webinars_v4_ajustes`** (as cinco acima não mudam): `webinar_offer_seen` (pk `(session_id, offer_id, user_id)`, `variant_label` A a D ou nulo; quem esteve na janela da Oferta, congelado no fim pela `webinar_close_session`, recriada com o corpo da `202610290001` inteiro; as sessões já encerradas ganham o congelado pelas amostras que ainda existiam); `webinar_offer_conversions` (o último clique entre todos da janela; venda `refund` / `chargeback` não converte); `webinar_follow_up_facts`, `webinar_report` e `webinar_panel` recriadas ("Viram a oferta" pelo congelado na sessão encerrada; compras, compradores e receita sem a venda reembolsada ou com chargeback; "ai / handoffs" contado uma vez quando a mensagem e a pergunta ligada têm a marca). Seis seções. Guarda: `tests/webinarios-v4-ajustes.guard.test.mjs`.

Cada migração traz no cabeçalho as consultas de conferência (colunas, tabelas, funções e `has_function_privilege('authenticated', …)` falso), repetidas em `docs/21` §9.10.

### Webinários v7, Na tela (migração `202611100002`, 10/11/2026)

A Na tela (`docs/30` §4.1, §4.2, §4.7 e D65 a D73; `docs/31` §12): o que a equipe põe na frente da turma numa sessão. Aditiva e idempotente; nenhuma coluna da Na tela em tabela que já existe (`SESSION_COLUMNS` não muda: o app de antes continua de pé sem ela); tudo só do `service_role` (RLS ligada, revoke de `anon` e `authenticated`, sem política; o aluno só pelas rotas `/api/webinars/[id]/...`).

- `webinar_screen_items` (**por webinário**): os banners e QR Codes prontos, reusados em todas as sessões. `kind` (`banner` / `qr`), `name` (1 a 60, só a equipe vê), `title` (80; a legenda no QR Code), `body` (200), `button_label` (30), `link_url` (só `https://`, até 500; no QR Code, até 240), a imagem só pelo caminho `webinars/screen/<24 hex>.webp` do bucket `content-assets` (nunca um endereço) com `image_width` e `image_height` (16 a 1.280) e `image_alt` (120), `place` (as nove posições), `size` (`s` / `m` / `l`), `closable`, `created_by`, `archived_at` (arquiva, nunca apaga). Checks `webinar_screen_items_content_v7` (o QR Code só com link; o banner com imagem ou título e o botão só com link), `_image_v7` (a imagem com as medidas e com título ou descrição) e `_center_v7` ("No meio" sem fechar nunca Grande). Índice `(webinar_id, created_at) where archived_at is null`; gatilho `set_updated_at`. O limite de 20 por webinário é do app.
- `webinar_screen_displays` (**por sessão**): cada exibição de um banner, de um QR Code ou da enquete fixada (`kind` `banner` / `qr` / `poll`; `poll_id` só na `poll`, check `_target_v7`), com a cópia congelada do item (`snapshot` jsonb, objeto até 4 KB, versão 1 conferida pelo zod ao gravar e ao ler), `shown_at` / `shown_offset_ms` / `shown_by` e `hidden_at` / `hidden_offset_ms` / `hidden_by` / `hidden_reason` (`team` / `replaced` / `poll_closed`; check `_window_v7`: com o `hidden_at`, nunca antes do `shown_at`, e sempre com o motivo). O índice único parcial `webinar_screen_displays_active_idx (session_id, kind) where hidden_at is null` segura uma exibição de cada tipo na tela por sessão; `(session_id, shown_at)` para o relatório. A mensagem fixada continua em `webinar_sessions.pinned_message_id`.
- `webinar_screen_report(p_session_id uuid)` -> `(display_id, shown, clickers, clicks, closed)`: por exibição, os alunos distintos que viram, clicaram e fecharam e o total de cliques, lidos de `student_events` (`entity_type = 'webinar'`, `entity_id` = a sessão, os três `webinar_screen_*` com `metadata.display_id`), sem quem tem linha em `admin_roles`; usa o índice parcial `student_events_webinar_idx`. Só `service_role`.
- Eventos novos em `student_events` (gravados pelo servidor, pela rota `POST /api/webinars/[id]/screen-events`): `webinar_screen_shown`, `webinar_screen_clicked` e `webinar_screen_closed`, com `metadata { display_id, item_id, kind, form, target, offset_ms }`. A política de inserção do aluno já exclui `entity_type = 'webinar'`.

O mesmo arquivo leva o banco do adendo de 10/11/2026 (a Simulação e o roteiro na Live ao vivo e a foto de quem comenta; `docs/30` D74, `docs/21` §9.13):

- `webinar_sessions`: o check `webinar_sessions_simulation_not_live_v4` sai e entra o `webinar_sessions_simulation_live_v7` (`kind <> 'live' or show_live_badge = false`): a sessão `live` grava o contador, as entradas e os avisos de venda simulados, a decisão com a frase da live e o resumo congelado no **Encerrar live**, mas nunca o selo "Ao vivo" da gravada. Entra `not valid` e é validado na última seção; o único `drop` da migração é o do check antigo, no mesmo bloco.
- `webinar_chat_script_items.persona_avatar_path` (a foto de quem comenta no item do roteiro; check `webinar_chat_script_items_persona_avatar_v7`: nulo ou o caminho `webinars/personas/<24 hex>.webp` do bucket `content-assets`, nunca um endereço) e `webinar_chat_messages.persona_avatar_path` (a cópia na mensagem `scripted` na hora em que entrou; check `webinar_chat_messages_persona_avatar_v7`: nula em toda mensagem que não é `scripted`). As duas colunas ficam fora de `SCRIPT_ITEM_COLUMNS` e `CHAT_MESSAGE_COLUMNS` (lidas à parte em `persona-store.ts`).
- `webinar_open_session(sessao, agora)` recriada com o corpo inteiro da `202610290001`: a mensagem `scripted` leva a foto do item, e a sessão `live` não solta o roteiro ao abrir (`kind <> 'live'`; os itens "Num minuto da live" entram pelo tick de minuto, contados do `started_at`). Sem esta migração, a função de antes soltaria todo o roteiro com minuto da live de uma vez no **Começar para todos**: por isso o app recusa com 409 toda escrita do roteiro da Live ao vivo no banco sem ela (`docs/21` §9.13).

Guarda: `tests/webinarios-v7.guard.test.mjs`. Aplicar na nuvem de teste antes do merge (`docs/21` §9.13, com as consultas de conferência).

## Produto licenciado

### license_state (migracao `202611100003`, 10/11/2026)

Produto em `docs/32` §11.3 e §16. O que a Instalacao sabe sobre a propria licenca, numa linha so. Arquivo novo (as `202606150001` ... `202611010001` nao mudam; a guarda `tests/licenca-guardada.guard.test.mjs` confere o texto e o hash das antigas). Uma secao aditiva e idempotente, pelo MCP: sem `drop`, `delete`, politica nem funcao nova; o unico gatilho usa `public.set_updated_at()`, dentro de `do $$ ... if not exists`. Regras de gravacao em `src/server/licensing/store.ts`; adaptador em `store-db.ts`.

| Coluna | Tipo | Regra |
|---|---|---|
| `id` | smallint | chave, sempre 1 (check `license_state_single_row`) |
| `token` | text | a licenca assinada mais recente aceita (texto `BKL1`, ate 16.384 caracteres); conferida a cada leitura, nunca confiada pelo banco |
| `ever_activated` | boolean | ja teve licenca valida: sem licenca legivel depois disso, e "licenca ilegivel", nunca "nao ativada" |
| `unreadable_since` | timestamptz | primeira rodada do tick em que a licenca guardada nao conferiu; apagada quando volta a conferir |
| `last_seen_at` | timestamptz | a ultima hora vista: so anda pela tarefa do tick, um minuto por rodada; realinhada com a hora do Emissor na conferencia boa; nunca copiada do relogio do servidor |
| `last_check_in_emissor_at`, `last_check_in_local_at` | timestamptz | a ultima conferencia boa: a hora assinada pelo Emissor e o relogio do servidor naquele momento, as duas ou nenhuma (check `license_state_last_check_in_pair`) |
| `host_mismatch_since` | timestamptz | primeira rodada em que o endereco configurado (`NEXT_PUBLIC_SITE_URL`) divergiu do da licenca; apagada quando volta a bater |
| `newest_issued_at` | timestamptz | a emissao da licenca mais nova ja aceita: so sobe; licenca mais antiga que ela nao vale |
| `installation_id` | text | o identificador da Instalacao no Emissor (1 a 64 caracteres) |
| `installation_secret` | text | o segredo da Instalacao (1 a 512); so o servidor le; nunca vai para log, tela ou resposta |
| `check_in_sequence` | text | o numero da ultima conferencia, apresentado na seguinte (1 a 128) |
| `check_in_attempted_at` | timestamptz | quando a ultima tentativa de conferencia comecou (relogio do servidor) |
| `check_in_result` | text | `ok`, `em_andamento` (reservada por uma rodada do tick) ou o codigo da falha (`^[a-z_]{1,40}$`) |
| `check_in_requested_at` | timestamptz | conferencia pedida para ja (licenca guardada que nao confere; depois, o Verificar agora); apagada pela tentativa que a atende |
| `version` | integer | versao da linha: toda gravacao do app confere a lida e soma 1 (`>= 0`) |
| `created_at`, `updated_at` | timestamptz | `updated_at` pelo gatilho `set_license_state_updated_at` |

RLS ligado e **sem politica**; `revoke all` de `anon`/`authenticated`; `grant select, insert, update, delete` so ao `service_role`. Nenhum check proibe data invalida (o `infinity` do Postgres): o app a le como data invalida e nunca libera nada com ela. No modo `off` (a nossa escola, a `dev`, a Vercel e os testes) o app nunca le nem grava esta tabela, e a linha nao existe. Sem dado de aluno; o nome do titular vai dentro da licenca assinada. Teste com banco: `tests/integration/licenca-guardada.test.mjs`.

**Deploy**: a migracao sozinha nao muda o app de antes, e o app novo sem ela tambem nao (modo `off`). No produto vendido (modo `enforce`), o instalador aplica todas as migracoes antes de subir.

## Retencao de dados pessoais

Migracao `202610170004_personal_data_retention.sql` (17/10/2026). Regras em `docs/06-seguranca-operacao.md`, secao LGPD; teste `tests/integration/retencao-de-dados-pessoais.test.mjs`.

`public.prune_personal_data()` (security definer, `search_path` fixo; so `service_role` executa, `anon`/`authenticated` recebem `permission denied`) roda todo dia as 06:23 UTC pelo agendamento `bunker707-personal-data-prune` e devolve quantas linhas mudou em cada tabela:

| Tabela | Quando | O que sai | O que fica |
|---|---|---|---|
| `webhook_events` | 12 meses depois de `received_at` | `payload` (vira `{}`), `buyer_email`, `error_message` | provider, `external_event_id` (idempotencia), `transaction_id` e tipo (reembolso antigo segue barrando a compra reenviada), resultado, motivo, alvo, `user_id`, datas; `anonymized_at` marcado |
| `email_outbox` | 90 dias depois de `created_at` se `sent`; 180 dias nos demais status (falha, bounce, reclamacao e o que ainda estava na fila, que vira `failed` com o motivo) | `to_email`, `html`, `text`, `last_error` | `kind`, `user_id`, `subject`, `idempotency_key`, `status`, datas, `metadata`; `anonymized_at` marcado |
| `email_webhook_events` | 90 dias depois de `received_at` | a linha inteira | nada (entrega, bounce e motivo ja estao em `email_outbox`) |

Fora da rotina de proposito: `sale_grants` (migracao `202610170008`) so guarda ids (transacao, codigo da assinatura, aluno, acesso, produto) e datas, sem dado pessoal; sai junto com a conta (`on delete cascade`). Idempotente: linha com `anonymized_at` nao e tocada de novo. Checks no banco garantem a coerencia (`webhook_events_anonymized_consistent`; `email_outbox_anonymized_consistent`: `to_email` e `html` so sao nulos em linha anonimizada). A exclusao da conta anula `user_id` nas duas tabelas (`on delete set null`), e "Excluir aluno" ja anonimiza na hora as vendas do aluno (`anonymizeWebhookEventsFor`); prazos novos sao mudanca de migracao, com o teste ajustado.

A Comunicacao (migracao `202610200001`) tem rotina propria, `public.prune_communication_history()` as 06:41 UTC: notificacoes e estados de pop-up saem inteiros depois de 24 meses, menos os de pop-up ainda no ar ou pausado (secao Comunicacao, Retencao e exclusao). Elas so guardam ids, datas e, nas notificacoes de comentario, o trecho da resposta que ja esta na aula. Desde a `202610200002` a mesma rotina apaga tarefas e passagens antigas de fluxos e visitas de pagina (secao Comunicacao v2).

## Suporte

### support_tickets

- id;
- user_id;
- subject;
- message;
- status: open, pending, closed;
- category;
- created_at;
- updated_at.

## Fase futura

Comunidade:

- communities;
- community_categories;
- community_topics;
- community_posts;
- community_reactions.

Ranking:

- points_ledger;
- ranking_periods;
- ranking_snapshots.

IA:

- experiencia e fontes indexadas da IA Diretor (`platform_guide`);
- ai_feedback;
