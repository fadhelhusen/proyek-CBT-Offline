import type { AttemptStatus } from '@/types/educbt';

/**
 * Allowed state transitions per SRS Section 6.2:
 * NOT_STARTED -> DOWNLOADED -> READY -> IN_PROGRESS -> (SUSPENDED <-> IN_PROGRESS)
 * -> COMPLETED_LOCAL -> SUBMITTING -> SUBMITTED / EVALUATED / REVIEW_REQUIRED / SYNC_FAILED
 */
const ALLOWED_TRANSITIONS: Record<AttemptStatus, readonly AttemptStatus[]> = {
  NOT_STARTED: ['DOWNLOADED', 'CANCELLED_BY_ADMIN', 'EXPIRED'],
  DOWNLOADED: ['READY', 'DOWNLOADED', 'CANCELLED_BY_ADMIN', 'EXPIRED'],
  READY: ['IN_PROGRESS', 'CANCELLED_BY_ADMIN', 'EXPIRED'],
  IN_PROGRESS: ['SUSPENDED', 'COMPLETED_LOCAL', 'CANCELLED_BY_ADMIN', 'EXPIRED'],
  SUSPENDED: ['IN_PROGRESS', 'COMPLETED_LOCAL', 'CANCELLED_BY_ADMIN', 'EXPIRED'],
  COMPLETED_LOCAL: ['SUBMITTING', 'SYNC_FAILED'],
  SUBMITTING: ['SUBMITTED', 'EVALUATED', 'REVIEW_REQUIRED', 'SYNC_FAILED'],
  SYNC_FAILED: ['SUBMITTING'],
  SUBMITTED: ['EVALUATED', 'REVIEW_REQUIRED'],
  EVALUATED: [],
  REVIEW_REQUIRED: ['EVALUATED'],
  CANCELLED_BY_ADMIN: [],
  EXPIRED: [],
};

export function canTransitionAttemptStatus(from: AttemptStatus, to: AttemptStatus): boolean {
  if (from === to) return true;
  return ALLOWED_TRANSITIONS[from]?.includes(to) ?? false;
}

export function assertAttemptTransition(from: AttemptStatus, to: AttemptStatus): AttemptStatus {
  if (!canTransitionAttemptStatus(from, to)) {
    throw new Error(`Transisi status attempt tidak diizinkan: ${from} -> ${to}`);
  }
  return to;
}

export function isAttemptLockedForEditing(status: AttemptStatus): boolean {
  return (
    status === 'SUSPENDED' ||
    status === 'COMPLETED_LOCAL' ||
    status === 'SUBMITTING' ||
    status === 'SUBMITTED' ||
    status === 'EVALUATED' ||
    status === 'REVIEW_REQUIRED' ||
    status === 'SYNC_FAILED' ||
    status === 'CANCELLED_BY_ADMIN' ||
    status === 'EXPIRED'
  );
}

export function isAttemptEditable(status: AttemptStatus): boolean {
  return status === 'IN_PROGRESS';
}
