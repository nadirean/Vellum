// Explicit playback lifecycle. Replaces the previous isLoading/loadingChapter boolean pair.
export type LoadPhase = 'idle' | 'scanning' | 'loading' | 'ready' | 'error';

export type PlaybackErrorKind = 'load' | 'playback' | 'seek' | 'unsupported';

export interface PlaybackError {
  message: string;
  bookKey: string;
  chapterIndex: number;
  kind: PlaybackErrorKind;
}
