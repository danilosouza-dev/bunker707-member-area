# Limpeza do microfone: o que foi feito no Live Bunker707 e como repetir em outro aplicativo

Escrito em 04/12/2026, depois de uma live de teste em produção em que o produtor aprovou o som de ouvido, em outro
computador: "do jeito que está agora funcionou. O meu mastigar não dá mais para ouvir, o braço articulado também não, e
nem barulho na cozinha."

Este documento serve para dois leitores:

- quem mantém o Live Bunker707 (`services/live-mac/`), para saber por que o microfone é tratado assim;
- quem vai aplicar a mesma correção no **Clacut**, que tem a mesma arquitetura de som (um binário Swift que escreve o
  microfone no stdout, o processo principal do Electron que repassa, e um AudioWorklet na página). A seção 9 diz onde
  cada peça encaixa lá.

Tudo o que está aqui foi medido no Mac do produtor (macOS 26.6.2, microfone USB Fifine num braço articulado), salvo onde
o texto diz "não medido".

## 1. Resumo em cinco linhas

1. A captura de voz das chamadas da Apple (VoiceProcessingIO, `setVoiceProcessingEnabled(true)`), que era o caminho
   para receber o Isolamento de Voz do Mac, entrega a voz **11 dB mais alta e estourando** e deixa passar o que soa
   "perto" (pratos, língua, mastigar, braço do microfone). Saiu.
2. O microfone agora é capturado **direto do aparelho**, sem tratamento nenhum.
3. A limpeza é feita pelo próprio aplicativo com o **Isolamento de Som da Apple** (a unidade de áudio
   `AUSoundIsolation`, macOS 13 ou mais novo), no tipo **Voz**, por inteiro (100%), **duas vezes em série**. É o mesmo
   motor do "Remove Background Noise" do ScreenFlow.
4. Depois dela, um **corte do som fraco** (um portão com 60 ms de antecipação; eram 10 ms até 06/12/2026) no nível **Forte** zera o resto baixo
   que sobra entre as falas.
5. As duas passagens atrasam o som **112 ms**. Por isso o atraso extra do microfone, que existia para a boca acompanhar
   a câmera flutuante, passou de 120 ms para **0**.

O modo do microfone da barra de menus do Mac (Padrão, Isolamento de Voz, Espectro Amplo) **não participa mais**: tanto
faz o que estiver escolhido lá.

## 2. O que o produtor ouvia

Na versão 0.2.1, com a captura de voz da Apple e o Isolamento de Voz escolhido na barra de menus:

- a voz "estourando", "como se o microfone estivesse hipersensível", mesmo com o volume de entrada do Mac em 24%;
- pratos sendo lavados em outro cômodo, o estalo da língua, o braço articulado do microfone e o mastigar perto do
  microfone, todos audíveis;
- o ventilador, não: esse o Isolamento de Voz tirava;
- "No ScreenFlow não funciona assim": gravando pelo ScreenFlow com o mesmo microfone, nada disso aparece.

## 3. A causa, medida

Três capturas do mesmo microfone ao mesmo tempo, 20 s, com o nível médio (RMS) e o pico a cada meio segundo:

| Captura | Fala | Pico da fala | Ambiente em silêncio |
| --- | --- | --- | --- |
| Direta pelo `AVAudioEngine`, sem tratamento | −15 a −22 dB | 0,30 a 0,65 | −52 dB |
| `AVCaptureSession` + `AVCaptureAudioDataOutput` (como o ScreenFlow captura) | −15 a −22 dB | 0,30 a 0,65 | −52 dB |
| Captura de voz da Apple (`setVoiceProcessingEnabled(true)`), ganho automático desligado e conferido | −5 a −8 dB | **1,000 (estoura)** | −120 dB |

Conclusões:

- A captura de voz da Apple aumenta a voz uns **11 dB** mesmo com o ganho automático desligado (a propriedade
  `kAUVoiceIOProperty_VoiceProcessingEnableAGC` lida de volta como 0). O pico bate em 1,000: é distorção, não é volume
  do microfone. Baixar o volume de entrada do Mac não resolve, porque ela compensa.
- Ela zera o ambiente contínuo (ventilador), mas trata como voz, e aumenta junto, qualquer som curto e próximo.
- As duas capturas comuns são iguais entre si, e nelas o Isolamento de Voz do Mac **não entrou**, mesmo com o modo
  escolhido (`AVCaptureDevice.activeMicrophoneMode` = isolamento). Ou seja: neste aplicativo, neste Mac, captura comum
  é som cru.

## 4. O que o ScreenFlow faz

Olhando o programa do ScreenFlow 10.5.2 (só leitura dos textos do executável):

- ele captura com `AVCaptureSession` / `AVCaptureAudioDataOutput`, a captura comum, sem nada de VoiceIO;
- o filtro "Remove Background Noise" dele é o **AUSoundIsolation** da Apple: aparecem os textos `AUSI`,
  `audioRemoveBackgroundNoise` e `audioRemoveBackgroundNoiseSuppressionAmount`.

Não sei com que valores o ScreenFlow usa o filtro. O que copiamos foi o motor, e ajustamos de ouvido e por medida.

## 5. O Isolamento de Som (AUSoundIsolation)

Ficha da unidade:

