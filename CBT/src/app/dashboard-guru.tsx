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
import { examEngineService } from '@/services/examEngineService';
import { faceAiService } from '@/services/faceAiService';
import { formatFriendlyError } from '@/utils/friendlyError';
import { QrTokenDisplayModal } from '@/components/QrTokenModal';
import AppCard from '@/components/atoms/AppCard';
import AppText from '@/components/atoms/AppText';
import {
  COLORS,
  DashboardHeader,
  ListRow,
  SectionTitle,
  StatCard,
  StatGrid,
} from '@/components/DashboardParts';
import type { ExamCatalogItem } from '@/types/cbt-exam';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

const STATUS_LABEL: Record<ExamCatalogItem['status'], string> = {
  berlangsung: 'Berlangsung',
  terjadwal: 'Terjadwal',
  selesai: 'Selesai',
};

const STATUS_COLOR: Record<ExamCatalogItem['status'], string> = {
  berlangsung: COLORS.green,
  terjadwal: COLORS.amber,
  selesai: COLORS.muted,
};

function GuruActionTile({
  icon,
  label,
  sub,
  highlight,
  onPress,
}: {
  icon: IconName;
  label: string;
  sub?: string;
  highlight?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={styles.actionWrap} accessibilityRole="button">
      <AppCard style={styles.actionCard} padding={14} radius={18}>
        <View style={[styles.actionIcon, highlight && { backgroundColor: COLORS.primary }]}>
          <Ionicons name={icon} size={20} color={highlight ? '#FFFFFF' : COLORS.primary} />
        </View>
        <AppText variant="semibold" size={13} color={COLORS.text} style={{ marginTop: 10 }}>
          {label}
        </AppText>
        {sub ? (
          <AppText variant="regular" size={11} color={COLORS.muted} style={{ marginTop: 2 }}>
            {sub}
          </AppText>
        ) : null}
      </AppCard>
    </Pressable>
  );
}

