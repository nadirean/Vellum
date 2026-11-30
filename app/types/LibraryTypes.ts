// A single playable audio file within an audiobook.
export interface AudioChapter {
  uri: string;
  filename: string;
  // Used to detect chapter file changes and invalidate stale durations/positions.
  size?: number;
  modificationTime?: number;
}

// A scanned audiobook: one subfolder of the base folder, with its parsed title/author and chapters.
export interface Audiobook {
  // Stable storage identity for progress and cover focus. The folder URI is stable for a SAF tree.
  key: string;
  // Chapter fingerprint (names/sizes/modification times) used to detect changed files.
  fingerprint: string;
  // Legacy folder-name id, kept for display and for migrating v1 progress.
  id: string;
  title: string;
  author: string;
  folderUri: string;
  chapters: AudioChapter[];
  coverUri: string | null;
}

// Persisted playback state for a book, keyed by Audiobook.key in the MMKV progress map.
export interface BookProgress {
  schemaVersion: 2;
  fingerprint: string;
  currentChapterIndex: number;
  positionMs: number;
  // null means "not measured or unmeasurable", never "zero length".
  chapterDurations: (number | null)[];
  lastPlayedAt: number;
  rate?: number;
}

// Result of scanning the base folder. A top-level error is a folder-level failure, not an empty library.
export interface ScanResult {
  books: Audiobook[];
  error: string | null;
  warnings: string[];
}

// Library list sorting mode: 'recent' orders by last-played timestamp, title/author alphabetically.
export type LibrarySortMode = 'recent' | 'title' | 'author';

// Active library sorting (persisted); ascending flips the comparator of whichever mode is active.
export interface LibrarySort {
  mode: LibrarySortMode;
  ascending: boolean;
}
