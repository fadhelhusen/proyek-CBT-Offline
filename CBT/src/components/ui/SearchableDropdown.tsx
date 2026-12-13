import { useMemo, useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText } from '@/components/themed-text';
import { Fonts, Radius, TouchTarget } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export interface DropdownOption {
  value: string;
  label: string;
  subtitle?: string;
  badge?: string;
}

interface SearchableDropdownProps {
  label?: string;
  placeholder?: string;
  searchPlaceholder?: string;
  options: DropdownOption[];
  value: string | null;
  onSelect: (value: string) => void;
  helperText?: string;
  error?: string;
  emptyText?: string;
  disabled?: boolean;
}

/**
 * Reusable searchable dropdown backed by FlatList so lists with dozens or hundreds
 * of schools, students, exams, or question banks remain clean, fast, and easy to find.
 */
export function SearchableDropdown({
  label,
  placeholder = 'Pilih salah satu...',
  searchPlaceholder = 'Cari opsi...',
  options,
  value,
  onSelect,
  helperText,
  error,
  emptyText = 'Tidak ada opsi yang cocok.',
  disabled = false,
}: SearchableDropdownProps) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) ?? null,
    [options, value],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        (opt.subtitle ?? '').toLowerCase().includes(q) ||
        (opt.badge ?? '').toLowerCase().includes(q),
    );
  }, [options, query]);

  function handleOpen() {
    if (disabled) return;
    setQuery('');
    setOpen(true);
  }

  function handlePick(val: string) {
    onSelect(val);
    setOpen(false);
  }

  return (
    <View style={styles.container}>
      {!!label && (
        <ThemedText type="caption" themeColor="textSecondary" style={styles.label}>
          {label}
        </ThemedText>
      )}

      <Pressable
        onPress={handleOpen}
        disabled={disabled}
        accessibilityRole="combobox"
        accessibilityLabel={label ?? placeholder}
        accessibilityState={{ expanded: open, disabled }}
        style={({ pressed }) => [
          styles.trigger,
          {
            backgroundColor: theme.inputBg,
            borderColor: error
              ? theme.danger
              : open
                ? theme.primary
                : theme.inputBorder,
            opacity: disabled ? 0.55 : pressed ? 0.88 : 1,
          },
        ]}
      >
        <View style={styles.flex1}>
          <ThemedText
            type="small"
            style={{
              color: selectedOption ? theme.text : theme.textSoft,
              fontWeight: selectedOption ? '600' : '400',
            }}
            numberOfLines={1}
          >
            {selectedOption ? selectedOption.label : placeholder}
          </ThemedText>
          {!!selectedOption?.subtitle && (
            <ThemedText type="caption" themeColor="textMuted" numberOfLines={1}>
              {selectedOption.subtitle}
            </ThemedText>
          )}
        </View>
        <View style={styles.triggerRight}>
          {options.length > 0 && (
            <ThemedText type="caption" themeColor="textSoft">
              ({options.length})
            </ThemedText>
          )}
          <Ionicons name="chevron-down" size={18} color={theme.textSoft} />
        </View>
      </Pressable>

      {!!error ? (
        <ThemedText type="caption" themeColor="danger" style={styles.feedbackText}>
          {error}
        </ThemedText>
      ) : helperText ? (
        <ThemedText type="caption" themeColor="textMuted" style={styles.feedbackText}>
          {helperText}
        </ThemedText>
      ) : null}

      <Modal
        visible={open}
        transparent
        animationType="slide"
        onRequestClose={() => setOpen(false)}
      >
        <View style={[styles.backdrop, { backgroundColor: theme.overlay }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} />
          <SafeAreaView
            edges={['bottom']}
            style={[
              styles.sheet,
              {
                backgroundColor: theme.surface,
                borderColor: theme.surfaceBorder,
              },
            ]}
          >
            {/* Sheet Header */}
            <View style={[styles.sheetHeader, { borderBottomColor: theme.surfaceBorder }]}>
              <View style={styles.flex1}>
                <ThemedText type="subtitle" numberOfLines={1}>
                  {label ?? placeholder}
                </ThemedText>
                <ThemedText type="caption" themeColor="textMuted">
                  Menampilkan {filtered.length} dari {options.length} opsi
                </ThemedText>
              </View>
              <Pressable
                onPress={() => setOpen(false)}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Tutup dropdown"
              >
                <Ionicons name="close" size={22} color={theme.textMuted} />
              </Pressable>
            </View>

            {/* Built-in Search Input */}
            <View style={styles.searchWrap}>
              <View
                style={[
                  styles.searchBox,
                  {
                    backgroundColor: theme.inputBg,
                    borderColor: theme.inputBorder,
                  },
                ]}
              >
                <Ionicons name="search-outline" size={18} color={theme.textSoft} />
                <TextInput
                  value={query}
                  onChangeText={setQuery}
                  placeholder={searchPlaceholder}
                  placeholderTextColor={theme.textSoft}
                  style={[styles.searchInput, { color: theme.text }]}
                  autoCapitalize="none"
                  autoCorrect={false}
                  accessibilityLabel={searchPlaceholder}
                />
                {query.length > 0 && (
                  <Pressable onPress={() => setQuery('')} hitSlop={8}>
                    <Ionicons name="close-circle" size={17} color={theme.textSoft} />
                  </Pressable>
                )}
              </View>
            </View>

            {/* Virtualized Options List */}
            <FlatList
              data={filtered}
              keyExtractor={(item) => item.value}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.listContent}
              ListEmptyComponent={
                <View style={styles.emptyWrap}>
                  <Ionicons name="search-outline" size={26} color={theme.textSoft} />
                  <ThemedText type="small" themeColor="textMuted" style={styles.emptyText}>
                    {emptyText}
                  </ThemedText>
                </View>
              }
              renderItem={({ item }) => {
                const isSelected = item.value === value;
                return (
                  <Pressable
                    onPress={() => handlePick(item.value)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSelected }}
                    style={({ pressed }) => [
                      styles.optionRow,
                      {
                        backgroundColor: isSelected
                          ? theme.primarySoft
                          : pressed
                            ? theme.backgroundElement
                            : 'transparent',
                        borderColor: isSelected ? theme.primary : theme.surfaceBorder,
                      },
                    ]}
                  >
                    <View style={styles.flex1}>
                      <ThemedText
                        type="smallBold"
                        style={{ color: isSelected ? theme.primary : theme.text }}
                        numberOfLines={2}
                      >
                        {item.label}
                      </ThemedText>
                      {!!item.subtitle && (
                        <ThemedText type="caption" themeColor="textMuted" numberOfLines={1}>
                          {item.subtitle}
                        </ThemedText>
                      )}
                    </View>
                    {!!item.badge && (
                      <View
                        style={[
                          styles.badgePill,
                          { backgroundColor: theme.backgroundElement },
                        ]}
                      >
                        <ThemedText type="caption" themeColor="textSecondary">
                          {item.badge}
                        </ThemedText>
                      </View>
                    )}
                    {isSelected && (
                      <Ionicons name="checkmark-circle" size={20} color={theme.primary} />
                    )}
                  </Pressable>
                );
              }}
            />
          </SafeAreaView>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { marginBottom: 14 },
  label: {
    fontFamily: Fonts.semibold,
    fontWeight: '600',
    fontSize: 13,
    marginBottom: 6,
  },
  trigger: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: TouchTarget.minHeight + 4,
    borderWidth: 1.5,
    borderRadius: Radius.md,
    paddingHorizontal: 14,
    paddingVertical: 8,
    gap: 10,
  },
  triggerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  feedbackText: { marginTop: 5 },
  flex1: { flex: 1 },
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '78%',
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    borderTopWidth: 1,
    overflow: 'hidden',
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    gap: 10,
  },
  searchWrap: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 6,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: 12,
    height: 44,
  },
  searchInput: {
    flex: 1,
    marginLeft: 8,
    fontSize: 14,
    fontFamily: Fonts.sans,
  },
  listContent: {
    padding: 14,
    paddingBottom: 24,
    gap: 8,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: Radius.md,
    borderWidth: 1,
    gap: 10,
  },
  badgePill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.pill,
  },
  emptyWrap: {
    alignItems: 'center',
    paddingVertical: 32,
    gap: 8,
  },
  emptyText: { textAlign: 'center' },
});
