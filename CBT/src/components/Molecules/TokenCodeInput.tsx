import { useState } from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

type TokenCodeInputProps = {
  value: string;
  onChangeText: (value: string) => void;
  length?: number;
  disabled?: boolean;
  error?: string;
  /** 'alphanumeric' untuk Token Soal (6 kode kapital, misal KL7H55); 'numeric' untuk Token Sesi Kunci (6 angka saja) */
  mode?: 'alphanumeric' | 'numeric';
  /** Jika true, menampilkan titik; jika false, menampilkan karakter aslinya */
  masked?: boolean;
};

export default function TokenCodeInput({
  value,
  onChangeText,
  length = 6,
  disabled = false,
  error = '',
  mode = 'alphanumeric',
  masked = false,
}: TokenCodeInputProps) {
  const [isFocused, setIsFocused] = useState(false);

  const characters = Array.from(
    { length },
    (_, index) => value[index] ?? '',
  );

  const handleChange = (text: string) => {
    const cleanText =
      mode === 'numeric'
        ? text.replace(/\D/g, '').slice(0, length)
        : text
            .toUpperCase()
            .replace(/[^A-Z0-9]/g, '')
            .slice(0, length);

    onChangeText(cleanText);
  };

  return (
    <View style={styles.wrapper}>
      <View pointerEvents="none" style={styles.container}>
        {characters.map((character, index) => {
          const active =
            isFocused && index === Math.min(value.length, length - 1);

          return (
            <View
              key={index}
              style={[
                styles.box,
                active && !error && styles.activeBox,
                Boolean(character) && !error && styles.filledBox,
                Boolean(error) && styles.errorBox,
              ]}
            >
              {character !== '' ? (
                masked ? (
                  <View style={styles.dot} />
                ) : (
                  <Text style={styles.charText}>{character}</Text>
                )
              ) : null}
            </View>
          );
        })}
      </View>

      <TextInput
        value={value}
        onChangeText={handleChange}
        keyboardType={mode === 'numeric' ? 'number-pad' : 'default'}
        inputMode={mode === 'numeric' ? 'numeric' : 'text'}
        enterKeyHint="done"
        maxLength={length}
        editable={!disabled}
        showSoftInputOnFocus
        caretHidden
        autoCorrect={false}
        autoCapitalize={mode === 'numeric' ? 'none' : 'characters'}
        onFocus={() => setIsFocused(true)}
        onBlur={() => setIsFocused(false)}
        style={styles.input}
        accessibilityLabel={
          mode === 'numeric'
            ? 'Masukkan 6 angka token sesi kunci'
            : 'Masukkan 6 kode kapital token soal'
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'relative',
    width: '100%',
    minHeight: 54,
    justifyContent: 'center',
  },
  container: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
  },
  box: {
    flex: 1,
    maxWidth: 48,
    height: 52,
    borderWidth: 1.5,
    borderColor: '#D6E4FF',
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  filledBox: {
    borderColor: '#93C5FD',
    backgroundColor: '#F8FBFF',
  },
  activeBox: {
    borderColor: '#2477FF',
    borderWidth: 2,
  },
  errorBox: {
    borderColor: '#DC2626',
    borderWidth: 1.5,
  },
  charText: {
    fontSize: 20,
    fontWeight: '800',
    color: '#0F172A',
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#2477FF',
  },
  input: {
    ...StyleSheet.absoluteFill,
    zIndex: 10,
    width: '100%',
    height: '100%',
    opacity: 0.02,
    color: 'transparent',
    backgroundColor: 'transparent',
    fontSize: 16,
    padding: 0,
    margin: 0,
    borderWidth: 0,
  },
});
