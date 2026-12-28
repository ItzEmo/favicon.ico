import type { ArenaCue } from "@/lib/arena-types"

// Synthesized with Web Audio so the overlay has no audio files to load and the
// sounds stay locked to the CSS timeline in components/arena-scenes.tsx.
// `arena-slam` overshoots and visually lands ~0.2s after its delay, so hits on
// slammed elements are scheduled at delay + SLAM_LAND.
const HIT_AT = 0.77
const SLAM_LAND = 0.2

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

function sustain(ac: AudioContext, at: number, peak: number, attack: number, hold: number, release: number) {
  const g = ac.createGain()
  g.gain.setValueAtTime(0.0001, at)
  g.gain.exponentialRampToValueAtTime(peak, at + attack)
  g.gain.setValueAtTime(peak, at + attack + hold)
  g.gain.exponentialRampToValueAtTime(0.0001, at + attack + hold + release)
  return g
}

type Bus = {
  ac: AudioContext
  out: GainNode
  t0: number
  track: (s: AudioScheduledSourceNode) => void
  stop: () => void
}

function createBus(volume: number): Bus | null {
  const ac = getContext()
  // A suspended context's clock is frozen, so anything scheduled now would
  // fire late, out of sync with the animation, once audio unlocks.
  if (!ac || volume <= 0 || ac.state !== "running") return null
  const sources: AudioScheduledSourceNode[] = []
  const out = ac.createGain()
  out.gain.value = Math.min(1, volume)
  // The compressor can't catch the sharpest transients, so a fixed trim after
  // it keeps the summed peaks under 0 dBFS instead of clipping on stream.
  const limiter = ac.createDynamicsCompressor()
  limiter.threshold.value = -12
  limiter.knee.value = 0
  limiter.ratio.value = 20
  limiter.attack.value = 0.001
  limiter.release.value = 0.15
  const trim = ac.createGain()
  trim.gain.value = 0.9
  out.connect(limiter).connect(trim).connect(ac.destination)

  let stopped = false
  return {
    ac,
    out,
    t0: ac.currentTime + 0.03,
    track: (s) => sources.push(s),
    stop: () => {
      if (stopped) return
      stopped = true
      const now = ac.currentTime
      out.gain.cancelScheduledValues(now)
      out.gain.setTargetAtTime(0, now, 0.03)
      for (const s of sources) {
        try {
          s.stop(now + 0.2)
        } catch {}
      }
      setTimeout(() => limiter.disconnect(), 400)
    },
  }
}

function whoosh(bus: Bus, at: number, dur: number, fromPan: number, toPan: number, peak = 0.45, fromHz = 220, toHz = 3200) {
  const { ac } = bus
  const src = noise(ac)
  const band = ac.createBiquadFilter()
  band.type = "bandpass"
  band.Q.value = 1.4
  band.frequency.setValueAtTime(fromHz, at)
  band.frequency.exponentialRampToValueAtTime(toHz, at + dur)
  const g = ac.createGain()
  g.gain.setValueAtTime(0.0001, at)
  g.gain.exponentialRampToValueAtTime(peak, at + dur - 0.04)
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur + 0.06)
  const pan = ac.createStereoPanner()
  pan.pan.setValueAtTime(fromPan, at)
  pan.pan.linearRampToValueAtTime(toPan, at + dur)
  src.connect(band).connect(g).connect(pan).connect(bus.out)
  src.start(at, Math.random(), dur + 0.1)
  bus.track(src)
}

function thump(bus: Bus, at: number, level = 1, fromHz = 160, decay = 0.6) {
  const { ac } = bus
  const sub = ac.createOscillator()
  sub.type = "sine"
  sub.frequency.setValueAtTime(fromHz, at)
  sub.frequency.exponentialRampToValueAtTime(38, at + decay * 0.75)
  sub.connect(envelope(ac, at, level, 0.005, decay)).connect(bus.out)
  sub.start(at)
  sub.stop(at + decay + 0.1)
  bus.track(sub)
}