export default function DashboardGuru() {
  const { user, logout } = useAuth();
  const [daftar, setDaftar] = useState<ExamCatalogItem[]>([]);
  const [bankCount, setBankCount] = useState(0);
  const [resultCount, setResultCount] = useState(0);
  const [violationCount, setViolationCount] = useState(0);
  const [faceVerified, setFaceVerified] = useState(false);
  const [memuat, setMemuat] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [qrExam, setQrExam] = useState<ExamCatalogItem | null>(null);
  const [rotating, setRotating] = useState(false);

  const loadData = useCallback(async () => {
    if (!user) return;
    setErrorMsg('');
    try {
      const guruMapel = user.mapel?.trim() || '';
      const hasMapel = Boolean(guruMapel);
      const [exams, bank, results, violations, faceStat] = await Promise.all([
        hasMapel
          ? examEngineService.listExamCatalog({ guruId: user.id, mapel: guruMapel })
          : Promise.resolve([] as ExamCatalogItem[]),
        hasMapel
          ? examEngineService.listBankSoal({ guruId: user.id, mapel: guruMapel })
          : Promise.resolve([]),
        examEngineService.listExamResults(),
        examEngineService.listViolationAudit(),
        faceAiService.getProctorVerificationStatus(user.id),
      ]);
      setDaftar(exams);
      setBankCount(bank.length);
      setResultCount(results.length);
      setViolationCount(violations.length);
      setFaceVerified(faceStat.verified);
    } catch (e) {
      setErrorMsg(formatFriendlyError(e, 'Sebagian data gagal dimuat. Tarik layar ke bawah untuk mencoba lagi.'));
    } finally {
      setMemuat(false);
    }
  }, [user]);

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

  const handleRotateQr = async () => {
    if (!qrExam) return;
    setRotating(true);
    try {
      const res = await examEngineService.setExamAccessToken({ examId: qrExam.id });
      setQrExam({
        ...qrExam,
        accessTokenPlain: res.plainToken,
        accessTokenHash: res.tokenHash,
        accessTokenHint: res.tokenHint,
      });
      await loadData();
    } catch (e) {
      setErrorMsg(formatFriendlyError(e, 'Gagal memperbarui kode masuk ujian.'));
    } finally {
      setRotating(false);
    }
  };

  const aktif = daftar.filter((u) => u.status === 'berlangsung').length;

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[COLORS.primary]} />}
      >
        <DashboardHeader
          name={user?.nama ?? 'Guru'}
          roleLabel="Guru / Pengawas"
          subtitle={user?.mapel ? `Pengampu ${user.mapel}` : 'Pengawas Ruang Ujian'}
          onProfile={() => router.push('/profile' as Href)}
          onLogout={() => {
            logout();
            router.replace('/login' as Href);
          }}
        />

        {errorMsg ? (
          <View style={styles.errBox}>
            <Ionicons name="alert-circle" size={16} color="#DC2626" />
            <Text style={styles.errText}>{errorMsg}</Text>
          </View>
        ) : null}

        {/* Banner Status Verifikasi Wajah Pengawas (AI On-Device) */}
        <Pressable
          onPress={() => router.push('/verifikasi-wajah' as Href)}
          style={[
            styles.faceBanner,
            { backgroundColor: faceVerified ? '#E8FBEF' : '#EFF6FF', borderColor: faceVerified ? '#BBF7D0' : '#BFDBFE' },
          ]}
        >
          <View
            style={[
              styles.faceIconBox,
              { backgroundColor: faceVerified ? '#16A34A' : '#0F6BFF' },
            ]}
          >
            <Ionicons name="scan-outline" size={20} color="#FFFFFF" />
          </View>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={styles.faceBannerTitle}>
              {faceVerified ? 'Wajah Pengawas Terverifikasi' : 'Verifikasi Wajah Pengawas'}
            </Text>
            <Text style={styles.faceBannerSub}>
              {faceVerified
                ? 'Kamu sudah bisa membuat kode pembuka ujian 6 angka hari ini.'
                : 'Verifikasi wajahmu dulu agar bisa membuat kode pembuka ujian untuk siswa.'}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color="#64748B" />
        </Pressable>

        <StatGrid>
          <StatCard label="Total Ujian" value={daftar.length} />
          <StatCard label="Ujian Aktif" value={aktif} color={COLORS.green} />
          <StatCard label="Bank Soal" value={bankCount} color="#8B5CF6" />
          <StatCard label="Hasil Masuk" value={resultCount} color={COLORS.amber} />
        </StatGrid>

        <SectionTitle>Menu Guru & Pengawas</SectionTitle>
        <View style={styles.actions}>
          <GuruActionTile
            icon="qr-code-outline"
            label="Ujian & Kode QR"
            sub={user?.mapel ? `Atur ujian ${user.mapel}` : '6 kode + QR untuk siswa'}
            highlight
            onPress={() => router.push('/kelola-ujian-guru' as Href)}
          />
          <GuruActionTile
            icon="scan-circle-outline"
            label="Verifikasi Wajah"
            sub={faceVerified ? 'Sudah terverifikasi' : 'Cek identitas pengawas'}
            highlight={!faceVerified}
            onPress={() => router.push('/verifikasi-wajah' as Href)}
          />
          <GuruActionTile
            icon="clipboard-outline"
            label="Portal Input Soal"
            sub={
              user?.mapel
                ? `${bankCount} soal • Mapel ${user.mapel}`
                : 'Atur mapel lewat Admin'
            }
            onPress={() => router.push('/bank-soal' as Href)}
          />
          <GuruActionTile
            icon="key-outline"
            label="Pengawasan Ujian"
            sub={`${violationCount} catatan • Kode 6 angka`}
            onPress={() => router.push('/pengawasan' as Href)}
          />
          <GuruActionTile
            icon="bar-chart-outline"
            label="Rekap Nilai"
            sub={`${resultCount} siswa selesai`}
            onPress={() => router.push('/rekap-nilai' as Href)}
          />
        </View>

        <SectionTitle>Ujian Saya (Ketuk untuk Kode & QR)</SectionTitle>
        {memuat ? (
          <ActivityIndicator size="large" color={COLORS.primary} style={{ marginVertical: 20 }} />
        ) : daftar.length === 0 ? (
          <AppText variant="regular" size={13} color={COLORS.muted}>
            Belum ada ujian yang ditugaskan.
          </AppText>
        ) : (
          daftar.map((u) => (
            <ListRow
              key={u.id}
              title={u.judul}
              subtitle={`Kelas ${u.kelas} • Kode Masuk: ${u.accessTokenPlain ?? u.accessTokenHint ?? '-'}`}
              right={STATUS_LABEL[u.status]}
              rightColor={STATUS_COLOR[u.status]}
              onPress={() => setQrExam(u)}
            />
          ))
        )}
      </ScrollView>

      {qrExam ? (
        <QrTokenDisplayModal
          visible={Boolean(qrExam)}
          examId={qrExam.id}
          examTitle={qrExam.judul}
          subjectName={`${qrExam.mapel} • Kelas ${qrExam.kelas}`}
          token={qrExam.accessTokenPlain ?? 'KL7H55'}
          onClose={() => setQrExam(null)}
          onRotate={handleRotateQr}
          rotating={rotating}
        />
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: 22, paddingBottom: 112 },
  errBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FEE2E2',
    borderRadius: 14,
    padding: 12,
    marginBottom: 14,
  },
  errText: { flex: 1, fontSize: 12, fontWeight: '600', color: '#DC2626' },
  faceBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 20,
    borderWidth: 1,
    marginBottom: 16,
  },
  faceIconBox: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  faceBannerTitle: { fontSize: 13, fontWeight: '700', color: '#0F172A' },
  faceBannerSub: { fontSize: 11, color: '#475569', marginTop: 2, lineHeight: 16 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  actionWrap: { flexBasis: '47%', flexGrow: 1 },
  actionCard: { minHeight: 96 },
  actionIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: COLORS.soft,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
