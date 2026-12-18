import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import type { Href } from 'expo-router';

import { useAuth } from '@/context/auth-context';
import { VALID_KELAS } from '@/constants/kelas';
import {
  deriveDailyStudentUnlockToken,
  getLocalDateKey,
} from '@/domain/rules/proctorToken';
import { examEngineService } from '@/services/examEngineService';
import { COLORS } from '@/components/DashboardParts';
import { copyOrShareText } from '@/utils/clipboard';
import { formatFriendlyError } from '@/utils/friendlyError';

interface StudentItem {
  id: string;
  username: string;
  nama: string;
  kelas: string;
}

function formatCodeSpaced(code: string): string {
  return code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : code;
}

function formatTodayIndo(): string {
  try {
    return new Date().toLocaleDateString('id-ID', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  } catch {
    return getLocalDateKey();
  }
}

export default function TokenKunciAdminScreen() {
  const { user, initializing } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [students, setStudents] = useState<StudentItem[]>([]);
  const [search, setSearch] = useState('');
  const [kelasFilter, setKelasFilter] = useState<'ALL' | '7' | '8' | '9'>('ALL');
  const [notice, setNotice] = useState('');
  const [errMsg, setErrMsg] = useState('');

  const todayKey = getLocalDateKey();
  const todayLabel = formatTodayIndo();

  const loadData = useCallback(async () => {
    setErrMsg('');
    try {
      const list = await examEngineService.listStudentsForUnlockKeys();
      setStudents(list);
    } catch (e) {
      setErrMsg(formatFriendlyError(e, 'Gagal memuat daftar peserta ujian.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (isAdmin) loadData();
    }, [isAdmin, loadData]),
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  };

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      if (kelasFilter !== 'ALL' && s.kelas.trim() !== kelasFilter) return false;
      if (!q) return true;
      return (
        s.nama.toLowerCase().includes(q) ||
        s.username.toLowerCase().includes(q) ||
        s.kelas.toLowerCase().includes(q)
      );
    });
  }, [students, search, kelasFilter]);

  const manualName = search.trim();
  const manualCode = manualName ? deriveDailyStudentUnlockToken(manualName, todayKey) : '';

  const handleCopy = async (nama: string, code: string) => {
    try {
      const mode = await copyOrShareText(code, `Kode Pembuka ${nama}`);
      setNotice(
        mode === 'copied'
          ? `Kode ${code} untuk ${nama} disalin.`
          : `Kode ${code} untuk ${nama} siap dibagikan.`,
      );
    } catch {
      setErrMsg('Belum bisa menyalin kode.');
    }
  };

  if (initializing) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}>
          <ActivityIndicator color={COLORS.primary} />
        </View>
      </SafeAreaView>
    );
  }

  if (!isAdmin) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}>
          <Text style={styles.muted}>Halaman ini khusus akun Admin.</Text>
          <Pressable onPress={() => router.replace('/login' as Href)} style={{ marginTop: 14 }}>
            <Text style={styles.back}>Login ulang</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[COLORS.primary]} />
        }
      >
        <Pressable
          onPress={() => router.navigate('/dashboard-admin' as Href)}
          hitSlop={10}
          style={styles.backRow}
        >
          <Ionicons name="arrow-back" size={20} color={COLORS.text} />
          <Text style={styles.back}>Kembali</Text>
        </Pressable>

        <Text style={styles.title}>Kode Pembuka Harian</Text>
        <Text style={styles.subtitle}>
          Kode unik 6 angka sesuai nama peserta. Bisa dipakai berulang sepanjang hari ini dan otomatis berganti setiap 24 jam.
        </Text>

        {/* Info Reset 24 Jam */}
        <View style={styles.dateCard}>
          <View style={styles.dateIcon}>
            <Ionicons name="time-outline" size={20} color={COLORS.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.dateTitle}>{todayLabel}</Text>
            <Text style={styles.dateSub}>
              Berlaku 24 jam hari ini • Otomatis ganti kode baru besok pukul 00:00
            </Text>
          </View>
        </View>

        {/* Cari / Cek Cepat Nama Peserta */}
        <View style={styles.searchBox}>
          <Ionicons name="search-outline" size={17} color={COLORS.muted} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Cari atau ketik nama peserta ujian..."
            placeholderTextColor="#94A3B8"
            style={styles.searchInput}
          />
          {!!search && (
            <Pressable onPress={() => setSearch('')} hitSlop={8}>
              <Ionicons name="close-circle" size={17} color="#94A3B8" />
            </Pressable>
          )}
        </View>

        {/* Pratinjau Instan jika nama diketik manual (bisa dipakai walau offline/belum masuk daftar) */}
        {manualName.length >= 2 && filteredStudents.length === 0 ? (
          <View style={styles.instantCard}>
            <View style={{ flex: 1 }}>
              <Text style={styles.instantLabel}>KODE HARI INI UNTUK NAMA TERKETIK</Text>
              <Text style={styles.instantName}>{manualName.toUpperCase()}</Text>
              <Text style={styles.instantCode}>{formatCodeSpaced(manualCode)}</Text>
            </View>
            <Pressable
              onPress={() => handleCopy(manualName.toUpperCase(), manualCode)}
              style={styles.copySolidBtn}
            >
              <Ionicons name="copy-outline" size={15} color="#FFFFFF" />
              <Text style={styles.copySolidText}>Salin</Text>
            </Pressable>
          </View>
        ) : null}

        {/* Filter Kelas (7, 8, 9) */}
        <View style={styles.filterRow}>
          {(['ALL', ...VALID_KELAS] as const).map((k) => {
            const active = kelasFilter === k;
            return (
              <Pressable
                key={k}
                onPress={() => setKelasFilter(k)}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {k === 'ALL' ? `Semua (${students.length})` : `Kelas ${k}`}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {notice ? (
          <View style={styles.noticeBox}>
            <Ionicons name="checkmark-circle" size={15} color={COLORS.green} />
            <Text style={styles.noticeText}>{notice}</Text>
            <Pressable onPress={() => setNotice('')} hitSlop={8}>
              <Ionicons name="close" size={15} color={COLORS.green} />
            </Pressable>
          </View>
        ) : null}

        {errMsg ? (
          <View style={styles.errBox}>
            <Ionicons name="alert-circle" size={15} color={COLORS.red} />
            <Text style={styles.errText}>{errMsg}</Text>
          </View>
        ) : null}

        {/* Daftar Ringkas Kode Pembuka per Peserta */}
        <View style={styles.listCard}>
          {loading ? (
            <ActivityIndicator color={COLORS.primary} style={{ marginVertical: 24 }} />
          ) : filteredStudents.length === 0 ? (
            <View style={styles.emptyBox}>
              <Ionicons name="people-outline" size={28} color="#94A3B8" />
              <Text style={styles.emptyText}>
                {manualName
                  ? 'Tidak ditemukan di daftar tersimpan, gunakan kode instan di atas.'
                  : 'Belum ada peserta di kelas ini.'}
              </Text>
            </View>
          ) : (
            filteredStudents.map((s, idx) => {
              const code = deriveDailyStudentUnlockToken(s.nama, todayKey);
              const isLast = idx === filteredStudents.length - 1;
              return (
                <View key={s.id} style={[styles.row, !isLast && styles.rowBorder]}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.studentName} numberOfLines={1}>
                      {s.nama}
                    </Text>
                    <Text style={styles.studentMeta} numberOfLines={1}>
                      {s.username} • Kelas {s.kelas || '-'}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => handleCopy(s.nama, code)}
                    style={styles.codePill}
                    accessibilityLabel={`Salin kode ${s.nama}`}
                  >
                    <Text style={styles.codePillText}>{formatCodeSpaced(code)}</Text>
                    <Ionicons name="copy-outline" size={14} color={COLORS.primary} />
                  </Pressable>
                </View>
              );
            })
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  scroll: { padding: 20, paddingBottom: 48 },
  backRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 12 },
  back: { fontSize: 14, fontWeight: '700', color: COLORS.text },
  muted: { fontSize: 13, color: COLORS.muted },
  title: { fontSize: 24, fontWeight: '800', color: COLORS.text },
  subtitle: { fontSize: 12, color: COLORS.muted, marginTop: 4, marginBottom: 14, lineHeight: 18 },
  dateCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    borderRadius: 16,
    padding: 13,
    marginBottom: 12,
  },
  dateIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateTitle: { fontSize: 13, fontWeight: '800', color: '#1E3A8A' },
  dateSub: { fontSize: 11, color: '#1D4ED8', marginTop: 2, lineHeight: 16 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderRadius: 13,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 12,
    height: 44,
    marginBottom: 10,
  },
  searchInput: { flex: 1, fontSize: 13, color: COLORS.text },
  instantCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#86EFAC',
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
  },
  instantLabel: { fontSize: 10, fontWeight: '800', color: '#15803D', letterSpacing: 0.6 },
  instantName: { fontSize: 13, fontWeight: '700', color: COLORS.text, marginTop: 2 },
  instantCode: { fontSize: 24, fontWeight: '900', color: '#15803D', letterSpacing: 3, marginTop: 4 },
  copySolidBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.green,
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 11,
  },
  copySolidText: { fontSize: 12, fontWeight: '700', color: '#FFFFFF' },
  filterRow: { flexDirection: 'row', gap: 8, marginBottom: 12, flexWrap: 'wrap' },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  chipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  chipText: { fontSize: 12, fontWeight: '600', color: '#475569' },
  chipTextActive: { color: '#FFFFFF', fontWeight: '700' },
  noticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#E8FBEF',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 10,
  },
  noticeText: { flex: 1, fontSize: 12, fontWeight: '700', color: '#15803D' },
  errBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FEE2E2',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 10,
  },
  errText: { flex: 1, fontSize: 12, fontWeight: '600', color: COLORS.red },
  listCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  studentName: { fontSize: 13, fontWeight: '700', color: COLORS.text },
  studentMeta: { fontSize: 11, color: COLORS.muted, marginTop: 2 },
  codePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 11,
  },
  codePillText: { fontSize: 14, fontWeight: '800', color: COLORS.primary, letterSpacing: 1.5 },
  emptyBox: { padding: 26, alignItems: 'center', gap: 8 },
  emptyText: { fontSize: 12, color: COLORS.muted, textAlign: 'center' },
});
