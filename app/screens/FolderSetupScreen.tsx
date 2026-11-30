import React, { useState } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Directory } from 'expo-file-system';

import type { RootStackParamList } from '@type/RouterTypes';
import * as LocalStore from '@utils/localStore';
import { theme } from '@consts/theme';

/**
 * First-run onboarding screen shown when no base folder is configured. Lets the user pick the
 * folder containing their audiobooks; the selection is persisted synchronously to MMKV and the
 * navigation stack is reset to the Library.
 */
export function FolderSetupScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList, 'FolderSetup'>>();
  const insets = useSafeAreaInsets();
  const [pickError, setPickError] = useState<string | null>(null);

  const handleSelectFolder = async () => {
    setPickError(null);
    try {
      const directory = await Directory.pickDirectoryAsync();

      if (directory && directory.uri) {
        LocalStore.saveBaseFolder(directory.uri);
        navigation.reset({
          index: 0,
          routes: [{ name: 'Library' }],
        });
      }
    } catch (error) {
      console.error('Folder picker error:', error);
      setPickError('Could not open that folder. Please choose another one.');
    }
  };

  return (
    <View
      style={[
        styles.container,
        { paddingTop: insets.top + theme.spacing.xxl, paddingBottom: insets.bottom + 48 },
      ]}
    >
      <View style={styles.content}>
        <MaterialCommunityIcons
          name='book-open-variant'
          color={theme.colors.primaryLight}
          style={styles.icon}
        />

        <Text style={styles.heading}>Welcome to Vellum</Text>

        <Text style={styles.description}>
          Your local audiobook player. To get started, choose the folder where your audiobooks are
          stored. Each sub-folder will be treated as a separate audiobook.
        </Text>

        {pickError && (
          <Text style={styles.error} accessibilityLiveRegion='polite'>
            {pickError}
          </Text>
        )}

        <TouchableOpacity
          style={styles.button}
          activeOpacity={0.8}
          onPress={() => void handleSelectFolder()}
          accessibilityRole='button'
          accessibilityLabel='Choose audiobook folder'
        >
          <Text style={styles.buttonText}>CHOOSE FOLDER</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 48,
  },
  content: {
    alignItems: 'center',
    width: '100%',
    maxWidth: 400,
    alignSelf: 'center',
  },
  icon: {
    fontSize: 64,
    marginBottom: 24,
  },
  heading: {
    fontSize: theme.fontSize.title,
    fontWeight: '700',
    color: theme.colors.text,
    marginBottom: 16,
  },
  description: {
    color: theme.colors.textSecondary,
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: 24,
  },
  error: {
    color: theme.colors.error,
    textAlign: 'center',
    fontSize: theme.fontSize.md,
    marginBottom: 16,
  },
  button: {
    backgroundColor: theme.colors.primary,
    paddingVertical: 14,
    paddingHorizontal: 32,
    borderRadius: 32,
    width: '100%',
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: {
    color: theme.colors.text,
    fontSize: theme.fontSize.lg,
    fontWeight: '700',
  },
});
