import type { SidebarNavSection } from '@/components/layout/RoleSidebarLayout';

export function getTeacherSidebarSections(counts?: {
  banks?: number;
  exams?: number;
  violations?: number;
  results?: number;
}): SidebarNavSection[] {
  return [
    {
      title: 'Overview',
      items: [
        {
          key: 'dashboard',
          label: 'Dashboard',
          description: 'Metrics & jadwal aktif',
          icon: 'grid-outline',
          route: '/(teacher)/dashboard',
        },
      ],
    },
    {
      title: 'Bank Soal & Ujian',
      items: [
        {
          key: 'questions',
          label: 'Bank Soal & CSV',
          description: 'CRUD, kunci privat, Import/Export',
          icon: 'library-outline',
          route: '/(teacher)/questions',
          badge: counts?.banks,
        },
        {
          key: 'exams',
          label: 'Ujian & Token Soal',
          description: 'Jadwal, Token Mapel, Publish',
          icon: 'document-text-outline',
          route: '/(teacher)/exams',
          badge: counts?.exams,
        },
      ],
    },
    {
      title: 'Monitoring & Nilai',
      items: [
        {
          key: 'face-verify',
          label: 'Verifikasi Wajah AI',
          description: 'Khusus Pengawas (On-Device)',
          icon: 'scan-outline',
          route: '/(teacher)/face-verify',
        },
        {
          key: 'proctoring',
          label: 'Log Proctoring',
          description: 'Audit pelanggaran sesi',
          icon: 'shield-checkmark-outline',
          route: '/(teacher)/proctoring',
          badge: counts?.violations,
          badgeTone: (counts?.violations ?? 0) > 0 ? 'warning' : 'neutral',
        },
        {
          key: 'results',
          label: 'Nilai & Export CSV',
          description: 'Server score & export',
          icon: 'stats-chart-outline',
          route: '/(teacher)/results',
          badge: counts?.results,
          badgeTone: 'success',
        },
      ],
    },
  ];
}

export function getSchoolOperatorSidebarSections(counts?: {
  members?: number;
  classes?: number;
  exams?: number;
  tokens?: number;
}): SidebarNavSection[] {
  return [
    {
      title: 'Overview',
      items: [
        {
          key: 'dashboard',
          label: 'Dashboard',
          description: 'KPI sekolah, config & audit',
          icon: 'speedometer-outline',
          route: '/(school-operator)/dashboard',
        },
      ],
    },
    {
      title: 'Master Data',
      items: [
        {
          key: 'users',
          label: 'Akun, CSV & Login As',
          description: 'User CRUD, CSV, Login As',
          icon: 'people-outline',
          route: '/(school-operator)/users',
          badge: counts?.members,
        },
        {
          key: 'academics',
          label: 'Kelas & Mapel',
          description: 'CRUD & Export struktur',
          icon: 'school-outline',
          route: '/(school-operator)/academics',
          badge: counts?.classes,
        },
      ],
    },
    {
      title: 'Keamanan & Ujian',
      items: [
        {
          key: 'unlock-tokens',
          label: 'Token Unlock Sesi',
          description: 'Khusus Operator Sekolah',
          icon: 'key-outline',
          route: '/(school-operator)/unlock-tokens',
          badge: counts?.tokens,
          badgeTone: 'warning',
        },
        {
          key: 'exams',
          label: 'Ujian & Export Nilai',
          description: 'Monitoring & rekap CSV',
          icon: 'analytics-outline',
          route: '/(school-operator)/exams',
          badge: counts?.exams,
          badgeTone: 'success',
        },
      ],
    },
  ];
}

export function getDeveloperSidebarSections(counts?: {
  schools?: number;
  breakGlass?: number;
}): SidebarNavSection[] {
  return [
    {
      title: 'Platform',
      items: [
        {
          key: 'dashboard',
          label: 'Dashboard',
          description: 'Health, tenant & metrics',
          icon: 'pulse-outline',
          route: '/(developer-operator)/dashboard',
        },
      ],
    },
    {
      title: 'Tenant & Akses',
      items: [
        {
          key: 'schools',
          label: 'Tenant Sekolah',
          description: 'CRUD & status sekolah',
          icon: 'business-outline',
          route: '/(developer-operator)/schools',
          badge: counts?.schools,
          badgeTone: 'info',
        },
        {
          key: 'login-as',
          label: 'Login As (All Roles)',
          description: 'Operator, Guru, Siswa',
          icon: 'swap-horizontal-outline',
          route: '/(developer-operator)/login-as',
        },
      ],
    },
    {
      title: 'Telemetri & Audit',
      items: [
        {
          key: 'monitoring',
          label: 'Heartbeat & Break-Glass',
          description: 'Sync status & audit log',
          icon: 'shield-outline',
          route: '/(developer-operator)/monitoring',
          badge: counts?.breakGlass,
          badgeTone: (counts?.breakGlass ?? 0) > 0 ? 'warning' : 'neutral',
        },
      ],
    },
  ];
}
