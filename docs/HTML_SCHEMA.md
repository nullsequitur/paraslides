# paraslides: HTML Schema, Visual & Theme Contract (v0.5)

## 1. Semantic DOM Hierarchy

The HTML structure mirrors the sparse 3-axis domain model
(`Section -> Page -> Slide`). No duplicate or placeholder DOM nodes are created
for empty coordinates.

```html
<html lang="en" data-theme="albedo-umbra">
  <head>
    <link rel="stylesheet" href="./src/styles/paraslides.css">
  </head>
  <body>
    <main id="deck">
      <section class="deck-section" data-section-title="Section Title">
        <div class="deck-page">
          <article class="slide slide-main">
            <h1>Primary Slide Title</h1>
            <p>Main presentation content.</p>
          </article>
          <article class="slide slide-detour">
            <h1>Detour Slide 1</h1>
            <p>Supplementary content (z = 1).</p>
          </article>
        </div>
      </section>
    </main>
    <aside id="hud"></aside>
  </body>
</html>
```

---

## 2. Structural Rules for the DOM Loader Adapter

1. **Sections (`y`):** Direct `<section class="deck-section">` children inside
   `#deck` map sequentially to `y = 0 .. Y_max` (nested outer page `<section>`
   wrappers outside `#deck` are ignored safely).
2. **Pages (`x`):** `<div class="deck-page">` children inside a section map
   sequentially to `x = 0 .. X_max(y)`.
3. **Main vs. Detour Slides (`z`):**
   - The first `<article class="slide">` inside a `.deck-page` is `z = 0`
     (`MAIN_MODE`).
   - Subsequent sibling `<article class="slide">` elements are `z = 1 .. Z_max`
     (`DETOUR_MODE`). Nested `<article>` elements inside slide content are
     ignored.

---

## 3. Layered CSS, Z-Index Scale & Albedo Color Theming

Styles are organized via CSS Cascade Layers in `src/styles/paraslides.css`:

```css
@layer paraslides-base, paraslides-theme, paraslides-components, paraslides-user;
```

- **Albedo Token Integration (`src/themes/albedo/albedo.css`):** Strictly
  namespaced `--albedo-*` tokens for `albedo-umbra`, `albedo-penumbra`,
  `albedo-antumbra`, and `albedo-corona` are mapped in `src/styles/tokens.css`
  onto paraslides semantic variables (`--bg-main`, `--fg-main`, `--accent-main`,
  `--bg-detour`, `--fg-detour`, `--accent-detour`, `--surface-*`, `--border-*`,
  `--hud-*`, `--orb-*`, `--laser-*`, `--telestrator-*`, `--syntax-*`,
  `--code-bg`).
- **Root Attributes:**
  - `<html data-theme="<id>" data-theme-mode="dark|light">` controlled by
    `dom-theme-applier.js`.
  - `#deck` reflects `data-mode="MAIN"|"DETOUR"`, `data-active-y`,
    `data-active-x`, `data-active-z`.
- **Slide State Classes:**
  - `.is-active`: Active slide at `(y, x, z)`.
  - `.is-detour-parent`: Applied to the parent `.slide-main` while viewing its
    detour track so depth-retreat transitions apply smoothly.
  - Per-section overrides on `.deck-section` (`--bg-main`, `--accent-main`)
    propagate to descendant slides cleanly.
- **Unified Z-Index Scale (`src/styles/tokens.css`):**
  - `--z-telestrator: 1500`, `--z-dock: 1800` (dock stays clickable above drawing canvas), `--z-map: 2000`,
    `--z-menu: 2500`, `--z-advisory: 3000`, `--z-pointer: 4000`.
- **Universal Print Suppression:** Every non-slide chrome element sets
  `data-paraslides-ui="true"` so `@media print` hides all presenter overlays
  automatically.

---

## 4. Modular UI Chrome Slots, HUD, Dock & Menu Contract

Presentation chrome is organized into independent, swappable slots wired strictly through `src/ports/input.js` and `src/ports/ui.js` (never coupled to each other):

- **Navigation Chrome Slot (`hud` module):** Default implementation is the fixed-width statusline HUD (`#hud`). Alternative implementations (e.g., minimal counter, progress rail, or disabled `hud.enabled: false`) swap cleanly by replacing or excluding the `'hud'` module in `mountPresentation()`.
- **Ambient Indicator Slot (`presenterOrb` module):** Default implementation is `#presenter-orb` (<kbd>B</kbd>), reflecting four semantic states mapped strictly to active theme tokens (`normal` -> `--orb-color-main`, `detour-available`/`in-detour` -> `--orb-color-detour`, `section-end` -> `--orb-color-section-end`, `detour-and-section-end` -> dual-ring core + halo). Alternative indicators (edge bar, corner dot, or disabled `presenterOrb.enabled: false`) swap cleanly via the `'presenterOrb'` module slot.

