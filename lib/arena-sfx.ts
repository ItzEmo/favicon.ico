// Synthesized with Web Audio so the overlay has no audio files to load and the
// sounds stay locked to the CSS timeline in components/arena-scenes.tsx.
const HIT_AT = 0.77

let ctx: AudioContext | null = null
let noiseBuffer: AudioBuffer | null = null

function getContext() {
  if (typeof window === "undefined") return null
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!AC) return null
  ctx ??= new AC()
  if (ctx.state === "suspended") void ctx.resume().catch(() => {})
  return ctx
}

function noise(ac: AudioContext) {
  if (!noiseBuffer || noiseBuffer.sampleRate !== ac.sampleRate) {
    noiseBuffer = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate)
    const data = noiseBuffer.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  }
  const src = ac.createBufferSource()
  src.buffer = noiseBuffer
  return src
}

function envelope(ac: AudioContext, at: number, peak: number, attack: number, decay: number) {
  const g = ac.createGain()
  g.gain.setValueAtTime(0.0001, at)
  g.gain.exponentialRampToValueAtTime(peak, at + attack)
  g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay)
  return g
}

export function primeArenaAudio() {
  getContext()
}

/** Plays the clash sequence and returns a function that cuts it off early. */
export function playClashSfx(volume = 0.8): () => void {
  const ac = getContext()
  if (!ac || volume <= 0) return () => {}

  const t0 = ac.currentTime + 0.03
  const hit = t0 + HIT_AT
  const sources: AudioScheduledSourceNode[] = []

  const master = ac.createGain()
  master.gain.value = Math.min(1, volume)
  const limiter = ac.createDynamicsCompressor()
  limiter.threshold.value = -10
  limiter.ratio.value = 8
  master.connect(limiter).connect(ac.destination)

  // Rushing whoosh: one swept noise band per card, panned in from each side.
  for (const side of [-1, 1]) {
    const src = noise(ac)
    const band = ac.createBiquadFilter()
    band.type = "bandpass"
    band.Q.value = 1.4
    band.frequency.setValueAtTime(220, t0)
    band.frequency.exponentialRampToValueAtTime(3200, hit)
    const g = ac.createGain()
    g.gain.setValueAtTime(0.0001, t0)
    g.gain.exponentialRampToValueAtTime(0.45, hit - 0.04)
    g.gain.exponentialRampToValueAtTime(0.0001, hit + 0.06)
    const pan = ac.createStereoPanner()
    pan.pan.setValueAtTime(side * 0.9, t0)
    pan.pan.linearRampToValueAtTime(0, hit)
    src.connect(band).connect(g).connect(pan).connect(master)
    src.start(t0, side > 0 ? 0.5 : 0, HIT_AT + 0.1)
    sources.push(src)
  }

  // Impact: falling sub thump plus a bright noise crack.
  const sub = ac.createOscillator()
  sub.type = "sine"
  sub.frequency.setValueAtTime(160, hit)
  sub.frequency.exponentialRampToValueAtTime(38, hit + 0.45)
  sub.connect(envelope(ac, hit, 1, 0.005, 0.6)).connect(master)
  sub.start(hit)
  sub.stop(hit + 0.7)
  sources.push(sub)

  const crack = noise(ac)
  const crackTone = ac.createBiquadFilter()
  crackTone.type = "lowpass"
  crackTone.frequency.setValueAtTime(9000, hit)
  crackTone.frequency.exponentialRampToValueAtTime(600, hit + 0.3)
  crack.connect(crackTone).connect(envelope(ac, hit, 0.9, 0.002, 0.32)).connect(master)
  crack.start(hit, 1, 0.4)
  sources.push(crack)

  // Metallic ring from inharmonic partials, like two blades meeting.
  for (const [freq, level] of [
    [1480, 0.12],
    [2210, 0.09],
    [3370, 0.06],
    [4930, 0.04],
  ] as const) {
    const osc = ac.createOscillator()
    osc.type = "triangle"
    osc.frequency.setValueAtTime(freq, hit)
    osc.frequency.linearRampToValueAtTime(freq * 0.985, hit + 1.2)
    osc.connect(envelope(ac, hit, level, 0.003, 1.15)).connect(master)
    osc.start(hit)
    osc.stop(hit + 1.3)
    sources.push(osc)
  }

  // Low brass-like sting under the VS badge.
  const stingAt = hit + 0.06
  const stingTone = ac.createBiquadFilter()
  stingTone.type = "lowpass"
  stingTone.frequency.setValueAtTime(1800, stingAt)
  stingTone.frequency.exponentialRampToValueAtTime(350, stingAt + 1.4)
  stingTone.connect(envelope(ac, stingAt, 0.22, 0.02, 1.5)).connect(master)
  for (const freq of [55, 82.41, 110, 110.6]) {
    const osc = ac.createOscillator()
    osc.type = "sawtooth"
    osc.frequency.value = freq
    osc.connect(stingTone)
    osc.start(stingAt)
    osc.stop(stingAt + 1.6)
    sources.push(osc)
  }

  let stopped = false
  return () => {
    if (stopped) return
    stopped = true
    const now = ac.currentTime
    master.gain.cancelScheduledValues(now)
    master.gain.setTargetAtTime(0, now, 0.03)
    for (const s of sources) {
      try {
        s.stop(now + 0.2)
      } catch {}
    }
    setTimeout(() => master.disconnect(), 400)
  }
}
