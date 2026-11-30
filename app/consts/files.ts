// File extensions treated as playable audiobook chapters during scanning.
export const AUDIO_EXTENSIONS = new Set([
  '.mp3',
  '.m4a',
  '.m4b',
  '.aac',
  '.ogg',
  '.flac',
  '.wav',
  '.opus',
  '.wma',
]);

// File extensions accepted as a book's cover image.
export const IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png']);

// How many book folders are scanned before yielding back to the UI thread.
export const SCAN_YIELD_BATCH = 8;
