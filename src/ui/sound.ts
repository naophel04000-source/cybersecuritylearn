/** Départ, hauteur, durée, en secondes et en hertz. */
type Note = [at: number, pitch: number, length: number]
/** Des notes accordées entre elles : un ping qui valide une étape sonne juste. */
const SOUNDS = {
  sit: [[0, 392, 0.09], [0.07, 523, 0.16]],
  ping: [[0, 1175, 0.12]],
  lost: [[0, 220, 0.12], [0.1, 185, 0.2]],
  wrong: [[0, 196, 0.12], [0.1, 165, 0.2]],
  step: [[0, 587, 0.14], [0.09, 880, 0.28]],
  win: [[0, 523, 0.16], [0.1, 659, 0.16], [0.2, 784, 0.16], [0.3, 1047, 0.5]],
  /** Corne de brume : nouveau chapitre, nouveau grade. */
  horn: [[0.4, 98, 1.5], [0.4, 147, 1.5]],
} satisfies Record<string, Note[]>
export type Sound = keyof typeof SOUNDS

let context: BaseAudioContext | undefined
let muted = false
export const mute = (on: boolean) => { muted = on }

/** Fabriqué sur place : aucun fichier à charger, et rien avant le premier geste du joueur. */
export function play(name: Sound) {
  if (muted || typeof AudioContext === 'undefined') return
  context ??= new AudioContext()
  if (context instanceof AudioContext && context.state === 'suspended') void context.resume()
  schedule(context, name)
}

export function schedule(ctx: BaseAudioContext, name: Sound) {
  const horn = name === 'horn'
  const tone = ctx.createBiquadFilter()
  tone.frequency.value = horn ? 380 : 2600
  tone.connect(ctx.destination)
  for (const [at, pitch, length] of SOUNDS[name]) {
    const from = ctx.currentTime + at
    const wave = ctx.createOscillator()
    const volume = ctx.createGain()
    wave.type = horn ? 'sawtooth' : 'triangle'
    wave.frequency.value = pitch
    // Montée et chute progressives : couper net ferait claquer le haut-parleur.
    volume.gain.setValueAtTime(0.0001, from)
    volume.gain.exponentialRampToValueAtTime(horn ? 0.12 : 0.1, from + (horn ? 0.25 : 0.01))
    volume.gain.exponentialRampToValueAtTime(0.0001, from + length)
    wave.connect(volume).connect(tone)
    wave.start(from)
    wave.stop(from + length)
  }
}
