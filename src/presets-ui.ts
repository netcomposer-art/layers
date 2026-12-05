/**
 * Layers' Presets fold (Peter, 2026-12-05: "Layers needs presets"; board "Layers — presets", approved): the Favs (ten
 * pads, 1–0) over the Library (nc-ui preset-library: category, search, All · Factory · Mine · Shared, Save as…,
 * Import, Export). Save as… keeps each instrument's sound when "With sounds" is on (the default): those are read from
 * the Studio before the sheet saves, as a Scene reads them.
 */
import { type PresetLibrary, createPresetLibrary } from "@netcomposer/nc-ui/preset-library";
import {
  type PresetRecord,
  type PresetStore,
  createPresetStore,
  exportFile,
  importFile,
} from "@netcomposer/nc-ui/presets";
import { FAV_PADS } from "./layers";
import { FACTORY_STACKS, STACK_CATEGORIES, STACK_FORMAT, STACK_FV, type StackData } from "./stacks";

const FACTORY_DATE = "2026-12-05T00:00:00.000Z";

let store: PresetStore | null = null;
/** The one library of stacks in this browser (every Layers, in every Studio). */
export function stackStore(): PresetStore {
  store ??= createPresetStore({
    format: STACK_FORMAT,
    factory: FACTORY_STACKS.map((f) => ({
      id: `factory-${f.id}`,
      format: STACK_FORMAT,
      fv: STACK_FV,
      data: f.data,
      name: f.name,
      category: f.category,
      tags: f.tags,
      by: "TRIKI",
      created: FACTORY_DATE,
      updated: FACTORY_DATE,
    })),
  });
  return store;
}

export interface FoldOptions {
  h: <K extends keyof HTMLElementTagNameMap>(
    tag: K,
    attrs?: Record<string, string | undefined>,
    ...children: (Node | string | null | false)[]
  ) => HTMLElementTagNameMap[K];
  /** The stack now (with sounds when `withSounds()` and the cache has them). */
  capture(): StackData;
  /** Read each layer's instrument's sound now (before Save as… saves). */
  refreshSounds(): Promise<void>;
  withSounds(): boolean;
  setWithSounds(on: boolean): void;
  /** Load a stack. */
  load(rec: PresetRecord): void;
  /** The preset loaded, and whether the layers still play it. */
  current(): { id: string; edited: boolean } | null;
  favs(): ({ id: string; name: string } | null)[];
  setFav(pad: number, rec: PresetRecord | null): void;
  by(): string;
  setBy(by: string): void;
  onSaved(rec: PresetRecord): void;
}

export interface Fold {
  readonly el: HTMLElement;
  readonly lib: PresetLibrary;
  paint(): void;
  say(text: string): void;
}

export function createFold(o: FoldOptions): Fold {
  const { h } = o;
  const s = stackStore();
  const pads = h("div", { class: "ly-favs", role: "group", "aria-label": "Favs" });
  const message = h("p", { class: "ly-fold-say", role: "status" });
  const withSounds = h(
    "button",
    { class: "ly-quiet", type: "button", "data-ly": "with-sounds" },
    "Save with sounds",
  );
  withSounds.addEventListener("click", () => {
    o.setWithSounds(!o.withSounds());
    paintPads();
  });
  const lib = createPresetLibrary({
    store: s,
    categories: STACK_CATEGORIES,
    noun: "stacks",
    category: null,
    current: o.current()?.id ?? null,
    onLoad: (rec) => o.load(rec),
    capture: () => ({ format: STACK_FORMAT, fv: STACK_FV, data: o.capture() }),
    now: () => {
      const c = o.current();
      return c ? { edited: c.edited } : null;
    },
    suggestName: () => {
      const c = o.current();
      return c ? (s.get(c.id)?.name ?? "My stack") : "My stack";
    },
    by: () => o.by(),
    onSaved: (rec) => {
      if (rec.by) o.setBy(rec.by);
      o.onSaved(rec);
    },
    favs: {
      ids: () => o.favs().map((f) => f?.id ?? null),
      names: () => o.favs().map((f) => f?.name ?? null),
      put: (pad, rec) => {
        o.setFav(pad, rec);
        paintPads();
      },
    },
    importFile: async (text) => {
      const have = new Set(s.list().map((r) => r.id));
      const r = importFile(text, { format: STACK_FORMAT, have });
      if (r.presets.length) await s.put(...r.presets);
      return r.presets.length
        ? `${r.presets.length} ${r.presets.length === 1 ? "stack" : "stacks"} imported${r.problems.length ? `; ${r.problems.length} skipped` : ""}.`
        : (r.problems[0] ?? "Nothing to import.");
    },
    exportFile: () => {
      const mine = s.list().filter((r) => r.source !== "factory");
      if (!mine.length) return "Nothing of yours to export yet.";
      const url = URL.createObjectURL(new Blob([exportFile(mine)], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = "layers-presets.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      return `${mine.length} ${mine.length === 1 ? "stack" : "stacks"} exported.`;
    },
  });
  // Save as… reads each instrument's sound first, so the sheet saves what plays now.
  lib.el.addEventListener("pointerdown", () => void o.refreshSounds(), true);
  lib.el.addEventListener("focusin", () => void o.refreshSounds(), true);

  function paintPads(): void {
    const favs = o.favs();
    const on = o.current()?.id ?? null;
    pads.replaceChildren(
      ...Array.from({ length: FAV_PADS }, (_, i) => {
        const f = favs[i];
        const b = h(
          "button",
          {
            class: "ly-fav",
            type: "button",
            "data-ly": `fav-${(i + 1) % 10}`,
            "aria-label": f ? `Fav ${(i + 1) % 10}: ${f.name}` : `Fav ${(i + 1) % 10}: empty`,
            "aria-pressed": String(!!f && f.id === on),
          },
          h("span", { class: "ly-fav-key" }, String((i + 1) % 10)),
          h("span", { class: "ly-fav-name" }, f?.name ?? ""),
        );
        b.disabled = !f;
        b.addEventListener("click", () => {
          const rec = f ? s.get(f.id) : null;
          if (rec) o.load(rec);
          else if (f) say(`"${f.name}" is no longer in the library.`);
        });
        return b;
      }),
    );
    withSounds.setAttribute("aria-pressed", String(o.withSounds()));
  }
  function say(text: string): void {
    message.textContent = text;
  }
  const el = h(
    "div",
    { class: "ly-fold", "data-ly": "presets" },
    h(
      "div",
      { class: "ly-fold-head" },
      h("span", { class: "ly-label" }, "Favs · 1–0 on your keyboard"),
      h("span", { class: "ly-gap" }),
      withSounds,
    ),
    pads,
    message,
    h("div", { class: "ly-lib" }, lib.el),
  );
  void s.ready.then(() => {
    lib.paint();
    paintPads();
  });
  s.onChange(() => paintPads());
  paintPads();
  return {
    el,
    lib,
    paint: () => {
      lib.setCurrent(o.current()?.id ?? null);
      lib.paint();
      paintPads();
    },
    say,
  };
}
