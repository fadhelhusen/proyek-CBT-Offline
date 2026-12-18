import AsyncStorage from '@react-native-async-storage/async-storage';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as SecureStore from 'expo-secure-store';
import * as jpeg from 'jpeg-js';
import { Platform } from 'react-native';
import {
  analyzeFacePixels,
  buildCentroidEmbedding,
  computeFramePixelDelta,
  computeMultiSampleSimilarity,
  dequantizeBase64ToEmbedding,
  extractAlignmentTolerantEmbeddings,
  quantizeEmbeddingToBase64,
  type FacePixelAnalysis,
  type NormalizedFaceBox,
  type RgbaImage,
} from '@/domain/rules/faceVision';
import { cosineSimilarity } from '@/domain/rules/faceVerification';

const TEMPLATE_KEY_PREFIX = 'cbt_bio_tpl_v4_';
const DEFAULT_SCOPE = 'school';

export const CALIBRATED_SIMILARITY_THRESHOLD = 0.72;

export interface CapturedFrameInput {
  uri?: string;
  base64?: string;
}

interface PersistedCompactTemplate {
  v: string;
  m: string;
  t: number;
  at: string;
  n: number;
  c: string;
  s?: string[];
}

export interface StoredFaceTemplate {
  version: string;
  modelName: string;
  threshold: number;
  enrolledAt: string;
  sampleCount: number;
  embedding: number[];
  sampleEmbeddings?: number[][];
}

export interface FaceVerificationOutcome {
  matched: boolean;
  faceDetected: boolean;
  similarity: number;
  threshold: number;
  brightnessScore: number;
  sharpnessScore: number;
  skinRatio: number;
  symmetryScore: number;
  faceBox: NormalizedFaceBox | null;
  livenessDelta?: number;
  modelName: string;
  latencyMs: number;
  reason?: string;
}

function storageKeyFor(userId: string, scope = DEFAULT_SCOPE): string {
  const safe = `${userId}_${scope}`.replace(/[^a-zA-Z0-9._-]/g, '_');
  return `${TEMPLATE_KEY_PREFIX}${safe}`;
}

function proctorVerifiedKey(userId: string, scope = DEFAULT_SCOPE): string {
  return `cbt_proctor_verified_${userId}_${scope}`.replace(/[^a-zA-Z0-9._-]/g, '_');
}

function examProctorVerifiedKey(examId: string): string {
  return `cbt_exam_proctor_face_${examId}`.replace(/[^a-zA-Z0-9._-]/g, '_');
}

export const EXAM_PROCTOR_TEMPLATE_ID = 'proctor_room_shared';

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function decodeBase64ToBytes(input: string): Uint8Array {
  const clean = input
    .replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '')
    .replace(/[^A-Za-z0-9+/=]/g, '');
  if (clean.length < 32) return new Uint8Array(0);

  const lookup = new Int16Array(128).fill(-1);
  for (let i = 0; i < B64_CHARS.length; i++) {
    lookup[B64_CHARS.charCodeAt(i)] = i;
  }

  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  const outLen = Math.floor((clean.length * 3) / 4) - padding;
  const out = new Uint8Array(Math.max(0, outLen));

  let p = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const c1 = lookup[clean.charCodeAt(i)] ?? 0;
    const c2 = lookup[clean.charCodeAt(i + 1)] ?? 0;
    const c3 = lookup[clean.charCodeAt(i + 2)] ?? 0;
    const c4 = lookup[clean.charCodeAt(i + 3)] ?? 0;
    const triple = (c1 << 18) | (c2 << 12) | ((c3 & 63) << 6) | (c4 & 63);
    if (p < out.length) out[p++] = (triple >> 16) & 0xff;
    if (p < out.length) out[p++] = (triple >> 8) & 0xff;
    if (p < out.length) out[p++] = triple & 0xff;
  }
  return out;
}

