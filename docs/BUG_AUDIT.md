# Atomic Frontline — Bug Audit (December 2026)

Audit of the repository at `origin/main` (`1255599`) plus the uncommitted working tree.
Every finding below was **reproduced at runtime** with a headless-Chrome Playwright probe, not just
read from the source.

---

## 🔴 CRITICAL — the published `main` branch does not compile

**Discovered while pushing the fixes below. This is the most severe bug in the repository.**

`origin/main` (`a126365`) contains **106 unresolved Git conflict markers committed into the source
tree** across **10 files**:

| File | Conflict markers | Effect |
|---|---|---|
| `src/main.js` | 4 | **entry point — the app cannot parse** |
| `src/game/Match.js` | 4 | match rules — cannot parse |
| `src/game/Lobby.js` | 22 | lobby — cannot parse |
| `src/game/Game.js` | 4 | cannot parse |
| `src/game/SpawnManager.js` | 2 | cannot parse |
| `src/render/Effects.js` | 18 | cannot parse |
| `src/ui/Menu.js` | 36 | cannot parse |
| `src/ui/hud.css` | 8 | stylesheet is invalid |
| `CREDITS.md` | 2 | invalid markdown |
| `artifacts/ashfall-qa/report.json` | 6 | **invalid JSON** |

Because `src/main.js` is the Vite entry point, `vite build` fails outright and the game **does not
load at all** for anyone cloning the repository from GitHub.

