/**
 * LAYERS (Peter, 2026-12-04; mockup "Layers — one keyboard plays several instruments", "build it"): one keyboard plays
 * up to four instruments at once. Each layer has its instrument, octave, semitones, the keys it plays and a level. The
 * keys and MIDI played while its tab shows go to every layer that sounds; each instrument plays its share as its own
 * MIDI keys would (the Studio's playNote), so it lights, sounds and is reported as played there (LUPA records each).
 *
 * Look: ASTRID's greys; each layer one of four quiet colours of one weight (nc-ui layer-1 … 4: slate, mauve, clay,
 * sand). Swiss: one grid, hairlines, quiet type. Tokens only.
 */
import {
  FAV_CODES,
  HIGHEST,
  LOWEST,
  type Layer,
  type LayersState,
  MAX_LAYERS,
  OCTAVE_DOWN,
  OCTAVE_RANGE,
  OCTAVE_UP,
  PLAY_CODES,
  Player,
  SEMITONE_RANGE,
  keyNote,
  levelText,
  newLayer,
  noteName,
  readState,
  signed,
  sounds,
} from "./layers";
import { type Fold, createFold, stackStore } from "./presets-ui";
import {
  STACK_FORMAT,
  type SoundEnvelope,
  captureStack,
  hasSounds,
  placeStack,
  readStack,
  sameStack,
  stackLine,
} from "./stacks";
import { type MidiIn, type StudioTarget, studioHost } from "./studio-host";
import "./style.css";

type Attrs = Record<string, string | undefined>;
function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Attrs = {},
  ...children: (Node | string | null | false)[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined) el.setAttribute(k, v);
  for (const c of children) if (c !== null && c !== false) el.append(c);
  return el;
}

const host = studioHost();

// ---- state (saved with the Studio: storageKey scopes it to this instance)
const KEY = host?.storageKey?.("netcomposer.layers.v1") ?? "netcomposer.layers.v1";
function load(): LayersState {
  try {
    const raw = localStorage.getItem(KEY);
    return readState(raw ? JSON.parse(raw) : null);
  } catch {
    return readState(null);
  }
}
const state = load();
function save(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* private mode: the layers last this visit */
  }
}

// ---- the instruments it can play: those that take MIDI keys
let targets: StudioTarget[] = [];
function readTargets(): void {
  targets = (host?.notesTargets?.() ?? []).filter((t) => t.takesKeys === true);
}
const nameOf = (id: string | null) =>
  id === null ? "—" : (targets.find((t) => t.instance === id)?.name ?? id);
const brandOf = (type: string): string =>
  type.startsWith("astrid")
    ? "ASTRID"
    : type.startsWith("nyx")
      ? "NYX"
      : type.startsWith("olive")
        ? "OLIVE"
        : type.startsWith("petra")
          ? "PETRA"
          : type.toUpperCase();

// ---- playing
const player = new Player((out) => {
  host?.playNote?.(out.target, { note: out.note, velocity: out.velocity, on: out.on });
});
let typing = false;
host?.onStudioTyping?.((t) => {
  typing = t;
});
host?.playKeys?.(PLAY_CODES);

function isField(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === "INPUT" || el.tagName === "SELECT" || el.tagName === "TEXTAREA");
}
document.addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || typing || isField(e.target)) return;
  if (e.code === OCTAVE_DOWN || e.code === OCTAVE_UP) {
    e.preventDefault();
    if (e.repeat) return;
    state.keysOctave = Math.min(7, Math.max(1, state.keysOctave + (e.code === OCTAVE_UP ? 1 : -1)));
    save();
    paintTop();
    return;
  }
  const fav = FAV_CODES.indexOf(e.code);
  if (fav >= 0) {
    e.preventDefault();
    if (!e.repeat) loadFav(fav);
    return;
  }
  const note = keyNote(e.code, state.keysOctave);
  if (note === null) return;
  e.preventDefault();
  if (e.repeat) return;
  player.press(note, 0.8, state.layers, state.hold);
  paintLive();
});
document.addEventListener("keyup", (e) => {
  // Every key's release, whatever the octave now: the note it started is what it let go.
  for (let o = 1; o <= 7; o++) {
    const note = keyNote(e.code, o);
    if (note !== null && player.keys().includes(note)) player.lift(note, state.hold);
  }
  paintLive();
});
host?.midiIn?.(
  (m: MidiIn) => {
    if (m.kind === "release-all") {
      player.releaseAll();
      paintLive();
      return;
    }
    if (m.kind !== "note") return;
    const n = m as { note: number; velocity: number; on: boolean };
    if (n.on) player.press(n.note, n.velocity, state.layers, state.hold);
    else player.lift(n.note, state.hold);
    paintLive();
  },
  { keys: true },
);
const panic = () => {
  player.releaseAll();
  for (const t of new Set(state.layers.map((l) => l.target)))
    if (t) host?.playNote?.(t, { kind: "release-all" });
  paintLive();
};
window.addEventListener("pagehide", () => player.releaseAll());
window.addEventListener("blur", () => {
  // Keys can't be let go while the page has no focus: nothing sticks (Hold keeps what it holds).
  if (!state.hold) {
    player.releaseAll();
    paintLive();
  }
});

