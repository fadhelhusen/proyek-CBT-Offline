import { Platform, Share } from 'react-native';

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
