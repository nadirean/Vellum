/**
 * Synchronous MMKV persistence layer (a single JSI-backed instance) for app settings and library
 * data. Reads/writes are synchronous, so every accessor can be awaited-free; progress reads are
 * memoized in memory. All keys live in @consts/storage.
 */
import { createMMKV } from 'react-native-mmkv';

import type { Audiobook, BookProgress, LibrarySort } from '@type/LibraryTypes';
import {
  BASE_FOLDER_KEY,
  BOOK_PROGRESS_KEY,
  COVER_FOCUS_KEY,
  LEGACY_BOOK_PROGRESS_KEY,
  LEGACY_COVER_FOCUS_KEY,
  LIBRARY_SORT_KEY,
} from '@consts/storage';

const storage = createMMKV();

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Normalizes a persisted duration array; 0, negatives, and non-numbers become null. */
function parseDurations(value: unknown): (number | null)[] | null {
  if (!Array.isArray(value)) return null;
  return value.map((entry) => {
    return isFiniteNumber(entry) && entry > 0 ? Math.round(entry) : null;
  });
}

/** Validates a persisted progress entry, returning null when the shape is unusable. */
function parseBookProgress(value: unknown, fallbackFingerprint = ''): BookProgress | null {
  if (!isRecord(value)) return null;

  const durations = parseDurations(value.chapterDurations);
  if (durations === null) return null;

  const currentChapterIndex = isFiniteNumber(value.currentChapterIndex)
    ? Math.max(0, Math.floor(value.currentChapterIndex))
    : 0;
  const positionMs = isFiniteNumber(value.positionMs) ? Math.max(0, value.positionMs) : 0;
  const lastPlayedAt = isFiniteNumber(value.lastPlayedAt) ? Math.max(0, value.lastPlayedAt) : 0;
  const rate = isFiniteNumber(value.rate) && value.rate > 0 ? clamp(value.rate, 0.25, 4) : 1;
  const fingerprint =
    typeof value.fingerprint === 'string' ? value.fingerprint : fallbackFingerprint;

  return {
    schemaVersion: 2,
    fingerprint,
    currentChapterIndex,
    positionMs,
    chapterDurations: durations,
    lastPlayedAt,
    rate,
  };
}

/* ---- Base folder ---- */

/** Returns the stored audiobook base folder URI, or null when none has been selected yet. */
export function getBaseFolder(): string | null {
  return storage.getString(BASE_FOLDER_KEY) ?? null;
}

/** Persists the audiobook base folder URI. */
export function saveBaseFolder(uri: string): void {
  storage.set(BASE_FOLDER_KEY, uri);
}

/* ---- Book progress (v2) ---- */

let progressCache: Record<string, BookProgress> | null = null;

/** Reads and parses the whole progress map from MMKV, tolerating missing/corrupt JSON. */
function readProgress(): Record<string, BookProgress> {
  const raw = storage.getString(BOOK_PROGRESS_KEY);
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return {};

    const result: Record<string, BookProgress> = {};
    for (const [key, value] of Object.entries(parsed)) {
      const progress = parseBookProgress(value);
      if (progress) result[key] = progress;
    }
    return result;
  } catch {
    return {};
  }
}

/** Returns the in-memory progress map, lazily loading it from MMKV on first use. */
function getProgressCache(): Record<string, BookProgress> {
  if (progressCache === null) {
    progressCache = readProgress();
  }
  return progressCache;
}

/** Returns the persisted progress for a single book, or null when none is stored. */
export function getBookProgress(bookKey: string): BookProgress | null {
  return getProgressCache()[bookKey] ?? null;
}

/** Returns a copy of the whole persisted progress map. */
export function getAllProgress(): Record<string, BookProgress> {
  return { ...getProgressCache() };
}

/** Writes a book's progress into the map and persists the whole map to MMKV. */
export function saveBookProgress(bookKey: string, progress: BookProgress): void {
  const cache = getProgressCache();
  cache[bookKey] = progress;
  storage.set(BOOK_PROGRESS_KEY, JSON.stringify(cache));
}