// ---- page
const app = document.getElementById("app") as HTMLElement;
const header = h(
  "header",
  { class: "nc-page-hd" },
  h(
    "div",
    {},
    h(
      "h1",
      { class: "nc-page-title" },
      "LAYERS ",
      h("span", { class: "nc-page-sep" }, "/"),
      " ONE KEYBOARD, EVERY INSTRUMENT ",
      h("span", { class: "nc-page-sep" }, "/"),
      " ",
      h("span", { class: "nc-mono" }, "01"),
    ),
    h("p", { class: "nc-page-sub" }, "A TRIKI module."),
  ),
);
const top = h("div", { class: "ly-top" });
const keyboard = h("div", { class: "ly-kbd", "aria-label": "Where each layer plays" });
const rows = h("div", { class: "ly-rows" });
const sentence = h("p", { class: "ly-sentence" });
const notes = h(
  "div",
  { class: "ly-notes" },
  h(
    "p",
    {},
    h("strong", {}, "Your keys"),
    " While this tab shows, your computer keys (A to ', Z and X for the octave) and MIDI keys play every layer. Each instrument sounds its share as its own keys would, lights and is recorded there.",
  ),
  h(
    "p",
    {},
    h("strong", {}, "Keys"),
    " drag a band's ends under the keyboard to set the keys a layer plays. ",
    h("strong", {}, "Level"),
    " scales the velocity it sends.",
  ),
  h(
    "p",
    {},
    h("strong", {}, "Load"),
    " four layers on a chord is four times the voices: the Studio's load meter shows it.",
  ),
);
const foldHost = h("div", { class: "ly-fold-host" });
const section = h("section", { class: "ly-module" }, top, foldHost, keyboard, rows, sentence);
app.append(
  header,
  h(
    "main",
    { class: "nc-page-body ly-body" },
    host
      ? section
      : h(
          "p",
          { class: "ly-intro" },
          "Open this in the Studio: Layers plays the instruments there, several at once from one keyboard.",
        ),
    notes,
  ),
);

