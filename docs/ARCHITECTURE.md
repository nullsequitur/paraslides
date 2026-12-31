# paraslides: Architecture Specification

> **paraslides** (*parallel* decks for extra slides, *parallax* depth, and *paragliding* through 3D slides all at once) is a zero-dependency, browser-native, modular 3D presentation engine.

## 1. Architectural Pattern: Hexagonal (Ports & Adapters)

The project strictly separates the **Core Domain** (navigation state, coordinate
geometry, transition rules, configuration schema, and theme token modeling) from
external concerns (DOM rendering, keyboard inputs, network/theme loading, file
formats, and parsers).

### Core Principles

1. **Zero-Dependency Core:** The Core Domain (`src/core/`) is written in pure,
   environment-agnostic JavaScript. It has zero references to `window`,
   `document`, CSSOM, HTML tags, `fetch`, Markdown, or LaTeX.
2. **HTML-First Portability:** The runtime executes natively in any modern web
   browser using ES modules and CSS Cascade Layers with zero external runtime
   dependencies or bundler lock-in.
3. **Strict Modularity:** Every feature — navigation presets, unified command &
   theme menu, color themes, HUD, presenter orb, overview map, fullscreen, hash
   routing, print flattening, math rendering, and presenter tools — is an
   independent adapter wired through ports and composed by
   `src/runtime/bootstrap.js`. Removing or replacing any module never breaks the
   Core presentation engine.
4. **Sparse Data Representation:** The underlying data model and DOM only store
   slides that actually exist. No dummy or cloned nodes are generated to pad
   empty coordinates.

---

## 2. System Layers

### A. Core Domain (`src/core/` — Inside the Hexagon)

- **Deck Topology Model (`model.js`):** Branded, immutable structural tree
  (`Sections -> Pages -> Detours`) with validation and boundary queries.
- **Navigation State Machine (`state.js`):** Tracks active coordinates
  `(y, x, z)`, operating mode (`MAIN` vs. `DETOUR`), sticky column tracking
  (`desiredX`, `isStickyEol`), and cursor memory (`lastX`, `lastZ`).
- **Command Processor (`navigator.js`):** Deterministic transition functions
  supporting configurable `continuousWrap`, `verticalMemory`
  (`stickyColumn` | `sectionMemory`), and pluggable custom command handlers.
- **Extensible Configuration Schema (`config.js`):** Schema-validated defaults,
  finite-bound clamping, and `registerConfigSection()` for plugin modules.
- **Theme Domain Model (`theme.js`):** Pure canonical theme descriptors,
  built-in Albedo 4-flavor palettes, Albedo-to-paraslides semantic token
  mapping, Albedo `manifest.json` parser, CSS value sanitization, and safe
  GitHub release/raw URL resolution.

### B. Ports (`src/ports/` — Hexagonal Interfaces)

- **Inbound Ports (Driving the Core):**
  - `input.js` (`NavigationCommandPort`): Command dispatcher, FIFO re-entrant
    dispatch queue, custom command registration, and re-exported `COMMANDS`.
  - `loader.js` (`DeckLoaderPort`): Format-agnostic deck loader registry
    guaranteeing branded immutable topology output.
- **Outbound & Coordination Ports:**
  - `output.js` (`StateSubscriberPort`): Payload invariant validation and
    error-isolated subscriber registry.
  - `serialization.js` (`SerializationPort`): Registry exporting topologies to
    JSON, Markdown, LaTeX Beamer, or custom formats.
  - `theme.js` (`ThemePort`): Pure theme registry, active/auto resolution,
    pluggable loader dispatch, and subscriber broadcast.
  - `ui.js` (`UICoordinatorPort`): Exclusive overlay stack (Overview Map vs.
    Modular Menu), deck input suspension predicate, mutually exclusive tool
    groups (Laser Spotlight vs. Telestrator), and shared UI flags.

### C. Adapters (`src/adapters/` — Outside the Hexagon)

- **Input Adapters (`src/adapters/input/`):**
  - `key-sequence.js`: Pure bounded count-prefix and multi-key sequence buffer.
  - `vim-keys.js`: Composable keybinding presets (`vim`, `arrows`, `chrome`,
    `presenter`) driven strictly through `ports/input.js` and `ports/ui.js`.
  - `hash-router.js`: Bidirectional `#y/x/z` URL hash router.
  - `vim-extension-advisory.js`: Heuristic browser extension conflict detector
    and accessible advisory banner.
