# paraslides

> **paraslides** (*parallel* decks for extra slides, *parallax* depth, and *paragliding* through 3D slides all at once) is a zero-dependency, browser-native, fully modular 3D presentation engine with Vim navigation, attached detour sequences, and Albedo color theming.

**[Live Interactive Manual & Browser Preview &rarr;](https://nullsequitur.github.io/paraslides/)**

---

## Key Features

- **3-Axis Presentation Topology:**
  - **Y-Axis (`y` — Sections):** Vertical sequence of primary presentation themes.
  - **X-Axis (`x` — Pages):** Horizontal sequence of primary slides within section `y`.
  - **Z-Axis (`z` — Detour Track):** Linear sequence of supplementary, appendix, or backup slides attached directly to a parent slide `(y, x)` without cluttering the main flow.
- **Modular Everything (`mountPresentation`):** Every subsystem — navigation/input presets, unified command & theme menu, color themes, HUD, presenter orb, overview map, fullscreen, hash router, print layouts, math rendering, and presenter tools — is an independent, opt-in/out, swappable module coordinated strictly through hexagonal ports.
- **Albedo Color System + Custom & GitHub Themes:**
  - Ships with all 4 OKLCH-calibrated **Albedo** flavors from [`nullsequitur/albedo`](https://github.com/nullsequitur/albedo): **Umbra** (default deep dark), **Penumbra** (soft dark), **Antumbra** (warm archival light), and **Corona** (crisp alabaster light), plus **Auto** (`prefers-color-scheme`).
  - **Build-Time GitHub Sync:** On GitHub Pages deployment (`.github/workflows/pages.yml`), `scripts/sync-themes.mjs` automatically pulls the latest release of `nullsequitur/albedo` (gracefully falling back to the vendored snapshot if upstream hasn't published a release yet).
  - **Custom & GitHub Themes:** Define custom inline themes in `#paraslides-config`, load local CSS/JSON themes, or opt into runtime GitHub/HTTPS themes (`"allowRemote": true` + `github:owner/repo`).
- **Unified Modular Command & Theme Menu (<kbd>M</kbd> / <kbd>:</kbd>):** Pluggable modal palette hosting the interactive **Themes** panel (live swatches, light/dark badges, instant switching, persistence) and **Actions** panel (presenter tools, print modes), extensible via `menu.registerPanel(...)`.
- **Vim & Arrow Key Navigation:** Composable keybinding presets (`vim`, `arrows`, `chrome`, `presenter`) with numeric counts (`[count]key`), `gg`/`G`, `0`/`$`, configurable `continuousWrap`, and selectable vertical cursor memory (`stickyColumn` or `sectionMemory`).
- **Decoupled Dock, Minimal HUD (<kbd>b</kbd>) & Presenter Status Orb (<kbd>B</kbd>):** Shared `.paraslides-dock` flex container hosting the statusline HUD and pulsating ambient corner orb without overlap.
- **Live Presenter Tools:**
  - **Glowing Laser Spotlight (<kbd>p</kbd>):** 60fps GPU-accelerated spotlight synchronized with active theme & track hue.
  - **Ephemeral Fading Telestrator (<kbd>t</kbd> / <kbd>c</kbd>):** Smooth quadratic bezier canvas annotations that dissolve over time, mutually exclusive with the laser spotlight.
  - **Fullscreen Cursor Auto-Hide:** Fades the cursor after inactivity in fullscreen mode (<kbd>f</kbd>).
- **2D Overview Map Mode (<kbd>m</kbd>):** Bird's-eye matrix view with strict Vim navigation and click-to-jump.
- **Bidirectional URL Hash Routing (`#y/x/z`) & Print-to-PDF (`main`, `interleaved`, `appendix`):** Clean bookmarking and light-paper print flattening that suppresses all presenter chrome automatically.
- **Modular Format Translators:** Author presentations in semantic HTML, Markdown (`#`, `---`, `+++`), or LaTeX Beamer (`\section`, `frame`, `depthframe`) with XSS-safe parsing and native LaTeX math rendering (`$` and `$$`).
- **Zero External Runtime Dependencies & Strict Hexagonal Architecture:** Pure ES modules isolated across `src/core/`, `src/ports/`, `src/adapters/`, `src/runtime/`, and layered CSS (`src/styles/`).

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
| **`o`** | `Escape` | No-op | **Exit Detour** (returns to parent slide) |
| **`M`** / **`:`** | — | **Toggle Modular Menu & Theme Picker** | **Toggle Modular Menu & Theme Picker** |
| **`m`** | — | **Toggle 2D Overview Map Mode** | **Toggle 2D Overview Map Mode** |
| **`f`** | — | **Toggle Fullscreen** (layered `Escape`: Overlay &rarr; Detour &rarr; Fullscreen*) | **Toggle Fullscreen** |
| **`b`** | — | **Toggle HUD Navigation Bar** | **Toggle HUD Navigation Bar** |
| **`B`** | `Shift + b` | **Toggle Presenter Status Orb** | **Toggle Presenter Status Orb** |
| **`p`** | — | **Toggle Laser Spotlight** (exclusive with Telestrator) | **Toggle Laser Spotlight** |
| **`t`** | — | **Toggle Telestrator Pen** (exclusive with Laser) | **Toggle Telestrator Pen** |
| **`c`** | — | **Clear Telestrator Drawings** | **Clear Telestrator Drawings** |
| **`0`** / **`$`** | — | Jump to row start (`x = 0`) / row end (`x = X_max`) | Jump to detour start (`z = 1`) / end (`z = Z_max`) |
| **`gg`** / **`G`** | — | Jump to top row (`y = 0`) / bottom row (`y = Y_max`) | **Locked** (quiet no-op) |
| **`[count]key`** | — | Count multiplier (e.g. `3l`, `2j`, `4gg`, clamped to `maxCount`) | Count multiplier on `h`/`l` |
| **`Ctrl + P`** | — | Print / Save to PDF (`main`, `interleaved`, or `appendix`) | Print / Save to PDF |

> \* **Fullscreen `Escape` Precedence:** On Chromium/Edge, paraslides uses the Keyboard Lock API (`navigator.keyboard.lock(['Escape'])`) so pressing `Escape` closes open overlays (Menu / Map) first, exits Detour second, and exits Fullscreen only from Main mode with no overlays open. Firefox and Safari reserve short-press `Escape` for exiting fullscreen at the browser level by design — <kbd>o</kbd>, <kbd>M</kbd>/<kbd>:</kbd>, and <kbd>m</kbd> always work without exiting fullscreen in every browser.

---

## Color Themes (Albedo, Custom & GitHub)

### Built-in Albedo Flavors
| Theme ID | Mode | Character |
| :--- | :--- | :--- |
| `albedo-umbra` *(default)* | Dark | Deep twilight indigo canvas (`#171723`), amethyst primary, copper detour |
| `albedo-penumbra` | Dark | Lifted twilight dark (`#222231`) for brighter environments |
| `albedo-antumbra` | Light | Warm archival paper (`#F6F3EA`) with indigo-graphite ink |
| `albedo-corona` | Light | Crisp warm alabaster (`#FBFAF7`) for bright rooms & print |
| `auto` | System | Follows `prefers-color-scheme` (`darkFallback` / `lightFallback`) |

Press <kbd>M</kbd> or <kbd>:</kbd> (or click the HUD menu button) to switch flavors live with color swatch previews.

### Declarative Configuration (Custom & GitHub Themes + Modular Toggles)

Configure themes, navigation policies, keybinding presets, and every module declaratively in `<script type="application/json" id="paraslides-config">`:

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
      "github:nullsequitur/albedo@latest"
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

> **Note on Remote GitHub Themes:** Runtime fetching from `github:owner/repo` or `https://...` URLs is **opt-in** (`"allowRemote": true`). Local relative CSS/JSON URLs (`./my-theme.css`) and inline `"custom"` token themes always work offline with zero network calls.

### GitHub Pages Deployment & Build-Time Theme Sync

The interactive manual presentation ([`index.html`](./index.html)) deploys automatically as a live static web page via [`.github/workflows/pages.yml`](./.github/workflows/pages.yml).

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

On push to `main` (or manual `workflow_dispatch`, where you can also override `deck_file`, `albedo_repo`, or `albedo_ref`), [`.github/workflows/pages.yml`](./.github/workflows/pages.yml) syncs the latest `nullsequitur/albedo` release (falling back cleanly to the vendored snapshot if unavailable), runs `npm test`, assembles and verifies `_site/` via `scripts/build-pages.mjs`, and deploys to GitHub Pages.

> **Enabling on GitHub (or a fork):** Go to **Settings &rarr; Pages &rarr; Build and deployment &rarr; Source** and select **GitHub Actions**. Every push to `main` will publish the live interactive manual at `https://<owner>.github.io/<repo>/`.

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

Run the test suite using Node's native test runner (zero external test dependencies):

```bash
npm test
```

Includes **501 unit and integration tests** (100% pass rate) across 132 test suites covering:
- Pure topology bounds, state machine invariants, extensible config schema, and theme domain math
- Inbound/Outbound Navigation, Theme, UI Coordinator, DeckLoader, and Serialization ports
- Modular input presets, sequence buffer, hash router, and extension advisory
- XSS-hardened Markdown, LaTeX Beamer, Math, DOM, and Config parsers
- Albedo/Custom/GitHub theme loaders, DOM applier, and build-time sync script
- Viewport, HUD, Presenter Orb, Overview Map, Modular Menu, Fullscreen, Print, Cursor Auto-Hide, Laser Spotlight, and Ephemeral Telestrator renderers
- Full modular `mountPresentation` runtime & standalone demo integration.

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