| Item | Valor |
| --- | --- |
| Tipo | `kAudioUnitType_Effect` (`aufx`) |
| Subtipo | `kAudioUnitSubType_AUSoundIsolation` (`vois`) |
| Fabricante | `kAudioUnitManufacturer_Apple` (`appl`) |
| Disponível | macOS 13 ou mais novo (`auval -a` lista `aufx vois appl`) |
| Parâmetro `kAUSoundIsolationParam_WetDryMixPercent` | 0 a 100, de fábrica 100 (100 = só o som tratado) |
| Parâmetro `kAUSoundIsolationParam_SoundToIsolate` | `kAUSoundIsolationSoundType_Voice` = 1; `kAUSoundIsolationSoundType_HighQualityVoice` = 0 (macOS 15+) |
| Formato de fábrica | 48 kHz, 1 canal, float de 32 bits |
| Atraso (`kAudioUnitProperty_Latency`) | 56 ms no tipo Voz; 92 ms no tipo Voz de alta qualidade |
| Custo | 6 s de som tratados em 0,08 s: sobra processador |

### 5.1 Só funciona pela interface clássica

Este foi o ponto que mais custou. Três jeitos de ligar, um só funciona:

| Jeito | Resultado |
| --- | --- |
| Como nó dentro do grafo do `AVAudioEngine` (`AVAudioUnitEffect`, entre a entrada e um mixer) | o motor não liga: erro **−10875** em `engine.start()` |
| Pelo `AUAudioUnit` novo, chamando o `renderBlock` com um bloco de entrada | **−10876** (sem conexão de entrada); com o microfone ligado, `'!obj'` |
| **Interface clássica (v2)**: `AudioComponentInstanceNew`, retorno de entrada com `kAudioUnitProperty_SetRenderCallback`, `AudioUnitInitialize`, e `AudioUnitRender` chamado por nós | **funciona** |

Outro tropeço: montar um `AudioStreamBasicDescription` do zero e passar em `kAudioUnitProperty_StreamFormat` devolveu
**−10868** (formato não aceito). O que funciona é **ler o formato de fábrica da unidade** e mudar só a taxa de
amostragem e o número de canais.

### 5.2 A receita, na ordem

1. `AudioComponentFindNext` com a descrição `aufx` / `vois` / `appl`; `AudioComponentInstanceNew`.
2. `AudioUnitGetProperty(kAudioUnitProperty_StreamFormat, kAudioUnitScope_Input, 0)` para ler o formato de fábrica.
   Mudar `mSampleRate` para a taxa do microfone e `mChannelsPerFrame` para 1.
3. `AudioUnitSetProperty(kAudioUnitProperty_StreamFormat)` com esse formato, **primeiro na saída** (`Output`, 0) e
   depois na entrada (`Input`, 0).
4. `kAudioUnitProperty_MaximumFramesPerSlice` = 4096 (escopo Global).
5. `kAudioUnitProperty_SetRenderCallback` na entrada (`Input`, 0): a função que a unidade chama para pedir o som cru.
6. Parâmetros: `SoundToIsolate` = Voz (1), `WetDryMixPercent` = 100.
7. `AudioUnitInitialize`.
8. A cada bloco do microfone: guardar o ponteiro do som cru onde o retorno de entrada alcança, e chamar
   `AudioUnitRender(unit, &flags, &stamp, 0, quadros, bufferDeSaida)` em **pedaços de no máximo 480 quadros**, com
   `stamp.mSampleTime` crescendo e `stamp.mFlags = .sampleTimeValid`. O bloco que o `AVAudioEngine` entrega costuma
   ser maior do que o pedido (pedimos 480, chegam 4800), por isso o laço.
9. Para a segunda passagem, uma **segunda unidade igual**, alimentada com a saída da primeira.

Cuidados:

- Uma unidade só pode ser chamada por **uma linha de execução por vez**. No Live Bunker707 as chamadas ficam dentro do
  tap do microfone; num aplicativo que escreve o som numa fila à parte, as chamadas ficam nessa fila (ver a seção 9).
- Se o Mac não entregar a unidade (macOS 12 ou mais velho) ou ela recusar o formato, o som segue **direto**, e o
  aplicativo avisa. Se uma chamada falhar no meio da live, aquele pedaço segue direto: melhor um pedaço com ruído do
  que um buraco na fala.

### 5.3 O código do Live Bunker707

Está em [nativo/captura.swift](nativo/captura.swift), na função `startVoice` e logo acima dela. Copiado aqui para quem
vai levar para outro aplicativo:

```swift
import AVFoundation
import AudioToolbox
import CoreAudio

let ISOLATION_PASSES = 2
final class IsolationFeed { var source: UnsafeMutablePointer<Float>? }
struct IsolationStage { let unit: AudioUnit; let feed: IsolationFeed; let out: AVAudioPCMBuffer }

// A unidade chama esta função para pedir o som que ela vai tratar.
let isolationPull: AURenderCallback = { refCon, _, _, _, frames, ioData in
  let feed = Unmanaged<IsolationFeed>.fromOpaque(refCon).takeUnretainedValue()
  guard let ioData, let source = feed.source else { return noErr }
  let list = UnsafeMutableAudioBufferListPointer(ioData)
  if let target = list[0].mData { memcpy(target, source, Int(frames) * 4) } else { list[0].mData = UnsafeMutableRawPointer(source) }
  list[0].mDataByteSize = frames * 4
  return noErr
}

/** Uma passagem do Isolamento de Som pronta para tratar som mono nesse ritmo, ou nulo se o Mac não a entregar. */
func isolationStage(format: AVAudioFormat) -> IsolationStage? {
  var desc = AudioComponentDescription(componentType: kAudioUnitType_Effect, componentSubType: kAudioUnitSubType_AUSoundIsolation, componentManufacturer: kAudioUnitManufacturer_Apple, componentFlags: 0, componentFlagsMask: 0)
  var created: AudioUnit?
  guard let component = AudioComponentFindNext(nil, &desc), AudioComponentInstanceNew(component, &created) == noErr, let unit = created else { return nil }
  let size = UInt32(MemoryLayout<AudioStreamBasicDescription>.size)
  var wanted = AudioStreamBasicDescription()
  var wantedSize = size
  // O formato de fábrica da unidade já é float, um canal: só o ritmo muda.
  AudioUnitGetProperty(unit, kAudioUnitProperty_StreamFormat, kAudioUnitScope_Input, 0, &wanted, &wantedSize)
  wanted.mSampleRate = format.sampleRate
  wanted.mChannelsPerFrame = 1
  var maxFrames: UInt32 = 4096
  let feed = IsolationFeed()
  var callback = AURenderCallbackStruct(inputProc: isolationPull, inputProcRefCon: Unmanaged.passRetained(feed).toOpaque())
  let ok = AudioUnitSetProperty(unit, kAudioUnitProperty_StreamFormat, kAudioUnitScope_Output, 0, &wanted, size) == noErr
    && AudioUnitSetProperty(unit, kAudioUnitProperty_StreamFormat, kAudioUnitScope_Input, 0, &wanted, size) == noErr
    && AudioUnitSetProperty(unit, kAudioUnitProperty_MaximumFramesPerSlice, kAudioUnitScope_Global, 0, &maxFrames, 4) == noErr
    && AudioUnitSetProperty(unit, kAudioUnitProperty_SetRenderCallback, kAudioUnitScope_Input, 0, &callback, UInt32(MemoryLayout<AURenderCallbackStruct>.size)) == noErr
    && AudioUnitSetParameter(unit, kAUSoundIsolationParam_SoundToIsolate, kAudioUnitScope_Global, 0, AudioUnitParameterValue(kAUSoundIsolationSoundType_Voice), 0) == noErr
    && AudioUnitSetParameter(unit, kAUSoundIsolationParam_WetDryMixPercent, kAudioUnitScope_Global, 0, 100, 0) == noErr
    && AudioUnitInitialize(unit) == noErr
  guard ok, let out = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 4096) else { AudioComponentInstanceDispose(unit); return nil }
  return IsolationStage(unit: unit, feed: feed, out: out)
}
```

Montagem (uma vez, ao abrir o microfone; `mono` é float32, 1 canal, na taxa do aparelho):

```swift
var stages: [IsolationStage] = []
for _ in 0..<ISOLATION_PASSES { if let stage = isolationStage(format: mono) { stages.append(stage) } }
// Sem as duas passagens (um Mac antigo, ou a unidade recusou o formato), o microfone vai direto, sem limpeza.
if stages.count < ISOLATION_PASSES { stages = [] }
voiceMode = stages.isEmpty ? "direto" : "isolado"
```

Tratamento de cada bloco (`data[0]` é o som cru do microfone, `total` os quadros do bloco, `target` o destino):

```swift
var offset = 0
while offset < total {
  let count = min(480, total - offset)
  let raw = data[0] + offset
  var current = raw
  for stage in stages {
    stage.feed.source = current
    var flags = AudioUnitRenderActionFlags()
    var stamp = AudioTimeStamp()
    stamp.mSampleTime = sampleTime
    stamp.mFlags = .sampleTimeValid
    stage.out.frameLength = AVAudioFrameCount(count)
    let status = AudioUnitRender(stage.unit, &flags, &stamp, 0, UInt32(count), stage.out.mutableAudioBufferList)
    // Se uma passagem falhar, este pedaço vai direto: melhor um pedaço com ruído do que um buraco na fala.
    guard status == noErr, let treated = UnsafeMutableAudioBufferListPointer(stage.out.mutableAudioBufferList)[0].mData?.assumingMemoryBound(to: Float.self) else { current = raw; break }
    current = treated
  }
  memcpy(target + offset, current, count * 4)
  sampleTime += Double(count)
  offset += count
}
```

Depois disso o som segue como antes (no nosso caso, um `AVAudioConverter` para 48 kHz e o `fwrite` no stdout).

## 6. Por que duas passagens, e por que o tipo Voz

Tudo medido no mesmo microfone, com o som cru e o tratado gravados ao mesmo tempo.

Uma passagem, tipo Voz:

| Som | Cru | Depois de uma passagem |
| --- | --- | --- |
| Barulhos do ambiente (pratos, cozinha) | −27 a −44 dB, picos 0,1 a 0,3 | −80 a −107 dB |
| Fala | −25,5 dB, pico 0,198 | −26,6 dB, pico 0,178 |
| Ruído branco de teste a −30,8 dB | | −103 a −120 dB |

A voz sai no nível em que entrou, sem aumento e sem estourar. Mas o produtor ainda ouviu o braço do microfone e o
mastigar, baixos.

Tipo Voz de alta qualidade (macOS 15+) comparado com o tipo Voz: **pior** para este uso. Os restos ficaram em −45 a
−58 dB, contra −66 a −120 dB do tipo Voz, e o ruído branco de teste saiu a −42 dB. Além de atrasar 92 ms em vez de 56.
Ficou o tipo Voz.

Duas passagens em série, tipo Voz:

