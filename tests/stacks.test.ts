import { describe, expect, it } from "vitest";
import { newLayer } from "../src/layers";
import {
  FACTORY_STACKS,
  captureStack,
  hasSounds,
  placeStack,
  readStack,
  sameStack,
  stackLine,
} from "../src/stacks";

const here = [
  { instance: "astrid-synth", type: "astrid-synth" },
  { instance: "nyx", type: "nyx" },
  { instance: "astrid-synth#2", type: "astrid-synth" },
];

describe("Layers' presets (Peter, 2026-12-05)", () => {
  it("a stack names kinds, and carries sounds only when asked", () => {
    const layers = [newLayer("astrid-synth#2", { octave: 1 }), newLayer("nyx")];
    const bare = captureStack(layers, here);
    expect(bare.layers.map((l) => l.kind)).toEqual(["astrid-synth", "nyx"]);
    expect(hasSounds(bare)).toBe(false);
    const withSound = captureStack(
      layers,
      here,
      new Map([["nyx", { format: "netcomposer.nyx", data: { k: 1 } }]]),
    );
    expect(withSound.layers[1].sound).toEqual({ format: "netcomposer.nyx", data: { k: 1 } });
    expect(withSound.layers[0].sound).toBeUndefined();
  });

  it("loading places each layer on what is here, in tab order, sharing when it runs out", () => {
    const stack = FACTORY_STACKS.find((s) => s.id === "organ-drawbars")!.data;
    const { layers } = placeStack(stack, here);
    expect(layers.map((l) => l.target)).toEqual([
      "astrid-synth",
      "astrid-synth#2",
      "astrid-synth",
      "astrid-synth",
    ]);
  });

  it("a kind that isn't here waits for one; the rest play", () => {
    const { layers } = placeStack(
      FACTORY_STACKS.find((s) => s.id === "split-bass-keys")!.data,
      here,
    );
    expect(layers[0]).toMatchObject({ target: null, wants: "olive-bass", high: 59 });
    expect(layers[1]).toMatchObject({ target: "astrid-synth", low: 60 });
  });

  it("one sound per instrument: the first layer on it gives it", () => {
    const s = { format: "netcomposer.synth", data: { a: 1 } };
    const t = { format: "netcomposer.synth", data: { a: 2 } };
    const stack = readStack({
      layers: [
        { kind: "astrid-synth", sound: s },
        { kind: "astrid-synth", sound: t },
        { kind: "astrid-synth", sound: t },
      ],
    })!;
    const { sounds } = placeStack(stack, here);
    expect(sounds).toEqual([
      { instance: "astrid-synth", sound: s },
      { instance: "astrid-synth#2", sound: t },
    ]);
  });

  it("reads a stack from a file, checked", () => {
    expect(readStack(null)).toBeNull();
    expect(readStack({ layers: 3 })).toBeNull();
    const s = readStack({
      layers: [
        { kind: "nyx", octave: 9, low: 90, high: 30 },
        { octave: 1 },
        { kind: "x", sound: { data: 1 } },
      ],
    })!;
    expect(s.layers).toHaveLength(2);
    expect(s.layers[0]).toMatchObject({ kind: "nyx", octave: 3, low: 30, high: 90 });
    expect(s.layers[1].sound).toBeUndefined();
  });

  it("knows when the layers still play the preset (sounds aside)", () => {
    const stack = FACTORY_STACKS[0].data;
    const { layers } = placeStack(stack, here);
    expect(sameStack(captureStack(layers, here), stack)).toBe(true);
    layers[1].octave = 2;
    expect(sameStack(captureStack(layers, here), stack)).toBe(false);
  });

  it("says what a stack does", () => {
    const names = (k: string) =>
      ({ "astrid-synth": "Synth", "olive-bass": "Bass", nyx: "Sampler" })[k] ?? k;
    expect(stackLine(FACTORY_STACKS.find((s) => s.id === "split-bass-keys")!.data, names)).toBe(
      "Bass to B3 · Synth from C4",
    );
    expect(stackLine(FACTORY_STACKS[0].data, names)).toBe("Synth · Synth +1 oct");
  });

  it("seven factory stacks, all valid", () => {
    expect(FACTORY_STACKS).toHaveLength(7);
    for (const f of FACTORY_STACKS) expect(readStack(f.data)).toEqual(f.data);
  });
});