// ---- the top line
const status = h("span", { class: "ly-status" });
const holdBtn = h("button", { class: "ly-quiet", type: "button", "data-ly": "hold" }, "Hold");
const panicBtn = h("button", { class: "ly-quiet", type: "button", "data-ly": "panic" }, "Panic");
holdBtn.addEventListener("click", () => {
  state.hold = !state.hold;
  if (!state.hold) player.holdOff();
  save();
  paintTop();
  paintLive();
});
panicBtn.addEventListener("click", panic);
const prevBtn = h(
  "button",
  { class: "ly-step", type: "button", "aria-label": "Previous preset", "data-ly": "prev" },
  "‹",
);
const nextBtn = h(
  "button",
  { class: "ly-step", type: "button", "aria-label": "Next preset", "data-ly": "next" },
  "›",
);
const nowName = h("span", { class: "ly-now-name", "data-ly": "now" });
const nowLine = h("span", { class: "ly-now-line" });
const presetsBtn = h(
  "button",
  { class: "ly-quiet", type: "button", "data-ly": "presets-toggle", "aria-expanded": "false" },
  "Presets ▸",
);
prevBtn.addEventListener("click", () => fold().lib.step(-1));
nextBtn.addEventListener("click", () => fold().lib.step(1));
presetsBtn.addEventListener("click", () => {
  const open = !foldOpen;
  foldOpen = open;
  try {
    localStorage.setItem("netcomposer.layers.presets-open.v1", open ? "1" : "0");
  } catch {}
  paintFold();
});
top.append(
  h("span", { class: "ly-name" }, "LAYERS"),
  h("span", { class: "ly-now" }, prevBtn, nowName, nextBtn),
  nowLine,
  h("span", { class: "ly-gap" }),
  h("span", { class: "ly-oct", "data-ly": "octave" }),
  presetsBtn,
  holdBtn,
  panicBtn,
);
keyboard.prepend(h("div", { class: "ly-status-line" }, status));
function paintTop(): void {
  const live = state.layers.filter((l) => sounds(l, state.layers));
  const names = [...new Set(live.map((l) => l.target))].length;
  const held = player.keys();
  status.textContent = !host
    ? ""
    : !state.layers.length
      ? "Add a layer to start"
      : `Your keys and MIDI play ${names} instrument${names === 1 ? "" : "s"}${held.length ? ` · ${held.map(noteName).join(" ")} held` : ""}`;
  holdBtn.setAttribute("aria-pressed", String(state.hold));
  const cur = currentPreset();
  nowName.textContent = cur ? `${cur.edited ? "Edited · " : ""}${cur.name}` : "Your stack";
  const rec = cur ? stackStore().get(cur.id) : null;
  const pad = cur ? state.favs.findIndex((f) => f?.id === cur.id) : -1;
  nowLine.textContent = rec
    ? [
        rec.category,
        rec.source === "factory" ? "Factory" : rec.source === "mine" ? "Mine" : "Shared",
        ...(pad >= 0 ? [`Fav ${(pad + 1) % 10}`] : []),
        ...(hasSounds(readStack(rec.data) ?? { v: 1, layers: [] }) ? ["with sounds"] : []),
      ].join(" · ")
    : "";
  const oct = top.querySelector<HTMLElement>("[data-ly='octave']");
  if (oct) oct.textContent = `A = C${state.keysOctave} · Z X`;
}

