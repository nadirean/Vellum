import { AppState } from 'react-native';

import { AudioPlayer, AudioStatus, createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import { Command } from 'expo-media-control';
import { IReactionDisposer, makeAutoObservable, reaction, runInAction } from 'mobx';

import { Audiobook } from '@type/LibraryTypes';
import type { LoadPhase, PlaybackError, PlaybackErrorKind } from '@type/PlaybackTypes';
import type { RootStore } from '@stores/RootStore';
import { getNotificationArtworkUri } from '@utils/coverArtwork';
import * as LocalStore from '@utils/localStore';
import * as MediaControls from '@utils/mediaControls';
import {
  bookPositionMs as computeBookPositionMs,
  findChapterAtBookPosition,
  isTimelineComplete as computeTimelineComplete,
  totalDurationMs as computeTotalDurationMs,
} from '@utils/timeline';
import {
  CHAPTER_SCAN_BATCH,
  DURATION_MEASURE_TIMEOUT_MS,
  PROGRESS_SAVE_INTERVAL_MS,
  SEEK_TIMEOUT_MS,
  SKIP_MS,
  WAIT_FOR_LOAD_TIMEOUT_MS,
} from '@consts/playback';

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

interface PendingChapterRequest {
  book: Audiobook;
  chapterIndex: number;
  positionMs: number;
  shouldPlay: boolean;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Resolves true when the native seek settles, false on timeout or rejection. */
function seekWithTimeout(promise: Promise<void>, timeoutMs: number): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(false);
      }
    }, timeoutMs);

    void promise.then(
      () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(true);
        }
      },
      () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(false);
        }
      },
    );
  });
}

/** Create a temporary player to measure a duration, returning null on timeout/error. */
async function measureDuration(uri: string): Promise<number | null> {
  return new Promise<number | null>((resolve) => {
    let tmpPlayer: AudioPlayer;
    try {
      tmpPlayer = createAudioPlayer({ uri });
    } catch {
      resolve(null);
      return;
    }

    let settled = false;
    let sub: { remove: () => void } | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const finish = (duration: number | null) => {
      if (settled) return;
      settled = true;
      if (sub) sub.remove();
      if (timer !== null) clearTimeout(timer);
      try {
        tmpPlayer.remove();
      } catch {
        /* ignore */
      }
      resolve(duration);
    };

    timer = setTimeout(() => finish(null), DURATION_MEASURE_TIMEOUT_MS);

    sub = tmpPlayer.addListener('playbackStatusUpdate', (status: AudioStatus) => {
      if (status.error) {
        finish(null);
        return;
      }
      if (status.isLoaded && status.duration > 0) {
        finish(Math.round(status.duration * 1000));
      }
    });
    if (settled) sub.remove();
  });
}

/* ------------------------------------------------------------------ */
/*  Store                                                              */
/* ------------------------------------------------------------------ */

/**
 * Owns all playback state for the whole app: the currently loaded audiobook, active chapter,
 * position, rate, and chapter durations, plus the native expo-audio player and every listener,
 * timer, and MobX reaction wired up during setup.
 *
 * Loading is single-flight: every book/chapter load captures a monotonically increasing token,
 * and stale results are discarded. Chapter requests made while a load is in flight are queued
 * (latest wins) rather than silently dropped.
 */
export class PlayerStore {
  // Observables
  currentBook: Audiobook | null = null;
  currentChapterIndex = 0;
  isPlaying = false;
  positionMs = 0;
  durationMs = 0;
  rate = 1.0;
  chapterDurations: (number | null)[] = [];
  loadPhase: LoadPhase = 'idle';
  playbackError: PlaybackError | null = null;

