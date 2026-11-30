# AGENTS.md

## Stack

Expo SDK 58 + React Native 0.88.1 + React 19.3, TypeScript 6.0, Yarn 4.18 (node-modules linker),
Node `26.13.1` (`.nvmrc`, `engines`). Android-focused: `app.json` configures only Android (package
`com.nadirean.vellum`). A dependency-free Node test suite covers pure timeline/time helpers; store
and component tests still need `jest`, `jest-expo`, and `@testing-library/react-native` (dependency
installation requires approval). Lint (ESLint 9 flat config with type-aware promise rules,
`eslint.config.mjs`) and format (Prettier 3.10) are configured.

## Commands

- `yarn start` — dev server with dev client (`expo start --dev-client`); app needs a dev build, not
  Expo Go.
- `yarn android` — `expo run:android`; generates the `android/` dir (gitignored) and runs a native
  build.
- `yarn iba` — `expo run:android --variant release` (personal release-variant build; debug-signed).
- `yarn typecheck` — `tsc --noEmit`; run before pushing.
- `yarn lint` — `eslint .`; import order, prettier, and floating-promise checks are enforced.
- `yarn test` — Node test runner for pure timeline/time helpers.
- `yarn lint --fix` — auto-fix import sorting and formatting (run after adding files).
- `yarn format` — `prettier --write`.
- `yarn expo config --type introspect` — inspect the merged native config/plugins without building.

## Path aliases (tsconfig.json; resolved by Metro automatically)

- Per-folder aliases under `app/`: `@components/*`, `@consts/*`, `@providers/*`, `@router/*`,
  `@screens/*`, `@stores/*`, `@type/*`, `@utils/*` (e.g. `@type/RouterTypes` →
  `app/types/RouterTypes`).
- `@screens/*` → `app/screens/*` (screens are NOT nested under the router); types live in
  `app/types/`, separate from consts.

## Architecture

- Entry: `"main": "expo/AppEntry"` → root `App.tsx` (default export — the app shell:
  `GestureHandlerRootView` + `SafeAreaProvider` + `StoreProvider` + `AppErrorBoundary` +
  `NavigationContainer` + splash logic). `StoreProvider` (`app/providers/StoreProvider.tsx`) creates
  a single `RootStore` and wraps the navigation stack. Screens consume store slices via
  `usePlayerStore()` / `useUIStore()` and are wrapped in `observer()` from `mobx-react-lite`.
- All app code lives under `app/`: `router/` (`Routes.tsx` — the navigator), `screens/`
  (`*Screen.tsx` files), `types/` (`RouterTypes.ts` = param list + global nav decl,
  `LibraryTypes.ts` = domain types, `PlaybackTypes.ts` = load/error types), plus `stores/`,
  `providers/`, `components/`, `consts/`, `utils/`.
- `consts/` holds shared constants, split per domain: `theme.ts`, `sizes.ts`, `playback.ts` (rates,
  timing), `files.ts` (audio/image extensions + scan yield), `storage.ts` (MMKV keys), and
  `regexes.ts` — every regex used in the app lives here.
- Stores (`app/stores/`) are MobX classes using
  `makeAutoObservable(this, { internalField: false, ... }, { autoBind: true })`. Non-observable
  fields (native player, listeners, timers, reaction disposers, load/duration tokens, media-sync
  flags) must be listed in the overrides object so they aren't treated as observables.
- `PlayerStore` owns ALL playback state (book, chapter, position, rate, durations, load phase,
  playback error). Loading is single-flight via `loadToken`; `loadPhase` is
  `idle | scanning | loading | ready | error`; the `isLoading` getter derives from it. Chapter
  requests during a load are queued (latest wins) via `pendingChapterRequest`, not dropped.
- `RootStore.bootstrap()` hydrates persisted state and calls `player.setup()`; `dispose()` tears
  down listeners, timers, and reactions via the StoreProvider mount effect.
- Background work lives in `PlayerStore.setup()` as MobX `reaction`s + plain subscriptions: progress
  persists while playing, on pause, on background, before switching books, and when a
  seek/rate/chapter change is dirty (not every 5s while paused); a coalesced media-sync loop keeps
  the playback notification in sync. Media PLAY/PAUSE commands map to explicit `play()`/`pause()`,
  not a toggle.
- Async flows (e.g. `loadBook`, `loadChapterAudio`) are auto-actions; observable writes that happen
  _after_ an `await` must be wrapped in `runInAction(...)` (MobX strict mode). Stale results are
  guarded by `loadToken`/`durationScanToken`.
- Persistence is synchronous via MMKV (`react-native-mmkv`, JSI — requires a native build, not Expo
  Go). All reads/writes go through `app/utils/localStore.ts` (a single `createMMKV()` instance);
  keys live in `app/consts/storage.ts`. `save*` calls are synchronous — no awaits.
- First run: App reads base folder from MMKV; no folder → `FolderSetup`, else `Library`.
- Each subfolder of the base folder is one audiobook. Title/author parsed from `Title [Author]`
  folder names; otherwise author = "Unknown Author" (`app/utils/scanner.ts`). Every book has a
  stable `key` (folder URI) and a chapter `fingerprint` (filename/size/mtime) for change detection.
- `LibraryScreen` scans once per folder state using refs (`lastScannedFolderRef`, `hasScannedRef`,
  `scanningRef`). Pull-to-refresh/Rescan call `loadBooks(true)` explicitly. An empty result is a
  stable empty library; a folder-level failure is a separate error state. Never reintroduce
  `books.length > 0` as a "has scanned" sentinel (it caused an empty-library rescan loop).
