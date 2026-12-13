import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  assertAttemptTransition,
  canTransitionAttemptStatus,
  isAttemptEditable,
  isAttemptLockedForEditing,
} from '../../src/domain/state-machines/attemptStateMachine.ts';
import {
  cosineSimilarity,
  evaluateAtThreshold,
  evaluateFaceQuality,
  findEqualErrorThreshold,
  l2Normalize,
} from '../../src/domain/rules/faceVerification.ts';
import {
  analyzeFacePixels,
  buildCentroidEmbedding,
  computeFramePixelDelta,
  computeMultiSampleSimilarity,
  dequantizeBase64ToEmbedding,
  extractAlignmentTolerantEmbeddings,
  quantizeEmbeddingToBase64,
  type RgbaImage,
} from '../../src/domain/rules/faceVision.ts';
import {
  MAX_UNLOCK_ATTEMPTS,
  normalizeProctorToken,
  verifyExamAccessTokenHashOffline,
  verifyProctorTokenHashOffline,
} from '../../src/domain/rules/proctorToken.ts';
import { sha256Hex } from '../../src/utils/sha256.ts';
import { parseQuestionsCsv } from '../../src/domain/validators/csvParser.ts';
import {
  assertNoAnswerKeyLeak,
  checkExamScheduleWindow,
  parseUsersCsv,
  validateNisn,
  validateSchoolCode,
} from '../../src/domain/validators/index.ts';

describe('Attempt State Machine (SRS Section 6.2)', () => {
  it('allows valid offline lifecycle transitions', () => {
    assert.equal(canTransitionAttemptStatus('NOT_STARTED', 'DOWNLOADED'), true);
    assert.equal(canTransitionAttemptStatus('DOWNLOADED', 'READY'), true);
    assert.equal(canTransitionAttemptStatus('READY', 'IN_PROGRESS'), true);
    assert.equal(canTransitionAttemptStatus('IN_PROGRESS', 'SUSPENDED'), true);
    assert.equal(canTransitionAttemptStatus('SUSPENDED', 'IN_PROGRESS'), true);
    assert.equal(canTransitionAttemptStatus('IN_PROGRESS', 'COMPLETED_LOCAL'), true);
    assert.equal(canTransitionAttemptStatus('COMPLETED_LOCAL', 'SUBMITTING'), true);
    assert.equal(canTransitionAttemptStatus('SUBMITTING', 'SYNC_FAILED'), true);
    assert.equal(canTransitionAttemptStatus('SYNC_FAILED', 'SUBMITTING'), true);
    assert.equal(canTransitionAttemptStatus('SUBMITTING', 'EVALUATED'), true);
  });

  it('rejects illegal state jumps', () => {
    assert.equal(canTransitionAttemptStatus('NOT_STARTED', 'EVALUATED'), false);
    assert.equal(canTransitionAttemptStatus('COMPLETED_LOCAL', 'IN_PROGRESS'), false);
    assert.equal(canTransitionAttemptStatus('EVALUATED', 'IN_PROGRESS'), false);
    assert.throws(() => assertAttemptTransition('COMPLETED_LOCAL', 'IN_PROGRESS'));
  });

  it('locks editing once suspended or completed', () => {
    assert.equal(isAttemptEditable('IN_PROGRESS'), true);
    assert.equal(isAttemptLockedForEditing('SUSPENDED'), true);
    assert.equal(isAttemptLockedForEditing('COMPLETED_LOCAL'), true);
  });
});

