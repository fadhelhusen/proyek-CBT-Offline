import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import { router, useFocusEffect } from 'expo-router';
import type { Href } from 'expo-router';

import { useAuth } from '@/context/auth-context';
import { examLocalRepository } from '@/data/local/examLocalRepository';
import { examEngineService } from '@/services/examEngineService';
import type { ExamCatalogItem, LocalAttemptRecord, LocalExamRecord } from '@/types/cbt-exam';

const C = {
  ink: '#0F172A',
  muted: '#64748B',
  soft: '#94A3B8',
  blue: '#0F6BFF',
  blueTint: '#EAF2FF',
  green: '#16A34A',
  greenTint: '#E8FBEF',
  amber: '#D97706',
  amberTint: '#FEF3C7',
  red: '#DC2626',
  redTint: '#FEE2E2',
  card: 'rgba(255,255,255,0.95)',
  cardBorder: 'rgba(255,255,255,0.98)',
};

const Background = () => (
  <Svg
    style={StyleSheet.absoluteFill}
    width="100%"
    height="100%"
    viewBox="0 0 390 844"
    preserveAspectRatio="xMidYMid slice"
    pointerEvents="none"
  >
    <Defs>
      <LinearGradient id="bg" x1="0" y1="0" x2="390" y2="0" gradientUnits="userSpaceOnUse">
        <Stop offset="0" stopColor="#F8FBFF" />
        <Stop offset="1" stopColor="#EAF2FF" />
      </LinearGradient>
      <RadialGradient id="glowA" cx="30" cy="50" r="140" gradientUnits="userSpaceOnUse">
        <Stop offset="0.75" stopColor="#60A5FA" stopOpacity={0.2} />
        <Stop offset="1" stopColor="#60A5FA" stopOpacity={0} />
      </RadialGradient>
      <RadialGradient id="glowB" cx="340" cy="170" r="110" gradientUnits="userSpaceOnUse">
        <Stop offset="0.75" stopColor="#67E8F9" stopOpacity={0.16} />
        <Stop offset="1" stopColor="#67E8F9" stopOpacity={0} />
      </RadialGradient>
    </Defs>
    <Rect width="390" height="844" fill="url(#bg)" />
    <Circle cx="30" cy="50" r="140" fill="url(#glowA)" />
    <Circle cx="340" cy="170" r="110" fill="url(#glowB)" />
  </Svg>
);

const SearchIcon = () => (
  <Svg width={22} height={22} viewBox="49 156 20 20" fill="none">
    <Path
      d="M63 164C63 167.314 60.3137 170 57 170C53.6863 170 51 167.314 51 164C51 160.686 53.6863 158 57 158C60.3137 158 63 160.686 63 164Z"
      stroke={C.soft}
      strokeWidth={2}
    />
    <Path d="M62 169L67 174" stroke={C.soft} strokeWidth={2} strokeLinecap="round" />
  </Svg>
);

const DocIcon = () => (
  <Svg width={22} height={22} viewBox="63 268 22 22" fill="none">
    <Path
      d="M70 270.5H78C79.6569 270.5 81 271.843 81 273.5V284.5C81 286.157 79.6569 287.5 78 287.5H70C68.3431 287.5 67 286.157 67 284.5V273.5C67 271.843 68.3431 270.5 70 270.5Z"
      stroke={C.blue}
      strokeWidth={2}
    />
    <Path
      d="M70.5 275H77.5M70.5 279H77.5M70.5 283H74.5"
      stroke={C.blue}
      strokeWidth={2}
      strokeLinecap="round"
    />
  </Svg>
);

