import React from 'react';

import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import type { PlaybackError } from '@type/PlaybackTypes';
import { theme } from '@consts/theme';

interface Props {
  error: PlaybackError;
  canSkip: boolean;
  onRetry: () => void;
  onSkip: () => void;
}

/**
 * Inline, recoverable playback error. Replaces the previous behaviour of logging a native failure
 * and leaving the player in a silent, apparently-paused state.
 */
export function PlaybackErrorBanner({ error, canSkip, onRetry, onSkip }: Props) {
  return (
    <View
      style={styles.container}
      accessibilityLiveRegion='polite'
      accessibilityLabel={`Playback problem: ${error.message}`}
    >
      <Text style={styles.message}>{error.message}</Text>
      <View style={styles.actions}>
        <TouchableOpacity
          style={styles.retryBtn}
          onPress={onRetry}
          accessibilityRole='button'
          accessibilityLabel='Retry this chapter'
        >
          <Text style={styles.retryText}>Retry</Text>
        </TouchableOpacity>
        {canSkip && (
          <TouchableOpacity
            style={styles.skipBtn}
            onPress={onSkip}
            accessibilityRole='button'
            accessibilityLabel='Skip to the next chapter'
          >
            <Text style={styles.skipText}>Next Chapter</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    backgroundColor: theme.colors.surfaceHighlight,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.md,
    marginTop: theme.spacing.md,
    borderWidth: 1,
    borderColor: theme.colors.error,
    gap: theme.spacing.sm,
  },
  message: {
    color: theme.colors.error,
    fontSize: theme.fontSize.md,
    lineHeight: 20,
  },
  actions: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
  },
  retryBtn: {
    backgroundColor: theme.colors.primary,
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.sm,
    borderRadius: theme.borderRadius.xl,
    minHeight: 44,
    justifyContent: 'center',
  },
  retryText: {
    color: theme.colors.text,
    fontSize: theme.fontSize.sm,
    fontWeight: '700',
  },
  skipBtn: {
    backgroundColor: theme.colors.surfaceLight,
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.sm,
    borderRadius: theme.borderRadius.xl,
    minHeight: 44,
    justifyContent: 'center',
  },
  skipText: {
    color: theme.colors.text,
    fontSize: theme.fontSize.sm,
    fontWeight: '600',
  },
});