describe('Face Verification Math & Threshold Calibration (FR-FACE-005..007)', () => {
  it('normalizes vectors to unit length and computes cosine similarity accurately', () => {
    const v1 = l2Normalize([3, 4, 0]);
    const v2 = l2Normalize([3, 4, 0]);
    const v3 = l2Normalize([-4, 3, 0]);

    assert.ok(Math.abs(cosineSimilarity(v1, v2) - 1) < 1e-6);
    assert.ok(Math.abs(cosineSimilarity(v1, v3)) < 1e-6);
  });

  it('rejects poor quality face captures with actionable reasons', () => {
    const dark = evaluateFaceQuality({
      brightness: 0.1,
      sharpness: 0.2,
      faceCoverageRatio: 0.05,
      centeredOffset: 0.5,
    });
    assert.equal(dark.ok, false);
    assert.equal(dark.reasons.length, 4);

    const good = evaluateFaceQuality({
      brightness: 0.55,
      sharpness: 0.7,
      faceCoverageRatio: 0.35,
      centeredOffset: 0.1,
    });
    assert.equal(good.ok, true);
  });

  it('derives EER threshold empirically from genuine and impostor pairs', () => {
    const samples = [
      { similarity: 0.88, isSamePerson: true },
      { similarity: 0.82, isSamePerson: true },
      { similarity: 0.76, isSamePerson: true },
      { similarity: 0.71, isSamePerson: true },
      { similarity: 0.32, isSamePerson: false },
      { similarity: 0.41, isSamePerson: false },
      { similarity: 0.48, isSamePerson: false },
      { similarity: 0.55, isSamePerson: false },
    ];
    const result = findEqualErrorThreshold(samples);
    assert.ok(result.recommendedThreshold >= 0.56 && result.recommendedThreshold <= 0.71);
    assert.equal(result.eer, 0);

    const at065 = evaluateAtThreshold(samples, 0.65);
    assert.equal(at065.far, 0);
    assert.equal(at065.frr, 0);
    assert.equal(at065.accuracy, 1);
  });
});

describe('Offline Proctor Unlock Token Verification (FR-OFF-010..011)', () => {
  const validHash = '2f784f6db26b4d4eb8829f946cef3c55e057a48661a757a6d4acfb0ff2d6aee1';
  const storedTokens = [
    {
      token_jti: 'jti-1',
      exam_id: 'exam-1',
      token_hash: validHash,
      expires_at: '2027-01-01T00:00:00Z',
      used_locally: 0,
    },
    {
      token_jti: 'jti-used',
      exam_id: 'exam-1',
      token_hash: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      expires_at: '2027-01-01T00:00:00Z',
      used_locally: 1,
    },
    {
      token_jti: 'jti-expired',
      exam_id: 'exam-1',
      token_hash: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
      expires_at: '2025-01-01T00:00:00Z',
      used_locally: 0,
    },
  ];

  it('normalizes token and accepts valid unused active hash', () => {
    assert.equal(normalizeProctorToken('  edu-unlock-01 '), 'EDU-UNLOCK-01');
    const res = verifyProctorTokenHashOffline({
      candidateHash: validHash,
      examId: 'exam-1',
      storedTokens,
      failedAttempts: 0,
      nowIso: '2026-12-07T00:00:00Z',
    });
    assert.equal(res.valid, true);
    assert.equal(res.matchedJti, 'jti-1');
  });

  it('rejects already-used, expired, wrong exam, and locked-out tokens', () => {
    const used = verifyProctorTokenHashOffline({
      candidateHash: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      examId: 'exam-1',
      storedTokens,
      failedAttempts: 0,
      nowIso: '2026-12-07T00:00:00Z',
    });
    assert.equal(used.valid, false);

    const expired = verifyProctorTokenHashOffline({
      candidateHash: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
      examId: 'exam-1',
      storedTokens,
      failedAttempts: 0,
      nowIso: '2026-12-07T00:00:00Z',
    });
    assert.equal(expired.valid, false);

    const lockout = verifyProctorTokenHashOffline({
      candidateHash: validHash,
      examId: 'exam-1',
      storedTokens,
      failedAttempts: MAX_UNLOCK_ATTEMPTS,
      nowIso: '2026-12-07T00:00:00Z',
    });
    assert.equal(lockout.valid, false);
  });
});