- **Parser Adapters (`src/adapters/parsers/`):**
  - `dom-loader.js`: Hydrates Core Topology from semantic HTML.
  - `config-loader.js`: Parses and validates declarative `#paraslides-config`.
  - `markdown.js`: XSS-hardened Markdown inbound/outbound translator.
  - `latex.js`: Bidirectional LaTeX Beamer translator with escaping.
  - `math.js`: Safe TextNode-splitting LaTeX math renderer (KaTeX / fallback).
- **Theme Adapters (`src/adapters/theme/`):**
  - `albedo-loader.js`: Albedo manifest loader and inline custom theme loader.
  - `github-loader.js`: Opt-in runtime GitHub release/raw and safe URL loader.
  - `dom-theme-applier.js`: Applies `data-theme`, `color-scheme`, scoped
    `@layer paraslides-theme` CSS, `prefers-color-scheme` sync, and optional
    `localStorage` persistence.
- **Render Adapters (`src/adapters/render/`):**
  - `viewport.js`, `hud.js`, `presenter-orb.js`, `map-mode.js`, `menu.js`
    (unified modular command & theme palette with pluggable panels),
    `fullscreen.js`, `print.js`, `cursor-auto-hide.js`, `laser-pointer.js`,
    `telestrator.js`.

### D. Runtime Assembler & Layered Styles

- **`src/runtime/bootstrap.js`:** `createModuleRegistry()` and
  `mountPresentation()` assembling all enabled modules with uniform
  `{ id, enabled, mount, destroy }` lifecycles.
- **`src/styles/`:** Layered CSS modules (`@layer paraslides-base, paraslides-theme, paraslides-components, paraslides-user`) built on vendored Albedo tokens (`src/themes/albedo/`).

---

## 3. Directory & Module Boundaries

```text
paraslides/
├── index.html                        # Standalone Albedo-themed demo deck
├── scripts/
│   ├── build-pages.mjs               # Static GitHub Pages bundle & verifier
│   └── sync-themes.mjs               # Build-time Albedo GitHub Release sync
├── .github/workflows/
│   ├── ci.yml                        # Test & vendored theme verification
│   └── pages.yml                     # Sync Albedo release & deploy Pages
├── src/
│   ├── core/                         # Pure domain logic (Zero DOM/fetch/CSS)
│   │   ├── model.js
│   │   ├── state.js
│   │   ├── navigator.js
│   │   ├── config.js
│   │   └── theme.js
│   ├── ports/                        # Hexagonal interfaces & registries
│   │   ├── input.js
│   │   ├── output.js
│   │   ├── loader.js
│   │   ├── serialization.js
│   │   ├── theme.js
│   │   └── ui.js
│   ├── runtime/
│   │   └── bootstrap.js              # Modular presentation assembler
│   ├── adapters/
│   │   ├── input/                    # key-sequence, vim-keys, hash-router, advisory
│   │   ├── parsers/                  # dom-loader, config-loader, markdown, latex, math
│   │   ├── theme/                    # albedo-loader, github-loader, dom-theme-applier
│   │   └── render/                   # viewport, hud, presenter-orb, map-mode, menu,
│   │                                 # fullscreen, print, cursor-auto-hide,
│   │                                 # laser-pointer, telestrator
│   ├── styles/                       # Layered semantic CSS modules
│   └── themes/albedo/                # Vendored Albedo snapshot (synced on deploy)
└── tests/                            # Native node:test suites mirroring src/
```

---

## 4. Architectural Constraints

- **Never** reference `window`, `document`, DOM elements, `fetch`, or CSSOM
  inside `src/core/` or `src/ports/`.
- **Never** hardcode keybindings inside the state machine; Core only understands
  abstract command intents.
- **Never** hardcode theme colors inside render adapters or component CSS; use
  semantic CSS custom properties (`--bg-main`, `--fg-main`, `--accent-main`,
  `--accent-detour`, `--surface-*`, `--border-*`).
- **Always** coordinate overlays and mutually exclusive tools via
  `src/ports/ui.js` rather than cross-adapter DOM queries.
- **Always** keep state transitions deterministic and synchronous so unit tests
  verify all rules without a browser.
