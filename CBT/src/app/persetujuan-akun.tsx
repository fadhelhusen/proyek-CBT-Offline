import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import type { Href } from 'expo-router';

import { useAuth } from '@/context/auth-context';
import {
  googleRegistrationService,
  type GoogleRegistrationRequest,
} from '@/services/googleRegistrationService';
import { COLORS } from '@/components/DashboardParts';

export default function PersetujuanAkunScreen() {
  const { user, initializing } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [items, setItems] = useState<GoogleRegistrationRequest[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  const loadData = useCallback(async () => {
    try {
      setItems(await googleRegistrationService.listAllRequests());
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

  const handleApprove = async (req: GoogleRegistrationRequest) => {
    setBusyId(req.id);
    setNotice(null);
    try {
      await googleRegistrationService.approveRequest(req);
      setNotice({ tone: 'ok', text: `Akun ${req.nama} sudah aktif dan bisa langsung masuk.` });
      await loadData();
    } catch (e) {
      setNotice({
        tone: 'err',
        text: e instanceof Error ? e.message : 'Gagal menyetujui akun.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (req: GoogleRegistrationRequest) => {
    setBusyId(req.id);
    setNotice(null);
    try {
      await googleRegistrationService.rejectRequest(req, 'Data belum sesuai dengan data sekolah.');
      setNotice({ tone: 'ok', text: `Pengajuan ${req.nama} telah ditolak.` });
      await loadData();
    } catch (e) {
      setNotice({
        tone: 'err',
        text: e instanceof Error ? e.message : 'Gagal menolak pengajuan.',
      });
    } finally {
      setBusyId(null);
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
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[COLORS.primary]} />}
      >
        <Pressable
          onPress={() => router.replace('/dashboard-admin' as Href)}
          hitSlop={10}
          style={{ marginBottom: 14 }}
        >
          <Text style={styles.back}>‹ Kembali ke Dashboard Admin</Text>
        </Pressable>

        <Text style={styles.title}>Persetujuan Akun Siswa</Text>
        <Text style={styles.subtitle}>
          Periksa dan setujui pendaftaran siswa baru. Akun Guru & Admin dibuat langsung di menu Kelola Akun.
        </Text>

        {notice ? (
          <View
            style={[
              styles.noticeBox,
              { backgroundColor: notice.tone === 'ok' ? '#E8FBEF' : '#FEE2E2' },
            ]}
          >
            <Text
              style={[
                styles.noticeText,
                { color: notice.tone === 'ok' ? '#16A34A' : '#DC2626' },
              ]}
            >
              {notice.text}
            </Text>
          </View>
        ) : null}

        {loading ? (
          <ActivityIndicator size="large" color={COLORS.primary} style={{ marginTop: 32 }} />
        ) : items.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons name="checkmark-done-circle-outline" size={38} color="#94A3B8" />
            <Text style={styles.emptyTitle}>Belum ada pengajuan pendaftaran</Text>
            <Text style={styles.emptyDesc}>
              Pengajuan pendaftaran dari akun Google baru akan muncul di sini.
            </Text>
          </View>
        ) : (
          items.map((req) => {
            const isPending = req.status === 'pending';
            const badgeBg =
              req.status === 'approved'
                ? '#E8FBEF'
                : req.status === 'rejected'
                  ? '#FEE2E2'
                  : '#FEF3C7';
            const badgeFg =
              req.status === 'approved'
                ? '#16A34A'
                : req.status === 'rejected'
                  ? '#DC2626'
                  : '#D97706';

            return (
              <View key={req.id} style={styles.card}>
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.name}>{req.nama}</Text>
                    <Text style={styles.email}>{req.google_email}</Text>
                  </View>
                  <View style={[styles.badge, { backgroundColor: badgeBg }]}>
                    <Text style={[styles.badgeText, { color: badgeFg }]}>
                      {req.status === 'approved'
                        ? 'Disetujui'
                        : req.status === 'rejected'
                          ? 'Ditolak'
                          : 'Menunggu'}
                    </Text>
                  </View>
                </View>

                <Text style={styles.meta}>
                  Peran: {req.role === 'siswa' ? 'Siswa' : req.role === 'guru' ? 'Guru' : 'Admin'} • NISN / ID: {req.username}
                  {req.kelas ? ` • Kelas ${req.kelas}` : ''}
                  {req.mapel ? ` • Mapel ${req.mapel}` : ''}
                </Text>
                {req.notes ? <Text style={styles.notes}>Catatan: {req.notes}</Text> : null}

                {isPending ? (
                  <View style={styles.btnRow}>
                    <Pressable
                      onPress={() => handleApprove(req)}
                      disabled={busyId === req.id}
                      style={[styles.approveBtn, busyId === req.id && { opacity: 0.6 }]}
                    >
                      <Ionicons name="checkmark" size={16} color="#FFFFFF" />
                      <Text style={styles.approveText}>Setujui</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => handleReject(req)}
                      disabled={busyId === req.id}
                      style={styles.rejectBtn}
                    >
                      <Ionicons name="close" size={16} color="#DC2626" />
                      <Text style={styles.rejectText}>Tolak</Text>
                    </Pressable>
                  </View>
                ) : null}
              </View>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  scroll: { padding: 22, paddingBottom: 48 },
  back: { fontSize: 15, fontWeight: '600', color: COLORS.primary },
  muted: { fontSize: 13, color: COLORS.muted },
  title: { fontSize: 26, fontWeight: '800', color: COLORS.text },
  subtitle: { fontSize: 13, color: COLORS.muted, marginTop: 4, marginBottom: 18 },
  noticeBox: { padding: 12, borderRadius: 14, marginBottom: 14 },
  noticeText: { fontSize: 12, fontWeight: '700' },
  emptyCard: { backgroundColor: '#FFFFFF', borderRadius: 22, padding: 28, alignItems: 'center' },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: COLORS.text, marginTop: 10 },
  emptyDesc: { fontSize: 13, color: COLORS.muted, textAlign: 'center', marginTop: 6 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    marginBottom: 12,
    shadowColor: '#0D1F47',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.05,
    shadowRadius: 12,
    elevation: 2,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 },
  name: { fontSize: 16, fontWeight: '700', color: COLORS.text },
  email: { fontSize: 12, color: COLORS.primary, marginTop: 2 },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  badgeText: { fontSize: 11, fontWeight: '700' },
  meta: { fontSize: 12, color: '#475569', marginTop: 8 },
  notes: { fontSize: 12, color: '#64748B', marginTop: 4, fontStyle: 'italic' },
  btnRow: { flexDirection: 'row', gap: 10, marginTop: 14 },
  approveBtn: {
    flex: 1,
    height: 42,
    borderRadius: 12,
    backgroundColor: '#16A34A',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  approveText: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
  rejectBtn: {
    height: 42,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: '#FEE2E2',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  rejectText: { fontSize: 13, fontWeight: '700', color: '#DC2626' },
});
