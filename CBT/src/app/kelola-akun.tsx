// Kelola akun (CRUD) — khusus admin (tampilan list minimalis & kompak).
import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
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
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import type { Href } from 'expo-router';
import { useAuth } from '@/context/auth-context';
import { konfirmasiHapus as konfirmasiHapusDialog, tampilkanGalat } from '@/lib/dialog';
import {
  adminHapusAkun,
  adminListAkun,
  adminSetAkunAktif,
  adminTambahAkun,
  adminUbahAkun,
} from '@/services/api';
import type { Akun, AkunInput } from '@/data/types';
import { ROLE_HOME, type Role } from '@/constants/roles';
import { InputField } from '@/components/InputField';
import { GradientButton } from '@/components/GradientButton';
import { KelasPicker } from '@/components/KelasPicker';
import { isValidKelas } from '@/constants/kelas';
import { COLORS } from '@/components/DashboardParts';

type Form = {
  email: string;
  username: string;
  nama: string;
  role: Role;
  kelas: string;
  mapel: string;
  password: string;
};
type Errors = Partial<Record<keyof Form, string>>;

const KOSONG: Form = {
  email: '',
  username: '',
  nama: '',
  role: 'siswa',
  kelas: '',
  mapel: '',
  password: '',
};
const ROLES: { key: Role; label: string }[] = [
  { key: 'siswa', label: 'Siswa' },
  { key: 'guru', label: 'Guru' },
  { key: 'admin', label: 'Admin' },
];

const ROLE_META: Record<Role, { label: string; bg: string; fg: string }> = {
  siswa: { label: 'Siswa', bg: '#EAF2FF', fg: COLORS.primary },
  guru: { label: 'Guru', bg: '#E8FBEF', fg: COLORS.green },
  admin: { label: 'Admin', bg: '#FEF3C7', fg: '#B45309' },
};

