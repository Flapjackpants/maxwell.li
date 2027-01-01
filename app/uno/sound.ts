import type { Cue } from "@/lib/uno/cues";
import { SHOP_PLAYLIST_URLS } from "@/lib/shop/shop-media";

export type SoundSettings = { music: boolean; effects: boolean };
type Scene = "lobby" | "game";

const SETTINGS_KEY = "uno-sound";
export const DEFAULT_SOUND: SoundSettings = { music: false, effects: true };

const [CLASSIC_LOBBY, INSIDE_THE_CODE, HEAVEN_GARDEN] = SHOP_PLAYLIST_URLS;
const TRACKS: Record<Scene, string[]> = {
  lobby: [CLASSIC_LOBBY],
  game: [INSIDE_THE_CODE, HEAVEN_GARDEN],
};
const CAT_TRACK = "/cat-mode.m4a";
const MUSIC_GAIN = 0.22;
const EFFECTS_GAIN = 0.5;

/** Seconds until the next sound may start. Slaps and draws match the card animations. */
const GAP: Partial<Record<Cue, number>> = { slap: 0.16, draw: 0.13, deal: 1.8 };
const DEFAULT_GAP = 0.22;
/** How far sounds may queue up behind the game, in seconds. */
const MAX_LAG = 1;

type Output = { context: AudioContext; effects: GainNode; noise: AudioBuffer; player: HTMLAudioElement };

let audio: Output | null = null;
let onPage = false;
let scene: Scene = "lobby";
/** Plays the cat track in every scene. */
let catMusic = false;
const played: Record<Scene, number> = { lobby: 0, game: 0 };
let nextStart = 0;

let settings: SoundSettings | null = null;
const listeners = new Set<() => void>();

export function getSettings(): SoundSettings {
  if (!settings) {
    settings = DEFAULT_SOUND;
    try {
      const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "{}");
      settings = { music: saved.music === true, effects: saved.effects !== false };
    } catch {
      // Blocked or broken storage. The defaults still work.
    }
  }
  return settings;
}

export function changeSettings(change: Partial<SoundSettings>) {
  settings = { ...getSettings(), ...change };
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Private browsing can block storage. The choice still counts until the page closes.
  }
  listeners.forEach((listener) => listener());
  sync();
}

export function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function createAudio(): Output {
  const context = new AudioContext();
  const effects = context.createGain();
  effects.gain.value = EFFECTS_GAIN;
  // Keeps several sounds at once from clipping.
  effects.connect(context.createDynamicsCompressor()).connect(context.destination);

  const noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
  const samples = noise.getChannelData(0);
  for (let i = 0; i < samples.length; i += 1) samples[i] = Math.random() * 2 - 1;

  // iOS ignores the volume of an audio element, so the music gets its own gain.
  const player = new Audio();
  player.addEventListener("ended", nextTrack);
  const music = context.createGain();
  music.gain.value = MUSIC_GAIN;
  context.createMediaElementSource(player).connect(music).connect(context.destination);
  return { context, effects, noise, player };
}

/** Starts, resumes or pauses everything to match the page, the scene and the settings. */
function sync() {
  if (!audio) return;
  const { context, player } = audio;
  const awake = onPage && !document.hidden;
  if (awake) context.resume().catch(() => {});
  else context.suspend().catch(() => {});
  if (awake && getSettings().music) {
    if (!player.src) nextTrack();
    else if (player.paused) player.play().catch(() => {});
  } else {
    player.pause();
  }
}

function nextTrack() {
  if (!audio) return;
  if (catMusic) {
    audio.player.src = CAT_TRACK;
  } else {
    const list = TRACKS[scene];
    audio.player.src = list[played[scene] % list.length];
    played[scene] += 1;
  }
  sync();
}

export function setScene(next: Scene) {
  if (next === scene) return;
  scene = next;
  if (!catMusic) changeTrack();
}

export function setCatMusic(on: boolean) {
  if (on === catMusic) return;
  catMusic = on;
  changeTrack();
}

/** Without a source, the right track is picked once music starts. */
function changeTrack() {
  audio?.player.removeAttribute("src");
  sync();
}

/** Browsers allow sound only after a click, and iOS can take it away again, so every click asks for it. */
export function startSound() {
  onPage = true;
  const unlock = () => {
    try {
      audio ??= createAudio();
    } catch {
      return; // No Web Audio here. The game still works.
    }
    sync();
  };
  document.addEventListener("click", unlock, true);
  document.addEventListener("visibilitychange", sync);
  sync();
  return () => {
    onPage = false;
    document.removeEventListener("click", unlock, true);
    document.removeEventListener("visibilitychange", sync);
    sync();
  };
}

type Shape = { type?: OscillatorType; to?: number; gain?: number };

/** A note that fades out, sliding to another pitch if there is one. */
function tone({ context, effects }: Output, at: number, frequency: number, length: number, shape: Shape = {}) {
  const { type = "square", to = frequency, gain = 0.25 } = shape;
  const oscillator = context.createOscillator();
  const volume = context.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, at);
  oscillator.frequency.exponentialRampToValueAtTime(to, at + length);
  volume.gain.setValueAtTime(gain, at);
  volume.gain.exponentialRampToValueAtTime(0.001, at + length);
  oscillator.connect(volume).connect(effects);
  oscillator.start(at);
  oscillator.stop(at + length);
}

