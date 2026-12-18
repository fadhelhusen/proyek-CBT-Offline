// bottom-nav.tsx — Navbar bawah 4 menu adaptif untuk Siswa, Guru, dan Admin
import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import {
  Animated,
  LayoutChangeEvent,
  PanResponder,
  Platform,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Role } from '@/constants/roles';

const C = {
  active: '#2276ED',
  inactive: '#94A3B8',
  pill: '#EAF2FF',
  bar: Platform.OS === 'android' ? '#FFFFFF' : 'rgba(255,255,255,0.95)',
  border: 'rgba(226,232,240,0.9)',
};

type IconProps = { color: string };
type IoniconName = React.ComponentProps<typeof Ionicons>['name'];

const Icon = ({ viewBox, children }: { viewBox: string; children: ReactNode }) => (
  <Svg width={24} height={24} viewBox={viewBox} fill="none">
    {children}
  </Svg>
);

const HomeIcon = ({ color }: IconProps) => (
  <Icon viewBox="44 776.5 24 24">
    <Path
      d="M48.6667 787.033L56.0001 781.167L63.3334 787.033V795.833H58.2917V790.333H53.7084V795.833H48.6667V787.033Z"
      stroke={color}
      strokeWidth={2}
      strokeLinejoin="round"
    />
  </Icon>
);

const ExamIcon = ({ color }: IconProps) => (
  <Icon viewBox="111 769 24 24">
    <Path
      d="M119.333 773.208H126.667C128.185 773.208 129.417 774.439 129.417 775.958V786.042C129.417 787.56 128.185 788.792 126.667 788.792H119.333C117.814 788.792 116.583 787.56 116.583 786.042V775.958C116.583 774.439 117.814 773.208 119.333 773.208Z"
      stroke={color}
      strokeWidth={2}
    />
    <Path
      d="M119.792 777.333H126.208M119.792 781H126.208M119.792 784.667H123.458"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
    />
  </Icon>
);

const TaskIcon = ({ color }: IconProps) => (
  <Icon viewBox="178 777 24 24">
    <Path
      d="M185.875 782.083H194.125C195.644 782.083 196.875 783.314 196.875 784.833V793.083C196.875 794.602 195.644 795.833 194.125 795.833H185.875C184.356 795.833 183.125 794.602 183.125 793.083V784.833C183.125 783.314 184.356 782.083 185.875 782.083Z"
      stroke={color}
      strokeWidth={2}
    />
    <Path
      d="M186.333 787.125L188.533 789.417L193.667 784.833"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Icon>
);

const ProfileIcon = ({ color }: IconProps) => (
  <Icon viewBox="312 776.7 24 24">
    <Path
      d="M327.208 784.833C327.208 786.605 325.772 788.042 324 788.042C322.228 788.042 320.792 786.605 320.792 784.833C320.792 783.061 322.228 781.625 324 781.625C325.772 781.625 327.208 783.061 327.208 784.833Z"
      stroke={color}
      strokeWidth={2}
    />
    <Path
      d="M318.042 795.833C318.867 792.808 321.067 791.25 324 791.25C326.933 791.25 329.133 792.808 329.958 795.833"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
    />
  </Icon>
);

function makeIonIcon(name: IoniconName) {
  return function RoleNavIcon({ color }: IconProps) {
    return <Ionicons name={name} size={22} color={color} />;
  };
}

export type NavKey =
  | 'home'
  | 'ujian'
  | 'tugas'
  | 'profile'
  | 'guru-home'
  | 'guru-ujian'
  | 'guru-awasi'
  | 'admin-home'
  | 'admin-akun'
  | 'admin-ujian';

export type NavItem = {
  key: NavKey;
  label: string;
  route: string;
  Icon: (p: IconProps) => React.JSX.Element;
};

export const NAV_ITEMS: NavItem[] = [
  { key: 'home', label: 'Home', route: 'home-dashboard', Icon: HomeIcon },
  { key: 'ujian', label: 'Ujian', route: 'ujian-list', Icon: ExamIcon },
  { key: 'tugas', label: 'Tugas', route: 'tugas', Icon: TaskIcon },
  { key: 'profile', label: 'Profil', route: 'profile', Icon: ProfileIcon },
];

export const GURU_NAV_ITEMS: NavItem[] = [
  { key: 'guru-home', label: 'Beranda', route: 'dashboard-guru', Icon: HomeIcon },
  { key: 'guru-ujian', label: 'Kode & QR', route: 'kelola-ujian-guru', Icon: makeIonIcon('qr-code-outline') },
  { key: 'guru-awasi', label: 'Awasi', route: 'pengawasan', Icon: makeIonIcon('shield-checkmark-outline') },
  { key: 'profile', label: 'Profil', route: 'profile', Icon: ProfileIcon },
];

