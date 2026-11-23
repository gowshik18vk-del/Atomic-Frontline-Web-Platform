# Atomic Frontline online services

## Current implementation boundaries

The game remains a Vite 8 browser app using vanilla JavaScript, Three.js 0.186, Rapier, and the existing Firebase Authentication / Firestore profile flow. Social actions go through callable Cloud Functions; clients do not write friend edges, squad membership, private-room records, Ruby, or inventory directly. Realtime Database carries online status and squad snapshots. Private room data/password hashes are stored in Firestore and checked in callable functions.

Phase 1 matchmaking deliberately searches for eight seconds, then starts the existing local match with bots. It is **not a live online match**; Colyseus/game-server synchronization remains future work. Squad membership, presence, and invitations are real cloud state after deployment. A private room can be created and joined, but private-room live roster synchronization, team reassignment, host kick, and host start are not yet implemented. Guest draws use the existing local demo wallet; signed-in draws and the room-pass store action are callable/server-side.

The old lobby has no live `TIPS` symbol or reference. Searches of `src` found no `TIPS` identifier. Existing `tools/qa/load_verify.mjs` contains a detector for that historical message; the source error is not present in this checkout.

## Firebase Console setup

1. Use the Firebase project already configured by this app or set the `VITE_FIREBASE_*` values from your own web app. Enable Authentication providers you intend to use (Google; Facebook requires Meta app credentials). Add `localhost` and your exact Vercel production/preview hostnames under Authentication → Settings → Authorized domains.
2. Create a Cloud Firestore database. The app already uses `players/{uid}` and `nicknames`; these rules preserve those documents and add social/economy policies. Back up the current rules before deploying because the project rules are replaced as a whole.
3. Create Realtime Database. Copy its URL into `VITE_FIREBASE_DATABASE_URL` in local `.env` and Vercel Project → Settings → Environment Variables. Keep `VITE_FIREBASE_FUNCTIONS_REGION` aligned with the deployed region (`us-central1` by default).
4. Cloud Functions require the Firebase **Blaze (pay-as-you-go)** plan. Billing can occur from function invocations, scheduled cleanup, Firestore, and Realtime Database use. Set budget alerts in Google Cloud Billing; budget alerts do not cap spending.
5. Install Firebase CLI, authenticate, select the intended project, then from this folder run `firebase deploy --only firestore:rules,firestore:indexes,database,functions`. Functions dependencies are in `functions/package.json` and use Node 20. Scheduled cleanup may require enabling Cloud Scheduler/Cloud Build services when Firebase prompts.
6. For stronger abuse resistance, enable App Check for the web app and enforce it for callable Functions after testing your production domain. App Check is not enabled in code/config yet.

## Local Emulator Suite

1. Install the Firebase CLI and run `npm install` in `functions/` once.
2. Copy `.env.example` to `.env`; set `VITE_USE_FIREBASE_EMULATORS=true`, `VITE_AUTH_EMULATOR_URL=http://127.0.0.1:9099`, and the RTDB URL to your project’s database URL (the app redirects it to local emulator port 9000).
3. Start `firebase emulators:start --only auth,firestore,database,functions` in one terminal, then `npm run dev` in another.
4. Create two test users in the Auth Emulator UI at `http://127.0.0.1:4000`, sign in from two browser profiles, and finish the operator profile for each.

The functions emulator uses the Admin SDK and the configured Firebase project ID. Use a non-production project ID for local work; do not connect the emulator workflow to production data.

## Two-account verification

1. Sign in as Account A and Account B in separate browser profiles. Copy each displayed `AF-XXXXXXXX` Player ID.
2. From A, enter B’s Player ID and send a friend request. In B, accept it. Confirm both friend lists show the relationship.
3. Leave B signed in and online. In A, create a squad and invite B. Accept from B’s in-app invite toast. Confirm both see the same squad and ready state, then test host mode/map changes, member removal, and leave/host promotion.
4. Copy a squad link, open it in a logged-out profile, sign in, then use “Join linked squad”.
5. Create a password-protected private room as A, then join from B with correct and incorrect passwords. Confirm the daily free Room Pass is consumed only after creation.
6. Signed-in accounts can make the free draw once per UTC day and spend server-held Ruby on further draws. Check the user document in Firestore to verify Ruby, pity, and skin inventory updates only after a callable succeeds.

## Assets

No new image/model asset is required for the code changes. The lobby continues to use the existing operator model, podium, maps, fonts and UI art already in `public/`. For an optional art refresh, supply original assets only: a transparent operator portrait (WebP/PNG, 1024×1536, under 1 MB), event banners (WebP, 1600×600, under 500 KB each), and up to three matching squad operator portraits (WebP/PNG, 512×768, under 400 KB each). These are optional and are not wired into this patch.