// ---- the keyboard and the bands
const FIRST = 24; // C1
const LAST = 107; // B7
const isWhite = (m: number) => [0, 2, 4, 5, 7, 9, 11].includes(((m % 12) + 12) % 12);
const whites: number[] = [];
for (let m = FIRST; m <= LAST; m++) if (isWhite(m)) whites.push(m);
const W = whites.length;
const keyLeft = (m: number): number => {
  if (isWhite(m)) return (whites.indexOf(m) / W) * 100;
  return ((whites.indexOf(m - 1) + 0.64) / W) * 100;
};
const keyEls = new Map<number, HTMLElement>();
const keysRow = h("div", { class: "ly-keys" });
for (const m of whites) {
  const k = h("div", { class: "ly-key ly-white", "data-note": String(m) });
  k.style.left = `${keyLeft(m)}%`;
  k.style.width = `${100 / W}%`;
  if (m % 12 === 0) k.append(h("span", { class: "ly-key-name" }, noteName(m)));
  keysRow.append(k);
  keyEls.set(m, k);
}
for (let m = FIRST; m <= LAST; m++) {
  if (isWhite(m)) continue;
  const k = h("div", { class: "ly-key ly-black", "data-note": String(m) });
  k.style.left = `${keyLeft(m)}%`;
  k.style.width = `${(100 / W) * 0.62}%`;
  keysRow.append(k);
  keyEls.set(m, k);
}
// Played by mouse or touch too (Peter, 2026-12-05: "Make the layers keyboard playable by mouse click"): press a key,
// slide across for a glissando, let go to release. Lower on a key plays louder, as on a piano.
let mouseNote: number | null = null;
function keyUnder(x: number, y: number): { note: number; velocity: number } | null {
  const el = document.elementFromPoint(x, y)?.closest<HTMLElement>(".ly-key");
  if (!el || !keysRow.contains(el)) return null;
  const r = el.getBoundingClientRect();
  const depth = r.height ? Math.min(1, Math.max(0, (y - r.top) / r.height)) : 0.6;
  return { note: Number(el.dataset.note), velocity: 0.45 + 0.5 * depth };
}
function mouseTo(k: { note: number; velocity: number } | null): void {
  if (k?.note === mouseNote) return;
  if (mouseNote !== null) player.lift(mouseNote, state.hold);
  mouseNote = k?.note ?? null;
  if (k) player.press(k.note, k.velocity, state.layers, state.hold);
  paintLive();
}
keysRow.addEventListener("pointerdown", (e) => {
  if (e.button !== 0) return;
  const k = keyUnder(e.clientX, e.clientY);
  if (!k) return;
  e.preventDefault();
  keysRow.setPointerCapture(e.pointerId);
  mouseTo(k);
});
keysRow.addEventListener("pointermove", (e) => {
  if (mouseNote === null || !keysRow.hasPointerCapture(e.pointerId)) return;
  mouseTo(keyUnder(e.clientX, e.clientY));
});
const mouseUp = () => mouseTo(null);
keysRow.addEventListener("pointerup", mouseUp);
keysRow.addEventListener("pointercancel", mouseUp);
keysRow.addEventListener("lostpointercapture", mouseUp);
const bands = h("div", { class: "ly-bands" });
keyboard.append(
  h(
    "div",
    { class: "ly-kbd-head" },
    h("span", {}, "Click or drag across the keys to play · drag a band's ends to set its keys"),
    h("span", {}, "□ the note it sounds"),
  ),
  keysRow,
  bands,
);
const edgeLeft = (m: number) => keyLeft(Math.max(FIRST, isWhite(m) ? m : m - 1));
const edgeRight = (m: number) => {
  const w = isWhite(m) ? m : m + 1;
  return Math.min(100, keyLeft(Math.min(LAST, w)) + 100 / W);
};
/** The key under a point of the bands, as a fraction across them. */
function keyAt(fraction: number): number {
  const i = Math.min(W - 1, Math.max(0, Math.floor(fraction * W)));
  return whites[i];
}
let dragging = false;
const keysText = (l: Layer) =>
  l.low <= LOWEST && l.high >= HIGHEST ? "All" : `${noteName(l.low)} – ${noteName(l.high)}`;
function paintBands(): void {
  if (dragging) return;
  bands.replaceChildren();
  state.layers.forEach((l, i) => {
    const lane = h("div", { class: "ly-lane", "data-layer": l.id });
    lane.style.setProperty("--ly-c", `var(--nc-ui-layer-${i + 1})`);
    if (!sounds(l, state.layers)) lane.classList.add("ly-off");
    const band = h("div", { class: "ly-band" });
    const a = h("div", {
      class: "ly-end ly-end-lo",
      "data-ly": `low-${i + 1}`,
      role: "slider",
      "aria-label": `Layer ${i + 1} lowest key`,
      "aria-valuetext": noteName(l.low),
      tabindex: "0",
    });
    const b = h("div", {
      class: "ly-end ly-end-hi",
      "data-ly": `high-${i + 1}`,
      role: "slider",
      "aria-label": `Layer ${i + 1} highest key`,
      "aria-valuetext": noteName(l.high),
      tabindex: "0",
    });
    band.append(a, b);
    lane.append(band);
    const place = () => {
      const lo = Math.max(FIRST, l.low);
      const hi = Math.min(LAST, l.high);
      band.style.left = `${edgeLeft(lo)}%`;
      band.style.width = `${Math.max(0, edgeRight(hi) - edgeLeft(lo))}%`;
      a.setAttribute("aria-valuetext", noteName(l.low));
      b.setAttribute("aria-valuetext", noteName(l.high));
    };
    place();
    const drag = (end: "low" | "high") => (ev: PointerEvent) => {
      ev.preventDefault();
      const el = ev.currentTarget as HTMLElement;
      el.setPointerCapture(ev.pointerId);
      const move = (e: PointerEvent) => {
        const r = bands.getBoundingClientRect();
        const k = keyAt((e.clientX - r.left) / r.width);
        if (end === "low") l.low = Math.min(k, l.high);
        else l.high = Math.max(k, l.low);
        // The ends of the piano stretch to the whole range.
        if (l.low <= FIRST) l.low = LOWEST;
        if (l.high >= whites[W - 1]) l.high = HIGHEST;
        // In place: a repaint would drop the end being dragged.
        place();
        const cell = rows.querySelector<HTMLElement>(`[data-ly='keys-${i + 1}']`);
        if (cell) cell.textContent = keysText(l);
        paintSentence();
      };
      dragging = true;
      const up = () => {
        dragging = false;
        el.removeEventListener("pointermove", move);
        el.removeEventListener("pointerup", up);
        el.removeEventListener("pointercancel", up);
        save();
      };
      el.addEventListener("pointermove", move);
      el.addEventListener("pointerup", up);
      el.addEventListener("pointercancel", up);
    };
    a.addEventListener("pointerdown", drag("low"));
    b.addEventListener("pointerdown", drag("high"));
    const step = (end: "low" | "high") => (e: KeyboardEvent) => {
      const d = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
      if (!d) return;
      e.preventDefault();
      e.stopPropagation();
      if (end === "low") l.low = Math.min(l.high, Math.max(LOWEST, l.low + d));
      else l.high = Math.max(l.low, Math.min(HIGHEST, l.high + d));
      save();
      paint();
    };
    a.addEventListener("keydown", step("low"));
    b.addEventListener("keydown", step("high"));
    for (const m of player.sounding().get(l.id) ?? []) {
      if (m < FIRST || m > LAST) continue;
      const dot = h("div", { class: "ly-sound" });
      dot.style.left = `${keyLeft(m) + (isWhite(m) ? 50 / W : (100 / W) * 0.31)}%`;
      lane.append(dot);
    }
    bands.append(lane);
  });
}

