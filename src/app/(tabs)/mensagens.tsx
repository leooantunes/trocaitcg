import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PressableScale } from '../../components/PressableScale';
import { Skeleton } from '../../components/Skeleton';
import { EmptyState, Muted, Title } from '../../components/ui';
import { tradesQuery } from '../../lib/api';
import { useUserId } from '../../lib/auth';
import { registerForPush, syncMeetingReminders } from '../../lib/notifications';
import { snappy, stagger } from '../../lib/motion';
import type { TradeStatus } from '../../lib/types';
import { colors, fonts, radius } from '../../theme';

const STATUS: Record<TradeStatus, { label: string; color: string }> = {
  proposed: { label: 'Proposta', color: colors.give },
  accepted: { label: 'Aceita', color: colors.receive },
  scheduled: { label: 'Encontro marcado', color: colors.receive },
  completed: { label: 'Concluída', color: colors.textMuted },
  cancelled: { label: 'Cancelada', color: colors.textFaint },
};

export default function Mensagens() {
  const me = useUserId();
  const trades = useQuery(tradesQuery());

  // Pede permissão de notificação aqui, onde o motivo é óbvio (avisos de mensagens e propostas).
  useEffect(() => {
    void registerForPush({ ask: true });
  }, []);

  // Lembretes de encontro de todas as trocas marcadas (1 h antes, notificação local).
  useEffect(() => {
    if (trades.data) void syncMeetingReminders(trades.data, me);
  }, [trades.data, me]);

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <FlatList
        data={trades.data ?? []}
        keyExtractor={(t) => t.id}
        contentContainerStyle={{ padding: 20, gap: 12 }}
        refreshControl={<RefreshControl refreshing={trades.isRefetching} onRefresh={() => void trades.refetch()} tintColor={colors.receive} />}
        ListHeaderComponent={
          <View style={{ gap: 14, marginBottom: 6 }}>
            <Title>Mensagens</Title>
            {trades.isLoading && [0, 1, 2].map((i) => <Skeleton key={i} height={68} radius={16} />)}
          </View>
        }
        ListEmptyComponent={
          trades.isLoading ? undefined : trades.isError ? (
            <EmptyState
              title="Não consegui carregar suas conversas"
              text="Confira sua conexão e puxe a tela para baixo para tentar de novo."
            />
          ) : (
            <EmptyState title="Nenhuma conversa ainda" text="Quando você propuser ou receber uma troca, a conversa aparece aqui." />
          )
        }
        renderItem={({ item, index }) => {
          const other = item.proposer_id === me ? item.receiver : item.proposer;
          const status = STATUS[item.status];
          // Com contraproposta, a vez de responder pode ter voltado para quem propôs.
          const incoming = item.status === 'proposed' && (item.responder_id ?? item.receiver_id) === me;
          const countered = incoming && !!item.responder_id;
          return (
            <Animated.View entering={snappy(FadeInDown.delay(stagger(index, 30)))}>
              <PressableScale
                accessibilityRole="button"
                onPress={() => router.push({ pathname: '/trade/[id]', params: { id: item.id } })}
                style={styles.row}
              >
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>{other.display_name.slice(0, 2).toUpperCase()}</Text>
                </View>
                <View style={{ flex: 1, gap: 3 }}>
                  <Text style={styles.name}>{other.display_name}</Text>
                  <Muted>{countered ? 'Contraproposta para você' : incoming ? 'Nova proposta para você' : (other.neighborhood ?? '')}</Muted>
                </View>
                <View style={[styles.badge, { borderColor: status.color }]}>
                  <Text style={[styles.badgeText, { color: status.color }]}>{status.label}</Text>
                </View>
              </PressableScale>
            </Animated.View>
          );
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.text },
  name: { fontFamily: fonts.bodySemi, fontSize: 15, color: colors.text },
  badge: { borderWidth: 1, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 4 },
  badgeText: { fontFamily: fonts.bodySemi, fontSize: 12 },
});
