# Atomic Frontline — In-Match Cursor & Custom HUD Editor

This document describes the two features added to Atomic Frontline:

1. **Part 1 — the temporary (virtual) cursor** so HUD elements can be clicked during a match.
2. **Part 2 — the custom HUD editor** for arranging the interface and designing the crosshair.

---

## Part 1 — The in-match cursor

### The problem it solves

During a match the game holds **pointer lock**. That is correct for a first-person shooter: the OS arrow
is hidden and mouse movement rotates the camera. But pointer lock also means the browser routes *every*
mouse event to the locked element, so HUD buttons (map, inventory, quick slots, scoreboard, loot, chat…)
simply cannot be clicked. Exiting pointer lock with `Esc` is unreliable: most browsers refuse an
immediate re-lock after the user has released it, which leaves the player with neither a cursor nor a
working camera.

### The solution — a virtual cursor that keeps the pointer lock

The game **never leaves pointer lock** to summon the cursor. Instead it draws its own arrow as a DOM
element and moves it with the raw `movementX / movementY` deltas. Because the pointer is still locked,
the camera look never breaks and the game keeps full control of the mouse.

```
 keydown (Alt)  ──►  Input._applyCursorState()  ──►  VirtualCursor.show()
                                                        │
                             mousemove (movementX/Y) ────┤
                                                        ▼
                                              VirtualCursor moves the arrow
                                                        │
                              document.elementFromPoint(x, y) ──► synthetic
                              mousedown / mouseup / click / wheel  ──► UI element
```

* The arrow is a gold/white SVG pointer (`src/ui/VirtualCursor.js`) with four states:
  `default`, `hover`, `pressed`, `disabled`.
* It is clamped to the viewport and moves at `cursorSensitivity` (0.25× – 3×, default 1×).
* `cursorSize` (50 % – 200 %, default 100 %) scales the arrow.
* Hover is reproduced by dispatching `pointerover` / `mouseover` (and `pointerout` / `mouseout` when the
  pointer leaves), so CSS `:hover` styling still lights up.
* Clicking dispatches `pointerdown` → `mousedown` → `pointerup` → `mouseup` → `click` with the virtual
  coordinates, so sliders, drag handlers and buttons all behave normally.
* The scroll wheel is forwarded to the element under the cursor.
* Synthetic events carry an `__vcSynthetic` marker so the module never re-enters its own handlers.

### Behaviour while the cursor is up

| System | Behaviour while the cursor is summoned |
|---|---|
| Camera look (`player.look`) | **Paused** — the mouse moves the arrow, not the view |
| Firing (`winput.fire` / `firePressed`) | **Paused** — clicking a HUD button never shoots |
| ADS (`winput.aim`) | Paused |
| Weapon-swap wheel | Paused (the wheel goes to the UI instead) |
| Movement / sprint / reload | Unchanged |

`src/game/Game.js` reads `this.virtualCursor.active` once per frame and gates those systems on it.

### Modes

| Mode | Behaviour |
|---|---|
| **Hold** (default) | The cursor is visible while the summon key is held down. Releasing it hides the arrow and restores camera + firing immediately. |
| **Toggle** | A press shows the cursor, the next press hides it. |

Mode and key are configured in **Settings › In-Match Cursor** and persisted in
`localStorage` under `atomicfrontline.settings`.

### Default key

**Left Alt** (`AltLeft`).

