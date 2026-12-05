import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { ncUiLive } from "./vendor/nc-ui/vite.js";

const vendor = (path: string) => fileURLToPath(new URL(`./vendor/${path}`, import.meta.url));

// Served at netcomposer.art/layers/, next to /studio/ and the instruments (one origin: the Studio loads Layers in a
// same-origin iframe). The look comes from the one live nc-ui at /nc-ui/ (ncUiLive links it last in <head>).
export default defineConfig({
  base: "/layers/",
  plugins: [ncUiLive()],
  resolve: {
    alias: [
      {
        find: /^@netcomposer\/nc-ui\/taper$/,
        replacement: vendor("nc-ui/src/primitives/taper.js"),
      },
      {
        find: /^@netcomposer\/nc-ui\/presets$/,
        replacement: vendor("nc-ui/src/primitives/presets.js"),
      },
      {
        find: /^@netcomposer\/nc-ui\/preset-library$/,
        replacement: vendor("nc-ui/src/primitives/preset-library.js"),
      },
      { find: /^@netcomposer\/nc-ui$/, replacement: vendor("nc-ui/dist/nc-ui.min.js") },
    ],
  },
  build: {
    target: "es2022",
  },
});