export default function UjianList() {
  const { user } = useAuth();
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [exams, setExams] = useState<ExamCatalogItem[]>([]);
  const [localMap, setLocalMap] = useState<Record<string, LocalExamRecord>>({});
  const [attemptMap, setAttemptMap] = useState<Record<string, LocalAttemptRecord>>({});

  const loadData = useCallback(async () => {
    try {
      await examEngineService.syncPendingResetsForStudent(user?.id);
      const [catalog, localList, attempts] = await Promise.all([
        examEngineService.listExamCatalog({ kelas: user?.kelas }),
        examLocalRepository.listLocalExams(),
        examLocalRepository.listAllAttempts(),
      ]);
      const lMap: Record<string, LocalExamRecord> = {};
      for (const l of localList) lMap[l.exam_id] = l;
      const aMap: Record<string, LocalAttemptRecord> = {};
      for (const a of attempts) aMap[a.exam_id] = a;
      setExams(catalog);
      setLocalMap(lMap);
      setAttemptMap(aMap);
    } finally {
      setLoading(false);
    }
  }, [user?.id, user?.kelas]);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData]),
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return exams;
    return exams.filter(
      (e) =>
        e.judul.toLowerCase().includes(q) ||
        e.mapel.toLowerCase().includes(q) ||
        e.kelas.toLowerCase().includes(q),
    );
  }, [exams, query]);

  const getBadge = (exam: ExamCatalogItem) => {
    const att = attemptMap[exam.id];
    const loc = localMap[exam.id];
    if (att?.status === 'SUSPENDED') {
      return { label: 'Dijeda', bg: C.redTint, fg: C.red };
    }
    if (att?.status === 'IN_PROGRESS') {
      return { label: 'Lanjut', bg: C.amberTint, fg: C.amber };
    }
    if (
      att?.status === 'COMPLETED_LOCAL' ||
      att?.status === 'EVALUATED' ||
      att?.sync_status === 'SENT'
    ) {
      return { label: 'Selesai', bg: C.greenTint, fg: C.green };
    }
    if (loc?.downloaded_at) {
      return { label: 'Siap', bg: C.greenTint, fg: C.green };
    }
    return { label: 'Siapkan', bg: C.blueTint, fg: C.blue };
  };

  const handleOpen = (exam: ExamCatalogItem) => {
    const att = attemptMap[exam.id];
    if (att && (att.status === 'IN_PROGRESS' || att.status === 'SUSPENDED')) {
      router.push({ pathname: '/exam-room', params: { id: exam.id } } as unknown as Href);
      return;
    }
    const loc = localMap[exam.id];
    router.push({
      pathname: '/detail-ujian',
      params: { id: exam.id, status: loc?.downloaded_at ? 'siap' : 'download' },
    } as unknown as Href);
  };

  return (
    <View style={styles.root}>
      <StatusBar barStyle="dark-content" />
      <Background />

      <SafeAreaView style={styles.safe}>
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[C.blue]} />}
        >
          <Text style={styles.title}>Daftar Ujian</Text>
          <Text style={styles.subtitle}>Pilih mata pelajaran untuk menyiapkan soal dan mulai ujian</Text>

          <View style={styles.search}>
            <SearchIcon />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Cari mata pelajaran atau judul ujian"
              placeholderTextColor={C.soft}
              style={styles.searchInput}
              returnKeyType="search"
            />
          </View>

          {loading ? (
            <ActivityIndicator size="large" color={C.blue} style={{ marginTop: 36 }} />
          ) : filtered.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>Tidak ada ujian ditemukan</Text>
              <Text style={styles.emptyDesc}>
                Coba ubah kata kunci pencarian atau tarik ke bawah untuk memuat ulang.
              </Text>
            </View>
          ) : (
            <View style={styles.list}>
              {filtered.map((item) => {
                const badge = getBadge(item);
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => handleOpen(item)}
                    style={({ pressed }) => [styles.card, pressed && { opacity: 0.88 }]}
                  >
                    <View style={styles.cardIcon}>
                      <DocIcon />
                    </View>
                    <View style={styles.cardBody}>
                      <Text style={styles.cardTitle} numberOfLines={1}>
                        {item.judul}
                      </Text>
                      <Text style={styles.cardMeta}>
                        {item.mapel} • {item.jumlahSoal} soal • {item.durasiMenit} menit
                      </Text>
                    </View>
                    <View style={[styles.badge, { backgroundColor: badge.bg }]}>
                      <Text style={[styles.badgeText, { color: badge.fg }]}>{badge.label}</Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const shadow = {
  shadowColor: '#0D1F47',
  shadowOffset: { width: 0, height: 10 },
  shadowOpacity: 0.08,
  shadowRadius: 14,
  elevation: 4,
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F8FBFF' },
  safe: {
    flex: 1,
    paddingTop: Platform.OS === 'android' ? 4 : 0,
  },
  scroll: { paddingHorizontal: 22, paddingTop: 18, paddingBottom: 112 },
  title: { fontSize: 30, fontWeight: '800', color: C.ink, letterSpacing: -0.3 },
  subtitle: { fontSize: 14, color: C.muted, marginTop: 6 },
  search: {
    marginTop: 22,
    height: 56,
    borderRadius: 20,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.card,
    ...shadow,
  },
  searchInput: { flex: 1, marginLeft: 12, fontSize: 15, color: C.ink, paddingVertical: 0 },
  list: { marginTop: 22, gap: 14 },
  card: {
    minHeight: 96,
    borderRadius: 24,
    paddingHorizontal: 18,
    paddingVertical: 16,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.cardBorder,
    ...shadow,
  },
  cardIcon: {
    width: 48,
    height: 48,
    borderRadius: 18,
    backgroundColor: C.blueTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBody: { flex: 1, marginLeft: 14, marginRight: 10 },
  cardTitle: { fontSize: 17, fontWeight: '700', color: C.ink },
  cardMeta: { fontSize: 13, color: C.muted, marginTop: 4 },
  badge: {
    paddingHorizontal: 14,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontSize: 12, fontWeight: '700' },
  emptyCard: {
    marginTop: 28,
    backgroundColor: C.card,
    borderRadius: 22,
    padding: 24,
    alignItems: 'center',
    ...shadow,
  },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: C.ink },
  emptyDesc: { fontSize: 13, color: C.muted, textAlign: 'center', marginTop: 6 },
});
