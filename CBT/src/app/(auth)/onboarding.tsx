import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Card } from '@/components/Card';
import { GradientButton } from '@/components/GradientButton';
import { ScreenBackground } from '@/components/layout/ScreenBackground';
import { ThemedText } from '@/components/themed-text';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/stores/AuthContext';

interface TutorialStep {
  stepTag: string;
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  body: string;
  points: string[];
}

const STEPS: TutorialStep[] = [
  {
    stepTag: 'Langkah 1 dari 4',
    icon: 'school-outline',
    title: 'Pilih Sekolah & Masuk Akun',
    body: 'Mulai dengan memilih sekolah Anda menggunakan kode tenant resmi, lalu masuk menggunakan NISN (Siswa) atau Username (Guru/Operator).',
    points: [
      'Data tiap sekolah terisolasi penuh (multi-tenant).',
      'Siswa dapat mengatur foto profil & mengubah password sendiri di menu Profil.',
      'Panel Guru & Operator menggunakan hidden sidebar bersih di pojok kiri atas (☰).',
    ],
  },
  {
    stepTag: 'Langkah 2 dari 4',
    icon: 'cloud-download-outline',
    title: 'Unduh Paket Online, Kerjakan Offline',
    body: 'Unduh paket soal ujian saat internet aktif. Setelah paket terverifikasi SHA-256, matikan Wi-Fi/Data dan aktifkan Mode Pesawat sebelum masuk ruang ujian.',
    points: [
      'Kunci jawaban tidak pernah tersimpan di perangkat siswa.',
      'Jawaban otomatis tersimpan ke SQLite setiap klik pilihan A–D.',
      'Tersedia kontrol ukuran huruf (A-/A+), Undo pilihan, dan tombol lompat ke soal kosong.',
    ],
  },
  {
    stepTag: 'Langkah 3 dari 4',
    icon: 'key-outline',
    title: 'Token Soal Mapel & AI Khusus Pengawas',
    body: 'Agar proses masuk ujian cepat dan ringan, siswa cukup memasukkan Token Soal dari Pengawas tanpa scan wajah. Verifikasi wajah AI on-device dilakukan khusus oleh Pengawas.',
    points: [
      'Setiap mata pelajaran memiliki Token Soal berbeda yang dibagikan Pengawas.',
      'AI deteksi wajah (Pixel Vision v3) berjalan 100% lokal di perangkat Pengawas.',
      'Layar ujian otomatis diblur jika terjadi pelanggaran dan dibuka dengan token Operator Sekolah.',
    ],
  },
  {
    stepTag: 'Langkah 4 dari 4',
    icon: 'cloud-upload-outline',
    title: 'Kirim Hasil di Tab Tugas & Tanda Terima',
    body: 'Setelah ujian selesai secara offline, aktifkan kembali koneksi internet lalu buka tab Tugas untuk mengirim jawaban dan mendapatkan Receipt Digital.',
    points: [
      'Daftar tugas dikelompokkan rapi: Belum Dikirim & Sudah Dikirim.',
      'Tersedia tombol Sync All 1-klik dan Copy Receipt.',
      'Operator Sekolah dapat membantu reset jawaban apabila diperlukan ujian ulang.',
    ],
  },
];

export default function OnboardingScreen() {
  const theme = useTheme();
  const { session, completeOnboarding } = useAuth();
  const [index, setIndex] = useState(0);
  const current = STEPS[index];
  const isLast = index === STEPS.length - 1;
  const isLoggedInReplay = Boolean(session);

  async function finishTutorial() {
    await completeOnboarding();
    if (isLoggedInReplay) {
      if (router.canGoBack()) {
        router.back();
      } else {
        router.replace('/');
      }
      return;
    }
    router.replace('/(auth)/select-school');
  }

  async function handleNext() {
    if (!isLast) {
      setIndex((i) => i + 1);
      return;
    }
    await finishTutorial();
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScreenBackground />
      <View style={styles.topRow}>
        <ThemedText type="smallBold" themeColor="primary">
          EduCBT • Tutorial Aplikasi
        </ThemedText>
        <Pressable onPress={finishTutorial} hitSlop={10}>
          <ThemedText type="smallBold" themeColor="textMuted">
            {isLoggedInReplay ? 'Tutup' : 'Lewati'}
          </ThemedText>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Card style={styles.card}>
          <View style={styles.headerMeta}>
            <View style={[styles.iconBox, { backgroundColor: theme.primarySoft }]}>
              <Ionicons name={current.icon} size={34} color={theme.primary} />
            </View>
            <StatusBadge label={current.stepTag} tone="info" />
          </View>

          <ThemedText type="title" style={styles.title}>
            {current.title}
          </ThemedText>
          <ThemedText type="default" themeColor="textSecondary" style={styles.body}>
            {current.body}
          </ThemedText>

          <View style={styles.pointList}>
            {current.points.map((pt) => (
              <View key={pt} style={styles.pointRow}>
                <Ionicons
                  name="checkmark-circle"
                  size={18}
                  color={theme.success}
                  style={styles.pointIcon}
                />
                <ThemedText type="small" themeColor="text" style={styles.pointText}>
                  {pt}
                </ThemedText>
              </View>
            ))}
          </View>
        </Card>

        <View style={styles.dots}>
          {STEPS.map((s, i) => (
            <Pressable
              key={s.title}
              onPress={() => setIndex(i)}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={`Buka langkah ${i + 1}`}
            >
              <View
                style={[
                  styles.dot,
                  {
                    width: i === index ? 26 : 8,
                    backgroundColor: i === index ? theme.primary : theme.inputBorder,
                  },
                ]}
              />
            </Pressable>
          ))}
        </View>
      </ScrollView>

      <View style={styles.footer}>
        {index > 0 && (
          <View style={styles.backWrap}>
            <GradientButton
              text="Kembali"
              variant="outline"
              onPress={() => setIndex((i) => i - 1)}
            />
          </View>
        )}
        <View style={styles.nextWrap}>
          <GradientButton
            text={
              isLast
                ? isLoggedInReplay
                  ? 'Selesai Tutorial'
                  : 'Mulai Pilih Sekolah'
                : 'Lanjut'
            }
            icon={isLast ? 'checkmark-done-outline' : 'arrow-forward'}
            onPress={handleNext}
          />
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 22,
    paddingTop: 12,
    paddingBottom: 8,
  },
  scroll: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 22,
    paddingVertical: 16,
  },
  card: {
    padding: 24,
  },
  headerMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  iconBox: {
    width: 64,
    height: 64,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { marginBottom: 10 },
  body: { marginBottom: 18 },
  pointList: { gap: 12 },
  pointRow: { flexDirection: 'row', alignItems: 'flex-start' },
  pointIcon: { marginTop: 2, marginRight: 10 },
  pointText: { flex: 1 },
  dots: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    marginTop: 22,
  },
  dot: { height: 8, borderRadius: 4 },
  footer: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 22,
    paddingBottom: 20,
    paddingTop: 8,
  },
  backWrap: { flex: 1 },
  nextWrap: { flex: 2 },
});
