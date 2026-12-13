import { useCallback, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { router, useFocusEffect } from 'expo-router';
import { Card } from '@/components/Card';
import { ConfirmDialog } from '@/components/feedback/ConfirmDialog';
import { GradientButton } from '@/components/GradientButton';
import { InputField } from '@/components/InputField';
import { FormSheetModal } from '@/components/layout/FormSheetModal';
import { ScreenBackground } from '@/components/layout/ScreenBackground';
import { ThemedText } from '@/components/themed-text';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { BottomTabInset } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { authService } from '@/services/authService';
import { avatarService } from '@/services/avatarService';
import { useAuth } from '@/stores/AuthContext';
import { useToast } from '@/stores/ToastContext';

export default function StudentProfileScreen() {
  const theme = useTheme();
  const { showToast } = useToast();
  const { session, logout } = useAuth();

  const [avatarUri, setAvatarUri] = useState<string | null>(null);
  const [showAvatarModal, setShowAvatarModal] = useState(false);
  const [pickingAvatar, setPickingAvatar] = useState(false);

  // Change password modal
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwError, setPwError] = useState('');
  const [savingPw, setSavingPw] = useState(false);

  const [confirmLogout, setConfirmLogout] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (session?.user_id) {
        avatarService.getLocalAvatar(session.user_id).then(setAvatarUri);
      }
    }, [session?.user_id]),
  );

  async function handlePickAvatar(source: 'camera' | 'library') {
    if (!session?.user_id) return;
    setPickingAvatar(true);
    try {
      const next = await avatarService.pickAvatar(session.user_id, source);
      if (next) {
        setAvatarUri(next);
        setShowAvatarModal(false);
        showToast({ tone: 'success', message: 'Foto profil berhasil diperbarui.' });
      }
    } catch (e) {
      showToast({
        tone: 'error',
        message: e instanceof Error ? e.message : 'Gagal memilih foto profil.',
      });
    } finally {
      setPickingAvatar(false);
    }
  }

  async function handleRemoveAvatar() {
    if (!session?.user_id) return;
    await avatarService.removeAvatar(session.user_id);
    setAvatarUri(null);
    setShowAvatarModal(false);
    showToast({ tone: 'info', message: 'Foto profil dihapus.' });
  }

  async function handleChangePassword() {
    setPwError('');
    if (newPassword.trim().length < 8) {
      setPwError('Password baru minimal 8 karakter.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError('Konfirmasi password tidak cocok.');
      return;
    }
    setSavingPw(true);
    try {
      await authService.changePassword(newPassword);
      setNewPassword('');
      setConfirmPassword('');
      setShowPasswordModal(false);
      showToast({ tone: 'success', message: 'Password akun berhasil diubah.' });
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Gagal mengubah password.';
      setPwError(msg);
      showToast({ tone: 'error', message: msg });
    } finally {
      setSavingPw(false);
    }
  }

  async function handleLogout() {
    setLoggingOut(true);
    await logout();
    setLoggingOut(false);
    setConfirmLogout(false);
    router.replace('/(auth)/select-school');
  }

  const profile = session?.profile;
  const membership = session?.activeMembership;
  const appVersion = Constants.expoConfig?.version ?? '1.0.0';

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScreenBackground />
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <ThemedText type="hero" style={styles.mb16}>
          Profil Peserta
        </ThemedText>

        {/* Profile Card with Editable Avatar Photo */}
        <Card style={styles.profileCard}>
          <Pressable
            onPress={() => setShowAvatarModal(true)}
            style={styles.avatarWrap}
            accessibilityRole="button"
            accessibilityLabel="Ubah foto profil"
          >
            <View style={[styles.avatar, { backgroundColor: theme.primarySoft }]}>
              {avatarUri ? (
                <Image source={{ uri: avatarUri }} style={styles.avatarImage} />
              ) : (
                <Ionicons name="person" size={38} color={theme.primary} />
              )}
            </View>
            <View style={[styles.editBadge, { backgroundColor: theme.primary, borderColor: theme.surface }]}>
              <Ionicons name="camera" size={14} color="#FFFFFF" />
            </View>
          </Pressable>

          <ThemedText type="title" style={styles.center}>
            {profile?.full_name ?? '-'}
          </ThemedText>
          <ThemedText type="small" themeColor="textMuted" style={styles.mt4}>
            NISN: {membership?.student_profile?.nisn ?? '-'}
          </ThemedText>
          <View style={styles.mt8}>
            <StatusBadge
              label={`${membership?.school.name ?? '-'} (${membership?.school.code ?? '-'})`}
              tone="info"
              icon="school"
            />
          </View>
        </Card>

        {/* Account Security: Change Password & Profile Photo */}
        <Card style={styles.section}>
          <ThemedText type="subtitle">Pengaturan Akun</ThemedText>
          <ThemedText type="caption" themeColor="textMuted" style={styles.mt4}>
            Kelola foto profil dan keamanan password akun Anda.
          </ThemedText>

          <View style={styles.btnStack}>
            <GradientButton
              text="Ubah Foto Profil"
              icon="image-outline"
              variant="outline"
              onPress={() => setShowAvatarModal(true)}
            />
            <GradientButton
              text="Ubah Password Akun"
              icon="lock-closed-outline"
              onPress={() => {
                setPwError('');
                setNewPassword('');
                setConfirmPassword('');
                setShowPasswordModal(true);
              }}
            />
          </View>
        </Card>

        {/* App Info & Replay Tutorial */}
        <Card style={styles.section}>
          <ThemedText type="subtitle">Panduan & Informasi Aplikasi</ThemedText>
          <View style={styles.infoRow}>
            <ThemedText type="small" themeColor="textMuted">
              Versi Aplikasi
            </ThemedText>
            <ThemedText type="smallBold">EduCBT v{appVersion}</ThemedText>
          </View>
          <View style={styles.infoRow}>
            <ThemedText type="small" themeColor="textMuted">
              Kebijakan Nilai Siswa
            </ThemedText>
            <ThemedText type="smallBold">Privat (Hanya Guru/Sekolah)</ThemedText>
          </View>
          <View style={styles.infoRow}>
            <ThemedText type="small" themeColor="textMuted">
              Gate Masuk Ujian
            </ThemedText>
            <ThemedText type="smallBold">Offline + Token Soal Mapel</ThemedText>
          </View>

          <GradientButton
            text="Lihat Tutorial Aplikasi"
            icon="help-circle-outline"
            variant="outline"
            onPress={() => router.push('/(auth)/onboarding')}
            style={styles.mt14}
          />
        </Card>

        <GradientButton
          text="Keluar dari Akun"
          icon="log-out-outline"
          variant="danger"
          onPress={() => setConfirmLogout(true)}
        />
      </ScrollView>

      {/* Clean Dedicated Modal: Profile Photo Picker */}
      <FormSheetModal
        visible={showAvatarModal}
        title="Foto Profil"
        subtitle="Pilih dari galeri atau ambil foto baru dari kamera"
        onClose={() => setShowAvatarModal(false)}
      >
        <Card style={styles.modalCard}>
          <View style={styles.previewCenter}>
            <View style={[styles.avatarLarge, { backgroundColor: theme.primarySoft }]}>
              {avatarUri ? (
                <Image source={{ uri: avatarUri }} style={styles.avatarLargeImg} />
              ) : (
                <Ionicons name="person" size={56} color={theme.primary} />
              )}
            </View>
          </View>

          <View style={styles.btnStack}>
            <GradientButton
              text="Pilih dari Galeri"
              icon="images-outline"
              loading={pickingAvatar}
              onPress={() => handlePickAvatar('library')}
            />
            <GradientButton
              text="Ambil Foto dengan Kamera"
              icon="camera-outline"
              variant="outline"
              loading={pickingAvatar}
              onPress={() => handlePickAvatar('camera')}
            />
            {avatarUri && (
              <GradientButton
                text="Hapus Foto Profil"
                icon="trash-outline"
                variant="danger"
                onPress={handleRemoveAvatar}
              />
            )}
          </View>
        </Card>
      </FormSheetModal>

      {/* Clean Dedicated Modal: Change Password */}
      <FormSheetModal
        visible={showPasswordModal}
        title="Ubah Password"
        subtitle="Minimal 8 karakter • Memerlukan koneksi internet aktif"
        onClose={() => setShowPasswordModal(false)}
      >
        <Card style={styles.modalCard}>
          <InputField
            label="Password Baru"
            placeholder="Minimal 8 karakter"
            isPassword
            value={newPassword}
            isValid={newPassword.trim().length >= 8}
            onChangeText={(v) => {
              setNewPassword(v);
              setPwError('');
            }}
          />
          <InputField
            label="Konfirmasi Password Baru"
            placeholder="Ulangi password baru"
            isPassword
            value={confirmPassword}
            isValid={confirmPassword.length >= 8 && confirmPassword === newPassword}
            error={pwError}
            onChangeText={(v) => {
              setConfirmPassword(v);
              setPwError('');
            }}
          />
          <GradientButton
            text="Simpan Password Baru"
            icon="checkmark-circle-outline"
            loading={savingPw}
            onPress={handleChangePassword}
          />
        </Card>
      </FormSheetModal>

      <ConfirmDialog
        visible={confirmLogout}
        title="Keluar dari Akun?"
        message="Pastikan tidak ada ujian yang sedang berlangsung. Sesi autentikasi di perangkat akan dihapus."
        confirmLabel="Keluar"
        danger
        loading={loggingOut}
        onConfirm={handleLogout}
        onCancel={() => setConfirmLogout(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 20, paddingBottom: BottomTabInset + 20 },
  mb16: { marginBottom: 16 },
  profileCard: { alignItems: 'center', padding: 22, marginBottom: 16 },
  avatarWrap: { position: 'relative', marginBottom: 12 },
  avatar: {
    width: 84,
    height: 84,
    borderRadius: 42,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImage: { width: 84, height: 84, borderRadius: 42 },
  editBadge: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarLarge: {
    width: 124,
    height: 124,
    borderRadius: 62,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarLargeImg: { width: 124, height: 124, borderRadius: 62 },
  previewCenter: { alignItems: 'center', marginBottom: 18 },
  center: { textAlign: 'center' },
  section: { marginBottom: 16 },
  modalCard: { padding: 18 },
  btnStack: { marginTop: 14, gap: 10 },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(148,163,184,0.3)',
  },
  mt4: { marginTop: 4 },
  mt8: { marginTop: 8 },
  mt14: { marginTop: 14 },
});