export default function KelolaAkun() {
  const { user, initializing, impersonateUser } = useAuth();
  const isAdmin = user?.role === 'admin';
  const { tambah } = useLocalSearchParams<{ tambah?: string }>();
  const [akun, setAkun] = useState<Akun[]>([]);
  const [memuat, setMemuat] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [galat, setGalat] = useState('');
  const [sukses, setSukses] = useState('');
  const [filter, setFilter] = useState<'semua' | Role>('semua');
  const [cari, setCari] = useState('');

  // Action sheet per baris
  const [selectedAkun, setSelectedAkun] = useState<Akun | null>(null);

  // Modal tambah / ubah
  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState<Akun | null>(null);
  const [form, setForm] = useState<Form>(KOSONG);
  const [errors, setErrors] = useState<Errors>({});
  const [pesan, setPesan] = useState('');
  const [menyimpan, setMenyimpan] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const muat = useCallback(async () => {
    if (!isAdmin) return;
    setMemuat(true);
    try {
      setAkun(await adminListAkun());
      setGalat('');
    } catch (e) {
      setGalat(e instanceof Error ? e.message : 'Gagal memuat akun.');
    } finally {
      setMemuat(false);
    }
  }, [isAdmin]);

  useFocusEffect(
    useCallback(() => {
      muat();
    }, [muat]),
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await muat();
    setRefreshing(false);
  };

  const counts = useMemo(
    () => ({
      semua: akun.length,
      siswa: akun.filter((a) => a.role === 'siswa').length,
      guru: akun.filter((a) => a.role === 'guru').length,
      admin: akun.filter((a) => a.role === 'admin').length,
    }),
    [akun],
  );

  const tampil = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return akun.filter((a) => {
      if (filter !== 'semua' && a.role !== filter) return false;
      if (!q) return true;
      return (
        a.nama.toLowerCase().includes(q) ||
        a.username.toLowerCase().includes(q) ||
        (a.email ?? '').toLowerCase().includes(q) ||
        (a.kelas ?? '').toLowerCase().includes(q) ||
        (a.mapel ?? '').toLowerCase().includes(q)
      );
    });
  }, [akun, cari, filter]);

  /* ---------- buka form ---------- */
  const bukaTambah = () => {
    setEditing(null);
    setForm(KOSONG);
    setErrors({});
    setPesan('');
    setModal(true);
  };

  const bukaUbah = (a: Akun) => {
    setSelectedAkun(null);
    setEditing(a);
    setForm({
      email: a.email ?? '',
      username: a.username,
      nama: a.nama,
      role: a.role,
      kelas: a.kelas ?? '',
      mapel: a.mapel ?? '',
      password: '',
    });
    setErrors({});
    setPesan('');
    setModal(true);
  };

  const ubahField = (k: keyof Form, v: string) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => ({ ...e, [k]: undefined }));
    setPesan('');
  };

  useFocusEffect(
    useCallback(() => {
      if (tambah === '1') {
        bukaTambah();
        router.setParams({ tambah: '' });
      }
    }, [tambah]),
  );

  /* ---------- validasi ---------- */
  const validasi = (): Errors => {
    const e: Errors = {};
    const trimmedEmail = form.email.trim();
    if (form.username.trim().length < 3) e.username = 'Username / NISN minimal 3 karakter.';
    if (!form.nama.trim()) e.nama = 'Nama lengkap wajib diisi.';
    if (form.role === 'siswa' && !isValidKelas(form.kelas)) e.kelas = 'Pilih kelas 7, 8, atau 9.';
    if (form.role === 'guru' && !form.mapel.trim()) e.mapel = 'Mata pelajaran wajib diisi.';
    if (trimmedEmail && !/^\S+@\S+\.\S+$/.test(trimmedEmail)) {
      e.email = 'Format email Google belum sesuai.';
    }
    if (form.role === 'siswa') {
      if (!editing && form.password.length < 6) e.password = 'Kata sandi minimal 6 karakter.';
      if (editing && form.password && form.password.length < 6) e.password = 'Kata sandi minimal 6 karakter.';
    } else {
      if (!editing && !trimmedEmail && form.password.length < 6) {
        e.password = 'Isi kata sandi awal (min. 6 karakter) jika Email Google dikosongkan.';
      }
      if (form.password && form.password.length < 6) {
        e.password = 'Kata sandi minimal 6 karakter.';
      }
    }
    return e;
  };

  /* ---------- simpan ---------- */
  const simpan = async () => {
    if (!isAdmin) return;
    const e = validasi();
    setErrors(e);
    if (Object.values(e).some(Boolean)) return;

    const trimmedEmail = form.email.trim().toLowerCase();
    const payload: AkunInput = {
      username: form.username.trim(),
      nama: form.nama.trim(),
      role: form.role,
      kelas: form.role === 'siswa' ? form.kelas.trim() : null,
      mapel: form.role === 'guru' ? form.mapel.trim() : null,
      email: trimmedEmail || null,
    };

    setMenyimpan(true);
    try {
      if (editing) {
        await adminUbahAkun(editing.id, payload, form.password || undefined);
        setSukses(`Perubahan akun ${payload.nama} disimpan.`);
      } else {
        await adminTambahAkun(payload, form.password || '');
        setSukses(`Akun ${payload.nama} ditambahkan.`);
      }
      setModal(false);
      await muat();
    } catch (err) {
      setPesan(err instanceof Error ? err.message : 'Gagal menyimpan akun.');
    } finally {
      setMenyimpan(false);
    }
  };

  const toggleAktif = async (a: Akun) => {
    if (!isAdmin || togglingId) return;
    setSelectedAkun(null);
    const nextActive = !(a.is_active ?? true);
    setTogglingId(a.id);
    try {
      await adminSetAkunAktif(a.id, nextActive);
      setSukses(`Akun ${a.nama} ${nextActive ? 'diaktifkan' : 'dinonaktifkan'}.`);
      await muat();
    } catch (err) {
      tampilkanGalat(
        'Gagal mengubah status akun',
        err instanceof Error ? err.message : 'Terjadi kesalahan.',
      );
    } finally {
      setTogglingId(null);
    }
  };

  const masukSebagaiAkun = (a: Akun) => {
    if (!isAdmin || (user?.id && a.id === user.id)) return;
    setSelectedAkun(null);
    impersonateUser({
      id: a.id,
      username: a.username,
      nama: a.nama,
      role: a.role,
      kelas: a.kelas,
      mapel: a.mapel,
      email: a.email,
      is_active: a.is_active,
    });
    router.replace(ROLE_HOME[a.role]);
  };

  const konfirmasiHapus = (a: Akun) => {
    setSelectedAkun(null);
    const catatan = a.role === 'guru' ? '\nUjian milik guru ini ikut terhapus.' : '';
    konfirmasiHapusDialog('Hapus akun', `Hapus akun ${a.nama}?${catatan}`, async () => {
      if (!isAdmin) return;
      try {
        await adminHapusAkun(a.id);
        setSukses(`Akun ${a.nama} dihapus.`);
        await muat();
      } catch (err) {
        tampilkanGalat('Gagal menghapus', err instanceof Error ? err.message : 'Terjadi kesalahan.');
      }
    });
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
          <Text style={styles.muted}>Halaman ini khusus untuk Admin. Silakan masuk dengan akun Admin ya.</Text>
          <Pressable onPress={() => router.replace('/login' as Href)} style={{ marginTop: 16 }}>
            <Text style={styles.actText}>Masuk Kembali</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const selectedIsSelf = Boolean(selectedAkun && user?.id && selectedAkun.id === user.id);
  const selectedAktif = selectedAkun ? (selectedAkun.is_active ?? true) : true;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      {/* Sticky Compact Header + Search + Single-Line Filter */}
      <View style={styles.stickyHeader}>
        <View style={styles.topRow}>
          <View style={styles.titleWrap}>
            <Text style={styles.title}>Kelola Akun</Text>
            <View style={styles.countPill}>
              <Text style={styles.countPillText}>{tampil.length}</Text>
            </View>
          </View>
          <Pressable onPress={bukaTambah} style={styles.addBtn} accessibilityRole="button">
            <Ionicons name="add" size={16} color="#FFFFFF" />
            <Text style={styles.addText}>Tambah</Text>
          </Pressable>
        </View>

        <View style={styles.searchBox}>
          <Ionicons name="search-outline" size={16} color={COLORS.muted} />
          <TextInput
            value={cari}
            onChangeText={setCari}
            placeholder="Cari nama, NISN, kelas, email..."
            placeholderTextColor="#94A3B8"
            style={styles.searchInput}
            autoCapitalize="none"
          />
          {!!cari && (
            <Pressable onPress={() => setCari('')} hitSlop={8}>
              <Ionicons name="close-circle" size={16} color="#94A3B8" />
            </Pressable>
          )}
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}
        >
          {(['semua', 'siswa', 'guru', 'admin'] as const).map((f) => {
            const active = filter === f;
            const label =
              f === 'semua' ? 'Semua' : f === 'siswa' ? 'Siswa' : f === 'guru' ? 'Guru' : 'Admin';
            return (
              <Pressable
                key={f}
                onPress={() => setFilter(f)}
                style={[styles.chip, active && styles.chipOn]}
              >
                <Text style={[styles.chipText, active && styles.chipTextOn]}>
                  {label} ({counts[f]})
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {!!sukses && (
          <View style={styles.successBox}>
            <Ionicons name="checkmark-circle" size={15} color={COLORS.green} />
            <Text style={styles.successText} numberOfLines={1}>{sukses}</Text>
            <Pressable onPress={() => setSukses('')} hitSlop={8}>
              <Ionicons name="close" size={15} color={COLORS.green} />
            </Pressable>
          </View>
        )}
        {!!galat && <Text style={styles.error}>{galat}</Text>}
      </View>

      {/* Compact Scrollable List */}
      {memuat && akun.length === 0 ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={COLORS.primary} />
        </View>
      ) : (
        <FlatList
          data={tampil}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[COLORS.primary]} />
          }
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Ionicons name="people-outline" size={28} color="#94A3B8" />
              <Text style={styles.emptyText}>
                {cari ? 'Tidak ada akun yang cocok dengan pencarian.' : 'Belum ada akun terdaftar.'}
              </Text>
            </View>
          }
          renderItem={({ item: a, index }) => {
            const aktif = a.is_active ?? true;
            const isSelf = Boolean(user?.id && a.id === user.id);
            const meta = ROLE_META[a.role];
            const extra = a.role === 'siswa' ? a.kelas : a.role === 'guru' ? a.mapel : null;
            const isFirst = index === 0;
            const isLast = index === tampil.length - 1;

            return (
              <Pressable
                onPress={() => setSelectedAkun(a)}
                style={[
                  styles.itemRow,
                  isFirst && styles.itemFirst,
                  isLast && styles.itemLast,
                  !isLast && styles.itemBorder,
                  !aktif && { opacity: 0.65 },
                ]}
              >
                {/* Compact Avatar + Active Status Dot */}
                <View style={styles.avatarWrap}>
                  <View style={[styles.avatar, { backgroundColor: meta.bg }]}>
                    <Text style={[styles.avatarText, { color: meta.fg }]}>
                      {a.nama.trim().charAt(0).toUpperCase()}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.statusDot,
                      { backgroundColor: aktif ? COLORS.green : COLORS.red },
                    ]}
                  />
                </View>

                {/* Compact 2-line Info */}
                <View style={styles.itemBody}>
                  <View style={styles.itemTitleRow}>
                    <Text style={styles.name} numberOfLines={1}>
                      {a.nama}
                    </Text>
                    <View style={[styles.roleTag, { backgroundColor: meta.bg }]}>
                      <Text style={[styles.roleTagText, { color: meta.fg }]}>{meta.label}</Text>
                    </View>
                    {a.email ? (
                      <Ionicons name="logo-google" size={12} color={COLORS.green} />
                    ) : null}
                  </View>
                  <Text style={styles.sub} numberOfLines={1}>
                    {a.username}
                    {extra ? ` • ${extra}` : ''}
                    {!aktif ? ' • Nonaktif' : a.email ? ` • ${a.email}` : ' • Belum taut Google'}
                  </Text>
                </View>

                {/* Quick Actions: 1-tap Login As + Overflow Menu */}
                <View style={styles.itemActions}>
                  {!isSelf && (
                    <Pressable
                      onPress={() => masukSebagaiAkun(a)}
                      hitSlop={6}
                      style={styles.iconBtnPrimary}
                      accessibilityLabel={`Masuk sebagai ${a.nama}`}
                    >
                      <Ionicons name="log-in-outline" size={17} color="#4338CA" />
                    </Pressable>
                  )}
                  <Pressable
                    onPress={() => setSelectedAkun(a)}
                    hitSlop={6}
                    style={styles.iconBtn}
                    accessibilityLabel={`Opsi akun ${a.nama}`}
                  >
                    <Ionicons name="ellipsis-vertical" size={16} color={COLORS.muted} />
                  </Pressable>
                </View>
              </Pressable>
            );
          }}
        />
      )}

      {/* Action Sheet untuk Akun Terpilih */}
      <Modal
        visible={Boolean(selectedAkun)}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedAkun(null)}
      >
        <Pressable style={styles.overlay} onPress={() => setSelectedAkun(null)}>
          <Pressable style={styles.actionSheet} onPress={() => {}}>
            {selectedAkun ? (
              <>
                <View style={styles.sheetHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.sheetTitle}>{selectedAkun.nama}</Text>
                    <Text style={styles.muted}>
                      {selectedAkun.username} • {ROLE_META[selectedAkun.role].label}
                      {selectedAkun.email ? ` • ${selectedAkun.email}` : ' • Belum tertaut Google'}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.roleTag,
                      { backgroundColor: selectedAktif ? '#E8FBEF' : '#FEE2E2' },
                    ]}
                  >
                    <Text
                      style={[
                        styles.roleTagText,
                        { color: selectedAktif ? COLORS.green : COLORS.red },
                      ]}
                    >
                      {selectedAktif ? 'Aktif' : 'Nonaktif'}
                    </Text>
                  </View>
                </View>

                {!selectedIsSelf && (
                  <Pressable
                    style={styles.sheetAction}
                    onPress={() => masukSebagaiAkun(selectedAkun)}
                  >
                    <View style={[styles.sheetIcon, { backgroundColor: '#EEF2FF' }]}>
                      <Ionicons name="log-in-outline" size={18} color="#4338CA" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.sheetActionTitle}>Masuk sebagai akun ini</Text>
                      <Text style={styles.sheetActionSub}>Lihat tampilan persis milik {selectedAkun.nama}</Text>
                    </View>
                  </Pressable>
                )}

                <Pressable style={styles.sheetAction} onPress={() => bukaUbah(selectedAkun)}>
                  <View style={[styles.sheetIcon, { backgroundColor: '#EAF2FF' }]}>
                    <Ionicons name="create-outline" size={18} color={COLORS.primary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.sheetActionTitle}>Ubah / Tautkan Google</Text>
                    <Text style={styles.sheetActionSub}>Edit data, kata sandi, atau email Google</Text>
                  </View>
                </Pressable>

                {!selectedIsSelf && (
                  <Pressable style={styles.sheetAction} onPress={() => toggleAktif(selectedAkun)}>
                    <View
                      style={[
                        styles.sheetIcon,
                        { backgroundColor: selectedAktif ? '#FEF3C7' : '#E8FBEF' },
                      ]}
                    >
                      <Ionicons
                        name={selectedAktif ? 'pause-circle-outline' : 'checkmark-circle-outline'}
                        size={18}
                        color={selectedAktif ? '#B45309' : COLORS.green}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.sheetActionTitle}>
                        {selectedAktif ? 'Nonaktifkan Akun' : 'Aktifkan Akun'}
                      </Text>
                      <Text style={styles.sheetActionSub}>
                        {selectedAktif
                          ? 'Akun sementara tidak bisa masuk aplikasi'
                          : 'Izinkan akun masuk kembali'}
                      </Text>
                    </View>
                  </Pressable>
                )}

                {!selectedIsSelf && (
                  <Pressable
                    style={styles.sheetAction}
                    onPress={() => konfirmasiHapus(selectedAkun)}
                  >
                    <View style={[styles.sheetIcon, { backgroundColor: '#FEE2E2' }]}>
                      <Ionicons name="trash-outline" size={18} color={COLORS.red} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.sheetActionTitle, { color: COLORS.red }]}>Hapus Akun</Text>
                      <Text style={styles.sheetActionSub}>Hapus akun ini secara permanen</Text>
                    </View>
                  </Pressable>
                )}
              </>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>

      {/* Form Tambah / Ubah Akun */}
      <Modal visible={modal} animationType="slide" transparent onRequestClose={() => setModal(false)}>
        <View style={styles.overlay}>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={styles.sheetWrap}
          >
            <View style={styles.sheet}>
              <Text style={styles.sheetTitle}>{editing ? 'Ubah Akun' : 'Tambah Akun'}</Text>
              <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                <Text style={styles.label}>Peran</Text>
                <View style={styles.formChips}>
                  {ROLES.map((r) => (
                    <Pressable
                      key={r.key}
                      onPress={() => ubahField('role', r.key)}
                      style={[styles.chip, form.role === r.key && styles.chipOn]}
                    >
                      <Text style={[styles.chipText, form.role === r.key && styles.chipTextOn]}>
                        {r.label}
                      </Text>
                    </Pressable>
                  ))}
                </View>

                <InputField
                  label={form.role === 'siswa' ? 'NISN / Username' : 'Username'}
                  placeholder="Masukkan username"
                  value={form.username}
                  onChangeText={(v) => ubahField('username', v)}
                  error={errors.username}
                />
                <InputField
                  label="Nama lengkap"
                  placeholder="Masukkan nama"
                  value={form.nama}
                  onChangeText={(v) => ubahField('nama', v)}
                  error={errors.nama}
                />
                {form.role === 'siswa' && (
                  <KelasPicker
                    label="Kelas"
                    value={form.kelas}
                    onChange={(v) => ubahField('kelas', v)}
                    error={errors.kelas}
                  />
                )}
                {form.role === 'guru' && (
                  <InputField
                    label="Mata pelajaran"
                    placeholder="Contoh: Matematika"
                    value={form.mapel}
                    onChangeText={(v) => ubahField('mapel', v)}
                    error={errors.mapel}
                  />
                )}
                <InputField
                  label="Email Google (opsional — bisa ditautkan nanti)"
                  placeholder="nama@gmail.com"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  value={form.email}
                  onChangeText={(v) => ubahField('email', v)}
                  error={errors.email}
                />
                <InputField
                  label={
                    editing
                      ? 'Kata sandi baru (kosongkan jika tidak diubah)'
                      : form.role === 'siswa'
                        ? 'Kata sandi siswa'
                        : 'Kata sandi awal (wajib jika Email Google kosong)'
                  }
                  placeholder="Minimal 6 karakter"
                  isPassword
                  value={form.password}
                  onChangeText={(v) => ubahField('password', v)}
                  error={errors.password}
                />

                {!!pesan && <Text style={styles.error}>{pesan}</Text>}

                <View style={{ marginTop: 8 }}>
                  <GradientButton
                    text={menyimpan ? 'Menyimpan…' : 'Simpan'}
                    onPress={menyimpan ? () => {} : simpan}
                  />
                </View>
                <Pressable onPress={() => setModal(false)} style={styles.cancel} disabled={menyimpan}>
                  <Text style={styles.actText}>Batal</Text>
                </Pressable>
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  stickyHeader: {
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 8,
    backgroundColor: COLORS.bg,
  },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  titleWrap: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontFamily: 'Inter_700Bold', fontSize: 22, color: COLORS.text },
  countPill: {
    backgroundColor: '#EAF2FF',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  countPillText: { fontFamily: 'Inter_700Bold', fontSize: 12, color: COLORS.primary },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 999,
  },
  addText: { fontFamily: 'Inter_600SemiBold', fontSize: 12, color: '#FFFFFF' },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 11,
    height: 40,
    marginTop: 10,
  },
  searchInput: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 13, color: COLORS.text, paddingVertical: 0 },
  chipsRow: { flexDirection: 'row', gap: 6, paddingTop: 10, paddingBottom: 2 },
  formChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 10 },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  chipOn: { backgroundColor: COLORS.soft, borderColor: COLORS.primary },
  chipText: { fontFamily: 'Inter_500Medium', fontSize: 12, color: COLORS.muted },
  chipTextOn: { color: COLORS.primary, fontFamily: 'Inter_600SemiBold' },
  successBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#E8FBEF',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
    marginTop: 8,
  },
  successText: { flex: 1, fontFamily: 'Inter_600SemiBold', fontSize: 12, color: COLORS.green },
  listContent: { paddingHorizontal: 18, paddingTop: 4, paddingBottom: 112 },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 10,
  },
  itemFirst: { borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  itemLast: { borderBottomLeftRadius: 16, borderBottomRightRadius: 16 },
  itemBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#E2E8F0' },
  avatarWrap: { position: 'relative' },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontFamily: 'Inter_700Bold', fontSize: 14 },
  statusDot: {
    position: 'absolute',
    right: -1,
    bottom: -1,
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  itemBody: { flex: 1, minWidth: 0 },
  itemTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { fontFamily: 'Inter_600SemiBold', fontSize: 14, color: COLORS.text, flexShrink: 1 },
  roleTag: { paddingHorizontal: 6, paddingVertical: 1.5, borderRadius: 6 },
  roleTagText: { fontFamily: 'Inter_600SemiBold', fontSize: 10 },
  sub: { fontFamily: 'Inter_400Regular', fontSize: 11.5, color: COLORS.muted, marginTop: 2 },
  itemActions: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  iconBtnPrimary: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: '#EEF2FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBtn: {
    width: 30,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyBox: { alignItems: 'center', paddingVertical: 36, gap: 8 },
  emptyText: { fontFamily: 'Inter_400Regular', fontSize: 13, color: COLORS.muted },
  muted: { fontFamily: 'Inter_400Regular', fontSize: 12, color: COLORS.muted, marginTop: 2 },
  actText: { fontFamily: 'Inter_600SemiBold', fontSize: 12, color: COLORS.primary },
  error: { fontFamily: 'Inter_500Medium', fontSize: 12, color: COLORS.red, marginTop: 6 },
  overlay: { flex: 1, backgroundColor: 'rgba(15,23,42,0.45)', justifyContent: 'flex-end' },
  actionSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    paddingBottom: 28,
    gap: 6,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E2E8F0',
    marginBottom: 4,
  },
  sheetAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
  },
  sheetIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetActionTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 14, color: COLORS.text },
  sheetActionSub: { fontFamily: 'Inter_400Regular', fontSize: 11.5, color: COLORS.muted, marginTop: 1 },
  sheetWrap: { width: '100%' },
  sheet: { backgroundColor: COLORS.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 24, maxHeight: '90%' },
  sheetTitle: { fontFamily: 'Inter_700Bold', fontSize: 17, color: COLORS.text },
  label: { fontFamily: 'Inter_500Medium', fontSize: 13, color: COLORS.text, marginTop: 10 },
  cancel: { alignSelf: 'center', paddingVertical: 14 },
});
