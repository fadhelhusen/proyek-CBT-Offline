import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  useFonts,
} from '@expo-google-fonts/inter';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppBackGuard } from '@/components/feedback/AppBackGuard';
import { LoginAsBanner } from '@/components/feedback/LoginAsBanner';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { AuthProvider } from '@/stores/AuthContext';
import { ToastProvider } from '@/stores/ToastContext';

export default function RootLayout() {
  const scheme = useColorScheme();
  useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  return (
    <SafeAreaProvider>
      <AuthProvider>
        <ToastProvider>
          <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
          <AppBackGuard />
          <LoginAsBanner />
          <View style={{ flex: 1 }}>
            <Stack screenOptions={{ headerShown: false }}>
              <Stack.Screen name="index" />
              <Stack.Screen name="(auth)" />
              <Stack.Screen name="(student)" />
              <Stack.Screen name="(teacher)" />
              <Stack.Screen name="(school-operator)" />
              <Stack.Screen name="(developer-operator)" />
            </Stack>
          </View>
        </ToastProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
