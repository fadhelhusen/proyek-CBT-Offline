import { Platform, Share } from 'react-native';

export {
  buildCsvDocument,
  escapeCsvCell,
  parseCsvLine,
  parseQuestionsCsv,
  type CsvQuestionImportPreview,
  type CsvQuestionRow,
} from '@/domain/validators/csvParser';

export async function exportCsvFile(filename: string, csvContent: string): Promise<void> {
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    return;
  }

  await Share.share({
    title: filename,
    message: csvContent,
  });
}
