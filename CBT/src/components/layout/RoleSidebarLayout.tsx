import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Image,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { ConfirmDialog } from '@/components/feedback/ConfirmDialog';
import { ScreenBackground } from '@/components/layout/ScreenBackground';
import { ThemedText } from '@/components/themed-text';
import { StatusBadge, type BadgeTone } from '@/components/ui/StatusBadge';
import { Fonts, Radius } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { avatarService } from '@/services/avatarService';
import { useAuth } from '@/stores/AuthContext';
import { useToast } from '@/stores/ToastContext';

export interface SidebarNavItem {
  key: string;
  label: string;
  description?: string;
  icon: keyof typeof Ionicons.glyphMap;
  route: string;
  badge?: number | string;
  badgeTone?: BadgeTone;
}

export interface SidebarNavSection {
  title: string;
  items: SidebarNavItem[];
}

interface RoleSidebarLayoutProps {
  roleLabel: string;
  roleTone?: BadgeTone;
  roleIcon?: keyof typeof Ionicons.glyphMap;
  organizationTitle: string;
  organizationSub?: string;
  pageTitle: string;
  pageSubtitle?: string;
  activeKey: string;
  sections: SidebarNavSection[];
  onRefresh?: () => Promise<void> | void;
  refreshing?: boolean;
  headerRight?: React.ReactNode;
  children: React.ReactNode;
}

const SIDEBAR_WIDTH = 286;

/**
 * Clean workspace shell for Teacher/Proctor, School Operator, and Developer Operator.
 * Uses a single hidden slide-over sidebar drawer (no horizontal tab strip clutter).
 */
