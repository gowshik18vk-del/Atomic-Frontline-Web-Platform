A locally runnable, full 3D first-person shooter built with Three.js, Rapier physics, and Recast/Detour bot navigation. The scene includes an industrial depot, warehouse interiors, catwalks, office buildings, container yard, weather, smoke, lighting, animated soldiers, and squad bots that react to sight and sound and use cover.

## Run on Windows

1. Install Node.js 20 or newer if it is not already installed.
2. Double-click `Play Atomic Frontline.bat`.
3. The first launch downloads the game libraries; your browser opens when the local server is ready. Later launches skip the download.

For manual use: run `npm install`, then `npm run dev`, then open `http://localhost:5173`.

## Player accounts and first launch

The game opens an account-entry screen before the lobby. Google and Facebook sign-in use Firebase Authentication; new accounts choose a unique 3–16 character nickname and an operator insignia. Firebase Auth restores returning sessions, and player profiles, settings, and career totals are stored in Cloud Firestore. There is no guest sign-in in this flow.

1. Create a Firebase project and register a Web App.
2. In **Authentication → Sign-in method**, enable Google and Facebook. For Facebook, create/configure a Meta app and add its App ID and App Secret in Firebase's Facebook provider settings. Add Firebase's OAuth handler URL (`https://<project-id>.firebaseapp.com/__/auth/handler`) to the Meta app's valid OAuth redirect URIs. Never put the Facebook App Secret in Vite variables or client code.
3. In **Authentication → Settings → Authorized domains**, add the local development host and every deployed game domain. Configure the OAuth redirect domains required by the enabled providers. Google and Facebook provider credentials are managed in Firebase Console, not in this game's frontend environment.
4. Copy `.env.example` to `.env`, then fill in the Firebase Web App values for `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID`, and `VITE_FIREBASE_STORAGE_BUCKET` when provided.
5. Create the Firestore database in production mode, then publish [firestore.rules](firestore.rules) before testing profile creation. With Firebase CLI installed and the project selected, run `firebase deploy --only firestore:rules`. The rules enforce owner-only profile reads, unique nickname reservations, and authenticated profile writes.
6. Restart `npm run dev` after changing `.env`. Vite uses these public web settings at build time; production deployments must define the same `VITE_FIREBASE_*` variables before `npm run build`.

The Web API key in the Firebase Web App settings identifies the project and is intended for the client. Firestore rules and Firebase Auth enforce access. The multiplayer relay uses the Firebase project ID, Web API key, ID-token lookup, and owner-authenticated profile read to validate the callsign before joining online presence. The existing relay is separate from Firebase; Firebase login by itself does not add hosted matchmaking or synchronized gameplay. On Vercel, deploy the Vite frontend with the Firebase variables and deploy the Node multiplayer relay to a separate persistent Node host if online play is needed; configure its URL/proxy and HTTPS/WSS for production.

The stored profile includes the Firebase UID, nickname, selected insignia, optional provider email/photo, player ID, timestamps, career totals, and selected settings. The Firebase UID is the stable player ID. Profile documents are readable only by their owner; nickname availability records contain only the nickname and UID and support direct availability checks.

## Controls

- WASD + mouse: move and look
- Left mouse: fire; right mouse: aim
- Shift: sprint; double-tap Shift: tactical sprint
- C: crouch / slide; Space: jump, vault, or mantle
- R: reload; 1 / 2: weapon slots; G: grenade; V: melee
- Esc: pause; T: gunsmith while dead

### Touch controls (phones and tablets)

A phone or tablet is detected automatically (mobile browser + coarse primary pointer) and gets the
optimised render profile plus the touch layer; a touch-screen laptop keeps the desktop layout.

- Left thumb: analogue move stick (push past 70% to sprint)
- Right side of the screen: swipe to look / aim
- FIRE: the big red crosshair disc — hold to fire, drag to aim while firing; AIM (scope icon) toggles ADS
- CROUCH (crouching-operator icon), JUMP, RELOAD (circular arrow), SWAP (two arrows)
- LOOT (hand icon): interact, pick up weapons and open crates
- MED (cross case): field medkit; FRAG (grenade icon): press to cook, release to throw
- MAP (folded-map icon): tactical map (tap the map to set a Battle Royale drop point)
- II: pause menu; MIC: voice chat

In Clash Squad the buy menu takes over the screen: the touch layer stands down so taps reach the
weapons, and on desktop the in-match cursor is summoned automatically.

Use **Gunsmith** from the title menu to choose weapons and customize attachments. Settings, graphics, bot count, and difficulty are available in-game. The game needs a WebGL2-capable browser and hardware acceleration.

## Project and asset notes

This package is a rebranded local build of [cktang88/3d-fps](https://github.com/cktang88/3d-fps). The upstream code and its assets have their own license and attribution terms; see the in-game Credits page and `docs/` before redistributing. The game is a modern-era tactical FPS. A production-quality WWII conversion requires period-correct soldier, weapon, and environment assets; this build does not pretend its modern weapons are WWII models.

No Manus, OpenRouter, or fal API key is required to run the local game. `npm install` needs an internet connection on first launch.

## Multiplayer (local network)

Open **Multiplayer & Comms**, set your callsign, add a friend's callsign, and invite them when they appear online. Their game must connect to the same host. Accepting the invite starts the squad match automatically; players do not create or type room codes. On a local network, friends open `http://HOST-IP:5173`. The host relay uses port 8081. Voice is optional and asks for microphone access only when enabled.

This is real-time LAN multiplayer. Playing over the public internet requires deploying the relay on an internet-accessible server and configuring HTTPS/WSS plus TURN for networks that block peer-to-peer voice; no hosted relay account or paid service is included.

## Share with a friend over the internet

Run `Share Atomic Frontline.bat` on the host and keep its tunnel window open. Send your friend the temporary public URL so they can connect to the same game service; add their callsign and invite them from the in-game squad list. Voice remains optional.

The public link and party service work only while this PC is online and the share window is running. Quick Tunnel links are temporary and change each time you restart sharing. The friend list is saved on each device; online presence is provided by the current host relay, not a persistent cloud account service.
