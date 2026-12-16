import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from '@expo-google-fonts/inter';
import { SpaceGrotesk_600SemiBold, SpaceGrotesk_700Bold } from '@expo-google-fonts/space-grotesk';
import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { ReducedMotionConfig, ReduceMotion } from 'react-native-reanimated';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Button, EmptyState } from '../components/ui';
import { AuthProvider, useAuth, useMyProfile } from '../lib/auth';
import { DURATION } from '../lib/motion';
import { registerForPush, useNotificationTaps } from '../lib/notifications';
import { colors } from '../theme';

SplashScreen.preventAutoHideAsync().catch(() => {});

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, retry: 1 },
  },
});

// TanStack Query: refaz as buscas quando o app volta ao primeiro plano.
AppState.addEventListener('change', (status) => {
  if (Platform.OS !== 'web') focusManager.setFocused(status === 'active');
});

function RootNavigator() {
  const { session, loading } = useAuth();
  const profile = useMyProfile();
  const ready = !loading && (!session || !profile.isLoading);
  const inApp = !!session && !!profile.data;

  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => {});
  }, [ready]);

  // Push: se a permissão já foi dada antes, registra este aparelho sem perguntar de novo.
  // O pedido de permissão em si acontece em Mensagens/conversa, quando faz sentido.
  useEffect(() => {
    if (inApp) void registerForPush({ ask: false });
  }, [inApp]);
  useNotificationTaps(inApp);

  if (!ready) return null;

  const signedIn = !!session;
  const hasProfile = !!profile.data;

  // Falha ao carregar o perfil (sem internet, servidor fora) não pode mandar para o
  // onboarding: lá o usuário regravaria o perfil existente por cima.
  if (signedIn && !hasProfile && profile.isError) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg, justifyContent: 'center', padding: 20 }}>
        <EmptyState
          title="Não consegui carregar seu perfil"
          text="Confira sua conexão e tente de novo."
          action={<Button label="Tentar de novo" loading={profile.isFetching} onPress={() => void profile.refetch()} />}
        />
      </SafeAreaView>
    );
  }

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.bg },
        animation: 'slide_from_right',
        animationDuration: DURATION.screen,
      }}
    >
      {/* Login, onboarding e abas trocam sem transição: com `fade`, as animações de entrada
          (Reanimated `entering`) que montam durante a transição ficavam presas invisíveis no
          Android — tela em branco ao sair da conta e cabeçalho sumido ao entrar. */}
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="login" options={{ animation: 'none' }} />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && !hasProfile}>
        <Stack.Screen name="onboarding" options={{ animation: 'none' }} />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && hasProfile}>
        <Stack.Screen name="(tabs)" options={{ animation: 'none' }} />
        <Stack.Screen name="match/[userId]" />
        <Stack.Screen name="trade/[id]" />
        <Stack.Screen name="adicionar" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="editar-perfil" />
        <Stack.Screen name="lojas" />
        <Stack.Screen name="contraproposta/[id]" />
        <Stack.Screen name="usuario/[id]" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    SpaceGrotesk_600SemiBold,
    SpaceGrotesk_700Bold,
  });

  if (!fontsLoaded) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.bg }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <StatusBar style="light" />
            {/* Com "reduzir movimento" ligado (Remover animações no Android), o Reanimated 4.7 pulava as
                animações de entrada e deixava os elementos presos invisíveis. As entradas são curtas e
                sempre rodam; os loops contínuos (Carto, brilho, pulso) param via useReducedMotion. */}
            <ReducedMotionConfig mode={ReduceMotion.Never} />
            <RootNavigator />
          </AuthProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
