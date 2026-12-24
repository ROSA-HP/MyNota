import { useBuddy } from './buddyStore'

/** Short soft notes, made on the device. Off until the student switches them on. */
const TUNES = {
  right: [523, 784],
  wrong: [330, 277],
  levelUp: [523, 659, 784, 1047],
  timer: [784, 659, 784],
  tap: [440],
} as const
export type Tune = keyof typeof TUNES

let audio: AudioContext | null = null

export function playTune(tune: Tune) {
  if (!useBuddy.getState().sounds) return
  try {
    audio ??= new AudioContext()
    if (audio.state === 'suspended') void audio.resume()
    const start = audio.currentTime + 0.02
    TUNES[tune].forEach((hz, i) => {
      if (!audio) return
      const [note, volume] = [audio.createOscillator(), audio.createGain()]
      const t = start + i * 0.11
      note.type = 'triangle'
      note.frequency.value = hz
      volume.gain.setValueAtTime(0, t)
      volume.gain.linearRampToValueAtTime(0.08, t + 0.015)
      volume.gain.exponentialRampToValueAtTime(0.0008, t + 0.32)
      note.connect(volume).connect(audio.destination)
      note.start(t)
      note.stop(t + 0.35)
    })
  } catch {
    /* no sound on this device */
  }
}