- Book progress is a whole-blob map `Record<bookKey, BookProgress>` under `@vellum/bookProgress.v2`,
  written synchronously via `LocalStore.saveBookProgress`. Legacy v1 data is migrated by folder-name
  id on first scan and kept for one release. `BookProgress` includes `schemaVersion: 2`,
  `fingerprint`, and `chapterDurations: (number | null)[]`.
- Cover focus (vertical crop 0–100, default 50) persisted per book under `@vellum/coverFocus.v2`
  (whole-blob `Record<bookKey, number>`), managed by `UIStore` (`getCoverFocusY`/`setCoverFocusY`);
  v1 folder-name keys migrate through `UIStore.migrateBooks`.
- Library sort preference (`recent`/`title`/`author` × direction, default recent-descending)
  persisted under `@vellum/librarySort.v1`, managed by `UIStore`; applied in `LibraryScreen` via
  `sortAudiobooks` (`app/utils/sorting.ts`) using `lastPlayedAt` for recency. Direction flips only
  the primary comparison; ties stay alphabetical.
- Chapter durations are `(number | null)[]`; `null` = unknown/unmeasurable, never zero. Cached
  durations are reused as-is (length + fingerprint match); missing values are measured in the
  background (batch 3) and never block opening. Book-wide progress/seek is disabled until
  `timelineComplete`; pure timeline math lives in `app/utils/timeline.ts`.
- The seek bar is the native `@react-native-community/slider`, living in
  `app/components/PlayerProgress.tsx`; it's "write-only" during drag, so the component mirrors a
  local `isSeeking`/`seekPositionMs` back into `value` instead of feeding it live progress. It is
  disabled and chapter-scoped while the book timeline is incomplete. The CoverFocusModal drag uses
  `react-native-gesture-handler` `Gesture.Pan` + a reanimated `useSharedValue` so the image tracks
  the finger on the UI thread; accessible Show Top/Show Bottom buttons provide a non-drag path.

## Gotchas

- `android/` and `expo-env.d.ts` are gitignored and generated by `expo run:*` — don't hand-create
  them. There are no local config plugins; use `expo config --type introspect` when you need to
  inspect the merged native config.
- Audio uses the new `expo-audio` API (`createAudioPlayer`, `player.replace()`), not deprecated
  `expo-av`.
- MobX strict mode is on: mutating an observable outside an action logs a warning. Since the store
  instance is stable, async callbacks read/write `this.*` directly (no ref mirrors needed), but wrap
  post-`await` writes in `runInAction`.
- Don't mark store fields `private` if they're referenced in the `makeAutoObservable` overrides
  object — TypeScript excludes private members from `AnnotationsMap`.
- Gestures need `GestureHandlerRootView` wrapping the app root (`App.tsx`); RNGH 3.3 + worklets 0.13
  are the deps. The legacy `Gesture.Pan()` builder still works in RNGH 3 (routed through
  `LegacyGestureDetector`); new code can use `usePanGesture`. No `babel.config.js` exists —
  `babel-preset-expo` auto-adds the `react-native-worklets/plugin` when present.
- System media controls come from `expo-media-control@1.0.12`, patched via
  `.yarn/patches/expo-media-control-npm-1.0.12-*.patch`. **Do not upgrade to 2.x** — it moves to
  Media3's standard notification and drops the custom options. **Do not call** `expo-audio`'s
  `setActiveForLockScreen` alongside it; both create a media session and the OS routes commands to
  only one.
- This is a personal, debug-signed build. `yarn iba` intentionally uses the generated debug
  keystore; do not add release-signing or permission-hardening config unless distribution scope
  changes.
- `StatusBar` has no `backgroundColor` prop on RN 0.88 (edge-to-edge). Screens now use
  `react-native-safe-area-context`; add bottom/top insets to any new list/scroll screen instead of
  fixed padding.
- Media control actions are handled by `expo-media-control` (not expo-notifications); the
  notification category is a single play/pause action plus previous/next/skip/seek capabilities.
- No store/component tests exist yet. `jest`, `jest-expo`, and `@testing-library/react-native` are
  the next required additions; do not claim those tests pass until they are installed and run. The
  Node suite only covers pure timeline/time helpers.

# Strict Execution Restraints

- **Never attempt to commit, branch, or push code** (e.g., `git commit`, `git checkout`,
  `git push`). The user handles version control.
- **Do not install or update dependencies** (`yarn add`, `pip install`). If a package is missing,
  simply state the package name in text and stop.

## Strict Search, Packaging & Documentation Protocols

- **Dynamic Search -> Semble:** For quick code discovery, finding specific file implementations, or
  searching for logic, always run `semble_search` first. Keep queries conceptual and concise.
- **Wholesale Aggregation -> Repomix:** If the user requests a deep architectural audit, major
  structural refactoring, or needs you to ingest a massive context of interrelated files, use the
  `pack_codebase` tool from the Repomix MCP server. Always pass `compress: true` to strip
  implementation details and save ~70% on token counts.
- **Up-to-Date Documentation -> Context7:** When writing React Native, Expo Router, Wagtail, or
  PyTorch logic, do not guess APIs or import structures. Use the Context7 tools:
  1. First, call `resolve-library-id` with the package name (e.g., "expo-router").
  2. Call `query-docs` with the resolved ID to get clean, latest official code examples.
