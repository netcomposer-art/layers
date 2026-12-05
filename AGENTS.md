# AGENTS.md: Layers

For AI agents (and people) working in this repo. The spec is `specs/layers.md` in Peter's NetComposer project.

## What this is

LAYERS (Peter, 2026-12-04; mockup "Layers — one keyboard plays several instruments", approved with "a little bit
more saturated and then build it"): a Studio module. The keys and MIDI played while its tab shows go to up to four
layers; each layer plays an instrument at its own octave, semitones, key range and level, through the Studio's
`playNote` (the instrument plays it as its own MIDI keys would, so it lights, sounds and is reported as played). It
makes no sound of its own and has no Mix strip. Vite and TypeScript, no framework, nc-ui kit.

## Commands

```sh
pnpm install --frozen-lockfile
pnpm typecheck
pnpm lint          # biome, then nc-ui's ui-guard (0 raw colours / px against ui-guard.json)
pnpm test          # vitest
pnpm build         # tsc + vite build into dist/
pnpm build:site    # dist/ + BUILD.txt for netcomposer.art (tools/pull-app.mjs layers there)
```

## Rules

- **The playing logic is pure** (`src/layers.ts`, tested): what a key plays on each layer, and what its release lets go.
- **Vendored library, never edited here:** `vendor/nc-ui`, with a `VENDORED_FROM` line. Change it in its own repo,
  merge, then re-vendor.
- **Look (Peter):** elegance, Swiss precision; ASTRID's greys; each layer one of four quiet colours of one weight
  (nc-ui `layer-1` … `layer-4`: slate, mauve, clay, sand). Rectangles with small rounded corners, never pills. No
  green. **Tokens only.**