export function RoleSidebarLayout({
  roleLabel,
  roleTone = 'info',
  roleIcon = 'shield-checkmark',
  organizationTitle,
  organizationSub,
  pageTitle,
  pageSubtitle,
  activeKey,
  sections,
  onRefresh,
  refreshing = false,
  headerRight,
  children,
}: RoleSidebarLayoutProps) {
  const theme = useTheme();
  const { showToast } = useToast();
  const { session, logout } = useAuth();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [avatarUri, setAvatarUri] = useState<string | null>(null);

  const slideX = useRef(new Animated.Value(-SIDEBAR_WIDTH)).current;

  useEffect(() => {
    if (session?.user_id) {
      avatarService.getLocalAvatar(session.user_id).then(setAvatarUri);
    }
  }, [session?.user_id]);

  useEffect(() => {
    if (drawerOpen) {
      Animated.spring(slideX, {
        toValue: 0,
        useNativeDriver: true,
        speed: 20,
        bounciness: 3,
      }).start();
    } else {
      slideX.setValue(-SIDEBAR_WIDTH);
    }
  }, [drawerOpen, slideX]);

  function handleNavigate(route: string, key: string) {
    setDrawerOpen(false);
    if (key === activeKey) return;
    router.push(route as never);
  }

  function handleBackPress() {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    const dashItem = sections.flatMap((s) => s.items).find((i) => i.key === 'dashboard');
    if (dashItem && activeKey !== 'dashboard') {
      router.replace(dashItem.route as never);
    }
  }

  async function handleChangeAvatar() {
    if (!session?.user_id) return;
    try {
      const next = await avatarService.pickAvatar(session.user_id, 'library');
      if (next) {
        setAvatarUri(next);
        showToast({ tone: 'success', message: 'Foto profil berhasil diperbarui.' });
      }
    } catch (e) {
      showToast({
        tone: 'error',
        message: e instanceof Error ? e.message : 'Gagal memperbarui foto profil.',
      });
    }
  }

  async function handleConfirmLogout() {
    setLoggingOut(true);
    await logout();
    setLoggingOut(false);
    setConfirmLogout(false);
    setDrawerOpen(false);
    router.replace('/(auth)/select-school');
  }

  const sidebarContent = (
    <View
      style={[
        styles.sidebarInner,
        {
          backgroundColor: theme.surface,
          borderRightColor: theme.surfaceBorder,
        },
      ]}
    >
      {/* Brand & Role Header */}
      <View style={[styles.sidebarBrand, { borderBottomColor: theme.surfaceBorder }]}>
        <View style={styles.brandRow}>
          <LinearGradient
            colors={[theme.primaryGradientStart, theme.primaryGradientEnd]}
            style={styles.brandLogo}
          >
            <Ionicons name="shield-checkmark" size={20} color="#FFFFFF" />
          </LinearGradient>
          <View style={styles.flex1}>
            <ThemedText type="subtitle">EduCBT</ThemedText>
            <ThemedText type="caption" themeColor="textMuted" numberOfLines={1}>
              {organizationTitle}
            </ThemedText>
          </View>
          <Pressable
            onPress={() => setDrawerOpen(false)}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Tutup sidebar"
          >
            <Ionicons name="close" size={22} color={theme.textMuted} />
          </Pressable>
        </View>
        <View style={styles.brandMeta}>
          <StatusBadge label={roleLabel} tone={roleTone} icon={roleIcon} />
          {!!organizationSub && (
            <ThemedText type="caption" themeColor="textSoft" style={styles.mt6} numberOfLines={1}>
              {organizationSub}
            </ThemedText>
          )}
        </View>
      </View>

      {/* Grouped Navigation */}
      <ScrollView
        style={styles.navScroll}
        contentContainerStyle={styles.navScrollContent}
        showsVerticalScrollIndicator={false}
      >
        {sections.map((section) => (
          <View key={section.title} style={styles.navSection}>
            <ThemedText type="caption" themeColor="textSoft" style={styles.sectionLabel}>
              {section.title}
            </ThemedText>
            {section.items.map((item) => {
              const isActive = item.key === activeKey;
              return (
                <Pressable
                  key={item.key}
                  onPress={() => handleNavigate(item.route, item.key)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isActive }}
                  style={({ pressed }) => [
                    styles.navItem,
                    {
                      backgroundColor: isActive
                        ? theme.primarySoft
                        : pressed
                          ? theme.backgroundElement
                          : 'transparent',
                      borderColor: isActive ? theme.primary : 'transparent',
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.navIconWrap,
                      {
                        backgroundColor: isActive ? theme.primary : theme.backgroundElement,
                      },
                    ]}
                  >
                    <Ionicons
                      name={item.icon}
                      size={18}
                      color={isActive ? theme.textOnPrimary : theme.textSecondary}
                    />
                  </View>
                  <View style={styles.flex1}>
                    <ThemedText
                      type="smallBold"
                      style={{ color: isActive ? theme.primary : theme.text }}
                      numberOfLines={1}
                    >
                      {item.label}
                    </ThemedText>
                    {!!item.description && (
                      <ThemedText type="caption" themeColor="textMuted" numberOfLines={1}>
                        {item.description}
                      </ThemedText>
                    )}
                  </View>
                  {item.badge !== undefined && item.badge !== null && (
                    <View
                      style={[
                        styles.navBadge,
                        {
                          backgroundColor:
                            item.badgeTone === 'danger'
                              ? theme.dangerTint
                              : item.badgeTone === 'warning'
                                ? theme.warningTint
                                : item.badgeTone === 'success'
                                  ? theme.successTint
                                  : theme.backgroundElement,
                        },
                      ]}
                    >
                      <ThemedText
                        type="caption"
                        style={{
                          fontWeight: '700',
                          color:
                            item.badgeTone === 'danger'
                              ? theme.danger
                              : item.badgeTone === 'warning'
                                ? theme.warning
                                : item.badgeTone === 'success'
                                  ? theme.success
                                  : theme.textSecondary,
                        }}
                      >
                        {String(item.badge)}
                      </ThemedText>
                    </View>
                  )}
                </Pressable>
              );
            })}
          </View>
        ))}
      </ScrollView>

      {/* User Account, Avatar, Tutorial & Logout Footer */}
      <View style={[styles.sidebarFooter, { borderTopColor: theme.surfaceBorder }]}>
        <Pressable
          onPress={handleChangeAvatar}
          style={styles.userRow}
          accessibilityRole="button"
          accessibilityLabel="Ubah foto profil"
        >
          <View style={[styles.userAvatar, { backgroundColor: theme.primarySoft }]}>
            {avatarUri ? (
              <Image source={{ uri: avatarUri }} style={styles.avatarImg} />
            ) : (
              <Ionicons name="person" size={18} color={theme.primary} />
            )}
          </View>
          <View style={styles.flex1}>
            <ThemedText type="smallBold" numberOfLines={1}>
              {session?.profile.full_name ?? 'Pengguna'}
            </ThemedText>
            <ThemedText type="caption" themeColor="textMuted" numberOfLines={1}>
              {session?.activeMembership?.login_identifier ??
                session?.profile.email_display ??
                session?.profile.username ??
                'Aktif'}{' '}
              • Tap foto
            </ThemedText>
          </View>
          <Ionicons name="camera-outline" size={16} color={theme.textSoft} />
        </Pressable>

        <Pressable
          onPress={() => {
            setDrawerOpen(false);
            router.push('/(auth)/onboarding');
          }}
          style={[styles.tutorialBtn, { backgroundColor: theme.backgroundElement }]}
          accessibilityRole="button"
          accessibilityLabel="Buka panduan tutorial aplikasi"
        >
          <Ionicons name="help-circle-outline" size={17} color={theme.textSecondary} />
          <ThemedText type="caption" themeColor="textSecondary" style={styles.ml8}>
            Panduan & Tutorial Aplikasi
          </ThemedText>
        </Pressable>

        <Pressable
          onPress={() => setConfirmLogout(true)}
          accessibilityRole="button"
          accessibilityLabel={`Keluar dari ${roleLabel}`}
          style={({ pressed }) => [
            styles.logoutBtn,
            {
              backgroundColor: theme.dangerTint,
              opacity: pressed ? 0.8 : 1,
            },
          ]}
        >
          <Ionicons name="log-out-outline" size={18} color={theme.danger} />
          <ThemedText type="smallBold" themeColor="danger" style={styles.ml8}>
            Keluar Akun
          </ThemedText>
        </Pressable>
      </View>
    </View>
  );

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScreenBackground />
      <View style={styles.mainColumn}>
        {/* Clean Top Header Bar (Hidden Sidebar Drawer Trigger Only — No Tab Strip) */}
        <View
          style={[
            styles.topBar,
            {
              backgroundColor: theme.surfaceGlass,
              borderBottomColor: theme.surfaceBorder,
            },
          ]}
        >
          <Pressable
            onPress={() => setDrawerOpen(true)}
            style={[styles.menuTrigger, { backgroundColor: theme.primarySoft }]}
            accessibilityRole="button"
            accessibilityLabel="Buka menu navigasi sidebar"
          >
            <Ionicons name="menu-outline" size={24} color={theme.primary} />
          </Pressable>

          {activeKey !== 'dashboard' && (
            <Pressable
              onPress={handleBackPress}
              style={[styles.iconBtn, { backgroundColor: theme.backgroundElement }]}
              accessibilityRole="button"
              accessibilityLabel="Kembali ke halaman sebelumnya"
            >
              <Ionicons name="arrow-back" size={19} color={theme.text} />
            </Pressable>
          )}

          <View style={styles.flex1}>
            <View style={styles.breadcrumbRow}>
              <ThemedText
                type="caption"
                themeColor="primary"
                style={styles.breadcrumbRole}
                numberOfLines={1}
              >
                {roleLabel}
              </ThemedText>
              <Ionicons name="chevron-forward" size={11} color={theme.textSoft} />
              <ThemedText type="caption" themeColor="textSoft" numberOfLines={1}>
                {organizationTitle}
              </ThemedText>
            </View>
            <ThemedText type="subtitle" numberOfLines={1}>
              {pageTitle}
            </ThemedText>
            {!!pageSubtitle && (
              <ThemedText type="caption" themeColor="textMuted" numberOfLines={1}>
                {pageSubtitle}
              </ThemedText>
            )}
          </View>

          {headerRight}

          {onRefresh && (
            <Pressable
              onPress={onRefresh}
              style={[styles.iconBtn, { backgroundColor: theme.backgroundElement }]}
              accessibilityRole="button"
              accessibilityLabel="Muat ulang data"
            >
              <Ionicons name="refresh-outline" size={19} color={theme.text} />
            </Pressable>
          )}
        </View>

        {/* Clean Full-Width Scrollable Workspace */}
        <ScrollView
          style={styles.flex1}
          contentContainerStyle={styles.bodyContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          refreshControl={
            onRefresh ? (
              <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
            ) : undefined
          }
        >
          {children}
        </ScrollView>
      </View>

      {/* Hidden Slide-Over Sidebar Drawer */}
      <Modal
        visible={drawerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setDrawerOpen(false)}
      >
        <View style={styles.drawerOverlay}>
          <Pressable
            style={[StyleSheet.absoluteFill, { backgroundColor: theme.overlay }]}
            onPress={() => setDrawerOpen(false)}
          />
          <Animated.View
            style={[
              styles.drawerContainer,
              { transform: [{ translateX: slideX }] },
            ]}
          >
            <SafeAreaView style={styles.flex1} edges={['top', 'bottom', 'left']}>
              {sidebarContent}
            </SafeAreaView>
          </Animated.View>
        </View>
      </Modal>

      <ConfirmDialog
        visible={confirmLogout}
        title={`Keluar dari ${roleLabel}?`}
        message="Sesi Anda pada perangkat ini akan diakhiri dan Anda akan kembali ke layar Pilih Sekolah."
        confirmLabel="Keluar"
        danger
        loading={loggingOut}
        onConfirm={handleConfirmLogout}
        onCancel={() => setConfirmLogout(false)}
      />
    </SafeAreaView>
  );
}

