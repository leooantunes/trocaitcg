import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { supabase } from './supabase';

/**
 * Notificações push de mensagens novas.
 * O envio é feito pelo banco (gatilho em `messages`); aqui o app só pede permissão,
 * registra o token do aparelho e abre a conversa ao tocar na notificação.
 *
 * Push remoto não funciona no Expo Go (Android, desde o SDK 53): precisa de development build.
 * Nesse caso tudo aqui falha em silêncio e o app segue normal.
 */

const CHANNEL_ID = 'messages';

/** Conversa aberta agora; notificações dela não aparecem como banner. */
let activeTradeId: string | null = null;
let currentToken: string | null = null;
let registering: Promise<void> | null = null;

export function setActiveTrade(tradeId: string | null) {
  activeTradeId = tradeId;
}

Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    const url = notification.request.content.data?.url;
    const isOpenChat = !!activeTradeId && url === `/trade/${activeTradeId}`;
    return {
      shouldShowBanner: !isOpenChat,
      shouldShowList: !isOpenChat,
      shouldPlaySound: !isOpenChat,
      shouldSetBadge: false,
    };
  },
});

function projectId(): string | undefined {
  return Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
}

/**
 * Registra este aparelho para receber push.
 * `ask: false` só registra se a permissão já foi dada (não abre o diálogo do sistema);
 * `ask: true` pede a permissão — use em um momento em que faça sentido para a pessoa.
 */
export function registerForPush({ ask }: { ask: boolean }): Promise<void> {
  if (Platform.OS === 'web') return Promise.resolve();
  registering ??= (async () => {
    try {
      // Android 8+: o push chega no canal "messages" (ver gatilho no banco).
      // Falha aqui (visto no Expo Go) não pode impedir o registro do token: segue sem o canal.
      if (Platform.OS === 'android') {
        try {
          await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
            name: 'Mensagens e propostas',
            importance: AndroidImportance.HIGH,
          });
        } catch (e) {
          if (__DEV__) console.warn('[push] canal não criado:', e instanceof Error ? e.message : e);
        }
      }
      let { granted } = await Notifications.getPermissionsAsync();
      if (!granted && ask) ({ granted } = await Notifications.requestPermissionsAsync());
      if (!granted) return;

      const id = projectId();
      if (!id) {
        if (__DEV__) console.warn('[push] sem projectId do EAS (rode `eas init`); push desativado.');
        return;
      }
      const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId: id });
      const { error } = await supabase.rpc('register_push_token', { p_token: token, p_platform: Platform.OS });
      if (error) throw error;
      currentToken = token;
    } catch (e) {
      // Expo Go, emulador sem Google Play, sem rede: push é um extra, não pode quebrar o app.
      if (__DEV__) console.warn('[push] registro falhou:', e instanceof Error ? e.message : e);
    } finally {
      registering = null;
    }
  })();
  return registering;
}

/** Desliga o push deste aparelho para a conta atual (chamar antes do logout). */
export async function unregisterPush() {
  if (!currentToken) return;
  try {
    await supabase.rpc('unregister_push_token', { p_token: currentToken });
  } catch {
    // Sem rede: o token será reatribuído no próximo login neste aparelho.
  }
  currentToken = null;
}

/** Ao tocar numa notificação (com o app aberto ou fechado), abre a conversa. */
export function useNotificationTaps(enabled: boolean) {
  useEffect(() => {
    if (!enabled || Platform.OS === 'web') return;
    function open(response: Notifications.NotificationResponse | null) {
      const url = response?.notification.request.content.data?.url;
      // Só rotas de conversa: o conteúdo da notificação vem de fora do app.
      if (typeof url === 'string' && /^\/trade\/[0-9a-f-]{36}$/.test(url)) {
        router.push(url as `/trade/${string}`);
        Notifications.clearLastNotificationResponse();
      }
    }
    // App aberto pelo toque numa notificação (estava fechado): trata a resposta pendente.
    open(Notifications.getLastNotificationResponse());
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    return () => sub.remove();
  }, [enabled]);
}