function crack(bus: Bus, at: number, level = 0.9, decay = 0.32) {
  const { ac } = bus
  const src = noise(ac)
  const tone = ac.createBiquadFilter()
  tone.type = "lowpass"
  tone.frequency.setValueAtTime(9000, at)
  tone.frequency.exponentialRampToValueAtTime(600, at + decay)
  src.connect(tone).connect(envelope(ac, at, level, 0.002, decay)).connect(bus.out)
  src.start(at, 1, decay + 0.1)
  bus.track(src)
}

// Inharmonic partials, like two blades meeting.
function ring(bus: Bus, at: number, scale = 1, decay = 1.15) {
  const { ac } = bus
  for (const [freq, level] of [
    [1480, 0.12],
    [2210, 0.09],
    [3370, 0.06],
    [4930, 0.04],
  ] as const) {
    const osc = ac.createOscillator()
    osc.type = "triangle"
    osc.frequency.setValueAtTime(freq, at)
    osc.frequency.linearRampToValueAtTime(freq * 0.985, at + decay)
    osc.connect(envelope(ac, at, level * scale, 0.003, decay)).connect(bus.out)
    osc.start(at)
    osc.stop(at + decay + 0.15)
    bus.track(osc)
  }
}

// Detuned sawtooth stack through a closing lowpass: reads as a brass section.
function brass(
  bus: Bus,
  at: number,
  freqs: readonly number[],
  { level = 0.22, attack = 0.02, hold = 0, release = 1.5, open = 1800, close = 350 } = {},
) {
  const { ac } = bus
  const end = at + attack + hold + release
  const tone = ac.createBiquadFilter()
  tone.type = "lowpass"
  tone.frequency.setValueAtTime(open, at)
  tone.frequency.setValueAtTime(open, at + attack + hold)
  tone.frequency.exponentialRampToValueAtTime(close, end)
  tone.connect(sustain(ac, at, level, attack, hold, release)).connect(bus.out)
  for (const freq of freqs) {
    for (const detune of [-7, 7]) {
      const osc = ac.createOscillator()
      osc.type = "sawtooth"
      osc.frequency.value = freq
      osc.detune.value = detune
      osc.connect(tone)
      osc.start(at)
      osc.stop(end + 0.1)
      bus.track(osc)
    }
  }
}

function bell(bus: Bus, at: number, freq: number, level = 0.08, decay = 0.9, pan = 0) {
  const { ac } = bus
  const p = ac.createStereoPanner()
  p.pan.value = pan
  p.connect(bus.out)
  for (const [mult, amt] of [
    [1, 1],
    [2.76, 0.35],
    [5.4, 0.12],
  ] as const) {
    const osc = ac.createOscillator()
    osc.type = "sine"
    osc.frequency.value = freq * mult
    osc.connect(envelope(ac, at, level * amt, 0.004, decay / mult ** 0.3)).connect(p)
    osc.start(at)
    osc.stop(at + decay + 0.1)
    bus.track(osc)
  }
}

// Pitch dive for the knocked-out loser.
function fall(bus: Bus, at: number, dur: number, fromHz: number, toHz: number, level = 0.12) {
  const { ac } = bus
  const osc = ac.createOscillator()
  osc.type = "triangle"
  osc.frequency.setValueAtTime(fromHz, at)
  osc.frequency.exponentialRampToValueAtTime(toHz, at + dur)
  const g = ac.createGain()
  g.gain.setValueAtTime(0.0001, at)
  g.gain.exponentialRampToValueAtTime(level, at + 0.05)
  g.gain.setValueAtTime(level, at + dur * 0.7)
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur)
  osc.connect(g).connect(bus.out)
  osc.start(at)
  osc.stop(at + dur + 0.05)
  bus.track(osc)
}

// Note frequencies used by the fanfares (A minor / C major family).
const N = { A1: 55, E2: 82.41, A2: 110, C3: 130.81, E3: 164.81, G3: 196, C4: 261.63, E4: 329.63, G4: 392, C5: 523.25, E5: 659.25, G5: 783.99, C6: 1046.5 }

