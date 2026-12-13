import { Redirect, Stack } from 'expo-router';
import { getDashboardRouteForRole, useAuth } from '@/stores/AuthContext';

export default function TeacherLayout() {
  const { isReady, session } = useAuth();
  if (!isReady) return null;
  if (!session) return <Redirect href="/(auth)/select-school" />;
  if (session.activeRole !== 'teacher') {
    return <Redirect href={getDashboardRouteForRole(session.activeRole)} />;
  }

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="dashboard" />
      <Stack.Screen name="questions" />
      <Stack.Screen name="exams" />
      <Stack.Screen name="proctoring" />
      <Stack.Screen name="face-verify" />
      <Stack.Screen name="results" />
    </Stack>
  );
}