async function decodeFrameWeb(frame: CapturedFrameInput): Promise<RgbaImage> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    throw new Error('Kamera belum bisa diproses di perangkat ini. Coba ulangi ya.');
  }
  const src =
    frame.uri &&
    (frame.uri.startsWith('data:') || frame.uri.startsWith('blob:') || frame.uri.startsWith('http'))
      ? frame.uri
      : frame.base64
        ? frame.base64.startsWith('data:')
          ? frame.base64
          : `data:image/jpeg;base64,${frame.base64}`
        : '';

  if (!src) throw new Error('Foto dari kamera belum terbaca. Coba ambil lagi ya.');

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Gagal memproses foto kamera. Coba ulangi ya.'));
    el.src = src;
  });

  const targetW = 160;
  const scale = targetW / Math.max(1, img.naturalWidth || img.width);
  const targetH = Math.max(64, Math.round((img.naturalHeight || img.height) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Kamera belum bisa diproses di perangkat ini.');
  ctx.drawImage(img, 0, 0, targetW, targetH);
  const imageData = ctx.getImageData(0, 0, targetW, targetH);
  return {
    width: targetW,
    height: targetH,
    data: imageData.data,
  };
}

async function decodeCapturedFrameToRgba(frame: CapturedFrameInput): Promise<RgbaImage> {
  if (Platform.OS === 'web') {
    try {
      return await decodeFrameWeb(frame);
    } catch {
      // Fallback to jpeg-js
    }
  }

  let jpegBase64 = frame.base64;

  if (Platform.OS !== 'web' && frame.uri) {
    try {
      const ctx = ImageManipulator.manipulate(frame.uri);
      ctx.resize({ width: 160 });
      const imageRef = await ctx.renderAsync();
      const saved = await imageRef.saveAsync({
        compress: 0.8,
        format: SaveFormat.JPEG,
        base64: true,
      });
      if (saved.base64) {
        jpegBase64 = saved.base64;
      }
    } catch {
      // Fall back to provided base64
    }
  }

  if (!jpegBase64) {
    throw new Error('Foto gagal terbaca. Coba ambil foto sekali lagi ya.');
  }

  const rawBytes = decodeBase64ToBytes(jpegBase64);
  if (rawBytes.length < 128) {
    throw new Error('Foto kurang jelas atau rusak. Coba ambil foto lagi ya.');
  }

  const decoded = jpeg.decode(rawBytes, {
    useTArray: true,
    formatAsRGBA: true,
    tolerantDecoding: true,
  });

  return {
    width: decoded.width,
    height: decoded.height,
    data: decoded.data,
  };
}

async function readStoredRaw(key: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    return AsyncStorage.getItem(key);
  }
  try {
    const secureVal = await SecureStore.getItemAsync(key);
    if (secureVal) return secureVal;
  } catch {
    // Fallback
  }
  return AsyncStorage.getItem(key);
}

async function writeStoredRaw(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') {
    await AsyncStorage.setItem(key, value);
    return;
  }
  try {
    await SecureStore.setItemAsync(key, value);
    await AsyncStorage.removeItem(key).catch(() => {});
  } catch {
    await AsyncStorage.setItem(key, value);
  }
}

async function deleteStoredRaw(key: string): Promise<void> {
  if (Platform.OS === 'web') {
    await AsyncStorage.removeItem(key);
    return;
  }
  await SecureStore.deleteItemAsync(key).catch(() => {});
  await AsyncStorage.removeItem(key).catch(() => {});
}

function serializeTemplate(tpl: StoredFaceTemplate): string {
  const compact: PersistedCompactTemplate = {
    v: tpl.version,
    m: tpl.modelName,
    t: tpl.threshold,
    at: tpl.enrolledAt,
    n: tpl.sampleCount,
    c: quantizeEmbeddingToBase64(tpl.embedding),
    s: tpl.sampleEmbeddings?.slice(0, 3).map(quantizeEmbeddingToBase64),
  };
  return JSON.stringify(compact);
}

function deserializeTemplate(raw: string): StoredFaceTemplate | null {
  try {
    const parsed = JSON.parse(raw) as Partial<PersistedCompactTemplate & StoredFaceTemplate>;
    if (parsed.c && typeof parsed.c === 'string') {
      return {
        version: parsed.v ?? '4.0.0',
        modelName: parsed.m ?? 'ondevice-face-vision-v4',
        threshold: parsed.t ?? CALIBRATED_SIMILARITY_THRESHOLD,
        enrolledAt: parsed.at ?? new Date().toISOString(),
        sampleCount: parsed.n ?? 1,
        embedding: dequantizeBase64ToEmbedding(parsed.c),
        sampleEmbeddings: parsed.s?.map(dequantizeBase64ToEmbedding),
      };
    }
    if (Array.isArray(parsed.embedding) && parsed.embedding.length === 192) {
      return parsed as StoredFaceTemplate;
    }
    return null;
  } catch {
    return null;
  }
}

