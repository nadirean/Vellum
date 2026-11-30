import { Audiobook } from '@type/LibraryTypes';
import { getAllProgress } from '@utils/localStore';
import { bookPositionMs, progressPercent, totalDurationMs } from '@utils/timeline';

/**
 * Computes each book's overall playback progress (0-100) from persisted progress.
 * Books with unknown chapter durations, changed files, or no measurable progress are omitted.
 */
export function computeProgressMap(bookList: Audiobook[]): Record<string, number> {
  const all = getAllProgress();
  const map: Record<string, number> = {};

  for (const book of bookList) {
    const progress = all[book.key];
    if (!progress || progress.fingerprint !== book.fingerprint) continue;

    const total = totalDurationMs(progress.chapterDurations);
    const position = bookPositionMs(
      progress.currentChapterIndex,
      progress.positionMs,
      progress.chapterDurations,
    );
    if (position === null) continue;

    const percent = progressPercent(position, total);
    if (percent !== null) map[book.key] = percent;
  }

  return map;
}

/**
 * Computes each book's last-played timestamp from persisted progress (0 when never played),
 * used by the library's "recently played" ordering.
 */
export function computeLastPlayedMap(bookList: Audiobook[]): Record<string, number> {
  const all = getAllProgress();
  const map: Record<string, number> = {};
  for (const book of bookList) {
    map[book.key] = all[book.key]?.lastPlayedAt ?? 0;
  }
  return map;
}
