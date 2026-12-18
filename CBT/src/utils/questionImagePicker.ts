import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Platform } from 'react-native';

/**
 * Memilih gambar dari galeri lalu mengompresnya menjadi data URI JPEG ringan
 * (`data:image/jpeg;base64,...`) agar tersimpan rapi di database & bisa tampil
 * 100% offline di HP siswa saat Mode Pesawat.
 */
export async function pickCompressedQuestionImage(
  kind: 'question' | 'option',
): Promise<string | null> {
  if (Platform.OS !== 'web') {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      throw new Error('Izinkan akses galeri foto dulu agar kamu bisa memilih gambar.');
    }
  }

  const picked = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    quality: 0.75,
    base64: true,
  });

  if (picked.canceled || !picked.assets?.[0]) {
    return null;
  }

  const asset = picked.assets[0];
  const maxWidth = kind === 'question' ? 720 : 420;

  // Kompres & perkecil resolusi agar ukuran tetap ringan (~15-45 KB)
  if (Platform.OS !== 'web' && asset.uri) {
    try {
      const ctx = ImageManipulator.manipulate(asset.uri);
      if ((asset.width ?? 0) > maxWidth) {
        ctx.resize({ width: maxWidth });
      }
      const rendered = await ctx.renderAsync();
      const saved = await rendered.saveAsync({
        compress: 0.65,
        format: SaveFormat.JPEG,
        base64: true,
      });
      if (saved.base64) {
        return `data:image/jpeg;base64,${saved.base64}`;
      }
    } catch {
      // Fallback ke base64 asli dari ImagePicker
    }
  }

  if (asset.base64) {
    const mime = asset.mimeType && asset.mimeType.startsWith('image/') ? asset.mimeType : 'image/jpeg';
    return `data:${mime};base64,${asset.base64}`;
  }

  if (asset.uri) {
    return asset.uri;
  }

  return null;
}
