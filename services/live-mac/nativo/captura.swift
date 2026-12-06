// As capturas nativas do Live Bunker707 (docs/30 D145), pelo proprio Mac, escritas no stdout em pedacos float32, 48 kHz:
// - `captura voz <nome>`: o microfone escolhido na sala, direto do aparelho e limpo pelo Isolamento de Som da Apple em duas
//   passagens (so a voz fica), mono. Sem o nome, ou sem um aparelho com esse nome, o microfone padrao do Mac.
// - `captura som`: o som do computador (o que se compartilha junto com a tela), estereo intercalado, sem o som do proprio
//   aplicativo (as vozes da sala nao voltam). Precisa da permissao de Gravacao de tela.
// Param quando o stdin fecha. No stderr, so avisos curtos.
import AVFoundation
import CoreAudio
import Foundation
import ScreenCaptureKit

setvbuf(stdout, nil, _IOFBF, 1 << 16)
let engine = AVAudioEngine()
// So o modo voz toca no microfone (o modo som nunca abre a entrada).
var input: AVAudioInputNode { engine.inputNode }
let out = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: 48000, channels: 1, interleaved: false)!
var converter: AVAudioConverter?

func say(_ text: String) { FileHandle.standardError.write((text + "\n").data(using: .utf8)!) }