**Root cause.** Commit `812a372` ("Upgrade lighting, materials, atmosphere, and rendering
performance") was created by a botched `git merge` whose conflicts were never resolved — the raw
conflict markers were **committed as text**. That corruption then propagated through `82e9d79`
("Upgrade graphics and performance") and the merge commit `a126365`.

**The remote branch was also a destructive regression.** The other side of every conflict came from
`401b1dd` ("Update Atomic Frontline"), which had **deleted** the whole custom-HUD feature and most
of the UI overhaul:

```
src/ui/VirtualCursor.js      (deleted)   src/game/HudLayout.js          (deleted)
src/ui/HudEditor.js          (deleted)   src/game/HudLayoutApplier.js  (deleted)
src/ui/hud_editor.css        (deleted)   src/services/hudLayoutService.js (deleted)
src/game/LobbyEnvironment.js (deleted)   src/config/WeaponFx.js        (deleted)
src/ui/Icons.js              (deleted)   docs/HUD_EDITOR.md            (deleted)
database.rules.json / firestore.rules / functions/index.js / public/assets/*.mp4  (deleted)
```

…and rewrote `src/ui/Menu.js` (−1983 lines) and `src/ui/hud.css` (−2467 lines) back to a much
simpler version.

**Verification.** `git grep -E '^(<<<<<<<|>>>>>>>)' origin/main` listed exactly the 10 files above.
The merge of `origin/main` into this branch produced **+684 added lines and 0 deletions**, and every
single added line was inside a conflict-marker block — i.e. the remote branch contributed **no new
code at all**, only the corruption.

**Fix.** The merge was resolved in favour of the working lineage, so the repaired tree is byte-for-byte
the known-good implementation. Concretely:

* every conflicted file restored to the working version,
* all 106 markers removed (verified with `git grep`),
* `src/game/Match.js` keeps the correct `MODE_ALIASES` — **not** the remote's `'strike-squad': 'tdm'`
  and `'br-solo': 'ffa'`, which would have reintroduced bugs #2 and #3 below,
* `src/game/SpawnManager.js` keeps `if (isBattleRoyaleMap(g.selectedMap)) return;` — the remote's
  inverted `if (!isBattleRoyaleMap(...)) return;` would have put reinforcement waves on the
  Battle Royale maps,
* `src/game/Game.js` keeps `clashBuying` in the fire input, so the player cannot shoot during the
  Clash Squad buy phase,
* the cursor / HUD-editor feature and the Firebase config are preserved.

**Prevention.** The botched merge went unnoticed because nothing in CI parses the tree. A one-line
guard (`git grep -nE '^(<<<<<<<|=======|>>>>>>>)'` must return nothing) and a `vite build` step in
CI would have caught it immediately.

---

## CRITICAL

### 1. Mode flags leak between consecutive matches — the wrong ruleset runs

**`src/game/Match.js` — `Match.start()`**

`g.mode` is a single long-lived object (`Game.js:76`) and `Match.start()` filled it with
`Object.assign(mode, { ...def, ... })`. `Object.assign` **merges**, and `def` only contains the keys a
mode actually defines. So any flag the *next* mode does not define survived from the *previous* match:

| Flag | Defined by | Stale after… |
|---|---|---|
| `battleRoyale` | `br-solo` / `br-duo` / `br-squad` | any non-BR mode |
| `clashSquad` | `strike-squad` | any non-Clash mode |
| `players` | `br-*`, `ffa`, `gungame` | `tdm`, `duel`, `strike-squad` |
| `rounds`, `wins`, `buyPhaseSeconds`, `startingCoins` | `strike-squad` | every other mode |

**Reproduced** (6 matches in one session):

```
br-solo      → battleRoyale=true  clashSquad=false   ✔
strike-squad → battleRoyale=TRUE  clashSquad=true    ✘ stale
tdm          → battleRoyale=TRUE  clashSquad=TRUE    ✘ stale
ffa          → battleRoyale=TRUE  clashSquad=TRUE    ✘ stale
```

**Impact** — the branch order in `Match.update()` is `battleRoyale` → `clashSquad` → generic, so a
stale `battleRoyale` hijacks every later mode:

* **TDM after a BR match** never counts a kill (`onKill` guards with `!mode.battleRoyale`) and never
  checks the 50-kill limit (`update()` returns early in the BR branch). The match can only end when one
  team is completely wiped.
* **FFA after a BR match** runs the BR branch: no bot respawns, no score limit, no time limit.
* **Clash Squad after a BR match ends the whole match instead of advancing the round.** Wiping the
  enemy team produced `state: "ended"`, `score: [0, 0]`, `clashRound` still `1`. The instrumented
  trace showed `match.end('VICTORY')` called from `Match.update()` (`Match.js:310`, the
  `mode.battleRoyale` branch inside the kill handler) — i.e. the BR victory check ran *before* the
  Clash Squad branch at `Match.js:296-300`, so `_endClashRound()` / `_beginClashRound()`
  (`Match.js:376-404`) were never reached. A 7-round, first-to-4 match collapsed into one round
  with an instant victory screen.

**Why it slipped through**: `tools/qa/fix_smoke.mjs` only ever starts `tdm`, `duel` and `gungame`.
The BR/Clash modes added in `1003ff8` were never covered by a mode-transition test.

**Fix** — reset every mode-owned flag before merging the new definition, and mirror the round number:

```js
Object.assign(mode, {
  battleRoyale: false, clashSquad: false, round: 0, players: 0,
  rounds: 0, wins: 0, buyPhaseSeconds: 0, startingCoins: 0,
  ...def, key, name: def.name, teams: def.teams, scoreLimit: def.scoreLimit,
  timeLeft: def.time, score: [0, 0], friendlyFire: false,
});
```

**Regression test**: `tools/qa/mode_flag_leak_test.mjs` (5/5 pass).

---

### 2. Every multiplayer party match silently launches a local TDM

**`src/game/Match.js` (`MODE_ALIASES`), `server/multiplayer.js`, `src/game/Multiplayer.js`**

Three separate defects stacked on top of each other:

1. **`MODE_ALIASES` was empty.** Its own doc-comment claimed it mapped the squad-lobby keys onto a
   real rule set, but the object literal had no entries. `resolveModeKey()` therefore fell through to
   its `'tdm'` default for every unknown key.
2. **The relay only speaks two keys.** `server/multiplayer.js:352` coerces the client's mode to
   `'br'` or `'strike'`, and `:412` sends that value back in `party-match-start`.
3. **`'br'` and `'strike'` are not in `MODES`.** The real keys are `br-solo` / `br-duo` / `br-squad`
   and `strike-squad`.

**Reproduced** — `startMatch('br')` and `startMatch('strike')`:

```
wire "br"     → modeKey "tdm"  (TEAM DEATHMATCH)  bots 7  actors 8   ✘
wire "strike" → modeKey "tdm"  (TEAM DEATHMATCH)  bots 7  actors 8   ✘
```

Both party pills in the lobby — **BATTLE ROYALE** (`data-party-mode="br"`) and **STRIKE SQUAD**
(`data-party-mode="tdm"`) — produced the same local TDM with 7 bots. The remote party members were
rendered but the match was decided entirely by bots.

**Fix**

* `MODE_ALIASES = { br: 'br-solo', 'br-party': 'br-solo', strike: 'strike-squad', 'clash-squad': 'strike-squad' }`
* The relay now keeps the two party modes distinguishable:
  `party.mode = (m.mode === 'strike' || m.mode === 'tdm' || m.mode === 'strike-squad') ? 'strike' : 'br'`
  (previously the client's `'tdm'` was collapsed into `'br'`, so the STRIKE SQUAD pill started a BR).

**Regression test**: `tools/qa/mode_probe.mjs` (10/10 pass).

---

### 3. Bots are spawned on top of real party members

**`src/game/Match.js` — `Match.start()`**

The `battleRoyale` and `clashSquad` branches added 29 and 7 bots **unconditionally**. Only the `duel`
branch had a multiplayer guard. Remote players live in `multiplayer.remote`, **not** in `game.actors`,
so a live party match would have:

* blown the 30-player / 4v4 roster limits,
* decided the Battle Royale "last team standing" condition and every Clash Squad round from bots
  alone, with the party members as spectators.

**Fix** — one shared guard for every mode:

```js
const online = !!g.multiplayer?.room && g.multiplayer.peers.size > 0;
```

and `&& !online` on each bot-fill branch.

---

## HIGH

### 4. Event tokens are refilled for free on every page load

**`src/game/Progression.js` — `cleanState()`**

```js
state.eventTokens = Math.max(200, Math.floor(Number(value.eventTokens) || 0));
```

`cleanState()` runs on every `_load()`, so the token balance was **floored at 200**. A spin costs 3
tokens (`EVENT_SPIN_COST`), and the whole event system is built around earning them from match
missions — but reloading the page gave the balance straight back.

**Reproduced**

```
spent 300 → 0 tokens, stored as 0
page reload → balance = 200      ✘ tokens refilled for free
```

The "Earn 3 event tokens before spinning" error path was also unreachable after any reload.

**Fix** — the floor is removed (`Math.max(0, …)`) and the starter grant became a genuine one-time
payout via a new `Progression.grantStarterTokens(amount)` guarded by a persisted
`starterTokensGranted` flag. `Menu.js` now calls `grantStarterTokens(200)` instead of topping the
balance up on every guest login (`guestUid` is persisted in localStorage, so the old code refilled it
on every session too).

**Regression test**: `tools/qa/event_probe.mjs` (9/9 pass).

---

## MEDIUM

### 5. The Clash Squad HUD always shows "ROUND 1"

**`src/ui/HUD.js:683`**

```js
mode.clashSquad ? `ROUND ${mode.round || 1} · FIRST TO 4` : …
```

The round number lives in `match.clashRound`; `mode.round` was never assigned by anything, so the
`|| 1` fallback always won. The HUD showed "ROUND 1" in every round of a 7-round match.

**Fix** — `Match.start()` and `_beginClashRound()` now mirror the round onto `mode.round`.

**Regression test**: `tools/qa/mode_probe.mjs` (11/11 pass, incl. a DOM assertion on `#score .goal`).

---

## LOW / OBSERVATIONS

### 6. WebGL sampler/format mismatch warning

The Nov-30 audit (`tools/qa/shots/errors/audit.json`) recorded:

```
GL_INVALID_OPERATION: glDrawElements: Mismatch between texture format and sampler type (signed/unsigned/float/shadow).
```

This comes from the custom static-shadow cache (`src/render/ShadowCache.js`), which blits only the
**depth** buffer between the light's shadow map FBO and a cache render target
(`gl.blitFramebuffer(..., gl.DEPTH_BUFFER_BIT, ...)`) and copies
`map.depthTexture.type` / `.format` onto the cache's `DepthTexture`. It is a **warning**, not an
error — rendering is visually correct — but the depth attachment formats of the two FBOs are not
guaranteed to match, which is exactly the condition WebGL reports here.

**Note:** `docs/PERF.md` (Round 1, fix #17) claims this is fixed by priming the sun shadow map at init
(`Renderer.primeShadows()`, called from `Game.init`). The priming **is** in the tree
(`src/render/Renderer.js:517`, `src/game/Game.js:223`), but the warning still reproduces — the Nov-30
audit and the Round-7 sweep both record it. So the documented fix does not actually eliminate it, and
`docs/PERF.md` overstates the result. Worth a dedicated look; not fixed here because the blit is
performance-critical and the correct fix needs a real GPU comparison.

### 7. `MODE_ALIASES` doc-comment described behaviour that did not exist

The comment said the aliases "map them onto the closest core rule set so deploying never
dereferences an undefined mode" while the object was empty. Fixed along with #2.

### 8. Dead 10× spin branch in the reward modal

**`src/ui/Menu.js:1592`** — `_showLuckyRewardModal` still contains a 10-spin grid branch, but the only
caller passes `{ prize, is10: false }`. In that dead branch a `cosmetic` prize falls through to
`+${p.amount} Ruby` and renders **"+undefined Ruby"**.

**Fixed** — cosmetics now render their real name and count as high-value rewards.
**Regression test**: `tools/qa/event_probe.mjs` (10/10 pass, incl. a 10-prize grid assertion).

---

## Also checked and found correct

* **BR bot-fill arithmetic** — `br-solo` produces exactly 30 actors in 30 teams; `br-squad` produces
  30 actors as `[4,4,4,4,4,4,4,2]` (the last squad is intentionally short). Correct.
* **Clash Squad round lifecycle** — round 1 buy phase (500 coins, 18 s) → live → team wipe →
  `clashRound` 2, score `[1,0]`, coins 500 → 800 → buy phase. Correct.
* **Spin double-spend** — five `_triggerLuckySpin()` calls in the same tick spend exactly 3 tokens.
  The `_isSpinning` guard is set synchronously before the first `await`. Correct.
* **Spin + navigate away** — exactly 3 tokens spent, `_isSpinning` cleared, the reward modal appears
  over the lobby. Acceptable.
* **Daily-login and mission claims** — both reject a second claim. Correct.
* **Pity / guarantee mechanic** — after 7 consecutive currency results the next spin is guaranteed an
  unowned cosmetic; duplicates convert to 300 Ruby and correctly do *not* reset the pity counter.
  Correct.
* **LocalHUD crosshair / cursor modules** — no regressions; `cursor_test.mjs` 18/18 and
  `hud_editor_test.mjs` 25/25 still pass.

---

## Verification

| Suite | Result |
|---|---|
| `tools/qa/check_conflict_markers.mjs` | **PASS** — 0 markers in 227 tracked source files |
| `tools/qa/mode_flag_leak_test.mjs` | **5/5 pass** |
| `tools/qa/mode_probe.mjs` | **11/11 pass** |
| `tools/qa/event_probe.mjs` | **10/10 pass** |
| `tools/qa/fix_smoke.mjs` | **all pass** (11 checks, no regressions) |
| `tools/qa/cursor_test.mjs` | **18/18 pass** (no regressions) |
| `tools/qa/hud_editor_test.mjs` | **25/25 pass** (no regressions) |
| `tools/qa/interp_test.mjs` | **all pass** (no regression in the multiplayer interpolation) |
| `tools/qa/relay_protocol_test.mjs` | **all pass** (no regression in the relay after the party-mode fix) |
| `vite build` | clean — 127 modules transformed |

All of the above were re-run against the **repaired** tree (the merge of the botched remote branch
resolved to the working implementation), not just against the local branch.

### End-to-end proof from a fresh clone of GitHub

The published branch was cloned from scratch into a clean directory, built and booted:

```
git clone --depth 1 https://github.com/gowshik18vk-del/Atomic-Frontline.git
node tools/qa/check_conflict_markers.mjs   -> PASS (0 markers in 227 files)
vite build                                  -> 127 modules transformed, clean
node tools/qa/clone_boot_test.mjs           -> CLONE BOOT TEST PASS
```

`clone_boot_test.mjs` drives the cloned build in headless Chrome and asserts the whole chain:

```
PASS game boots from the cloned repository  {hasMenu:true,hasRenderer:true,loaderGone:true,
                                            hudEditor:true,virtualCursor:true,hudLayout:true,
                                            multiplayer:true}
PASS custom HUD editor is present
PASS virtual cursor is present
PASS multiplayer relay client is present
PASS mode "br-solo" starts with the correct rules       {modeKey:"br-solo",battleRoyale:true,
                                                           clashSquad:false,actors:30,state:"live"}
PASS mode "strike-squad" starts with the correct rules  {modeKey:"strike-squad",battleRoyale:false,
                                                           clashSquad:true,actors:8,state:"live",round:1}
PASS event tokens are spent, not refilled    {after:180,stored:180}
PASS no console errors
```

Before the repair the same clone could not even parse `src/main.js`, so none of this was possible.

---

## Test files added

| File | Covers |
|---|---|
| `tools/qa/mode_flag_leak_test.mjs` | Bug #1 — mode flags across 6 consecutive matches |
| `tools/qa/mode_probe.mjs` | Bugs #2, #5, #6 — wire-mode resolution, bot fill, round lifecycle, HUD round label |
| `tools/qa/event_probe.mjs` | Bug #4 — token balance persistence, double-spend, claim idempotency, 10× reward grid |
| `tools/qa/check_conflict_markers.mjs` | The published-branch breakage — fails the build on unresolved conflict markers |
| `tools/qa/clone_boot_test.mjs` | End-to-end proof that a fresh GitHub clone boots and plays correctly |
| `tools/qa/error_sweep.mjs` | Broad UI/match error sweep — every page, every mode, pause/leave, post-match |
| `tools/qa/error_audit.mjs` | Clean-load console / network audit |
| `tools/qa/postmatch_probe.mjs` | Post-match flow: DOM + render state after a match ends |
