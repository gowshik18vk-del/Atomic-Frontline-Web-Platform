# Atomic Frontline

A locally runnable, full 3D first-person shooter built with Three.js, Rapier physics, and Recast/Detour bot navigation. The scene includes an industrial depot, warehouse interiors, catwalks, office buildings, container yard, weather, smoke, lighting, animated soldiers, and squad bots that react to sight and sound and use cover.

## Run on Windows

1. Install Node.js 20 or newer if it is not already installed.
2. Double-click `Play Atomic Frontline.bat`.
3. The first launch downloads the game libraries; your browser opens when the local server is ready. Later launches skip the download.

For manual use: run `npm install`, then `npm run dev`, then open `http://localhost:5173`.

## Google operator accounts

Google sign-in needs a Google Identity Services **Web application OAuth client ID**. Create one in Google Cloud Console and add the game origin (for local play, `http://localhost:5173`) to its authorized JavaScript origins. Copy `.env.example` to `.env` and set `GOOGLE_CLIENT_ID` to that client ID. Restart the game after changing the file. The launcher starts the profile API and multiplayer relay together; the client ID is read at runtime, so no rebuild is required.

On first Google sign-in, choose a unique 3–20 character callsign. The profile is stored on the host PC in `data/operator-profiles.json`; that file is ignored by Git. The browser keeps the short-lived Google ID token in memory only, and the server verifies it before reading or changing a profile. For LAN or public hosting, add each HTTPS game origin to the OAuth client and serve the game and API over HTTPS.

## Controls

- WASD + mouse: move and look
- Left mouse: fire; right mouse: aim
- Shift: sprint; double-tap Shift: tactical sprint
- C: crouch / slide; Space: jump, vault, or mantle
- R: reload; 1 / 2: weapon slots; G: grenade; V: melee
- Esc: pause; T: gunsmith while dead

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