/** Reads the legacy v1 map, keyed by folder name. */
function readLegacyProgress(): Record<string, BookProgress> {
  const raw = storage.getString(LEGACY_BOOK_PROGRESS_KEY);
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return {};

    const result: Record<string, BookProgress> = {};
    for (const [key, value] of Object.entries(parsed)) {
      const progress = parseBookProgress(value);
      if (progress) result[key] = progress;
    }
    return result;
  } catch {
    return {};
  }
}

/**
 * Copies legacy folder-name progress into v2 keys on first scan. Idempotent: existing v2 entries
 * are never overwritten. The legacy map is intentionally kept for one release for rollback.
 */
export function migrateBookProgress(books: Audiobook[]): void {
  const legacy = readLegacyProgress();
  const cache = getProgressCache();
  let changed = false;

  for (const book of books) {
    if (cache[book.key]) continue;
    const old = legacy[book.id];
    if (!old) continue;

    const chapterCount = book.chapters.length;
    const durations = old.chapterDurations.slice(0, chapterCount);
    while (durations.length < chapterCount) durations.push(null);

    cache[book.key] = {
      schemaVersion: 2,
      fingerprint: book.fingerprint,
      currentChapterIndex: clamp(
        Math.floor(old.currentChapterIndex),
        0,
        Math.max(0, chapterCount - 1),
      ),
      positionMs: Math.max(0, old.positionMs),
      chapterDurations: durations,
      lastPlayedAt: Math.max(0, old.lastPlayedAt),
      rate: old.rate ?? 1,
    };
    changed = true;
  }

  if (changed) {
    storage.set(BOOK_PROGRESS_KEY, JSON.stringify(cache));
  }
}

/* ---- Cover focus (vertical crop position, 0-100, default 50 = centered) ---- */

function readCoverFocus(key: string): Record<string, number> {
  const raw = storage.getString(key);
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return {};

    const result: Record<string, number> = {};
    for (const [bookKey, value] of Object.entries(parsed)) {
      if (isFiniteNumber(value)) result[bookKey] = clamp(value, 0, 100);
    }
    return result;
  } catch {
    return {};
  }
}

/** Returns the whole map of bookKey → vertical cover-focus (0–100). */
export function getAllCoverFocus(): Record<string, number> {
  return readCoverFocus(COVER_FOCUS_KEY);
}

/** Persists a book's vertical cover-focus value (0–100). */
export function saveCoverFocusY(bookKey: string, focusY: number): void {
  const all = getAllCoverFocus();
  all[bookKey] = clamp(focusY, 0, 100);
  storage.set(COVER_FOCUS_KEY, JSON.stringify(all));
}

/** Copies legacy folder-name cover focus into v2 keys. Idempotent. */
export function migrateCoverFocus(books: Audiobook[]): void {
  const current = getAllCoverFocus();
  const legacy = readCoverFocus(LEGACY_COVER_FOCUS_KEY);
  let changed = false;

  for (const book of books) {
    if (book.key in current) continue;
    const old = legacy[book.id];
    if (old === undefined) continue;
    current[book.key] = clamp(old, 0, 100);
    changed = true;
  }

  if (changed) {
    storage.set(COVER_FOCUS_KEY, JSON.stringify(current));
  }
}

/* ---- Library sort preference ---- */

const SORT_MODES = new Set(['recent', 'title', 'author']);

/** Returns the persisted library sort preference, or null when none is stored. */
export function getLibrarySort(): LibrarySort | null {
  const raw = storage.getString(LIBRARY_SORT_KEY);
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return null;

    const mode = parsed.mode;
    const ascending = parsed.ascending;
    if (typeof mode !== 'string' || !SORT_MODES.has(mode)) return null;
    if (typeof ascending !== 'boolean') return null;

    return { mode: mode as LibrarySort['mode'], ascending };
  } catch {
    return null;
  }
}

/** Persists the library sort preference. */
export function saveLibrarySort(sort: LibrarySort): void {
  storage.set(LIBRARY_SORT_KEY, JSON.stringify(sort));
}
