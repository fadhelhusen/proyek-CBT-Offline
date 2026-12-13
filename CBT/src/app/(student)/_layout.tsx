import { Redirect, Stack } from 'expo-router';
import { getDashboardRouteForRole, useAuth } from '@/stores/AuthContext';

export default function StudentRootLayout() {
  const { isReady, session } = useAuth();

  if (!isReady) return null;
  if (!session) return <Redirect href="/(auth)/select-school" />;
  if (session.activeRole !== 'student') {
    return <Redirect href={getDashboardRouteForRole(session.activeRole)} />;
  }

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="face-enroll" />
      <Stack.Screen name="exam/[id]/detail" />
      <Stack.Screen name="exam/[id]/prepare" />
      <Stack.Screen name="exam/[id]/verify-face" />
      <Stack.Screen name="exam/[id]/room" options={{ gestureEnabled: false }} />
      <Stack.Screen name="exam/[id]/completed" options={{ gestureEnabled: false }} />
    </Stack>
  );
}