/** O aparelho de entrada com esse nome (o comeco do nome, sem maiusculas), ou nulo. */
func inputDevice(named wanted: String) -> AudioDeviceID? {
  var address = AudioObjectPropertyAddress(mSelector: kAudioHardwarePropertyDevices, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
  var size: UInt32 = 0
  guard AudioObjectGetPropertyDataSize(AudioObjectID(kAudioObjectSystemObject), &address, 0, nil, &size) == noErr else { return nil }
  var ids = [AudioDeviceID](repeating: 0, count: Int(size) / MemoryLayout<AudioDeviceID>.size)
  guard AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &address, 0, nil, &size, &ids) == noErr else { return nil }
  let target = wanted.lowercased().trimmingCharacters(in: .whitespaces)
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

/* A limpeza do microfone: o Isolamento de Som da Apple (AUSoundIsolation, macOS 13+, o mesmo recurso do "Remover ruido de
   fundo" do ScreenFlow), no tipo Voz, duas vezes em serie. Medido em 04/12/2026 no microfone de quem apresenta: uma passagem
   tira o ambiente e deixa restos baixos do que parece boca (mastigar, pegar no braco do microfone); a segunda apaga esses
   restos, e a voz sai no nivel em que entrou. Cada passagem atrasa o som 56 ms (112 ms no total). A captura de voz das
   chamadas (setVoiceProcessingEnabled), usada antes, entregava a voz uns 11 dB mais alta, estourando, mesmo sem o ganho
   automatico. A unidade so funciona pela interface classica (AudioUnitRender com retorno de entrada): dentro do grafo do
   AVAudioEngine o motor nao liga (-10875) e pelo renderBlock ela fica sem entrada (-10876). */
let ISOLATION_PASSES = 2
final class IsolationFeed { var source: UnsafeMutablePointer<Float>? }
struct IsolationStage { let unit: AudioUnit; let feed: IsolationFeed; let out: AVAudioPCMBuffer }
let isolationPull: AURenderCallback = { refCon, _, _, _, frames, ioData in
  let feed = Unmanaged<IsolationFeed>.fromOpaque(refCon).takeUnretainedValue()
  guard let ioData, let source = feed.source else { return noErr }
  let list = UnsafeMutableAudioBufferListPointer(ioData)
  if let target = list[0].mData { memcpy(target, source, Int(frames) * 4) } else { list[0].mData = UnsafeMutableRawPointer(source) }
  list[0].mDataByteSize = frames * 4
  return noErr
}

/** Uma passagem do Isolamento de Som pronta para tratar som mono nesse ritmo, ou nulo se o Mac nao a entregar. */
func isolationStage(format: AVAudioFormat) -> IsolationStage? {
  var desc = AudioComponentDescription(componentType: kAudioUnitType_Effect, componentSubType: kAudioUnitSubType_AUSoundIsolation, componentManufacturer: kAudioUnitManufacturer_Apple, componentFlags: 0, componentFlagsMask: 0)
  var created: AudioUnit?
  guard let component = AudioComponentFindNext(nil, &desc), AudioComponentInstanceNew(component, &created) == noErr, let unit = created else { return nil }
  let size = UInt32(MemoryLayout<AudioStreamBasicDescription>.size)
  var wanted = AudioStreamBasicDescription()
  var wantedSize = size
  // O formato de fabrica da unidade ja e float, um canal: so o ritmo muda.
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

var voiceMode = "direto"
var wantedMic = ""
var stages: [IsolationStage] = []
var stagesRate = 0.0
var sampleTime = 0.0
// Quando o microfone entregou som pela ultima vez e quando a captura (re)comecou, em segundos do relogio do Mac.
var lastAudioAt = 0.0
var startedAt = 0.0
var lastRestart = 0.0
var restartPending = false
func now() -> Double { CFAbsoluteTimeGetCurrent() }

/** O aparelho em que a entrada esta agora, ou nulo. */
func currentDevice(_ unit: AudioUnit) -> AudioDeviceID? {
  var id = AudioDeviceID(0)
  var size = UInt32(MemoryLayout<AudioDeviceID>.size)
  return AudioUnitGetProperty(unit, kAudioOutputUnitProperty_CurrentDevice, kAudioUnitScope_Global, 0, &id, &size) == noErr ? id : nil
}

/** Aponta a entrada para o microfone escolhido (so se ela estiver em outro aparelho: trocar de novo avisaria outra mudanca). */
func pointAtMic() {
  guard let device = inputDevice(named: wantedMic), let unit = input.audioUnit else {
    say("microfone padrao (sem \"\(wantedMic)\")")
    return
  }
  if currentDevice(unit) == device { return }
  var id = device
  let status = AudioUnitSetProperty(unit, kAudioOutputUnitProperty_CurrentDevice, kAudioUnitScope_Global, 0, &id, UInt32(MemoryLayout<AudioDeviceID>.size))
  say(status == noErr ? "microfone \(wantedMic)" : "microfone padrao (nao troquei: \(status))")
}

/** Liga a captura de novo daqui a pouco (uma vez so, mesmo com varios avisos juntos; devagar se ja religou ha pouco). */
func scheduleRestart(_ reason: String) {
  if restartPending { return }
  restartPending = true
  say("religando o microfone (\(reason))")
  let delay = now() - lastRestart < 3 ? 3.0 : 0.3
  DispatchQueue.main.asyncAfter(deadline: .now() + delay) {
    restartPending = false
    lastRestart = now()
    startVoice()
  }
}

/* O microfone escolhido, limpo, no stdout. Religa sozinha quando o Mac muda a entrada ou a saida de som (o motor do Mac para
   nessa hora e nao volta sozinho) e quando o microfone fica 3 s sem entregar nada. Em 06/12/2026, com o fone Bluetooth
   (44,1 kHz) como saida e o Fifine (48 kHz) como entrada, o formato lido logo depois de trocar de aparelho ainda era o da
   saida: o Mac recusou a escuta ("Failed to create tap, config change pending") e a live ficou sem voz, com o menu dizendo
   "isolado". Agora o formato e o do proprio aparelho de entrada. */
func startVoice() {
  engine.stop()
  input.removeTap(onBus: 0)
  pointAtMic()
  let hardware = input.inputFormat(forBus: 0)
  guard hardware.sampleRate > 0, hardware.channelCount > 0,
        let format = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: hardware.sampleRate, channels: hardware.channelCount, interleaved: false),
        let mono = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: hardware.sampleRate, channels: 1, interleaved: false) else {
    voiceMode = "fechado"
    say("erro microfone sem formato")
    scheduleRestart("sem formato")
    return
  }
  if stagesRate != hardware.sampleRate {
    for stage in stages { AudioUnitUninitialize(stage.unit); AudioComponentInstanceDispose(stage.unit) }
    stages = []
    for _ in 0..<ISOLATION_PASSES { if let stage = isolationStage(format: mono) { stages.append(stage) } }
    // Sem as duas passagens (um Mac antigo, ou a unidade recusou o formato), o microfone vai direto, sem limpeza.
    if stages.count < ISOLATION_PASSES {
      for stage in stages { AudioUnitUninitialize(stage.unit); AudioComponentInstanceDispose(stage.unit) }
      stages = []
    }
    stagesRate = hardware.sampleRate
  }
  converter = AVAudioConverter(from: mono, to: out)
  input.installTap(onBus: 0, bufferSize: 480, format: format) { buffer, _ in
    lastAudioAt = now()
    guard let data = buffer.floatChannelData, buffer.frameLength > 0, let conv = converter else { return }
    let clean = AVAudioPCMBuffer(pcmFormat: conv.inputFormat, frameCapacity: buffer.frameLength)!
    clean.frameLength = buffer.frameLength
    let target = clean.floatChannelData![0]
    let total = Int(buffer.frameLength)
    var offset = 0
    // Em pedacos de ate 480 quadros: o tap entrega blocos maiores do que a unidade aceita de uma vez.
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
        // Se uma passagem falhar, este pedaco vai direto: melhor um pedaco com ruido do que um buraco na fala.
        guard status == noErr, let treated = UnsafeMutableAudioBufferListPointer(stage.out.mutableAudioBufferList)[0].mData?.assumingMemoryBound(to: Float.self) else { current = raw; break }
        current = treated
      }
      memcpy(target + offset, current, count * 4)
      sampleTime += Double(count)
      offset += count
    }
    let capacity = AVAudioFrameCount(Double(buffer.frameLength) * 48000 / format.sampleRate) + 16
    let result = AVAudioPCMBuffer(pcmFormat: out, frameCapacity: capacity)!
    var used = false
    var error: NSError?
    conv.convert(to: result, error: &error) { _, status in
      if used { status.pointee = .noDataNow; return nil }
      used = true
      status.pointee = .haveData
      return clean
    }
    if result.frameLength > 0 {
      fwrite(result.floatChannelData![0], 4, Int(result.frameLength), stdout)
      fflush(stdout)
    }
  }
  engine.prepare()
  startedAt = now()
  do {
    try engine.start()
  } catch {
    voiceMode = "fechado"
    say("erro \(error.localizedDescription)")
    scheduleRestart("nao ligou")
    return
  }
  voiceMode = stages.isEmpty ? "direto" : "isolado"
  say("pronto \(hardware.sampleRate)")
  say("modo \(voiceMode)")
}

