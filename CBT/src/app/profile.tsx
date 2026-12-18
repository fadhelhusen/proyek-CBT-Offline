import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { router, useFocusEffect } from 'expo-router';
import type { Href } from 'expo-router';

import { useAuth } from '@/context/auth-context';
import { ROLE_LABEL } from '@/constants/roles';
import { konfirmasiHapus } from '@/lib/dialog';
import { avatarService } from '@/services/avatarService';
import { examEngineService } from '@/services/examEngineService';
import { InputField } from '@/components/InputField';
import { GradientButton } from '@/components/GradientButton';

const COLORS = {
  blue: '#0F6BFF',
  blueLight: '#5AA2FF',
  ink: '#172033',
  mute: '#64748B',
  red: '#DC2626',
  green: '#16A34A',
  white: '#FFFFFF',
  background: '#F3F7FF',
};

function inisial(nama: string): string {
  const huruf = nama
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((kata) => kata[0]?.toUpperCase() ?? '')
    .join('');

  return huruf || '?';
}

export default function ProfilScreen() {
  const { user, logout, linkGoogleForCurrentUser } = useAuth();

  const [avatarUri, setAvatarUri] = useState<string | null>(null);
  const [showAvatarModal, setShowAvatarModal] = useState(false);
  const [pickingAvatar, setPickingAvatar] = useState(false);

  // Modal Ubah Password
  const [showPwModal, setShowPwModal] = useState(false);
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwError, setPwError] = useState('');
  const [savingPw, setSavingPw] = useState(false);

  // Modal Tautkan Akun Google
  const [showLinkModal, setShowLinkModal] = useState(false);
  const [linkPassword, setLinkPassword] = useState('');
  const [linkError, setLinkError] = useState('');
  const [linkingGoogle, setLinkingGoogle] = useState(false);

  // Modal Info Aplikasi
  const [showInfoModal, setShowInfoModal] = useState(false);

  // Feedback banner
  const [banner, setBanner] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (user?.id) {
        avatarService.getLocalAvatar(user.id).then(setAvatarUri);
      }
    }, [user]),
  );

  const handlePickAvatar = async (source: 'camera' | 'library') => {
    if (!user?.id) return;
    setPickingAvatar(true);
    setBanner(null);
    try {
      const next = await avatarService.pickAvatar(user.id, source);
      if (next) {
        setAvatarUri(next);
        setShowAvatarModal(false);
        setBanner({ tone: 'ok', text: 'Foto profil berhasil diperbarui.' });
      }
    } catch (e) {
      setBanner({
        tone: 'err',
        text: e instanceof Error ? e.message : 'Gagal memilih foto profil.',
      });
    } finally {
      setPickingAvatar(false);
    }
  };

  const handleRemoveAvatar = async () => {
    if (!user?.id) return;
    await avatarService.removeAvatar(user.id);
    setAvatarUri(null);
    setShowAvatarModal(false);
    setBanner({ tone: 'ok', text: 'Foto profil dihapus.' });
  };

  const needsOldPassword = user?.role === 'siswa' || !user?.email;

  const handleChangePassword = async () => {
    if (!user) return;
    setPwError('');
    if (needsOldPassword && !oldPassword) {
      setPwError('Masukkan kata sandi lamamu dulu ya.');
      return;
    }
    if (newPassword.length < 6) {
      setPwError('Kata sandi baru minimal 6 karakter.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError('Konfirmasi kata sandi baru belum cocok.');
      return;
    }

    setSavingPw(true);
    try {
      const res = await examEngineService.changeUserPassword({
        user,
        oldPassword,
        newPassword,
      });
      setOldPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setShowPwModal(false);
      setBanner({ tone: 'ok', text: res.message });
    } catch (e) {
      setPwError(e instanceof Error ? e.message : 'Gagal mengubah password.');
    } finally {
      setSavingPw(false);
    }
  };

  const handleLinkGoogle = async () => {
    if (!user || linkingGoogle) return;
    setLinkError('');
    if (!linkPassword) {
      setLinkError('Masukkan kata sandi akunmu dulu untuk konfirmasi ya.');
      return;
    }

    setLinkingGoogle(true);
    try {
      const updated = await linkGoogleForCurrentUser(linkPassword);
      setLinkPassword('');
      setShowLinkModal(false);
      setBanner({
        tone: 'ok',
        text: `Akun Google ${updated.email ?? ''} berhasil ditautkan! Mulai sekarang kamu juga bisa masuk pakai Google.`,
      });
    } catch (e) {
      setLinkError(e instanceof Error ? e.message : 'Gagal menautkan akun Google.');
    } finally {
      setLinkingGoogle(false);
    }
  };

  const handleLogout = () => {
    konfirmasiHapus(
      'Keluar Akun',
      'Apakah kamu yakin ingin keluar dari aplikasi?',
      async () => {
        await logout();
        router.replace('/login' as Href);
      },
      'Keluar',
    );
  };

  const cardHeaderLabel =
    user?.role === 'admin'
      ? 'KARTU ADMIN SEKOLAH'
      : user?.role === 'guru'
        ? 'KARTU GURU / PENGAWAS'
        : 'KARTU PESERTA UJIAN';

  const idLabel = user?.role === 'siswa' ? 'NISN' : 'Username';
  const extraLabel =
    user?.role === 'siswa'
      ? `Kelas ${user?.kelas ?? '-'}`
      : user?.role === 'guru'
        ? `Pengampu ${user?.mapel ?? '-'}`
        : 'Administrator CBT';

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="dark-content" />
      <ScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.title}>Profil</Text>
        <Text style={styles.subtitle}>
          {user ? `Akun ${ROLE_LABEL[user.role]} • Kelola identitas & keamanan` : 'Identitas akun CBT'}
        </Text>

        {banner ? (
          <View
            style={[
              styles.bannerBox,
              { backgroundColor: banner.tone === 'ok' ? '#E8FBEF' : '#FEE2E2' },
            ]}
          >
            <Ionicons
              name={banner.tone === 'ok' ? 'checkmark-circle' : 'alert-circle'}
              size={18}
              color={banner.tone === 'ok' ? COLORS.green : COLORS.red}
            />
            <Text
              style={[
                styles.bannerText,
                { color: banner.tone === 'ok' ? COLORS.green : COLORS.red },
              ]}
            >
              {banner.text}
            </Text>
          </View>
        ) : null}

        {/* Kartu Identitas Digital */}
        <View style={styles.profileCard}>
          <View style={styles.cardHeader}>
            <Text style={styles.headerText}>{cardHeaderLabel}</Text>
            <View style={styles.rolePill}>
              <Text style={styles.rolePillText}>
                {user ? ROLE_LABEL[user.role].toUpperCase() : 'SISWA'}
              </Text>
            </View>
          </View>

          <View style={styles.studentInfo}>
            <Pressable onPress={() => setShowAvatarModal(true)} style={styles.avatarWrap}>
              {avatarUri ? (
                <Image source={{ uri: avatarUri }} style={styles.avatarImage} />
              ) : (
                <View style={styles.avatarFallback}>
                  <Text style={styles.avatarInitials}>{inisial(user?.nama ?? '')}</Text>
                </View>
              )}
              <View style={styles.camBadge}>
                <Ionicons name="camera" size={12} color="#FFFFFF" />
              </View>
            </Pressable>

            <View style={{ flex: 1, marginLeft: 16 }}>
              <Text style={styles.studentName}>{user?.nama ?? '-'}</Text>
              <Text style={styles.studentMeta}>
                {idLabel}: {user?.username ?? '-'}
              </Text>
              <Text style={styles.studentMeta}>{extraLabel}</Text>
            </View>
          </View>
        </View>

        {/* Menu Pengaturan Akun */}
        <View style={styles.menuCard}>
          <TouchableOpacity
            style={styles.menuRow}
            activeOpacity={0.75}
            onPress={() => setShowAvatarModal(true)}
          >
            <View style={styles.menuIcon}>
              <Ionicons name="image-outline" size={20} color={COLORS.blue} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.menuTitle}>Ubah Foto Profil</Text>
              <Text style={styles.menuSub}>Pilih dari galeri atau ambil dengan kamera</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
          </TouchableOpacity>

          <View style={styles.divider} />

          <TouchableOpacity
            style={styles.menuRow}
            activeOpacity={0.75}
            onPress={() => {
              setPwError('');
              setOldPassword('');
              setNewPassword('');
              setConfirmPassword('');
              setShowPwModal(true);
            }}
          >
            <View style={styles.menuIcon}>
              <Ionicons name="lock-closed-outline" size={20} color={COLORS.blue} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.menuTitle}>Ubah Kata Sandi</Text>
              <Text style={styles.menuSub}>
                Ganti kata sandi secara berkala agar akunmu tetap aman
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
          </TouchableOpacity>

          <View style={styles.divider} />

          {/* Status & Tautan Akun Google */}
          {user?.email ? (
            <View style={styles.menuRow}>
              <View style={[styles.menuIcon, { backgroundColor: '#E8FBEF' }]}>
                <Ionicons name="logo-google" size={20} color={COLORS.green} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.menuTitle}>Akun Google Tertaut</Text>
                <Text style={styles.menuSub} numberOfLines={1}>
                  {user.email}
                </Text>
              </View>
              <Ionicons name="checkmark-circle" size={20} color={COLORS.green} />
            </View>
          ) : (
            <TouchableOpacity
              style={styles.menuRow}
              activeOpacity={0.75}
              onPress={() => {
                setLinkPassword('');
                setLinkError('');
                setShowLinkModal(true);
              }}
            >
              <View style={styles.menuIcon}>
                <Ionicons name="logo-google" size={20} color={COLORS.blue} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.menuTitle}>Tautkan Akun Google</Text>
                <Text style={styles.menuSub}>
                  Hubungkan akun Google agar kamu bisa masuk lebih cepat
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
            </TouchableOpacity>
          )}

          {user?.role === 'guru' ? (
            <>
              <View style={styles.divider} />
              <TouchableOpacity
                style={styles.menuRow}
                activeOpacity={0.75}
                onPress={() => router.push('/verifikasi-wajah' as Href)}
              >
                <View style={styles.menuIcon}>
                  <Ionicons name="scan-outline" size={20} color={COLORS.blue} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.menuTitle}>Verifikasi Wajah Pengawas</Text>
                  <Text style={styles.menuSub}>Kelola data wajah pengawas di HP ini</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
              </TouchableOpacity>
            </>
          ) : null}

          <View style={styles.divider} />

          <TouchableOpacity
            style={styles.menuRow}
            activeOpacity={0.75}
            onPress={() => setShowInfoModal(true)}
          >
            <View style={styles.menuIcon}>
              <Ionicons name="information-circle-outline" size={20} color={COLORS.blue} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.menuTitle}>Tentang Aplikasi</Text>
              <Text style={styles.menuSub}>
                Versi {Constants.expoConfig?.version ?? '1.0.0'} • Ujian Lancar Tanpa Internet
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
          </TouchableOpacity>
        </View>

        {/* Tombol Keluar */}
        <TouchableOpacity style={styles.logoutBtn} activeOpacity={0.8} onPress={handleLogout}>
          <Ionicons name="log-out-outline" size={20} color={COLORS.red} />
          <Text style={styles.logoutText}>Keluar dari Akun</Text>
        </TouchableOpacity>
      </ScrollView>

      {/* Modal Foto Profil */}
      <Modal
        visible={showAvatarModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowAvatarModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Foto Profil</Text>
            <Text style={styles.modalSub}>Fotomu tersimpan dengan aman di HP ini.</Text>

            {pickingAvatar ? (
              <ActivityIndicator color={COLORS.blue} style={{ marginVertical: 20 }} />
            ) : (
              <View style={{ width: '100%', gap: 10, marginTop: 16 }}>
                <Pressable style={styles.optBtn} onPress={() => handlePickAvatar('camera')}>
                  <Ionicons name="camera-outline" size={18} color={COLORS.blue} />
                  <Text style={styles.optBtnText}>Ambil Foto dari Kamera</Text>
                </Pressable>
                <Pressable style={styles.optBtn} onPress={() => handlePickAvatar('library')}>
                  <Ionicons name="images-outline" size={18} color={COLORS.blue} />
                  <Text style={styles.optBtnText}>Pilih dari Galeri</Text>
                </Pressable>
                {avatarUri ? (
                  <Pressable style={styles.optBtnDanger} onPress={handleRemoveAvatar}>
                    <Ionicons name="trash-outline" size={18} color={COLORS.red} />
                    <Text style={styles.optBtnDangerText}>Hapus Foto Profil</Text>
                  </Pressable>
                ) : null}
              </View>
            )}

            <Pressable onPress={() => setShowAvatarModal(false)} style={styles.cancelBtn}>
              <Text style={styles.cancelText}>Tutup</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Modal Ubah Password */}
      <Modal
        visible={showPwModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowPwModal(false)}
      >
        <KeyboardAvoidingView
          style={styles.modalBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.modalCard}>
            <View style={styles.rowBetween}>
              <Text style={styles.modalTitle}>Ubah Kata Sandi</Text>
              <Pressable onPress={() => setShowPwModal(false)} hitSlop={10}>
                <Ionicons name="close" size={22} color={COLORS.mute} />
              </Pressable>
            </View>
            <Text style={styles.modalSub}>
              {needsOldPassword
                ? 'Masukkan kata sandi lama dan kata sandi baru (minimal 6 karakter).'
                : 'Masukkan kata sandi baru untuk akunmu (minimal 6 karakter).'}
            </Text>

            <View style={{ width: '100%', marginTop: 14 }}>
              {needsOldPassword ? (
                <InputField
                  label="Kata Sandi Lama"
                  placeholder="Masukkan kata sandi saat ini"
                  isPassword
                  value={oldPassword}
                  onChangeText={(v) => {
                    setOldPassword(v);
                    setPwError('');
                  }}
                />
              ) : null}
              <InputField
                label="Kata Sandi Baru"
                placeholder="Minimal 6 karakter"
                isPassword
                value={newPassword}
                onChangeText={(v) => {
                  setNewPassword(v);
                  setPwError('');
                }}
              />
              <InputField
                label="Ulangi Kata Sandi Baru"
                placeholder="Ketik ulang kata sandi baru"
                isPassword
                value={confirmPassword}
                onChangeText={(v) => {
                  setConfirmPassword(v);
                  setPwError('');
                }}
                error={pwError}
              />
            </View>

            <View style={{ width: '100%', marginTop: 10 }}>
              <GradientButton
                text={savingPw ? 'Menyimpan...' : 'Simpan Kata Sandi Baru'}
                onPress={handleChangePassword}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Modal Tautkan Akun Google */}
      <Modal
        visible={showLinkModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowLinkModal(false)}
      >
        <KeyboardAvoidingView
          style={styles.modalBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.modalCard}>
            <View style={styles.rowBetween}>
              <Text style={styles.modalTitle}>Tautkan Akun Google</Text>
              <Pressable onPress={() => setShowLinkModal(false)} hitSlop={10}>
                <Ionicons name="close" size={22} color={COLORS.mute} />
              </Pressable>
            </View>
            <Text style={styles.modalSub}>
              Masukkan kata sandi akunmu dulu untuk memastikan ini benar kamu, lalu pilih akun Google yang ingin ditautkan.
            </Text>

            <View style={{ width: '100%', marginTop: 14 }}>
              <InputField
                label="Kata Sandi Akun"
                placeholder="Masukkan kata sandi saat ini"
                isPassword
                value={linkPassword}
                onChangeText={(v) => {
                  setLinkPassword(v);
                  setLinkError('');
                }}
                error={linkError}
              />
            </View>

            <View style={{ width: '100%', marginTop: 10 }}>
              <GradientButton
                text={linkingGoogle ? 'Menghubungkan Google...' : 'Pilih Akun Google'}
                onPress={handleLinkGoogle}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Modal Informasi Aplikasi */}
      <Modal
        visible={showInfoModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowInfoModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Tentang Aplikasi</Text>
            <Text style={styles.infoBody}>
              • Versi {Constants.expoConfig?.version ?? '1.0.0'}{'\n'}
              • Ujian tetap lancar dikerjakan meski tanpa internet{'\n'}
              • Masuk ruang ujian praktis dengan 6 kode atau scan QR Code{'\n'}
              • Bantuan pengawas cepat memakai kode pembuka 6 angka{'\n'}
              • Verifikasi wajah pengawas langsung di HP, foto tetap terjaga privasinya
            </Text>
            <View style={{ width: '100%', marginTop: 16 }}>
              <GradientButton text="Mengerti" onPress={() => setShowInfoModal(false)} />
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.background },
  container: { paddingHorizontal: 22, paddingTop: 18, paddingBottom: 112 },
  backRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 14 },
  backText: { fontSize: 15, fontWeight: '600', color: COLORS.ink, marginLeft: 8 },
  title: { fontSize: 28, fontWeight: '800', color: COLORS.ink },
  subtitle: { fontSize: 13, color: COLORS.mute, marginTop: 4, marginBottom: 18 },
  bannerBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 14,
    marginBottom: 14,
  },
  bannerText: { flex: 1, fontSize: 12, fontWeight: '700' },
  profileCard: {
    backgroundColor: COLORS.white,
    borderRadius: 24,
    overflow: 'hidden',
    shadowColor: '#0D1F47',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 4,
    marginBottom: 18,
  },
  cardHeader: {
    backgroundColor: COLORS.blue,
    paddingHorizontal: 18,
    paddingVertical: 14,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  headerText: { fontSize: 12, fontWeight: '800', color: '#FFFFFF', letterSpacing: 0.8 },
  rolePill: {
    backgroundColor: 'rgba(255,255,255,0.22)',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
  },
  rolePillText: { fontSize: 10, fontWeight: '800', color: '#FFFFFF' },
  studentInfo: { flexDirection: 'row', alignItems: 'center', padding: 18 },
  avatarWrap: { width: 68, height: 68, position: 'relative' },
  avatarImage: { width: 68, height: 68, borderRadius: 34, backgroundColor: '#EAF2FF' },
  avatarFallback: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#EAF2FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: { fontSize: 22, fontWeight: '800', color: COLORS.blue },
  camBadge: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: COLORS.blue,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  studentName: { fontSize: 18, fontWeight: '800', color: COLORS.ink },
  studentMeta: { fontSize: 13, color: COLORS.mute, marginTop: 3 },
  menuCard: {
    backgroundColor: COLORS.white,
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 6,
    marginBottom: 18,
    shadowColor: '#0D1F47',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.05,
    shadowRadius: 12,
    elevation: 2,
  },
  menuRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, gap: 12 },
  menuIcon: {
    width: 40,
    height: 40,
    borderRadius: 13,
    backgroundColor: '#EAF2FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuTitle: { fontSize: 14, fontWeight: '700', color: COLORS.ink },
  menuSub: { fontSize: 12, color: COLORS.mute, marginTop: 2 },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: '#E2E8F0' },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 52,
    borderRadius: 16,
    backgroundColor: '#FEE2E2',
  },
  logoutText: { fontSize: 14, fontWeight: '700', color: COLORS.red },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#FFFFFF',
    borderRadius: 26,
    padding: 22,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  modalTitle: { fontSize: 19, fontWeight: '800', color: COLORS.ink },
  modalSub: { fontSize: 12, color: COLORS.mute, marginTop: 4, lineHeight: 18 },
  optBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
    borderRadius: 14,
    backgroundColor: '#F8FBFF',
    borderWidth: 1,
    borderColor: '#E2EEFF',
  },
  optBtnText: { fontSize: 14, fontWeight: '600', color: COLORS.ink },
  optBtnDanger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
    borderRadius: 14,
    backgroundColor: '#FEF2F2',
  },
  optBtnDangerText: { fontSize: 14, fontWeight: '600', color: COLORS.red },
  cancelBtn: {
    width: '100%',
    height: 44,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 14,
  },
  cancelText: { fontSize: 13, fontWeight: '600', color: '#475569' },
  infoBody: { fontSize: 13, color: '#334155', lineHeight: 22, marginTop: 12 },
});
