import { examLocalRepository } from '@/data/local/examLocalRepository';
import { assertNoAnswerKeyLeak } from '@/domain/validators';
import { supabase } from '@/services/supabase';
import { sha256Hex } from '@/utils/sha256';
import type {
  LocalExamRecord,
  LocalProctorTokenHashRecord,
  LocalQuestionRecord,
  RemoteAssignedExam,
} from '@/types/educbt';

export interface PackageDownloadProgress {
  step: string;
  percent: number;
}

export const examPackageService = {
  async listRemoteAssignedExams(schoolId: string): Promise<RemoteAssignedExam[]> {
    const { data: exams, error } = await supabase
      .from('exams')
      .select(
        `
        id,
        school_id,
        title,
        instructions,
        duration_minutes,
        starts_at,
        ends_at,
        max_attempts,
        status,
        access_token_hash,
        access_token_hint,
        subjects ( name ),
        exam_packages ( id, version, manifest_hash, storage_path, is_current, status, manifest )
      `,
      )
      .eq('school_id', schoolId)
      .in('status', ['published', 'closed'])
      .order('starts_at', { ascending: true });

    if (error) {
      throw new Error('Gagal fetch daftar ujian dari server.');
    }

    const result: RemoteAssignedExam[] = (exams ?? []).map((row: Record<string, unknown>) => {
      const subjectObj = row.subjects as { name?: string } | null;
      const packages = (row.exam_packages as Array<Record<string, unknown>> | null) ?? [];
      const currentPkg = packages.find((p) => p.is_current === true && p.status === 'published');
      const manifest = (currentPkg?.manifest as Record<string, unknown> | undefined) ?? {};

      return {
        id: String(row.id),
        school_id: String(row.school_id),
        title: String(row.title),
        instructions: (row.instructions as string | null) ?? null,
        duration_minutes: Number(row.duration_minutes),
        starts_at: String(row.starts_at),
        ends_at: String(row.ends_at),
        max_attempts: Number(row.max_attempts),
        status: String(row.status),
        subject_name: subjectObj?.name ?? 'Mata Pelajaran',
        access_token_hash: (row.access_token_hash as string | null) ?? null,
        access_token_hint: (row.access_token_hint as string | null) ?? null,
        current_package: currentPkg
          ? {
              id: String(currentPkg.id),
              version: Number(currentPkg.version),
              manifest_hash: String(currentPkg.manifest_hash),
              storage_path: (currentPkg.storage_path as string | null) ?? null,
              question_count: Number(manifest.question_count ?? 0),
            }
          : null,
      };
    });

    for (const remote of result) {
      if (!remote.current_package) continue;
      const local = await examLocalRepository.getLocalExam(remote.id);
      const attempt = await examLocalRepository.getAttemptByExamId(remote.id);
      if (local && !attempt && local.package_version < remote.current_package.version) {
        await examLocalRepository.updateLocalExamStatus(remote.id, local.status, 1);
      }
      // Refresh unlock token hashes silently when online so newly issued Operator tokens are cached locally
      if (local) {
        const { data: tokenRows } = await supabase.rpc('list_exam_proctor_token_hashes', {
          p_school_id: remote.school_id,
          p_exam_id: remote.id,
        });
        if (Array.isArray(tokenRows) && tokenRows.length > 0) {
          await examLocalRepository.saveProctorTokenHashes(
            remote.id,
            (tokenRows as Array<Record<string, unknown>>).map((t) => ({
              token_jti: String(t.token_jti),
              exam_id: remote.id,
              token_hash: String(t.token_hash).toLowerCase(),
              expires_at: String(t.expires_at),
              used_locally: 0,
            })),
          );
        }
      }
    }

    return result;
  },

  async downloadAndVerifyExamPackage(
    remoteExam: RemoteAssignedExam,
    onProgress?: (p: PackageDownloadProgress) => void,
  ): Promise<LocalExamRecord> {
    if (!remoteExam.current_package) {
      throw new Error('Paket ujian belum dipublikasikan oleh Guru/Operator.');
    }

    const existingAttempt = await examLocalRepository.getAttemptByExamId(remoteExam.id);
    if (existingAttempt) {
      throw new Error('Paket ujian yang sedang/sudah dikerjakan tidak dapat ditimpa.');
    }

    const pkg = remoteExam.current_package;
    onProgress?.({ step: 'Fetch paket soal...', percent: 20 });

    let rawQuestions: Array<{
      question_id: string;
      question_number: number;
      question_text: string;
      option_a: string;
      option_b: string;
      option_c: string;
      option_d: string;
      media_path?: string | null;
    }> = [];

    let verifiedChecksum = pkg.manifest_hash;

    if (pkg.storage_path) {
      const { data: blob, error: storageErr } = await supabase.storage
        .from('educbt-exam-packages')
        .download(pkg.storage_path);

      if (!storageErr && blob) {
        onProgress?.({ step: 'Verifikasi SHA-256 paket...', percent: 50 });
        const serialized = await blob.text();
        const computedHash = sha256Hex(serialized);
        if (pkg.manifest_hash && computedHash.toLowerCase() !== pkg.manifest_hash.toLowerCase()) {
          throw new Error('Checksum SHA-256 tidak cocok. Ulangi unduhan paket.');
        }
        const parsed = JSON.parse(serialized) as { questions?: typeof rawQuestions };
        assertNoAnswerKeyLeak(parsed);
        rawQuestions = parsed.questions ?? [];
        verifiedChecksum = computedHash;
      }
    }

    if (rawQuestions.length === 0) {
      onProgress?.({ step: 'Fetch snapshot soal terotorisasi...', percent: 55 });
      const { data: rows, error: qErr } = await supabase
        .from('exam_package_questions')
        .select(
          'question_id, question_number, question_text, option_a, option_b, option_c, option_d, media_path',
        )
        .eq('package_id', pkg.id)
        .eq('exam_id', remoteExam.id)
        .eq('school_id', remoteExam.school_id)
        .order('question_number', { ascending: true });

      if (qErr || !rows || rows.length === 0) {
        throw new Error('Gagal mengunduh snapshot soal ujian.');
      }

      assertNoAnswerKeyLeak(rows);
      rawQuestions = rows;
      verifiedChecksum = sha256Hex(JSON.stringify(rows));
    }

    if (pkg.question_count > 0 && rawQuestions.length !== pkg.question_count) {
      throw new Error(`Paket tidak lengkap (${rawQuestions.length}/${pkg.question_count} soal).`);
    }

    onProgress?.({ step: 'Cache SHA-256 token unlock sesi (Operator)...', percent: 75 });
    const { data: tokenRows } = await supabase.rpc('list_exam_proctor_token_hashes', {
      p_school_id: remoteExam.school_id,
      p_exam_id: remoteExam.id,
    });

    const proctorTokens: LocalProctorTokenHashRecord[] = (
      (tokenRows as Array<Record<string, unknown>> | null) ?? []
    ).map((t) => ({
      token_jti: String(t.token_jti),
      exam_id: remoteExam.id,
      token_hash: String(t.token_hash).toLowerCase(),
      expires_at: String(t.expires_at),
      used_locally: 0,
    }));

    const localExam: LocalExamRecord = {
      exam_id: remoteExam.id,
      school_id: remoteExam.school_id,
      package_id: pkg.id,
      package_version: pkg.version,
      manifest_hash: verifiedChecksum,
      access_token_hash: remoteExam.access_token_hash,
      access_token_hint: remoteExam.access_token_hint,
      title: remoteExam.title,
      subject_name: remoteExam.subject_name,
      instructions: remoteExam.instructions ?? '',
      duration_seconds: remoteExam.duration_minutes * 60,
      question_count: rawQuestions.length,
      starts_at: remoteExam.starts_at,
      ends_at: remoteExam.ends_at,
      status: 'SIAP_DIKERJAKAN',
      downloaded_at: new Date().toISOString(),
      needs_update: 0,
    };

    const localQuestions: LocalQuestionRecord[] = rawQuestions.map((q) => ({
      question_id: q.question_id,
      exam_id: remoteExam.id,
      package_id: pkg.id,
      question_number: q.question_number,
      question_text: q.question_text,
      option_a: q.option_a,
      option_b: q.option_b,
      option_c: q.option_c,
      option_d: q.option_d,
      media_local_path: q.media_path ?? null,
    }));

    onProgress?.({ step: 'Write ke SQLite lokal...', percent: 90 });
    await examLocalRepository.saveDownloadedExamPackage({
      exam: localExam,
      questions: localQuestions,
      proctorTokens,
    });

    onProgress?.({ step: 'Verified & Offline Ready.', percent: 100 });
    return localExam;
  },
};
