# Atomic Frontline Official Website & Distribution Setup

## 1. Architecture Overview
- `/` (`index.html`): Official Atomic Frontline website (React + TypeScript + Tailwind CSS).
- `/play.html`: Existing 3D WebGL2 game client (preserved intact).
- Native Electron (`.exe`) and Capacitor Android (`.apk`) shells automatically boot `/play.html`.
- `/download`: Official Download Centre serving **only** `.apk` (Android) and `.exe` (Windows Installer & Portable) builds. Visitors sign in with Google before downloading or launching Browser Play.
- `/admin`: Server-authorized Administrator Dashboard.

## 2. Deploy Firebase Rules & Admin Function
In the Firebase account for your project (`VITE_FIREBASE_PROJECT_ID` in `.env` / Vercel environment variables):

```bash
firebase login
firebase use <your-project-id>
firebase deploy --only firestore:rules,storage,functions
```

### Rotating the Admin Access Code (Optional)
Server-side verification in `functions/index.js` (`claimAdminAccess`) and `server/multiplayer.js` (`/api/admin/verify-code`) checks the SHA-256 digest of the access code. To override via environment variable without touching code, set `ADMIN_ACCESS_CODE` in `functions/.env` (for Cloud Functions) or `.env` (for local Node server). Never place the code in `VITE_*` frontend variables.

## 3. Publish Your `.apk` and `.exe` Binaries to Firebase Storage
You have two ways to publish the builds in `dist-android/` and `dist-electron/` for your live Vercel deployment:
1. **Via Admin Dashboard (`/admin`)**: Sign in with Google, enter your Admin Access Code below Continue with Google, then upload `.apk` and `.exe` builds directly in the **BUILDS** tab.
2. **Via CLI (`scripts/publish-builds.mjs`)**:
   ```bash
   set GOOGLE_APPLICATION_CREDENTIALS=path\to\service-account.json
   node scripts/publish-builds.mjs
   ```

## 4. Local Development
Run `npm run dev` (or `npm run build && npm run preview`). When running locally, `/api/builds/local` automatically detects:
- `dist-android/Atomic Frontline-1.0.0.apk`
- `dist-electron/Atomic Frontline Setup 1.0.0.exe`
- `dist-electron/Atomic Frontline-1.0.0-Portable.exe`
and streams real `.apk` / `.exe` downloads with live progress until cloud builds are uploaded to Firebase Storage.
