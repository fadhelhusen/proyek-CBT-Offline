import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import type { Href } from 'expo-router';
import { useAuth } from '@/context/auth-context';
import { adminListAkun, ringkasanAdmin, ujianTerbaru } from '@/services/api';
import { googleRegistrationService } from '@/services/googleRegistrationService';
import type { Akun, RingkasanAdmin, Ujian, UjianStatus } from '@/data/types';
import { ROLE_HOME, type Role } from '@/constants/roles';
import AppText from '@/components/atoms/AppText';
import AppCard from '@/components/atoms/AppCard';
import { COLORS, SectionTitle, ListRow } from '@/components/DashboardParts';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

const STATUS_COLOR: Record<UjianStatus, string> = {
  berlangsung: COLORS.green, terjadwal: COLORS.amber, selesai: COLORS.muted,
};

const ROLE_STYLE: Record<Role, { bg: string; fg: string; label: string }> = {
  siswa: { bg: '#EAF2FF', fg: COLORS.primary, label: 'Siswa' },
  guru: { bg: '#E8FBEF', fg: COLORS.green, label: 'Guru' },
  admin: { bg: '#FEF3C7', fg: '#D97706', label: 'Admin' },
};

/* ---------- komponen lokal ---------- */
function StatTile({ icon, label, value, color }: { icon: IconName; label: string; value: number; color: string }) {
  return (
    <AppCard style={styles.stat} padding={16} radius={20}>
      <View style={[styles.statIcon, { backgroundColor: color + '1A' }]}>
        <Ionicons name={icon} size={20} color={color} />
      </View>
      <AppText variant="bold" size={26} color={COLORS.text} style={{ marginTop: 12 }}>{value}</AppText>
      <AppText variant="medium" size={12} color={COLORS.muted} style={{ marginTop: 2 }}>{label}</AppText>
    </AppCard>
  );
}

function ActionTile({
  icon,
  label,
  sub,
  badge,
  onPress,
  highlight,
}: {
  icon: IconName;
  label: string;
  sub?: string;
  badge?: string;
  onPress: () => void;
  highlight?: boolean;
}) {
  return (
    <Pressable onPress={onPress} style={styles.actionWrap} accessibilityRole="button">
      <AppCard style={styles.action} padding={14} radius={18}>
        <View style={styles.actionTopRow}>
          <View style={[styles.actionIcon, highlight && { backgroundColor: COLORS.primary }]}>
            <Ionicons name={icon} size={20} color={highlight ? '#FFFFFF' : COLORS.primary} />
          </View>
          {badge ? (
            <View style={styles.pendingPill}>
              <AppText variant="bold" size={10} color="#B45309">{badge}</AppText>
            </View>
          ) : null}
        </View>
        <AppText variant="semibold" size={13} color={COLORS.text} style={{ marginTop: 10 }}>
          {label}
        </AppText>
        {sub ? (
          <AppText variant="regular" size={11} color={COLORS.muted} style={{ marginTop: 2 }} numberOfLines={2}>
            {sub}
          </AppText>
        ) : null}
      </AppCard>
    </Pressable>
  );
}

function AkunRow({
  a,
  isSelf,
  onPress,
  onLoginAs,
}: {
  a: Akun;
  isSelf: boolean;
  onPress: () => void;
  onLoginAs: () => void;
}) {
  const rs = ROLE_STYLE[a.role];
  const detail = a.role === 'siswa' ? a.kelas : a.role === 'guru' ? a.mapel : 'Operator';
  return (
    <AppCard style={styles.row} padding={14} radius={18}>
      <Pressable onPress={onPress} style={styles.rowMain}>
        <View style={[styles.avatar, { backgroundColor: rs.bg }]}>
          <AppText variant="bold" size={15} color={rs.fg}>{a.nama.trim().charAt(0).toUpperCase()}</AppText>
        </View>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <AppText variant="semibold" size={14} color={COLORS.text} numberOfLines={1}>{a.nama}</AppText>
          <AppText variant="regular" size={12} color={COLORS.muted} style={{ marginTop: 2 }} numberOfLines={1}>
            {a.username}{detail ? ` • ${detail}` : ''}
          </AppText>
        </View>
      </Pressable>
      <View style={styles.rowRight}>
        <View style={[styles.roleBadge, { backgroundColor: rs.bg }]}>
          <AppText variant="semibold" size={10} color={rs.fg}>{rs.label}</AppText>
        </View>
        {!isSelf && (
          <Pressable
            onPress={onLoginAs}
            style={styles.loginAsChip}
            hitSlop={6}
            accessibilityRole="button"
          >
            <Ionicons name="log-in-outline" size={13} color="#4338CA" />
            <AppText variant="semibold" size={11} color="#4338CA">Masuk</AppText>
          </Pressable>
        )}
      </View>
    </AppCard>
  );
}

