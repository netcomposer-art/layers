import { describe, expect, it } from "vitest";
import {
  type Layer,
  type NoteOut,
  Player,
  keyNote,
  newLayer,
  noteName,
  pitchFor,
  readState,
  sounds,
  voicesFor,
} from "../src/layers";

const L = (target: string, patch: Partial<Layer> = {}) => newLayer(target, patch);

describe("Layers (Peter, 2026-12-04)", () => {
  it("one key plays every layer that sounds, each at its own pitch", () => {
    const layers = [
      L("astrid-synth"),
      L("astrid-synth#2", { octave: 1, low: 60 }),
      L("nyx", { semitones: -5 }),
      L("olive-bass", { on: false, octave: -1, high: 59 }),
    ];
    expect(voicesFor(60, layers).map((v) => [v.target, v.note])).toEqual([
      ["astrid-synth", 60],
      ["astrid-synth#2", 72],
      ["nyx", 55],
    ]);
    // Below middle C: Synth 2's keys start at C4.
    expect(voicesFor(48, layers).map((v) => v.target)).toEqual(["astrid-synth", "nyx"]);
  });

  it("mute and solo, as on a mixer", () => {
    const a = L("a");
    const b = L("b", { solo: true });
    const c = L("c", { mute: true });
    expect([a, b, c].map((l) => sounds(l, [a, b, c]))).toEqual([false, true, false]);
    b.solo = false;
    expect([a, b, c].map((l) => sounds(l, [a, b, c]))).toEqual([true, true, false]);
    expect(sounds(L("x", { target: null }), [])).toBe(false);
  });

  it("keeps every pitch inside MIDI", () => {
    expect(pitchFor(L("a", { octave: 3 }), 108)).toBeNull();
    expect(pitchFor(L("a", { octave: -3 }), 21)).toBeNull();
    expect(pitchFor(L("a", { octave: -3, semitones: 12 }), 33)).toBe(9);
  });

  it("a release lets go of exactly what its key started, even after the layer changed", () => {
    const out: NoteOut[] = [];
    const p = new Player((o) => out.push(o));
    const layers = [L("a"), L("b", { octave: 1 })];
    p.press(60, 1, layers, false);
    layers[1].octave = -1;
    layers.pop();
    p.lift(60, false);
    expect(out.map((o) => `${o.target}${o.on ? "+" : "-"}${o.note}`)).toEqual([
      "a+60",
      "b+72",
      "a-60",
      "b-72",
    ]);
  });

  it("two keys on one note of one instrument: one note on, off with the last", () => {
    const out: NoteOut[] = [];
    const p = new Player((o) => out.push(o));
    const layers = [L("a"), L("a", { octave: -1 })];
    p.press(72, 1, layers, false); // a 72 and a 60
    p.press(60, 1, layers, false); // a 60 again and a 48
    p.lift(72, false);
    expect(out.filter((o) => o.note === 60).map((o) => o.on)).toEqual([true]);
    p.lift(60, false);
    expect(out.filter((o) => o.note === 60).map((o) => o.on)).toEqual([true, false]);
  });

  it("Hold keeps a chord until the next new one", () => {
    const out: NoteOut[] = [];
    const p = new Player((o) => out.push(o));
    const layers = [L("a")];
    p.press(60, 1, layers, true);
    p.press(64, 1, layers, true);
    p.lift(60, true);
    p.lift(64, true);
    expect(out.filter((o) => !o.on)).toEqual([]);
    expect(p.keys()).toEqual([60, 64]);
    p.press(62, 1, layers, true); // a new chord: the old one goes
    expect(out.filter((o) => !o.on).map((o) => o.note)).toEqual([60, 64]);
    p.lift(62, true);
    p.holdOff();
    expect(out.filter((o) => !o.on).map((o) => o.note)).toEqual([60, 64, 62]);
  });

  it("level scales the velocity", () => {
    const out: NoteOut[] = [];
    new Player((o) => out.push(o)).press(60, 0.8, [L("a", { level: 0.5 })], false);
    expect(out[0].velocity).toBeCloseTo(0.4);
  });

  it("reads a saved state, checked", () => {
    const s = readState({
      layers: [{ target: "a", octave: 9, low: 100, high: 30, level: 3 }, null, 5],
      keysOctave: 12,
      hold: true,
    });
    expect(s.layers).toHaveLength(1);
    expect(s.layers[0]).toMatchObject({ target: "a", octave: 3, low: 30, high: 100, level: 1 });
    expect(s.keysOctave).toBe(7);
    expect(s.hold).toBe(true);
    expect(readState("x").layers).toEqual([]);
  });

  it("plays the computer keys as every instrument does", () => {
    expect(keyNote("KeyA", 4)).toBe(60);
    expect(keyNote("KeyK", 3)).toBe(60);
    expect(keyNote("KeyQ", 4)).toBeNull();
    expect(noteName(63)).toBe("E♭4");
  });
});
