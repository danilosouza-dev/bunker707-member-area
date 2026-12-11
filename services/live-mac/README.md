# Live Bunker707 (Mac)

O console das lives numa janela própria, para quem apresenta no Mac (docs/30 D145). É o mesmo site, com a mesma conta e os mesmos dados. A diferença é o microfone: o aplicativo o captura direto do aparelho e tira o ruído sozinho, com o **Isolamento de Som** da Apple (o mesmo motor do "remover ruído de fundo" dos editores de vídeo do Mac), na live e na gravação. No Chrome isso não acontece (docs/30 D144). O passo a passo técnico dessa limpeza está em [LIMPEZA-DO-MICROFONE.md](LIMPEZA-DO-MICROFONE.md).

## Montar

No Mac com Apple Silicon, com o Node 24 e as Command Line Tools do Xcode:

```bash
npm run build
```

Sai `out/Live Bunker707.app` e `out/Live-Bunker707-mac.zip`.

## Instalar e usar

1. Abra o zip e arraste o **Live Bunker707** para Aplicativos.
2. Na primeira vez, clique com o botão direito no aplicativo e escolha **Abrir**. O Mac avisa porque o aplicativo não tem a assinatura paga da Apple.
3. Permita o microfone e a câmera. Para compartilhar a tela, ligue o **Live Bunker707** em Ajustes > Privacidade e Segurança > **Gravação do Áudio do Sistema e da Tela**, e feche e abra o aplicativo. Cada versão montada conta como um aplicativo novo para o Mac: a permissão vale para a versão instalada.
4. Entre com a sua conta e vá ao console da live.
5. Não é preciso escolher nada no ícone do microfone da barra do Mac: a limpeza do ruído é do próprio aplicativo (pede o macOS 13 ou mais novo; o menu **Ver** mostra "Microfone: ruído removido (Isolamento de Som)"). No menu **Ver > Testar o microfone** dá para conferir: em silêncio, abaixo de −70 dB. Em **Ajustes > Som do microfone** ficam o corte do som fraco (de fábrica, Forte) e o atraso do microfone (de fábrica, sem atraso).

Ao compartilhar a tela, o seletor do aplicativo mostra as telas e as janelas e a opção **Compartilhar o som do computador** (o som do Mac, sem o da própria sala).

O microfone é o escolhido nas Configurações da sala (o seletor de microfone). Sem escolha, vale o padrão do Mac (Ajustes > Som > Entrada); cuidado: ligar a câmera pela Cam Link pode tornar o microfone da câmera o padrão. Desde a versão 0.2.12, só o microfone escolhido vai para a live: quando a sala abre outro microfone por alguns segundos (os medidores do menu do microfone, ou a procura de um microfone com som depois de 4 s de silêncio), esse outro vai pelo navegador e a live continua no escolhido. Antes, o último aberto ficava na live: na de 10/12/2026 o som saiu pelo microfone do headset com o Fifine escolhido (docs/30 D156).

## Câmera flutuante e cenas

A câmera flutuante é uma janela com a sua imagem por cima da tela compartilhada (só aparece para quem assiste com a tela inteira compartilhada). As **cenas** são os arranjos dela, cada um com o atalho dele, como no Clacut: uma com a câmera pequena, outra com a câmera em tela cheia, outra só para riscar, e quantas mais forem precisas (até 12).

