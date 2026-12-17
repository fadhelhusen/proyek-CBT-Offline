import test from 'node:test';
import assert from 'node:assert/strict';

import {
  assertNoAnswerKeyLeak,
  buildExamTokenQrPayload,
  generateExamAccessToken,
  generateNumericUnlockToken,
  parseExamTokenQrPayload,
  validateExamAccessTokenFormat,
  validateUnlockTokenFormat,
} from '../../src/domain/validators/index.ts';
import {
  verifyExamAccessTokenHashOffline,
  verifyProctorTokenHashOffline,
} from '../../src/domain/rules/proctorToken.ts';
import { sha256Hex } from '../../src/utils/sha256.ts';
import { canTransitionAttemptStatus } from '../../src/domain/state-machines/attemptStateMachine.ts';

test('Token Soal selalu 6 karakter kapital & angka (contoh KL7H55)', () => {
  for (let i = 0; i < 20; i++) {
    const tok = generateExamAccessToken();
    assert.equal(tok.length, 6);
    assert.match(tok, /^[A-Z0-9]{6}$/);
    assert.equal(validateExamAccessTokenFormat(tok), null);
  }
  assert.equal(validateExamAccessTokenFormat('KL7H55'), null);
  assert.notEqual(validateExamAccessTokenFormat('KL7'), null);
});

test('QR Payload Token Soal dapat dibentuk & di-parse kembali dengan akurat', () => {
  const payload = buildExamTokenQrPayload({ examId: 'exam-123', token: 'KL7H55', title: 'UTS MTK' });
  const parsed = parseExamTokenQrPayload(payload);
  assert.deepEqual(parsed, { token: 'KL7H55', examId: 'exam-123' });

  const direct = parseExamTokenQrPayload('kl7h55');
  assert.equal(direct?.token, 'KL7H55');
});

test('Token Sesi Kunci selalu 6 digit angka saja', () => {
  for (let i = 0; i < 20; i++) {
    const pin = generateNumericUnlockToken();
    assert.equal(pin.length, 6);
    assert.match(pin, /^\d{6}$/);
    assert.equal(validateUnlockTokenFormat(pin), null);
  }
  assert.notEqual(validateUnlockTokenFormat('12345'), null);
});

test('Verifikasi offline SHA-256 Token Soal dan Token Sesi Kunci (single-use)', () => {
  const accessHash = sha256Hex('KL7H55');
  assert.equal(
    verifyExamAccessTokenHashOffline({ candidateHash: sha256Hex('KL7H55'), expectedHash: accessHash }).valid,
    true,
  );
  assert.equal(
    verifyExamAccessTokenHashOffline({ candidateHash: sha256Hex('WRONG1'), expectedHash: accessHash }).valid,
    false,
  );

  const unlockHash = sha256Hex('482910');
  const futureIso = new Date(Date.now() + 3600_000).toISOString();
  const ok = verifyProctorTokenHashOffline({
    candidateHash: unlockHash,
    examId: 'exam-1',
    storedTokens: [
      { token_jti: 'jti-1', exam_id: '*', token_hash: unlockHash, expires_at: futureIso, used_locally: 0 },
    ],
    failedAttempts: 0,
  });
  assert.equal(ok.valid, true);
  assert.equal(ok.matchedJti, 'jti-1');

  const reused = verifyProctorTokenHashOffline({
    candidateHash: unlockHash,
    examId: 'exam-1',
    storedTokens: [
      { token_jti: 'jti-1', exam_id: '*', token_hash: unlockHash, expires_at: futureIso, used_locally: 1 },
    ],
    failedAttempts: 0,
  });
  assert.equal(reused.valid, false);
});

test('Guard kebocoran kunci jawaban & state machine attempt', () => {
  assert.throws(() => assertNoAnswerKeyLeak([{ id: '1', correct_option: 'A' }]));
  assert.doesNotThrow(() => assertNoAnswerKeyLeak([{ id: '1', option_a: '10' }]));
  assert.equal(canTransitionAttemptStatus('IN_PROGRESS', 'SUSPENDED'), true);
  assert.equal(canTransitionAttemptStatus('SUSPENDED', 'IN_PROGRESS'), true);
  assert.equal(canTransitionAttemptStatus('EVALUATED', 'IN_PROGRESS'), false);
});
