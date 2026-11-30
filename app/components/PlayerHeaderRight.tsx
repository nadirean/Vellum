import React from 'react';

import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { MaterialCommunityIcons } from '@expo/vector-icons';

import { theme } from '@consts/theme';

interface PlayerHeaderRightProps {
  rate: number;
  onOpenChapters: () => void;
  onOpenRate: () => void;
}

/**
 * Right side of the player header: a chapter-list button and the current playback rate as text
 * (e.g. "1.5x"). Tapping either opens the corresponding modal/screen via the passed callbacks.
 */
export function PlayerHeaderRight({ rate, onOpenChapters, onOpenRate }: PlayerHeaderRightProps) {
  const rateLabel = `${rate.toFixed(rate % 1 === 0 ? 1 : 2)}x`;

  return (
    <View style={styles.headerRight}>
      <TouchableOpacity
        onPress={onOpenChapters}
        style={styles.headerBtn}
        accessibilityRole='button'
        accessibilityLabel='Open chapter list'
      >
        <MaterialCommunityIcons
          name='format-list-bulleted'
          size={24}
          color={theme.colors.primaryLight}
        />
      </TouchableOpacity>

      <TouchableOpacity
        onPress={onOpenRate}
        style={styles.headerBtn}
        accessibilityRole='button'
        accessibilityLabel={`Playback speed, ${rateLabel}`}
        accessibilityHint='Opens the playback speed selector'
      >
        <Text style={styles.rateHeaderText}>{rateLabel}</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  headerBtn: {
    backgroundColor: theme.colors.surfaceLight,
    paddingHorizontal: 12,
    borderRadius: theme.borderRadius.sm,
    minWidth: 48,
    height: 48,
    justifyContent: 'center',
    alignItems: 'center',
  },
  rateHeaderText: {
    color: theme.colors.primaryLight,
    fontSize: theme.fontSize.md,
    fontWeight: '700',
  },
});