  // Non-observable internals (stable refs for native player and listeners)
  player: AudioPlayer | null = null;
  listener: { remove: () => void } | null = null;
  loadToken = 0;
  pendingChapterRequest: PendingChapterRequest | null = null;
  durationScanToken = 0;
  durationScanAttempted = new Set<string>();
  pendingSeekTargetMs: number | null = null;
  lastSeekTime = 0;
  progressDirty = false;
  saveTimer: ReturnType<typeof setInterval> | null = null;
  persistReaction: IReactionDisposer | null = null;
  notificationReaction: IReactionDisposer | null = null;
  appStateSub: { remove: () => void } | null = null;
  mediaControlRemove: (() => void) | null = null;
  mediaSyncRunning = false;
  mediaSyncDirty = false;
  disposed = false;
  root: RootStore | null = null;

  constructor() {
    makeAutoObservable(
      this,
      {
        player: false,
        listener: false,
        loadToken: false,
        pendingChapterRequest: false,
        durationScanToken: false,
        durationScanAttempted: false,
        pendingSeekTargetMs: false,
        lastSeekTime: false,
        progressDirty: false,
        saveTimer: false,
        persistReaction: false,
        notificationReaction: false,
        appStateSub: false,
        mediaControlRemove: false,
        mediaSyncRunning: false,
        mediaSyncDirty: false,
        disposed: false,
        root: false,
      },
      { autoBind: true },
    );
  }

  /* ---- derived values ---- */

  get isLoading(): boolean {
    return this.loadPhase === 'scanning' || this.loadPhase === 'loading';
  }

  /** True only when every chapter has a positive measured duration. */
  get timelineComplete(): boolean {
    return computeTimelineComplete(this.chapterDurations);
  }

  /** Sum of every known chapter duration; incomplete while `timelineComplete` is false. */
  get totalBookDurationMs(): number {
    return computeTotalDurationMs(this.chapterDurations);
  }

  /** Book-wide position, or null while any chapter duration is unknown. */
  get bookPositionMs(): number | null {
    return computeBookPositionMs(this.currentChapterIndex, this.positionMs, this.chapterDurations);
  }

  /** Duration used for chapter-scoped UI when the book-wide timeline is incomplete. */
  get chapterDurationMs(): number | null {
    const measured = this.chapterDurations[this.currentChapterIndex];
    if (measured !== null && measured !== undefined && measured > 0) return measured;
    return this.durationMs > 0 ? this.durationMs : null;
  }

  /* ---- setup / dispose ---- */

