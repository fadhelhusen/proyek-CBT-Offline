/**
 * Pure domain math & evaluation metrics for On-Device Face Verification (FR-FACE-005 / FR-FACE-006 / Section 15.3).
 * No UI or native dependency — fully unit-testable.
 */

export const DEFAULT_FACE_EMBEDDING_DIM = 192; // Standard MobileFaceNet output dimension
export const MAX_FACE_VERIFY_ATTEMPTS = 3; // FR-FACE-009: limited retries before manual proctor escalation

export interface FaceQualityMetrics {
  brightness: number; // 0..1 (target 0.25..0.85)
  sharpness: number; // 0..1 (target >= 0.35)
  faceCoverageRatio: number; // 0..1 (target 0.12..0.75)
  centeredOffset: number; // 0..1 (target <= 0.30)
}

export interface FaceQualityResult {
  ok: boolean;
  reasons: string[];
}

export function evaluateFaceQuality(metrics: FaceQualityMetrics): FaceQualityResult {
  const reasons: string[] = [];
  if (metrics.brightness < 0.25) {
    reasons.push('Pencahayaan terlalu gelap. Pindah ke tempat yang lebih terang.');
  } else if (metrics.brightness > 0.88) {
    reasons.push('Pencahayaan terlalu silau. Hindari cahaya langsung di belakang atau depan kamera.');
  }
  if (metrics.sharpness < 0.35) {
    reasons.push('Gambar wajah kurang fokus. Tahan perangkat agar tidak bergerak.');
  }
  if (metrics.faceCoverageRatio < 0.12) {
    reasons.push('Wajah terlalu jauh dari kamera. Dekatkan perangkat sekitar 30–40 cm.');
  } else if (metrics.faceCoverageRatio > 0.78) {
    reasons.push('Wajah terlalu dekat. Jauhkan sedikit agar seluruh wajah terlihat.');
  }
  if (metrics.centeredOffset > 0.32) {
    reasons.push('Posisikan wajah di tengah bingkai kamera.');
  }
  return { ok: reasons.length === 0, reasons };
}

export function l2Normalize(vector: number[]): number[] {
  if (vector.length === 0) {
    throw new Error('Embedding vector tidak boleh kosong.');
  }
  let sumSq = 0;
  for (let i = 0; i < vector.length; i++) {
    sumSq += vector[i] * vector[i];
  }
  const norm = Math.sqrt(sumSq);
  if (norm === 0 || !Number.isFinite(norm)) {
    throw new Error('Norma vektor embedding tidak valid.');
  }
  return vector.map((v) => v / norm);
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) {
    throw new Error(`Dimensi embedding tidak cocok (${a.length} vs ${b.length}).`);
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0 || !Number.isFinite(denom)) return 0;
  return Math.max(-1, Math.min(1, dot / denom));
}

export interface VerificationPairSample {
  similarity: number;
  isSamePerson: boolean;
}

export interface ThresholdEvaluationReport {
  threshold: number;
  far: number; // False Acceptance Rate
  frr: number; // False Rejection Rate
  accuracy: number;
  genuineCount: number;
  impostorCount: number;
}

export function evaluateAtThreshold(
  samples: VerificationPairSample[],
  threshold: number,
): ThresholdEvaluationReport {
  let genuineCount = 0;
  let impostorCount = 0;
  let falseAccepts = 0;
  let falseRejects = 0;

  for (const s of samples) {
    const predictedMatch = s.similarity >= threshold;
    if (s.isSamePerson) {
      genuineCount++;
      if (!predictedMatch) falseRejects++;
    } else {
      impostorCount++;
      if (predictedMatch) falseAccepts++;
    }
  }

  const far = impostorCount > 0 ? falseAccepts / impostorCount : 0;
  const frr = genuineCount > 0 ? falseRejects / genuineCount : 0;
  const total = genuineCount + impostorCount;
  const accuracy = total > 0 ? (total - falseAccepts - falseRejects) / total : 0;

  return { threshold, far, frr, accuracy, genuineCount, impostorCount };
}

/**
 * Finds Equal Error Rate (EER) threshold where |FAR - FRR| is minimized across evaluation samples.
 * Ensures threshold is empirically derived, not arbitrarily guessed (FR-FACE-006).
 */
export function findEqualErrorThreshold(samples: VerificationPairSample[]): {
  eer: number;
  recommendedThreshold: number;
  report: ThresholdEvaluationReport;
} {
  let bestReport = evaluateAtThreshold(samples, 0.5);
  let minDiff = Math.abs(bestReport.far - bestReport.frr);

  for (let t = 0.2; t <= 0.95; t += 0.01) {
    const threshold = Number(t.toFixed(2));
    const report = evaluateAtThreshold(samples, threshold);
    const diff = Math.abs(report.far - report.frr);
    if (diff < minDiff) {
      minDiff = diff;
      bestReport = report;
    }
  }

  return {
    eer: Number(((bestReport.far + bestReport.frr) / 2).toFixed(4)),
    recommendedThreshold: bestReport.threshold,
    report: bestReport,
  };
}
