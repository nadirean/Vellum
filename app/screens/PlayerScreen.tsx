import React, { useEffect, useState } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { ScrollView, StatusBar, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { observer } from 'mobx-react-lite';

import type { RootStackParamList } from '@type/RouterTypes';
import { CoverFocusModal } from '@components/CoverFocusModal';
import { NowPlaying } from '@components/NowPlaying';
import { PlaybackControls } from '@components/PlaybackControls';
import { PlaybackErrorBanner } from '@components/PlaybackErrorBanner';
import { PlayerHeaderRight } from '@components/PlayerHeaderRight';
import { PlayerProgress } from '@components/PlayerProgress';
import { RateModal } from '@components/RateModal';
import { VellumLoader } from '@components/VellumLoader';
import { usePlayerStore, useUIStore } from '@providers/StoreProvider';
import { getChapterName } from '@utils/chapterName';
import { theme } from '@consts/theme';

/**
 * Full-screen player for the current audiobook. A thin composer that wires the player and UI
 * stores into the presentational components and hosts the cover-focus and rate modals. Header
 * actions are only available once a book is loaded; playback/load failures are shown inline.
 */
export const PlayerScreen = observer(function PlayerScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList, 'Player'>>();
  const insets = useSafeAreaInsets();
  const player = usePlayerStore();
  const ui = useUIStore();
  const [showFocusModal, setShowFocusModal] = useState(false);
  const [showRateModal, setShowRateModal] = useState(false);

  const {
    currentBook,
    currentChapterIndex,
    isPlaying,
    rate,
    isLoading,
    totalBookDurationMs,
    bookPositionMs,
    timelineComplete,
    chapterDurationMs,
    playbackError,
  } = player;

  useEffect(() => {
    navigation.setOptions({
      title: '',
      headerRight:
        currentBook && !isLoading
          ? () => (
              <PlayerHeaderRight
                rate={rate}
                onOpenChapters={() => navigation.navigate('Chapters')}
                onOpenRate={() => setShowRateModal(true)}
              />
            )
          : undefined,
    });
  }, [navigation, rate, currentBook, isLoading]);

  if (!currentBook) {
    return (
      <View style={styles.centered}>
        <StatusBar barStyle='light-content' />
        <Text style={styles.noBookText}>No book selected</Text>
      </View>
    );
  }

  if (isLoading) {
    return (
      <View style={styles.centered}>
        <StatusBar barStyle='light-content' />
        <VellumLoader size={120} />
        <Text style={styles.loadingText} accessibilityLiveRegion='polite'>
          Loading audiobook…
        </Text>
        <Text style={styles.loadingSubtext}>Preparing chapter</Text>
      </View>
    );
  }

  const coverFocusY = ui.getCoverFocusY(currentBook.key);
  const canSkip = currentChapterIndex < currentBook.chapters.length - 1;
  const progressDuration = timelineComplete ? totalBookDurationMs : (chapterDurationMs ?? 0);
  const progressPosition = timelineComplete ? (bookPositionMs ?? 0) : player.positionMs;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[
        styles.contentContainer,
        { paddingBottom: Math.max(100, insets.bottom + theme.spacing.xxl) },
      ]}
      bounces={false}
    >
      <StatusBar barStyle='light-content' />

      {playbackError && (
        <PlaybackErrorBanner
          error={playbackError}
          canSkip={canSkip}
          onRetry={() => void player.retryCurrentChapter()}
          onSkip={() => void player.skipToNextChapter()}
        />
      )}

      <NowPlaying
        chapterIndex={currentChapterIndex}
        chapterCount={currentBook.chapters.length}
        chapterName={getChapterName(currentBook.chapters[currentChapterIndex])}
        coverUri={currentBook.coverUri}
        focusY={coverFocusY}
        title={currentBook.title}
        author={currentBook.author}
        onLongPressCover={() => currentBook.coverUri && setShowFocusModal(true)}
        onAdjustCover={() => currentBook.coverUri && setShowFocusModal(true)}
      />

      {/* Spacer to push controls downwards */}
      <View style={styles.spacer} />

      <PlayerProgress
        durationMs={progressDuration}
        positionMs={progressPosition}
        rate={rate}
        seekEnabled={timelineComplete}
        scope={timelineComplete ? 'book' : 'chapter'}
        onSeek={(positionMsValue) => {
          if (timelineComplete) {
            void player.seekToBookPosition(positionMsValue);
          }
        }}
      />

      <PlaybackControls
        isPlaying={isPlaying}
        onTogglePlayPause={player.togglePlayPause}
        onSeekRelative={(deltaMs) => void player.seekRelative(deltaMs)}
      />

      {currentBook.coverUri && (
        <CoverFocusModal
          visible={showFocusModal}
          coverUri={currentBook.coverUri}
          initialFocusY={coverFocusY}
          onSave={(focusY) => {
            ui.setCoverFocusY(currentBook.key, focusY);
            player.refreshMediaMetadata();
          }}
          onClose={() => setShowFocusModal(false)}
        />
      )}

      <RateModal
        visible={showRateModal}
        rate={rate}
        onSelect={(newRate) => {
          player.setRate(newRate);
          setShowRateModal(false);
        }}
        onClose={() => setShowRateModal(false)}
      />
    </ScrollView>
  );
});

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  contentContainer: {
    flexGrow: 1,
    alignItems: 'center',
    paddingHorizontal: theme.spacing.lg,
  },
  spacer: {
    flex: 1,
    minHeight: theme.spacing.md,
  },
  centered: {
    flex: 1,
    backgroundColor: theme.colors.background,
    justifyContent: 'center',
    alignItems: 'center',
  },
  noBookText: {
    color: theme.colors.textSecondary,
    fontSize: theme.fontSize.lg,
  },
  loadingText: {
    color: theme.colors.text,
    fontSize: theme.fontSize.lg,
    marginTop: theme.spacing.md,
  },
  loadingSubtext: {
    color: theme.colors.textMuted,
    fontSize: theme.fontSize.sm,
    marginTop: theme.spacing.xs,
  },
});