/* ---------- halaman ---------- */
export default function DashboardAdmin() {
  const { user, logout, impersonateUser } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [r, setR] = useState<RingkasanAdmin>({ siswa: 0, guru: 0, kelas: 0, terjadwal: 0 });
  const [ujian, setUjian] = useState<Ujian[]>([]);
  const [akun, setAkun] = useState<Akun[]>([]);
  const [pendingRegCount, setPendingRegCount] = useState(0);
  const [akunErr, setAkunErr] = useState('');
  const [memuat, setMemuat] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Modal Pilih Akun (Login As tiap akun)
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState('');
  const [pickerRole, setPickerRole] = useState<'semua' | Role>('semua');

  const loadDashboard = useCallback(async () => {
    try {
      const [ringkasan, terbaru] = await Promise.all([
        ringkasanAdmin().catch(() => ({ siswa: 0, guru: 0, kelas: 0, terjadwal: 0 })),
        ujianTerbaru(5).catch(() => [] as Ujian[]),
      ]);
      let daftar: Akun[] = [];
      let errMsg = '';
      let pendingCount = 0;

      if (isAdmin) {
        try {
          daftar = await adminListAkun();
        } catch (e) {
          errMsg = e instanceof Error ? e.message : 'Gagal memuat daftar akun.';
        }
        try {
          const reqs = await googleRegistrationService.listAllRequests();
          pendingCount = reqs.filter((item) => item.status === 'pending').length;
        } catch {
          pendingCount = 0;
        }
      }

      setR(ringkasan);
      setUjian(terbaru);
      setAkun(daftar);
      setPendingRegCount(pendingCount);
      setAkunErr(errMsg);
    } catch (e) {
      setAkunErr(e instanceof Error ? e.message : 'Gagal memuat data beranda.');
    } finally {
      setMemuat(false);
    }
  }, [isAdmin]);

  useFocusEffect(
    useCallback(() => {
      loadDashboard();
    }, [loadDashboard]),
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await loadDashboard();
    setRefreshing(false);
  };

  const keKelola = () => router.push('/kelola-akun' as Href);
  const keTambah = () => router.push({ pathname: '/kelola-akun', params: { tambah: '1' } } as unknown as Href);

  const bukaPicker = () => {
    setPickerQuery('');
    setPickerRole('semua');
    setPickerOpen(true);
  };

  const masukSebagaiAkun = (target: Akun) => {
    setPickerOpen(false);
    impersonateUser({
      id: target.id,
      username: target.username,
      nama: target.nama,
      role: target.role,
      kelas: target.kelas,
      mapel: target.mapel,
      email: target.email,
      is_active: target.is_active,
    });
    router.replace(ROLE_HOME[target.role]);
  };

  const pickerFiltered = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    return akun.filter((a) => {
      if (user?.id && a.id === user.id) return false;
      if (pickerRole !== 'semua' && a.role !== pickerRole) return false;
      if (!q) return true;
      return (
        a.nama.toLowerCase().includes(q) ||
        a.username.toLowerCase().includes(q) ||
        (a.email ?? '').toLowerCase().includes(q) ||
        (a.kelas ?? '').toLowerCase().includes(q) ||
        (a.mapel ?? '').toLowerCase().includes(q)
      );
    });
  }, [akun, pickerQuery, pickerRole, user]);

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[COLORS.primary]} />}
      >
        {/* hero */}
        <LinearGradient colors={['#2575FC', '#4A90E2']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
          <View style={styles.heroTop}>
            <View style={styles.heroBadge}>
              <AppText variant="semibold" size={11} color="#FFFFFF">ADMIN SEKOLAH</AppText>
            </View>
            <Pressable
              onPress={() => { logout(); router.replace('/login' as Href); }}
              style={styles.logout}
              accessibilityRole="button"
            >
              <Ionicons name="log-out-outline" size={16} color="#FFFFFF" />
              <AppText variant="semibold" size={12} color="#FFFFFF" style={{ marginLeft: 4 }}>Keluar</AppText>
            </Pressable>
          </View>
          <AppText variant="regular" size={13} color="#DCE9FF" style={{ marginTop: 16 }}>Selamat datang,</AppText>
          <AppText variant="bold" size={22} color="#FFFFFF" style={{ marginTop: 2 }}>{user?.nama ?? 'Admin'}</AppText>
          <AppText variant="regular" size={12} color="#DCE9FF" style={{ marginTop: 4 }}>
            {r.siswa + r.guru} akun siswa & guru • {r.terjadwal} ujian terjadwal
          </AppText>
        </LinearGradient>

        {/* Peringatan cepat bila ada pendaftaran siswa menunggu */}
        {pendingRegCount > 0 ? (
          <Pressable
            onPress={() => router.push('/persetujuan-akun' as Href)}
            style={styles.pendingBanner}
          >
            <View style={styles.pendingBannerIcon}>
              <Ionicons name="person-add" size={18} color="#FFFFFF" />
            </View>
            <View style={{ flex: 1, marginLeft: 12 }}>
              <AppText variant="bold" size={13} color="#92400E">
                {pendingRegCount} pendaftaran siswa menunggu persetujuan
              </AppText>
              <AppText variant="regular" size={11} color="#B45309" style={{ marginTop: 2 }}>
                Ketuk untuk meninjau dan mengaktifkan akun siswa baru.
              </AppText>
            </View>
            <Ionicons name="chevron-forward" size={18} color="#B45309" />
          </Pressable>
        ) : null}

        {/* statistik */}
        <View style={styles.grid}>
          <StatTile icon="people-outline" label="Total siswa" value={r.siswa} color={COLORS.primary} />
          <StatTile icon="school-outline" label="Total guru" value={r.guru} color="#8B5CF6" />
          <StatTile icon="albums-outline" label="Kelas" value={r.kelas} color={COLORS.green} />
          <StatTile icon="calendar-outline" label="Ujian terjadwal" value={r.terjadwal} color={COLORS.amber} />
        </View>

        {/* Grup 1: Akun & Akses */}
        <SectionTitle>Akun & Akses</SectionTitle>
        <View style={styles.grid}>
          <ActionTile
            icon="people"
            label="Kelola Akun"
            sub="Ubah, aktifkan & tautkan Google"
            onPress={keKelola}
            highlight
          />
          <ActionTile
            icon="person-add"
            label="Tambah Akun"
            sub="Buat akun Guru, Admin, Siswa"
            onPress={keTambah}
            highlight
          />
          <ActionTile
            icon="checkmark-done-outline"
            label="Persetujuan Siswa"
            sub="Tinjau pendaftar siswa baru"
            badge={pendingRegCount > 0 ? `${pendingRegCount} baru` : undefined}
            onPress={() => router.push('/persetujuan-akun' as Href)}
          />
          <ActionTile
            icon="log-in-outline"
            label="Masuk sebagai Akun"
            sub={`Pilih dari ${Math.max(0, akun.length - 1)} akun terdaftar`}
            onPress={bukaPicker}
          />
        </View>

        {/* Grup 2: Ujian & Pengawasan */}
        <SectionTitle>Ujian & Pengawasan</SectionTitle>
        <View style={styles.grid}>
          <ActionTile
            icon="document-text-outline"
            label="Kelola Ujian"
            sub="Buat jadwal & atur semua mapel"
            onPress={() => router.push('/kelola-ujian' as Href)}
          />
          <ActionTile
            icon="clipboard-outline"
            label="Portal Input Soal"
            sub="Tulis soal, import & template"
            highlight
            onPress={() => router.push('/bank-soal' as Href)}
          />
          <ActionTile
            icon="qr-code-outline"
            label="Kode & QR Ujian"
            sub="Bagikan 6 kode masuk siswa"
            onPress={() => router.push('/kelola-ujian-guru' as Href)}
          />
          <ActionTile
            icon="key-outline"
            label="Kode Pembuka"
            sub="Bantu siswa ujian dijeda"
            onPress={() => router.push('/token-kunci' as Href)}
          />
          <ActionTile
            icon="bar-chart-outline"
            label="Rekap Nilai"
            sub="Lihat & bagikan hasil ujian"
            onPress={() => router.push('/rekap-nilai' as Href)}
          />
        </View>

        {/* Grup 3: Data Sekolah */}
        <SectionTitle>Data Sekolah</SectionTitle>
        <View style={styles.grid}>
          <ActionTile
            icon="library-outline"
            label="Kelas & Mapel"
            sub="Atur daftar kelas & pelajaran"
            onPress={() => router.push('/kelas-mapel' as Href)}
          />
          <ActionTile
            icon="stats-chart-outline"
            label="Laporan Sekolah"
            sub="Ringkasan akun & ujian"
            onPress={() => router.push('/laporan' as Href)}
          />
          <ActionTile
            icon="cloud-done-outline"
            label="Status Koneksi"
            sub="Cek koneksi & sinkron data"
            onPress={() => router.push('/sinkronisasi' as Href)}
          />
        </View>

        {/* akun */}
        <View style={styles.sectionRow}>
          <SectionTitle>Akun Terdaftar</SectionTitle>
          <Pressable onPress={keKelola} hitSlop={8} style={{ marginTop: 28 }}>
            <AppText variant="semibold" size={12} color={COLORS.primary}>Lihat semua ›</AppText>
          </Pressable>
        </View>
        {memuat && <ActivityIndicator size="large" color={COLORS.primary} style={{ marginVertical: 20 }} />}
        {!memuat && !!akunErr && (
          <AppCard style={styles.errCard} padding={14} radius={16}>
            <AppText variant="semibold" size={12} color={COLORS.red}>{akunErr}</AppText>
          </AppCard>
        )}
        {!memuat && !akunErr && akun.length === 0 && (
          <AppText variant="regular" size={13} color={COLORS.muted}>Belum ada akun terdaftar.</AppText>
        )}
        {akun.slice(0, 6).map((a) => (
          <AkunRow
            key={a.id}
            a={a}
            isSelf={Boolean(user?.id && a.id === user.id)}
            onPress={keKelola}
            onLoginAs={() => masukSebagaiAkun(a)}
          />
        ))}

        {/* ujian */}
        <SectionTitle>Ujian Terbaru</SectionTitle>
        {!memuat && ujian.length === 0 && (
          <AppText variant="regular" size={13} color={COLORS.muted}>Belum ada ujian terjadwal.</AppText>
        )}
        {ujian.map((u) => (
          <ListRow
            key={u.id}
            title={u.judul}
            subtitle={`${u.mapel} • Kelas ${u.kelas}`}
            right={u.status}
            rightColor={STATUS_COLOR[u.status]}
            onPress={() => router.push('/kelola-ujian' as Href)}
          />
        ))}
      </ScrollView>

      {/* Modal Pilih Akun Spesifik (Login As) */}
      <Modal
        visible={pickerOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setPickerOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <AppText variant="bold" size={18} color={COLORS.text}>
                  Pilih Akun untuk Masuk
                </AppText>
                <AppText variant="regular" size={12} color={COLORS.muted}>
                  Masuk langsung sebagai akun mana pun tanpa kata sandi
                </AppText>
              </View>
              <Pressable onPress={() => setPickerOpen(false)} hitSlop={10}>
                <Ionicons name="close" size={22} color={COLORS.muted} />
              </Pressable>
            </View>

            <View style={styles.searchBox}>
              <Ionicons name="search-outline" size={16} color={COLORS.muted} />
              <TextInput
                value={pickerQuery}
                onChangeText={setPickerQuery}
                placeholder="Cari nama, NISN, username, kelas..."
                placeholderTextColor="#94A3B8"
                style={styles.searchInput}
                autoCapitalize="none"
              />
              {!!pickerQuery && (
                <Pressable onPress={() => setPickerQuery('')} hitSlop={8}>
                  <Ionicons name="close-circle" size={16} color="#94A3B8" />
                </Pressable>
              )}
            </View>

            <View style={styles.filterChips}>
              {(['semua', 'siswa', 'guru', 'admin'] as const).map((f) => (
                <Pressable
                  key={f}
                  onPress={() => setPickerRole(f)}
                  style={[styles.chip, pickerRole === f && styles.chipOn]}
                >
                  <AppText
                    variant={pickerRole === f ? 'semibold' : 'medium'}
                    size={12}
                    color={pickerRole === f ? COLORS.primary : COLORS.muted}
                  >
                    {f === 'semua' ? 'Semua' : f === 'siswa' ? 'Siswa' : f === 'guru' ? 'Guru' : 'Admin'}
                  </AppText>
                </Pressable>
              ))}
            </View>

            <ScrollView style={styles.pickerList} keyboardShouldPersistTaps="handled">
              {!!akunErr ? (
                <AppText variant="medium" size={12} color={COLORS.red} style={{ textAlign: 'center', marginTop: 16 }}>
                  {akunErr}
                </AppText>
              ) : pickerFiltered.length === 0 ? (
                <AppText variant="regular" size={13} color={COLORS.muted} style={{ textAlign: 'center', marginTop: 20 }}>
                  Tidak ada akun yang cocok.
                </AppText>
              ) : (
                pickerFiltered.map((a) => {
                  const rs = ROLE_STYLE[a.role];
                  const extra = a.role === 'siswa' ? a.kelas : a.role === 'guru' ? a.mapel : 'Admin';
                  return (
                    <Pressable
                      key={a.id}
                      onPress={() => masukSebagaiAkun(a)}
                      style={styles.pickerItem}
                    >
                      <View style={[styles.avatar, { backgroundColor: rs.bg }]}>
                        <AppText variant="bold" size={14} color={rs.fg}>
                          {a.nama.trim().charAt(0).toUpperCase()}
                        </AppText>
                      </View>
                      <View style={{ flex: 1, marginLeft: 10 }}>
                        <AppText variant="semibold" size={14} color={COLORS.text} numberOfLines={1}>
                          {a.nama}
                        </AppText>
                        <AppText variant="regular" size={11} color={COLORS.muted} numberOfLines={1}>
                          {a.username} • {rs.label}{extra ? ` • ${extra}` : ''}
                          {a.email ? ` • ${a.email}` : ''}
                        </AppText>
                      </View>
                      <View style={styles.loginAsChip}>
                        <Ionicons name="log-in-outline" size={13} color="#4338CA" />
                        <AppText variant="semibold" size={11} color="#4338CA">Masuk</AppText>
                      </View>
                    </Pressable>
                  );
                })
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: 22, paddingBottom: 112 },
  hero: { borderRadius: 24, padding: 20, marginBottom: 16 },
  heroTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  heroBadge: { backgroundColor: 'rgba(255,255,255,0.22)', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  logout: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.22)', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999,
  },
  pendingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
    borderWidth: 1,
    borderRadius: 18,
    padding: 14,
    marginBottom: 16,
  },
  pendingBannerIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#D97706',
    alignItems: 'center',
    justifyContent: 'center',
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  stat: { flexBasis: '47%', flexGrow: 1 },
  statIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  actionWrap: { flexBasis: '47%', flexGrow: 1 },
  action: { minHeight: 104 },
  actionTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  actionIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: COLORS.soft, alignItems: 'center', justifyContent: 'center' },
  pendingPill: { backgroundColor: '#FEF3C7', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  sectionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  errCard: { backgroundColor: '#FEE2E2', marginBottom: 12 },
  row: { flexDirection: 'row', alignItems: 'center', marginBottom: 10, gap: 8 },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  rowRight: { alignItems: 'flex-end', gap: 6 },
  avatar: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  roleBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  loginAsChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.5)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 20,
    maxHeight: '85%',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginBottom: 14,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F1F5F9',
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 42,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: COLORS.text,
  },
  filterChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginVertical: 12,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  chipOn: {
    backgroundColor: COLORS.soft,
    borderColor: COLORS.primary,
  },
  pickerList: {
    maxHeight: 380,
  },
  pickerItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E2E8F0',
    gap: 6,
  },
});