/**
 * Symmetric responsive grid container: strictly 2 columns on mobile, 3-4 columns on wide screens.
 */
export function DashboardMetricGrid({ children }: { children: React.ReactNode }) {
  const { width } = useWindowDimensions();
  const cols = width >= 1150 ? 4 : width >= 760 ? 3 : 2;
  const itemWidth = `${Math.floor((100 / cols) * 100) / 100}%` as const;

  return (
    <View style={styles.metricGridWrap}>
      {React.Children.map(children, (child) =>
        child ? (
          <View style={[styles.metricGridCell, { width: itemWidth }]}>{child}</View>
        ) : null,
      )}
    </View>
  );
}

/**
 * Reusable KPI Stat Card for clean symmetric dashboards.
 */
export function DashboardMetricCard({
  label,
  value,
  hint,
  icon,
  tone = 'info',
  onPress,
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon: keyof typeof Ionicons.glyphMap;
  tone?: BadgeTone;
  onPress?: () => void;
}) {
  const theme = useTheme();
  const toneMap: Record<BadgeTone, { bg: string; fg: string }> = {
    info: { bg: theme.infoTint, fg: theme.info },
    success: { bg: theme.successTint, fg: theme.success },
    warning: { bg: theme.warningTint, fg: theme.warning },
    danger: { bg: theme.dangerTint, fg: theme.danger },
    neutral: { bg: theme.neutralTint, fg: theme.neutral },
  };
  const colors = toneMap[tone];

  const inner = (
    <View
      style={[
        styles.metricBox,
        {
          backgroundColor: theme.surface,
          borderColor: theme.surfaceBorder,
          shadowColor: theme.shadow,
        },
      ]}
    >
      <View style={styles.metricTop}>
        <View style={[styles.metricIcon, { backgroundColor: colors.bg }]}>
          <Ionicons name={icon} size={17} color={colors.fg} />
        </View>
        {onPress && <Ionicons name="chevron-forward" size={14} color={theme.textSoft} />}
      </View>
      <ThemedText type="title" style={styles.metricVal} numberOfLines={1}>
        {String(value)}
      </ThemedText>
      <ThemedText type="smallBold" numberOfLines={1}>
        {label}
      </ThemedText>
      {!!hint && (
        <ThemedText type="caption" themeColor="textMuted" numberOfLines={1} style={styles.mt2}>
          {hint}
        </ThemedText>
      )}
    </View>
  );

  if (onPress) {
    return (
      <Pressable onPress={onPress} style={({ pressed }) => [styles.flex1, pressed && { opacity: 0.85 }]}>
        {inner}
      </Pressable>
    );
  }

  return <View style={styles.flex1}>{inner}</View>;
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex1: { flex: 1 },
  sidebarInner: {
    flex: 1,
    borderRightWidth: 1,
  },
  sidebarBrand: {
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 14,
    borderBottomWidth: 1,
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  brandLogo: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandMeta: { marginTop: 12 },
  navScroll: { flex: 1 },
  navScrollContent: { padding: 14, paddingBottom: 24 },
  navSection: { marginBottom: 18 },
  sectionLabel: {
    fontFamily: Fonts.bold,
    fontWeight: '700',
    fontSize: 11,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    marginBottom: 8,
    paddingHorizontal: 8,
  },
  navItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: Radius.md,
    borderWidth: 1,
    marginBottom: 6,
    gap: 10,
  },
  navIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navBadge: {
    minWidth: 24,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sidebarFooter: {
    padding: 14,
    borderTopWidth: 1,
    gap: 8,
  },
  userRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  userAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImg: {
    width: 40,
    height: 40,
    borderRadius: 20,
  },
  tutorialBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 38,
    borderRadius: Radius.md,
  },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 42,
    borderRadius: Radius.md,
  },
  mainColumn: { flex: 1 },
  breadcrumbRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginBottom: 2,
  },
  breadcrumbRole: {
    fontWeight: '700',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    gap: 12,
  },
  menuTrigger: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bodyContent: {
    padding: 18,
    paddingBottom: 42,
  },
  drawerOverlay: {
    flex: 1,
    flexDirection: 'row',
  },
  drawerContainer: {
    width: SIDEBAR_WIDTH,
    height: '100%',
  },
  metricGridWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginHorizontal: -5,
    marginBottom: 12,
  },
  metricGridCell: {
    padding: 5,
  },
  metricBox: {
    minHeight: 118,
    borderRadius: Radius.lg,
    borderWidth: 1,
    padding: 14,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 2,
  },
  metricTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  metricIcon: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  metricVal: { marginBottom: 2 },
  mt2: { marginTop: 2 },
  mt6: { marginTop: 6 },
  ml8: { marginLeft: 8 },
});
