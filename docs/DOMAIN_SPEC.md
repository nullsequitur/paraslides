# paraslides: Domain Specification & State Machine

## 1. Spatial Topology & Coordinate Model

The presentation uses a **sparse hierarchical tree** mapped across three logical
dimensions (no dense matrix padding):

- **Y-Axis (`y` — Sections):** Vertical sequence of top-level sections, indexed
  `0` to `Y_max`.
- **X-Axis (`x` — Pages):** Horizontal sequence of primary slides within section
  `y`, indexed `0` to `X_max(y)`.
- **Z-Axis (`z` — Detour / Backup Sequence):** Optional linear sequence of
  supplementary slides attached to parent coordinate `(y, x)`:
  - `z = 0`: Primary slide on the **Main Track**.
  - `z > 0`: Detour slide `z` (`1 .. Z_max(y, x)`) inside that page's **Detour
    Track**.

---

## 2. Operating Modes

1. **`MAIN_MODE` (`z === 0`):**
   - Navigating the primary presentation grid (`Y` and `X` axes).
   - Visual state uses the active theme's **Primary Hue** (`--accent-main`).
2. **`DETOUR_MODE` (`z > 0`):**
   - Stepped inside the supplementary sequence attached to `(y, x)`.
   - Horizontal navigation (`MOVE_LEFT` / `MOVE_RIGHT`) scrubs through
     `z = 1 .. Z_max(y, x)`.
   - Vertical navigation (`MOVE_UP` / `MOVE_DOWN` / `JUMP_*_ROW`) is **strictly
     locked** (no-op on coordinates; emits `verticalLockedAttempt: true`).
   - Visual state shifts to the active theme's **Detour Hue**
     (`--accent-detour`).

---

## 3. State Variables & Cursor Memory

```text
State {
  y: Integer,                  // Current section index (0 <= y <= Y_max)
  x: Integer,                  // Current page index within section y
  z: Integer,                  // 0 for Main Track; >= 1 for Detour index
  mode: 'MAIN' | 'DETOUR',     // Derived strictly from (z === 0 ? 'MAIN' : 'DETOUR')
  desiredX: Integer,           // Finite target column for Vim sticky-column alignment
  isStickyEol: Boolean,        // True after JUMP_END ($) until horizontal move
  lastX: Array<Integer>,       // Last visited x index for each section y
  lastZ: Array<Array<Integer>> // Last visited z index (>= 1) for each (y, x)
}
```

### Configurable Navigation Policies (`config.navigation`)

- **`verticalMemory` (`'stickyColumn'` default | `'sectionMemory'`):**
  - `'stickyColumn'` (Vim document default): Vertical jumps (`j`, `k`, `gg`, `G`)
    align to `min(desiredX, X_max(new_y))`, or `X_max(new_y)` when `isStickyEol`
    is active.
  - `'sectionMemory'`: Vertical jumps restore `min(lastX[new_y], X_max(new_y))`.
- **`continuousWrap` (`true` default | `false`):**
  - `true`: `MOVE_RIGHT` at `x = X_max(y)` wraps to `(y + 1, 0, 0)`, and
    `MOVE_LEFT` at `x = 0` wraps to `(y - 1, X_max(y - 1), 0)`.
  - `false`: Strict stop at section boundaries (`x = 0` and `x = X_max(y)`).
- **Detour Memory (`lastZ[y][x]`):** Persists the last visited `z` index on exit
  so `ENTER_DETOUR` resumes where you left off. `COMMAND_RESET_DETOUR_MEMORY`
  (`I`) or `{ type: COMMAND_ENTER_DETOUR, reset: true }` resets to `z = 1`.

---

## 4. Navigation Commands & Transition Matrix

