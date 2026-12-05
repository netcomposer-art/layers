/**
 * Layers' presets, the pure part (Peter, 2026-12-05: "Layers needs presets"; board "Layers — presets", approved). A
 * preset is a stack: who plays (by kind of instrument, never this Studio's copies), at what octave, semitones, keys and
 * level, and, when saved with them, each instrument's sound (its Studio Preset, as a Scene keeps it).
 *
 * Loading places each layer on what is here, in tab order: the first layer that wants a Synth gets the first Synth not
 * yet taken, the next the next; with none left it shares the first; with none at all it waits for one (`wants`).
 */
import { HIGHEST, LOWEST, type Layer, newLayer, readState } from "./layers";

export const STACK_FORMAT = "netcomposer.layers";
export const STACK_FV = 1;
export const STACK_CATEGORIES = ["Pads", "Keys", "Leads", "Bass", "Splits", "Textures"] as const;

/** An instrument's Preset as the Studio carries it (nc-studio presets.ts PresetEnvelope). */
export interface SoundEnvelope {
  format: string;
  v?: number;
  data: unknown;
}

export interface StackLayer {
  /** The kind of instrument ("astrid-synth", "nyx", "olive-bass"). */
  kind: string;
  on: boolean;
  mute: boolean;
  solo: boolean;
  octave: number;
  semitones: number;
  low: number;
  high: number;
  level: number;
  /** Its instrument's sound, when saved with sounds. */
  sound?: SoundEnvelope;
}

export interface StackData {
  v: 1;
  layers: StackLayer[];
}

/** What is here to play: the Studio's instruments that take keys, in tab order. */
export interface Here {
  instance: string;
  type: string;
}

/** The kind of an instance id ("astrid-synth#2" → "astrid-synth"). */
export const kindOf = (instance: string): string => instance.split("#")[0] ?? instance;

/** The stack now, by kind; `sounds` (instance → its Preset) adds each layer's sound. */
export function captureStack(
  layers: readonly Layer[],
  here: readonly Here[],
  sounds?: ReadonlyMap<string, SoundEnvelope>,
): StackData {
  return {
    v: 1,
    layers: layers.flatMap((l): StackLayer[] => {
      const kind = l.target
        ? (here.find((h) => h.instance === l.target)?.type ?? kindOf(l.target))
        : l.wants;
      if (!kind) return [];
      const sound = l.target ? sounds?.get(l.target) : undefined;
      return [
        {
          kind,
          on: l.on,
          mute: l.mute,
          solo: l.solo,
          octave: l.octave,
          semitones: l.semitones,
          low: l.low,
          high: l.high,
          level: l.level,
          ...(sound ? { sound } : {}),
        },
      ];
    }),
  };
}

/** A stored stack, checked (it may come from a file or a link). */
export function readStack(raw: unknown): StackData | null {
  if (!raw || typeof raw !== "object") return null;
  const list = (raw as { layers?: unknown }).layers;
  if (!Array.isArray(list)) return null;
  const layers = list.slice(0, 4).flatMap((x): StackLayer[] => {
    if (!x || typeof x !== "object") return [];
    const k = (x as { kind?: unknown }).kind;
    if (typeof k !== "string" || !k || k.length > 40) return [];
    // The same checks as a saved Layers state.
    const [l] = readState({ layers: [{ ...(x as object), target: k }] }).layers;
    if (!l) return [];
    const s = (x as { sound?: unknown }).sound;
    const sound =
      s &&
      typeof s === "object" &&
      typeof (s as SoundEnvelope).format === "string" &&
      "data" in (s as object)
        ? (s as SoundEnvelope)
        : undefined;
    return [
      {
        kind: k,
        on: l.on,
        mute: l.mute,
        solo: l.solo,
        octave: l.octave,
        semitones: l.semitones,
        low: l.low,
        high: l.high,
        level: l.level,
        ...(sound ? { sound } : {}),
      },
    ];
  });
  return { v: 1, layers };
}

/** Whether a stack carries any instrument's sound. */
export const hasSounds = (stack: StackData): boolean => stack.layers.some((l) => !!l.sound);