| Som | Uma passagem (nível / pico) | Duas passagens (nível / pico) |
| --- | --- | --- |
| Resto 1 | −60 dB / 0,015 | −115 dB |
| Resto 2 | −48,9 dB / 0,050 | −88,9 dB / 0,001 |
| Resto 3 | −68,7 dB / 0,022 | −100,5 dB / 0,001 |
| Fala, trecho 1 (cru −20,4 dB / 0,407) | −20,3 dB / 0,365 | −20,4 dB / 0,339 |
| Fala, trecho 2 (cru −15,2 dB) | −14,6 dB | −15,0 dB |

A segunda passagem apaga o que a primeira deixou e **não muda o nível da voz**. O custo é o atraso: 56 + 56 = 112 ms.

## 7. O corte do som fraco (o portão)

Mesmo com duas passagens, o **mastigar colado no microfone** ainda passava: no cru, −52 a −62 dB (picos 0,04 a 0,08);
depois das duas passagens, −57 a −85 dB (picos de 0,005 a 0,042). É baixo, mas o fundo agora é silêncio total, então
qualquer coisa aparece. A voz do produtor tem picos de 0,3 a 0,7: há espaço para separar pelo nível.

O corte fica em [som/voz-efeitos.js](som/voz-efeitos.js), função `criarEfeitos(sampleRate)`, e roda amostra a amostra
dentro do AudioWorklet do microfone, depois da limpeza:

| Nível | Abre a partir de (pico, 0 a 1) | Fecha abaixo de |
| --- | --- | --- |
| Desligado | sempre aberto | |
| Leve | 0,02 | 0,01 |
| Médio | 0,04 | 0,02 |
| **Forte (de fábrica)** | **0,08** | **0,04** |

Como funciona:

- olha **60 ms à frente** do som que está saindo (o som passa por uma fila de 60 ms), para abrir antes de a palavra
  começar e não comer o início dela. Eram 10 ms: em 06/12/2026, falando baixo à noite, o produtor ouviu o começo de
  frases e de palavras sumir na live (o "s", o "f", o "p" antes da vogal ficam abaixo do nível por mais de 10 ms). Com
  60 ms, a voz sai 50 ms mais tarde que antes (112 + 60 ms no total); com a câmera flutuante a imagem chega uns 120 ms
  depois, e a voz atrás da imagem por uns 50 ms não se nota. Não medido na voz dele: conferido só por teste automático
  (um "s" de 50 ms a 0,048 antes da vogal sai inteiro com o Forte). Se o começo ainda sumir com o corte em Desligado, a
  causa é a própria limpeza, não o corte;
- abre no nível escolhido e só fecha abaixo da **metade** dele, para a voz que oscila em volta do nível não picar;
- depois do último som acima do nível, continua aberto por **250 ms**;
- o ganho sobe em **5 ms** e desce em **80 ms**, sem estalo.

O Forte abre em 0,08, o dobro do maior pico de mastigar medido depois da limpeza (0,042). Com ele, a estatística do que
sai do Mac mostrou silêncio exato (−120 dB) entre as falas, com a fala passando entre −6 e −20 dB.

O corte **não mexe no nível da voz**: aberto, o ganho é 1.

Não medido: se o Forte come o começo de uma palavra dita muito baixo. O produtor aprovou de ouvido falando normal. Por
isso o nível continua sendo um ajuste do aplicativo (Ajustes > Som do microfone), com a frase "Se o começo das palavras
sumir, escolha um corte mais leve".

O código inteiro do corte (e do atraso, que mora na mesma função):

```js
/** O nível de cada corte, em amplitude de pico (0 a 1). */
const CORTES = { desligado: 0, leve: 0.02, medio: 0.04, forte: 0.08 };

function criarEfeitos(sampleRate) {
  const SIZE = 32768; // 0,68 s a 48 kHz: cabe o maior atraso com folga
  const MASK = SIZE - 1;
  const ring = new Float32Array(SIZE);
  const ANTECIPA = Math.round(sampleRate * 0.06); // o corte olha 60 ms à frente do que está saindo
  const SEGURA = Math.round(sampleRate * 0.25); // aberto por 250 ms depois do último som acima do nível
  const SOBE = 1 / (sampleRate * 0.005);
  const DESCE = 1 / (sampleRate * 0.08);
  // O atraso muda aos poucos (2,5% mais devagar ou mais rápido), sem estalo nem pedaço de fala repetido.
  const PASSO = 0.025;
  let written = 0;
  let delay = 0;
  let open = SEGURA;
  let gain = 1;

  return {
    /** Uma amostra entra, a amostra atrasada (e cortada, se for o caso) sai. */
    process(x, atrasoSeg, corte) {
      ring[written & MASK] = x;
      const target = Math.min(SIZE - 4, Math.max(0, atrasoSeg) * sampleRate + (corte > 0 ? ANTECIPA : 0));
      if (delay !== target) {
        delay += Math.max(-PASSO, Math.min(PASSO, target - delay));
      }
      const pos = written - delay;
      const base = Math.floor(pos);
      const frac = pos - base;
      let y = ring[base & MASK] * (1 - frac);
      if (frac > 0) {
        y += ring[(base + 1) & MASK] * frac;
      }
      if (corte > 0) {
        const ahead = Math.abs(ring[(base + Math.min(ANTECIPA, Math.floor(delay))) & MASK]);
        // Abre no nível escolhido e só fecha abaixo da metade dele: a voz que oscila em volta do nível não pica.
        if (ahead >= corte || (open > 0 && ahead >= corte / 2)) {
          open = SEGURA;
        } else if (open > 0) {
          open -= 1;
        }
        gain = open > 0 ? Math.min(1, gain + SOBE) : Math.max(0, gain - DESCE);
        y *= gain;
      } else {
        // Corte desligado: fica aberto, para que ligar o corte no meio de uma fala não a interrompa.
        open = SEGURA;
        gain = 1;
      }
      written += 1;
      return y;
    },
    /** O atraso que está valendo agora, em segundos (ele anda aos poucos até o pedido). */
    atraso: () => delay / sampleRate
  };
}
```

