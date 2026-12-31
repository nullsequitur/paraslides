# paraslides

> **paraslides** (*parallel* decks for extra slides, *parallax* depth, and *paragliding* through 3D slides all at once) is a browser-native HTML presentation engine with Vim navigation, attached detour tracks, and Albedo themes. No runtime dependencies, no required build step.

**[Live Interactive Manual &rarr;](https://paraslides.nullsequitur.com)**

---

## Features

- **3-Axis Deck Topology:**
  - **Y-Axis (`y` — Sections):** Vertical sequence of sections.
  - **X-Axis (`x` — Pages):** Horizontal sequence of slides inside section `y`.
  - **Z-Axis (`z` — Detour Track):** Linear sequence of backup or appendix slides attached directly to a parent slide `(y, x)`, kept off the main track until opened.
- **Modular Subsystems (`mountPresentation`):** Navigation presets, command/theme menu, themes, HUD, status orb, overview map, fullscreen, hash routing, print layouts, math hooks, and presenter tools are independent modules wired through ports. Any module can be disabled or replaced.
- **Albedo Themes & Custom Palettes:**
  - Ships with all four **Albedo** palettes from [`nullsequitur/albedo`](https://github.com/nullsequitur/albedo): **Umbra** (default dark), **Penumbra** (lifted dark), **Antumbra** (warm paper light), and **Corona** (crisp light), plus **Auto** (`prefers-color-scheme`).
  - **Build-Time Theme Sync:** [`.github/workflows/pages.yml`](./.github/workflows/pages.yml) runs `scripts/sync-themes.mjs` on deploy to fetch the latest `nullsequitur/albedo` release, falling back to the vendored snapshot in `src/themes/albedo/` if no release is reachable.
  - **Custom & Remote Themes:** Declare inline token themes in `#paraslides-config`, load local CSS/JSON files, or opt into runtime `github:owner/repo` / HTTPS themes (`"allowRemote": true`).
- **Command, Theme & Help Menu (<kbd>M</kbd> / <kbd>:</kbd> / <kbd>?</kbd>):** Modal palette with built-in **Themes**, **Actions**, and **Help** (shortcut cheat sheet + active options) panels, extensible via `menu.registerPanel(...)`.
- **Vim & Arrow Navigation:** Composable keybinding presets (`vim`, `arrows`, `chrome`, `presenter`) with numeric counts (`[count]key`), `gg`/`G`, `0`/`$`, configurable `continuousWrap`, and selectable `verticalMemory` (`stickyColumn` or `sectionMemory`).
- **Decoupled Dock, HUD (<kbd>b</kbd>) & Status Orb (<kbd>B</kbd>):** Shared `.paraslides-dock` container holding the fixed-width statusline HUD and ambient corner orb side-by-side.
- **Presenter Tools:**
  - **Laser Spotlight (<kbd>p</kbd>):** Pointer dot colored to the active track and theme.
  - **Fading Telestrator (<kbd>t</kbd> / <kbd>c</kbd>):** Freehand HTML5 canvas annotations that dissolve over time (mutually exclusive with the laser spotlight).
  - **Cursor Auto-Hide:** Hides an idle cursor in fullscreen mode (<kbd>f</kbd>) after a configurable delay.
- **2D Overview Map (<kbd>m</kbd>):** Grid view of all sections and pages with Vim navigation and click-to-jump.
- **Hash Routing (`#y/x/z`) & Print-to-PDF (`main`, `interleaved`, `appendix`):** Direct slide URLs and theme-matched (or optional light-paper) print flattening that suppresses presenter chrome.
- **Format Translators:** Parse and serialize Markdown (`#`, `---`, `+++`) and LaTeX Beamer (`\section`, `frame`, `depthframe`), plus a safe TextNode-splitting math adapter (`$` and `$$`) that delegates to KaTeX or MathJax when present and renders styled fallback markup otherwise (native browser MathML also works directly in HTML).
- **Hexagonal Architecture:** Pure JS core (`src/core/`) and ports (`src/ports/`) with zero DOM or network dependencies, paired with browser adapters (`src/adapters/`), `src/runtime/`, and `@layer`-scoped CSS (`src/styles/`).

---

## Quick Start

Because [`index.html`](./index.html) loads native ES modules (`<script type="module">`), serve the directory over a local HTTP server (browsers restrict ES module imports over `file://`):

```bash
# Using Python
python3 -m http.server 8000

# Or Node / npx
npx serve .
```

Then open `http://localhost:8000` in any modern browser.

---

## Navigation Controls (Vim Document Metaphor)

paraslides treats your slide deck like an open document in Vim: **Sections are Rows** and **Pages are Columns**.

| Key | Alternative | Action in Main Track (`z === 0`) | Action in Detour Mode (`z > 0`) |
| :--- | :--- | :--- | :--- |
| **`l`** | `ArrowRight` | Next column (`x + 1`, wraps to next row when `continuousWrap` is enabled) | Next detour slide (`z + 1`) |
| **`h`** | `ArrowLeft` | Previous column (`x - 1`, wraps to prev row when `continuousWrap` is enabled) | Previous detour slide (`z - 1`) |
| **`j`** | `ArrowDown` | Next row (`y + 1`, uses `stickyColumn` or `sectionMemory`) | **Locked** (quiet no-op; vertical arrows dimmed) |
| **`k`** | `ArrowUp` | Previous row (`y - 1`, uses `stickyColumn` or `sectionMemory`) | **Locked** (quiet no-op; vertical arrows dimmed) |
| **`Space`** / **`Enter`** | — | **Linear next slide** (advances forward across pages & rows) | Next detour slide / exit to next main slide |
| **`i`** | — | **Enter Detour** (resumes `lastZ[y][x]`) | No-op (already in Detour) |
| **`I`** | `Shift + i` | **Reset Detour Memory** for current page | Reset detour to `z = 1` |
| **`o`** | `Escape` | No-op (`Escape` still dismisses overlays & tools) | **Exit Detour** (returns to parent slide) |
| **`?`** | — | **Toggle Shortcut Cheat Sheet & Options** | **Toggle Shortcut Cheat Sheet & Options** |
| **`M`** / **`:`** | — | **Toggle Modular Menu & Theme Picker** | **Toggle Modular Menu & Theme Picker** |
| **`m`** | — | **Toggle 2D Overview Map Mode** | **Toggle 2D Overview Map Mode** |
| **`f`** | — | **Toggle Fullscreen** (layered `Escape`: Overlay &rarr; Tool &rarr; Detour &rarr; Fullscreen*) | **Toggle Fullscreen** |
| **`b`** | — | **Toggle HUD Navigation Bar** | **Toggle HUD Navigation Bar** |
| **`B`** | `Shift + b` | **Toggle Presenter Status Orb** | **Toggle Presenter Status Orb** |
| **`p`** | — | **Toggle Laser Spotlight** (exclusive with Telestrator) | **Toggle Laser Spotlight** |
| **`t`** | — | **Toggle Telestrator Pen** (exclusive with Laser) | **Toggle Telestrator Pen** |
| **`c`** | — | **Clear Telestrator Drawings** | **Clear Telestrator Drawings** |
| **`0`** / **`$`** | — | Jump to row start (`x = 0`) / row end (`x = X_max`) | Jump to detour start (`z = 1`) / end (`z = Z_max`) |
| **`gg`** / **`G`** | — | Jump to top row (`y = 0`) / bottom row (`y = Y_max`) | **Locked** (quiet no-op) |
| **`[count]key`** | — | Count multiplier (e.g. `3l`, `2j`, `4gg`, clamped to `maxCount`) | Count multiplier on `h`/`l` |
| **`Ctrl + P`** | — | Print / Save to PDF (`main`, `interleaved`, or `appendix`) | Print / Save to PDF |

> \* **Layered `Escape` Precedence:** Outside fullscreen, `Escape` cancels a pending count/key sequence, closes an open Menu/Map overlay, turns off an active Laser/Telestrator tool, or exits Detour mode one layer at a time. Inside fullscreen on Chromium, Edge, and Brave (with Shields allowing Keyboard Lock), paraslides requests `navigator.keyboard.lock(['Escape'])` so short-press `Escape` follows the same stack and only exits fullscreen from Main mode once overlays and tools are closed (holding `Escape` force-exits per Chromium's safety hatch). Firefox and Safari reserve short-press `Escape` for exiting fullscreen at the browser level — <kbd>o</kbd>, <kbd>M</kbd>/<kbd>:</kbd>, <kbd>m</kbd>, <kbd>p</kbd>, and <kbd>t</kbd> keep fullscreen active in every browser.

---

## Color Themes (Albedo, Custom & GitHub)

### Built-in Albedo Flavors
| Theme ID | Mode | Character |
| :--- | :--- | :--- |
| `albedo-umbra` *(default)* | Dark | Twilight indigo background (`#171723`), amethyst primary, copper detour |
| `albedo-penumbra` | Dark | Lifted dark background (`#222231`) for brighter rooms |
| `albedo-antumbra` | Light | Warm paper (`#F6F3EA`) with indigo-graphite ink |
| `albedo-corona` | Light | Bright alabaster (`#FBFAF7`) for daylight and print |
| `auto` | System | Follows `prefers-color-scheme` (`darkFallback` / `lightFallback`) |

Press <kbd>M</kbd> or <kbd>:</kbd> (or click the HUD menu button) to switch flavors live.

### Declarative Configuration

Configure themes, navigation policies, keybinding presets, and module toggles in `<script type="application/json" id="paraslides-config">`:

```html
<script type="application/json" id="paraslides-config">
{
  "theme": {
    "active": "albedo-umbra",
    "darkFallback": "albedo-umbra",
    "lightFallback": "albedo-antumbra",
    "persist": true,
    "allowRemote": false,
    "custom": {
      "id": "my-brand",
      "label": "My Brand Dark",
      "mode": "dark",
      "tokens": {
        "--bg-main": "#10141d",
        "--fg-main": "#eef2ff",
        "--accent-main": "#7aa2f7",
        "--accent-detour": "#e0af68"
      }
    },
    "sources": [
      { "type": "albedo", "url": "./src/themes/albedo/manifest.json" }
    ]
  },
  "navigation": {
    "continuousWrap": true,
    "countTimeoutMs": 1500,
    "verticalMemory": "stickyColumn",
    "maxCount": 100
  },
  "input": {
    "enabled": true,
    "presets": ["vim", "arrows", "chrome", "presenter"],
    "capture": true
  },
  "hud": { "enabled": true, "visible": true },
  "presenterOrb": { "enabled": true, "visible": true },
  "mapMode": { "enabled": true },
  "menu": { "enabled": true, "defaultPanel": "themes" },
  "print": { "enabled": true, "mode": "main" },
  "cursorAutoHide": { "enabled": true, "delayMs": 2500, "fullscreenOnly": true },
  "laserPointer": { "enabled": true, "size": 9, "glowSpread": 5 },
  "telestrator": { "enabled": true, "fadeDurationMs": 3000, "strokeWidth": 3 }
}
</script>
```

> **Remote Theme Gate:** Runtime fetching from `github:owner/repo` (e.g. `"github:nullsequitur/albedo@latest"`) or `https://...` URLs is blocked unless `"allowRemote": true` is explicitly set. Local relative manifests/CSS (`./src/themes/albedo/manifest.json`) and inline `"custom"` themes work offline with zero network calls.

### GitHub Pages Deployment & Build-Time Theme Sync

The interactive manual ([`index.html`](./index.html)) deploys as a static site via [`.github/workflows/pages.yml`](./.github/workflows/pages.yml).

```bash
# Assemble and verify the static GitHub Pages bundle locally into _site/
npm run build:pages

# Deploy a custom deck file as index.html in _site/
node scripts/build-pages.mjs --deck ./my-talk.html --out _site

# Fetch latest release of nullsequitur/albedo into src/themes/albedo/
npm run sync:themes

# Fetch with fallback to vendored snapshot (used by GitHub Pages deploy)
node scripts/sync-themes.mjs --allow-fallback

# Verify vendored Albedo snapshot integrity
npm run check:themes
```

On push to `main` (or manual `workflow_dispatch`, where `deck_file`, `albedo_repo`, and `albedo_ref` can be overridden), [`.github/workflows/pages.yml`](./.github/workflows/pages.yml) runs `npm test`, syncs the latest `nullsequitur/albedo` release (falling back to the vendored snapshot if unavailable), assembles and verifies `_site/` via `scripts/build-pages.mjs`, and deploys to GitHub Pages.

> **Enabling on GitHub (or a fork):** Go to **Settings &rarr; Pages &rarr; Build and deployment &rarr; Source** and select **GitHub Actions**. Assets use relative `./src/` paths, so the bundle works both on a custom subdomain (such as `https://paraslides.nullsequitur.com`) and on a project subpath (`https://<owner>.github.io/<repo>/`).

---

## Semantic HTML & Modular Bootstrap

Link the layered stylesheet (`src/styles/paraslides.css`) and mount the modular runtime in 3 lines:

```html
<html lang="en" data-theme="albedo-umbra">
<head>
  <link rel="stylesheet" href="./src/styles/paraslides.css">
</head>
<body>
  <main id="deck">
    <section class="deck-section" data-section-title="Architecture">
      <div class="deck-page">
        <article class="slide slide-main">
          <h1>Hexagonal Design</h1>
          <p>Core presentation logic is isolated from the DOM.</p>
        </article>
        <article class="slide slide-detour">
          <h1>Detour 1: Deep Dive</h1>
          <p>Supplementary depth slide.</p>
        </article>
      </div>
    </section>
  </main>

  <aside id="hud"></aside>

  <script type="module">
    import { mountPresentation } from './src/runtime/bootstrap.js';

    const app = mountPresentation('#deck', {
      injectStyles: false
      // excludeModules: ['presenterOrb'],
      // modules: [{ id: 'myPlugin', mount(ctx) { ... return { destroy() {} }; } }]
    });
  </script>
</body>
</html>
```

---

## Authoring in Markdown & LaTeX Beamer

### Markdown (`#`, `---`, `+++`)
- `# Section Title`: Splits sections (`Y`-axis)
- `---`: Splits pages (`X`-axis; fenced code blocks & YAML frontmatter are preserved)
- `+++`: Splits attached detour slides (`Z`-axis)

```javascript
import { parseMarkdownToTopology, parseMarkdownToHTML } from './src/adapters/parsers/markdown.js';

const topology = parseMarkdownToTopology(markdownSource);
const html = parseMarkdownToHTML(markdownSource);
```

### LaTeX Beamer (`\section`, `frame`, `depthframe`)
```javascript
import { parseLatexToTopology, serializeTopologyToLatex } from './src/adapters/parsers/latex.js';

const topology = parseLatexToTopology(latexSource);
const texString = serializeTopologyToLatex(topology);
```

### Outbound Serialization Port
Import format adapters (or call `registerLatexSerializer` / `registerMarkdownSerializer`) to register them on the serialization port:

```javascript
import { serializeDeck } from './src/ports/serialization.js';
import './src/adapters/parsers/latex.js';
import './src/adapters/parsers/markdown.js';

const beamerCode = serializeDeck(topology, 'latex');
const markdownCode = serializeDeck(topology, 'markdown');
const jsonCode = serializeDeck(topology, 'json');
```

---

## Testing

Run the test suite using Node's built-in test runner (`node:test`, zero external test dependencies):

```bash
npm test
```

The unit and integration suite covers:
- Topology bounds, navigation state machine invariants, config schema validation, and theme domain rules
- Navigation, Theme, UI Coordinator, DeckLoader, and Serialization ports
- Keybinding presets, sequence buffer, hash router, and Vim extension advisory
- Markdown, LaTeX Beamer, Math, DOM, and Config parsers
- Albedo, custom, and remote theme loaders, DOM applier, and build-time sync/Pages scripts
- Viewport, HUD, Presenter Orb, Overview Map, Menu, Fullscreen, Print, Cursor Auto-Hide, Laser Spotlight, and Telestrator adapters
- End-to-end `mountPresentation` bootstrap and standalone `index.html` integration.

---

## Architecture & Documentation

- [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md): Hexagonal boundaries, ports, modular runtime, and directory rules.
- [`docs/DOMAIN_SPEC.md`](./docs/DOMAIN_SPEC.md): 3-axis coordinate geometry, cursor memory strategies, and transition matrix.
- [`docs/HTML_SCHEMA.md`](./docs/HTML_SCHEMA.md): Semantic DOM structure, layered CSS contract, Albedo tokens, and declarative config schema.
- [`docs/ROADMAP.md`](./docs/ROADMAP.md): Completed phases and roadmap.
- [`docs/WORKFLOW.md`](./docs/WORKFLOW.md): Multi-agent sprint dispatch protocol.

---

## License

MIT
