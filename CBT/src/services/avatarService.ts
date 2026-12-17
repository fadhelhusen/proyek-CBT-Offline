import AsyncStorage from '@react-native-async-storage/async-storage';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';

const AVATAR_KEY_PREFIX = 'cbt_avatar_v1_';

function avatarStorageKey(userId: string): string {
  return `${AVATAR_KEY_PREFIX}${userId.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
}

async function normalizeToAvatarDataUri(uri: string, fallbackBase64?: string | null): Promise<string> {
  if (Platform.OS !== 'web') {
    try {
      const ctx = ImageManipulator.manipulate(uri);
      ctx.resize({ width: 220 });
      const ref = await ctx.renderAsync();
      const saved = await ref.saveAsync({
        compress: 0.72,
        format: SaveFormat.JPEG,
        base64: true,
      });
      if (saved.base64) {
        return `data:image/jpeg;base64,${saved.base64}`;
      }
    } catch {
      // Fallback below
    }
  }

  if (fallbackBase64) {
    return fallbackBase64.startsWith('data:')
      ? fallbackBase64
      : `data:image/jpeg;base64,${fallbackBase64}`;
  }
  return uri;
}

export const avatarService = {
  async getLocalAvatar(userId: string): Promise<string | null> {
    if (!userId) return null;
    try {
      return await AsyncStorage.getItem(avatarStorageKey(userId));
    } catch {
      return null;
    }
  },

  async saveAvatar(userId: string, dataUri: string): Promise<string> {
    await AsyncStorage.setItem(avatarStorageKey(userId), dataUri);
    return dataUri;
  },

  async removeAvatar(userId: string): Promise<void> {
    await AsyncStorage.removeItem(avatarStorageKey(userId));
  },

  async pickAvatar(userId: string, source: 'camera' | 'library'): Promise<string | null> {
    if (source === 'camera') {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        throw new Error('Izin kamera diperlukan untuk mengambil foto profil.');
      }
      const res = await ImagePicker.launchCameraAsync({
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.6,
        base64: true,
      });
      if (res.canceled || !res.assets?.[0]) return null;
      const asset = res.assets[0];
      const dataUri = await normalizeToAvatarDataUri(asset.uri, asset.base64);
      return this.saveAvatar(userId, dataUri);
    }

    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      throw new Error('Izin galeri diperlukan untuk memilih foto profil.');
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.6,
      base64: true,
    });
    if (res.canceled || !res.assets?.[0]) return null;
    const asset = res.assets[0];
    const dataUri = await normalizeToAvatarDataUri(asset.uri, asset.base64);
    return this.saveAvatar(userId, dataUri);
  },
};