The key is swallowed by the browser (`preventDefault()` + `stopPropagation()` on keydown/keyup), so it
never focuses the browser menu bar and never scrolls the page. It is also reboundable to Right Alt,
either Shift, either Ctrl, `C`, `V`, `X`, `Z`, `Q`, `E`, `` ` ``, Caps Lock, `F1` or `F2`.

> **Note:** Left Alt is *also* the existing "slow walk (silent)" key (`cmd.walk` in `Game.js`). The two
> coexist: the walk flag is read from the key state, and holding Alt now also summons the cursor. If you
> rebind the cursor key, Alt goes back to being walk-only.

### Robustness (Esc, alt-tab, blur, fullscreen)

Every state change resets the input state, so the game can never end up with stuck keys, a stuck mouse
button, a spinning camera, or "no cursor and no lock":

| Event | Handling |
|---|---|
| **Esc** | First dismisses the summoned cursor; a second Esc opens the pause menu with the normal OS cursor (Resume / Settings / Controls / Customize HUD / Leave). Esc while the pause menu is open resumes the match. |
| **Window blur / alt-tab** | `Input.clear()` releases every held key; the cursor is dismissed. |
| **Tab switch (`visibilitychange`)** | Same as blur. |
| **Fullscreen change** | Same as blur (the pointer-lock target can change). |
| **Pointer-lock refused** | The HUD shows a **"CLICK TO RESUME"** prompt; the next click re-requests the lock and hides the prompt. |

The cursor is also dismissed whenever the match ends, the pause menu opens, or the HUD editor opens.

### Where the cursor can be used

Every interactive HUD element is reachable: the tactical map, the quick-item slots (medkit / bandage /
armour plate), the loot drawer and its TAKE buttons, the airdrop "deploy parachute" button, the
scoreboard, the prompt line, and any element marked `data-vc-interactive`.

---

## Part 2 — The custom HUD editor

### Opening it

There are four entry points:

1. **Lobby** → bottom navigation dock → **HUD** tab.
2. **Pause menu** (Esc during a match) → **CUSTOMIZE HUD**.
3. **Settings** → *In-Match Cursor* card → **CUSTOMIZE HUD…**.
4. The main menu nav → **Customize HUD**.

The editor always runs with the normal OS cursor: opening it releases the pointer lock, closing it
re-locks (or shows the "click to resume" prompt if the browser refuses).

### What you can do

* **Move** any element by dragging it in the preview.
* **Nudge** with the arrow keys — 1 px, or **10 px** with **Shift**.
* **Scale**, **opacity**, **show/hide** and **reset to default** per element.
* **Anchors** — pick the screen corner/edge the element is pinned to.
* **Snap** to an 8 px grid and to other elements (alignment guides are drawn in magenta).
* **Global HUD scale** slider (60 % – 140 %).
* **Resolution preview** — 1366×768, 1920×1080, 2560×1440 and 3440×1440 ultrawide.
* **Undo / redo** (`Ctrl+Z` / `Ctrl+Y`), plus **Reset all**.
* **Presets** — Default, Minimal, Competitive, Streamer.
* **Named profiles** — save up to 12 layouts with their own names and reload them later.
* **Share** — export as a short code (`AF1.<base64url>`) or download a JSON file; import validates the
  payload and rejects anything malformed.
* **Crosshair studio** — style (cross / dot / circle / T-shape), colour, thickness, length, gap,
  outline, centre dot, opacity, dynamic spread on movement, separate ADS and scope reticles, and a
  hit-marker style + colour.
* **Minimap** — circle or square, plus a zoom slider.

### Editable elements

`crosshair`, `hitmarker`, `health` (health + stamina), `ammo`, `quickSlots`, `minimap`, `compass`,
`score` (score + timer), `killfeed`, `tally`, `brStatus` (survivors / wave / safe-zone timer), `damage`
(direction indicators), `prompt` (loot / context prompt), `medals`, `voiceComms` (mic icon), `fps`,
`stormAlert`, `healingBar`.

### How positions are stored

Each element is stored as an **anchor** (`top-left`, `top-center`, `center`, `bottom-right`, …) plus a
**normalised offset** expressed as a fraction of the viewport:

```json
{
  "id": "minimap",
  "anchor": "top-left",
  "x": 0.022,
  "y": 0.039,
  "scale": 1,
  "opacity": 1,
  "visible": true
}
```

That means a layout authored at 1920×1080 lands in the same relative spot at 1366×768, 2560×1440 and
ultrawide without re-tuning. At runtime the applier additionally clamps every element so it can never
leave the viewport (`src/game/HudLayoutApplier.js`).

### Storage & migration

* **localStorage** — `atomicfrontline.hudLayout`, written immediately on every change.
* **Firestore** — `users/{uid}/hudLayouts/active` when signed in, plus `p_<name>` documents for named
  profiles. The Firestore rules only allow the owner to read/write their own layouts.
* **Versioning** — the document carries `version` (currently `3`). `sanitizeLayout()` accepts older
  versions, clamps every field into a legal range, drops unknown fields and bumps the version forward.
* **Failure safety** — if the stored data is invalid, missing or corrupted the game silently falls back
  to the Default layout. An invalid import is rejected with a message and the current layout is kept.
* **Hostile data** — anchors are checked against an allow-list, numbers are clamped, colours must match
  `#rrggbb`, and names are truncated. Nothing from an imported payload is ever written into the DOM as
  markup.

---

## Files

| File | Purpose |
|---|---|
| `src/core/Input.js` | Cursor summon key handling (Hold/Toggle), `preventDefault`, blur / visibility / fullscreen resets, `dismissCursor()` |
| `src/ui/VirtualCursor.js` | The virtual arrow: movement, hit-testing, synthetic events, states |
| `src/game/HudLayout.js` | Layout schema, validation, presets, undo/redo, localStorage + cloud sync |
| `src/game/HudLayoutApplier.js` | Applies a layout to the live HUD DOM |
| `src/ui/HudEditor.js` | The full-screen editor UI, drag/resize, crosshair studio, profiles, import/export |
| `src/ui/hud_editor.css` | Editor + cursor styling |
| `src/ui/HUD.js` | Crosshair studio support, cursor hint, "click to resume" prompt |
| `src/ui/Menu.js` | Cursor settings, key rebinding, Controls page entry, HUD editor entry points |
| `src/ui/Icons.js` | `layout` icon for the new buttons |
| `src/game/Game.js` | Wires the cursor + layout manager, gates camera/fire while the cursor is up |
| `src/main.js` | Esc handling, editor lifecycle, pointer-lock prompt |
| `src/services/hudLayoutService.js` | Firestore read/write for HUD layouts |
| `firestore.rules` | Rules for `users/{uid}/hudLayouts` |

---

## Tests

```bash
node tools/qa/cursor_test.mjs      # virtual cursor behaviour
node tools/qa/hud_editor_test.mjs   # HUD editor behaviour
```

Both suites boot the real game in headless Chrome, need `vite preview` running on port 5173, and write
screenshots to `tools/qa/screenshots/`.

---

## Browser limits

* **Pointer lock re-acquisition.** Chrome, Edge and Firefox refuse a `requestPointerLock()` that is not
  triggered by a user gesture, and they always release the lock when the user presses `Esc`. The game
  therefore shows a **"CLICK TO RESUME"** prompt and re-locks on the next click.
* **Alt and the OS.** Some window managers and remote-desktop software intercept Alt. The summon key is
  rebindable precisely for this case.
* **Synthetic events.** The virtual cursor dispatches *untrusted* DOM events. Code that checks
  `event.isTrusted` (or certain browser extensions) will not react to them. All of the game's own HUD
  handlers work normally.
* **`elementFromPoint` hit-testing.** The element under the cursor is whatever the browser considers
  topmost. Elements with `pointer-events: none` are skipped, which is exactly how the non-interactive
  HUD parts are excluded.
* **Fullscreen.** Entering or leaving fullscreen can invalidate the pointer-lock target; the game resets
  all input state on `fullscreenchange`.
* **iOS / touch.** The game is PC-only. The virtual cursor is a mouse-only feature and the touch
  controls are unaffected.