1. **Shared Dock (`.paraslides-dock`):** Optional bottom-right flex container holding
   the Navigation Chrome and Ambient Indicator slots side-by-side without CSS hacks or overlap.
2. **Coordinate Readout (`.hud-coordinates`):** Hosts `aria-live="polite"`
   (scoped to coordinates only) displaying `Col {x+1}/{totalX} · Row {y+1}/{totalY}`
   in `MAIN_MODE` and `Col {x+1}/{totalX} · Dep {z}/{detourCount}` in
   `DETOUR_MODE`.
3. **Detour Button Slot (`.hud-detour-cue`):** Keyboard-accessible (`Enter` /
   `Space`) morphing `i` / `o` control (`tabindex="-1"` when unavailable) with descriptive `aria-label`.
4. **Menu Trigger Button (`.hud-menu-btn`):** Optional trigger opening the
   unified Modular Menu (`COMMAND_TOGGLE_MENU`).
5. **Presenter Status Orb (`#presenter-orb`, <kbd>B</kbd>):** Keyboard-accessible
   ambient beacon reflecting semantic theme states (`normal`, `detour-available`,
   `in-detour`, `section-end`, `detour-and-section-end`).
6. **Unified Modular Menu (`#paraslides-menu`, <kbd>M</kbd> / <kbd>:</kbd> / <kbd>?</kbd>):**
   - `role="dialog" aria-modal="true"` with focus restoration before `aria-hidden` toggling, DOM-order focus trap, roving panel keyboard navigation (`Arrow` keys + Vim `h`/`j`/`k`/`l`), and exclusive overlay coordination via `src/ports/ui.js`.
   - Pluggable panel registry (`menu.registerPanel(...)`) shipping with built-in
     **Themes** (Albedo flavors, Auto, custom/opt-in GitHub themes),
     **Actions** (presenter tools & segmented print mode selector), and
     **Help** (<kbd>?</kbd> keyboard cheat sheet & active deck options) panels.

---

## 5. Presenter Tools & Declarative Configuration

- **Fullscreen Cursor Auto-Hide:** Applies `.is-cursor-hidden` /
  `data-cursor-hidden="true"` to `document.body` after `cursorAutoHide.delayMs`
  (also hides `#laser-spotlight` and `#telestrator-pointer`).
- **Glowing Laser Spotlight (`#laser-spotlight`, <kbd>p</kbd>)** and **Ephemeral
  Fading Telestrator (`#telestrator-canvas` + `#telestrator-pointer`,
  <kbd>t</kbd> / <kbd>c</kbd>):** Mutually exclusive via `uiCoordinator`'s
  `'pointer'` group; styled via CSS custom properties with zero hardcoded dark
  literals (legible on both dark and light themes).

### Declarative Configuration Block (`#paraslides-config`)

```html
<script type="application/json" id="paraslides-config">
{
  "theme": {
    "active": "albedo-umbra",
    "darkFallback": "albedo-umbra",
    "lightFallback": "albedo-antumbra",
    "persist": true,
    "allowRemote": false,
    "custom": null,
    "sources": []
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
    "bindings": {},
    "capture": true,
    "enableCounts": true,
    "enableSequences": true
  },
  "hud": { "enabled": true, "visible": true },
  "presenterOrb": { "enabled": true, "visible": true },
  "mapMode": { "enabled": true },
  "menu": { "enabled": true, "defaultPanel": "themes" },
  "fullscreen": { "enabled": true },
  "hashRouter": { "enabled": true, "useReplaceState": true },
  "print": { "enabled": true, "mode": "main" },
  "extensionAdvisory": { "enabled": true, "autoDismissMs": 10000 },
  "math": { "enabled": true },
  "cursorAutoHide": { "enabled": true, "delayMs": 2500, "fullscreenOnly": true },
  "laserPointer": { "enabled": true, "size": 9, "glowSpread": 5, "color": null },
  "telestrator": { "enabled": true, "fadeDurationMs": 3000, "strokeWidth": 3, "pointerSize": 14, "color": null }
}
</script>
```
