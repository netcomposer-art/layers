/**
 * Layers, the pure part (Peter, 2026-12-04: "a single C note or chord could pull sounds from two synths and a sampler,
 * or four synths"; mockup "Layers — one keyboard plays several instruments", built on "a little bit more saturated and
 * then build it"). Up to four layers, each an instrument with its own octave, semitones, keys and level. A key goes to
 * every layer that is on, not muted (or soloed), and whose keys hold it; each sounds it at its own pitch.
 *
 * What a key started is remembered, so its release always lets go of exactly those notes, even if a layer changed or
 * was removed while it was held.
 */

export const MAX_LAYERS = 4;
export const LOWEST = 21; // A0
export const HIGHEST = 108; // C8
export const OCTAVE_RANGE = 3; // −3 … +3
export const SEMITONE_RANGE = 12; // −12 … +12

export interface Layer {
  /** A stable id, for the rows and the saved state. */
  id: string;
  /** The instance it plays ("astrid-synth#2"); null until picked. */
  target: string | null;
  on: boolean;
  mute: boolean;
  solo: boolean;
  octave: number;
  semitones: number;
  /** The keys it plays, lowest and highest (MIDI, inclusive). */
  low: number;
  high: number;
  /** 0–1: scales the velocity it sends. */
  level: number;
  /** A preset's layer waiting for a kind of instrument this Studio doesn't have ("nyx"). */
  wants?: string;
}

export interface LayersState {
  v: 1;
  layers: Layer[];
  /** The computer keys' octave: KeyA plays C of this octave (4: middle C, MIDI 60). */
  keysOctave: number;
  /** Released keys keep sounding until the next new chord. */
  hold: boolean;
  /** The Favs: a preset on each of the ten pads (1–0), its id and name. */
  favs: ({ id: string; name: string } | null)[];
  /** The preset loaded, if one is. */
  preset: { id: string; name: string } | null;
  /** Save as… keeps each instrument's sound too. */
  withSounds: boolean;
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const int = (x: unknown, lo: number, hi: number, fallback: number) =>
  typeof x === "number" && Number.isFinite(x) ? clamp(Math.round(x), lo, hi) : fallback;

let serial = 0;
export function newLayer(target: string | null = null, patch: Partial<Layer> = {}): Layer {
  serial += 1;
  return {
    id: `l${Date.now().toString(36)}${serial}`,
    target,
    on: true,
    mute: false,
    solo: false,
    octave: 0,
    semitones: 0,
    low: LOWEST,
    high: HIGHEST,
    level: 0.8,
    ...patch,
  };
}

export const FAV_PADS = 10;
export const DEFAULT_STATE: LayersState = {
  v: 1,
  layers: [],
  keysOctave: 4,
  hold: false,
  favs: Array(FAV_PADS).fill(null),
  preset: null,
  withSounds: true,
};

/** A saved state, checked (it comes from storage): anything odd falls back. */
export function readState(raw: unknown): LayersState {
  if (!raw || typeof raw !== "object") return readState({});
  const r = raw as Partial<LayersState>;
  const layers = (Array.isArray(r.layers) ? r.layers : [])
    .slice(0, MAX_LAYERS)
    .flatMap((x): Layer[] => {
      if (!x || typeof x !== "object") return [];
      const l = x as Partial<Layer>;
      const low = int(l.low, LOWEST, HIGHEST, LOWEST);
      const high = int(l.high, LOWEST, HIGHEST, HIGHEST);
      return [
        {
          id: typeof l.id === "string" && l.id ? l.id : newLayer().id,
          target: typeof l.target === "string" && l.target ? l.target : null,
          on: l.on !== false,
          mute: l.mute === true,
          solo: l.solo === true,
          octave: int(l.octave, -OCTAVE_RANGE, OCTAVE_RANGE, 0),
          semitones: int(l.semitones, -SEMITONE_RANGE, SEMITONE_RANGE, 0),
          low: Math.min(low, high),
          high: Math.max(low, high),
          level:
            typeof l.level === "number" && Number.isFinite(l.level) ? clamp(l.level, 0, 1) : 0.8,
          ...(typeof l.wants === "string" && l.wants && !(typeof l.target === "string" && l.target)
            ? { wants: l.wants.slice(0, 40) }
            : {}),
        },
      ];
    });
  return {
    v: 1,
    layers,
    keysOctave: int(r.keysOctave, 1, 7, 4),
    hold: r.hold === true,
    favs: Array.from({ length: FAV_PADS }, (_, i) =>
      namedRef(Array.isArray(r.favs) ? r.favs[i] : null),
    ),
    preset: namedRef(r.preset),
    withSounds: r.withSounds !== false,
  };
}

function namedRef(x: unknown): { id: string; name: string } | null {
  if (!x || typeof x !== "object") return null;
  const { id, name } = x as { id?: unknown; name?: unknown };
  return typeof id === "string" && id && typeof name === "string"
    ? { id, name: name.slice(0, 80) }
    : null;
}

/** Whether a layer sounds now: on, with an instrument, and not silenced by its M or another layer's S. */
export function sounds(layer: Layer, all: readonly Layer[]): boolean {
  if (!layer.on || !layer.target || layer.mute) return false;
  const soloed = all.some((l) => l.solo && l.on && !l.mute);
  return !soloed || layer.solo;
}

/** The pitch a layer sounds for a key, or null when the key is outside its keys or the pitch out of MIDI. */
export function pitchFor(layer: Layer, key: number): number | null {
  if (key < layer.low || key > layer.high) return null;
  const p = key + 12 * layer.octave + layer.semitones;
  return p >= 0 && p <= 127 ? p : null;
}

export interface Voice {
  target: string;
  note: number;
  layer: string;
}

/** What a key plays on every layer that sounds, in row order. */
export function voicesFor(key: number, all: readonly Layer[]): Voice[] {
  return all.flatMap((l) => {
    if (!sounds(l, all)) return [];
    const note = pitchFor(l, key);
    return note === null || !l.target ? [] : [{ target: l.target, note, layer: l.id }];
  });
}

/** One note on or off to an instance (the Studio's playNote). */
export interface NoteOut {
  target: string;
  note: number;
  velocity: number;
  on: boolean;
}

/**
 * The keys held and what each started. Two keys that land on the same note of one instrument (two layers on it, an
 * octave apart) are counted, so that note stops only when the last of them lets go.
 */
export class Player {
  private readonly started = new Map<number, Voice[]>();
  private readonly count = new Map<string, number>();
  /** Keys let go while Hold was on: they sound until the next new chord. */
  private readonly held = new Set<number>();
  private readonly down = new Set<number>();

