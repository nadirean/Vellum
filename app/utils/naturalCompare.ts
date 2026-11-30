import { DIGITS_ONLY_REGEX, NATURAL_SPLIT_REGEX } from '@consts/regexes';

/**
 * Natural-sort comparator that handles many chapter naming conventions:
 *   1.mp3, 2.mp3, 10.mp3
 *   001.mp3, 002.mp3
 *   1a.mp3, 1b.mp3
 *   Chapter 1.mp3, Chapter 2.mp3
 *   Gaps like 1.mp3 then 3.mp3
 */
export function naturalCompare(a: string, b: string): number {
  const partsA = tokenize(a);
  const partsB = tokenize(b);

  const len = Math.min(partsA.length, partsB.length);
  for (let i = 0; i < len; i++) {
    const pa = partsA[i];
    const pb = partsB[i];

    const aNum = parseInt(pa, 10);
    const bNum = parseInt(pb, 10);

    const aIsNum = !isNaN(aNum) && DIGITS_ONLY_REGEX.test(pa);
    const bIsNum = !isNaN(bNum) && DIGITS_ONLY_REGEX.test(pb);

    if (aIsNum && bIsNum) {
      if (aNum !== bNum) return aNum - bNum;
      if (pa.length !== pb.length) return pa.length - pb.length;
    } else if (aIsNum !== bIsNum) {
      return aIsNum ? -1 : 1;
    } else {
      const cmp = pa.localeCompare(pb, undefined, { sensitivity: 'base' });
      if (cmp !== 0) return cmp;
    }
  }

  return partsA.length - partsB.length;
}

/** Split a filename into alternating text / numeric tokens. */
function tokenize(s: string): string[] {
  return s.match(NATURAL_SPLIT_REGEX) || [s];
}
