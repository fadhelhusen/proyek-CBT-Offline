import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Role } from '@/constants/roles';
import { supabase } from '@/lib/supabase';
import { adminTambahAkun } from '@/services/api';
import { randomUuid } from '@/utils/sha256';

const STORAGE_KEY = 'cbt_google_registrations_v1';

export type GoogleRegistrationStatus = 'pending' | 'approved' | 'rejected';

export interface GoogleRegistrationRequest {
  id: string;
  auth_user_id: string;
  google_email: string;
  nama: string;
  username: string;
  role: Role;
  kelas: string | null;
  mapel: string | null;
  notes: string | null;
  status: GoogleRegistrationStatus;
  rejection_reason: string | null;
  created_at: string;
  reviewed_at: string | null;
}

async function readLocal(): Promise<GoogleRegistrationRequest[]> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as GoogleRegistrationRequest[]) : [];
  } catch {
    return [];
  }
}

async function writeLocal(list: GoogleRegistrationRequest[]): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(list));
}

export const googleRegistrationService = {
  async getMyRequest(authUserId: string, email: string): Promise<GoogleRegistrationRequest | null> {
    try {
      const { data, error } = await supabase.rpc('get_my_google_registration');
      if (!error && data) {
        const row = Array.isArray(data) ? data[0] : data;
        if (row?.id) return row as GoogleRegistrationRequest;
      }
    } catch {
      // Fallback ke penyimpanan lokal
    }

    const local = await readLocal();
    const lowerEmail = email.trim().toLowerCase();
    return (
      local.find(
        (r) =>
          r.auth_user_id === authUserId ||
          r.google_email.trim().toLowerCase() === lowerEmail,
      ) ?? null
    );
  },

  async submitRequest(params: {
    authUserId: string;
    email: string;
    nama: string;
    username: string;
    kelas: string;
    password?: string;
    notes: string | null;
  }): Promise<GoogleRegistrationRequest> {
    const now = new Date().toISOString();
    let record: GoogleRegistrationRequest = {
      id: randomUuid(),
      auth_user_id: params.authUserId,
      google_email: params.email.trim().toLowerCase(),
      nama: params.nama.trim(),
      username: params.username.trim(),
      role: 'siswa',
      kelas: params.kelas.trim() || null,
      mapel: null,
      notes: params.notes?.trim() || null,
      status: 'pending',
      rejection_reason: null,
      created_at: now,
      reviewed_at: null,
    };

    const { data, error } = await supabase.rpc('submit_google_registration', {
      p_nama: record.nama,
      p_username: record.username,
      p_role: 'siswa',
      p_kelas: record.kelas,
      p_mapel: null,
      p_notes: record.notes,
      p_password: params.password ?? null,
    });

    if (error) {
      // Jika RPC versi lama (6 parameter) yang terpasang, coba panggil tanpa p_password
      if (/could not find the function/i.test(error.message)) {
        const retry = await supabase.rpc('submit_google_registration', {
          p_nama: record.nama,
          p_username: record.username,
          p_role: 'siswa',
          p_kelas: record.kelas,
          p_mapel: null,
          p_notes: record.notes,
        });
        if (retry.error) {
          throw new Error(retry.error.message);
        }
        const retryRow = Array.isArray(retry.data) ? retry.data[0] : retry.data;
        if (retryRow?.id) record = retryRow as GoogleRegistrationRequest;
      } else {
        throw new Error(error.message);
      }
    } else if (data) {
      const row = Array.isArray(data) ? data[0] : data;
      if (row?.id) record = row as GoogleRegistrationRequest;
    }

    const local = await readLocal();
    const filtered = local.filter(
      (r) =>
        r.auth_user_id !== record.auth_user_id &&
        r.google_email.toLowerCase() !== record.google_email.toLowerCase(),
    );
    await writeLocal([record, ...filtered]);
    return record;
  },

  async cancelMyRequest(authUserId: string, email: string): Promise<void> {
    try {
      await supabase.rpc('cancel_my_google_registration');
    } catch {
      // Ignore if not migrated
    }
    const local = await readLocal();
    const lowerEmail = email.trim().toLowerCase();
    await writeLocal(
      local.filter(
        (r) =>
          r.auth_user_id !== authUserId &&
          r.google_email.toLowerCase() !== lowerEmail,
      ),
    );
  },

  async listAllRequests(): Promise<GoogleRegistrationRequest[]> {
    const local = await readLocal();
    try {
      const { data, error } = await supabase.rpc('admin_list_google_registrations');
      if (!error && Array.isArray(data) && data.length > 0) {
        const remote = data as GoogleRegistrationRequest[];
        const remoteIds = new Set(remote.map((r) => r.id));
        return [...remote, ...local.filter((l) => !remoteIds.has(l.id))];
      }
    } catch {
      // Fallback ke lokal
    }
    return local;
  },

  async approveRequest(req: GoogleRegistrationRequest): Promise<void> {
    let handledByRpc = false;
    try {
      const { error } = await supabase.rpc('admin_review_google_registration', {
        p_request_id: req.id,
        p_approve: true,
        p_rejection_reason: null,
      });
      if (!error) handledByRpc = true;
    } catch {
      // Fallback via adminTambahAkun Fadli yang sudah ada
    }

    if (!handledByRpc) {
      // Hanya akun siswa yang boleh disetujui dari pendaftaran mandiri
      await adminTambahAkun(
        {
          username: req.username,
          nama: req.nama,
          role: 'siswa',
          kelas: req.kelas,
          mapel: null,
          email: req.google_email,
        },
        'siswa123',
      );
    }

    const local = await readLocal();
    const updated = local.map((item) =>
      item.id === req.id
        ? { ...item, status: 'approved' as const, reviewed_at: new Date().toISOString() }
        : item,
    );
    await writeLocal(updated);
  },

  async rejectRequest(req: GoogleRegistrationRequest, reason: string): Promise<void> {
    try {
      await supabase.rpc('admin_review_google_registration', {
        p_request_id: req.id,
        p_approve: false,
        p_rejection_reason: reason.trim() || 'Ditolak oleh Admin.',
      });
    } catch {
      // Fallback lokal
    }

    const local = await readLocal();
    const updated = local.map((item) =>
      item.id === req.id
        ? {
            ...item,
            status: 'rejected' as const,
            rejection_reason: reason.trim() || 'Ditolak oleh Admin.',
            reviewed_at: new Date().toISOString(),
          }
        : item,
    );
    await writeLocal(updated);
  },
};