// ---- the rows
const head = h(
  "div",
  { class: "ly-head" },
  h("span", {}, "#"),
  h("span", {}, ""),
  h("span", {}, "Plays"),
  h("span", {}, "Octave"),
  h("span", {}, "Semitones"),
  h("span", {}, "Keys"),
  h("span", {}, "Level"),
  h("span", {}, ""),
);
function stepper(
  label: string,
  value: number,
  range: number,
  id: string,
  set: (v: number) => void,
): HTMLElement {
  const minus = h(
    "button",
    { class: "ly-step", type: "button", "aria-label": `${label} down` },
    "−",
  );
  const plus = h("button", { class: "ly-step", type: "button", "aria-label": `${label} up` }, "+");
  const out = h("span", { class: "ly-mono", "data-ly": id }, signed(value));
  minus.disabled = value <= -range;
  plus.disabled = value >= range;
  minus.addEventListener("click", () => set(value - 1));
  plus.addEventListener("click", () => set(value + 1));
  return h("div", { class: "ly-stepper" }, minus, out, plus);
}
function change(l: Layer, patch: Partial<Layer>): void {
  Object.assign(l, patch);
  save();
  paint();
}
/** "Add Sampler" on a layer waiting for a kind this Studio doesn't have (it takes the new one when it arrives). */
function addFor(l: Layer): HTMLElement | null {
  if (l.target || !l.wants || !host?.addInstrument) return null;
  const kind = l.wants;
  const b = h(
    "button",
    { class: "ly-quiet", type: "button", "data-ly": `add-${kind}` },
    `Add ${kindName(kind)}`,
  );
  b.addEventListener("click", () => {
    const id = host.addInstrument?.({ v: 1, type: kind });
    if (!id) foldMade?.say(`This Studio can't add a ${kindName(kind)} here.`);
  });
  return b;
}
function paintRows(): void {
  rows.replaceChildren(head);
  state.layers.forEach((l, i) => {
    const row = h("div", { class: "ly-row", "data-layer": l.id, "data-row": String(i + 1) });
    row.style.setProperty("--ly-c", `var(--nc-ui-layer-${i + 1})`);
    if (!sounds(l, state.layers)) row.classList.add("ly-off");
    const on = h(
      "button",
      { class: "ly-quiet", type: "button", "data-ly": `on-${i + 1}`, "aria-pressed": String(l.on) },
      l.on ? "On" : "Off",
    );
    on.addEventListener("click", () => {
      change(l, { on: !l.on });
    });
    const pick = h("select", {
      class: "nc-select ly-pick",
      "aria-label": `Layer ${i + 1} plays`,
      "data-ly": `plays-${i + 1}`,
    });
    if (!l.target)
      pick.append(
        h(
          "option",
          { value: "" },
          l.wants ? `Wants a ${kindName(l.wants)}: none here` : "Pick an instrument",
        ),
      );
    for (const t of targets) {
      const o = h("option", { value: t.instance }, `${t.name} · ${brandOf(t.type)}`);
      if (t.instance === l.target) o.selected = true;
      pick.append(o);
    }
    if (l.target && !targets.some((t) => t.instance === l.target)) {
      const o = h("option", { value: l.target }, `${l.target} (not here)`);
      o.selected = true;
      pick.append(o);
    }
    pick.addEventListener("change", () => change(l, { target: pick.value || null }));
    const level = h("input", {
      class: "nc-range ly-level",
      type: "range",
      min: "0",
      max: "1",
      step: "0.01",
      "aria-label": `Layer ${i + 1} level`,
      "data-ly": `level-${i + 1}`,
    });
    level.value = String(l.level);
    const levelOut = h("span", { class: "ly-mono ly-level-out" }, levelText(l.level));
    level.addEventListener("input", () => {
      l.level = Number(level.value);
      levelOut.textContent = levelText(l.level);
      save();
    });
    const mute = h(
      "button",
      {
        class: "ly-quiet",
        type: "button",
        "aria-pressed": String(l.mute),
        "data-ly": `mute-${i + 1}`,
      },
      "M",
    );
    const solo = h(
      "button",
      {
        class: "ly-quiet",
        type: "button",
        "aria-pressed": String(l.solo),
        "data-ly": `solo-${i + 1}`,
      },
      "S",
    );
    const remove = h(
      "button",
      {
        class: "ly-quiet",
        type: "button",
        "aria-label": `Remove layer ${i + 1}`,
        "data-ly": `remove-${i + 1}`,
      },
      "×",
    );
    mute.addEventListener("click", () => change(l, { mute: !l.mute }));
    solo.addEventListener("click", () => change(l, { solo: !l.solo }));
    remove.addEventListener("click", () => {
      state.layers = state.layers.filter((x) => x !== l);
      save();
      paint();
    });
    row.append(
      h("span", { class: "ly-mono ly-n" }, String(i + 1)),
      on,
      h("div", { class: "ly-plays" }, h("span", { class: "ly-sq" }), pick, addFor(l)),
      stepper(`Layer ${i + 1} octave`, l.octave, OCTAVE_RANGE, `octave-${i + 1}`, (v) =>
        change(l, { octave: v }),
      ),
      stepper(`Layer ${i + 1} semitones`, l.semitones, SEMITONE_RANGE, `semis-${i + 1}`, (v) =>
        change(l, { semitones: v }),
      ),
      h("span", { class: "ly-mono", "data-ly": `keys-${i + 1}` }, keysText(l)),
      h("div", { class: "ly-level-cell" }, level, levelOut),
      h("div", { class: "ly-ms" }, mute, solo, remove),
    );
    rows.append(row);
  });
  const add = h(
    "button",
    { class: "ly-quiet ly-add", type: "button", "data-ly": "add" },
    "+ Add layer",
  );
  add.disabled = state.layers.length >= MAX_LAYERS;
  add.addEventListener("click", () => {
    // A new layer plays the first instrument not yet layered (else the first).
    const used = new Set(state.layers.map((l) => l.target));
    const t = targets.find((x) => !used.has(x.instance)) ?? targets[0];
    state.layers.push(newLayer(t?.instance ?? null));
    save();
    paint();
  });
  rows.append(
    h(
      "div",
      { class: "ly-add-line" },
      add,
      h(
        "span",
        { class: "ly-hint" },
        `up to ${MAX_LAYERS} · any instrument in the Studio that takes keys`,
      ),
    ),
  );
}

