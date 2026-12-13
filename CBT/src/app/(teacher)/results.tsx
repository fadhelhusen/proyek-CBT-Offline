import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Card } from '@/components/Card';
import { StateView } from '@/components/feedback/StateView';
import { GradientButton } from '@/components/GradientButton';
import { RoleSidebarLayout } from '@/components/layout/RoleSidebarLayout';
import { ThemedText } from '@/components/themed-text';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { getTeacherSidebarSections } from '@/constants/roleNavigation';
import { Radius } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { academicService } from '@/services/academicService';
import { useAuth } from '@/stores/AuthContext';
import { useToast } from '@/stores/ToastContext';
import { buildCsvDocument, exportCsvFile } from '@/utils/csvTransfer';

export default function TeacherResultsScreen() {
  const theme = useTheme();
  const { showToast } = useToast();
  const { session } = useAuth();
  const school = session?.activeMembership?.school;
  const schoolId = school?.id ?? '';
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Array<Record<string, unknown>>>([]);

  const filteredResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return results;
    return results.filter((r) => {
      const att = r.exam_attempts as Record<string, unknown> | null;
      const examTitle = String((att?.exams as { title?: string } | null)?.title ?? '').toLowerCase();
      const mem = att?.school_memberships as {
        login_identifier?: string;
        profiles?: { full_name?: string };
      } | null;
      const studentName = (mem?.profiles?.full_name ?? '').toLowerCase();
      const nisn = (mem?.login_identifier ?? '').toLowerCase();
      return examTitle.includes(q) || studentName.includes(q) || nisn.includes(q);
    });
  }, [results, query]);

  const loadResults = useCallback(async () => {
    if (!schoolId) return;
    setLoading(true);
    try {
      const data = await academicService.listExamResults(schoolId);
      setResults(data);
    } finally {
      setLoading(false);
    }
  }, [schoolId]);

  useEffect(() => {
    loadResults();
  }, [loadResults]);

  async function handleExportCsv() {
    const csv = buildCsvDocument(
      ['Ujian', 'Siswa', 'NISN', 'Score', 'TotalPoints', 'Correct', 'Wrong', 'Unanswered', 'Status'],
      results.map((r) => {
        const att = r.exam_attempts as Record<string, unknown> | null;
        const examTitle = String((att?.exams as { title?: string } | null)?.title ?? '-');
        const mem = att?.school_memberships as {
          login_identifier?: string;
          profiles?: { full_name?: string };
        } | null;
        return [
          examTitle,
          mem?.profiles?.full_name ?? '-',
          mem?.login_identifier ?? '-',
          r.score,
          r.total_points,
          r.correct_count,
          r.wrong_count,
          r.unanswered_count,
          r.review_status,
        ];
      }),
    );
    await exportCsvFile(`nilai-ujian-${school?.code ?? 'educbt'}.csv`, csv);
    showToast({
      tone: 'success',
      message: `Export ${results.length} baris rekap nilai CSV berhasil.`,
    });
  }

  return (
    <RoleSidebarLayout
      roleLabel="Guru / Pengawas"
      roleTone="info"
      roleIcon="school"
      organizationTitle={school?.name ?? 'Sekolah'}
      organizationSub={`Tenant: ${school?.code ?? '-'}`}
      pageTitle="Nilai & Export CSV"
      pageSubtitle="Server-side scoring dari kunci privat • Hidden dari UI/API siswa"
      activeKey="results"
      sections={getTeacherSidebarSections({ results: results.length })}
      onRefresh={loadResults}
    >
      {results.length > 0 && (
        <>
          <View
            style={[
              styles.searchBar,
              { backgroundColor: theme.surface, borderColor: theme.surfaceBorder },
            ]}
          >
            <Ionicons name="search-outline" size={18} color={theme.textSoft} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Cari nama siswa, NISN, atau ujian..."
              placeholderTextColor={theme.textSoft}
              style={[styles.searchInput, { color: theme.text }]}
              accessibilityLabel="Cari nilai siswa"
            />
            {query.length > 0 && (
              <Pressable onPress={() => setQuery('')} hitSlop={8}>
                <Ionicons name="close-circle" size={16} color={theme.textSoft} />
              </Pressable>
            )}
          </View>
          <View style={styles.mb14}>
            <GradientButton
              text={`Export Rekap Nilai CSV (${results.length})`}
              icon="download-outline"
              variant="outline"
              onPress={handleExportCsv}
            />
          </View>
        </>
      )}

      {loading ? (
        <StateView mode="loading" title="Loading exam results..." />
      ) : results.length === 0 ? (
        <StateView
          mode="empty"
          title="Belum ada submission dinilai"
          description="Nilai muncul otomatis setelah peserta melakukan sync pada tab Tugas."
        />
      ) : filteredResults.length === 0 ? (
        <StateView
          mode="empty"
          title="Hasil tidak ditemukan"
          description="Coba kata kunci nama siswa, NISN, atau nama ujian yang lain."
          actionLabel="Reset Pencarian"
          onAction={() => setQuery('')}
        />
      ) : (
        <View style={styles.list}>
          {filteredResults.map((r) => {
            const att = r.exam_attempts as Record<string, unknown> | null;
            const examTitle = String((att?.exams as { title?: string } | null)?.title ?? '-');
            const mem = att?.school_memberships as {
              login_identifier?: string;
              profiles?: { full_name?: string };
            } | null;
            const review = String(r.review_status);
            return (
              <Card key={String(r.id)} style={styles.card}>
                <View style={styles.rowBetween}>
                  <View style={styles.flex1}>
                    <ThemedText type="caption" themeColor="primary">
                      {examTitle}
                    </ThemedText>
                    <ThemedText type="subtitle">
                      {mem?.profiles?.full_name ?? 'Siswa'}
                    </ThemedText>
                    <ThemedText type="caption" themeColor="textMuted">
                      NISN: {mem?.login_identifier ?? '-'}
                    </ThemedText>
                  </View>
                  <View style={styles.scoreBox}>
                    <ThemedText type="title" themeColor="primary">
                      {String(r.score)}
                    </ThemedText>
                    <ThemedText type="caption" themeColor="textMuted">
                      / {String(r.total_points)}
                    </ThemedText>
                  </View>
                </View>

                <View style={styles.footerRow}>
                  <ThemedText type="caption" themeColor="textSecondary">
                    Benar {String(r.correct_count)} • Salah {String(r.wrong_count)} • Kosong{' '}
                    {String(r.unanswered_count)}
                  </ThemedText>
                  <StatusBadge
                    label={review === 'review_required' ? 'Review' : 'Evaluated'}
                    tone={review === 'review_required' ? 'warning' : 'success'}
                  />
                </View>
              </Card>
            );
          })}
        </View>
      )}
    </RoleSidebarLayout>
  );
}

const styles = StyleSheet.create({
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: 12,
    height: 44,
    marginBottom: 10,
  },
  searchInput: { flex: 1, marginLeft: 8, fontSize: 14 },
  mb14: { marginBottom: 14 },
  list: { gap: 10 },
  card: { padding: 15 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  flex1: { flex: 1 },
  scoreBox: { alignItems: 'flex-end' },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(148,163,184,0.3)',
  },
});
