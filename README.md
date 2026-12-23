<p>
  <img src="assets/readme-icon.png" width="96" height="96" alt="Vellum icon" />
</p>

# Vellum

An Android local audiobook player. Point Vellum at a folder of audiobooks (one subfolder per book,
named `Title [Author]`), and it builds your library, remembers per-book progress, and plays chapters
in the background with system media controls and adjustable playback speed.

## Features

- **Folder-based library** — pick a base folder once; each subfolder becomes one audiobook.
- **Smart scanning** — titles/authors parsed from `Title [Author]` folder names, natural-number
  chapter sorting, audio files discovered by extension.
- **Library sorting** — recently played (default), title or author, ascending or descending.
- **Resume anywhere** — book progress (chapter, position, rate) persists across pause, backgrounding
  and book switches.
- **Full-screen player** — seek bar, ±60s rewind/forward, playback rates 0.5×–3.0×, and a chapter
  list with tap-to-jump.
- **Adjustable cover focus** — long-press the cover (or use Adjust Cover) to re-crop artwork
  vertically; persists per book and applies in library, player and notification.
- **System media controls** — background playback with play/pause/stop, previous/next chapter, ±15s
  skips and seek-scrubber support.

## Getting started

Requirements: Node `26.13.1`, Yarn 4 via Corepack, and the Android SDK.

```bash
corepack enable
yarn
yarn android        # debug native build and install; generates android/ on first run
yarn start          # dev server against an existing dev build
```

The app depends on native modules (MMKV JSI, expo-audio), so it must run on a development build,
not Expo Go. `android/` and `expo-env.d.ts` are generated and gitignored. Useful commands:
`yarn typecheck`, `yarn lint`, `yarn test`, `yarn iba` (release build), `yarn format`.
