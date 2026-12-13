import React, { useEffect, useState } from 'react';
import { NavigationContainer } from '@react-navigation/native';

import { StatusBar, StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import * as SplashScreen from 'expo-splash-screen';

import { initSentry, wrapApp } from '@root/sentry';
import { Routes } from '@navigation/Routes';
import { AppErrorBoundary } from '@components/AppErrorBoundary';
import { StoreProvider } from '@providers/StoreProvider';
import * as LocalStore from '@utils/localStore';
import { theme } from '@consts/theme';

initSentry();

void SplashScreen.preventAutoHideAsync().catch((error) => {
  console.error('Failed to prevent auto-hide splash:', error);
});

const navTheme = {
  dark: true as const,
  colors: {
    primary: theme.colors.primary,
    background: theme.colors.background,
    card: theme.colors.surface,
    text: theme.colors.text,
    border: theme.colors.border,
    notification: theme.colors.primary,
  },
  fonts: {
    regular: { fontFamily: 'System', fontWeight: '400' as const },
    medium: { fontFamily: 'System', fontWeight: '500' as const },
    bold: { fontFamily: 'System', fontWeight: '700' as const },
    heavy: { fontFamily: 'System', fontWeight: '900' as const },
  },
};

/**
 * App shell that reads the persisted base folder synchronously from MMKV to pick the initial
 * route (FolderSetup on first run, otherwise the Library), hides the splash screen once mounted,
 * and wraps the navigation tree in safe-area, error-boundary, MobX, and gesture-handler providers.
 */
function App() {
  const [baseFolder] = useState<string | null>(() => LocalStore.getBaseFolder());

  useEffect(() => {
    void SplashScreen.hideAsync().catch((error) => {
      console.error('Failed to hide splash screen:', error);
    });
  }, []);

  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <StoreProvider>
          <AppErrorBoundary>
            <NavigationContainer theme={navTheme}>
              <StatusBar barStyle='light-content' />
              <Routes initialRoute={baseFolder ? 'Library' : 'FolderSetup'} />
            </NavigationContainer>
          </AppErrorBoundary>
        </StoreProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});

export default wrapApp(App);
