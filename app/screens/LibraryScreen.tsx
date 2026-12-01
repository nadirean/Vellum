import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import {
  FlatList,
  RefreshControl,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MaterialCommunityIcons } from '@expo/vector-icons';
import { observer } from 'mobx-react-lite';

import { Audiobook } from '@type/LibraryTypes';
import type { RootStackParamList } from '@type/RouterTypes';
import { BookCard } from '@components/BookCard';
import { SortModal } from '@components/SortModal';
import { VellumLoader } from '@components/VellumLoader';
import { usePlayerStore, useUIStore } from '@providers/StoreProvider';
import * as LocalStore from '@utils/localStore';
import { computeLastPlayedMap, computeProgressMap } from '@utils/progress';
import { scanAudiobooks } from '@utils/scanner';
import { LastPlayedMap, sortAudiobooks } from '@utils/sorting';
import { theme } from '@consts/theme';

/**
 * Library screen showing every audiobook found in the selected base folder. The folder is scanned
 * once per focus/folder state; pull-to-refresh and Rescan force an explicit rescan. Empty results
 * are stable, and folder-level failures are shown as errors instead of looking like an empty library.
 */
export const LibraryScreen = observer(function LibraryScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList, 'Library'>>();
  const insets = useSafeAreaInsets();
  const player = usePlayerStore();
  const ui = useUIStore();

  const [books, setBooks] = useState<Audiobook[]>([]);
  const [isScanning, setIsScanning] = useState(true);
  const [scanError, setScanError] = useState<string | null>(null);
  const [progressMap, setProgressMap] = useState<Record<string, number>>({});
  const [lastPlayedMap, setLastPlayedMap] = useState<LastPlayedMap>({});
  const [showSortModal, setShowSortModal] = useState(false);

  const booksRef = useRef<Audiobook[]>([]);
  const lastScannedFolderRef = useRef<string | null>(null);
  const hasScannedRef = useRef(false);
  const scanningRef = useRef(false);
  const queuedRescanRef = useRef(false);
  const loadBooksRef = useRef<(force?: boolean) => Promise<void>>(async () => {});

  const refreshProgress = useCallback((list: Audiobook[]) => {
    setProgressMap(computeProgressMap(list));
    setLastPlayedMap(computeLastPlayedMap(list));
  }, []);

  const applyBooks = useCallback((list: Audiobook[]) => {
    booksRef.current = list;
    setBooks(list);
  }, []);

  const loadBooks = useCallback(
    async (force = false) => {
      const folder = LocalStore.getBaseFolder();
      if (!folder) {
        setIsScanning(false);
        setScanError(null);
        return;
      }

      if (!force && hasScannedRef.current && lastScannedFolderRef.current === folder) {
        refreshProgress(booksRef.current);
        setIsScanning(false);
        return;
      }

      if (scanningRef.current) {
        if (force) queuedRescanRef.current = true;
        return;
      }

      scanningRef.current = true;
      setIsScanning(true);
      setScanError(null);

      try {
        const result = await scanAudiobooks(folder);

        if (result.error) {
          setScanError(result.error);
          if (lastScannedFolderRef.current !== folder) {
            applyBooks([]);
          }
        } else {
          applyBooks(result.books);
          LocalStore.migrateBookProgress(result.books);
          ui.migrateBooks(result.books);
          refreshProgress(result.books);
          setScanError(null);
        }

        if (result.warnings.length > 0) {
          console.warn('Library scan warnings:', result.warnings);
        }

        lastScannedFolderRef.current = folder;
        hasScannedRef.current = true;
      } catch (error) {
        console.error('Scan error:', error);
        setScanError(
          error instanceof Error ? error.message : 'Could not read the selected folder.',
        );
        lastScannedFolderRef.current = folder;
        hasScannedRef.current = true;
      } finally {
        scanningRef.current = false;
        setIsScanning(false);
        if (queuedRescanRef.current) {
          queuedRescanRef.current = false;
          void loadBooksRef.current(true);
        }
      }
    },
    [applyBooks, refreshProgress, ui],
  );

  useEffect(() => {
    loadBooksRef.current = loadBooks;
  }, [loadBooks]);

  // Sorted for display; recomputed when books, playback recency, or the sort preference change.
  const sortedBooks = useMemo(
    () => sortAudiobooks(books, lastPlayedMap, ui.librarySort),
    [books, lastPlayedMap, ui.librarySort],
  );

  // Scan once per folder state; pull-to-refresh/Rescan force explicitly.
  useFocusEffect(
    useCallback(() => {
      void loadBooks();
    }, [loadBooks]),
  );

  // Configure header
  useEffect(() => {
    navigation.setOptions({
      headerTitle: () => (
        <View style={styles.headerTitle}>
          <VellumLoader size={48} respectReducedMotion={false} />
          <Text style={styles.headerTitleText}>Vellum</Text>
        </View>
      ),
      headerRight: () => (
        <View style={styles.headerBtns}>
          <TouchableOpacity
            onPress={() => setShowSortModal(true)}
            style={styles.headerBtn}
            accessibilityRole='button'
            accessibilityLabel='Sort library'
          >
            <MaterialCommunityIcons name='sort' size={22} color={theme.colors.text} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => navigation.navigate('FolderSetup')}
            style={styles.headerBtn}
            accessibilityRole='button'
            accessibilityLabel='Change audiobook folder'
          >
            <MaterialCommunityIcons name='folder' size={22} color={theme.colors.text} />
          </TouchableOpacity>
        </View>
      ),
    });
  }, [navigation]);

  const handleBookPress = (book: Audiobook) => {
    navigation.navigate('Player');
    void player.loadBook(book).catch((error) => {
      console.error('Failed to open audiobook:', error);
    });
  };

  const renderBook = ({ item }: { item: Audiobook }) => (
    <BookCard
      title={item.title}
      author={item.author}
      coverUri={item.coverUri}
      progressPercent={progressMap[item.key] ?? null}
      isPlaying={player.currentBook?.key === item.key && player.isPlaying}
      onPress={() => handleBookPress(item)}
      coverFocusY={ui.getCoverFocusY(item.key)}
    />
  );

  if (isScanning && books.length === 0) {
    return (
      <View style={styles.centered}>
        <StatusBar barStyle='light-content' />
        <VellumLoader size={96} />
        <Text style={styles.scanText} accessibilityLiveRegion='polite'>
          Scanning audiobooks…
        </Text>
      </View>
    );
  }

  if (books.length === 0 && scanError) {
    return (
      <View style={styles.centered}>
        <StatusBar barStyle='light-content' />
        <MaterialCommunityIcons
          name='alert-circle-outline'
          size={56}
          color={theme.colors.error}
          style={styles.emptyIcon}
        />
        <Text style={styles.errorTitle}>Could not read your library</Text>
        <Text style={styles.emptyDesc}>{scanError}</Text>
        <View style={styles.errorActions}>
          <TouchableOpacity
            style={styles.retryBtn}
            onPress={() => void loadBooks(true)}
            accessibilityRole='button'
            accessibilityLabel='Retry scanning the library'
          >
            <Text style={styles.retryText}>Retry</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.secondaryBtn}
            onPress={() => navigation.navigate('FolderSetup')}
            accessibilityRole='button'
            accessibilityLabel='Choose a different folder'
          >
            <Text style={styles.secondaryBtnText}>Change Folder</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  if (books.length === 0) {
    return (
      <View style={styles.centered}>
        <StatusBar barStyle='light-content' />
        <MaterialCommunityIcons
          name='inbox'
          size={56}
          color={theme.colors.textSecondary}
          style={styles.emptyIcon}
        />
        <Text style={styles.emptyTitle}>No audiobooks found</Text>
        <Text style={styles.emptyDesc}>
          Make sure your audiobooks are in sub‑folders inside the selected folder, and each
          sub‑folder contains audio files.
        </Text>
        <TouchableOpacity
          style={styles.retryBtn}
          onPress={() => void loadBooks(true)}
          accessibilityRole='button'
          accessibilityLabel='Rescan the library'
        >
          <Text style={styles.retryText}>Rescan</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar barStyle='light-content' />
      {scanError && (
        <View style={styles.errorBanner} accessibilityLiveRegion='polite'>
          <MaterialCommunityIcons
            name='alert-circle-outline'
            size={18}
            color={theme.colors.error}
          />
          <Text style={styles.errorBannerText}>{scanError}</Text>
          <TouchableOpacity
            onPress={() => void loadBooks(true)}
            accessibilityRole='button'
            accessibilityLabel='Retry scanning the library'
          >
            <Text style={styles.errorBannerAction}>Retry</Text>
          </TouchableOpacity>
        </View>
      )}
      <FlatList
        data={sortedBooks}
        renderItem={renderBook}
        keyExtractor={(book) => book.key}
        contentContainerStyle={[
          styles.list,
          { paddingBottom: Math.max(theme.spacing.md, insets.bottom + theme.spacing.md) },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isScanning}
            onRefresh={() => void loadBooks(true)}
            tintColor={theme.colors.primaryLight}
            colors={[theme.colors.primaryLight]}
          />
        }
      />

      <SortModal
        visible={showSortModal}
        sort={ui.librarySort}
        onSelect={(mode) => ui.setLibrarySort(mode)}
        onFlipDirection={ui.flipLibrarySortDirection}
        onClose={() => setShowSortModal(false)}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  centered: {
    flex: 1,
    backgroundColor: theme.colors.background,
    justifyContent: 'center',
    alignItems: 'center',
    padding: theme.spacing.xl,
  },
  scanText: {
    color: theme.colors.textSecondary,
    fontSize: theme.fontSize.md,
    marginTop: theme.spacing.md,
  },
  emptyIcon: {
    fontSize: 56,
    marginBottom: theme.spacing.md,
  },
  emptyTitle: {
    fontSize: theme.fontSize.xl,
    fontWeight: '700',
    color: theme.colors.text,
    marginBottom: theme.spacing.sm,
  },
  errorTitle: {
    fontSize: theme.fontSize.xl,
    fontWeight: '700',
    color: theme.colors.error,
    marginBottom: theme.spacing.sm,
    textAlign: 'center',
  },
  emptyDesc: {
    fontSize: theme.fontSize.md,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: theme.spacing.lg,
  },
  errorActions: {
    flexDirection: 'row',
    gap: theme.spacing.md,
  },
  retryBtn: {
    backgroundColor: theme.colors.primary,
    paddingVertical: 12,
    paddingHorizontal: theme.spacing.xl,
    borderRadius: theme.borderRadius.xl,
    minHeight: 48,
    justifyContent: 'center',
  },
  retryText: {
    color: theme.colors.text,
    fontSize: theme.fontSize.md,
    fontWeight: '600',
  },
  secondaryBtn: {
    backgroundColor: theme.colors.surfaceLight,
    paddingVertical: 12,
    paddingHorizontal: theme.spacing.xl,
    borderRadius: theme.borderRadius.xl,
    minHeight: 48,
    justifyContent: 'center',
  },
  secondaryBtnText: {
    color: theme.colors.text,
    fontSize: theme.fontSize.md,
    fontWeight: '600',
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
    backgroundColor: theme.colors.surfaceHighlight,
  },
  errorBannerText: {
    flex: 1,
    color: theme.colors.error,
    fontSize: theme.fontSize.sm,
  },
  errorBannerAction: {
    color: theme.colors.primaryLight,
    fontSize: theme.fontSize.sm,
    fontWeight: '700',
  },
  list: {
    padding: theme.spacing.md,
  },
  headerBtns: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  headerTitleText: {
    color: theme.colors.text,
    fontSize: theme.fontSize.xl,
    fontWeight: '700',
  },
  headerBtn: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