/** The stack placed on what is here: layers (new ids), and for each one placed with a sound, where it goes. */
export function placeStack(
  stack: StackData,
  here: readonly Here[],
): { layers: Layer[]; sounds: { instance: string; sound: SoundEnvelope }[] } {
  const taken = new Set<string>();
  const sounds: { instance: string; sound: SoundEnvelope }[] = [];
  const soundFor = new Set<string>();
  const layers = stack.layers.map((s) => {
    const ofKind = here.filter((h) => h.type === s.kind);
    const free = ofKind.find((h) => !taken.has(h.instance));
    const pick = free ?? ofKind[0] ?? null;
    if (pick) taken.add(pick.instance);
    // One sound per instrument: the first layer placed on it gives it.
    if (pick && s.sound && !soundFor.has(pick.instance)) {
      soundFor.add(pick.instance);
      sounds.push({ instance: pick.instance, sound: s.sound });
    }
    return newLayer(pick?.instance ?? null, {
      on: s.on,
      mute: s.mute,
      solo: s.solo,
      octave: s.octave,
      semitones: s.semitones,
      low: s.low,
      high: s.high,
      level: s.level,
      ...(pick ? {} : { wants: s.kind }),
    });
  });
  return { layers, sounds };
}

/** Whether the layers now still play the stack (same kinds, settings), sounds aside: "Edited" when not. */
export function sameStack(a: StackData, b: StackData): boolean {
  const strip = (s: StackData) => JSON.stringify(s.layers.map(({ sound: _s, ...rest }) => rest));
  return strip(a) === strip(b);
}

/** A stack's line in the library and under the name: "Synth · Synth +1 oct · Bass to B3". */
export function stackLine(stack: StackData, names: (kind: string) => string): string {
  return stack.layers
    .map((l) => {
      const bits = [names(l.kind)];
      if (l.octave) bits.push(`${l.octave > 0 ? "+" : "−"}${Math.abs(l.octave)} oct`);
      if (l.semitones) bits.push(`${l.semitones > 0 ? "+" : "−"}${Math.abs(l.semitones)}`);
      const full = l.low <= LOWEST && l.high >= HIGHEST;
      if (!full)
        bits.push(
          l.low <= LOWEST
            ? `to ${noteShort(l.high)}`
            : l.high >= HIGHEST
              ? `from ${noteShort(l.low)}`
              : `${noteShort(l.low)}–${noteShort(l.high)}`,
        );
      if (!l.on) bits.push("(off)");
      return bits.join(" ");
    })
    .join(" · ");
}
const NAMES = ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];
const noteShort = (m: number) => `${NAMES[m % 12]}${Math.floor(m / 12) - 1}`;

const S = "astrid-synth";
const all = {
  on: true,
  mute: false,
  solo: false,
  octave: 0,
  semitones: 0,
  low: LOWEST,
  high: HIGHEST,
  level: 0.8,
};
const lay = (kind: string, patch: Partial<StackLayer> = {}): StackLayer => ({
  kind,
  ...all,
  ...patch,
});

/** The factory stacks (board "Layers — presets"): the Studio's own instruments, no sounds (each keeps its own). */
export const FACTORY_STACKS: readonly {
  id: string;
  name: string;
  category: string;
  tags: string[];
  data: StackData;
}[] = [
  {
    id: "octave-pad",
    name: "Octave Pad",
    category: "Pads",
    tags: ["octaves"],
    data: { v: 1, layers: [lay(S), lay(S, { octave: 1, level: 0.65 })] },
  },
  {
    id: "piano-over-strings",
    name: "Piano over Strings",
    category: "Keys",
    tags: ["piano", "strings"],
    data: { v: 1, layers: [lay("nyx"), lay(S, { octave: -1, level: 0.6 })] },
  },
  {
    id: "split-bass-keys",
    name: "Split: Bass | Keys",
    category: "Splits",
    tags: ["split"],
    data: { v: 1, layers: [lay("olive-bass", { high: 59 }), lay(S, { low: 60 })] },
  },
  {
    id: "organ-drawbars",
    name: "Organ Drawbars",
    category: "Keys",
    tags: ["organ", "octaves"],
    data: {
      v: 1,
      layers: [
        lay(S, { octave: -1, level: 0.7 }),
        lay(S),
        lay(S, { octave: 1, level: 0.6 }),
        lay(S, { semitones: 19 - 12, octave: 1, level: 0.45 }),
      ],
    },
  },
  {
    id: "fifth-stack",
    name: "Fifth Stack",
    category: "Leads",
    tags: ["fifths"],
    data: { v: 1, layers: [lay(S), lay(S, { semitones: 7, level: 0.65 })] },
  },
  {
    id: "sub-under-lead",
    name: "Sub under Lead",
    category: "Bass",
    tags: ["sub"],
    data: { v: 1, layers: [lay(S), lay("olive-bass", { octave: -1, level: 0.75 })] },
  },
  {
    id: "shimmer",
    name: "Shimmer",
    category: "Textures",
    tags: ["bright", "octaves"],
    data: {
      v: 1,
      layers: [
        lay(S),
        lay(S, { octave: 1, level: 0.55 }),
        lay(S, { octave: 1, semitones: 7, level: 0.4 }),
        lay("nyx", { octave: 2, level: 0.35 }),
      ],
    },
  },
];
