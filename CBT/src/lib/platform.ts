import { Platform } from 'react-native';

// `typeof window` TIDAK bisa membedakan web dan HP: di React Native objek
// window ada, tetapi window.location / localStorage tidak ada.
export const isWeb =
  Platform.OS === 'web' &&
  typeof window !== 'undefined' &&
  typeof window.location !== 'undefined';

export const currentUrl = (): string =>
  isWeb ? window.location.href : '(native)';