A função não usa nada de fora dela. No Live Bunker707 o processo principal manda o **texto** dela para a página
(`criarEfeitos.toString()`, pelo IPC `fonte:efeitos`), e o `preload.js` cola esse texto dentro do AudioWorklet. O
worklet tem dois parâmetros, `atraso` (segundos) e `corte` (amplitude), e chama `fx.process(amostra, atraso, corte)`
para cada amostra que sai da fila do microfone. Os testes chamam a mesma função
([testes/voz-efeitos.test.js](testes/voz-efeitos.test.js)).

## 8. O que muda junto

### 8.1 O atraso do som

As duas passagens atrasam o microfone 112 ms. Consequências:

- **Live com a câmera dentro da tela compartilhada**: a imagem da câmera chegava uns 120 ms depois da voz (medido antes
  desta troca), e por isso havia um atraso extra de 120 ms no microfone. Com a limpeza já atrasando 112 ms, o atraso
  extra de fábrica virou **0**. Não medido ainda: a boca com a combinação final (precisa da tela inteira compartilhada
  e da câmera flutuante aberta). O ajuste continua nos Ajustes, de 0 a 300 ms.
- **Gravação**: quem grava o microfone ao lado de uma imagem precisa **adiantar o áudio 112 ms a mais** ao fechar o
  arquivo, ou a voz fica atrás da boca.

### 8.2 O eco

A captura de voz da Apple também cancelava o eco (a voz dos outros saindo pela caixa de som e voltando pelo
microfone). O caminho novo **não cancela eco**. O Isolamento de Som não foi feito para isso; se a voz de outra pessoa
sair pela caixa de som, ela é voz, e passa. Com fone de ouvido não há o que cancelar. Não medido: quanto volta com
caixa de som ligada. Para um aplicativo de gravação sem outra pessoa falando, não muda nada.

### 8.3 Os avisos do aplicativo

O binário conta no stderr `modo isolado` (as duas passagens ligadas) ou `modo direto` (o Mac não entregou a unidade),
ao abrir e depois a cada 2 s. O processo principal lê com `/^modo (isolado|direto|fechado)\s*$/gm` e:

- no menu Ver mostra "Microfone: ruído removido (Isolamento de Som)" ou "Microfone: direto, sem a limpeza de ruído";
- em `direto`, mostra uma faixa na sala: "O microfone está sem a limpeza de ruído: este Mac não entregou o Isolamento
  de Som (ele pede o macOS 13 ou mais novo). O som vai direto do microfone, com o ruído do ambiente."

Antes, o aviso pedia para escolher Isolamento de Voz na barra de menus. Esse texto saiu de todo lugar.

### 8.4 Os valores de fábrica

| Ajuste | Antes | Agora |
| --- | --- | --- |
| Captura | Captura de voz da Apple (VoiceProcessingIO) | Direta do aparelho |
| Limpeza | Isolamento de Voz do Mac (barra de menus) | Isolamento de Som, tipo Voz, 100%, duas passagens |
| Corte do som fraco | Desligado | Forte |
| Atraso do microfone | 120 ms | 0 |

## 9. Como aplicar no Clacut

Lido em 04/12/2026, só leitura, no commit `3283423` do Clacut. Nada foi testado lá: o que segue é onde as peças
encaixam, pelo que o código mostra.

O caminho do microfone do Clacut é o mesmo desenho:

| Peça | Live Bunker707 | Clacut |
| --- | --- | --- |
| Binário Swift | `nativo/captura.swift` | `native/audio-capture.swift` (compilado por `scripts/build-native.js`) |
| Repasse no processo principal | `main.js` | `main/native-audio.js` |
| Página | `preload.js` (worklet "bunker-fonte") | `renderer/audio/native-audio.js` + `renderer/audio/native-source-worklet.js` |

Diferenças que importam:

1. **A captura.** O Clacut não usa o `AVAudioEngine`: abre a unidade de entrada direto (`openVoiceUnit`), em duas
   variantes, a comum (`kAudioUnitSubType_HALOutput`) e a de voz (`kAudioUnitSubType_VoiceProcessingIO`), e escolhe
   entre elas conforme o macOS aplica ou não o modo do microfone à captura comum (`comum-recebe-modo`). Para a
   solução daqui, o caminho é **sempre a captura comum** (hoje a opção `so-comum`), e a limpeza passa a ser do próprio
   Clacut. A captura de voz e toda a conferência do modo deixam de ser necessárias para limpar o som.
2. **Onde tratar.** No Clacut, o retorno da unidade (`voiceInputCallback`) copia o bloco e entrega à fila
   `voiceWriter`, que chama `emitVoice(_ samples: [Float])`. O lugar natural das duas passagens é **o começo de
   `emitVoice`**, antes da conversão para 48 kHz: é uma fila em série (uma linha de execução por vez, como a unidade
   exige) e fica fora da linha de áudio. O laço da seção 5.3 serve igual, trocando `data[0]` pelo ponteiro de
   `samples` e escrevendo o resultado num vetor do mesmo tamanho. A taxa a passar para `isolationStage` é a do
   microfone (`sampleRate` de `openVoiceUnit`), não os 48 kHz da saída.
