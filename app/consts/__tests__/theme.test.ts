import assert from 'node:assert/strict';
import test from 'node:test';

import { theme } from '@consts/theme.ts';

function luminance(hex: string): number {
  const value = hex.replace('#', '');
  const channels = [0, 2, 4].map((offset) => {
    const channel = parseInt(value.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrast(a: string, b: string): number {
  const first = luminance(a);
  const second = luminance(b);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

function assertContrast(foreground: string, background: string, minimum: number, label: string) {
  const ratio = contrast(foreground, background);
  assert.ok(ratio >= minimum, `${label} contrast ${ratio.toFixed(2)} < ${minimum}`);
}

void test('text tokens meet WCAG AA on the dark surface', () => {
  assertContrast(theme.colors.text, theme.colors.background, 4.5, 'text/background');
  assertContrast(theme.colors.textSecondary, theme.colors.background, 4.5, 'secondary/background');
  assertContrast(theme.colors.textMuted, theme.colors.background, 4.5, 'muted/background');
  assertContrast(theme.colors.textMuted, theme.colors.surfaceHighlight, 4.5, 'muted/surface');
  assertContrast(
    theme.colors.primaryLight,
    theme.colors.background,
    4.5,
    'primaryLight/background',
  );
  assertContrast(theme.colors.error, theme.colors.background, 4.5, 'error/background');
});

void test('progress and button tokens meet non-text contrast', () => {
  assertContrast(theme.colors.progressFill, theme.colors.progressBg, 3, 'progressFill/progressBg');
  assertContrast(theme.colors.text, theme.colors.primary, 4.5, 'text/primary');
});
