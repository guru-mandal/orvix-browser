<p align="center">
  <img src="public/icon.png" alt="Orvix Browser Icon" width="96" height="96" />
</p>

<h1 align="center">Orvix Browser</h1>

<p align="center">
  Fast, lightweight, Android-first mobile web browser built with React, TypeScript, Tailwind CSS, and Capacitor.
</p>

---

## Features

- **Desktop-Style Top Tab Strip** — Pitch-black horizontally scrollable tab bar with flexible shrinking tabs, smooth auto-scroll to the active tab, pinned tabs, tab sleep memory saver, and a sticky `+` button.
- **Chrome-Style Smart Toolbar & Focus Panel** — Wide dark-teal pill search/URL bar with live autocomplete suggestions, Voice Search, Visual/QR Lens Search, and a focus panel featuring:
  - **Active Page Action Card** with one-tap **Share**, **Copy URL**, and **Edit URL** (with instant clear).
  - **"Link that you copied"** card with an eye toggle to reveal/hide clipboard links.
  - **Quick Shortcuts Row** for one-tap site launch.
- **Ultra-Strict Ads Block / Shield** — Blocks major ad, pop-under, and tracker networks, injects strict cosmetic CSS rules, locks unrequested auto-redirects and click-jacking overlays, skips video ad overlays, and neutralizes anti-adblock walls.
- **Zero-Trace Incognito Mode** — Private tabs stay strictly in volatile memory and are automatically closed and wiped (along with cookies and cache) whenever the app closes or moves to the background.
- **Synced Bookmarks & Quick Menu** — One-tap star button inside the URL bar synced with the Bookmarks manager, plus a compact three-dot (`⋮`) menu with Quick Translate (Hindi, Bengali, English), Pin Tab, Add to Home Screen / Install App, Desktop Site, and Dark Theme.
- **Built-In Downloads (`orvix://downloads/`)** — Opens in a dedicated browser tab with real-time search, storage usage indicator, multi-thread download controls (pause, resume, retry, schedule, refresh expired link), and download settings.
- **Extensions (`orvix://extensions/`)** — Dedicated extensions tab with one-tap Chrome Web Store access (Desktop User-Agent enabled), `.crx` / `.zip` extension package import, and simple per-extension ON/OFF toggles.

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons, Motion
- **Mobile Packaging:** Capacitor 6 Android (`com.mandal.orvix`)
- **CI/CD:** GitHub Actions automated Android APK build

---

## Getting Started

### Prerequisites

- Node.js 20+
- npm

### Local Development

```bash
npm install
npm run dev
```

Open `http://localhost:3000` in your browser.

### Production Build & Type Check

```bash
npm run lint
npm run build
```

---

## Building the Android APK

### Automated Build via GitHub Actions

Every push to `main` or `master` (or a manual trigger from the **Actions** tab via `workflow_dispatch`) runs `.github/workflows/build.yml` to:

1. Build the Vite production bundle (`dist/`).
2. Sync the Capacitor Android project (`com.mandal.orvix`, app name `Orvix`).
3. Configure `AndroidManifest.xml` with `usesCleartextTraffic="true"` and full browser permissions (`INTERNET`, `ACCESS_NETWORK_STATE`, `CAMERA`, `RECORD_AUDIO`, `READ_EXTERNAL_STORAGE`, `WRITE_EXTERNAL_STORAGE`).
4. Generate Android launcher icons across `mipmap-mdpi` through `mipmap-xxxhdpi` from `public/icon.png` (or `icon.png`).
5. Compile `android/app/build/outputs/apk/debug/app-debug.apk` and upload it as the **`Orvix-Browser-APK`** workflow artifact.

### Local Capacitor Android Build

Requires Java 17 (Temurin) and the Android SDK:

```bash
npm install
npm run build
npm install @capacitor/core@6 @capacitor/cli@6 @capacitor/android@6
npx cap add android
npx cap sync android
cd android && ./gradlew assembleDebug
```

The debug APK will be generated at `android/app/build/outputs/apk/debug/app-debug.apk`.

---

## License

This project is licensed under the MIT License — see the [LICENSE](LICENSE) file for details.

© 2026 Orvix Browser. All Rights Reserved.
