# paraslides: Development Roadmap & Feature Phases

## Guiding Development Principle

Keep the **Core Domain** pure, **Ports** explicit, and every **Adapter**
independently toggleable, swappable, and testable with zero external runtime
dependencies. Each phase leaves the repository in a clean, fully tested state.

---

## Phase 1: Core Engine & Minimal HTML Prototype (v0.1 — Complete)

- Sparse 3-axis deck topology (`Section -> Page -> Detour`), deterministic state
  machine (`MAIN_MODE` / `DETOUR_MODE`), cursor memory (`desiredX`, `lastX`,
  `lastZ`), Inbound/Outbound Ports, DOM Loader, Vim Keyboard Adapter, Viewport
  Renderer, Minimal HUD, and standalone `index.html`.

---

## Phase 2: UX Polish, Overview Map & Print Fallback (v0.2 — Complete)

- Directional HUD radar with quiet locked-axis feedback, bidirectional `#y/x/z` URL hash
  router, 2D Overview Map Mode (`m`), and Print-to-PDF layout modes (`main`,
  `interleaved`, `appendix`).

---

## Phase 3: Modular Format Translators — Markdown & LaTeX (v0.3 — Complete)

- XSS-hardened Markdown inbound/outbound translator (`#`, `---`, `+++`, fenced
  code blocks, YAML frontmatter), safe TextNode-splitting LaTeX math renderer,
  bidirectional LaTeX Beamer translator (`\section`, `frame`, `depthframe`,
  LaTeX escaping), and `SerializationPort` + `DeckLoaderPort`.

---

## Phase 4: Presenter Tools & Declarative Configuration (v0.4 — Complete)

- Extensible declarative config schema (`#paraslides-config`), fullscreen toggle
  (`f`), HUD/Orb toggles (`b`/`B`), Vim browser extension advisory, fullscreen
  cursor auto-hide, glowing laser spotlight (`p`), and fading canvas
  telestrator (`t`/`c`).

---

## Phase 5: Full Modularity, Unified Menu & Albedo Color System (v0.5 — Complete)

- **Albedo Color System Integration:** All 4 OKLCH-calibrated Albedo flavors
  (`albedo-umbra` default, `albedo-penumbra`, `albedo-antumbra`,
  `albedo-corona`) plus `auto` (`prefers-color-scheme`), vendored snapshot in
  `src/themes/albedo/`, and build-time GitHub Release sync
  (`scripts/sync-themes.mjs` + `.github/workflows/pages.yml` & `ci.yml`).
- **Custom & GitHub Themes:** Pure `src/core/theme.js` + `src/ports/theme.js`
  supporting inline custom tokens, local CSS/JSON themes, and opt-in runtime
  `github:owner/repo` / HTTPS theme loading (`theme.allowRemote: true`).
- **Unified Modular Menu (`src/adapters/render/menu.js`, `M` / `:` / `?`):**
  Pluggable panel architecture shipping with interactive **Themes**, **Actions**,
  and **Help** (`?` shortcut cheat sheet & active options) panels.
- **Modular Runtime & Decoupled Architecture:**
  - `mountPresentation()` & `createModuleRegistry()` in `src/runtime/bootstrap.js`.
  - Composable keybinding presets (`vim`, `arrows`, `chrome`, `presenter`) +
    shared `key-sequence.js`.
  - `src/ports/ui.js` overlay stack & exclusive tool coordination + shared
    `.paraslides-dock` layout.
  - Layered CSS (`src/styles/paraslides.css`) with zero hardcoded component
    colors, supporting `prefers-reduced-motion`, focus trapping/restoration, and keyboard navigation.

---

## Out of Scope (Anti-Goals)

- **No Heavy Runtime Frameworks:** Avoid React, Vue, or mandatory build steps
  for viewing presentations.
- **No Freeform Rotation Sickness:** Keep transitions strictly grid-aligned (`X`
  horizontal, `Y` vertical, `Z` depth/scale).
- **No Core Coupling:** DOM APIs, CSSOM, `fetch`, and format parsers must never
  be imported into `src/core/` or `src/ports/`.
