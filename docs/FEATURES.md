# Free Fire-parity feature program

Staged plan to bring Atomic Frontline's lobby, modes and meta to Free Fire parity. Each stage is
built as small, verified increments (QA probe + screenshots before commit), on top of the existing
Free Fire-style lobby (`ff-lobby` squad podium, drag-to-rotate operator), Battle Royale
(solo/duo/squad, C-130 insertion) and Clash Squad 4v4 buy phase.

## Stage A — Lobby, meta and rewards

| Increment | Status | What it adds |
|---|---|---|
| **A1 · Elite Pass** | **done** | 30-tier season track with free + premium cells, pass XP from matches, Ruby premium upgrade, season rollover reset (see below) |
| A2 · Daily login calendar | pending | 7-day check-in wall with streak rewards (model exists: `loginStreak`, `claimDailyLogin`) |
| A3 · Store / bundles | pending | Ruby-priced cosmetic bundles page |
| A4 · Guild / clan panel | pending | Squad-side guild list, join/leave, weekly guild missions (local-first, cloud later) |
| A5 · Ranked badges | pending | Visible tier badges in the lobby profile card and squad slots |

## A1 · Elite Pass — implemented

**Data model** (`src/game/Progression.js`):

* `PASS_TIERS = 30`, `PASS_TIER_XP = 50`, `PASS_PREMIUM_COST = 500` (Ruby), season length shared
  with the event calendar (`EVENT_SEASON_MS`, 14 days).
* `PASS_REWARDS`: free track pays Ruby/tokens plus a banner (tier 5) and an emote (tier 15);
  the premium track adds the Ironveil (10) / Longwatch (20) / Redline (30) weapon finishes, the
  Nightglass outfit (25) and the second cosmetic (17). All grants reuse the wheel's
  `_grantSkin / _grantOutfit / _grantCosmetic` helpers, so **duplicates convert to Ruby
  automatically** — identical to the Lucky Royale rule.
* State: `passTier`, `passXp`, `passPremium`, `passClaimed` (`"tier:track"` keys). `cleanState`
  clamps numbers and drops malformed claim keys, so a corrupted save can never brick a cell.
* `recordMatch` awards pass XP: `10 + win bonus 10 + 2 per elimination (capped at 20)` — a
  30-kill Bot-mode blowout cannot leap half the track in one match.
* `refreshEventPeriods` resets tier/XP/premium/claims when the season rolls, the same way
  `shadow-strike` rolls.
* Claim gating (`claimPassReward`): tier reached → free always claimable → premium needs the
  upgrade → already-claimed rejected. Premium purchase (`buyPremiumPass`) charges exactly once
  and is rejected when already active or when the wallet is short.

**UI** (`src/ui/Menu.js` + `src/ui/hud.css`):

* New `pass` page (`passHtml`) reachable from a gold **ELITE PASS** tile in the lobby nav stack.
* Hero: season kicker + name, live season countdown (reuses the `data-event-countdown` ticker),
  tier / XP progress bar, premium CTA (or `PREMIUM ACTIVE` badge) and the Ruby wallet.
* Track: horizontally scrollable 30-tier rail, every tier showing its free and premium cell with
  five states — locked, reached, claimable (gold pulse), premium-locked (dashed), claimed.
* `bindPage` handlers for `data-pass-claim` and `data-pass-buy`, with the same toast + sound
  feedback language as the Lucky Royale page.

**Verification** — `tools/qa/pass_probe.mjs` (needs `vite preview` on :5173), screenshots in
`tools/qa/shots/pass/`: rendering (30 tiers / 60 cells), countdown tick, XP tiering with
carry-over, every gating rule, premium economics, duplicate→Ruby conversion, season rollover
reset, and the full UI claim + upgrade flows with zero console errors.

## Battle Royale insertion — verified end-to-end

`tools/qa/flight_probe.mjs` drives the exact player-facing drop on the live build and records a
screenshot per phase in `tools/qa/shots/flight/`:

1. **Board** — a BR match starts, the C-130 enters and the player boards automatically.
2. **Fly** — the aircraft is genuinely moving (≈95 m in 2 s at ≈209 m altitude), with the in-cargo
   HUD, altitude readout and `SPACE JUMP` prompt.
3. **Jump → freefall** — the door exit hands off to freefall, downward speed grows past 20 m/s,
   and steering is live.
4. **Parachute** — manual deployment opens the canopy, the descent settles at ≈11.5 m/s, and the
   `WASD TO STEER` prompt is shown.
5. **Touchdown** — the player lands grounded and alive, `deploymentState` returns to `on-foot`,
   and the landing reset is applied.
6. **Combat** — aiming and firing after the drop produces real shots, tracers/particles/decals
   and casings.
7. **Insertion hygiene** — 200 HP is preserved from boarding through touchdown (no storm ticks),
   the storm warning stays hidden during the flight, and the healing bar is hidden until an
   actual medkit channel begins.

Current result: **14/14 checks, zero console errors.** The probe also caught and now guards
audit findings #30 (phantom healing bar) and #31 (storm damage during insertion).

