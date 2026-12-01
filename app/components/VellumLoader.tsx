import React, { useEffect } from 'react';

import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  type SharedValue,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { theme } from '@consts/theme';

const PAGE_PATHS = [
  // The four white page shapes from assets/icon.png, ordered top-to-bottom.
  'M 47.94 17.84 C 49.18 17.87 53.96 18.05 55.23 18.16 C 56.50 18.26 55.02 18.37 55.54 18.48 C 56.07 18.58 56.92 18.37 58.40 18.79 C 59.87 19.21 62.30 19.90 64.42 21.01 C 66.53 22.12 69.35 24.10 71.07 25.45 C 72.79 26.79 74.11 28.38 74.71 29.09 C 75.32 29.80 76.11 29.27 74.71 29.72 C 73.31 30.17 68.93 31.02 66.32 31.78 C 63.70 32.55 60.98 33.52 59.03 34.32 C 57.08 35.11 55.44 36.17 54.59 36.53 C 53.75 36.90 55.54 35.74 53.96 36.53 C 52.38 37.33 47.47 39.91 45.09 41.29 C 42.71 42.66 41.87 43.19 39.70 44.77 C 37.54 46.36 34.24 48.97 32.10 50.79 C 29.96 52.61 28.72 53.75 26.87 55.70 C 25.02 57.66 22.22 61.93 21.01 62.51 C 19.80 63.10 19.98 60.43 19.58 59.19 C 19.19 57.95 18.84 57.08 18.63 55.07 C 18.42 53.06 18.32 48.52 18.32 47.15 C 18.32 45.78 18.53 47.52 18.63 46.83 C 18.74 46.15 18.63 44.51 18.95 43.03 C 19.27 41.55 19.74 39.81 20.53 37.96 C 21.33 36.11 22.81 33.42 23.70 31.94 C 24.60 30.46 24.94 30.17 25.92 29.09 C 26.90 28.01 28.22 26.58 29.56 25.45 C 30.91 24.31 32.52 23.17 34.00 22.28 C 35.48 21.38 37.06 20.64 38.44 20.06 C 39.81 19.48 40.68 19.14 42.24 18.79 C 43.80 18.45 46.83 18.16 47.78 18.00 C 48.73 17.84 46.70 17.82 47.94 17.84 Z',
  'M 63.15 35.90 C 66.21 38.28 78.46 47.83 81.37 50.32 C 84.27 52.80 81.71 50.71 80.57 50.79 C 79.44 50.87 75.61 50.74 74.55 50.79 C 73.50 50.84 74.77 51.06 74.24 51.11 C 73.71 51.16 71.91 51.06 71.39 51.11 C 70.86 51.16 72.07 51.27 71.07 51.43 C 70.07 51.58 66.58 51.85 65.37 52.06 C 64.15 52.27 64.57 52.53 63.78 52.69 C 62.99 52.85 62.41 52.53 60.61 53.01 C 58.82 53.49 54.44 55.12 53.01 55.54 C 51.58 55.97 53.54 55.02 52.06 55.54 C 50.58 56.07 45.83 57.97 44.14 58.71 C 42.45 59.45 42.40 59.77 41.92 59.98 C 41.45 60.19 42.08 59.56 41.29 59.98 C 40.50 60.40 37.96 62.09 37.17 62.51 C 36.38 62.94 37.96 61.67 36.53 62.51 C 35.11 63.36 30.30 66.42 28.61 67.58 C 26.92 68.75 26.92 69.12 26.40 69.49 C 25.87 69.85 25.79 69.93 25.45 69.80 C 25.10 69.67 24.84 69.41 24.34 68.69 C 23.83 67.98 22.33 66.63 22.44 65.52 C 22.54 64.42 23.31 63.91 24.97 62.04 C 26.63 60.17 30.01 56.52 32.42 54.28 C 34.82 52.03 36.80 50.48 39.39 48.57 C 41.97 46.67 45.19 44.51 47.94 42.87 C 50.69 41.23 53.80 39.70 55.86 38.75 C 57.92 37.80 59.29 37.59 60.30 37.17 C 61.30 36.75 61.43 36.40 61.88 36.22 C 62.33 36.03 62.78 36.11 62.99 36.06 C 63.20 36.01 60.09 33.52 63.15 35.90 Z',
  'M 65.37 54.91 C 65.71 54.88 65.18 53.14 67.27 54.91 C 69.35 56.68 76.11 63.65 77.88 65.52 C 79.65 67.40 78.15 65.63 77.88 66.16 C 77.62 66.69 76.69 68.14 76.30 68.69 C 75.90 69.25 77.59 69.30 75.50 69.49 C 73.42 69.67 65.79 69.70 63.78 69.80 C 61.78 69.91 64.31 70.01 63.47 70.12 C 62.62 70.22 59.56 70.33 58.71 70.44 C 57.87 70.54 58.71 70.70 58.40 70.75 C 58.08 70.81 57.60 70.59 56.81 70.75 C 56.02 70.91 54.65 71.49 53.64 71.70 C 52.64 71.91 52.96 71.44 50.79 72.02 C 48.63 72.60 43.29 74.24 40.65 75.19 C 38.01 76.14 36.01 77.30 34.95 77.72 C 33.89 78.15 34.90 78.04 34.32 77.72 C 33.74 77.41 32.60 76.75 31.47 75.82 C 30.33 74.90 27.24 73.50 27.50 72.18 C 27.77 70.86 31.23 69.14 33.05 67.90 C 34.87 66.66 36.27 65.89 38.44 64.73 C 40.60 63.57 43.98 61.88 46.04 60.93 C 48.10 59.98 49.42 59.50 50.79 59.03 C 52.17 58.55 53.54 58.34 54.28 58.08 C 55.02 57.82 54.91 57.55 55.23 57.45 C 55.54 57.34 54.81 57.82 56.18 57.45 C 57.55 57.08 61.96 55.62 63.47 55.23 C 64.97 54.83 64.89 55.12 65.21 55.07 C 65.52 55.02 65.02 54.94 65.37 54.91 Z',
  'M 62.51 72.65 C 63.23 72.63 65.66 72.20 66.63 72.65 C 67.61 73.10 68.09 74.74 68.38 75.35 C 68.67 75.95 69.14 75.69 68.38 76.30 C 67.61 76.90 65.39 78.22 63.78 78.99 C 62.17 79.76 60.40 80.47 58.71 80.89 C 57.02 81.31 54.54 81.37 53.64 81.52 C 52.75 81.68 54.38 81.79 53.33 81.84 C 52.27 81.89 48.36 81.89 47.31 81.84 C 46.25 81.79 47.89 81.68 46.99 81.52 C 46.09 81.37 43.37 81.23 41.92 80.89 C 40.47 80.55 38.28 79.99 38.28 79.47 C 38.28 78.94 39.99 78.44 41.92 77.72 C 43.85 77.01 48.10 75.66 49.84 75.19 C 51.58 74.71 50.95 75.19 52.38 74.87 C 53.80 74.55 56.73 73.63 58.40 73.29 C 60.06 72.94 61.67 72.92 62.36 72.81 C 63.04 72.71 61.80 72.68 62.51 72.65 Z',
];