export const ADMIN_NAV_ITEMS: NavItem[] = [
  { key: 'admin-home', label: 'Beranda', route: 'dashboard-admin', Icon: HomeIcon },
  { key: 'admin-akun', label: 'Akun', route: 'kelola-akun', Icon: makeIonIcon('people-outline') },
  { key: 'admin-ujian', label: 'Ujian', route: 'kelola-ujian', Icon: ExamIcon },
  { key: 'profile', label: 'Profil', route: 'profile', Icon: ProfileIcon },
];

export function getNavItemsForRole(role?: Role | null): NavItem[] {
  if (role === 'admin') return ADMIN_NAV_ITEMS;
  if (role === 'guru') return GURU_NAV_ITEMS;
  return NAV_ITEMS;
}

const PILL_W = 68;
const PILL_H = 46;

type BottomNavProps = {
  items?: NavItem[];
  active: NavKey;
  onChange: (key: NavKey) => void;
  bottomOffset?: number;
  style?: StyleProp<ViewStyle>;
};

export function BottomNav({
  items = NAV_ITEMS,
  active,
  onChange,
  bottomOffset,
  style,
}: BottomNavProps) {
  const count = items.length;
  const activeIndex = Math.max(
    0,
    items.findIndex((i) => i.key === active),
  );

  const insets = useSafeAreaInsets();
  const bottom = bottomOffset ?? (Platform.OS === 'ios' ? 24 : insets.bottom + 14);

  const [slotW, setSlotW] = useState(0);
  const [x] = useState(() => new Animated.Value(0));
  const placedRef = useRef(false);

  const onLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width / count;
    setSlotW(w);
    if (!placedRef.current) {
      x.setValue(activeIndex * w + (w - PILL_W) / 2);
      placedRef.current = true;
    }
  };

  useEffect(() => {
    if (slotW <= 0) return;
    Animated.spring(x, {
      toValue: activeIndex * slotW + (slotW - PILL_W) / 2,
      useNativeDriver: true,
      speed: 18,
      bounciness: 7,
    }).start();
  }, [activeIndex, slotW, x]);

  const pan = useMemo(() => {
    let startX = 0;
    const min = (slotW - PILL_W) / 2;
    const max = (items.length - 1) * slotW + (slotW - PILL_W) / 2;
    return PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, g) =>
        Math.abs(g.dx) > 6 && Math.abs(g.dx) > Math.abs(g.dy),
      onPanResponderGrant: () => {
        x.stopAnimation((v) => {
          startX = v;
        });
      },
      onPanResponderMove: (_, g) => {
        if (slotW <= 0) return;
        x.setValue(Math.min(max, Math.max(min, startX + g.dx)));
      },
      onPanResponderRelease: (_, g) => {
        if (slotW <= 0) return;
        const raw = (startX + g.dx - min) / slotW;
        const idx = Math.min(items.length - 1, Math.max(0, Math.round(raw)));
        if (idx !== activeIndex) onChange(items[idx].key);
        Animated.spring(x, {
          toValue: idx * slotW + (slotW - PILL_W) / 2,
          useNativeDriver: true,
          speed: 18,
          bounciness: 7,
        }).start();
      },
      onPanResponderTerminate: () => {
        if (slotW <= 0) return;
        Animated.spring(x, {
          toValue: activeIndex * slotW + (slotW - PILL_W) / 2,
          useNativeDriver: true,
          speed: 18,
          bounciness: 7,
        }).start();
      },
    });
  }, [activeIndex, items, onChange, slotW, x]);

  return (
    <View style={[styles.bar, { bottom }, style]} {...pan.panHandlers}>
      <View style={styles.row} onLayout={onLayout}>
        {slotW > 0 && (
          <Animated.View
            pointerEvents="none"
            style={[styles.pill, { transform: [{ translateX: x }] }]}
          />
        )}

        {items.map((item, i) => {
          const isActive = i === activeIndex;
          return (
            <Pressable
              key={item.key}
              style={styles.slot}
              onPress={() => onChange(item.key)}
              accessibilityRole="tab"
              accessibilityLabel={item.label}
              accessibilityState={{ selected: isActive }}
            >
              <item.Icon color={isActive ? C.active : C.inactive} />
              <Text style={[styles.label, !isActive && styles.labelInactive]}>{item.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default BottomNav;

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: 20,
    right: 20,
    height: 58,
    borderRadius: 24,
    paddingHorizontal: 8,
    backgroundColor: C.bar,
    borderWidth: 1,
    borderColor: C.border,
    shadowColor: '#0D1F47',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 6,
  },
  row: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  pill: {
    position: 'absolute',
    left: 0,
    top: 5,
    width: PILL_W,
    height: PILL_H,
    borderRadius: 18,
    backgroundColor: C.pill,
  },
  slot: {
    flex: 1,
    height: PILL_H,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { fontSize: 11, fontWeight: '700', color: C.active, marginTop: 1 },
  labelInactive: { fontWeight: '500', color: C.inactive },
});