export const faceAiService = {
  getModelStatus() {
    return {
      modelName: 'ondevice-face-vision-v4',
      modelVersion: '4.0.0',
      threshold: CALIBRATED_SIMILARITY_THRESHOLD,
      notice:
        'Foto wajah hanya disimpan aman di HP ini dan tidak pernah dikirim ke mana pun.',
    };
  },

  async inspectLiveFrame(frame: CapturedFrameInput): Promise<FacePixelAnalysis> {
    const rgba = await decodeCapturedFrameToRgba(frame);
    return analyzeFacePixels(rgba);
  },

  async getLocalTemplate(userId: string): Promise<StoredFaceTemplate | null> {
    const raw = await readStoredRaw(storageKeyFor(userId));
    if (!raw) return null;
    return deserializeTemplate(raw);
  },

  async deleteLocalTemplate(userId: string): Promise<void> {
    await deleteStoredRaw(storageKeyFor(userId));
    await AsyncStorage.removeItem(proctorVerifiedKey(userId)).catch(() => {});
  },

  async enrollProctorFace(params: {
    userId: string;
    consent: boolean;
    frames: CapturedFrameInput[];
  }): Promise<{
    template: StoredFaceTemplate;
    brightnessScore: number;
    sharpnessScore: number;
    skinRatio: number;
    symmetryScore: number;
  }> {
    if (!params.consent) {
      throw new Error('Centang persetujuan terlebih dahulu ya.');
    }
    if (!params.frames || params.frames.length === 0) {
      throw new Error('Ambil minimal 1 foto wajah untuk mendaftar.');
    }

    const analyses: FacePixelAnalysis[] = [];
    for (let i = 0; i < params.frames.length; i++) {
      const rgba = await decodeCapturedFrameToRgba(params.frames[i]);
      const analysis = analyzeFacePixels(rgba);
      if (!analysis.valid) {
        throw new Error(
          `Foto ke-${i + 1}: ${analysis.reason ?? 'Wajah belum terlihat jelas.'}`,
        );
      }
      analyses.push(analysis);
    }

    if (analyses.length >= 2) {
      const baseEmb = analyses[0].embedding;
      for (let i = 1; i < analyses.length; i++) {
        const pairSim = cosineSimilarity(baseEmb, analyses[i].embedding);
        if (pairSim < 0.52) {
          throw new Error(
            'Posisi wajah terlalu banyak berubah. Coba tetap menghadap kamera ya.',
          );
        }
      }
    }

    const sampleEmbeddings = analyses.map((a) => a.embedding);
    const centroid = buildCentroidEmbedding(sampleEmbeddings);
    const status = this.getModelStatus();

    const template: StoredFaceTemplate = {
      version: status.modelVersion,
      modelName: status.modelName,
      threshold: status.threshold,
      enrolledAt: new Date().toISOString(),
      sampleCount: sampleEmbeddings.length,
      embedding: centroid,
      sampleEmbeddings,
    };

    const serialized = serializeTemplate(template);
    await writeStoredRaw(storageKeyFor(params.userId), serialized);

    const avgBrightness =
      analyses.reduce((acc, a) => acc + a.brightnessScore, 0) / analyses.length;
    const avgSharpness =
      analyses.reduce((acc, a) => acc + a.sharpnessScore, 0) / analyses.length;
    const avgSkin = analyses.reduce((acc, a) => acc + a.skinRatio, 0) / analyses.length;
    const avgSymmetry = analyses.reduce((acc, a) => acc + a.symmetryScore, 0) / analyses.length;

    return {
      template,
      brightnessScore: Number(avgBrightness.toFixed(3)),
      sharpnessScore: Number(avgSharpness.toFixed(3)),
      skinRatio: Number(avgSkin.toFixed(3)),
      symmetryScore: Number(avgSymmetry.toFixed(3)),
    };
  },

  async getProctorVerificationStatus(
    userId: string,
  ): Promise<{ verified: boolean; verifiedAt?: string; similarity?: number }> {
    try {
      const raw = await AsyncStorage.getItem(proctorVerifiedKey(userId));
      if (!raw) return { verified: false };
      const parsed = JSON.parse(raw) as { verifiedAt: string; similarity: number };
      const ageMs = Date.now() - Date.parse(parsed.verifiedAt);
      if (!Number.isFinite(ageMs) || ageMs > 8 * 3600 * 1000) {
        return { verified: false };
      }
      return { verified: true, verifiedAt: parsed.verifiedAt, similarity: parsed.similarity };
    } catch {
      return { verified: false };
    }
  },

  async markProctorVerified(userId: string, similarity: number): Promise<void> {
    await AsyncStorage.setItem(
      proctorVerifiedKey(userId),
      JSON.stringify({ verifiedAt: new Date().toISOString(), similarity }),
    );
  },

  async getExamProctorFaceStatus(
    examId: string,
  ): Promise<{ verified: boolean; verifiedAt?: string; similarity?: number }> {
    if (!examId) return { verified: false };
    try {
      const raw = await AsyncStorage.getItem(examProctorVerifiedKey(examId));
      if (!raw) return { verified: false };
      const parsed = JSON.parse(raw) as { verifiedAt: string; similarity: number };
      const ageMs = Date.now() - Date.parse(parsed.verifiedAt);
      if (!Number.isFinite(ageMs) || ageMs > 8 * 3600 * 1000) {
        return { verified: false };
      }
      return { verified: true, verifiedAt: parsed.verifiedAt, similarity: parsed.similarity };
    } catch {
      return { verified: false };
    }
  },

  async markExamProctorFaceVerified(examId: string, similarity: number): Promise<void> {
    if (!examId) return;
    await AsyncStorage.setItem(
      examProctorVerifiedKey(examId),
      JSON.stringify({ verifiedAt: new Date().toISOString(), similarity }),
    );
  },

  async clearExamProctorFaceVerified(examId: string): Promise<void> {
    if (!examId) return;
    await AsyncStorage.removeItem(examProctorVerifiedKey(examId)).catch(() => {});
  },

  /**
   * Verifikasi wajah pengawas di HP siswa setelah download soal & sebelum mematikan koneksi.
   * - Jika template wajah pengawas sudah terdaftar di HP ini, dicocokkan langsung dengan template tersebut.
   * - Jika belum terdaftar di HP siswa, AI on-device memverifikasi wajah nyata + cek keaslian (liveness 2 frame).
   */
  async verifyLiveProctorFaceForExam(params: {
    primaryFrame: CapturedFrameInput;
    livenessFrame?: CapturedFrameInput;
  }): Promise<FaceVerificationOutcome> {
    const startMs = Date.now();
    const existingTemplate = await this.getLocalTemplate(EXAM_PROCTOR_TEMPLATE_ID);
    if (existingTemplate) {
      return this.verifyProctorFaceOffline({
        userId: EXAM_PROCTOR_TEMPLATE_ID,
        primaryFrame: params.primaryFrame,
        livenessFrame: params.livenessFrame,
      });
    }

    const rgba1 = await decodeCapturedFrameToRgba(params.primaryFrame);
    const analysis1 = analyzeFacePixels(rgba1);
    if (!analysis1.valid) {
      return {
        matched: false,
        faceDetected: analysis1.faceDetected,
        similarity: 0,
        threshold: CALIBRATED_SIMILARITY_THRESHOLD,
        brightnessScore: analysis1.brightnessScore,
        sharpnessScore: analysis1.sharpnessScore,
        skinRatio: analysis1.skinRatio,
        symmetryScore: analysis1.symmetryScore,
        faceBox: analysis1.faceBox,
        modelName: 'ondevice-face-vision-v4',
        latencyMs: Date.now() - startMs,
        reason: analysis1.reason ?? 'Wajah pengawas belum terlihat jelas di kamera.',
      };
    }

    let livenessDelta: number | undefined;
    let pairSim = 1;
    if (params.livenessFrame) {
      const rgba2 = await decodeCapturedFrameToRgba(params.livenessFrame);
      livenessDelta = computeFramePixelDelta(rgba1, rgba2);
      if (livenessDelta === 0) {
        return {
          matched: false,
          faceDetected: true,
          similarity: 0,
          threshold: CALIBRATED_SIMILARITY_THRESHOLD,
          brightnessScore: analysis1.brightnessScore,
          sharpnessScore: analysis1.sharpnessScore,
          skinRatio: analysis1.skinRatio,
          symmetryScore: analysis1.symmetryScore,
          faceBox: analysis1.faceBox,
          livenessDelta,
          modelName: 'ondevice-face-vision-v4',
          latencyMs: Date.now() - startMs,
          reason: 'Kamera terlihat diam. Coba kedip atau gerakkan wajah pengawas sedikit lalu ulangi.',
        };
      }
      const analysis2 = analyzeFacePixels(rgba2);
      if (analysis2.valid) {
        pairSim = Math.max(0, cosineSimilarity(analysis1.embedding, analysis2.embedding));
      }
    }

    const ok = pairSim >= 0.55;
    return {
      matched: ok,
      faceDetected: true,
      similarity: Number(pairSim.toFixed(4)),
      threshold: 0.55,
      brightnessScore: analysis1.brightnessScore,
      sharpnessScore: analysis1.sharpnessScore,
      skinRatio: analysis1.skinRatio,
      symmetryScore: analysis1.symmetryScore,
      faceBox: analysis1.faceBox,
      livenessDelta,
      modelName: 'ondevice-face-vision-v4',
      latencyMs: Date.now() - startMs,
      reason: ok
        ? undefined
        : 'Wajah pengawas bergeser terlalu cepat. Hadapkan wajah lurus ke kamera sebentar lalu ulangi.',
    };
  },

  async verifyProctorFaceOffline(params: {
    userId: string;
    primaryFrame: CapturedFrameInput;
    livenessFrame?: CapturedFrameInput;
  }): Promise<FaceVerificationOutcome> {
    const startMs = Date.now();
    const template = await this.getLocalTemplate(params.userId);

    if (!template) {
      return {
        matched: false,
        faceDetected: false,
        similarity: 0,
        threshold: CALIBRATED_SIMILARITY_THRESHOLD,
        brightnessScore: 0,
        sharpnessScore: 0,
        skinRatio: 0,
        symmetryScore: 0,
        faceBox: null,
        modelName: 'none',
        latencyMs: Date.now() - startMs,
        reason:
          'Wajahmu belum terdaftar di HP ini. Daftarkan wajah terlebih dahulu ya.',
      };
    }

    const rgba1 = await decodeCapturedFrameToRgba(params.primaryFrame);
    const analysis1 = analyzeFacePixels(rgba1);

    if (!analysis1.valid) {
      return {
        matched: false,
        faceDetected: analysis1.faceDetected,
        similarity: 0,
        threshold: template.threshold,
        brightnessScore: analysis1.brightnessScore,
        sharpnessScore: analysis1.sharpnessScore,
        skinRatio: analysis1.skinRatio,
        symmetryScore: analysis1.symmetryScore,
        faceBox: analysis1.faceBox,
        modelName: template.modelName,
        latencyMs: Date.now() - startMs,
        reason: analysis1.reason,
      };
    }

    const alignedCandidates1 = extractAlignmentTolerantEmbeddings(rgba1, analysis1);
    let similarity = -1;
    for (const cand of alignedCandidates1) {
      const s = computeMultiSampleSimilarity(cand, template.embedding, template.sampleEmbeddings);
      if (s > similarity) similarity = s;
    }

    let livenessDelta: number | undefined;
    if (params.livenessFrame) {
      try {
        const rgba2 = await decodeCapturedFrameToRgba(params.livenessFrame);
        livenessDelta = computeFramePixelDelta(rgba1, rgba2);

        if (livenessDelta === 0) {
          return {
            matched: false,
            faceDetected: true,
            similarity: 0,
            threshold: template.threshold,
            brightnessScore: analysis1.brightnessScore,
            sharpnessScore: analysis1.sharpnessScore,
            skinRatio: analysis1.skinRatio,
            symmetryScore: analysis1.symmetryScore,
            faceBox: analysis1.faceBox,
            livenessDelta,
            modelName: template.modelName,
            latencyMs: Date.now() - startMs,
            reason: 'Kamera terlihat diam. Coba kedip atau gerakkan sedikit wajahmu lalu ulangi.',
          };
        }

        const analysis2 = analyzeFacePixels(rgba2);
        if (analysis2.valid) {
          const alignedCandidates2 = extractAlignmentTolerantEmbeddings(rgba2, analysis2);
          for (const cand of alignedCandidates2) {
            const s2 = computeMultiSampleSimilarity(
              cand,
              template.embedding,
              template.sampleEmbeddings,
            );
            if (s2 > similarity) similarity = s2;
          }
        }
      } catch {
        // Keep primary match
      }
    }

    const safeSim = Math.max(0, similarity);
    const matched = safeSim >= template.threshold;

    return {
      matched,
      faceDetected: true,
      similarity: Number(safeSim.toFixed(4)),
      threshold: template.threshold,
      brightnessScore: analysis1.brightnessScore,
      sharpnessScore: analysis1.sharpnessScore,
      skinRatio: analysis1.skinRatio,
      symmetryScore: analysis1.symmetryScore,
      faceBox: analysis1.faceBox,
      livenessDelta,
      modelName: template.modelName,
      latencyMs: Date.now() - startMs,
      reason: matched
        ? undefined
        : 'Wajah belum cocok. Hadapkan wajah lurus ke kamera di tempat yang terang lalu coba lagi.',
    };
  },
};
