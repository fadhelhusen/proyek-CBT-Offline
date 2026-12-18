import { router } from 'expo-router';
import type { Href } from 'expo-router';
import {
  NON_RETURNABLE_ROUTES,
  ROOT_ROUTES,
  resolveBackAction,
  type BackResolution,
  type HistoryEntry,
} from '@/domain/rules/backRouting';

export { resolveBackAction, type BackResolution, type HistoryEntry };

const historyStack: HistoryEntry[] = [];
let backBlockReason: string | null = null;
let activeExamFlowId: string | null = null;
let activeExamFlowTitle: string | null = null;

export function setBackBlocked(reason: string | null): void {
  backBlockReason = reason;
}

export function getBackBlockReason(): string | null {
  return backBlockReason;
}

export function clearNavigationHistory(): void {
  historyStack.length = 0;
  activeExamFlowId = null;
  activeExamFlowTitle = null;
}

export function setActiveExamFlow(examId: string | null, examTitle?: string | null): void {
  activeExamFlowId = examId && examId.trim() ? examId.trim() : null;
  if (examTitle !== undefined) {
    activeExamFlowTitle = examTitle && examTitle.trim() ? examTitle.trim() : null;
  }
}

export function getActiveExamFlow(): { examId: string | null; examTitle: string | null } {
  return { examId: activeExamFlowId, examTitle: activeExamFlowTitle };
}

export function recordRouteVisit(pathname: string, params?: Record<string, string>): void {
  if (!pathname) return;

  if (
    pathname === '/detail-ujian' ||
    pathname === '/exam-readiness' ||
    pathname === '/token-ujian' ||
    pathname === '/exam-room' ||
    pathname === '/exam-lock-timeline'
  ) {
    if (params?.id) {
      activeExamFlowId = params.id;
    }
  } else if (pathname === '/verifikasi-wajah' && params?.examId) {
    activeExamFlowId = params.examId;
    if (params.examTitle) activeExamFlowTitle = params.examTitle;
  }

  if (ROOT_ROUTES.has(pathname)) {
    historyStack.length = 0;
    historyStack.push({ pathname });
    if (pathname === '/home-dashboard' || pathname === '/login') {
      activeExamFlowId = null;
      activeExamFlowTitle = null;
    }
    return;
  }

  if (NON_RETURNABLE_ROUTES.has(pathname)) {
    return;
  }

  // Cegah loop ping-pong (A -> B -> A): potong stack ke indeks sebelumnya bila sudah dikunjungi
  const existingIndex = historyStack.findIndex((entry) => entry.pathname === pathname);
  if (existingIndex >= 0) {
    historyStack.splice(existingIndex + 1);
    historyStack[existingIndex].params = params;
    return;
  }

  historyStack.push({ pathname, params });
  if (historyStack.length > 20) {
    historyStack.shift();
  }
}

export function popPreviousHistoryEntry(currentPathname: string): HistoryEntry | null {
  while (historyStack.length > 0) {
    const top = historyStack[historyStack.length - 1];
    if (top.pathname === currentPathname) {
      historyStack.pop();
    } else {
      break;
    }
  }

  while (historyStack.length > 0) {
    const candidate = historyStack.pop()!;
    if (!NON_RETURNABLE_ROUTES.has(candidate.pathname) && candidate.pathname !== currentPathname) {
      return candidate;
    }
  }

  return null;
}

/**
 * Navigasi mundur aman untuk tombol "← Kembali" di layar (Android, iOS, Web).
 * Menggunakan stack riwayat yang sudah bebas loop & bebas rute transient (splash/verification/exam-room).
 */
export function safeGoBack(fallbackHref: Href, currentPathname?: string): void {
  if (backBlockReason) return;

  if (currentPathname) {
    const prev = popPreviousHistoryEntry(currentPathname);
    if (prev) {
      if (prev.params && Object.keys(prev.params).length > 0) {
        router.navigate({
          pathname: prev.pathname,
          params: prev.params,
        } as unknown as Href);
      } else {
        router.navigate(prev.pathname as Href);
      }
      return;
    }
  }

  router.navigate(fallbackHref);
}