| Command | Default Keybind | Behavior in `MAIN_MODE` (`z === 0`) | Behavior in `DETOUR_MODE` (`z > 0`) |
| :--- | :--- | :--- | :--- |
| **`MOVE_RIGHT`** | `l`, `ArrowRight` | Increment `x` (or wrap to `(y+1, 0)` if `continuousWrap`); update `desiredX` & `lastX`. | If `z < Z_max(y, x)`: increment `z`, update `lastZ[y][x]`. Else: no-op. |
| **`MOVE_LEFT`** | `h`, `ArrowLeft` | Decrement `x` (or wrap to `(y-1, X_max)` if `continuousWrap`); update `desiredX` & `lastX`. | If `z > 1`: decrement `z`, update `lastZ[y][x]`. Else: no-op. |
| **`MOVE_DOWN`** | `j`, `ArrowDown` | If `y < Y_max`: increment `y`, compute `x` via `verticalMemory`. Else: no-op. | **LOCKED** (No-op; emits `verticalLockedAttempt: true`). |
| **`MOVE_UP`** | `k`, `ArrowUp` | If `y > 0`: decrement `y`, compute `x` via `verticalMemory`. Else: no-op. | **LOCKED** (No-op; emits `verticalLockedAttempt: true`). |
| **`NEXT_SLIDE`** | `Space`, `Enter` | Advance linearly across pages and sections. | Advance `z`; at `Z_max`, advance to next main slide (or exit to `z = 0` on final slide). |
| **`ENTER_DETOUR`** | `i` | If `Z_max(y, x) > 0`: set `z = lastZ[y][x] \|\| 1` (or `1` if `reset: true`). | No-op (already in `DETOUR_MODE`). |
| **`EXIT_DETOUR`** | `o`, `Escape` | No-op (already in `MAIN_MODE`). | Set `z = 0` (returns to parent `(y, x)`). |
| **`RESET_DETOUR_MEMORY`** | `I` | Reset `lastZ[y][x] = 1` (or entire deck with `all: true`). | Reset `lastZ[y][x] = 1` and jump to `z = 1`. |
| **`JUMP_START`** | `0` | Set `x = 0`, `desiredX = 0`, `isStickyEol = false`. | Set `z = 1`, `lastZ[y][x] = 1`. |
| **`JUMP_END`** | `$` | Set `x = X_max(y)`, `desiredX = X_max(y)`, `isStickyEol = true`. | Set `z = Z_max(y, x)`, `lastZ[y][x] = z`. |
| **`JUMP_TOP_ROW`** / **`JUMP_BOTTOM_ROW`** / **`JUMP_ROW`** | `gg`, `G`, `[N]gg`, `[N]G` | Jump to `y = 0`, `y = Y_max`, or clamped `targetY` preserving `verticalMemory`. | **LOCKED** (`verticalLockedAttempt: true`). |
| **`NAVIGATE_TO`** | Hash / Map | Direct jump to valid `(y, x, z)` (no-op if invalid or omitted). | Direct jump to valid `(y, x, z)`. |
| **UI & Presenter Commands** | `m`, `M`/`:`, `?`, `f`, `b`, `B`, `p`, `t`, `c` | Emit transient feedback flags (`toggleMap`, `toggleMenu`, `toggleHelp`, `toggleFullscreen`, `toggleHud`, `toggleOrb`, `toggleLaser`, `toggleTelestrator`, `clearTelestrator`) without mutating coordinates. | Same as `MAIN_MODE`. |

Custom plugin commands can also be registered dynamically via
`dispatcher.registerCommand(name, handler)` without modifying `src/core/navigator.js`.

---

## 5. Outbound State Payload (For Renderers & HUD)

On every transition (and initial subscription hydration), the Core emits a
deeply frozen payload containing:

1. **Coordinates:** `{ y, x, z, mode, desiredX, isStickyEol }`
2. **Capabilities (`payload.capabilities` and top-level aliases):**
   - `canMoveLeft`: Boolean (`x > 0 || (continuousWrap && y > 0)` in MAIN; `z > 1` in DETOUR)
   - `canMoveRight`: Boolean (`x < X_max(y) || (continuousWrap && y < Y_max)` in MAIN; `z < Z_max(y, x)` in DETOUR)
   - `canMoveUp`: Boolean (`y > 0` in MAIN; strictly `false` in DETOUR)
   - `canMoveDown`: Boolean (`y < Y_max` in MAIN; strictly `false` in DETOUR)
   - `hasDetour`: Boolean (`Z_max(y, x) > 0`)
   - `detourCount`: Integer (`Z_max(y, x)`, invariant `z <= detourCount`)
   - `isVerticalLocked`: Boolean (`mode === 'DETOUR'`)
   - `willWrapNextSection` / `willWrapPrevSection`: Boolean (section-wrap indicators when `continuousWrap` is enabled)
   - `hasDetourLeft` / `hasDetourRight`: Boolean
3. **Feedback (`payload.feedback`):** Transient command flags (never permitted to
   overwrite core coordinate or capability keys).