function clash(bus: Bus) {
  const hit = bus.t0 + HIT_AT
  // One swept noise band per card, rushing in from each side.
  whoosh(bus, bus.t0, HIT_AT, -0.9, 0)
  whoosh(bus, bus.t0, HIT_AT, 0.9, 0)
  thump(bus, hit)
  crack(bus, hit)
  ring(bus, hit)
  brass(bus, hit + 0.06, [N.A1, N.E2, N.A2, N.A2 + 0.6], { level: 0.22, release: 1.5 })
}

function intro(bus: Bus) {
  const t = bus.t0
  // The two colour slashes sweep across in opposite directions.
  whoosh(bus, t, 0.5, -1, 1, 0.4, 300, 4200)
  whoosh(bus, t + 0.12, 0.5, 1, -1, 0.35, 260, 3600)
  // Swords land with the screen shake.
  const swords = t + 0.55
  thump(bus, swords, 1, 180, 0.7)
  crack(bus, swords, 0.8, 0.35)
  ring(bus, swords, 1.2, 1.4)
  // "ARENA" and "BATTLES" slam in.
  thump(bus, t + 0.5 + SLAM_LAND, 0.6, 140, 0.4)
  const battles = t + 0.75 + SLAM_LAND
  thump(bus, battles, 0.8, 150, 0.5)
  crack(bus, battles, 0.5, 0.2)
  brass(bus, battles, [N.A1, N.E2, N.A2], { level: 0.2, attack: 0.03, release: 0.9 })
  // Rising swell into "Let the battles begin".
  whoosh(bus, t + 1.1, 0.6, 0, 0, 0.18, 400, 6000)
  brass(bus, t + 1.7, [N.A2, N.E3, N.A2 * 2, N.C4 + 16.04], {
    level: 0.2,
    attack: 0.08,
    hold: 1.2,
    release: 1.6,
    open: 2400,
    close: 500,
  })
  thump(bus, t + 1.7, 0.7, 120, 0.8)
}

function winner(bus: Bus) {
  const t = bus.t0
  // Winner card slams in.
  const land = t + SLAM_LAND
  thump(bus, land, 0.8, 170, 0.5)
  crack(bus, land, 0.6, 0.25)
  // Loser card drops away (arena-ko: 0.35s delay, 0.9s ease-in).
  fall(bus, t + 0.35, 0.9, 620, 70, 0.1)
  thump(bus, t + 1.25, 0.35, 90, 0.35)
  // "ADVANCES" stamp, then a short major fanfare.
  const stamp = t + 0.4 + SLAM_LAND
  crack(bus, stamp, 0.5, 0.18)
  const run = [N.C4, N.E4, N.G4] as const
  run.forEach((f, i) => brass(bus, stamp + i * 0.11, [f, f * 2], { level: 0.12, attack: 0.01, release: 0.18, open: 3200, close: 900 }))
  const chord = stamp + run.length * 0.11
  brass(bus, chord, [N.C3, N.G3, N.C4, N.E4, N.G4], { level: 0.2, attack: 0.03, hold: 0.9, release: 1.4, open: 3000, close: 600 })
  bell(bus, chord, N.C6, 0.06, 1.4, -0.3)
  bell(bus, chord + 0.08, N.G5 * 2, 0.04, 1.2, 0.3)
}

function champion(bus: Bus) {
  const t = bus.t0
  // Crown lands with a bright bell.
  const crown = t + 0.2 + SLAM_LAND
  thump(bus, crown, 0.6, 150, 0.5)
  bell(bus, crown, N.C5 * 2, 0.09, 2)
  bell(bus, crown, N.G5, 0.06, 2.2, 0.2)
  // Champion's name slams in on the big chord.
  const name = t + 0.7 + SLAM_LAND
  thump(bus, name, 1, 180, 0.9)
  crack(bus, name, 0.7, 0.4)
  ring(bus, name, 0.8, 1.6)
  const run = [N.C4, N.E4, N.G4, N.C5] as const
  run.forEach((f, i) =>
    brass(bus, name + 0.1 + i * 0.12, [f, f * 1.5], { level: 0.1, attack: 0.01, release: 0.2, open: 3600, close: 1000 }),
  )
  const chord = name + 0.1 + run.length * 0.12
  brass(bus, chord, [N.C3, N.G3, N.C4, N.E4, N.G4, N.C5], {
    level: 0.22,
    attack: 0.05,
    hold: 2.6,
    release: 2.4,
    open: 3200,
    close: 500,
  })
  thump(bus, chord, 0.6, 110, 1.2)
  // Glittering bells while the confetti falls.
  const sparkle = [N.C5, N.E5, N.G5, N.C6, N.G5, N.E5, N.C6, N.G5 * 2]
  sparkle.forEach((f, i) => bell(bus, chord + 0.3 + i * 0.32, f, 0.035, 1.1, ((i % 3) - 1) * 0.6))
}

