import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import type { Href } from 'expo-router';

import { Card } from '@/components/card';
import { InputField } from '@/components/InputField';
import { GradientButton } from '@/components/GradientButton';
import { KelasPicker } from '@/components/KelasPicker';
import { isValidKelas, normalizeKelas } from '@/constants/kelas';
import { ROLE_HOME } from '@/constants/roles';
import { useAuth } from '@/context/auth-context';
import {
  googleRegistrationService,
  type GoogleRegistrationRequest,
} from '@/services/googleRegistrationService';

type RegisterTab = 'register' | 'link';

export default function GoogleRegisterScreen() {
  const { pendingGoogle, user, refreshGoogleApproval, linkGoogleWithCredentials, logout } = useAuth();

  const [tab, setTab] = useState<RegisterTab>('register');
  const [loading, setLoading] = useState(true);
  const [existingReq, setExistingReq] = useState<GoogleRegistrationRequest | null>(null);

  // Form Daftar Siswa Baru
  const [nama, setNama] = useState('');
  const [username, setUsername] = useState('');
  const [kelas, setKelas] = useState('');
  const [password, setPassword] = useState('');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Form Tautkan Akun Lama (untuk semua peran yang belum tertaut Google)
  const [linkUsername, setLinkUsername] = useState('');
  const [linkPassword, setLinkPassword] = useState('');
  const [linkErrors, setLinkErrors] = useState<Record<string, string>>({});
  const [linking, setLinking] = useState(false);

  const [submitErr, setSubmitErr] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [checking, setChecking] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  useEffect(() => {
    if (user) {
      router.replace(ROLE_HOME[user.role]);
    }
  }, [user]);

  useEffect(() => {
    let active = true;
    (async () => {
      if (!pendingGoogle) {
        if (active) setLoading(false);
        return;
      }
      try {
        const req = await googleRegistrationService.getMyRequest(
          pendingGoogle.authUserId,
          pendingGoogle.email,
        );
        if (!active) return;
        setExistingReq(req);
        setNama(req?.nama ?? pendingGoogle.suggestedName ?? '');
        setUsername(req?.username ?? '');
        if (req) {
          setKelas(req.kelas ? normalizeKelas(req.kelas, '7') : '');
          setNotes(req.notes ?? '');
        }
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [pendingGoogle]);

  const handleSubmit = useCallback(async () => {
    if (!pendingGoogle || submitting) return;

    const nextErr: Record<string, string> = {};
    if (nama.trim().length < 2) nextErr.nama = 'Nama lengkap minimal 2 huruf.';
    if (username.trim().length < 3) nextErr.username = 'NISN minimal 3 karakter.';
    if (!isValidKelas(kelas)) nextErr.kelas = 'Pilih kelas 7, 8, atau 9.';
    if (password.length < 6) nextErr.password = 'Kata sandi minimal 6 karakter.';

    setErrors(nextErr);
    if (Object.keys(nextErr).length > 0) return;

    setSubmitting(true);
    setSubmitErr('');
    setStatusMsg('');
    try {
      const saved = await googleRegistrationService.submitRequest({
        authUserId: pendingGoogle.authUserId,
        email: pendingGoogle.email,
        nama,
        username,
        kelas,
        password,
        notes: notes.trim() || null,
      });
      setExistingReq(saved);
      setStatusMsg('Pendaftaran siswa sudah terkirim! Tunggu persetujuan dari Admin sekolah ya.');
    } catch (e) {
      setSubmitErr(e instanceof Error ? e.message : 'Gagal mengirim pendaftaran.');
    } finally {
      setSubmitting(false);
    }
  }, [pendingGoogle, submitting, nama, username, kelas, password, notes]);

  const handleLinkAccount = useCallback(async () => {
    if (!pendingGoogle || linking) return;

    const nextErr: Record<string, string> = {};
    if (linkUsername.trim().length < 3) nextErr.username = 'Masukkan NISN atau username akunmu.';
    if (!linkPassword) nextErr.password = 'Masukkan kata sandi akun sekolahmu.';

    setLinkErrors(nextErr);
    if (Object.keys(nextErr).length > 0) return;

    setLinking(true);
    setSubmitErr('');
    setStatusMsg('');
    try {
      const linked = await linkGoogleWithCredentials(linkUsername, linkPassword);
      router.replace(ROLE_HOME[linked.role]);
    } catch (e) {
      setSubmitErr(e instanceof Error ? e.message : 'Gagal menautkan akun Google.');
    } finally {
      setLinking(false);
    }
  }, [pendingGoogle, linking, linkUsername, linkPassword, linkGoogleWithCredentials]);

  const handleCheckApproval = async () => {
    setChecking(true);
    setStatusMsg('');
    setSubmitErr('');
    try {
      const res = await refreshGoogleApproval();
      if (res.status === 'success') {
        router.replace(ROLE_HOME[res.user.role]);
        return;
      }
      if (pendingGoogle) {
        const req = await googleRegistrationService.getMyRequest(
          pendingGoogle.authUserId,
          pendingGoogle.email,
        );
        setExistingReq(req);
      }
      setStatusMsg('Pendaftaranmu masih diperiksa Admin sekolah. Coba cek lagi sebentar lagi ya.');
    } catch (e) {
      setSubmitErr(e instanceof Error ? e.message : 'Gagal memeriksa status akun.');
    } finally {
      setChecking(false);
    }
  };

  const handleCancelRequest = async () => {
    if (!pendingGoogle) return;
    await googleRegistrationService.cancelMyRequest(
      pendingGoogle.authUserId,
      pendingGoogle.email,
    );
    setExistingReq(null);
    setStatusMsg('Pendaftaran dibatalkan. Kamu bisa mengisi ulang datamu di bawah ini.');
  };

  const handleSwitchAccount = async () => {
    await logout();
    router.replace('/login' as Href);
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#2575FC" />
          <Text style={styles.muted}>Memuat formulir...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!pendingGoogle) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.center}>
          <Ionicons name="logo-google" size={38} color="#2575FC" />
          <Text style={styles.title}>Akun Google Belum Aktif</Text>
          <Text style={styles.subtitle}>
            Silakan masuk kembali menggunakan akun Google dari halaman Masuk.
          </Text>
          <View style={{ width: '100%', maxWidth: 280, marginTop: 20 }}>
            <GradientButton text="Kembali ke Halaman Masuk" onPress={() => router.replace('/login' as Href)} />
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.topRow}>
            <Pressable onPress={handleSwitchAccount} style={styles.backBtn} hitSlop={10}>
              <Ionicons name="arrow-back" size={20} color="#0F172A" />
              <Text style={styles.backText}>Ganti Akun</Text>
            </Pressable>
            <View style={styles.googlePill}>
              <Ionicons name="checkmark-circle" size={14} color="#16A34A" />
              <Text style={styles.googlePillText}>Google Terhubung</Text>
            </View>
          </View>

          <Text style={styles.title}>
            {tab === 'register' ? 'Daftar Akun Siswa' : 'Tautkan Akun Sekolah'}
          </Text>
          <Text style={styles.subtitle}>
            {tab === 'register'
              ? 'Akun Google ini belum terdaftar. Daftar sebagai siswa baru, atau tautkan ke akun sekolah yang sudah kamu miliki.'
              : 'Sudah punya akun sekolah yang belum terhubung Google? Masukkan NISN/username dan kata sandi untuk menautkannya.'}
          </Text>

          {/* Identitas Google */}
          <View style={styles.emailBanner}>
            <View style={styles.gIcon}>
              <Text style={styles.gIconText}>G</Text>
            </View>
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={styles.emailLabel}>Akun Google yang Dipakai</Text>
              <Text style={styles.emailValue} numberOfLines={1}>
                {pendingGoogle.email}
              </Text>
            </View>
          </View>

          {/* Tab Switcher: Daftar Siswa vs Tautkan Akun */}
          <View style={styles.tabRow}>
            <Pressable
              onPress={() => {
                setTab('register');
                setSubmitErr('');
                setStatusMsg('');
              }}
              style={[styles.tabBtn, tab === 'register' && styles.tabBtnActive]}
            >
              <Ionicons
                name="person-add-outline"
                size={16}
                color={tab === 'register' ? '#0F6BFF' : '#64748B'}
              />
              <Text style={[styles.tabText, tab === 'register' && styles.tabTextActive]}>
                Daftar Siswa Baru
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setTab('link');
                setSubmitErr('');
                setStatusMsg('');
              }}
              style={[styles.tabBtn, tab === 'link' && styles.tabBtnActive]}
            >
              <Ionicons
                name="link-outline"
                size={16}
                color={tab === 'link' ? '#0F6BFF' : '#64748B'}
              />
              <Text style={[styles.tabText, tab === 'link' && styles.tabTextActive]}>
                Tautkan Akun
              </Text>
            </Pressable>
          </View>

          {statusMsg ? (
            <View style={styles.infoBox}>
              <Ionicons name="information-circle" size={18} color="#0F6BFF" />
              <Text style={styles.infoText}>{statusMsg}</Text>
            </View>
          ) : null}

          {submitErr ? (
            <View style={styles.errBox}>
              <Ionicons name="alert-circle" size={18} color="#DC2626" />
              <Text style={styles.errText}>{submitErr}</Text>
            </View>
          ) : null}

          {tab === 'link' ? (
            <Card style={styles.cardPad}>
              <View style={styles.hintBanner}>
                <Ionicons name="shield-checkmark-outline" size={18} color="#0F6BFF" />
                <Text style={styles.hintBannerText}>
                  Berlaku untuk akun Siswa, Guru, maupun Admin yang sudah dibuat oleh sekolah tetapi belum tertaut akun Google.
                </Text>
              </View>

              <InputField
                label="NISN / Username"
                placeholder="Masukkan NISN atau username akunmu"
                autoCapitalize="none"
                value={linkUsername}
                onChangeText={(v) => {
                  setLinkUsername(v);
                  setLinkErrors((p) => ({ ...p, username: '' }));
                }}
                error={linkErrors.username}
              />

              <InputField
                label="Kata Sandi Akun"
                placeholder="Masukkan kata sandi akun sekolahmu"
                isPassword
                value={linkPassword}
                onChangeText={(v) => {
                  setLinkPassword(v);
                  setLinkErrors((p) => ({ ...p, password: '' }));
                }}
                error={linkErrors.password}
              />

              <View style={{ marginTop: 8 }}>
                <GradientButton
                  text={linking ? 'Menautkan Akun...' : 'Tautkan & Masuk Sekarang'}
                  onPress={handleLinkAccount}
                />
              </View>
            </Card>
          ) : existingReq && existingReq.status === 'pending' ? (
            <Card style={styles.cardPad}>
              <View style={styles.pendingIcon}>
                <Ionicons name="time-outline" size={34} color="#D97706" />
              </View>
              <Text style={styles.pendingTitle}>Menunggu Persetujuan Sekolah</Text>
              <Text style={styles.pendingDesc}>
                Pendaftaran siswa atas nama <Text style={styles.bold}>{existingReq.nama}</Text> sudah kami terima. Kamu bisa langsung masuk setelah disetujui Admin sekolah.
              </Text>

              <View style={styles.summaryBox}>
                <Text style={styles.summaryLine}>Peran: Siswa</Text>
                <Text style={styles.summaryLine}>NISN: {existingReq.username}</Text>
                {existingReq.kelas ? <Text style={styles.summaryLine}>Kelas: {existingReq.kelas}</Text> : null}
              </View>

              <View style={{ width: '100%', gap: 10, marginTop: 18 }}>
                <GradientButton
                  text={checking ? 'Memeriksa...' : 'Cek Status Persetujuan'}
                  onPress={handleCheckApproval}
                />
                <Pressable onPress={handleCancelRequest} style={styles.outlineBtn}>
                  <Text style={styles.outlineBtnText}>Ubah / Batalkan Pendaftaran</Text>
                </Pressable>
                <Pressable onPress={handleSwitchAccount} style={styles.ghostBtn}>
                  <Text style={styles.ghostBtnText}>Keluar & Kembali ke Halaman Masuk</Text>
                </Pressable>
              </View>
            </Card>
          ) : (
            <Card style={styles.cardPad}>
              {existingReq?.status === 'rejected' ? (
                <View style={styles.errBox}>
                  <Ionicons name="close-circle" size={18} color="#DC2626" />
                  <Text style={styles.errText}>
                    Pendaftaran sebelumnya ditolak: {existingReq.rejection_reason ?? 'Periksa kembali datamu ya.'}
                  </Text>
                </View>
              ) : null}

              <View style={styles.hintBanner}>
                <Ionicons name="school-outline" size={18} color="#0F6BFF" />
                <Text style={styles.hintBannerText}>
                  Pendaftaran mandiri khusus untuk siswa. Akun Guru dan Admin hanya dibuat & diaktifkan oleh Admin sekolah.
                </Text>
              </View>

              <InputField
                label="Nama Lengkap"
                placeholder="Masukkan nama lengkapmu"
                value={nama}
                onChangeText={(v) => {
                  setNama(v);
                  setErrors((p) => ({ ...p, nama: '' }));
                }}
                error={errors.nama}
              />

              <InputField
                label="NISN"
                placeholder="Contoh: 2488010005"
                keyboardType="numeric"
                value={username}
                onChangeText={(v) => {
                  setUsername(v);
                  setErrors((p) => ({ ...p, username: '' }));
                }}
                error={errors.username}
              />

              <KelasPicker
                label="Kelas"
                value={kelas}
                onChange={(v) => {
                  setKelas(v);
                  setErrors((p) => ({ ...p, kelas: '' }));
                }}
                error={errors.kelas}
              />

              <InputField
                label="Kata Sandi"
                placeholder="Buat kata sandi minimal 6 karakter"
                isPassword
                value={password}
                onChangeText={(v) => {
                  setPassword(v);
                  setErrors((p) => ({ ...p, password: '' }));
                }}
                error={errors.password}
              />

              <InputField
                label="Catatan untuk Admin (opsional)"
                placeholder="Misal: Siswa pindahan kelas 7"
                value={notes}
                onChangeText={setNotes}
              />

              <View style={{ marginTop: 8 }}>
                <GradientButton
                  text={submitting ? 'Mengirim Pendaftaran...' : 'Daftar sebagai Siswa'}
                  onPress={handleSubmit}
                />
              </View>
            </Card>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#F8FAFC' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, gap: 10 },
  muted: { fontSize: 13, color: '#64748B' },
  scroll: { paddingHorizontal: 22, paddingTop: 14, paddingBottom: 44 },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  backBtn: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  backText: { fontSize: 14, fontWeight: '600', color: '#0F172A' },
  googlePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#E8FBEF',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  googlePillText: { fontSize: 11, fontWeight: '700', color: '#16A34A' },
  title: { fontSize: 26, fontWeight: '800', color: '#0F172A' },
  subtitle: { fontSize: 13, color: '#64748B', marginTop: 4, lineHeight: 19, marginBottom: 14 },
  emailBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2EEFF',
    marginBottom: 14,
  },
  gIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#EAF2FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  gIconText: { fontSize: 20, fontWeight: '800', color: '#2575FC' },
  emailLabel: { fontSize: 11, color: '#64748B', fontWeight: '600' },
  emailValue: { fontSize: 14, color: '#0F172A', fontWeight: '700', marginTop: 2 },
  tabRow: {
    flexDirection: 'row',
    backgroundColor: '#EAF2FF',
    borderRadius: 14,
    padding: 4,
    marginBottom: 16,
    gap: 4,
  },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 11,
  },
  tabBtnActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 2,
  },
  tabText: { fontSize: 12, fontWeight: '600', color: '#64748B' },
  tabTextActive: { color: '#0F6BFF', fontWeight: '700' },
  hintBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: '#F0F7FF',
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
  },
  hintBannerText: { flex: 1, fontSize: 12, color: '#1E3A8A', lineHeight: 18 },
  infoBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#EAF2FF',
    padding: 12,
    borderRadius: 14,
    marginBottom: 14,
  },
  infoText: { flex: 1, fontSize: 12, fontWeight: '600', color: '#0F6BFF' },
  errBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FEE2E2',
    padding: 12,
    borderRadius: 14,
    marginBottom: 14,
  },
  errText: { flex: 1, fontSize: 12, fontWeight: '600', color: '#DC2626' },
  cardPad: { padding: 20 },
  pendingIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#FEF3C7',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginBottom: 14,
  },
  pendingTitle: { fontSize: 19, fontWeight: '800', color: '#0F172A', textAlign: 'center' },
  pendingDesc: { fontSize: 13, color: '#475569', textAlign: 'center', lineHeight: 20, marginTop: 8 },
  bold: { fontWeight: '700', color: '#0F172A' },
  summaryBox: {
    backgroundColor: '#F8FBFF',
    borderRadius: 14,
    padding: 12,
    marginTop: 14,
    borderWidth: 1,
    borderColor: '#E2EEFF',
    gap: 4,
  },
  summaryLine: { fontSize: 12, color: '#334155', fontWeight: '600' },
  outlineBtn: {
    height: 46,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#BFDBFE',
    backgroundColor: '#F8FBFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  outlineBtnText: { fontSize: 13, fontWeight: '700', color: '#0F6BFF' },
  ghostBtn: { height: 42, alignItems: 'center', justifyContent: 'center' },
  ghostBtnText: { fontSize: 13, fontWeight: '600', color: '#64748B' },
});
