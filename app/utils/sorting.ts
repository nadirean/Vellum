/**
 * Library list sorting. 'recent' orders by the persisted last-played timestamp (books never
 * played sink to the bottom, alphabetical among themselves); 'title' and 'author' use natural
 * comparison so numbered titles order sensibly. The direction flag flips only the primary
 * comparison; ties stay alphabetical so a fresh library does not display Z→A. Sorting always
 * returns a new array and never mutates the scanned book list.
 */
import { Audiobook, LibrarySort } from '@type/LibraryTypes';
import { naturalCompare } from '@utils/naturalCompare';

/** Map of bookKey → last-played timestamp (0 when never played). */
export type LastPlayedMap = Record<string, number>;

function comparePrimary(
  a: Audiobook,
  b: Audiobook,
  lastPlayed: LastPlayedMap,
  mode: LibrarySort['mode'],
): number {
  if (mode === 'recent') {
    return (lastPlayed[a.key] ?? 0) - (lastPlayed[b.key] ?? 0);
  }
  if (mode === 'author') {
    return naturalCompare(a.author, b.author);
  }
  return naturalCompare(a.title, b.title);
}

function compareSecondary(a: Audiobook, b: Audiobook, mode: LibrarySort['mode']): number {
  if (mode === 'author') return naturalCompare(a.title, b.title);
  if (mode === 'title') return naturalCompare(a.author, b.author);
  return naturalCompare(a.title, b.title);
}

/** Returns the books ordered by the given sort preference. */
export function sortAudiobooks(
  books: Audiobook[],
  lastPlayed: LastPlayedMap,
  sort: LibrarySort,
): Audiobook[] {
  const sign = sort.ascending ? 1 : -1;
  return [...books].sort((a, b) => {
    const primary = comparePrimary(a, b, lastPlayed, sort.mode);
    if (primary !== 0) return sign * primary;
    return compareSecondary(a, b, sort.mode);
  });
}
