import React, { useState } from 'react';
import Slider from '@react-native-community/slider';

import { StyleSheet, Text, View } from 'react-native';

import { formatTime } from '@utils/time';
import { theme } from '@consts/theme';

interface PlayerProgressProps {
  durationMs: number;
  positionMs: number;
  rate: number;
  seekEnabled: boolean;
  scope: 'book' | 'chapter';
  onSeek: (positionMs: number) => void;
}

/**
 * Seek bar + time readout. The slider is "write-only" while dragging, so the
 * component mirrors a local seek position back into `value` instead of feeding
 * it live progress; the preview resolves to the live position when released.
 *
 * When the book-wide timeline is incomplete, `seekEnabled` is false and the
 * readout is explicitly chapter-scoped instead of showing a misleading book
 * percentage.
 */
export function PlayerProgress({
  durationMs,
  positionMs,
  rate,
  seekEnabled,
  scope,
  onSeek,
}: PlayerProgressProps) {
  const [isSeeking, setIsSeeking] = useState(false);
  const [seekPositionMs, setSeekPositionMs] = useState(0);

  const maxMs = Math.max(1, durationMs);
  const displayPositionMs = Math.min(maxMs, isSeeking ? seekPositionMs : Math.max(0, positionMs));
  const displayProgress = durationMs > 0 ? (displayPositionMs / durationMs) * 100 : 0;
  const timeLeftMs = Math.max(0, durationMs - displayPositionMs);
  const timeLeftWithTempoMs = timeLeftMs / rate;
  const percentageText = `${displayProgress.toFixed(1)}%`;
  const scopeLabel = scope === 'book' ? 'Audiobook' : 'Chapter';

  return (
    <View style={styles.progressSection}>
      <Slider
        style={styles.slider}
        minimumValue={0}
        maximumValue={maxMs}
        value={displayPositionMs}
        disabled={!seekEnabled}
        minimumTrackTintColor={theme.colors.progressFill}
        maximumTrackTintColor={theme.colors.progressBg}
        thumbTintColor={theme.colors.primaryLight}
        accessibilityLabel={`${scopeLabel} playback position`}
        accessibilityHint={
          seekEnabled
            ? 'Adjust to seek within the audiobook'
            : 'Book-wide seeking becomes available when chapter durations are known'
        }
        accessibilityValue={{
          min: 0,
          max: Math.round(maxMs),
          now: Math.round(displayPositionMs),
          text: `${formatTime(displayPositionMs)} of ${formatTime(durationMs)}, ${percentageText}`,
        }}
        onValueChange={(value) => {
          if (!seekEnabled) return;
          setIsSeeking(true);
          setSeekPositionMs(value);
        }}
        onSlidingStart={() => {
          if (seekEnabled) setIsSeeking(true);
        }}
        onSlidingComplete={(value) => {
          if (!seekEnabled) return;
          setSeekPositionMs(value);
          setIsSeeking(false);
          onSeek(value);
        }}
      />

      <View style={styles.timeRow}>
        <Text style={styles.timeText} numberOfLines={1}>
          {scope === 'chapter' ? 'Chapter ' : ''}
          {formatTime(displayPositionMs)} ({percentageText})
        </Text>
        <Text style={styles.timeText} numberOfLines={1}>
          -{formatTime(timeLeftMs)}
          {rate !== 1.0 && ` (-${formatTime(timeLeftWithTempoMs)})`}
        </Text>
      </View>

      {!seekEnabled && <Text style={styles.estimatingText}>Estimating book duration…</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  progressSection: {
    width: '100%',
    marginTop: theme.spacing.md,
  },
  slider: {
    width: '100%',
    height: 36,
  },
  timeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
  },
  timeText: {
    color: theme.colors.textSecondary,
    fontSize: theme.fontSize.sm,
    fontVariant: ['tabular-nums'],
  },
  estimatingText: {
    color: theme.colors.textMuted,
    fontSize: theme.fontSize.xs,
    marginTop: 4,
    textAlign: 'center',
  },
});
