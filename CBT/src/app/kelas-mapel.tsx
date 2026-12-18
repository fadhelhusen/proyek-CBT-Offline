// Kelas & mapel (CRUD) — khusus admin.
import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Modal, Platform,
  Pressable, RefreshControl, ScrollView, StyleSheet, Text, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import type { Href } from 'expo-router';
import { useAuth } from '@/context/auth-context';
import { konfirmasiHapus as konfirmasiHapusDialog, tampilkanGalat } from '@/lib/dialog';
import { adminHapusRef, adminListRef, adminTambahRef, adminUbahRef } from '@/services/api';
import type { JenisRef, Referensi } from '@/data/types';
import { InputField } from '@/components/InputField';
import { GradientButton } from '@/components/GradientButton';
import AppCard from '@/components/atoms/AppCard';
import { VALID_KELAS } from '@/constants/kelas';
import { COLORS } from '@/components/DashboardParts';

const TAB: { key: JenisRef; label: string; contoh: string }[] = [
  { key: 'kelas', label: 'Kelas', contoh: 'Kelas 7, 8, 9' },
  { key: 'mapel', label: 'Mata pelajaran', contoh: 'Contoh: Matematika' },
];

export default function KelasMapel() {
  const { user, initializing } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [jenis, setJenis] = useState<JenisRef>('kelas');
  const [daftar, setDaftar] = useState<Referensi[]>([]);
  const [memuat, setMemuat] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [galat, setGalat] = useState('');
  const [sukses, setSukses] = useState('');

  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState<Referensi | null>(null);
  const [nama, setNama] = useState('');
  const [errNama, setErrNama] = useState('');
  const [pesan, setPesan] = useState('');
  const [menyimpan, setMenyimpan] = useState(false);

  const info = TAB.find((t) => t.key === jenis)!;
  const isKelasFixed = jenis === 'kelas';

  const muat = useCallback(async () => {
    if (!isAdmin) return;
    setMemuat(true);
    try {
      const rows = await adminListRef(jenis);
      if (jenis === 'kelas') {
        const byName = new Map(rows.map((r) => [r.nama.trim(), r]));
        setDaftar(
          VALID_KELAS.map((k) => {
            const match = byName.get(k);
            return (
              match ?? {
                id: `kelas-${k}`,
                jenis: 'kelas',
                nama: k,
                dipakai: 0,
              }
            );
          }),
        );
      } else {
        setDaftar(rows);
      }
      setGalat('');
    } catch (e) {
      setGalat(e instanceof Error ? e.message : 'Gagal memuat data.');
    } finally {
      setMemuat(false);
    }
  }, [isAdmin, jenis]);

  useFocusEffect(useCallback(() => { muat(); }, [muat]));

  const onRefresh = async () => {
    setRefreshing(true);
    await muat();
    setRefreshing(false);
  };

  const bukaTambah = () => {
    setEditing(null); setNama(''); setErrNama(''); setPesan(''); setModal(true);
  };
  const bukaUbah = (r: Referensi) => {
    setEditing(r); setNama(r.nama); setErrNama(''); setPesan(''); setModal(true);
  };

  const simpan = async () => {
    if (!isAdmin) return;
    if (!nama.trim()) { setErrNama('Nama wajib diisi.'); return; }
    setMenyimpan(true);
    try {
      if (editing) {
        await adminUbahRef(editing.id, nama.trim());
        setSukses(`${info.label} "${nama.trim()}" berhasil diperbarui.`);
      } else {
        await adminTambahRef(jenis, nama.trim());
        setSukses(`${info.label} "${nama.trim()}" berhasil ditambahkan.`);
      }
      setModal(false);
      await muat();
    } catch (err) {
      setPesan(err instanceof Error ? err.message : 'Gagal menyimpan.');
    } finally {
      setMenyimpan(false);
    }
  };

  const konfirmasiHapus = (r: Referensi) => {
    konfirmasiHapusDialog('Hapus', `Hapus "${r.nama}"?`, async () => {
      if (!isAdmin) return;
      try {
        await adminHapusRef(r.id);
        setSukses(`"${r.nama}" telah dihapus.`);
        await muat();
      } catch (err) {
        tampilkanGalat('Gagal menghapus', err instanceof Error ? err.message : 'Terjadi kesalahan.');
      }
    });
  };

  if (initializing) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}><ActivityIndicator color="#2575FC" /></View>
      </SafeAreaView>
    );
  }
  if (!isAdmin) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}>
          <Text style={styles.muted}>Sesi habis atau bukan akun admin.</Text>
          <Pressable onPress={() => router.replace('/login' as Href)} style={{ marginTop: 16 }}>
            <Text style={styles.actText}>Login ulang</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[COLORS.primary]} />}
      >
        <View style={styles.topRow}>
          <Pressable
            onPress={() => router.navigate('/dashboard-admin' as Href)}
            hitSlop={10}
            style={styles.backRow}
          >
            <Ionicons name="arrow-back" size={20} color={COLORS.text} />
            <Text style={styles.back}>Kembali</Text>
          </Pressable>
          {!isKelasFixed ? (
            <Pressable onPress={bukaTambah} style={styles.addBtn} accessibilityRole="button">
              <Text style={styles.addText}>+ Tambah</Text>
            </Pressable>
          ) : null}
        </View>
        <Text style={styles.title}>Kelas & Mapel</Text>
        <Text style={styles.muted}>{daftar.length} {info.label.toLowerCase()} terdaftar</Text>

        {!!sukses && (
          <View style={styles.successBox}>
            <Ionicons name="checkmark-circle" size={17} color={COLORS.green} />
            <Text style={styles.successText}>{sukses}</Text>
            <Pressable onPress={() => setSukses('')} hitSlop={8}>
              <Ionicons name="close" size={16} color={COLORS.green} />
            </Pressable>
          </View>
        )}

        <View style={styles.chips}>
          {TAB.map((t) => (
            <Pressable
              key={t.key}
              onPress={() => setJenis(t.key)}
              style={[styles.chip, jenis === t.key && styles.chipOn]}
            >
              <Text style={[styles.chipText, jenis === t.key && styles.chipTextOn]}>{t.label}</Text>
            </Pressable>
          ))}
        </View>

        {memuat && <ActivityIndicator size="large" color={COLORS.primary} style={{ marginVertical: 20 }} />}
        {!!galat && <Text style={styles.error}>{galat}</Text>}
        {!memuat && !galat && daftar.length === 0 && (
          <Text style={[styles.muted, { marginTop: 24, textAlign: 'center' }]}>Belum ada data.</Text>
        )}

        {isKelasFixed ? (
          <View style={styles.fixedInfoBox}>
            <Ionicons name="lock-closed" size={16} color={COLORS.primary} />
            <Text style={styles.fixedInfoText}>
              Sekolah hanya menggunakan 3 kelas tetap: Kelas 7, Kelas 8, dan Kelas 9 (tanpa kelas tambahan).
            </Text>
          </View>
        ) : null}

        {daftar.map((r) => (
          <AppCard key={r.id} style={styles.row} padding={16} radius={18}>
            <Pressable style={{ flex: 1 }} onPress={() => { if (!isKelasFixed) bukaUbah(r); }}>
              <Text style={styles.name}>{isKelasFixed ? `Kelas ${r.nama}` : r.nama}</Text>
              <Text style={styles.sub}>
                {r.dipakai > 0 ? `Dipakai ${r.dipakai} data` : 'Belum dipakai'}
              </Text>
            </Pressable>
            {isKelasFixed ? (
              <View style={styles.fixedTag}>
                <Text style={styles.fixedTagText}>Tetap</Text>
              </View>
            ) : (
              <>
                <Pressable onPress={() => bukaUbah(r)} hitSlop={8} style={styles.act}>
                  <Text style={styles.actText}>Ubah</Text>
                </Pressable>
                <Pressable onPress={() => konfirmasiHapus(r)} hitSlop={8} style={styles.act}>
                  <Text style={[styles.actText, { color: COLORS.red }]}>Hapus</Text>
                </Pressable>
              </>
            )}
          </AppCard>
        ))}
      </ScrollView>

      <Modal visible={modal} animationType="slide" transparent onRequestClose={() => setModal(false)}>
        <View style={styles.overlay}>
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.sheetWrap}>
            <View style={styles.sheet}>
              <Text style={styles.sheetTitle}>
                {editing ? 'Ubah' : 'Tambah'} {info.label}
              </Text>
              <InputField
                label={`Nama ${info.label.toLowerCase()}`}
                placeholder={info.contoh}
                value={nama}
                onChangeText={(v) => { setNama(v); setErrNama(''); setPesan(''); }}
                error={errNama}
              />
              {editing && editing.dipakai > 0 && (
                <Text style={styles.muted}>
                  Nama di {editing.dipakai} akun/ujian yang memakainya ikut berubah.
                </Text>
              )}
              {!!pesan && <Text style={styles.error}>{pesan}</Text>}
              <View style={{ marginTop: 12 }}>
                <GradientButton text={menyimpan ? 'Menyimpan…' : 'Simpan'} onPress={menyimpan ? () => {} : simpan} />
              </View>
              <Pressable onPress={() => setModal(false)} style={styles.cancel} disabled={menyimpan}>
                <Text style={styles.actText}>Batal</Text>
              </Pressable>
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
  content: { padding: 24, paddingBottom: 48 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  backRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  back: { fontFamily: 'Inter_600SemiBold', fontSize: 14, color: COLORS.text },
  successBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#E8FBEF',
    borderRadius: 14,
    padding: 12,
    marginTop: 12,
  },
  successText: { flex: 1, fontFamily: 'Inter_600SemiBold', fontSize: 12, color: COLORS.green },
  addBtn: { backgroundColor: COLORS.primary, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 999 },
  addText: { fontFamily: 'Inter_600SemiBold', fontSize: 13, color: '#FFFFFF' },
  title: { fontFamily: 'Inter_700Bold', fontSize: 24, color: COLORS.text },
  muted: { fontFamily: 'Inter_400Regular', fontSize: 13, color: COLORS.muted, marginTop: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 16 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0' },
  chipOn: { backgroundColor: COLORS.soft, borderColor: COLORS.primary },
  chipText: { fontFamily: 'Inter_500Medium', fontSize: 13, color: COLORS.muted },
  chipTextOn: { color: COLORS.primary, fontFamily: 'Inter_600SemiBold' },
  row: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  name: { fontFamily: 'Inter_600SemiBold', fontSize: 14, color: COLORS.text },
  sub: { fontFamily: 'Inter_400Regular', fontSize: 12, color: COLORS.muted, marginTop: 2 },
  act: { paddingHorizontal: 8, paddingVertical: 4 },
  actText: { fontFamily: 'Inter_600SemiBold', fontSize: 12, color: COLORS.primary },
  error: { fontFamily: 'Inter_500Medium', fontSize: 13, color: COLORS.red, marginVertical: 8 },
  overlay: { flex: 1, backgroundColor: 'rgba(15,23,42,0.45)', justifyContent: 'flex-end' },
  sheetWrap: { width: '100%' },
  sheet: { backgroundColor: COLORS.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 24 },
  sheetTitle: { fontFamily: 'Inter_700Bold', fontSize: 18, color: COLORS.text, marginBottom: 12 },
  cancel: { alignSelf: 'center', paddingVertical: 14 },
  fixedInfoBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#EFF6FF',
    borderRadius: 14,
    padding: 12,
    marginBottom: 12,
  },
  fixedInfoText: {
    flex: 1,
    fontFamily: 'Inter_500Medium',
    fontSize: 12,
    color: '#1E40AF',
    lineHeight: 17,
  },
  fixedTag: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  fixedTagText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 11,
    color: COLORS.primary,
  },
});