// ---- the sentence
function paintSentence(): void {
  sentence.replaceChildren();
  if (!state.layers.length) {
    sentence.textContent =
      "Add a layer: your keys will play its instrument, and every other layer's with it.";
    return;
  }
  const held = player.keys();
  const what = held.length ? held.map(noteName).join(" ") : "A key";
  sentence.append(`${what}: `);
  state.layers.forEach((l, i) => {
    if (i) sentence.append(i === state.layers.length - 1 ? ", and " : ", ");
    const parts: string[] = [];
    if (l.octave)
      parts.push(
        `${Math.abs(l.octave) === 1 ? "an octave" : `${Math.abs(l.octave)} octaves`} ${l.octave > 0 ? "up" : "down"}`,
      );
    if (l.semitones)
      parts.push(`${signed(l.semitones)} semitone${Math.abs(l.semitones) === 1 ? "" : "s"}`);
    const keys =
      l.low <= LOWEST && l.high >= HIGHEST
        ? ""
        : l.low <= LOWEST
          ? `, up to ${noteName(l.high)}`
          : l.high >= HIGHEST
            ? `, from ${noteName(l.low)}`
            : `, ${noteName(l.low)} to ${noteName(l.high)}`;
    const span = h("span", { class: "ly-word" });
    span.style.setProperty("--ly-c", `var(--nc-ui-layer-${i + 1})`);
    span.textContent = `${nameOf(l.target)} ${parts.length ? parts.join(", ") : "as played"}${keys}`;
    if (!sounds(l, state.layers)) {
      span.classList.add("ly-word-off");
      span.textContent += l.on
        ? l.mute
          ? " (muted)"
          : !l.target
            ? ""
            : " (not soloed)"
        : " (off)";
    }
    sentence.append(span);
  });
  sentence.append(".");
}