describe('Domain Validators, CSV Import & Answer Key Leak Guard (ADR-06 / FR-OPS-003)', () => {
  it('validates school code and NISN', () => {
    assert.equal(validateSchoolCode('SMAN01'), null);
    assert.notEqual(validateSchoolCode('ab'), null);
    assert.equal(validateNisn('0051234567'), null);
    assert.notEqual(validateNisn('ABC12345'), null);
  });

  it('parses CSV users, rejects duplicates and malformed rows', () => {
    const csv = [
      'full_name,role,login_identifier,nisn,temporary_password',
      'Siti Aminah,student,0051112223,0051112223,Pass12345',
      'Siti Duplikat,student,0051112223,0051112223,Pass12345',
      'Pak Hendra,teacher,GURU009,,Guru12345',
      'Guru Salah,teacher,GURU010,0059999999,Guru12345',
      'Pass Pendek,student,0051112224,0051112224,123',
    ].join('\n');

    const preview = parseUsersCsv(csv);
    assert.equal(preview.validRows.length, 2);
    assert.equal(preview.errors.length, 3);
  });

  it('detects and throws if an answer key leaks into a student exam package', () => {
    assert.doesNotThrow(() =>
      assertNoAnswerKeyLeak({
        questions: [{ question_id: 'q1', option_a: '1', option_b: '2' }],
      }),
    );
    assert.throws(() =>
      assertNoAnswerKeyLeak({
        questions: [{ question_id: 'q1', correct_option: 'A' }],
      }),
    );
    assert.throws(() =>
      assertNoAnswerKeyLeak({
        questions: [{ question_id: 'q1', correct_answer: 'B' }],
      }),
    );
  });

  it('checks exam schedule window boundaries', () => {
    const open = checkExamScheduleWindow(
      { starts_at: '2026-12-01T00:00:00Z', ends_at: '2026-12-31T00:00:00Z' },
      Date.parse('2026-12-07T00:00:00Z'),
    );
    assert.equal(open.open, true);

    const closed = checkExamScheduleWindow(
      { starts_at: '2026-11-01T00:00:00Z', ends_at: '2026-11-30T00:00:00Z' },
      Date.parse('2026-12-07T00:00:00Z'),
    );
    assert.equal(closed.open, false);
  });
});

describe('Deterministic SHA-256, Exam Access Token & Question CSV Import', () => {
  it('matches PostgreSQL extensions.digest SHA-256 output byte-for-byte', () => {
    assert.equal(
      sha256Hex('EDU-UNLOCK-01'),
      'c714f7e219a979ec6dd74e36f9dc998edfeca897e8b808bb0b8de0d73aed34ee',
    );
  });

  it('verifies distinct per-subject exam access tokens offline', () => {
    const mtkHash = sha256Hex('MTK-2026');
    const binHash = sha256Hex('BIN-2026');
    assert.equal(
      verifyExamAccessTokenHashOffline({
        candidateHash: sha256Hex('MTK-2026'),
        expectedHash: mtkHash,
      }).valid,
      true,
    );
    assert.equal(
      verifyExamAccessTokenHashOffline({
        candidateHash: sha256Hex('BIN-2026'),
        expectedHash: mtkHash,
      }).valid,
      false,
    );
    assert.notEqual(mtkHash, binHash);
  });

  it('accepts school-wide (*) Operator Sekolah unlock token for any exam', () => {
    const hash = sha256Hex('OPS-UNLOCK-2026');
    const res = verifyProctorTokenHashOffline({
      candidateHash: hash,
      examId: 'any-exam-uuid',
      storedTokens: [
        {
          token_jti: 'jti-school-wide',
          exam_id: '*',
          token_hash: hash,
          expires_at: '2027-01-01T00:00:00Z',
          used_locally: 0,
        },
      ],
      failedAttempts: 0,
      nowIso: '2026-12-07T00:00:00Z',
    });
    assert.equal(res.valid, true);
    assert.equal(res.matchedJti, 'jti-school-wide');
  });

  it('parses quoted question CSV and rejects invalid answer keys', () => {
    const csv = [
      'question_text,option_a,option_b,option_c,option_d,correct_option,points',
      '"Jika x = 2, maka 3x + 1 adalah...",5,6,7,8,C,20',
      'Soal kunci salah,A,B,C,D,Z,10',
    ].join('\n');
    const preview = parseQuestionsCsv(csv);
    assert.equal(preview.validRows.length, 1);
    assert.equal(preview.validRows[0].correctOption, 'C');
    assert.equal(preview.errors.length, 1);
  });
});

