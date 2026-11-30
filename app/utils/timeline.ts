/**
 * Pure chapter/book timeline math. `null` durations mean "not measured or unmeasurable" and are
 * never treated as zero-length chapters. Keeping this in one module ensures the player, library
 * progress, and seek resolution agree on zero/unknown/out-of-range behaviour.
 */

export interface ChapterLocation {
  index: number;
  positionMs: number;
}

export function totalDurationMs(durations: (number | null)[]): number {
  return durations.reduce((sum: number, duration) => {
    return sum + (duration !== null && duration > 0 ? duration : 0);
  }, 0);
}

export function isTimelineComplete(durations: (number | null)[]): boolean {
  return durations.length > 0 && durations.every((duration) => duration !== null && duration > 0);
}

/** Book-wide position, or null when any earlier chapter has an unknown duration. */
export function bookPositionMs(
  chapterIndex: number,
  positionMs: number,
  durations: (number | null)[],
): number | null {
  if (!isTimelineComplete(durations)) return null;

  let previous = 0;
  const safeIndex = Math.max(0, Math.min(chapterIndex, durations.length - 1));
  for (let i = 0; i < safeIndex; i++) {
    previous += durations[i] ?? 0;
  }
  const currentDuration = durations[safeIndex] ?? 0;
  return previous + Math.min(Math.max(0, positionMs), currentDuration);
}

/** Clamped 0–100 percentage, or null when the total duration is unknown. */
export function progressPercent(positionMs: number, totalMs: number): number | null {
  if (!Number.isFinite(positionMs) || !Number.isFinite(totalMs) || totalMs <= 0) return null;
  return Math.max(0, Math.min(100, (positionMs / totalMs) * 100));
}

/** Resolves a book-wide target into a chapter index and in-chapter position. */
export function findChapterAtBookPosition(
  durations: (number | null)[],
  targetMs: number,
): ChapterLocation | null {
  if (!isTimelineComplete(durations)) return null;

  const total = totalDurationMs(durations);
  const target = Math.max(0, Math.min(targetMs, total));

  let accumulated = 0;
  for (let i = 0; i < durations.length; i++) {
    const duration = durations[i] ?? 0;
    if (target < accumulated + duration) {
      return { index: i, positionMs: target - accumulated };
    }
    accumulated += duration;
  }

  const lastIndex = durations.length - 1;
  return { index: lastIndex, positionMs: durations[lastIndex] ?? 0 };
}
