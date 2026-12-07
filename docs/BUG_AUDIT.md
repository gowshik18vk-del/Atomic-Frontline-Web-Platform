# Atomic Frontline — Bug Audit (December 2026)

Audit of the repository at `origin/main` (`1255599`) plus the uncommitted working tree.
Every finding below was **reproduced at runtime** with a headless-Chrome Playwright probe or,
for the Firestore rules, against a **real Firestore emulator** — not just read from the source.

19 findings: 3 critical, 3 high, 5 medium, 8 low/observational (+1 design observation).

**Second pass (after the owner's C-130 / skydive feature was merged back in): 3 more findings —
1 critical, 2 high. See "Second pass" below.**

**Third pass (the insertion state machine itself): 6 more findings — 2 critical, 2 high, 1 medium,
1 low. Fixed on the branch `fix/airdrop-insertion`. See "Third pass" below.**

**Fourth pass (the insertion HUD and the storm damage): 2 more findings — fixed by the owner on
`main`. See the section at the end of this document.**

**Fifth pass (the insertion after the owner's AAA procedural-world rewrite): 9 more findings —
2 critical, 4 high, 1 medium, 2 low. Fixed on the branch `fix/airdrop-insertion-rewrite`.
See "Fifth pass" below.**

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

### 5. Every sign-in wiped the player's wallet

**`src/ui/Menu.js` — `_activateProfile()`**

```js
data.ruby  = Number(cloudProfile.ruby)  || 0;
data.pity  = Number(cloudProfile.pity)  || 0;
data.equippedOutfit = data.ownedOutfits.includes(cloudProfile.equippedOutfit) ? … : null;
data.lastFreeSpin   = cloudProfile.lastFreeDraw || '';
```

`cloudProfile` is the document written by the `ensurePublicProfile` Cloud Function
(`functions/index.js:40`). It is created once with `ruby: 1000, pity: 0` and **never written
again**: `firestore.rules` forbids the client from writing `ruby` / `pity` / `eventTokens` on
`/players/{uid}` and no callable updates them either. The cloud values are therefore frozen
defaults.

Copying them over the local state on every sign-in meant:

* **every Ruby the player had earned was deleted** (the local balance was replaced with the
  frozen 1000),
* **the Lucky Meter was reset** to 0/7 on every login,
* **the equipped outfit was unequipped** — the cloud profile never carries `equippedOutfit`, so
  the ternary always produced `null`,
* the last free-spin marker was reset.

**Reproduced** (Ruby 4321 and a 5/7 pity meter set locally, then `adoptCloudWallet({ruby:1000,
pity:0})`): `ruby → 1000`, `pity → 0`, `equippedOutfit → null`.

**Fix** — the local wallet is the source of truth and the cloud only *seeds* a brand-new
account, once:

```js
adoptCloudWallet(cloudProfile) {
  if (!this.data.walletSeeded) {
    this.data.ruby = Math.max(this.data.ruby || 0, cloudRuby);
    this.data.walletSeeded = true;
  }
  this.data.pity = Math.max(this.data.pity || 0, …);
  if (cloudProfile.equippedOutfit && this.data.ownedOutfits.includes(cloudProfile.equippedOutfit)) …
}
```

The new `walletSeeded` flag is persisted, so the seed happens exactly once per account.

**Regression test**: `tools/qa/event_probe.mjs` (wallet merge assertions).

---

### 6. `/players/{uid}` could never be created — every cloud write was rejected

**`src/auth/firebase.js` — `createPlayerProfileSafe()`, `firestore.rules`**

The rules accept a player create only when

* the document contains **exactly** the allow-listed keys — and there is **no `name` key** in the
  allow-list, but the client wrote one,
* `nicknameLower` is present and equals `nickname`,
* a `/nicknames/{nicknameLower}` reservation owned by the same uid exists and is visible through
  `getAfter()` — so the reservation and the profile must be written **together**,
* `createdAt` / `lastLoginAt` are timestamps and the stat fields are numbers.

The client violated three of those rules at once:

| Rule | Client wrote | Result |
|---|---|---|
| `keys().hasOnly([…])` (rules L34-37) | `name` | rejected |
| `nicknameLower == nickname` (rules L41) | *field missing* | rejected |
| `getAfter(/nicknames/…)` (rules L43) | *no reservation written* | rejected |

`createPlayerProfileSafe()` swallowed the `PERMISSION_DENIED` in a `catch`, so the failure was
invisible. **/players/{uid} never existed**, which meant every later write failed too:
`saveLoginTime()`, `savePlayerSettings()` and `savePlayerProgress()` all `updateDoc()` a document
that was not there and failed with `NOT_FOUND` — again silently.

`createPlayerProfile()` — the only function that did write the nickname reservation — was
**never called from anywhere**, and it had the same `name`-key problem.

**Verified against a real Firestore emulator** (`tools/qa/firestore_rules_test.mjs`,
15 scenarios):

```
PASS  today: createPlayerProfileSafe payload                     [expected=DENY  actual=DENY]
PASS  today: createPlayerProfile payload (lowercase)              [expected=DENY  actual=DENY]
PASS  today: createPlayerProfile payload (mixed case)             [expected=DENY  actual=DENY]
PASS  fixed: transaction create with serverTimestamp (patched client payload)  [expected=ALLOW actual=ALLOW]
PASS  fixed: cannot create another player's profile               [expected=DENY  actual=DENY]
PASS  fixed: cannot write ruby / pity / eventTokens               [expected=DENY  actual=DENY]
PASS  fixed: cannot create a player profile without reserving the nickname    [expected=DENY actual=DENY]
PASS  fixed: cannot claim a nickname reserved by another player   [expected=DENY  actual=DENY]
PASS  fixed: owner cannot rename their profile                    [expected=DENY  actual=DENY]
PASS  fixed: owner cannot add ruby after creation                 [expected=DENY  actual=DENY]
PASS  fixed: owner can update lastLoginAt / stats                 [expected=ALLOW actual=ALLOW]
PASS  fixed: owner can read their profile                         [expected=ALLOW actual=ALLOW]
```

**Fix** — one shared writer, `writePlayerProfile()`, that writes the nickname reservation and
the profile in a **single transaction**, with a rule-compliant payload (no `name` key,
`nicknameLower` present, lower-case canonical nickname, timestamps via `serverTimestamp()`), and
that never overwrites an existing profile (the update rule forbids changing `createdAt`).

The rules themselves were **not** changed: the fix works with the rules that are already
deployed. The one behaviour the current rules cannot express is a *mixed-case display nickname*
(`nicknameLower == nickname` is required), so the document stores the canonical lower-case
nickname and `loadPlayerProfile()` re-attaches the display spelling from the locally cached
profile.

**Regression test**: `tools/qa/firestore_rules_test.mjs` (15/15 — it now also runs in CI as the
`firestore-rules` job, against a real Firestore emulator).

---

## MEDIUM

### 7. The Clash Squad HUD always shows "ROUND 1"

**`src/ui/HUD.js:683`**

```js
mode.clashSquad ? `ROUND ${mode.round || 1} · FIRST TO 4` : …
```

The round number lives in `match.clashRound`; `mode.round` was never assigned by anything, so the
`|| 1` fallback always won. The HUD showed "ROUND 1" in every round of a 7-round match.

**Fix** — `Match.start()` and `_beginClashRound()` now mirror the round onto `mode.round`.

**Regression test**: `tools/qa/mode_probe.mjs` (11/11 pass, incl. a DOM assertion on `#score .goal`).

---

### 8. The daily requisition could never be claimed

**`src/game/Progression.js` — `setAccount()`**

```js
setAccount(accountId = 'guest') {
  …
  return this.recordDailyLogin();   // ← grants the reward and sets lastLogin = today
}
```

`recordDailyLogin()` sets `lastLogin` to today, and `canClaimDailyLogin()` is
`lastLogin !== today`. The Events tab's CLAIM button is driven by `canClaimDailyLogin()`, so it
was **permanently disabled** — the reward had already been granted behind the player's back, with
no toast (the guest path never called `showLoginReward()` at all).

**Reproduced**: a fresh account rendered `CLAIM DAY 1 REQUISITION` with `disabled = true`.

**Fix** — `setAccount()` no longer grants the reward; the player claims it from the Events tab,
where the reward is announced with a toast. The now-dead `showLoginReward()` helper was removed.

**Regression test**: `tools/qa/event_probe.mjs` (claimable-login assertions, incl. the DOM
`disabled` attribute).

---

### 9. A completed-but-unclaimed objective was destroyed at the period rollover

**`src/game/Progression.js` — `refreshEventPeriods()`**

At 00:00 UTC the daily objective was reset, and on Monday 00:00 UTC the weekly one was:

```js
mission.progress = 0; mission.claimed = false;
```

Finish "CONTACT REPORT" (3 eliminations) at 23:59 and do not press CLAIM before midnight, and
the objective — and the token it was worth — was gone with no warning. The same for the weekly
mission across a Monday boundary.

**Fix** — an objective is only reset when it has already been claimed or is still incomplete:

```js
const roll = (mission) => {
  if (!mission) return;
  if (mission.claimed || mission.progress < mission.target) {
    mission.progress = 0; mission.claimed = false; changed = true;
  }
};
```

A completed-but-unclaimed objective now survives the rollover and can still be claimed.

**Regression test**: `tools/qa/event_probe.mjs` (rollover assertion).

---

### 10. The Lucky Meter was stuck at 7/7 forever once the pool was exhausted

**`src/game/Progression.js` — `spin()`, `src/ui/Menu.js` — Events page**

The guarantee is "an unowned cosmetic after 7 currency results". Once the player owns **every**
cosmetic on the wheel there is nothing left to guarantee, but:

* `spin()` kept the counter at 7 (`this.data.pity = cosmeticWon ? 0 : Math.min(7, pity + 1)`),
  so the next spin was treated as guaranteed and the eligible list collapsed to the unowned
  cosmetics — which is empty, leaving `eligible[undefined]`,
* the UI kept advertising *"Unowned cosmetic guaranteed after 7 currency results"* and showed a
  full 7/7 bar forever.

**Fix** — a new `Progression.cosmeticsRemaining()` tells the model and the UI that the pool is
complete. `spin()` resets the meter to 0 when nothing is left to win, and the Events page shows
`MAXED` with *"All Lucky Royale cosmetics collected"* instead of a guarantee that can never be
honoured.

**Regression test**: `tools/qa/event_probe.mjs` (pity-meter assertion).

---

### 11. The match reward was credited 2.5 seconds late

**`src/main.js` — `game.onMatchEnd`**

The reward was credited from the timer that waits for the death animation:

```js
setTimeout(() => { game.started = false; game.hud.show(false); menu.showEnd(result); }, 2500);
```

`Menu.showEnd()` was the only caller of `Progression.recordMatch()`. Two consequences:

* **Reloading the page inside that 2.5 s window lost the reward entirely** — the match ended, the
  timer had not fired yet, and the browser went away.
* **A new match started inside that window was credited with the previous match's result**, and
  the stale timer then set `game.started = false` and hid the HUD of the *new* match.

**Fix** — the reward is credited the moment the match ends (`Menu.creditMatchReward()`), and the
delayed UI update is guarded by a token that `Game.startMatch()` invalidates, so a stale timer can
never tear down a newer match.

**Regression test**: `tools/qa/event_probe.mjs` (reward-timing assertion).

---

## LOW / OBSERVATIONS

### 12. A bad RNG voided the spin — 3 tokens lost, no prize, no feedback

**`src/game/Progression.js` — `spin()`**

```js
const selected = eligible[Math.min(eligible.length - 1, Math.floor(Math.max(0, Math.min(0.999999, random())) * eligible.length))];
const { sector, index: sectorIndex } = selected;   // ← selected can be undefined
```

`Math.min(0.999999, NaN)` is `NaN`, so `Math.floor(NaN * n)` is `NaN` and `eligible[NaN]` is
`undefined`. The destructuring then threw a `TypeError` **after** `eventTokens -= EVENT_SPIN_COST`
but **before** `_save()`: the tokens were gone, no prize was awarded and the click handler died
with an unhandled rejection and no on-screen feedback.

**Fix** — the roll is clamped to a finite value, an empty eligible list is impossible, and a
defensive branch refunds the spin instead of throwing:

```js
const raw = Number(random());
const roll = Number.isFinite(raw) ? Math.max(0, Math.min(0.999999, raw)) : 0;
const selected = eligible[Math.min(eligible.length - 1, Math.floor(roll * eligible.length))] || eligible[0];
if (!selected) { this.data.eventTokens += EVENT_SPIN_COST; this._save(); return { error: … }; }
```

**Regression test**: `tools/qa/event_probe.mjs` (NaN-roll assertions, model level and through the
real button handler).

### 13. The wheel snapped back to 0° on every re-render

**`src/ui/Menu.js` — `_renderLuckyWheelSvg()`**

`_wheelCurrentRotation` was kept across renders but only written to the SVG element as an
inline `transform` **during** a spin. Every re-render replaced the SVG element with a fresh one,
so the wheel visibly jumped back to 0° — switching tabs, claiming a mission, or any other render
— and the next spin then jumped to a completely different angle.

**Fix** — the stored rotation is written onto the new element when the SVG is built.

**Regression test**: `tools/qa/event_probe.mjs` (rotation assertion across a re-render).

### 14. The lobby's MISSIONS / EVENTS tiles fired twice

**`src/ui/Menu.js` — the delegated `#menu` listener and `bindPage()`**

The two lobby shortcuts carry **both** `data-act="events"` and `data-event-tab="missions"` /
`"requisition"`. The delegated listener on `#menu` already selected the tab, played the click
sound and navigated; `bindPage()` bound a **second** listener to the same buttons. Every click
therefore played the click sound twice and rendered the page twice.

**Fix** — `bindPage()` only binds the tab buttons that do **not** carry a `data-act` attribute
(the Events page's own tab strip); the lobby shortcuts are handled exclusively by the delegated
listener.

**Regression test**: `tools/qa/event_probe.mjs` (click-sound count assertion).

### 15. The Lucky Royale QA script seeded a localStorage key the game never reads

**`tools/qa/verify_events_lucky_royale.mjs`**

```js
localStorage.setItem('atomicfrontline.progression.local', JSON.stringify({ eventTokens: 300, ruby: 250 }));
```

The real save key is `atomicfrontline.progression.v1.<accountId>` (`Progression.js:3`,
`SAVE_PREFIX`). The script's "starter tokens" never existed — the run only passed because the
guest bootstrap granted 200 tokens. The key is now the real one.

### 16. The bot-mode section of the event probe never ran

**`tools/qa/event_probe.mjs`**

The probe looked for the mode buttons with

```js
const acts = [...document.querySelectorAll('#menu [data-act]')].map((b) => b.dataset.act);
return acts.includes(m) ? m : null;      // → always null
```

but the lobby has **no** `[data-act="br-solo"]` tiles, so every mode was skipped with
`SKIP mode br-solo (no menu entry)` and the whole section was dead — it was never counted as a
failure, so the probe still reported "10/10 pass". The probe now starts the modes through
`Game.startMatch()` (the same entry point the lobby uses) and they really run.

### 17. WebGL sampler/format mismatch warning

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

### 18. `MODE_ALIASES` doc-comment described behaviour that did not exist

The comment said the aliases "map them onto the closest core rule set so deploying never
dereferences an undefined mode" while the object was empty. Fixed along with #2.

### 19. Dead 10× spin branch in the reward modal

**`src/ui/Menu.js:1592`** — `_showLuckyRewardModal` still contains a 10-spin grid branch, but the only
caller passes `{ prize, is10: false }`. In that dead branch a `cosmetic` prize falls through to
`+${p.amount} Ruby` and renders **"+undefined Ruby"**.

**Fixed** — cosmetics now render their real name and count as high-value rewards.
**Regression test**: `tools/qa/event_probe.mjs` (10/10 pass, incl. a 10-prize grid assertion).

### 20. Two different Lucky Royale economies coexist — the server one is dead code

**`functions/index.js` — `atomicDraw`, `src/services/firebaseServices.js` — `EconomyService.draw`**

The repository contains a server-authoritative draw **and** a completely separate client-side one,
with different rules:

| | live client wheel (`Progression.spin`) | orphaned server draw (`atomicDraw`) |
|---|---|---|
| cost | 3 **event tokens** | 250 **Ruby** |
| pity threshold | 7 | 9 |
| outcome table | 10 equal sectors | 1000 buckets (50 % / 30 % / 15 % / …) |
| storage | `localStorage` | `/users/{uid}` |
| callers | `Menu._triggerLuckySpin()` | **none** |

`EconomyService.draw` is exported but has no caller, so the server path never runs; the deployed
wheel is the client one. The two tables cannot be reconciled without re-designing the wheel.

**Not fixed here** — making the server authoritative is a feature change (a new wheel, a token
ledger on the server, a deployment), not a defect fix, and it cannot be validated in this
environment (the Cloud Functions are not deployed). It is reported here so the divergence is
visible; the immediate exploitability is limited because Ruby has no spend sink and the token
balance only buys spins.

---

## Second pass — auditing the merged C-130 / skydive feature

After the fixes above were pushed, the repository owner published a new feature commit
`ee106df` ("feat(br): add C-130 insertion, skydive/parachute flow and tactical drop selection").
Merging it back into the repaired branch immediately broke the game, and the audit continued into
the code that commit touched. Three further defects were found and fixed.

### 21. 🔴 CRITICAL — the merged feature did not boot at all (`asphalt is not defined`)

`src/world/Level.js`, in the new `_buildAshfallRegions()` region builder, used a **bare
identifier** where a material key was expected:

```js
this.box(asphalt, 116, 12.4, 153, 98, 0.3, 10, { ... });   // ECLIPSE DAM crest road
this.box(asphalt, 108, 0.02, 22, 150, 0.04, 22, { ... });   // NORTHSTAR AIRPORT runway
```

`asphalt` is not a variable — the local aliases in that function are
`conc / steel / brick / facade / olive / rust / ground / wood`, and the material key is the
**string** `'asphalt'` (declared in `src/world/Materials.js`). Every other call site in the file
uses the quoted form, e.g. `this.box('asphalt', 110, 0.015, 0, 14, 0.02, 280, …)`.

**Effect.** The bundler does not resolve free identifiers, so `vite build` stayed **green** and
CI stayed green — but the very first frame of the world build threw:

```
[error] Game initialization failed: ReferenceError: asphalt is not defined
    at Level._buildAshfallRegions
    at Level.buildAshfallCity
    at Level.build
```

The game never got past the loading screen (stuck at **80 %**, "INITIALIZATION FAULT"), and the
menu was never created. For anyone cloning `main` this was the same total failure as the old
conflict-marker breakage, just with a green build badge.

**Fixed** by quoting the material key, matching the rest of the file.

**New guard.** `tools/qa/undefined_refs_test.mjs` parses every file in `src/`, `functions/` and
`server/` with acorn and runs a real scope analysis (eslint-scope), then fails on any identifier
that resolves to no binding and is not a platform global. It is wired into CI as
`npm run check:refs` and into `npm run check`. Self-tested: a fixture containing exactly the
`asphalt` defect is reported as
`FAIL src/__undefined_refs_selftest.js:3:13 unresolved identifier 'asphalt'`.

### 22. 🔴 HIGH — every slider in the Settings screen was dead

`src/ui/Menu.js`, the range-input handler:

```js
if (el.type === 'range') el.style.setProperty('--p', `${((v - el.min) / (max - min)) * 100}%`);
```

`el.min` / `el.max` are the input element's own bounds, but `max` / `min` on the right-hand side
are **free identifiers** — there is no global `max`/`min` in JavaScript (`Math.max` is a different
thing). Every `input` event on a range slider therefore threw:

```
pageerror: max is not defined
```

Because the throw happened on the **first statement of the handler body that touches the range
branch**, everything after it was skipped:

| Skipped line | Consequence |
|---|---|
| `el.style.setProperty('--p', …)` | the slider fill never moved |
| `lbl.textContent = …` | the numeric readout froze at the old value |
| `g.audio.setVolume(v)` | **Master volume could not be changed** |
| `g.renderer.applySettings()` | render scale / sharpness never applied |
| `g.effects?.applySettings()` | FX intensity never applied |
| `saveSettings(s)` | **the setting was never persisted** |
| `this.persistSettingsToCloud()` | the setting never reached the cloud profile |

So every slider in Settings (sensitivity, ADS sensitivity, cursor sensitivity, cursor size, FOV,
viewmodel FOV, FX intensity, sharpness, render scale, master volume, bots per team) was inert and
nothing it changed was ever saved.

**Fixed** by reading the bounds off the element (`parseFloat(el.min)` / `parseFloat(el.max)`) and
clamping the computed percentage to `0…100`.

**New guard.** `tools/qa/settings_slider_test.mjs` boots the real game, opens Settings, drives four
sliders and asserts that the handler does not throw, that the fill percentage and the label are
**recomputed** (compared against their pre-input values, not merely "is a percentage"), that the
in-memory state updates and that the value is written to `localStorage`. Against the unfixed code
it reports `5 FAILURES` including `pageerror: max is not defined`; against the fixed code it is
**21/21 pass**.

### 23. 🔴 HIGH — the `sendInvite` Cloud Function always threw

`functions/index.js`:

```js
const { id: squadId, data } = await squadFor(uid);
…
const inviteId = `${id}_${uid}_${toUid}`, now = Date.now(), inviteRef = db.doc(`invites/${inviteId}`), previous = await inviteRef.get();
```

The destructuring **renames** `id` to `squadId` (`{ id: squadId }`), so the bare `id` on the next
line does not exist in that scope. Every squad invite failed with
`ReferenceError: id is not defined` before the invite document was ever written.

The same helper is destructured correctly elsewhere — `const { ref, data, id } = await squadFor(uid)`
in `removeMember`, `setMode` and `setReady` — which is why only `sendInvite` was affected.

**Fixed** by using `squadId` in the invite id.

**Note.** This one is not reachable from the local test suite (the Cloud Functions are not deployed
in this environment), so it was found by the new static scope analysis rather than by a runtime
probe. That is exactly the gap `undefined_refs_test.mjs` was added to close.

---

## Third pass — auditing the insertion (skydive / parachute) state machine

The C-130 feature ships a whole state machine — `idle → aircraft → deployment (free fall) →
airborne (canopy) → landing → on-foot` — and the audit went after it specifically. Six further
defects were found, all reproduced at runtime with a headless-Chrome probe against the published
build (`tools/qa/airdrop_test.mjs`, **7 failures before the fix, 11/11 after** — the probe has grown
to 16 checks since, see the fifth pass).

The fixes are published on the branch **`fix/airdrop-insertion`** (`a04e587`), based on the
published `main` (`e8b7984`). They are deliberately *not* merged into `main` yet because the
working tree is in the middle of a larger rewrite of the world and aircraft systems
(`AshfallWorld`, `TerrainGen`, `AircraftModel`, `FlightPhysics`, `RoadNetwork`, …) that touches the
same files.

### 24. 🔴 CRITICAL — jumping out of the aircraft threw `TypeError: this._prompt is not a function`

`src/game/Airdrop.js` defines a method `_prompt(text, ms)` — but the constructor also does:

```js
this._prompt = '';
```

The instance field **shadows the prototype method**, so every call to it fails:

| Call site | When |
|---|---|
| `Airdrop.jump()` (L349) | the player leaves the aircraft |
| `Airdrop.deployParachute()` (L366) | the canopy opens |
| `Airdrop.touchdown()` (L384) | the player lands |

The phase transition happens *before* the throw, so the insertion still appears to work, but the
exception aborts the rest of the frame in `src/main.js`'s update loop and is logged as an uncaught
error on every jump, canopy deploy and landing.

**Fixed** by initialising `this._promptText` — the field the method actually reads.

*Note:* the scope analyser in `undefined_refs_test.mjs` cannot see this one: `_prompt` *does*
resolve, to the (shadowed) instance property. It was found by the runtime probe.

### 25. 🔴 CRITICAL — the insertion survived the match and hijacked the next one

`Airdrop.cancel()` is only ever called from inside `Airdrop.update()` — when the player dies
mid-descent. Nothing cancels the insertion when a match is **left** or **ends** while the player is
still aboard the aircraft, so `airdrop.active` stays `true` across matches:

* `Game.spawnPlayer()` evaluates `const deploying = isBattleRoyaleMap(this.selectedMap) && !this.airdrop?.active;`
  → `false`, so the new match starts **without** an insertion …
* … while the game loop still calls `airdrop.update(dt)`, which is still in the `aircraft` phase.
  `_updateAircraft()` keeps writing the player's transform to the flying C-130, and `Game.js`
  suppresses the ground controller while `ad.phase === 'aircraft'`.

**Reproduced** (published build): start a Battle Royale match → leave it → start a TDM:

```
FAIL a TDM match is not hijacked by a stale insertion
     {"active":true,"phase":"aircraft","y":167.45,"mode":"tdm","map":"dockyard"}
```

The player is teleported back into a C-130 at 167 m in a mode that never asked for one, and cannot
move until they jump out again. The same happens after leaving mid-free fall.

**Fixed** by cancelling the insertion in `Game.startMatch()`, in `Menu.action('leave')` and in the
`onMatchEnd` handler.

### 26. 🔴 HIGH — the selected drop zone was ignored; the landing was 146.9 m off target

`Airdrop.jump()` gave the player the aircraft's full 30 m/s horizontal speed:

```js
p.velocity.copy(this._planeVel).addScaledVector(this._right(), 3.2).setY(-3);
```

The free fall then read **no input at all** — even though the on-screen prompt says
`FREE FALL · STEER WITH WASD · SPACE TO DEPLOY` — and the canopy's "passive guidance" could only
add ~9 m/s² against a velocity that was being damped toward zero at 3.4 s⁻¹, so the equilibrium
pull toward the target was only ≈2.6 m/s.

**Reproduced**: select Northstar Airport (110, 16) on the tactical map, jump, and the landing was
**146.9 m away** — the HUD's own distance readout never reached zero.

**Fixed**: the free fall now reads the steering input and damps the horizontal velocity toward it,
and a new `_steerTarget()` helper points the glide at the selected drop zone whenever the player is
not steering (manual input always wins). The same landing is now **0.6 m** from the marker.

### 27. 🔴 HIGH — the player could land outside the island and fall through the world

The ocean has **no collider** (`this.mesh(water, sea, …)` and the sand shelves are built with
`collide: false`), and the only collidable Ashfall ground is a single `ashfallRubble` box 340 × 320
centred on x=110 / z=0 (`src/world/Level.js`). A landing outside that box leaves the player
standing on nothing at y=0; once the phase flips to `on-foot` the fall guards in `Player.js`
(`position.y < -50`) kill them with a "Fall damage" card below the map.

**Fixed** by clamping the touchdown to the island's ground box.

### 28. 🟡 MEDIUM — the drop zone survived into the next match

`startDrop()` only overwrote `landingTarget` when a target was passed, and `Game.spawnPlayer()`
passes none — so the marker chosen in the previous match was still selected, still shown in the HUD
banner (`DROP ZONE <region> · <distance> M`) and still steering the next drop.

**Fixed** by clearing the target in `startDrop()` when no new one is supplied.

### 29. 🟢 LOW — two smaller defects in the same feature

* **Leaving the aircraft also fired the ground jump.** The space press consumed by the insertion
  was still handed to the player controller in the same frame, and `Player._jump()` overwrote the
  intended −3 m/s exit velocity with an upward hop (≈ +6.5 m/s) plus the ground-jump cloth sound.
  Fixed by clearing the jump command when the insertion consumes it.
* **The HUD banner said "DEPLOYED" but showed the alive count.** `Airdrop._setHud()` feeds the
  *living*-actor count into `#adRemaining`, so the banner read "27 DEPLOYED" once three bots were
  eliminated. The label now reads "ALIVE".

### New guard

`tools/qa/airdrop_test.mjs` drives the insertion through start → jump → canopy → landing and
across three match boundaries, asserting that the insertion never survives a match, that the
landing stays on the island and that it lands on the selected drop zone. Against the published
build it reports **7 FAILURES**; against the fixed branch it is **16/16 pass**.

---

## Fifth pass — re-auditing the insertion after the AAA procedural-world rewrite

The owner replaced the island with a 1.2 km procedural terrain (`b1cb7e8`) and the flight model with
a 6-DOF one (`FlightPhysics`), so the third pass had to be repeated against the new world: the old
dockyard map, its 340 m ground box and its short flight corridor no longer exist.

`tools/qa/airdrop_test.mjs` was re-run against the **published** branch (`origin/main` = `f6069e9`):
**9 of the 16 checks fail**. Only one of the six third-pass findings was actually repaired by the
rewrite (the `_prompt` shadowing, #24). The remaining five came back — and the 1.2 km world made
one of them far worse: the drop zone is now up to **800 m away from the insertion corridor**, so the
landing drifted **694 m** off target instead of 147 m.

The two checks that were added last measure the two defects the previous rounds could not see,
because they only show up on the **"Airdrop Warzone"** map — the small lobby map that the
third-pass fix was designed for and that the AAA rewrite silently broke again (#39, #40).

The fixes are published on the branch **`fix/airdrop-insertion-rewrite`**, based on the published
`main` (`f6069e9`).

### 32. 🔴 CRITICAL — the insertion survived the match and hijacked the next one

Identical in shape to #25, and still present after the rewrite: nothing cancels the insertion when a
match is left or ends while the player is still aboard the aircraft, so `airdrop.active` stays
`true` across the match boundary. `Game.spawnPlayer()` evaluates

```js
const deploying = isBattleRoyaleMap(this.selectedMap) && !this.airdrop?.active;
```

→ `false`, so the new match starts **without** an insertion, while the game loop still calls
`airdrop.update(dt)` in the `aircraft` phase. `_updateAircraft()` keeps writing the player's
transform to the flying C-130 and `Game.js` suppresses the ground controller while
`ad.phase === 'aircraft'`.

Measured on the published branch: after `menu.action('leave')` and a fresh TDM match on the
dockyard map, the player was still **riding the C-130 at y = 211.87 m** in a mode that never asked
for an insertion, and could not move.

**Fixed** by cancelling the insertion at every match boundary: `Game.startMatch()`,
`Menu.action('leave')` and the `onMatchEnd` handler in `src/main.js`.

### 33. 🔴 HIGH — the C-130 never flew to the selected drop zone

`AshfallWorld.getFlightPath()` returns one fixed corridor, `(-360, 215, -420) → (520, 215, 390)`,
and the insertion aircraft flew that line no matter which zone the player marked on the tactical
map. The default probe zone `(110, 257)` sits **800 m** away from the corridor's start and the
aircraft was still **757 m** from the zone when the probe gave up.

**Fixed** by routing the corridor through the selected zone. The corridor is flown as one straight
line, so the zone is put *on* that line: the line keeps the corridor's heading and is slid sideways
until it passes through the zone, and the aircraft is put on the new line at once — exactly the move
the corridor loop already makes when the aircraft reaches the end of a line.

The heading is deliberately **not** changed. That is a physical limit, not a simplification: a C-130
at insertion speed has a ~600 m turn radius, so it cannot be asked to make a 180° turn in flight.
Measured: with the zone merely *aimed at* (instead of the line being routed through it), the
aircraft entered a stable pursuit orbit around the zone and never came closer than **201 m**.
With the corridor routed through the zone the aircraft crosses it within **3 m**, every ~18 s.

### 34. 🔴 HIGH — the selected drop zone was ignored; the landing was 694 m off target

The canopy never aimed at the zone. The old code damped the horizontal velocity towards **zero**
at 3.4/s and then added a small assist on top of it. The damping removed ~3.4·v per second while
the assist added at most 9.5 m/s², so the steady state was a drift of **~2.8 m/s** towards the
target — the zone was never reached. Measured: 5 m of progress in 2 s.

**Fixed**: with no steering input the descent now glides *towards* the zone at a speed that scales
with the remaining distance (`min(cap, dist · 0.5)` m/s — 26 m/s under the canopy, 30 m/s in free
fall), so the approach is a smooth deceleration onto the zone instead of an overshoot. With input,
the player's own steering always wins.

### 35. 🔴 HIGH — free fall ignored the WASD steering the HUD promised

The airdrop HUD prints `FREE FALL · STEER WITH WASD`, but the free-fall branch of
`Airdrop._updateDescent()` read **no input at all** — only the canopy branch did. The descent
could not be influenced in any way while it mattered most.

**Fixed**: free fall reads the same keyboard / touch steering as the canopy.

### 36. 🟡 MEDIUM — the drop zone survived into the next match

Unchanged from #28: `startDrop()` only overwrote `landingTarget` when a target was passed, and
`Game.spawnPlayer()` passes none — so the marker chosen in the previous match was still selected,
still shown in the HUD banner and still steering the next drop. Measured on the published branch:
the zone `{110, 257}` was still set after the next match started.

**Fixed** by clearing the target in `startDrop()` — and in `Airdrop.cancel()`, so the marker also
disappears from the tactical map of a match that never had an insertion — while restoring the
level's own corridor.

### 37. 🟢 LOW — the HUD banner labelled the alive count "DEPLOYED"

The airdrop banner rendered `TOUCHDOWN · 30 DEPLOYED` — "DEPLOYED" is the number of players still
alive in the match, not the number who have left the aircraft, so the label was wrong.

**Fixed** by labelling it `ALIVE`.

### 38. 🟢 LOW — the insertion aircraft ignored its own speed target

The autopilot asked for 56 m/s but the throttle model never got there: `throttleSet` was
`0.65 + speedErr · 0.025`, so at 86 m/s (30 m/s too fast) the throttle was still at 0.3 and the
aircraft kept accelerating — at 0.65 throttle the C-130 settles at ~136 m/s. At 86 m/s a heavy
aircraft needs a **~1.4 km turn radius**, which is a large part of why it could never line up with
a drop zone (#33).

**Fixed** with a PI speed hold in `FlightPhysics.computeAutopilot()` (throttle 0.12 is the trim for
the 56 m/s corridor speed). The measured result: **53–58 m/s** instead of 86 m/s. The method is used
by the insertion aircraft only, so the player's own flight model is untouched.

### 39. 🔴 CRITICAL — on the "Airdrop Warzone" map the C-130 flew outside the map and the player died in the void

`Level.getFlightPath()` returns a corridor only for the Ashfall island (`activeMap === 'ashfall'`);
for every other map it returns `null`, and `Airdrop.startDrop()` only replaced the corridor when
the level provided one — so the corridor of the **previous match was kept**. After an Ashfall
match, the next "Airdrop Warzone" match therefore flew the 1.2 km Ashfall corridor
`(-360, 215, -420) → (520, 215, 390)`; and even in a fresh session the built-in default corridor
`(-220, 210, -320) → (440, 210, 320)` is outside the map as well.

The **"Airdrop Warzone"** lobby map is only **340 × 320 m** (`x ∈ [-60, 280]`, `z ∈ [-160, 160]`), so
the C-130 flew across the corner of the map and out over open water.

A player who jumped out descended past the ground plane and fell into the void. Measured on the
published build (`f6069e9`): the touchdown happened at `y = 0.6 m` and the player kept sinking —
`−10.7 m` → `−44.1 m` → `−89.3 m` — died of fall damage, and was **re-inserted into the C-130**
4 s later (a Battle Royale map re-inserts the player on respawn, so the loop repeated).
`tools/qa/airdrop_test.mjs` reproduces it: on the published build the corridor on that map is
`(-360, -420) → (520, 390)` — completely outside the 340 × 320 m map — and a jump ends at
`y = -11.34 m`, i.e. below the ground.

> The two failures that `tools/qa/flight_probe.mjs` used to report on the published build ("touchdown
> hands off to on-foot combat" and "combat hand-off works") were a **separate, probe-side artifact**:
> the probe jumped out of the aircraft at the corridor start, ~700 m from the centre of the safe
> zone, so the storm killed the player on the first on-foot frame and the match respawned them.
> With the corrected jump point the published build passes the whole probe as well (15/15) — the
> defect above only shows on the "Airdrop Warzone" map, which the insertion probe now covers.

**Fixed** by building the corridor from the map's own bounds when the level does not define one:
one straight line through the middle of the map, along the same heading, with both ends inside the
map (80 m margin). The result on the "Airdrop Warzone": the corridor is now
`(23, −80) → (197, 80)` instead of `(−360, −420) → (520, 390)`, and a jump from it lands on the
map at `y = 0.08 m` instead of falling out of the world.

### 40. 🟠 HIGH — the free fall had no air resistance, so every jump drifted ~165 m downrange

The player leaves the aircraft with `0.55 ×` its speed (≈ 31 m/s of horizontal velocity). Nothing
slowed that down during the free fall, so the sideways speed was kept for the whole descent: the
player landed **165 m away from the aircraft** (measured: the aircraft was at `(−20, −120)`, the
landing at `(93, 0)` — a drift of `(113, 120)`).

On the 1.2 km Ashfall island this was invisible (the drop-zone steering hides it), but on the
340 m "Airdrop Warzone" it is enough to walk off the edge of the map again — and it makes every
insertion without a selected drop zone land nowhere near where the player left the plane.

**Fixed** with the missing drag: the horizontal velocity now bleeds off in free fall (0.5 /s), so
the landing happens roughly below the aircraft. The measured landing on the "Airdrop Warzone"
moved from `(93, 0)` to `(76, −28)` relative to a corridor start of `(23, −80)`.

---

## Also checked and found correct

* **BR bot-fill arithmetic** — `br-solo` produces exactly 30 actors in 30 teams; `br-squad` produces
  30 actors as `[4,4,4,4,4,4,4,2]` (the last squad is intentionally short). Correct.
* **Clash Squad round lifecycle** — round 1 buy phase (500 coins, 18 s) → live → team wipe →
  `clashRound` 2, score `[1,0]`, coins 500 → 800 → buy phase, HUD `ROUND 2 · FIRST TO 4`.
  Correct. (`mode_probe.mjs` used to report this as three failures because it sampled the 3 s
  round break with a fixed 4.5 s sleep; the probe now waits for the round to advance.)
* **Spin double-spend** — five `_triggerLuckySpin()` calls in the same tick spend exactly 3 tokens.
  The `_isSpinning` guard is set synchronously before the first `await`. Correct.
* **Spin + navigate away** — exactly 3 tokens spent, `_isSpinning` cleared, the reward modal appears
  over the lobby. Acceptable.
* **Daily-login and mission claims** — both reject a second claim. Correct.
* **Pity / guarantee mechanic** — after 7 consecutive currency results the next spin is guaranteed an
  unowned cosmetic; duplicates convert to 300 Ruby and correctly do *not* reset the pity counter.
  Correct. (The exhausted-pool case was a bug — see #10.)
* **LocalHUD crosshair / cursor modules** — no regressions; `cursor_test.mjs` 18/18 and
  `hud_editor_test.mjs` 25/25 still pass.
* **The insertion with no zone marked** — the C-130 still flies the level's own corridor
  (`AshfallWorld.getFlightPath()`) when the map defines one, and a corridor derived from the map
  bounds when it does not; the corridor is restored when the zone is cleared (right-click on the
  tactical map) or when the insertion is cancelled.
* **The descent with no zone marked** — the parachute falls straight down and lands where the
  player is; only the *chosen* zone steers the descent.
* **The insertion probe's two false failures** — `flight_probe.mjs` used to jump out of the
  aircraft at the corridor start, ~700 m from the centre of the safe zone, so the storm killed the
  player on the first on-foot frame and the match respawned them. With the corrected jump point
  the probe passes on the published build as well (15/15): the flow was never broken.

---

## Verification

| Suite | Result |
|---|---|
| `tools/qa/check_conflict_markers.mjs` | **PASS** — 0 markers in 249 tracked source files |
| `tools/qa/undefined_refs_test.mjs` | **PASS** — no unresolved identifiers in 77 files (src/, functions/, server/) |
| `tools/qa/airdrop_test.mjs` | **16/16 pass** on `fix/airdrop-insertion-rewrite` (**9 of 16 fail** against the published build `f6069e9`) |
| `tools/qa/flight_probe.mjs` | **15/15 pass** on `fix/airdrop-insertion-rewrite` and **15/15 pass** against the published build `f6069e9` (the two checks it used to fail were a probe artifact, see #39) |
| `tools/qa/mode_flag_leak_test.mjs` | **5/5 pass** |
| `tools/qa/mode_probe.mjs` | **11/11 pass** |
| `tools/qa/event_probe.mjs` | **28/28 pass** |
| `tools/qa/firestore_rules_test.mjs` | **15/15 pass** against a real Firestore emulator |
| `tools/qa/settings_slider_test.mjs` | **21/21 pass** (5 failures against the unfixed slider handler) |
| `tools/qa/fix_smoke.mjs` | **all pass** (11 checks, no regressions) |
| `tools/qa/cursor_test.mjs` | **18/18 pass** (no regressions) |
| `tools/qa/hud_editor_test.mjs` | **25/25 pass** (no regressions) |
| `tools/qa/interp_test.mjs` | **all pass** (no regression in the multiplayer interpolation) |
| `tools/qa/relay_protocol_test.mjs` | **all pass** (no regression in the relay after the party-mode fix) |
| `vite build` | clean — 127 modules transformed |

All of the above were re-run against the **repaired** tree (the merge of the botched remote branch
resolved to the working implementation), not just against the local branch.

### End-to-end proof from a fresh clone of GitHub

The published branch was cloned from scratch into a clean directory, installed, built and booted:

```
git clone --depth 1 https://github.com/gowshik18vk-del/Atomic-Frontline.git   -> 0b561c8
npm ci                                                        -> clean
node tools/qa/check_conflict_markers.mjs   -> PASS (0 markers in 249 files)
node tools/qa/undefined_refs_test.mjs       -> PASS (no unresolved identifiers)
vite build                                  -> clean
node tools/qa/clone_boot_test.mjs           -> CLONE BOOT TEST PASS
node tools/qa/airdrop_test.mjs              -> ALL AIRDROP TESTS PASS (16/16)
```

The insertion probe is the important line here: the published `main` now passes **all 16 checks**
from a clean clone, while the build it replaces (`f6069e9`) failed 9 of them.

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
The same test was re-run after the C-130 merge — it is what exposed the `asphalt is not defined`
boot crash (finding #21), and it passes again now that the crash is fixed.

---

## Test files added

| File | Covers |
|---|---|
| `tools/qa/mode_flag_leak_test.mjs` | Bug #1 — mode flags across 6 consecutive matches |
| `tools/qa/mode_probe.mjs` | Bugs #2, #7 — wire-mode resolution, bot fill, round lifecycle, HUD round label |
| `tools/qa/event_probe.mjs` | Bugs #4, #5, #8, #9, #10, #11, #12, #13, #14, #16 — token balance, wallet merge, daily claim, mission rollover, pity meter, reward timing, NaN roll, wheel rotation, double-bound tiles, bot modes |
| `tools/qa/firestore_rules_test.mjs` | Bug #6 — the /players create denial and the patched client payload, against a real Firestore emulator |
| `tools/qa/check_conflict_markers.mjs` | The published-branch breakage — fails the build on unresolved conflict markers |
| `tools/qa/undefined_refs_test.mjs` | Bugs #21, #23 — scope analysis that fails on any identifier which resolves to no binding (also runs in CI) |
| `tools/qa/settings_slider_test.mjs` | Bug #22 — the Settings range sliders update, relabel and persist |
| `tools/qa/airdrop_test.mjs` | Bugs #24–#40 — the Battle Royale insertion: no exceptions, no state leak across matches, the landing stays on the island and hits the selected drop zone, the C-130 flies to the marked zone, the HUD banner is right, the corridor stays inside the map, the free fall no longer drifts downrange |
| `tools/qa/clone_boot_test.mjs` | End-to-end proof that a fresh GitHub clone boots and plays correctly |
| `tools/qa/error_sweep.mjs` | Broad UI/match error sweep — every page, every mode, pause/leave, post-match |
| `tools/qa/error_audit.mjs` | Clean-load console / network audit |
| `tools/qa/postmatch_probe.mjs` | Post-match flow: DOM + render state after a match ends |
| `tools/qa/flight_probe.mjs` | Battle Royale insertion end-to-end: C-130 flight to the safe zone, jump, freefall, manual parachute, controlled descent, touchdown, combat hand-off, insertion storm immunity, healing-bar state, screenshots + zero console errors (15/15) |
| `tools/qa/button_sweep.mjs` | Every control on every menu page, the HUD, the pause menu and the post-match card: 107 controls, zero throws and zero console errors (12/12) |
| `tools/qa/pass_probe.mjs` | Elite Pass A1 — tiers, free/premium gating, economics, duplicate→Ruby, season rollover, UI claim/upgrade (15/15) |

---

## Fourth pass — insertion HUD and storm immunity (December 2026)

Found by the new `tools/qa/flight_probe.mjs`, which flies the entire player-facing drop on the
current build. Both bugs were visible in the same screenshots that now serve as the regression
record (`tools/qa/shots/flight/`).

### #30 — the healing-channel bar was permanently visible ("USING FIELD MEDKIT 3.2s")

**Symptom.** Every match showed a green healing card frozen at `3.2s`, even at full health and
during the C-130 ride. It was visible in the first flight screenshots and made the HUD look
broken.

**Root cause.** `HudLayoutApplier.position()` reveals editor-hidden widgets with
`node.style.display = ''`. It ran for **every** managed element, including `#healingBar`, whose
`display:none` is a *functional* runtime state. Clearing it let the stylesheet's `display:flex`
take over, so the placeholder markup (fixed `3.2s` text) rendered for the whole match. `brStatus`
and `stormAlert` were only saved by being re-toggled every frame.

**Fix.** The applier now remembers the HUD's own inline `display` value before hiding an element
and restores exactly that value when the player re-enables it; it never force-shows a widget the
HUD has hidden. The stylesheet default for `.healing-channel-bar` is also `display:none`, so an
empty inline value can never expose it again.

**Verified.** `flight_probe.mjs` asserts the bar is `none` at rest, `flex` only while channelling,
and `none` again after cancel; `button_sweep.mjs` stays 12/12/107 controls with zero console errors.

### #31 — storm damage and the "OUTSIDE SAFE ZONE" warning ran during insertion

**Symptom.** Riding the C-130 from 200 HP to 100 HP in ~30 s, with the red storm warning flashing
during the flight. The diagnostic sampled `health: 200 → 100` while `airdrop.phase === 'aircraft'`.

**Root cause.** `ZoneCircle.checkPlayerDamage()` was called during the insertion state machine.
The C-130 corridor is deliberately outside the first safe zone, so the player took storm ticks
before ever landing. `touchdown()` resets health, which masked it in normal play — but a longer
flight or a higher zone DPS could kill the player in the air.

**Fix.** `checkPlayerDamage()` returns early (and clears the alert) while `airdrop.active` or the
player is in `aircraft` / `deployment` / `airborne` / `landing`. Damage resumes on the first
on-foot frame after touchdown.

**Verified.** `flight_probe.mjs` asserts 200 HP and `stormAlert: none` aboard the aircraft, through
freefall and parachute descent, then normal on-foot play afterwards.

## Sixth pass — the lobby mode cards (December 2026)

### #41 — the STRIKE SQUAD (Clash Squad) mode looked unclickable in the lobby

> Renumbered from #32 when it was merged with the fifth pass above, which uses #32–#40.

**Symptom.** The mode selector showed the STRIKE SQUAD card, but clicking the card (title/body)
did nothing; only the small DOCKYARD HARBOR button inside it worked. Separately, the dock's
STRIKE SQUAD pill switched the map to Dockyard but left the BATTLE ROYALE pill highlighted, so
it also looked like the click was ignored.

**Root cause (two independent defects).**
1. `.ff-mode-card` was styled with `cursor: pointer` and a hover lift but had **no click handler**.
   Only the nested `[data-choose-map]` button was wired, so the card's own affordance lied.
2. `Multiplayer.setPartyMode()` only updated `currentParty.mode` when `hostId === this.id`. The
   offline solo party is created with `hostId: 'LOCAL_HOST'` before the network identity exists,
   so the guard was false for the local host: the map changed but the party mode stayed `br`, and
   the lobby's `partyMode` (which prefers `party.mode` over the map) kept BATTLE ROYALE active.

**Fix.** The cards now carry `data-pick-mode` plus `role="button"`/`tabindex="0"`/Enter-Space
handling; a card-body click selects the mode's map and squad size, syncs the party mode, closes
the modal and re-renders, while nested size/map buttons keep their own handlers. `setPartyMode`
now treats `'LOCAL_HOST'` and the local member entry as the local host, so the dock highlight and
`currentParty.mode` actually change.

**Verified.** `tools/qa/lobby_mode_probe.mjs` (screenshots in `tools/qa/shots/modes/`): the dock
pill is top-most at its centre, clicking it selects Dockyard + TDM **and moves the active
highlight**, the Strike Squad card body selects the mode and closes the modal, the card reopens
as selected, the nested Dockyard button still works, and there are zero console errors — **8/8**.
The full button sweep stays **12/12** across 107 controls and the clean-load audit stays at
**0 console errors**.

### #33 — every kill leaked a supply crate, so matches decayed from 58 to 43 fps in 2 minutes

**Symptom.** "The game is super laggy after playing a while." Frame rate fell the longer a match
ran, in every mode, on every machine tier.

**Measurement.** `tools/qa/perf_probe.mjs`, `match_decay_probe.mjs` and `geo_growth_probe.mjs`
(AMD Radeon integrated GPU, real-player auto quality): the lobby holds a locked 60 fps and match
start stalls only ~0.6 s since the shader warm-up, but during pure bot combat the fps decayed
58 → 43 in two minutes while the scene accreted **+30 meshes, +67 GPU geometries, +43 textures**
with the JS heap flat. `geo_growth_probe` attributed **96 of 114 new geometries to
`EnemySupplyCrate`**.

**Root cause.** `LootDrops.drop()` built each crate from **8 fresh geometries** plus a permanent
physics body, and the only removal path was the *player* looting it (+15 s). Bots kill each other
constantly and never loot, so a 30-operator match accreted hundreds of crates — hundreds of extra
draw calls, shadow casters and rigid bodies. `_destroy` even documented the cost ("~8 geometries
per kill") while nothing ever called it for unlooted crates.

**Fix.** Crates now behave like ground loot in the rest of the genre: a hard cap of **16** (the
oldest far-from-player crate is recycled, never one open in the loot drawer), a **90 s lifetime**
with a 1.2 s shrink-out, and **one shared geometry set for all crates** (identical visuals, zero
per-kill GPU allocations; `_destroy` no longer disposes the shared set). Verified by
`tools/qa/loot_probe.mjs` — **6/6** (cap, sharing, expiry, shrink, active-drawer exemption,
reset) — and `geo_growth_probe` now reports **+22 geometries per 100 s of combat instead of +114**,
with the remainder being bounded first-load weapon LODs. Match fps no longer decays monotonically.

**Known remaining costs** (measured, not fixed here): switching graphics quality mid-match compiles
the new preset's program variants and blocks the main thread ~1.7–27 s (`getProgramParameter`);
in-match frame pacing on an integrated GPU oscillates between 16.7 and 33.3 ms with combat density.

## Seventh pass — the phone build (December 2026)

### #42 — Clash Squad's buy panel could not be used on a phone

**Symptom.** During the buy phase the shop was visible but every tap on a weapon did nothing;
the round then started with the default loadout. On a landscape phone the top and bottom rows of
the shop were also clipped.

**Root cause (two defects).**
1. `#hud` is `position: fixed` with `z-index: auto`, so it forms its own stacking context *below*
   `#touchControls` (`z-index: 15`). The full-height `.touch-zone-left` / `.touch-zone-right`
   therefore sat over the shop and swallowed every tap before it reached a `[data-clash-buy]`
   button. The desktop build was unaffected because the touch layer is hidden there.
2. `.clash-buy-panel` was centred with `translate(-50%, -50%)` and had no height cap or scroll.
   At 844×390 the 4-row grid was 359 px tall inside a 390 px viewport, so the first and last rows
   sat outside the screen.

**Fix.** A HUD modal now owns input explicitly: `HUD.modalOpen()` reports the shop / loot drawer /
tactical map, and `_syncModalInput()` hides the touch layer (`TouchControls.setSuppressed`) and
summons the desktop virtual cursor (`Input.setUICursor`, which works in both hold and toggle modes
and is ignored on touch devices). The buy panel, loot panel and map container now cap themselves to
`100dvh`, scroll internally and use safe-area padding; a landscape media query switches the shop to
4 columns × 2 rows (196 px tall at 844×390).

**Verified.** `tools/qa/mobile_test.mjs` — phone portrait 390×844 and landscape 740×360: shop fits
the viewport, the weapon button is the top-most element at its centre, a real touch tap buys the
MP-5 (credits 500→300, weapon `mp5`), the touch layer is hidden during buy and returns when the
round starts, MAP and the loot drawer suppress/restore touch, and all 12 action buttons are inside
the viewport with zero pairwise overlaps. Desktop: the cursor is summoned automatically in the buy
phase and a virtual-cursor click buys the gun; both paths stay free of console errors.

### #43 - the phone render profile was still a desktop profile

> **Update (this pass).** The first cut of the phone profile stripped *everything* (AO, bloom, SMAA
> and sun shadows were all removed), which made mobile look "very very basic and cheap". The profile
> is now tuned instead of gutted: **half-res Low AO, a bloom chain, SMAA and a real 512 px sun-shadow
> map are back on phones** (only the genuinely expensive passes stay off: the viewmodel light probe,
> the viewmodel sun shadow, full-res AO), with a 1000 m draw distance, 0.55 terrain LOD and 0.28
> foliage. All of it rides on the static shadow cache, so the shadow pass only redraws dynamic
> casters. Desktop keeps every pass at full quality — verified side by side in `mobile_test.mjs`
> (phone: `ao Low / bloom / shadow 512 / smaa`; desktop: `bloom / shadow 2048`).

**Symptom.** Even after the earlier "Low" preset, phones remained "super laggy" and hot.

**Root cause.** `Low` still enabled bloom, transparent particles, fog, a 512 px sun shadow and a
1600 m draw distance, and the Battle Royale branch of `Match.start()` spawned `def.players`
(30–51) skinned bots regardless of `settings.botCount`. Skinned actors, AO/bloom and the shadow
pass are the three dominant costs on a phone GPU.

**Fix.**
- `src/core/Device.js` is now the single phone/tablet/desktop detector (mobile UA, coarse pointer
  and screen size; a 1080p touch laptop stays desktop). `Renderer.gpuInfo` exposes `phone`/`tablet`.
- `Renderer.computeFeatures()` merges `MOBILE_FEATURES` (no AO, bloom, god rays, lens or SMAA; no
  viewmodel probe/shadow; 2 lights; lite materials; 1100 m view distance; 0.55 terrain LOD; 0.25
  foliage; no water/cloud detail) and `PHONE_FEATURES` (no sun shadows, 850 m, 0.4 LOD, 0.16
  foliage). The canvas is capped at 0.9× CSS resolution and auto-upscaling uses balanced FSR, so
  the internal buffer is roughly 0.6× native.
- `Game.actorBudget()` caps BR actors at 12 (phone) / 16 (tablet); humans are never trimmed and
  TDM/Clash squad sizes are unchanged.

**Verified.** `mobile_test.mjs` asserts the phone profile (no AO/bloom/shadow/SMAA, viewDist 850,
foliage 0.16), a 12-actor BR budget and a sub-CSS-resolution canvas, while desktop keeps bloom and
shadows. Existing `mode_probe`, `lobby_mode_probe`, `airdrop_test`, `cursor_test`, `fix_smoke` and
`hud_editor_test` were re-run (three stale assertions in them were corrected — see the note below).

### #44 — touch controls were missing core actions and overlapped

**Symptom.** Phone players could not loot or pick up weapons (no INTERACT button), could not open
the map or heal, and on narrow screens FIRE sat on top of CROUCH so taps hit the wrong control.
Movement was 8-way digital even though the stick is analogue.

**Fix.** The action buttons are now one anchored CSS grid (3 columns × 4 rows, FIRE spans three
rows), so overlap is impossible by construction at any size; a landscape media query shrinks the
grid. New buttons: LOOT (F), MED (H), FRAG (G, press-to-cook/release-to-throw) and MAP (M). The
stick writes an analogue `Input.touchMove` vector (dead zone 0.12, normalised) that `Game.update`
feeds straight into the player controller, while still pressing Shift past 70% for sprint.

**Freefall.** `Airdrop._readSteer()` read `input.moveVector`, which never existed, so the parachute
steered with the digital key fallback. It now reads `Input.touchMove` (and the sign was inverted
against the stick convention). `mobile_test.mjs` asserts a stick push of (0.6, -0.8) produces
steer (0.6, -0.8).

### #45 — the in-match HUD sat under the thumb controls on a phone

**Symptom.** On a 740×360 landscape phone the magazine count was behind FIRE/RELOAD, health was
under the joystick and the quick-slot bar, the minimap sat under the pause/MIC buttons, and the
"HOLD ALT FOR CURSOR" hint (keyboard-only) covered the screen. The always-on FPS readout ran across
the bottom edge on top of the quick slots.

**Fix.** `detectDevice()` now also stamps `is-mobile` on `<html>` (the same answer the renderer and
touch layer use, so a touch-screen laptop keeps the desktop HUD), and a phone-only block shrinks the
minimap to 108 px and moves it clear of the pause buttons, moves health above the quick-slot bar
with a dark backdrop and hides its streak pips, compacts ammo to name + magazine + reserve and puts
it left of the action grid (landscape) or above it (portrait), drops the bullet pips and key hints,
and narrows the compass. The cursor hint is skipped on touch devices, and the FPS readout now
defaults off on phones (the setting still works if the player turns it on).

**Verified.** `mobile_test.mjs` measures health / ammo / minimap / quickSlots against every visible
touch button and against each other at 390×844 and 740×360: zero overlaps, everything inside the
viewport, FPS readout hidden.

**Probe drift.** Three assertions had gone stale against earlier feature work and were failing on a
healthy build, which is why they are corrected here rather than "worked around": `mode_probe` still
expected the pre-expansion 30-operator Battle Royale (now 51, and it derives the count from
`mode.players` so it cannot drift again), `lobby_mode_probe` still looked for the old
`[data-party-mode="tdm"]` "STRIKE SQUAD" pill (renamed to `strike-squad` / "CLASH SQUAD"), and
`fix_smoke` still expected the Dockyard 160→110 m first ring after the Airdrop Warzone
(340→234 m) became the map that probe starts; it now asserts the first ring actually shrinks.