- **Onde fica**: dentro do console da live, o botão **Apresentação** (no alto, à direita) mostra as cenas (um clique entra na cena), liga a câmera flutuante e o desenho, e abre **Configurar cenas, câmera e atalhos…**. O mesmo está no menu **Apresentar** da barra do Mac. O botão é do aplicativo: no navegador ele não existe, porque só o aplicativo põe janelas por cima da tela.
- **Configurar**: a janela de Ajustes tem o cartão **Cenas**, no mesmo desenho do Clacut: nova cena, nome, atalho, o que a câmera faz (Flutuante, Posição própria, Tela cheia, Tamanho grande, Escondida ou Não mexer na câmera), a transição (Encolher e crescer, Esmaecer ou Corte seco), o desfoque e o escurecimento, se a cena liga o desenho, e **Guardar posição atual** da câmera para a cena de Posição própria. Ali também se escolhe a **Mesa de desenho** (a tela onde abre a prancheta).
- **Atalhos**: valem de qualquer programa enquanto há o que apresentar (a tela compartilhada na sala, a câmera flutuante aberta ou o desenho ligado) e com a janela de Ajustes aberta. Fora disso o aplicativo solta as combinações, para não tomar as do Clacut e de outros programas. O atalho que o Mac recusar aparece em amarelo na cena.
- Uma cena que mexe na câmera abre a câmera flutuante se ela estiver fechada. A cena que não mexe na câmera (a de riscar) funciona com a câmera aberta ou fechada, e sai ao entrar em outra cena, ao desligar o desenho ou quando a tela deixa de ser compartilhada.
- **Desfoque e escurecimento**: na cena de câmera sem desenho valem para a imagem da câmera; na cena que não mexe na câmera e não liga o desenho, para a tela inteira. Na cena que liga o desenho (qualquer uma), são o padrão dos quadros: cena é uma coisa, quadro é outra. O quadro nasce com o desfoque e o escurecimento da cena em que aparece pela primeira vez; o que for mudado na prancheta fica guardado naquele quadro, e sair da cena e voltar não mexe nele. O quadro novo nasce de novo com o padrão da cena (sem cena, com o desenho ligado pelo menu ou pelo atalho, nasce limpo).

A máquina das cenas e o cartão vieram do Clacut (commit `3283423`): `camera/recording-scenes.js`, `camera/flutuante.js` e `camera/ajustes-cenas.js` dizem de que arquivo.

## Desenhar na tela

Com a mesa digitalizadora (ou uma segunda tela) ligada, **Apresentar > Desenhar na tela** (⌃⇧D, de qualquer programa) abre duas janelas: uma camada transparente por cima da tela compartilhada, onde o risco aparece para quem assiste, e a prancheta na mesa, com as ferramentas (caneta, cores, espessura, formas, borracha, desfazer, quadros, salvar). A prancheta mostra a tela compartilhada por baixo do traço e o lugar da câmera flutuante.

- Sem uma segunda tela o desenho não liga: as ferramentas apareceriam para quem assiste.
- O último botão da barra de cima da prancheta abre o **Desfoque** e o **Escurecer**: valem para a tela inteira (a câmera flutuante junto), com o risco nítido por cima.
- Cada quadro tem o desfoque e o escurecimento dele: o quadro novo vem com os da cena que liga o desenho (sem cena, sem nenhum), e voltar a um quadro traz os que ele tinha. O quadro salvo leva os dele no arquivo e reabre com eles. Ao abrir o aplicativo, o primeiro quadro começa com os últimos que estavam na tela.
- O cadeado da prancheta trava a tela de trás (o mouse não clica em nada nela); a câmera flutuante e a barra de menus do Mac continuam clicáveis. Para sair da trava: o cadeado de novo, a tecla **Esc** (de qualquer programa) ou desligar o desenho (⌃⇧D ou o menu Apresentar). Com a tela muito escurecida a barra de menus não se enxerga (o escurecimento cobre a tela inteira, ela junto): aí a saída é o Esc. A trava solta sozinha se a mesa for desligada ou se a janela da prancheta travar ou fechar (ficar sem riscar não solta nada), e a prancheta abre sempre destravada.
- Desligar esconde o desenho e guarda os quadros; eles se apagam quando o console fecha. O botão de salvar grava a imagem e o desenho em **Filmes > Live Bunker707 > Quadros** (o arquivo do desenho abre também no Clacut).
- Fora da live, ou com uma janela compartilhada em vez da tela inteira, o desenho é só uma prévia: quem assiste não vê.

O código das duas janelas e as contas do risco vieram do Clacut (commit `3283423`); cada arquivo de `desenho/` diz de onde veio.
