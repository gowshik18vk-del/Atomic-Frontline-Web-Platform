# Atomic Frontline

A locally runnable, full 3D first-person shooter built with Three.js, Rapier physics, and Recast/Detour bot navigation. The scene includes an industrial depot, warehouse interiors, catwalks, office buildings, container yard, weather, smoke, lighting, animated soldiers, and squad bots that react to sight and sound and use cover.

## Run on Windows

1. Install Node.js 20 or newer if it is not already installed.
2. Double-click `Play Atomic Frontline.bat`.
3. The first launch downloads the game libraries; your browser opens when the local server is ready. Later launches skip the download.

For manual use: run `npm install`, then `npm run dev`, then open `http://localhost:5173`.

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

Double-click the launcher on the host PC. Select **MULTIPLAYER**, enter the same room code on each PC, and connect. Share the host PC's local-network IP with the other players; they open `http://HOST-IP:5173`. The room relay uses port 8081. Windows Firewall may ask to allow Node.js on your private network. Each player gets a session player ID and a visible soldier avatar; movement is synchronized over WebSocket. Select **ENABLE VOICE** after joining and allow microphone access to use room voice.

This is real-time LAN multiplayer. Playing over the public internet requires deploying the relay on an internet-accessible server and configuring HTTPS/WSS plus TURN for networks that block peer-to-peer voice; no hosted relay account or paid service is included.

## Share with a friend over the internet

Run `Share Atomic Frontline.bat`. Keep its tunnel window open; it prints a temporary public URL. Open that link, click **MULTIPLAYER → CREATE ROOM → SHARE INVITE**, and send the copied invite to your friend. Their invite opens the game and joins that room automatically. Both players can enable voice after joining.

The public link and room server work only while this PC is online and the share window is running. Quick Tunnel links are temporary and change each time you restart sharing. Do not share private information in room names; room codes are not passwords.