const PAGE_COUNT = PAGE_PATHS.length;
const LOOP_MS = 2200;
const ACTIVE_FRACTION = 0.4;
const PAGE_STAGGER = 1 / PAGE_COUNT;
// Shared lower-left binding point where the four page bands visually converge.
const HINGE_ORIGIN = '20% 80%';

export interface VellumLoaderProps {
  /** 48 (small), 96 (large), or a custom pixel size. Defaults to 72. */
  size?: 'small' | 'large' | number;
  /** Set false to keep the preview animating even when the system reduces motion. */
  respectReducedMotion?: boolean;
  style?: StyleProp<ViewStyle>;
}

function pageLiftAt(progress: number, pageIndex: number): number {
  'worklet';
  const local = (progress - pageIndex * PAGE_STAGGER + 1) % 1;
  return local < ACTIVE_FRACTION ? Math.sin(Math.PI * (local / ACTIVE_FRACTION)) : 0;
}

function Page({
  path,
  progress,
  index,
}: {
  path: string;
  progress: SharedValue<number>;
  index: number;
}) {
  const pageStyle = useAnimatedStyle(() => {
    const p = progress.value;

    // Opening gap k rotates every page at or above k around the shared hinge, so pages fan open
    // like a bound book instead of sliding into each other as independent pieces.
    let cumulativeLift = 0;
    for (let gapIndex = index; gapIndex < PAGE_COUNT; gapIndex++) {
      cumulativeLift += pageLiftAt(p, gapIndex);
    }

    const ownLift = pageLiftAt(p, index);
    const sharedSway = 1.5 * Math.sin(2 * Math.PI * p);

    return {
      opacity: 1 - 0.05 * ownLift,
      transform: [{ rotate: `${sharedSway - 9 * cumulativeLift}deg` }],
    };
  });

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, styles.page, { zIndex: PAGE_COUNT - index }, pageStyle]}
    >
      <Svg width='100%' height='100%' viewBox='0 0 100 100'>
        <Path d={path} fill={theme.colors.text} />
      </Svg>
    </Animated.View>
  );
}

/**
 * The Vellum mark rebuilt from its white page paths. All four pages are pinned to one shared
 * lower-left hinge: when a page opens, every page above it rotates with it, so a gap opens cleanly
 * between pages and then closes as the riffle moves down the stack.
 */
export function VellumLoader({ size = 72, respectReducedMotion = true, style }: VellumLoaderProps) {
  const systemReduceMotion = useReducedMotion();
  const reduceMotion = respectReducedMotion && systemReduceMotion;
  const progress = useSharedValue(0);
  const pixelSize = typeof size === 'number' ? size : size === 'small' ? 48 : 96;

  useEffect(() => {
    if (reduceMotion) {
      cancelAnimation(progress);
      progress.value = 0;
      return;
    }

    progress.value = 0;
    progress.value = withRepeat(
      withTiming(1, { duration: LOOP_MS, easing: Easing.linear }),
      -1,
      false,
    );

    return () => cancelAnimation(progress);
  }, [progress, reduceMotion]);

  return (
    <View
      style={[{ width: pixelSize, height: pixelSize }, style]}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility='no-hide-descendants'
    >
      {PAGE_PATHS.map((path, index) => (
        <Page key={index} path={path} progress={progress} index={index} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    transformOrigin: HINGE_ORIGIN,
  },
});
