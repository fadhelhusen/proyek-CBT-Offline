import React, { useEffect, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { Ionicons } from '@expo/vector-icons';
import { QrCodeBox } from '@/components/QrCodeBox';
import { GradientButton } from '@/components/GradientButton';
import { buildExamTokenQrPayload, parseExamTokenQrPayload } from '@/domain/validators';
import { copyOrShareText } from '@/utils/clipboard';

/* ---------- Modal Tampil QR Code Token Soal (Guru & Admin) ---------- */
interface QrTokenDisplayModalProps {
  visible: boolean;
  examId: string;
  examTitle: string;
  subjectName: string;
  token: string;
  onClose: () => void;
  onRotate?: () => void;
  rotating?: boolean;
}

export function QrTokenDisplayModal({
  visible,
  examId,
  examTitle,
  subjectName,
  token,
  onClose,
  onRotate,
  rotating = false,
}: QrTokenDisplayModalProps) {
  const [copiedNotice, setCopiedNotice] = useState('');

  const handleClose = () => {
    setCopiedNotice('');
    onClose();
  };

  const qrPayload = buildExamTokenQrPayload({ examId, token, title: examTitle });

  const handleCopy = async () => {
    const mode = await copyOrShareText(token, `Token Soal ${examTitle}`);
    setCopiedNotice(mode === 'copied' ? 'Token disalin ke clipboard.' : 'Dialog bagikan dibuka.');
    setTimeout(() => setCopiedNotice(''), 2500);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={handleClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.headerRow}>
            <View style={styles.badge}>
              <Ionicons name="qr-code-outline" size={14} color="#0F6BFF" />
              <Text style={styles.badgeText}>TOKEN SOAL + QR CODE</Text>
            </View>
            <Pressable onPress={handleClose} hitSlop={10} style={styles.closeBtn}>
              <Ionicons name="close" size={20} color="#64748B" />
            </Pressable>
          </View>

          <Text style={styles.title}>{examTitle}</Text>
          <Text style={styles.subtitle}>{subjectName}</Text>

          <View style={styles.qrWrap}>
            <QrCodeBox value={qrPayload} size={212} />
          </View>

          <View style={styles.tokenPill}>
            <Text style={styles.tokenLabel}>KODE TOKEN (6 KARAKTER KAPITAL)</Text>
            <Text style={styles.tokenCode}>{token}</Text>
          </View>

          <Text style={styles.helper}>
            Siswa dapat memindai QR Code ini dari layar Token Ujian atau mengetik 6 kode kapital di atas secara manual.
          </Text>

          {copiedNotice ? <Text style={styles.copiedText}>{copiedNotice}</Text> : null}

          <View style={styles.btnRow}>
            <Pressable style={styles.outlineBtn} onPress={handleCopy}>
              <Ionicons name="copy-outline" size={16} color="#0F6BFF" />
              <Text style={styles.outlineBtnText}>Salin Token</Text>
            </Pressable>
            {onRotate ? (
              <Pressable
                style={[styles.outlineBtn, rotating && { opacity: 0.5 }]}
                onPress={onRotate}
                disabled={rotating}
              >
                <Ionicons name="refresh-outline" size={16} color="#0F6BFF" />
                <Text style={styles.outlineBtnText}>Acak Baru</Text>
              </Pressable>
            ) : null}
          </View>

          <View style={{ width: '100%', marginTop: 12 }}>
            <GradientButton text="Tutup" onPress={handleClose} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

/* ---------- Modal Scanner QR Code Token Soal (Siswa) ---------- */
interface QrTokenScannerModalProps {
  visible: boolean;
  onClose: () => void;
  onScannedToken: (token: string) => void;
}

export function QrTokenScannerModal({
  visible,
  onClose,
  onScannedToken,
}: QrTokenScannerModalProps) {
  const [permission, requestPermission] = useCameraPermissions();
  const [scanned, setScanned] = useState(false);
  const [scanError, setScanError] = useState('');

  useEffect(() => {
    if (visible && Platform.OS !== 'web' && !permission?.granted) {
      requestPermission().catch(() => {});
    }
  }, [visible, permission?.granted, requestPermission]);

  const handleCloseScanner = () => {
    setScanned(false);
    setScanError('');
    onClose();
  };

  const handleBarcodeScanned = (result: BarcodeScanningResult) => {
    if (scanned) return;
    const parsed = parseExamTokenQrPayload(result.data ?? '');
    if (!parsed) {
      setScanError('QR Code bukan Token Soal CBT yang valid (harus 6 kode kapital).');
      return;
    }
    setScanned(true);
    setScanError('');
    onScannedToken(parsed.token);
    setTimeout(() => setScanned(false), 600);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={handleCloseScanner}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.headerRow}>
            <View style={styles.badge}>
              <Ionicons name="scan-outline" size={14} color="#0F6BFF" />
              <Text style={styles.badgeText}>SCAN QR TOKEN SOAL</Text>
            </View>
            <Pressable onPress={handleCloseScanner} hitSlop={10} style={styles.closeBtn}>
              <Ionicons name="close" size={20} color="#64748B" />
            </Pressable>
          </View>

          <Text style={styles.title}>Arahkan ke QR Code</Text>
          <Text style={styles.subtitle}>
            Pindai QR Code Token Soal yang ditampilkan Guru / Pengawas.
          </Text>

          {Platform.OS === 'web' ? (
            <View style={styles.webNotice}>
              <Ionicons name="camera-outline" size={32} color="#2575FC" />
              <Text style={styles.webNoticeText}>
                Pemindaian QR kamera tersedia di aplikasi Android/iOS (Expo Go / Dev Build). Di browser web, silakan ketik 6 kode kapital secara manual.
              </Text>
            </View>
          ) : !permission?.granted ? (
            <View style={styles.webNotice}>
              <Ionicons name="lock-closed-outline" size={32} color="#D97706" />
              <Text style={styles.webNoticeText}>
                Izin kamera dibutuhkan untuk memindai QR Code Token Soal.
              </Text>
              <Pressable
                style={[styles.outlineBtn, { marginTop: 12 }]}
                onPress={() => requestPermission()}
              >
                <Text style={styles.outlineBtnText}>Izinkan Kamera</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.scannerBox}>
              <CameraView
                style={StyleSheet.absoluteFill}
                facing="back"
                barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                onBarcodeScanned={scanned ? undefined : handleBarcodeScanned}
              />
              <View style={styles.scanFrame} pointerEvents="none" />
            </View>
          )}

          {scanError ? <Text style={styles.errorText}>{scanError}</Text> : null}

          <View style={{ width: '100%', marginTop: 14 }}>
            <GradientButton text="Batal" onPress={handleCloseScanner} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#FFFFFF',
    borderRadius: 28,
    padding: 22,
    alignItems: 'center',
    shadowColor: '#0D1F47',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.16,
    shadowRadius: 24,
    elevation: 10,
  },
  headerRow: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#EAF2FF',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0F6BFF',
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 19,
    fontWeight: '700',
    color: '#0F172A',
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 4,
  },
  qrWrap: {
    marginTop: 16,
    marginBottom: 14,
  },
  tokenPill: {
    width: '100%',
    backgroundColor: '#F0F6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  tokenLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#2575FC',
    letterSpacing: 0.8,
  },
  tokenCode: {
    fontSize: 30,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: 6,
    marginTop: 4,
  },
  helper: {
    fontSize: 12,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 18,
    marginTop: 12,
  },
  copiedText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#16A34A',
    marginTop: 8,
  },
  btnRow: {
    width: '100%',
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  outlineBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 44,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#BFDBFE',
    backgroundColor: '#F8FBFF',
  },
  outlineBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#0F6BFF',
  },
  scannerBox: {
    width: '100%',
    height: 260,
    borderRadius: 20,
    overflow: 'hidden',
    marginTop: 16,
    backgroundColor: '#0F172A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  scanFrame: {
    width: 180,
    height: 180,
    borderRadius: 20,
    borderWidth: 3,
    borderColor: '#38BDF8',
    backgroundColor: 'transparent',
  },
  webNotice: {
    width: '100%',
    backgroundColor: '#F8FAFC',
    borderRadius: 18,
    padding: 20,
    alignItems: 'center',
    marginTop: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  webNoticeText: {
    fontSize: 13,
    color: '#475569',
    textAlign: 'center',
    lineHeight: 20,
    marginTop: 10,
  },
  errorText: {
    fontSize: 12,
    color: '#DC2626',
    textAlign: 'center',
    marginTop: 10,
    fontWeight: '500',
  },
});
