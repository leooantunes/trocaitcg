import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { supabase } from './supabase';
import type { Trade } from './types';

/**
 * Notificações push de mensagens novas.
 * O envio é feito pelo banco (gatilho em `messages`); aqui o app só pede permissão,
 * registra o token do aparelho e abre a conversa ao tocar na notificação.
 *
 * Push remoto não funciona no Expo Go (Android, desde o SDK 53): precisa de development build.
 * Nesse caso tudo aqui falha em silêncio e o app segue normal.
 */

const CHANNEL_ID = 'messages';
const MATCH_CHANNEL_ID = 'matches';
const REMINDER_CHANNEL_ID = 'reminders';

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
          await Notifications.setNotificationChannelAsync(MATCH_CHANNEL_ID, {
            name: 'Novos matches',
            importance: AndroidImportance.DEFAULT,
          });
          await Notifications.setNotificationChannelAsync(REMINDER_CHANNEL_ID, {
            name: 'Lembretes de encontro',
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
      // Só rotas de conversa e de match: o conteúdo da notificação vem de fora do app.
      if (typeof url === 'string' && /^\/(trade|match)\/[0-9a-f-]{36}$/.test(url)) {
        router.push(url as `/trade/${string}` | `/match/${string}`);
        Notifications.clearLastNotificationResponse();
      }
    }
    // App aberto pelo toque numa notificação (estava fechado): trata a resposta pendente.
    open(Notifications.getLastNotificationResponse());
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    return () => sub.remove();
  }, [enabled]);
}

// ---------- Lembrete do encontro (notificação local, funciona também no Expo Go) ----------

const REMINDER_PREFIX = 'meeting-';
/** Quanto antes do encontro o lembrete toca. */
const REMINDER_LEAD_MS = 60 * 60_000;

/**
 * Deixa agendado um lembrete 1 h antes de cada encontro marcado e apaga os de trocas
 * que foram concluídas, canceladas ou remarcadas. Pode ser chamado várias vezes: é idempotente.
 * Só agenda se a permissão de notificação já foi dada (não abre o diálogo).
 */
export async function syncMeetingReminders(trades: Trade[], myId: string | null) {
  if (Platform.OS === 'web' || !myId) return;
  try {
    const { granted } = await Notifications.getPermissionsAsync();
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    const existing = new Map(
      scheduled
        .filter((n) => n.identifier.startsWith(REMINDER_PREFIX))
        .map((n) => [n.identifier, n.content.data?.meetingAt as string | undefined]),
    );
    const wanted = new Set<string>();

    for (const t of trades) {
      if (t.status !== 'scheduled' || !t.meeting_at) continue;
      const fireAt = new Date(t.meeting_at).getTime() - REMINDER_LEAD_MS;
      if (fireAt <= Date.now()) continue;
      const id = REMINDER_PREFIX + t.id;
      wanted.add(id);
      if (existing.get(id) === t.meeting_at || !granted) continue;
      const other = t.proposer_id === myId ? t.receiver : t.proposer;
      const hour = new Date(t.meeting_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      await Notifications.scheduleNotificationAsync({
        identifier: id,
        content: {
          title: 'Troca daqui a 1 hora',
          body: `Encontro com ${other?.display_name ?? 'a outra pessoa'} às ${hour}${t.meeting_place ? ` em ${t.meeting_place}` : ''}.`,
          data: { url: `/trade/${t.id}`, meetingAt: t.meeting_at },
          sound: 'default',
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: fireAt,
          ...(Platform.OS === 'android' ? { channelId: REMINDER_CHANNEL_ID } : {}),
        },
      });
    }

    for (const id of existing.keys()) {
      if (!wanted.has(id)) await Notifications.cancelScheduledNotificationAsync(id);
    }
  } catch (e) {
    if (__DEV__) console.warn('[lembrete] não agendado:', e instanceof Error ? e.message : e);
  }
}