func watchVoice() {
  NotificationCenter.default.addObserver(forName: .AVAudioEngineConfigurationChange, object: engine, queue: .main) { _ in
    scheduleRestart("o Mac mudou o som")
  }
  // A cada segundo: o microfone que parou de entregar som (ou o motor que parou) e religado.
  Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { _ in
    if restartPending { return }
    let t = now()
    if !engine.isRunning {
      if t - startedAt > 3 { scheduleRestart("parado") }
    } else if t - startedAt > 3 && t - lastAudioAt > 3 {
      voiceMode = "fechado"
      scheduleRestart("sem som")
    }
  }
}

/* ---- o som do computador ---- */

final class SystemSound: NSObject, SCStreamOutput, SCStreamDelegate {
  var stream: SCStream?

  func start() async {
    do {
      let content = try await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: false)
      guard let display = content.displays.first else { say("erro sem tela"); exit(1) }
      // Fora o proprio aplicativo (a janela e os processos dele): as vozes da sala nao voltam para a sala.
      let own = content.applications.filter { $0.bundleIdentifier.hasPrefix("br.com.bunker707.live") }
      let filter = SCContentFilter(display: display, excludingApplications: own, exceptingWindows: [])
      let config = SCStreamConfiguration()
      config.capturesAudio = true
      config.excludesCurrentProcessAudio = true
      config.sampleRate = 48000
      config.channelCount = 2
      // So o som: a imagem minima, uma vez por segundo.
      config.width = 2
      config.height = 2
      config.minimumFrameInterval = CMTime(value: 1, timescale: 1)
      let stream = SCStream(filter: filter, configuration: config, delegate: self)
      try stream.addStreamOutput(self, type: .audio, sampleHandlerQueue: DispatchQueue(label: "som"))
      try await stream.startCapture()
      self.stream = stream
      say("pronto som")
    } catch {
      say("erro \(error.localizedDescription)")
      exit(1)
    }
  }

  func stream(_ stream: SCStream, didOutputSampleBuffer buffer: CMSampleBuffer, of type: SCStreamOutputType) {
    guard type == .audio, let format = CMSampleBufferGetFormatDescription(buffer), let asbd = CMAudioFormatDescriptionGetStreamBasicDescription(format)?.pointee else { return }
    let frames = CMSampleBufferGetNumSamples(buffer)
    guard frames > 0 else { return }
    var block: CMBlockBuffer?
    let size = MemoryLayout<AudioBufferList>.size + MemoryLayout<AudioBuffer>.size
    let raw = UnsafeMutableRawPointer.allocate(byteCount: size, alignment: MemoryLayout<AudioBufferList>.alignment)
    defer { raw.deallocate() }
    let abl = raw.bindMemory(to: AudioBufferList.self, capacity: 1)
    guard CMSampleBufferGetAudioBufferListWithRetainedBlockBuffer(buffer, bufferListSizeNeededOut: nil, bufferListOut: abl, bufferListSize: size, blockBufferAllocator: nil, blockBufferMemoryAllocator: nil, flags: 0, blockBufferOut: &block) == noErr else { return }
    let buffers = UnsafeMutableAudioBufferListPointer(abl)
    let planar = (asbd.mFormatFlags & kAudioFormatFlagIsNonInterleaved) != 0
    var out = [Float](repeating: 0, count: frames * 2)
    if planar && buffers.count >= 2, let l = buffers[0].mData?.assumingMemoryBound(to: Float.self), let r = buffers[1].mData?.assumingMemoryBound(to: Float.self) {
      for i in 0..<frames { out[i * 2] = l[i]; out[i * 2 + 1] = r[i] }
    } else if let data = buffers[0].mData?.assumingMemoryBound(to: Float.self) {
      let channels = Int(asbd.mChannelsPerFrame)
      for i in 0..<frames { out[i * 2] = data[i * channels]; out[i * 2 + 1] = data[i * channels + min(1, channels - 1)] }
    }
    out.withUnsafeBufferPointer { p in _ = fwrite(p.baseAddress, 4, p.count, stdout) }
    fflush(stdout)
  }

  func stream(_ stream: SCStream, didStopWithError error: Error) {
    say("erro \(error.localizedDescription)")
    exit(1)
  }
}

let mode = CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "voz"
let sound = SystemSound()
if mode == "som" {
  Task { await sound.start() }
} else {
  wantedMic = CommandLine.arguments.count > 2 ? CommandLine.arguments[2] : ""
  startVoice()
  watchVoice()
  // A limpeza em uso (isolado ou direto), de 2 em 2 s: o aplicativo mostra no menu e avisa se ficou sem ela.
  Timer.scheduledTimer(withTimeInterval: 2, repeats: true) { _ in say("modo \(voiceMode)") }
}
FileHandle.standardInput.readabilityHandler = { handle in
  if handle.availableData.isEmpty { if mode == "som" { exit(0) }; engine.stop(); exit(0) }
}
RunLoop.main.run()