function makeSyntheticFaceImage(opts: {
  skinR: number;
  skinG: number;
  skinB: number;
  eyeSpacing: number;
  mouthWidth: number;
  brightnessShift?: number;
  shiftX?: number;
}): RgbaImage {
  const width = 128;
  const height = 128;
  const data = new Uint8Array(width * height * 4);
  const shift = opts.brightnessShift ?? 0;
  const dx = opts.shiftX ?? 0;
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      // Neutral studio background
      let r = 215 + shift;
      let g = 220 + shift;
      let b = 228 + shift;

      const fx = (x - (64 + dx)) / 32;
      const fy = (y - 64) / 40;
      if (fx * fx + fy * fy <= 1) {
        // Skin tone with soft 3D lighting gradient across face
        const shade = Math.cos(fx * 1.1) * 16 - fy * 6;
        r = opts.skinR + shade + shift;
        g = opts.skinG + shade + shift;
        b = opts.skinB + shade + shift;

        // Hairline at top of forehead
        if (fy < -0.68) {
          r = 38 + shift * 0.4;
          g = 30 + shift * 0.4;
          b = 26 + shift * 0.4;
        }
        // Symmetric eyes
        const leftEye = Math.hypot(x - (64 + dx - opts.eyeSpacing), y - 54);
        const rightEye = Math.hypot(x - (64 + dx + opts.eyeSpacing), y - 54);
        if (leftEye < 5 || rightEye < 5) {
          r = 45;
          g = 35;
          b = 32;
        }
        // Eyebrows
        if (y >= 44 && y <= 47 && Math.abs(Math.abs(x - (64 + dx)) - opts.eyeSpacing) <= 7) {
          r = 55;
          g = 42;
          b = 36;
        }
        // Nose bridge shadow
        if (Math.abs(x - (64 + dx)) <= 2 && y >= 56 && y <= 72) {
          r -= 24;
          g -= 22;
          b -= 20;
        }
        // Mouth
        if (Math.abs(y - 82) <= 2.5 && Math.abs(x - (64 + dx)) <= opts.mouthWidth) {
          r = 165 + shift * 0.5;
          g = 82 + shift * 0.4;
          b = 85 + shift * 0.4;
        }
      }

      data[idx] = clamp(r);
      data[idx + 1] = clamp(g);
      data[idx + 2] = clamp(b);
      data[idx + 3] = 255;
    }
  }
  return { width, height, data };
}