/** A burst of filtered noise, for anything made of paper. */
function swish({ context, effects, noise }: Output, at: number, frequency: number, length: number, gain = 0.6) {
  const source = context.createBufferSource();
  const filter = context.createBiquadFilter();
  const volume = context.createGain();
  source.buffer = noise;
  filter.type = "bandpass";
  filter.frequency.value = frequency;
  volume.gain.setValueAtTime(gain, at);
  volume.gain.exponentialRampToValueAtTime(0.001, at + length);
  source.connect(filter).connect(volume).connect(effects);
  source.start(at, Math.random() * (1 - length), length);
}

function notes(audio: Output, at: number, frequencies: number[], step: number, shape?: Shape) {
  frequencies.forEach((frequency, i) => tone(audio, at + i * step, frequency, step * 1.8, shape));
}

/** A falling growl for draw cards. More cards make it deeper and longer. */
function penalty(audio: Output, at: number, size: number) {
  tone(audio, at, 420, 0.25 + size * 0.04, { type: "sawtooth", to: 240 - size * 18, gain: 0.3 });
  tone(audio, at, 210, 0.25 + size * 0.04, { type: "square", to: 120 - size * 7, gain: 0.2 });
}

/** `step` counts repeats of the same sound, so a run of cards climbs in pitch. */
const RECIPES: Record<Cue, (audio: Output, at: number, step: number) => void> = {
  deal: (a, at) => {
    for (let i = 0; i < 18; i += 1) swish(a, at + i * 0.1, 2200 + (i % 6) * 150, 0.06, 0.45);
  },
  slap: (a, at, step) => {
    swish(a, at, 1400, 0.09, 0.9);
    tone(a, at, 170 * 2 ** (step / 12), 0.09, { type: "triangle", to: 70, gain: 0.5 });
  },
  draw: (a, at, step) => {
    swish(a, at, 3000, 0.08, 0.5);
    tone(a, at, 300 * 2 ** (step / 12), 0.06, { type: "triangle", gain: 0.2 });
  },
  tap: (a, at) => tone(a, at, 660, 0.05, { type: "triangle" }),
  turn: (a, at) => notes(a, at, [659, 988], 0.09, { type: "triangle", gain: 0.35 }),
  tick: (a, at) => tone(a, at, 1100, 0.05, { gain: 0.18 }),
  win: (a, at) => notes(a, at, [523, 659, 784, 1047, 784, 1047, 1319], 0.12),
  lose: (a, at) => notes(a, at, [392, 370, 349, 262], 0.2, { type: "triangle", gain: 0.4 }),
  chat: (a, at) => notes(a, at, [880, 1175], 0.06, { type: "sine", gain: 0.3 }),
  join: (a, at) => notes(a, at, [392, 523, 659], 0.07, { type: "triangle", gain: 0.35 }),
  skip: (a, at) => notes(a, at, [494, 330], 0.08),
  reverse: (a, at) => {
    tone(a, at, 300, 0.14, { to: 900 });
    tone(a, at + 0.14, 900, 0.16, { to: 300 });
  },
  wild: (a, at) => notes(a, at, [523, 622, 740, 880], 0.05),
  draw2: (a, at) => penalty(a, at, 2),
  wild4: (a, at) => penalty(a, at, 4),
  wild6: (a, at) => penalty(a, at, 6),
  wild10: (a, at) => penalty(a, at, 10),
  pass: (a, at) => tone(a, at, 330, 0.1, { type: "triangle", to: 262 }),
  cancel: (a, at) => notes(a, at, [440, 554, 659], 0.06),
  uno: (a, at) => notes(a, at, [784, 784, 1175], 0.09, { gain: 0.3 }),
  caught: (a, at) => {
    tone(a, at, 740, 0.12, { type: "sawtooth", to: 700 });
    tone(a, at + 0.13, 330, 0.3, { type: "sawtooth", to: 150, gain: 0.3 });
  },
  swap: (a, at) => {
    swish(a, at, 900, 0.18);
    swish(a, at + 0.15, 1800, 0.18);
    notes(a, at, [440, 660, 440], 0.09, { type: "triangle" });
  },
  rotate: (a, at) => notes(a, at, [330, 392, 494, 587, 494], 0.07, { type: "triangle", gain: 0.35 }),
  shuffle: (a, at) => {
    for (let i = 0; i < 12; i += 1) swish(a, at + i * 0.035, 1500 + (i % 3) * 700, 0.05);
  },
  dump: (a, at) => {
    swish(a, at, 700, 0.35, 0.9);
    tone(a, at, 500, 0.35, { type: "triangle", to: 80, gain: 0.4 });
  },
  roulette: (a, at) => notes(a, at, [880, 830, 784, 740, 698, 659, 622], 0.05),
  duel: (a, at) => notes(a, at, [392, 392, 587, 784], 0.1, { gain: 0.3 }),
  duelEnd: (a, at) => notes(a, at, [784, 587, 784], 0.1, { type: "triangle", gain: 0.35 }),
  left: (a, at) => notes(a, at, [440, 330], 0.12, { type: "sine", gain: 0.3 }),
};

/** Plays the sounds one after another, behind any that are still queued. */
export function playCues(cues: Cue[]) {
  if (!audio || cues.length === 0 || !getSettings().effects) return;
  const { context } = audio;
  // The clock of a paused context stands still, and everything would sound at once when it resumes.
  if (document.hidden || (context.state !== "running" && context.currentTime > 0)) return;
  let at = Math.min(Math.max(nextStart, context.currentTime), context.currentTime + MAX_LAG);
  let step = 0;
  cues.forEach((cue, i) => {
    step = cue === cues[i - 1] ? step + 1 : 0;
    RECIPES[cue](audio!, at, step);
    at += GAP[cue] ?? DEFAULT_GAP;
  });
  nextStart = at;
}
