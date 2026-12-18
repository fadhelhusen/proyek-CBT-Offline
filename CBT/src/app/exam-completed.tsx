import React, { useEffect, useState } from 'react';
import { ScrollView, StatusBar, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import type { Href } from 'expo-router';

import { GradientButton } from '@/components/GradientButton';
import { examLocalRepository } from '@/data/local/examLocalRepository';
import type { LocalExamRecord } from '@/types/cbt-exam';

export default function ExamCompletedScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [exam, setExam] = useState<LocalExamRecord | null>(null);

  useEffect(() => {
    if (id) {
      examLocalRepository.getLocalExam(id).then(setExam);
    }
  }, [id]);

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="dark-content" />
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.card}>
          <View style={styles.iconCircle}>
            <Ionicons name="checkmark-done" size={44} color="#16A34A" />
          </View>

          <Text style={styles.title}>Ujian Selesai!</Text>
          <Text style={styles.subtitle}>
            {exam ? `${exam.title} • ${exam.subject_name}` : 'Semua jawabanmu sudah tersimpan dengan aman'}
          </Text>

          <View style={styles.stepBox}>
            <Text style={styles.stepHeading}>Satu langkah lagi untuk mengirim jawabanmu:</Text>
            <Text style={styles.stepItem}>
              1. Matikan Mode Pesawat dan nyalakan kembali Wi-Fi atau data seluler.
            </Text>
            <Text style={styles.stepItem}>
              2. Buka menu Tugas lalu tekan &ldquo;Kirim Jawaban&rdquo;.
            </Text>
            <Text style={styles.stepItem}>
              3. Simpan nomor bukti pengiriman sebagai tanda jawabanmu sudah diterima.
            </Text>
          </View>

          <Text style={styles.privacyNote}>
            Hasil nilaimu akan diperiksa dan diumumkan langsung oleh guru atau sekolah.
          </Text>

          <View style={{ width: '100%', marginTop: 22 }}>
            <GradientButton
              text="Kirim Jawaban di Menu Tugas"
              onPress={() => router.replace('/tugas' as Href)}
            />
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F3F7FF' },
  scroll: { flexGrow: 1, justifyContent: 'center', padding: 22 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 28,
    padding: 26,
    alignItems: 'center',
    shadowColor: '#0D1F47',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.07,
    shadowRadius: 18,
    elevation: 5,
  },
  iconCircle: {
    width: 82,
    height: 82,
    borderRadius: 41,
    backgroundColor: '#E8FBEF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  title: { fontSize: 23, fontWeight: '800', color: '#0F172A', textAlign: 'center' },
  subtitle: { fontSize: 14, color: '#64748B', textAlign: 'center', marginTop: 6 },
  stepBox: {
    width: '100%',
    backgroundColor: '#F8FBFF',
    borderRadius: 18,
    padding: 16,
    marginTop: 20,
    borderWidth: 1,
    borderColor: '#E2EEFF',
    gap: 8,
  },
  stepHeading: { fontSize: 13, fontWeight: '700', color: '#0F6BFF', marginBottom: 2 },
  stepItem: { fontSize: 13, color: '#334155', lineHeight: 19 },
  privacyNote: {
    fontSize: 11,
    color: '#94A3B8',
    textAlign: 'center',
    marginTop: 14,
    lineHeight: 17,
  },
});