  /**
   * Boots background playback support: configures the audio session for background/silent-mode
   * playback and wires the reaction-based side effects that persist progress (on pause, every 5s
   * while playing, and on backgrounding) and keep the media controls current.
   */
  setup() {
    if (this.persistReaction) return;
    this.disposed = false;
    void setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: true,
      interruptionMode: 'duckOthers',
    }).catch((error) => {
      console.error('Failed to configure audio mode:', error);
    });

    this.mediaControlRemove = MediaControls.addListener((event) => {
      switch (event.command) {
        case Command.PLAY:
          this.play();
          break;
        case Command.PAUSE:
          this.pause();
          break;
        case Command.STOP:
          this.stopFromMediaControls();
          break;
        case Command.NEXT_TRACK:
          void this.goToNextChapter();
          break;
        case Command.PREVIOUS_TRACK:
          void this.goToPreviousChapter();
          break;
        case Command.SKIP_FORWARD:
          void this.seekRelative(SKIP_MS);
          break;
        case Command.SKIP_BACKWARD:
          void this.seekRelative(-SKIP_MS);
          break;
        case Command.SEEK:
          if (event.data?.position != null) {
            void this.seekToBookPosition((event.data.position as number) * 1000);
          }
          break;
      }
    });

    // Persist immediately when playback pauses.
    this.persistReaction = reaction(
      () => (this.currentBook && !this.isLoading ? this.isPlaying : null),
      (isPlaying) => {
        if (isPlaying === false && this.currentBook) {
          try {
            this.persistCurrentProgress(true);
          } catch (err) {
            console.error('Failed to persist progress for book:', this.currentBook?.key, err);
          }
        }
      },
    );

    // Persist every 5s only while playing, or when a seek/rate/chapter change is dirty.
    this.saveTimer = setInterval(() => {
      if (this.currentBook && !this.isLoading && (this.isPlaying || this.progressDirty)) {
        try {
          this.persistCurrentProgress(this.isPlaying);
        } catch (err) {
          console.error('Failed to persist progress for book:', this.currentBook?.key, err);
        }
      }
    }, PROGRESS_SAVE_INTERVAL_MS);

    this.appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'background' || nextState === 'inactive') {
        try {
          this.persistCurrentProgress(this.isPlaying);
        } catch (err) {
          console.error('Failed to persist progress while backgrounding:', err);
        }
      }
    });

    // Keep the media controls in sync with book/playback transitions. Position is intentionally
    // not tracked: Android animates the scrubber natively from the reported rate.
    this.notificationReaction = reaction(
      () =>
        this.currentBook
          ? [this.currentBook.key, this.isPlaying, this.rate, this.loadPhase].join('|')
          : null,
      () => {
        if (!this.currentBook) {
          void MediaControls.dismissMediaControls().catch((error) => {
            console.error('Failed to dismiss media controls:', error);
          });
          return;
        }
        if (this.isLoading) return;
        this.requestMediaSync();
      },
    );
  }

  dispose() {
    this.disposed = true;
    this.loadToken++;
    this.durationScanToken++;
    this.durationScanAttempted.clear();
    this.pendingChapterRequest = null;
    this.mediaSyncDirty = false;

    void MediaControls.dismissMediaControls();
    this.mediaControlRemove?.();
    this.mediaControlRemove = null;
    void MediaControls.removeAllListeners();

    this.appStateSub?.remove();
    this.appStateSub = null;

    if (this.saveTimer !== null) {
      clearInterval(this.saveTimer);
      this.saveTimer = null;
    }
    this.persistReaction?.();
    this.persistReaction = null;
    this.notificationReaction?.();
    this.notificationReaction = null;

    this.listener?.remove();
    this.listener = null;
    try {
      this.player?.remove();
    } catch {
      /* ignore */
    }
    this.player = null;
  }

  /* ---- media controls sync ---- */

  /** Pauses playback and removes the system media notification (Stop on the controls). */
  stopFromMediaControls() {
    this.pause();
    void MediaControls.dismissMediaControls().catch((error) => {
      console.error('Failed to dismiss media controls:', error);
    });
  }

  /** Request a coalesced media-control sync; always reads the latest store state. */
  requestMediaSync() {
    if (this.disposed) return;
    this.mediaSyncDirty = true;
    if (this.mediaSyncRunning) return;
    this.mediaSyncRunning = true;
    void this.drainMediaSync();
  }

  private async drainMediaSync() {
    try {
      while (this.mediaSyncDirty && !this.disposed) {
        this.mediaSyncDirty = false;
        const book = this.currentBook;
        if (!book) {
          await MediaControls.dismissMediaControls();
          continue;
        }
        if (this.isLoading) continue;
        await this.syncMediaControls(book);
      }
    } catch (error) {
      console.error('Failed to sync media controls:', error);
    } finally {
      this.mediaSyncRunning = false;
      if (this.mediaSyncDirty) this.requestMediaSync();
    }
  }

  /**
   * Pushes current book metadata and playback state to the system media controls. The book key is
   * re-checked after every await so a slow artwork crop can never overwrite a newer book.
   */
  private async syncMediaControls(book: Audiobook) {
    if (this.disposed) return;
    try {
      await MediaControls.ensureMediaControls();
      if (this.disposed || this.currentBook?.key !== book.key) return;

      const focusY = this.root?.ui.getCoverFocusY(book.key) ?? 50;
      const coverUri = book.coverUri
        ? await getNotificationArtworkUri(book.key, book.coverUri, focusY)
        : null;
      if (this.disposed || this.currentBook?.key !== book.key) return;

      await MediaControls.updateMetadata({
        title: book.title,
        author: book.author,
        coverUri,
        durationMs: this.timelineComplete ? this.totalBookDurationMs : undefined,
      });
      if (this.disposed || this.currentBook?.key !== book.key) return;

      await MediaControls.updatePlaybackState(
        this.isPlaying,
        this.timelineComplete ? (this.bookPositionMs ?? 0) : 0,
        this.rate,
      );
    } catch (error) {
      console.error('Failed to sync media controls:', error);
    }
  }

  /** Re-pushes metadata to the media controls, e.g. right after the cover focus changes. */
  refreshMediaMetadata() {
    this.requestMediaSync();
  }

  /* ---- persistence ---- */

  /**
   * Synchronously writes the current chapter index, position, measured durations, rate, and
   * timestamp into the persisted progress map. No-op while a book is loading so a half-switched
   * state is never captured. `touchLastPlayed` is false for idle dirty saves so pausing does not
   * keep changing the library's "recently played" ordering.
   */
  persistCurrentProgress(touchLastPlayed = this.isPlaying) {
    const book = this.currentBook;
    if (!book || this.isLoading) return;

    const existing = LocalStore.getBookProgress(book.key);
    const durations = [...this.chapterDurations];
    while (durations.length < book.chapters.length) durations.push(null);

    LocalStore.saveBookProgress(book.key, {
      schemaVersion: 2,
      fingerprint: book.fingerprint,
      currentChapterIndex: this.currentChapterIndex,
      positionMs: this.positionMs,
      chapterDurations: durations.slice(0, book.chapters.length),
      lastPlayedAt: touchLastPlayed ? Date.now() : (existing?.lastPlayedAt ?? Date.now()),
      rate: this.rate,
    });
    this.progressDirty = false;
  }

  /* ---- core: load a single chapter's audio ---- */

  /**
   * Public chapter-load entry point. While another load is in flight, the latest request is
   * queued and applied after the current load settles. Never silently drops a request.
   */
  async loadChapterAudio(
    book: Audiobook,
    chapterIndex: number,
    positionMsArg: number,
    shouldPlay: boolean,
  ) {
    if (!this.currentBook || this.currentBook.key !== book.key) {
      await this.loadBook(book);
      if (this.currentBook?.key !== book.key) return;
    }

    if (this.isLoading) {
      this.pendingChapterRequest = { book, chapterIndex, positionMs: positionMsArg, shouldPlay };
      return;
    }

    const token = ++this.loadToken;
    await this.loadChapterAudioInternal(book, chapterIndex, positionMsArg, shouldPlay, token);
    if (token === this.loadToken) {
      this.drainPendingRequest();
      if (this.loadPhase === 'ready') {
        this.startMissingDurationScan(book);
      }
    }
  }

  private drainPendingRequest() {
    const pending = this.pendingChapterRequest;
    if (!pending) return;
    this.pendingChapterRequest = null;

    if (!this.currentBook || this.currentBook.key !== pending.book.key || this.isLoading) {
      if (this.currentBook?.key === pending.book.key && this.isLoading) {
        this.pendingChapterRequest = pending;
      }
      return;
    }

    const token = ++this.loadToken;
    void this.loadChapterAudioInternal(
      pending.book,
      pending.chapterIndex,
      pending.positionMs,
      pending.shouldPlay,
      token,
    ).then(() => {
      if (token === this.loadToken) {
        this.drainPendingRequest();
        if (this.loadPhase === 'ready') {
          this.startMissingDurationScan(pending.book);
        }
      }
    });
  }

  private async loadChapterAudioInternal(
    book: Audiobook,
    chapterIndex: number,
    positionMsArg: number,
    shouldPlay: boolean,
    token: number,
  ): Promise<boolean> {
    if (token !== this.loadToken) return false;

    const chapter = book.chapters[chapterIndex];
    if (!chapter) {
      this.reportPlaybackError('Chapter not found.', chapterIndex, 'load');
      runInAction(() => {
        this.loadPhase = 'error';
        this.isPlaying = false;
      });
      return false;
    }

    runInAction(() => {
      this.currentBook = book;
      this.currentChapterIndex = chapterIndex;
      this.positionMs = positionMsArg;
      this.durationMs = 0;
      this.isPlaying = false;
      this.loadPhase = 'loading';
      this.playbackError = null;
      this.pendingSeekTargetMs = null;
      this.lastSeekTime = 0;
    });

    this.listener?.remove();
    this.listener = null;

    try {
      if (this.player) {
        this.player.replace({ uri: chapter.uri });
      } else {
        this.player = createAudioPlayer({ uri: chapter.uri });
      }

      const player = this.player;
      player.setPlaybackRate(this.rate);
      this.listener = player.addListener('playbackStatusUpdate', (status) => {
        this.handlePlaybackStatus(status, token);
      });

      const loaded = await this.waitForPlayerLoad(player);
      if (token !== this.loadToken) return false;

      if (!loaded) {
        this.reportPlaybackError(
          'Audio could not be loaded. The file may be missing or unsupported.',
          chapterIndex,
          'load',
        );
        this.player?.pause();
        runInAction(() => {
          this.loadPhase = 'error';
          this.isPlaying = false;
        });
        return false;
      }

      if (positionMsArg > 0) {
        runInAction(() => {
          this.positionMs = positionMsArg;
          this.pendingSeekTargetMs = positionMsArg;
          this.lastSeekTime = Date.now();
        });
        const seeked = await seekWithTimeout(player.seekTo(positionMsArg / 1000), SEEK_TIMEOUT_MS);
        if (token !== this.loadToken) return false;
        if (!seeked) {
          this.reportPlaybackError('Could not seek in this chapter.', chapterIndex, 'seek');
          this.player?.pause();
          runInAction(() => {
            this.loadPhase = 'error';
            this.isPlaying = false;
          });
          return false;
        }
      }

      if (token !== this.loadToken) return false;
      if (shouldPlay) {
        player.play();
      }

      const loadedDuration = player.duration > 0 ? Math.round(player.duration * 1000) : null;
      runInAction(() => {
        if (loadedDuration !== null) {
          this.durationMs = loadedDuration;
          const next = [...this.chapterDurations];
          next[chapterIndex] = loadedDuration;
          this.chapterDurations = next;
          this.durationScanAttempted.delete(`${book.key}:${chapterIndex}`);
        }
        this.loadPhase = 'ready';
        this.isPlaying = shouldPlay;
        this.progressDirty = true;
      });

      this.persistCurrentProgress(false);
      this.requestMediaSync();
      return true;
    } catch (error) {
      if (token === this.loadToken) {
        console.error('Error loading chapter:', error);
        this.reportPlaybackError(errorMessage(error), chapterIndex, 'load');
        this.player?.pause();
        runInAction(() => {
          this.loadPhase = 'error';
          this.isPlaying = false;
        });
      }
      return false;
    }
  }

  /**
   * Resolves once the player reports itself loaded, or false after the safety deadline. Uses a
   * listener plus one timer; there is no polling loop left behind after a timeout.
   */
  private waitForPlayerLoad(player: AudioPlayer): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      if (player.isLoaded) {
        resolve(true);
        return;
      }

      let settled = false;
      let sub: { remove: () => void } | null = null;
      let timer: ReturnType<typeof setTimeout> | null = null;

      const finish = (loaded: boolean) => {
        if (settled) return;
        settled = true;
        if (sub) sub.remove();
        if (timer !== null) clearTimeout(timer);
        resolve(loaded);
      };

      timer = setTimeout(() => finish(false), WAIT_FOR_LOAD_TIMEOUT_MS);

      sub = player.addListener('playbackStatusUpdate', (status: AudioStatus) => {
        if (status.error) {
          finish(false);
          return;
        }
        if (status.isLoaded) finish(true);
      });
      if (settled) sub.remove();
    });
  }

  /**
   * Player status callback mirroring position, duration, and playing state into observables.
   * Errors are handled before the isLoaded guard so a failed load is never silently discarded.
   */
  handlePlaybackStatus(status: AudioStatus, token: number) {
    if (token !== this.loadToken) return;

    if (status.error) {
      this.reportPlaybackError(status.error, this.currentChapterIndex, 'playback');
      this.player?.pause();
      runInAction(() => {
        this.isPlaying = false;
        this.loadPhase = 'error';
      });
      return;
    }

    if (!status.isLoaded) return;

    const curMs = Math.round(status.currentTime * 1000);
    const durMs = Math.round(status.duration * 1000);

    if (this.pendingSeekTargetMs !== null) {
      const isClose = Math.abs(curMs - this.pendingSeekTargetMs) < 1000;
      const isTimedOut = Date.now() - this.lastSeekTime > 1000;
      if (isClose || isTimedOut) {
        this.pendingSeekTargetMs = null;
      } else {
        return;
      }
    }

    runInAction(() => {
      this.positionMs = curMs;
      this.isPlaying = status.playing;
      this.progressDirty = true;

      if (durMs > 0) {
        this.durationMs = durMs;
        if (this.chapterDurations[this.currentChapterIndex] !== durMs) {
          const next = [...this.chapterDurations];
          next[this.currentChapterIndex] = durMs;
          this.chapterDurations = next;
        }
      }
    });

    if (status.didJustFinish && this.currentBook && this.loadPhase === 'ready') {
      const nextIdx = this.currentChapterIndex + 1;
      if (nextIdx < this.currentBook.chapters.length) {
        void this.loadChapterAudio(this.currentBook, nextIdx, 0, true);
      }
    }
  }

  private reportPlaybackError(message: string, chapterIndex: number, kind: PlaybackErrorKind) {
    const book = this.currentBook;
    this.playbackError = {
      message,
      bookKey: book?.key ?? '',
      chapterIndex,
      kind,
    };
  }

  /* ---- public API ---- */

  /**
   * Opens a book. Persists the old progress, pauses old audio immediately, restores cached
   * chapter/position/rate, loads the restored chapter without playing, and starts a background
   * measurement of any unknown chapter durations. A different book supersedes an in-flight load.
   */
  async loadBook(book: Audiobook) {
    if (this.currentBook?.key === book.key && (this.isLoading || this.loadPhase === 'ready')) {
      return;
    }

    if (book.chapters.length === 0) return;

    const token = ++this.loadToken;
    this.durationScanToken++;
    this.pendingChapterRequest = null;

    if (this.currentBook) {
      try {
        this.persistCurrentProgress(this.isPlaying);
      } catch (err) {
        console.error('Failed to save progress for current book before switching:', err);
      }
    }

    this.player?.pause();
    try {
      await MediaControls.dismissMediaControls();
    } catch (error) {
      console.error('Failed to dismiss old media controls:', error);
    }
    if (token !== this.loadToken) return;

    runInAction(() => {
      this.currentBook = book;
      this.currentChapterIndex = 0;
      this.positionMs = 0;
      this.durationMs = 0;
      this.chapterDurations = new Array(book.chapters.length).fill(null);
      this.isPlaying = false;
      this.loadPhase = 'scanning';
      this.playbackError = null;
    });

    try {
      LocalStore.migrateBookProgress([book]);
      const progress = LocalStore.getBookProgress(book.key);

      let durations: (number | null)[] = new Array(book.chapters.length).fill(null);
      let startChapter = 0;
      let startPosition = 0;
      let restoredRate = 1;

      if (progress) {
        restoredRate = progress.rate ?? 1;
        if (
          progress.fingerprint === book.fingerprint &&
          progress.chapterDurations.length === book.chapters.length
        ) {
          durations = [...progress.chapterDurations];
          startChapter = Math.max(
            0,
            Math.min(progress.currentChapterIndex, book.chapters.length - 1),
          );
          startPosition = Math.max(0, progress.positionMs);
        } else if (progress.fingerprint !== book.fingerprint) {
          // Files changed: a previously failed measurement is worth retrying.
          for (const key of this.durationScanAttempted) {
            if (key.startsWith(`${book.key}:`)) this.durationScanAttempted.delete(key);
          }
        }
      }

      const knownStartDuration = durations[startChapter];
      if (knownStartDuration !== null && knownStartDuration !== undefined) {
        startPosition = Math.min(startPosition, knownStartDuration);
      }

      if (token !== this.loadToken) return;

      runInAction(() => {
        this.chapterDurations = durations;
        this.rate = restoredRate;
        this.currentChapterIndex = startChapter;
        this.positionMs = startPosition;
        this.loadPhase = 'loading';
      });

      await this.loadChapterAudioInternal(book, startChapter, startPosition, false, token);
      if (token !== this.loadToken) return;

      this.drainPendingRequest();
      if (this.loadPhase === 'ready') {
        this.startMissingDurationScan(book);
      }
    } catch (error) {
      if (token === this.loadToken) {
        console.error('Error loading book:', error);
        this.reportPlaybackError(errorMessage(error), 0, 'load');
        runInAction(() => {
          this.loadPhase = 'error';
          this.isPlaying = false;
        });
      }
    }
  }

  private startMissingDurationScan(book: Audiobook) {
    const missing = this.chapterDurations
      .map((duration, index) => {
        if (duration !== null) return -1;
        if (this.durationScanAttempted.has(`${book.key}:${index}`)) return -1;
        return index;
      })
      .filter((index) => index >= 0);

    if (missing.length === 0) return;

    const scanToken = ++this.durationScanToken;
    void this.measureMissingDurations(book, missing, scanToken);
  }

  private async measureMissingDurations(book: Audiobook, indices: number[], scanToken: number) {
    for (let i = 0; i < indices.length; i += CHAPTER_SCAN_BATCH) {
      if (scanToken !== this.durationScanToken || this.currentBook?.key !== book.key) return;

      const batch = indices.slice(i, i + CHAPTER_SCAN_BATCH);
      const results = await Promise.all(
        batch.map((index) => {
          const chapter = book.chapters[index];
          return chapter ? measureDuration(chapter.uri) : Promise.resolve(null);
        }),
      );

      if (scanToken !== this.durationScanToken || this.currentBook?.key !== book.key) return;

      batch.forEach((index, resultIndex) => {
        const attemptKey = `${book.key}:${index}`;
        if (results[resultIndex] === null) {
          this.durationScanAttempted.add(attemptKey);
        } else {
          this.durationScanAttempted.delete(attemptKey);
        }
      });

      runInAction(() => {
        const next = [...this.chapterDurations];
        batch.forEach((index, resultIndex) => {
          const duration = results[resultIndex];
          if (duration !== null && duration > 0 && next[index] === null) {
            next[index] = duration;
          }
        });
        this.chapterDurations = next;

        const current = next[this.currentChapterIndex];
        if (current !== null && current !== undefined) {
          this.durationMs = current;
        }
      });

      if (this.loadPhase === 'ready') {
        this.persistCurrentProgress(false);
      }
      this.requestMediaSync();
    }
  }

  /** Toggles playback based on the last reported state, not the transient native buffering flag. */
  togglePlayPause() {
    if (this.isPlaying) {
      this.pause();
    } else {
      this.play();
    }
  }

  play() {
    const player = this.player;
    if (!player || !player.isLoaded) return;
    player.play();
    runInAction(() => {
      this.isPlaying = true;
      this.progressDirty = true;
    });
  }

  pause() {
    const player = this.player;
    if (!player) return;
    player.pause();
    runInAction(() => {
      this.isPlaying = false;
      this.progressDirty = true;
    });
  }

  /**
   * Seeks by a signed delta in ms relative to the current position, wrapping into the previous or
   * next chapter (loading it as needed) when the seek crosses a chapter boundary.
   */
  async seekRelative(deltaMs: number) {
    const player = this.player;
    if (!player || !player.isLoaded || this.isLoading) return;

    const curMs = Math.round(player.currentTime * 1000);
    const totalMs = Math.round(player.duration * 1000);
    const target = curMs + deltaMs;

    if (target < 0) {
      const prevIdx = this.currentChapterIndex - 1;
      if (prevIdx >= 0 && this.currentBook) {
        const prevDur = this.chapterDurations[prevIdx] ?? 0;
        const position = Math.max(0, prevDur + target);
        await this.loadChapterAudio(this.currentBook, prevIdx, position, this.isPlaying);
      } else {
        await this.seekInCurrentChapter(0);
      }
    } else if (target > totalMs) {
      const nextIdx = this.currentChapterIndex + 1;
      if (this.currentBook && nextIdx < this.currentBook.chapters.length) {
        const overflow = target - totalMs;
        await this.loadChapterAudio(this.currentBook, nextIdx, overflow, this.isPlaying);
      } else {
        await this.seekInCurrentChapter(totalMs);
      }
    } else {
      await this.seekInCurrentChapter(target);
    }
  }

  private async seekInCurrentChapter(targetMs: number): Promise<boolean> {
    const player = this.player;
    if (!player || !player.isLoaded || this.isLoading) return false;

    runInAction(() => {
      this.positionMs = targetMs;
      this.pendingSeekTargetMs = targetMs;
      this.lastSeekTime = Date.now();
    });

    const seeked = await seekWithTimeout(player.seekTo(targetMs / 1000), SEEK_TIMEOUT_MS);
    if (!seeked) {
      this.reportPlaybackError('Could not seek in this chapter.', this.currentChapterIndex, 'seek');
      return false;
    }

    this.progressDirty = true;
    this.requestMediaSync();
    return true;
  }

  /**
   * Seeks to an absolute book-wide position in ms. Requires a complete timeline; returns false
   * while durations are still being measured rather than guessing a chapter.
   */
  async seekToBookPosition(targetBookMs: number): Promise<boolean> {
    const book = this.currentBook;
    if (!book || this.isLoading) return false;

    const location = findChapterAtBookPosition(this.chapterDurations, targetBookMs);
    if (!location) return false;

    if (location.index === this.currentChapterIndex && this.player?.isLoaded) {
      return this.seekInCurrentChapter(location.positionMs);
    }

    await this.loadChapterAudio(book, location.index, location.positionMs, this.isPlaying);
    return true;
  }

  /** Sets the playback rate on both the store and the native player. */
  setRate(newRate: number) {
    this.rate = newRate;
    this.progressDirty = true;
    const player = this.player;
    if (player) {
      player.setPlaybackRate(newRate);
    }
    this.requestMediaSync();
  }

  /** Jumps to a chapter by index, starting it from the beginning while keeping the play state. */
  async goToChapter(index: number) {
    const book = this.currentBook;
    if (!book || index < 0 || index >= book.chapters.length) return;
    await this.loadChapterAudio(book, index, 0, this.isPlaying);
  }

  /** Advances to the next chapter if one exists, starting from the beginning. */
  async goToNextChapter() {
    const book = this.currentBook;
    if (!book) return;
    const nextIdx = this.currentChapterIndex + 1;
    if (nextIdx < book.chapters.length) {
      await this.loadChapterAudio(book, nextIdx, 0, this.isPlaying);
    }
  }

  /** Returns to the beginning of the current chapter, or the previous chapter if already near the start. */
  async goToPreviousChapter() {
    const book = this.currentBook;
    if (!book) return;
    if (this.positionMs > 3000) {
      await this.loadChapterAudio(book, this.currentChapterIndex, 0, this.isPlaying);
    } else {
      const prevIdx = this.currentChapterIndex - 1;
      if (prevIdx >= 0) {
        await this.loadChapterAudio(book, prevIdx, 0, this.isPlaying);
      }
    }
  }

  /** Clears the error and retries the current chapter from the current position. */
  async retryCurrentChapter() {
    const book = this.currentBook;
    if (!book) return;
    this.playbackError = null;
    await this.loadChapterAudio(book, this.currentChapterIndex, this.positionMs, true);
  }

  /** Skips to the next chapter after a playback failure, when one exists. */
  async skipToNextChapter() {
    const book = this.currentBook;
    if (!book) return;
    const nextIdx = this.currentChapterIndex + 1;
    if (nextIdx < book.chapters.length) {
      this.playbackError = null;
      await this.loadChapterAudio(book, nextIdx, 0, true);
    }
  }
}
