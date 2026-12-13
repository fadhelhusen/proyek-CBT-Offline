// bottom-nav.tsx — Navigasi bawah siswa EduCBT (4 menu: Home, Ujian, Tugas, Profil — TANPA tab Nilai sesuai ADR-04 & FR-STU-002)
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import Svg, { Path } from 'react-native-svg';
import { Fonts } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type IconProps = { color: string };

const Icon = ({ viewBox, children }: { viewBox: string; children: ReactNode }) => (
  <Svg width={22} height={22} viewBox={viewBox} fill="none">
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

export type NavKey = 'home' | 'ujian' | 'tugas' | 'profil';

type NavItem = {
  key: NavKey;
  label: string;
  route: string;
  Icon: (p: IconProps) => React.JSX.Element;
};

export const NAV_ITEMS: NavItem[] = [
  { key: 'home', label: 'Home', route: 'index', Icon: HomeIcon },
  { key: 'ujian', label: 'Ujian', route: 'exams', Icon: ExamIcon },
  { key: 'tugas', label: 'Tugas', route: 'tasks', Icon: TaskIcon },
  { key: 'profil', label: 'Profil', route: 'profile', Icon: ProfileIcon },
];

const PILL_W = 68;
const PILL_H = 48;
const COUNT = NAV_ITEMS.length;

type BottomNavProps = {
  active: NavKey;
  onChange: (key: NavKey) => void;
  badgeCount?: number;
  bottomOffset?: number;
  style?: StyleProp<ViewStyle>;
};

export function BottomNav({
  active,
  onChange,
  badgeCount = 0,
  bottomOffset,
  style,
}: BottomNavProps) {
  const theme = useTheme();
  const activeIndex = Math.max(
    0,
    NAV_ITEMS.findIndex((i) => i.key === active),
  );

  const [slotW, setSlotW] = useState(0);
  const x = useRef(new Animated.Value(0)).current;
  const pillScale = useRef(new Animated.Value(1)).current;

  const slotRef = useRef(0);
  const activeRef = useRef(activeIndex);
  const onChangeRef = useRef(onChange);
  const startX = useRef(0);
  const placed = useRef(false);
  activeRef.current = activeIndex;
  onChangeRef.current = onChange;

  const offsetOf = useCallback(
    (index: number) => index * slotRef.current + (slotRef.current - PILL_W) / 2,
    [],
  );

  const animateTo = useCallback(
    (index: number) => {
      Animated.parallel([
        Animated.spring(x, {
          toValue: offsetOf(index),
          useNativeDriver: true,
          speed: 18,
          bounciness: 6,
        }),
        Animated.sequence([
          Animated.timing(pillScale, {
            toValue: 1.08,
            duration: 110,
            useNativeDriver: true,
          }),
          Animated.spring(pillScale, {
            toValue: 1,
            useNativeDriver: true,
            speed: 20,
            bounciness: 5,
          }),
        ]),
      ]).start();
    },
    [offsetOf, x, pillScale],
  );

  const onLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width / COUNT;
    slotRef.current = w;
    setSlotW(w);
    x.setValue(offsetOf(activeRef.current));
    placed.current = true;
  };

  useEffect(() => {
    if (placed.current && slotW > 0) animateTo(activeIndex);
  }, [activeIndex, slotW, animateTo]);

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_, g) =>
          Math.abs(g.dx) > 6 && Math.abs(g.dx) > Math.abs(g.dy),
        onPanResponderGrant: () => {
          x.stopAnimation((v) => {
            startX.current = v;
          });
        },
        onPanResponderMove: (_, g) => {
          const min = offsetOf(0);
          const max = offsetOf(COUNT - 1);
          x.setValue(Math.min(max, Math.max(min, startX.current + g.dx)));
        },
        onPanResponderRelease: (_, g) => {
          const raw = (startX.current + g.dx - offsetOf(0)) / (slotRef.current || 1);
          const idx = Math.min(COUNT - 1, Math.max(0, Math.round(raw)));
          if (idx !== activeRef.current) onChangeRef.current(NAV_ITEMS[idx].key);
          animateTo(idx);
        },
        onPanResponderTerminate: () => animateTo(activeRef.current),
      }),
    [animateTo, offsetOf, x],
  );

  return (
    <View
      style={[
        styles.bar,
        {
          bottom: bottomOffset ?? (Platform.OS === 'ios' ? 24 : 18),
          backgroundColor: theme.surfaceGlass,
          borderColor: theme.surfaceGlassBorder,
          shadowColor: theme.shadow,
        },
        style,
      ]}
      {...pan.panHandlers}
    >
      <View style={styles.row} onLayout={onLayout}>
        {slotW > 0 && (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.pill,
              {
                backgroundColor: theme.primarySoft,
                transform: [{ translateX: x }, { scale: pillScale }],
              },
            ]}
          />
        )}

        {NAV_ITEMS.map((item, i) => {
          const isActive = i === activeIndex;
          const showBadge = item.key === 'tugas' && badgeCount > 0;
          return (
            <Pressable
              key={item.key}
              style={styles.slot}
              onPress={() => onChange(item.key)}
              accessibilityRole="tab"
              accessibilityLabel={item.label}
              accessibilityState={{ selected: isActive }}
            >
              <View style={styles.iconWrap}>
                <item.Icon color={isActive ? theme.primary : theme.tabInactive} />
                {showBadge && (
                  <View style={[styles.badgeDot, { backgroundColor: theme.warning }]}>
                    <Text style={styles.badgeDotText}>
                      {badgeCount > 9 ? '9+' : badgeCount}
                    </Text>
                  </View>
                )}
              </View>
              <Text
                style={[
                  styles.label,
                  {
                    color: isActive ? theme.primary : theme.tabInactive,
                    fontWeight: isActive ? '700' : '500',
                  },
                ]}
              >
                {item.label}
              </Text>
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
    height: 60,
    borderRadius: 24,
    paddingHorizontal: 8,
    borderWidth: 1,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 8,
  },
  row: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  pill: {
    position: 'absolute',
    left: 0,
    top: 5,
    width: PILL_W,
    height: PILL_H,
    borderRadius: 18,
  },
  slot: {
    flex: 1,
    height: PILL_H,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconWrap: {
    position: 'relative',
  },
  badgeDot: {
    position: 'absolute',
    top: -4,
    right: -10,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeDotText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '700',
  },
  label: {
    fontFamily: Fonts.semibold,
    fontSize: 11,
    marginTop: 2,
  },
});
