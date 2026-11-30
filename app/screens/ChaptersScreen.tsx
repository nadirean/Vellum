import React, { useEffect, useRef } from 'react';

import {
  FlatList,
  ListRenderItemInfo,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { observer } from 'mobx-react-lite';

import { AudioChapter } from '@type/LibraryTypes';
import { usePlayerStore } from '@providers/StoreProvider';
import { getChapterName } from '@utils/chapterName';
import { formatTime } from '@utils/time';
import { theme } from '@consts/theme';

/**
 * Chapter list for the loaded audiobook. Virtualized with FlatList, scrolled to the active chapter
 * on open, and disabled while a chapter load is already in flight.
 */
export const ChaptersScreen = observer(function ChaptersScreen() {
  const player = usePlayerStore();
  const insets = useSafeAreaInsets();
  const listRef = useRef<FlatList<AudioChapter>>(null);
  const { currentBook, currentChapterIndex, chapterDurations, isLoading } = player;

  useEffect(() => {
    if (!currentBook) return;
    const timer = setTimeout(() => {
      listRef.current?.scrollToIndex({
        index: Math.min(currentChapterIndex, currentBook.chapters.length - 1),
        animated: false,
        viewPosition: 0.25,
      });
    }, 80);
    return () => clearTimeout(timer);
  }, [currentBook, currentChapterIndex]);

  if (!currentBook) {
    return (
      <View style={styles.empty}>
        <Text style={styles.emptyText}>No book selected</Text>
      </View>
    );
  }

  const renderChapter = ({ item, index }: ListRenderItemInfo<AudioChapter>) => {
    const isCurrent = index === currentChapterIndex;
    const duration = chapterDurations[index] ?? 0;
    const name = getChapterName(item);

    return (
      <TouchableOpacity
        key={item.uri}
        style={[styles.chapterItem, isCurrent && styles.chapterItemActive]}
        onPress={() => void player.goToChapter(index)}
        activeOpacity={0.7}
        disabled={isLoading}
        accessibilityRole='button'
        accessibilityState={{ selected: isCurrent, disabled: isLoading }}
        accessibilityLabel={`Chapter ${index + 1}: ${name}${
          duration > 0 ? `, ${formatTime(duration)}` : ''
        }${isCurrent ? ', current chapter' : ''}`}
      >
        <View style={styles.chapterNumberContainer}>
          <Text style={[styles.chapterNumber, isCurrent && styles.chapterNumberActive]}>
            {(index + 1).toString().padStart(2, '0')}
          </Text>
        </View>
        <View style={styles.chapterContent}>
          <Text
            style={[styles.chapterText, isCurrent && styles.chapterTextActive]}
            numberOfLines={2}
          >
            {name}
          </Text>
          {duration > 0 && <Text style={styles.chapterDur}>{formatTime(duration)}</Text>}
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
      <FlatList
        ref={listRef}
        data={currentBook.chapters}
        renderItem={renderChapter}
        keyExtractor={(chapter) => chapter.uri}
        extraData={{ currentChapterIndex, chapterDurations, isLoading }}
        contentContainerStyle={[
          styles.contentContainer,
          { paddingBottom: insets.bottom + theme.spacing.lg },
        ]}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        ListHeaderComponent={
          <View style={styles.header}>
            <Text style={styles.headerTitle}>CHAPTERS</Text>
            <Text style={styles.bookTitle} numberOfLines={1}>
              {currentBook.title}
            </Text>
          </View>
        }
        onScrollToIndexFailed={(info) => {
          setTimeout(() => {
            listRef.current?.scrollToIndex({
              index: info.index,
              animated: false,
              viewPosition: 0.25,
            });
          }, 100);
        }}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  contentContainer: {
    padding: 24,
  },
  header: {
    marginBottom: 24,
  },
  headerTitle: {
    color: theme.colors.textMuted,
    fontSize: theme.fontSize.sm,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginBottom: 4,
  },
  bookTitle: {
    color: theme.colors.text,
    fontSize: theme.fontSize.xl,
    fontWeight: '700',
  },
  separator: {
    height: 12,
  },
  chapterItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surfaceLight,
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
  },
  chapterItemActive: {
    backgroundColor: theme.colors.surfaceHighlight,
    borderColor: theme.colors.primaryLight,
  },
  chapterNumberContainer: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.colors.surface,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 16,
  },
  chapterNumber: {
    color: theme.colors.textSecondary,
    fontSize: theme.fontSize.md,
    fontWeight: '700',
  },
  chapterNumberActive: {
    color: theme.colors.primaryLight,
  },
  chapterContent: {
    flex: 1,
  },
  chapterText: {
    color: theme.colors.text,
    fontSize: theme.fontSize.md,
    fontWeight: '500',
    marginBottom: 2,
  },
  chapterTextActive: {
    color: theme.colors.primaryLight,
  },
  chapterDur: {
    color: theme.colors.textMuted,
    fontSize: theme.fontSize.xs,
  },
  empty: {
    flex: 1,
    backgroundColor: theme.colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    color: theme.colors.textSecondary,
    fontSize: theme.fontSize.lg,
  },
});