const SCENES: Record<ArenaCue, (bus: Bus) => void> = { intro, clash, winner, champion }

// Buzzy square pulse with a slight upward bend, like an arena klaxon.
function klaxon(bus: Bus, at: number, freq: number, dur = 0.26, level = 0.09) {
  const { ac } = bus
  const tone = ac.createBiquadFilter()
  tone.type = "lowpass"
  tone.frequency.value = 2600
  tone.connect(sustain(ac, at, level, 0.01, dur - 0.08, 0.07)).connect(bus.out)
  for (const detune of [-6, 6]) {
    const osc = ac.createOscillator()
    osc.type = "square"
    osc.frequency.setValueAtTime(freq, at)
    osc.frequency.linearRampToValueAtTime(freq * 1.05, at + dur)
    osc.detune.value = detune
    osc.connect(tone)
    osc.start(at)
    osc.stop(at + dur + 0.05)
    bus.track(osc)
  }
}

export const SUDDEN_DEATH_SFX_MS = 2600

function suddenDeath(bus: Bus) {
  const t = bus.t0
  thump(bus, t, 1, 190, 0.7)
  crack(bus, t, 0.7, 0.3)
  // Four alternating tritone pulses over a heartbeat.
  const pulse = 0.32
  for (let i = 0; i < 4; i++) {
    const at = t + 0.08 + i * pulse
    klaxon(bus, at, i % 2 === 0 ? 440 : 622.25)
    thump(bus, at, 0.4, 110, 0.25)
  }
  // Unresolved low chord hangs while the crowd votes.
  const hang = t + 0.08 + 4 * pulse
  brass(bus, hang, [N.A1, 77.78, N.A2], { level: 0.2, attack: 0.02, hold: 0.2, release: 1.1, open: 2000, close: 300 })
  thump(bus, hang, 0.8, 150, 0.6)
  ring(bus, hang, 0.6, 1)
}

/** Alarm sting for a tied battle going to sudden death. */
export function playSuddenDeathSfx(volume = 0.8): () => void {
  const bus = createBus(volume)
  if (!bus) return SILENT
  suddenDeath(bus)
  return bus.stop
}

export function primeArenaAudio() {
  getContext()
}

export type ArenaAudioState = AudioContextState | "unsupported"

export function getArenaAudioState(): ArenaAudioState {
  if (ctx) return ctx.state
  if (typeof window === "undefined") return "unsupported"
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  return AC ? "suspended" : "unsupported"
}

export function subscribeArenaAudio(onChange: () => void) {
  const ac = getContext()
  if (!ac) return () => {}
  ac.addEventListener("statechange", onChange)
  onChange()
  return () => ac.removeEventListener("statechange", onChange)
}

/** Returned by playArenaSfx when nothing was scheduled (muted or audio locked). */
export const SILENT: () => void = () => {}

/** Plays the sound for an overlay cue and returns a function that cuts it off early. */
export function playArenaSfx(cue: ArenaCue, volume = 0.8): () => void {
  const bus = createBus(volume)
  if (!bus) return SILENT
  SCENES[cue](bus)
  return bus.stop
}

/**
 * For a click handler: waits for the browser to unlock audio from the gesture
 * before scheduling, so the very first press isn't silently dropped.
 */
export async function previewArenaSfx(cue: ArenaCue, volume = 0.8): Promise<() => void> {
  const ac = getContext()
  if (!ac) return () => {}
  if (ac.state !== "running") await ac.resume().catch(() => {})
  return playArenaSfx(cue, volume)
}

export function playClashSfx(volume = 0.8) {
  return playArenaSfx("clash", volume)
}