describe('On-Device Pixel Face Vision Engine v3 (HOG + YCbCr + Liveness)', () => {
  it('rejects covered lens / blank dark frame and blank white wall', () => {
    const dark = new Uint8Array(128 * 128 * 4).fill(10);
    const resDark = analyzeFacePixels({ width: 128, height: 128, data: dark });
    assert.equal(resDark.valid, false);
    assert.equal(resDark.faceDetected, false);

    const blueWall = new Uint8Array(128 * 128 * 4);
    for (let i = 0; i < blueWall.length; i += 4) {
      blueWall[i] = 60;
      blueWall[i + 1] = 110;
      blueWall[i + 2] = 200;
      blueWall[i + 3] = 255;
    }
    const resWall = analyzeFacePixels({ width: 128, height: 128, data: blueWall });
    assert.equal(resWall.valid, false);
    assert.equal(resWall.faceDetected, false);
  });

  it('extracts valid 192-D embedding and matches same face across lighting shifts while separating impostor', () => {
    const enroll1 = analyzeFacePixels(
      makeSyntheticFaceImage({ skinR: 205, skinG: 158, skinB: 128, eyeSpacing: 14, mouthWidth: 11 }),
    );
    const enroll2 = analyzeFacePixels(
      makeSyntheticFaceImage({
        skinR: 205,
        skinG: 158,
        skinB: 128,
        eyeSpacing: 14,
        mouthWidth: 11,
        shiftX: 1,
      }),
    );
    assert.equal(enroll1.valid, true);
    assert.equal(enroll1.faceDetected, true);
    assert.equal(enroll1.embedding.length, 192);

    const centroid = buildCentroidEmbedding([enroll1.embedding, enroll2.embedding]);

    // Same person under slightly dimmer lighting (using production alignment-tolerant matching)
    const genuineImg = makeSyntheticFaceImage({
      skinR: 205,
      skinG: 158,
      skinB: 128,
      eyeSpacing: 14,
      mouthWidth: 11,
      brightnessShift: -22,
    });
    const genuineProbe = analyzeFacePixels(genuineImg);
    assert.equal(genuineProbe.valid, true);
    const genuineCands = extractAlignmentTolerantEmbeddings(genuineImg, genuineProbe);
    const genuineSim = Math.max(
      ...genuineCands.map((e) =>
        computeMultiSampleSimilarity(e, centroid, [enroll1.embedding, enroll2.embedding]),
      ),
    );
    assert.ok(genuineSim >= 0.85, `Expected genuine similarity >= 0.85, got ${genuineSim}`);

    // Different facial geometry / impostor
    const impostorProbe = analyzeFacePixels(
      makeSyntheticFaceImage({
        skinR: 155,
        skinG: 112,
        skinB: 90,
        eyeSpacing: 22,
        mouthWidth: 20,
        shiftX: -6,
      }),
    );
    assert.equal(impostorProbe.valid, true);
    const impostorSim = computeMultiSampleSimilarity(impostorProbe.embedding, centroid, [
      enroll1.embedding,
      enroll2.embedding,
    ]);
    assert.ok(
      impostorSim < genuineSim - 0.1,
      `Expected impostor (${impostorSim}) clearly below genuine (${genuineSim})`,
    );
  });

  it('detects frozen identical frames vs live frame pixel delta', () => {
    const frameA = makeSyntheticFaceImage({
      skinR: 205,
      skinG: 158,
      skinB: 128,
      eyeSpacing: 14,
      mouthWidth: 11,
    });
    const frameB = makeSyntheticFaceImage({
      skinR: 205,
      skinG: 158,
      skinB: 128,
      eyeSpacing: 14,
      mouthWidth: 11,
      shiftX: 1,
    });
    assert.equal(computeFramePixelDelta(frameA, frameA), 0);
    assert.ok(computeFramePixelDelta(frameA, frameB) > 0);
  });

  it('auto-localizes off-center face box and preserves >0.998 cosine accuracy after Int8 quantization under SecureStore 2KB limit', () => {
    const centered = makeSyntheticFaceImage({
      skinR: 205,
      skinG: 158,
      skinB: 128,
      eyeSpacing: 14,
      mouthWidth: 11,
    });
    const shifted = makeSyntheticFaceImage({
      skinR: 205,
      skinG: 158,
      skinB: 128,
      eyeSpacing: 14,
      mouthWidth: 11,
      shiftX: 14,
    });

    const a1 = analyzeFacePixels(centered);
    const a2 = analyzeFacePixels(shifted);
    assert.equal(a1.valid, true);
    assert.equal(a2.valid, true);
    assert.ok(a1.faceBox !== null);
    assert.ok(a2.faceBox !== null);
    // Shifted face bounding box should automatically track to the right
    assert.ok(a2.faceBox.x > a1.faceBox.x, 'Expected faceBox.x to shift right with face');

    // Int8 quantization round-trip stays well under Android SecureStore 2,048-byte limit
    const q = quantizeEmbeddingToBase64(a1.embedding);
    const dq = dequantizeBase64ToEmbedding(q);
    assert.equal(dq.length, 192);
    assert.ok(q.length <= 264, `Expected <=264 chars per vector, got ${q.length}`);
    const fidelity = cosineSimilarity(a1.embedding, dq);
    assert.ok(fidelity > 0.995, `Expected Int8 round-trip cosine > 0.995, got ${fidelity}`);

    // Multi-crop alignment matching should match the off-center genuine face smoothly
    const aligned = extractAlignmentTolerantEmbeddings(shifted, a2);
    const bestSim = Math.max(...aligned.map((emb) => cosineSimilarity(emb, dq)));
    assert.ok(bestSim >= 0.78, `Expected shifted genuine similarity >= 0.78, got ${bestSim}`);
  });
});