  constructor(private readonly send: (out: NoteOut) => void) {}

  private on(v: Voice, velocity: number): void {
    const k = `${v.target}|${v.note}`;
    const n = this.count.get(k) ?? 0;
    this.count.set(k, n + 1);
    // Already sounding there from another key: no second note on (one instrument, one note).
    if (n === 0) this.send({ target: v.target, note: v.note, velocity, on: true });
  }

  private off(v: Voice): void {
    const k = `${v.target}|${v.note}`;
    const n = (this.count.get(k) ?? 0) - 1;
    if (n > 0) {
      this.count.set(k, n);
      return;
    }
    this.count.delete(k);
    this.send({ target: v.target, note: v.note, velocity: 0, on: false });
  }

  /** A key down. `hold`: a key with nothing held down lets the held chord go first. */
  press(key: number, velocity: number, layers: readonly Layer[], hold: boolean): void {
    if (this.down.has(key)) return;
    if (hold && this.down.size === 0) this.letGoHeld();
    if (this.held.has(key)) this.release(key);
    this.down.add(key);
    const voices = voicesFor(key, layers);
    this.started.set(key, voices);
    const byId = new Map(layers.map((l) => [l.id, l]));
    for (const v of voices) {
      const level = byId.get(v.layer)?.level ?? 1;
      this.on(v, clamp(velocity * level, 0.01, 1));
    }
  }

  /** A key up. Under Hold it keeps sounding (until the next new chord). */
  lift(key: number, hold: boolean): void {
    if (!this.down.delete(key)) return;
    if (hold) {
      this.held.add(key);
      return;
    }
    this.release(key);
  }

  private release(key: number): void {
    this.held.delete(key);
    for (const v of this.started.get(key) ?? []) this.off(v);
    this.started.delete(key);
  }

  private letGoHeld(): void {
    for (const key of [...this.held]) this.release(key);
  }

  /** Hold turned off: what it kept sounding stops. */
  holdOff(): void {
    this.letGoHeld();
  }

  /** Everything stops (Panic, the page going away, keys going elsewhere). */
  releaseAll(): void {
    for (const key of [...this.started.keys()]) this.release(key);
    this.down.clear();
    this.held.clear();
  }

  /** The keys sounding now (held down or kept by Hold), low to high. */
  keys(): number[] {
    return [...this.started.keys()].sort((a, b) => a - b);
  }

  /** What sounds now, per layer: the notes each layer is playing. */
  sounding(): Map<string, number[]> {
    const out = new Map<string, number[]>();
    for (const voices of this.started.values())
      for (const v of voices) out.set(v.layer, [...(out.get(v.layer) ?? []), v.note]);
    for (const [k, v] of out)
      out.set(
        k,
        [...new Set(v)].sort((a, b) => a - b),
      );
    return out;
  }
}

/** The computer keys, as every instrument in the Studio plays them (ASTRID's mini-keys): A is C. */
export const KEY_MAP: Readonly<Record<string, number>> = {
  KeyA: 0,
  KeyW: 1,
  KeyS: 2,
  KeyE: 3,
  KeyD: 4,
  KeyF: 5,
  KeyT: 6,
  KeyG: 7,
  KeyY: 8,
  KeyH: 9,
  KeyU: 10,
  KeyJ: 11,
  KeyK: 12,
  KeyO: 13,
  KeyL: 14,
  KeyP: 15,
  Semicolon: 16,
  Quote: 17,
};
export const OCTAVE_DOWN = "KeyZ";
export const OCTAVE_UP = "KeyX";
/** 1 … 0: the Favs (a stack on each pad). */
export const FAV_CODES: readonly string[] = [
  "Digit1",
  "Digit2",
  "Digit3",
  "Digit4",
  "Digit5",
  "Digit6",
  "Digit7",
  "Digit8",
  "Digit9",
  "Digit0",
];
export const PLAY_CODES: readonly string[] = [
  ...Object.keys(KEY_MAP),
  OCTAVE_DOWN,
  OCTAVE_UP,
  ...FAV_CODES,
];

/** A computer key's note at an octave (KeyA at octave 4 is middle C, 60), or null. */
export function keyNote(code: string, octave: number): number | null {
  const s = KEY_MAP[code];
  return s === undefined ? null : (octave + 1) * 12 + s;
}

const NAMES = ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];
export function noteName(midi: number): string {
  return `${NAMES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;
}

/** "+1", "−2", "0". */
export function signed(n: number): string {
  return n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0";
}

/** A layer's level as the row shows it. */
export function levelText(level: number): string {
  return `${Math.round(level * 100)}%`;
}