// ---- live: the keys held, the notes sounding
function paintLive(): void {
  const held = new Set(player.keys());
  for (const [m, el] of keyEls) el.classList.toggle("ly-held", held.has(m));
  paintTop();
  paintBands();
  paintSentence();
}
function paint(): void {
  paintTop();
  paintBands();
  paintRows();
  paintSentence();
  paintLive();
}

// ---- presets (Peter, 2026-12-05: "Layers needs presets"; board "Layers — presets", approved)
let foldOpen = (() => {
  try {
    return localStorage.getItem("netcomposer.layers.presets-open.v1") === "1";
  } catch {
    return false;
  }
})();
let foldMade: Fold | null = null;
/** The instruments here, by kind, in tab order. */
const here = () => targets.map((t) => ({ instance: t.instance, type: t.type }));
const KIND_NAMES: Record<string, string> = {
  "astrid-synth": "Synth",
  nyx: "Sampler",
  "olive-bass": "Bass",
  "petra-rhythm": "Rhythm",
  calliope: "Generator",
};
const kindName = (kind: string) => KIND_NAMES[kind] ?? brandOf(kind);
/** Each layer's instrument's sound, read from the Studio (Save as… with sounds). */
const soundCache = new Map<string, SoundEnvelope>();
async function refreshSounds(): Promise<void> {
  if (!state.withSounds || !host?.instancePreset) return;
  const ids = [...new Set(state.layers.map((l) => l.target).filter((t): t is string => !!t))];
  await Promise.all(
    ids.map(async (id) => {
      const env = await host.instancePreset?.(id);
      if (env && typeof env.format === "string") soundCache.set(id, env as SoundEnvelope);
      else soundCache.delete(id);
    }),
  );
}
function currentPreset(): { id: string; name: string; edited: boolean } | null {
  if (!state.preset) return null;
  const rec = stackStore().get(state.preset.id);
  const stack = rec ? readStack(rec.data) : null;
  const edited = !stack || !sameStack(captureStack(state.layers, here()), stack);
  return { id: state.preset.id, name: rec?.name ?? state.preset.name, edited };
}
function fold(): Fold {
  foldMade ??= createFold({
    h,
    capture: () => captureStack(state.layers, here(), state.withSounds ? soundCache : undefined),
    refreshSounds,
    withSounds: () => state.withSounds,
    setWithSounds: (on) => {
      state.withSounds = on;
      save();
    },
    load: (rec) => void loadPreset(rec),
    current: () => {
      const c = currentPreset();
      return c ? { id: c.id, edited: c.edited } : null;
    },
    favs: () => state.favs,
    setFav: (pad, rec) => {
      if (pad < 0 || pad >= state.favs.length) return;
      state.favs[pad] = rec ? { id: rec.id, name: rec.name } : null;
      save();
      paintTop();
    },
    by: () => {
      try {
        return localStorage.getItem("netcomposer.presets.by.v1") ?? "";
      } catch {
        return "";
      }
    },
    setBy: (by) => {
      try {
        localStorage.setItem("netcomposer.presets.by.v1", by);
      } catch {}
    },
    onSaved: (rec) => {
      state.preset = { id: rec.id, name: rec.name };
      save();
      paintTop();
      foldMade?.paint();
    },
  });
  return foldMade;
}
function paintFold(): void {
  presetsBtn.textContent = foldOpen ? "Presets ▾" : "Presets ▸";
  presetsBtn.setAttribute("aria-expanded", String(foldOpen));
  presetsBtn.setAttribute("aria-pressed", String(foldOpen));
  if (foldOpen) {
    const f = fold();
    if (f.el.parentElement !== foldHost) foldHost.replaceChildren(f.el);
    f.paint();
    void refreshSounds();
  } else foldHost.replaceChildren();
}
/** Load a stack: its layers on what is here, then each instrument's sound when it carries them. */
async function loadPreset(rec: { id: string; name: string; data: object }): Promise<void> {
  const stack = readStack(rec.data);
  if (!stack) {
    foldMade?.say(`"${rec.name}" can't be read.`);
    return;
  }
  player.releaseAll();
  const placed = placeStack(stack, here());
  state.layers = placed.layers;
  state.preset = { id: rec.id, name: rec.name };
  save();
  paint();
  foldMade?.paint();
  const waiting = placed.layers.filter((l) => l.wants).map((l) => kindName(l.wants ?? ""));
  const notes: string[] = [];
  if (waiting.length)
    notes.push(`Waiting for ${[...new Set(waiting)].join(", ")}: add one to play every layer.`);
  if (placed.sounds.length && host?.setInstancePreset) {
    foldMade?.say(
      [
        ...notes,
        `Loading ${placed.sounds.length} sound${placed.sounds.length === 1 ? "" : "s"}…`,
      ].join(" "),
    );
    const ok = await Promise.all(
      placed.sounds.map((p) => host.setInstancePreset?.(p.instance, p.sound) ?? false),
    );
    const failed = ok.filter((x) => !x).length;
    notes.push(
      failed
        ? `${ok.length - failed} of ${ok.length} sounds loaded; ${failed === 1 ? "one instrument" : `${failed} instruments`} kept ${failed === 1 ? "its" : "their"} own.`
        : `${ok.length} sound${ok.length === 1 ? "" : "s"} loaded.`,
    );
  }
  foldMade?.say(notes.join(" "));
}
function loadFav(pad: number): void {
  const f = state.favs[pad];
  if (!f) return;
  const rec = stackStore().get(f.id);
  if (rec) void loadPreset(rec);
  else foldMade?.say(`"${f.name}" is no longer in the library.`);
}
/** A layer waiting for a kind takes the first instrument of that kind that arrives. */
function fillWants(): boolean {
  let changed = false;
  const taken = new Set(state.layers.map((l) => l.target).filter(Boolean));
  for (const l of state.layers) {
    if (l.target || !l.wants) continue;
    const ofKind = targets.filter((t) => t.type === l.wants);
    const pick = ofKind.find((t) => !taken.has(t.instance)) ?? ofKind[0];
    if (!pick) continue;
    l.target = pick.instance;
    l.wants = undefined;
    taken.add(pick.instance);
    changed = true;
  }
  if (changed) save();
  return changed;
}
void stackStore().ready.then(() => paintTop());
// Scenes keep Layers too (its stack and Favs), as each instrument's Preset.
host?.providePreset?.({
  format: STACK_FORMAT,
  version: 1,
  get: () => JSON.parse(JSON.stringify(state)),
  set: (data) => {
    const next = readState(data);
    player.releaseAll();
    Object.assign(state, next);
    save();
    paint();
    foldMade?.paint();
  },
});

readTargets();
fillWants();
// A first visit starts with one layer on the first instrument that takes keys.
if (host && !state.layers.length && targets.length) {
  state.layers.push(newLayer(targets[0].instance));
  save();
}
host?.onNotesTargets?.(() => {
  const before = JSON.stringify(targets);
  readTargets();
  const filled = fillWants();
  if (filled || JSON.stringify(targets) !== before) paint();
});
paint();
paintFold();
