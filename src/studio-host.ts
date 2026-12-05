/**
 * Layers' side of the Studio bridge (nc-studio src/bridge.ts): the instruments it can play (those that take MIDI
 * keys), the keys and MIDI played while its tab shows, and playNote to sound a note on another instance as its own
 * MIDI keys would. Standalone (no Studio) it gets null.
 */

export interface StudioTarget {
  readonly instance: string;
  readonly name: string;
  readonly type: string;
  readonly n: number;
  readonly takesKeys?: boolean;
}

export type MidiIn =
  | { kind: "note"; note: number; velocity: number; on: boolean; at: number }
  | { kind: "release-all" }
  | { kind: string };

export interface StudioHost {
  readonly instance?: string;
  storageKey?(base: string): string;
  notesTargets?(): StudioTarget[];
  onNotesTargets?(listener: () => void): () => void;
  playKeys?(codes: readonly string[]): () => void;
  onStudioTyping?(listener: (typing: boolean) => void): () => void;
  midiIn?(
    handler: (message: MidiIn) => void,
    options?: { keys?: boolean; pads?: boolean },
  ): () => void;
  /** Another instance's Preset (its whole state), or null. */
  instancePreset?(target: string): Promise<{ format: string; v?: number; data: unknown } | null>;
  /** Put a Preset into another instance, as a Scene Load does. */
  setInstancePreset?(
    target: string,
    envelope: { format: string; v?: number; data: unknown },
  ): Promise<boolean>;
  /** Add an instrument to the Studio (its tab not shown): the new instance's id, or null. */
  addInstrument?(request: { v: 1; type: string }): string | null;
  /** This module's state for Scenes. */
  providePreset?(provider: {
    format: string;
    version?: number;
    get(): unknown;
    set(data: unknown): void;
  }): void;
  playNote?(
    target: string,
    note: { note: number; velocity: number; on: boolean } | { kind: "release-all" },
  ): boolean;
}
interface StudioApi {
  readonly version: number;
  attach(app: string, options?: { instance?: number }): StudioHost | null;
}

/** This frame's instance number in the Studio (`?instance=2`), 1 by default. */
function instanceNumber(): number {
  try {
    const n = Number(new URLSearchParams(location.search).get("instance"));
    return Number.isInteger(n) && n > 1 ? n : 1;
  } catch {
    return 1;
  }
}

/** Attach to the Studio as Layers (null: standalone, or a Studio without playNote). */
export function studioHost(): StudioHost | null {
  try {
    if (typeof window === "undefined" || window.parent === window) return null;
    const api = (window.parent as Window & { ncStudio?: StudioApi }).ncStudio;
    const host =
      api && api.version === 1 ? api.attach("layers", { instance: instanceNumber() }) : null;
    return host && typeof host.playNote === "function" ? host : null;
  } catch {
    return null;
  }
}