3. **Cuidado com o modo do Mac aplicado por fora.** O código do Clacut registra que, no macOS 26, o sistema pode
   aplicar o Isolamento de Voz à captura comum de um aplicativo "limpo". No Live Bunker707, neste mesmo Mac, a captura
   comum veio crua (seção 3). Se no Clacut o sistema aplicar o modo **e** o aplicativo aplicar as duas passagens, o
   som é limpo três vezes e ganha mais atraso (o Clacut mediu 41 ms a mais quando o macOS aplica o modo). Vale medir
   nos dois casos, com o modo do Mac em Padrão e em Isolamento de Voz, e decidir se o Clacut pede ao usuário para
   deixar em Padrão ou se desconta o atraso conforme o `modo` que o binário já informa.
4. **O atraso na gravação.** O Clacut adianta o áudio ao finalizar o arquivo (`RECORDING_DELAY_MS = 100` em
   `renderer/audio/native-audio.js`). Com as duas passagens, o microfone chega **112 ms mais tarde** do que hoje: esse
   valor precisa subir o mesmo tanto para a voz e a imagem coincidirem, e precisa ser conferido numa gravação de
   verdade (palma ou estalo na frente da câmera).
5. **O corte.** A função `criarEfeitos` da seção 7 é independente e pode ser copiada para o
   `native-source-worklet.js`, aplicada só ao tipo `voz`, na saída da fila. Para gravação, o atraso (`atrasoSeg`) fica
   em 0 e só o corte interessa; os 60 ms de antecipação do corte também entram na conta do item 4.
6. **Os avisos.** As linhas `captura comum|voz`, `modo isolamento|amplo|padrao`, `preferido ...` e
   `comum-recebe-modo ...` descrevem o caminho antigo. No caminho novo basta uma: o som está limpo pelo aplicativo
   ou está direto (Mac sem a unidade).
7. **Compilar.** O `swiftc -O` já usado serve, e é o mesmo comando dos dois aplicativos (sem alvo explícito, ou
   seja, o macOS da máquina que compila). O arquivo do Clacut já importa `AudioToolbox`, `AVFoundation` e
   `CoreAudio`, que são os necessários. As constantes `kAudioUnitSubType_AUSoundIsolation` e
   `kAUSoundIsolationParam_*` existem a partir do macOS 13: num Mac mais velho o `AudioComponentFindNext` devolve nulo
   e o som segue direto. Se um dia o binário for compilado com um alvo anterior ao macOS 13, o compilador vai pedir
   `if #available(macOS 13.0, *)` em volta dessas constantes.

## 10. Como conferir

Medir sempre o que a pessoa vai ouvir, não um ponto intermediário.

1. **Bancada do binário.** O programa do apêndice captura o microfone, passa pelo Isolamento de Som e imprime o nível
   e o pico a cada meio segundo. Rodar ao mesmo tempo a versão crua (a mesma medida, sem as unidades) e a tratada
   com `passagens=2`, e comparar o mesmo instante. **O programa precisa ser iniciado pelo processo do aplicativo** (o
   macOS dá a permissão do microfone a quem o iniciou): no Electron, `child_process.spawn` a partir do processo
   principal. Rodado pelo Terminal, a permissão é a do Terminal.
2. **Roteiro de sons**, 5 s cada: silêncio; fala normal; fala baixa; pratos ou talheres em outro cômodo; mexer no
   braço do microfone; mastigar perto do microfone; outra pessoa falando ao longe.
3. **O que esperar**, pelos números daqui: ambiente e barulhos abaixo de −80 dB depois de duas passagens; a fala no
   mesmo nível do cru (diferença de até 1 dB); pico da fala sem chegar a 1,000; com o corte Forte, silêncio exato
   entre as falas.
4. **Na live**: pela estatística `media-source` do WebRTC (o que sai do Mac) e ouvindo em outro aparelho. Cuidado ao
   ler a estatística de quem assiste (`inbound-rtp`): o Opus manda silêncio exato nas pausas (DTX), então −120 dB ali
   não prova nada sozinho.
5. **Na gravação**: abrir o arquivo final e medir o trecho, e conferir a boca com a voz.

## 11. O que foi conferido e o que não foi

Conferido de verdade, no microfone do produtor:

- as medidas das seções 3, 6 e 7 (bancada rodada pelo processo do aplicativo);
- a combinação final (duas passagens + corte Forte + atraso 0) numa live de teste em produção, ouvida por ele em outro
  computador e aprovada. Nessa live o som tratado entrou por uma **troca a quente** do binário, sem remontar o
  aplicativo;
- o `nativo/captura.swift` novo, compilado à parte e rodado 8 s no microfone dele: escolheu o Fifine, respondeu
  `pronto 48000.0` e `modo isolado`, pico 0,614.

