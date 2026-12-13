import { useState } from 'react';
import { View, Text, TextInput, Pressable, StyleSheet, TextInputProps } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Fonts, Radius, TouchTarget } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

interface InputFieldProps extends TextInputProps {
  label: string;
  error?: string;
  helperText?: string;
  isPassword?: boolean;
  isValid?: boolean;
}

export function InputField({
  label,
  error,
  helperText,
  isPassword,
  isValid,
  style,
  maxLength,
  value,
  onFocus,
  onBlur,
  ...props
}: InputFieldProps) {
  const theme = useTheme();
  const [isFocused, setIsFocused] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const currentLength = typeof value === 'string' ? value.length : 0;

  return (
    <View style={styles.container}>
      <View style={styles.labelRow}>
        <Text style={[styles.label, { color: theme.textSecondary }]}>{label}</Text>
        {typeof maxLength === 'number' && maxLength > 0 && (
          <Text
            style={[
              styles.counterText,
              {
                color: currentLength >= maxLength ? theme.warning : theme.textSoft,
              },
            ]}
          >
            {currentLength}/{maxLength}
          </Text>
        )}
      </View>
      <View
        style={[
          styles.inputBox,
          {
            backgroundColor: isFocused ? theme.surface : theme.inputBg,
            borderColor: error
              ? theme.danger
              : isValid && !isFocused
                ? theme.success
                : isFocused
                  ? theme.primary
                  : theme.inputBorder,
          },
        ]}
      >
        <TextInput
          style={[styles.input, { color: theme.text }, style]}
          placeholderTextColor={theme.textSoft}
          secureTextEntry={isPassword && !showPassword}
          accessibilityLabel={props.accessibilityLabel ?? label}
          accessibilityHint={props.accessibilityHint ?? helperText}
          maxLength={maxLength}
          value={value}
          onFocus={(e) => {
            setIsFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setIsFocused(false);
            onBlur?.(e);
          }}
          autoCapitalize="none"
          {...props}
        />
        {!isPassword && !!error && (
          <Ionicons
            name="alert-circle"
            size={18}
            color={theme.danger}
            style={styles.statusIcon}
          />
        )}
        {!isPassword && !error && isValid && (
          <Ionicons
            name="checkmark-circle"
            size={18}
            color={theme.success}
            style={styles.statusIcon}
          />
        )}
        {isPassword && (
          <Pressable
            onPress={() => setShowPassword(!showPassword)}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
          >
            <Ionicons
              name={showPassword ? 'eye-off-outline' : 'eye-outline'}
              size={20}
              color={theme.textSoft}
            />
          </Pressable>
        )}
      </View>
      {!!error ? (
        <View style={styles.feedbackRow} accessibilityLiveRegion="polite">
          <Ionicons name="warning-outline" size={13} color={theme.danger} />
          <Text style={[styles.errorText, { color: theme.danger }]}>{error}</Text>
        </View>
      ) : helperText ? (
        <Text style={[styles.helperText, { color: theme.textMuted }]}>{helperText}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: 14,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  label: {
    fontFamily: Fonts.semibold,
    fontWeight: '600',
    fontSize: 13,
  },
  counterText: {
    fontFamily: Fonts.sans,
    fontSize: 11,
    fontWeight: '600',
  },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderRadius: Radius.md,
    paddingHorizontal: 14,
    minHeight: TouchTarget.minHeight + 4,
  },
  input: {
    flex: 1,
    fontFamily: Fonts.sans,
    fontSize: 15,
    paddingVertical: 10,
  },
  statusIcon: {
    marginLeft: 8,
  },
  feedbackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 5,
  },
  errorText: {
    flex: 1,
    fontFamily: Fonts.sans,
    fontSize: 12,
  },
  helperText: {
    fontFamily: Fonts.sans,
    fontSize: 12,
    marginTop: 5,
  },
});
