import { Platform, Share } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';

export interface SaveTemplateOutcome {
  mode: 'downloaded' | 'saved_folder' | 'shared';
  fileName: string;
  message: string;
}

function sanitizeFileNamePart(raw: string): string {
  const clean = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return clean || 'umum';
}

/**
 * Mengunduh / menyimpan file CSV template soal (kompatibel Excel & Google Sheets).
 * - Web: langsung mengunduh file .csv via Blob.
 * - Android/iOS: membuka pemilih folder (bila tersedia) untuk menyimpan .csv langsung ke HP,
 *   atau membagikan teks/file lewat menu Bagikan jika pemilih folder dibatalkan/tidak tersedia.
 */
export async function saveOrShareCsvFile(params: {
  csvContent: string;
  baseName: string;
  shareTitle?: string;
}): Promise<SaveTemplateOutcome> {
  const fileName = `${sanitizeFileNamePart(params.baseName)}.csv`;
  const csvWithBom = `\uFEFF${params.csvContent}`;

  if (Platform.OS === 'web' && typeof document !== 'undefined' && typeof URL !== 'undefined') {
    const blob = new Blob([csvWithBom], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return {
      mode: 'downloaded',
      fileName,
      message: `Template ${fileName} berhasil diunduh.`,
    };
  }

  // Coba simpan ke folder pilihan pengguna (Android SAF / iOS Document Picker)
  try {
    const pickedDir = await Directory.pickDirectoryAsync();
    if (pickedDir) {
      const targetFile = pickedDir.createFile(fileName, 'text/csv');
      targetFile.write(csvWithBom);
      return {
        mode: 'saved_folder',
        fileName,
        message: `File ${fileName} berhasil disimpan ke folder pilihanmu.`,
      };
    }
  } catch {
    // Jika pengguna menutup pemilih folder atau perangkat tidak mendukung SAF, fallback ke Share
  }

  // Fallback: tulis ke cache lokal lalu bagikan teks CSV agar bisa langsung disimpan/dibuka di Excel/WhatsApp/Drive
  try {
    const cacheFile = new File(Paths.cache, fileName);
    cacheFile.write(csvWithBom);
    await Share.share({
      title: params.shareTitle ?? fileName,
      message: params.csvContent,
      url: cacheFile.uri,
    });
  } catch {
    await Share.share({
      title: params.shareTitle ?? fileName,
      message: params.csvContent,
    });
  }

  return {
    mode: 'shared',
    fileName,
    message: `Template ${fileName} siap dibagikan atau disimpan ke Excel/Google Sheets.`,
  };
}

/**
 * Memilih file CSV / TSV / TXT dari penyimpanan HP atau komputer lalu membaca isinya sebagai teks.
 * Mengembalikan `null` jika pengguna membatalkan pemilihan file.
 */
export async function pickCsvTextFile(): Promise<{ fileName: string; content: string } | null> {
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.csv,.tsv,.txt,text/csv,text/plain';
      input.onchange = async () => {
        const file = input.files?.[0];
        if (!file) {
          resolve(null);
          return;
        }
        try {
          const content = await file.text();
          resolve({ fileName: file.name, content });
        } catch {
          resolve(null);
        }
      };
      input.click();
    });
  }

  const picked = await File.pickFileAsync({
    mimeTypes: ['text/csv', 'text/plain', 'text/tab-separated-values', 'application/csv', '*/*'],
  });

  if (picked.canceled || !picked.result) {
    return null;
  }

  const content = await picked.result.text();
  return {
    fileName: picked.result.name || 'soal-import.csv',
    content,
  };
}