- em 06/12/2026, a live **sem voz** com o fone Bluetooth (QCY-T13, 44,1 kHz) como saída do Mac e o Fifine (48 kHz)
  como entrada: a captura lia o formato logo depois de trocar para o Fifine, ainda o da saída, e o Mac recusava a
  escuta (`Format mismatch … Failed to create tap, config change pending!` no registro do Mac), enquanto ela dizia
  `pronto 44100.0` e `modo isolado`. A captura do 0.2.9, rodada 4 s, entregou 0 bytes; a corrigida (formato pelo
  `inputFormat` do aparelho, religar quando o Mac muda o som ou quando o microfone passa 3 s calado, e `modo fechado`
  enquanto não há som), 3,4 s de som em 4 s, a `pronto 48000.0`. A fala por ela não foi ouvida nem medida ainda.

Conferido só por teste automático (`node --test tests/live-mac-camera.test.mjs`, 100 de 100): os valores de fábrica,
os textos do menu, da faixa e da tela de Ajustes, e o desenho do corte.

Ainda não conferido:

- o aplicativo **remontado** com a captura nova (o que rodou na live foi a versão 0.2.1 com a troca a quente);
- a boca com a combinação final;
- o eco com caixa de som;
- o corte Forte com fala muito baixa;
- microfones diferentes do Fifine e Macs com macOS 13, 14 ou 15;
- qualquer coisa no Clacut.

## Apêndice: programa de bancada

Captura o microfone direto, passa pelo Isolamento de Som e imprime no stderr, a cada meio segundo, a hora (ms), o nível
(dB) e o pico. Uso: `isola <nome do microfone> <segundos, 0 = até o stdin fechar> [saida] [alta] [mix=100]
[passagens=N]`. Com `saida`, o som tratado (float32, mono, na taxa do microfone) vai para o stdout. Compilar:
`swiftc -O isola.swift -o isola`.

