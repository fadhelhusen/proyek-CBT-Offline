import { Redirect, Stack } from 'expo-router';
import { getDashboardRouteForRole, useAuth } from '@/stores/AuthContext';

export default function DeveloperOperatorLayout() {
  const { isReady, session } = useAuth();
  if (!isReady) return null;
  if (!session) return <Redirect href="/(auth)/select-school" />;
  if (session.activeRole !== 'developer_operator') {
    return <Redirect href={getDashboardRouteForRole(session.activeRole)} />;
  }

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="dashboard" />
      <Stack.Screen name="schools" />
      <Stack.Screen name="login-as" />
      <Stack.Screen name="monitoring" />
    </Stack>
  );
}
