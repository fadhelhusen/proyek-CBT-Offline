import { Platform, Share } from 'react-native';

/**
 * Cross-platform copy helper (Web Clipboard API + Native Share fallback).
 * Ensures one-tap copy works cleanly without extra native binary rebuilds.
 */
export async function copyOrShareText(text: string, label = 'Teks'): Promise<'copied' | 'shared'> {
  if (
    Platform.OS === 'web' &&
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === 'function'
  ) {
    try {
      await navigator.clipboard.writeText(text);
      return 'copied';
    } catch {
      // Fall through to Share
    }
  }

  await Share.share({ title: label, message: text });
  return 'shared';
}
