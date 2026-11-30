import { Directory, File } from 'expo-file-system';

import { Audiobook, AudioChapter, ScanResult } from '@type/LibraryTypes';
import { naturalCompare } from '@utils/naturalCompare';
import { AUDIO_EXTENSIONS, IMAGE_EXTENSIONS, SCAN_YIELD_BATCH } from '@consts/files';
import { TITLE_AUTHOR_REGEX } from '@consts/regexes';

function getExtension(filename: string): string {
  const lastDot = filename.lastIndexOf('.');
  if (lastDot < 0) return '';
  return filename.substring(lastDot).toLowerCase();
}

function isAudioFile(filename: string): boolean {
  return AUDIO_EXTENSIONS.has(getExtension(filename));
}

function isImageFile(filename: string): boolean {
  return IMAGE_EXTENSIONS.has(getExtension(filename));
}

/**
 * Choose the best cover image from a list of image files.
 * Prefers files named "cover", then "folder", then "front", then first found.
 */
function selectCoverImage(images: { uri: string; name: string }[]): string | null {
  if (images.length === 0) return null;

  const preferredNames = ['cover', 'folder', 'front'];
  for (const pref of preferredNames) {
    const match = images.find((f) => {
      const base = f.name.substring(0, f.name.lastIndexOf('.')).toLowerCase();
      return base === pref;
    });
    if (match) return match.uri;
  }

  return images[0].uri;
}

/** Fingerprint used to detect changed chapter files without hashing their contents. */
function buildFingerprint(chapters: AudioChapter[]): string {
  return chapters
    .map((chapter) => {
      return `${chapter.filename}|${chapter.size ?? ''}|${chapter.modificationTime ?? ''}`;
    })
    .join(';');
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function yieldToUi(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/**
 * Scan the user-selected base folder for audiobook sub-folders.
 * Each direct child that is a directory is treated as one audiobook.
 *
 * Folder-level failures are reported in `error` rather than being converted into an empty library.
 * Per-book failures are reported in `warnings`; a book with no readable audio is omitted.
 */
export async function scanAudiobooks(baseFolderUri: string): Promise<ScanResult> {
  const warnings: string[] = [];

  try {
    const baseDir = new Directory(baseFolderUri);
    const children = baseDir.list();
    const directories = children.filter((item): item is Directory => item instanceof Directory);
    const books: Audiobook[] = [];

    for (let i = 0; i < directories.length; i += SCAN_YIELD_BATCH) {
      const batch = directories.slice(i, i + SCAN_YIELD_BATCH);
      for (const dir of batch) {
        const result = scanSingleBook(dir);
        if (result.warning) warnings.push(result.warning);
        if (result.book) books.push(result.book);
      }

      if (i + SCAN_YIELD_BATCH < directories.length) {
        await yieldToUi();
      }
    }

    return {
      books: books
        .filter((book) => book.chapters.length > 0)
        .sort((a, b) => naturalCompare(a.title, b.title)),
      error: null,
      warnings,
    };
  } catch (error) {
    console.error('Error scanning audiobooks:', error);
    return { books: [], error: errorMessage(error), warnings };
  }
}

function scanSingleBook(dir: Directory): { book: Audiobook | null; warning: string | null } {
  const chapters: AudioChapter[] = [];
  const images: { uri: string; name: string }[] = [];
  const rawTitle = dir.name;
  let warning: string | null = null;

  // Pattern used in Player.tsx: Title [Author]
  const authorMatch = rawTitle.match(TITLE_AUTHOR_REGEX);
  const title = authorMatch ? authorMatch[1].trim() : rawTitle;
  const author = authorMatch ? authorMatch[2].trim() : 'Unknown Author';

  try {
    const contents = dir.list();

    for (const item of contents) {
      if (item instanceof File) {
        const filename = item.name;
        if (isAudioFile(filename)) {
          chapters.push({
            uri: item.uri,
            filename,
            size: typeof item.size === 'number' ? item.size : undefined,
            modificationTime: item.modificationTime ?? undefined,
          });
        } else if (isImageFile(filename)) {
          images.push({ uri: item.uri, name: filename });
        }
      }
    }
  } catch (error) {
    warning = `Error scanning book "${rawTitle}": ${errorMessage(error)}`;
    console.error(warning);
  }

  // Sort chapters using natural ordering
  chapters.sort((a, b) => naturalCompare(a.filename, b.filename));

  return {
    book: {
      key: dir.uri,
      fingerprint: buildFingerprint(chapters),
      id: rawTitle,
      title,
      author,
      folderUri: dir.uri,
      chapters,
      coverUri: selectCoverImage(images),
    },
    warning,
  };
}