```swift
import AVFoundation
import AudioToolbox
import CoreAudio
import Foundation

setvbuf(stdout, nil, _IOFBF, 1 << 16)
let args = CommandLine.arguments
let wanted = args.count > 1 ? args[1] : ""
let seconds = args.count > 2 ? Double(args[2]) ?? 0 : 0
let emit = args.contains("saida")
let mix = Float(args.first(where: { $0.hasPrefix("mix=") })?.dropFirst(4) ?? "100") ?? 100
let passes = max(1, Int(args.first(where: { $0.hasPrefix("passagens=") })?.dropFirst(10) ?? "1") ?? 1)
func say(_ text: String) { FileHandle.standardError.write((text + "\n").data(using: .utf8)!) }

func inputDevice(named wanted: String) -> AudioDeviceID? {
  var address = AudioObjectPropertyAddress(mSelector: kAudioHardwarePropertyDevices, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
  var size: UInt32 = 0
  guard AudioObjectGetPropertyDataSize(AudioObjectID(kAudioObjectSystemObject), &address, 0, nil, &size) == noErr else { return nil }
  var ids = [AudioDeviceID](repeating: 0, count: Int(size) / MemoryLayout<AudioDeviceID>.size)
  guard AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &address, 0, nil, &size, &ids) == noErr else { return nil }
  let target = wanted.lowercased()
  for id in ids {
    var streams = AudioObjectPropertyAddress(mSelector: kAudioDevicePropertyStreams, mScope: kAudioDevicePropertyScopeInput, mElement: kAudioObjectPropertyElementMain)
    var count: UInt32 = 0
    if AudioObjectGetPropertyDataSize(id, &streams, 0, nil, &count) != noErr || count == 0 { continue }
    var nameAddress = AudioObjectPropertyAddress(mSelector: kAudioObjectPropertyName, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
    var name: Unmanaged<CFString>?
    var nameSize = UInt32(MemoryLayout<Unmanaged<CFString>?>.size)
    guard AudioObjectGetPropertyData(id, &nameAddress, 0, nil, &nameSize, &name) == noErr, let text = name?.takeRetainedValue() as String? else { continue }
    if !target.isEmpty && text.lowercased().hasPrefix(target) { return id }
  }
  return nil
}

final class Feed { var src: UnsafeMutablePointer<Float>? }
let feeds = (0..<passes).map { _ in Feed() }
let pull: AURenderCallback = { refCon, _, _, _, frames, ioData in
  let feed = Unmanaged<Feed>.fromOpaque(refCon).takeUnretainedValue()
  guard let ioData, let src = feed.src else { return noErr }
  let list = UnsafeMutableAudioBufferListPointer(ioData)
  if let target = list[0].mData { memcpy(target, src, Int(frames) * 4) } else { list[0].mData = UnsafeMutableRawPointer(src) }
  list[0].mDataByteSize = frames * 4
  return noErr
}
let engine = AVAudioEngine()
let input = engine.inputNode
do {
  if let device = inputDevice(named: wanted), let unit = input.audioUnit {
    var id = device
    let status = AudioUnitSetProperty(unit, kAudioOutputUnitProperty_CurrentDevice, kAudioUnitScope_Global, 0, &id, UInt32(MemoryLayout<AudioDeviceID>.size))
    say("# aparelho \(wanted): \(status)")
  }
  let inFormat = input.outputFormat(forBus: 0)
  var units: [AudioUnit] = []
  var latencyTotal = 0.0
  for stage in 0..<passes {
    var desc = AudioComponentDescription(componentType: kAudioUnitType_Effect, componentSubType: kAudioUnitSubType_AUSoundIsolation, componentManufacturer: kAudioUnitManufacturer_Apple, componentFlags: 0, componentFlagsMask: 0)
    var unitRef: AudioUnit?
    guard let component = AudioComponentFindNext(nil, &desc), AudioComponentInstanceNew(component, &unitRef) == noErr, let unit = unitRef else { say("# erro sem o isolamento de som"); exit(1) }
    let size = UInt32(MemoryLayout<AudioStreamBasicDescription>.size)
    var want = AudioStreamBasicDescription()
    var wantSize = size
    AudioUnitGetProperty(unit, kAudioUnitProperty_StreamFormat, kAudioUnitScope_Input, 0, &want, &wantSize)
    want.mSampleRate = inFormat.sampleRate
    want.mChannelsPerFrame = 1
    let fo = AudioUnitSetProperty(unit, kAudioUnitProperty_StreamFormat, kAudioUnitScope_Output, 0, &want, size)
    let fi = AudioUnitSetProperty(unit, kAudioUnitProperty_StreamFormat, kAudioUnitScope_Input, 0, &want, size)
    var maxFrames: UInt32 = 4096
    AudioUnitSetProperty(unit, kAudioUnitProperty_MaximumFramesPerSlice, kAudioUnitScope_Global, 0, &maxFrames, 4)
    var callback = AURenderCallbackStruct(inputProc: pull, inputProcRefCon: Unmanaged.passUnretained(feeds[stage]).toOpaque())
    AudioUnitSetProperty(unit, kAudioUnitProperty_SetRenderCallback, kAudioUnitScope_Input, 0, &callback, UInt32(MemoryLayout<AURenderCallbackStruct>.size))
    var type = AudioUnitParameterValue(kAUSoundIsolationSoundType_Voice)
    if #available(macOS 15.0, *), args.contains("alta") { type = AudioUnitParameterValue(kAUSoundIsolationSoundType_HighQualityVoice) }
    AudioUnitSetParameter(unit, kAUSoundIsolationParam_SoundToIsolate, kAudioUnitScope_Global, 0, type, 0)
    AudioUnitSetParameter(unit, kAUSoundIsolationParam_WetDryMixPercent, kAudioUnitScope_Global, 0, mix, 0)
    let started = AudioUnitInitialize(unit)
    var latency: Float64 = 0
    var latencySize = UInt32(MemoryLayout<Float64>.size)
    AudioUnitGetProperty(unit, kAudioUnitProperty_Latency, kAudioUnitScope_Global, 0, &latency, &latencySize)
    say("# isolamento de som: tipo \(type), mistura \(mix)%, formato \(fo)/\(fi), ligar \(started), atraso \(Int(latency * 1000)) ms; entrada \(inFormat.sampleRate) Hz \(inFormat.channelCount) canais")
    units.append(unit)
    latencyTotal += latency
  }
  say("# passagens \(passes), atraso total \(Int(latencyTotal * 1000)) ms")
  let outBufs = (0..<passes).map { _ in AVAudioPCMBuffer(pcmFormat: AVAudioFormat(standardFormatWithSampleRate: inFormat.sampleRate, channels: 1)!, frameCapacity: 4096)! }
  var sampleTime = 0.0
  var sum = 0.0
  var peak: Float = 0
  var count = 0
  var fails = 0
  let half = Int(inFormat.sampleRate / 2)
  input.installTap(onBus: 0, bufferSize: 480, format: inFormat) { buffer, _ in
    guard let data = buffer.floatChannelData, buffer.frameLength > 0 else { return }
    let total = Int(buffer.frameLength)
    var offset = 0
    while offset < total {
      let n = min(480, total - offset)
      var status: OSStatus = noErr
      var current: UnsafeMutablePointer<Float>? = data[0] + offset
      for stage in 0..<passes where status == noErr {
        feeds[stage].src = current
        var flags = AudioUnitRenderActionFlags()
        var stamp = AudioTimeStamp()
        stamp.mSampleTime = sampleTime
        stamp.mFlags = .sampleTimeValid
        outBufs[stage].frameLength = AVAudioFrameCount(n)
        status = AudioUnitRender(units[stage], &flags, &stamp, 0, UInt32(n), outBufs[stage].mutableAudioBufferList)
        current = UnsafeMutableAudioBufferListPointer(outBufs[stage].mutableAudioBufferList)[0].mData?.assumingMemoryBound(to: Float.self)
      }
      sampleTime += Double(n)
      offset += n
      if status != noErr { fails += 1; if fails < 4 { say("# erro ao tratar: \(status)") }; continue }
      guard let out = current else { continue }
      if emit { fwrite(out, 4, n, stdout); fflush(stdout) }
      for i in 0..<n {
        let v = out[i]
        sum += Double(v * v)
        if abs(v) > peak { peak = abs(v) }
        count += 1
        if count >= half {
          let db = sum > 0 ? 10 * log10(sum / Double(count)) : -120
          say("\(Int(Date().timeIntervalSince1970 * 1000)) \(String(format: "%.1f", max(-120, db))) \(String(format: "%.3f", peak))")
          sum = 0; peak = 0; count = 0
        }
      }
    }
  }
  engine.prepare()
  try engine.start()
} catch {
  say("# erro \(error.localizedDescription)")
  exit(1)
}
if seconds > 0 {
  DispatchQueue.main.asyncAfter(deadline: .now() + seconds) { engine.stop(); exit(0) }
} else {
  FileHandle.standardInput.readabilityHandler = { handle in if handle.availableData.isEmpty { engine.stop(); exit(0) } }
}
RunLoop.main.run()
```

Para a comparação com o som cru, o mesmo programa sem as unidades (o tap medindo `data[0]` direto) rodando ao mesmo
tempo: as linhas dos dois saem com a hora em milissegundos e dá para casar o mesmo instante.
