import { Redirect, Stack } from 'expo-router';
import { getDashboardRouteForRole, useAuth } from '@/stores/AuthContext';

export default function SchoolOperatorLayout() {
  const { isReady, session } = useAuth();
  if (!isReady) return null;
  if (!session) return <Redirect href="/(auth)/select-school" />;
  if (session.activeRole !== 'school_operator') {
    return <Redirect href={getDashboardRouteForRole(session.activeRole)} />;
  }

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="dashboard" />
      <Stack.Screen name="users" />
      <Stack.Screen name="academics" />
      <Stack.Screen name="unlock-tokens" />
      <Stack.Screen name="exams" />
    </Stack>
  );
}
