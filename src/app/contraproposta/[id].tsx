import { useQuery } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BackBar } from '../../components/BackBar';
import { CardThumb } from '../../components/CardThumb';
import { Icon } from '../../components/Icon';
import { PressableScale } from '../../components/PressableScale';
import { Button, EmptyState, Muted } from '../../components/ui';
import { matchesQuery, tradeQuery, useCounterTrade } from '../../lib/api';
import { useUserId } from '../../lib/auth';
import { snappy } from '../../lib/motion';
import type { Card } from '../../lib/types';
import { colors, fonts, radius } from '../../theme';

/**
 * Contraproposta: quem precisa responder escolhe outras cartas (entre as da proposta e as
 * do match de vocês) e devolve a vez. Não precisa recusar e começar do zero.
 */
export default function Contraproposta() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useUserId();
  const tradeData = useQuery(tradeQuery(id));
  const matches = useQuery(matchesQuery('city'));
  const counter = useCounterTrade(id);

  const trade = tradeData.data?.trade;
  const items = useMemo(() => tradeData.data?.items ?? [], [tradeData.data]);
  const other = trade ? (trade.proposer_id === me ? trade.receiver : trade.proposer) : null;
  const match = matches.data?.find((m) => m.user_id === other?.id);

  // Opções: o que já está na proposta + o que o match de vocês permite.
  const options = useMemo(() => {
    const uniq = (cards: Card[]) => [...new Map(cards.map((c) => [c.id, c])).values()];
    return {
      get: uniq([...items.filter((i) => i.to_user === me).map((i) => i.card), ...(match?.get_cards ?? [])]),
      give: uniq([...items.filter((i) => i.from_user === me).map((i) => i.card), ...(match?.give_cards ?? [])]),
    };
  }, [items, match, me]);

  const [picked, setPicked] = useState<Record<string, boolean> | null>(null);
  // Começa com as cartas atuais da proposta marcadas.
  const selected =
    picked ?? Object.fromEntries(items.map((i) => [`${i.to_user === me ? 'g' : 'd'}-${i.card.id}`, true]));
  const toggle = (key: string) => setPicked({ ...selected, [key]: !selected[key] });

  const get = options.get.filter((c) => selected[`g-${c.id}`]);
  const give = options.give.filter((c) => selected[`d-${c.id}`]);
  const unchanged =
    picked === null ||
    (items.every((i) => selected[`${i.to_user === me ? 'g' : 'd'}-${i.card.id}`]) && get.length + give.length === items.length);

  if (!trade || !other) {
    return (
      <SafeAreaView style={styles.screen}>
        <BackBar title="Contraproposta" />
        {tradeData.isLoading ? null : <EmptyState title="Troca não encontrada" text="Talvez ela tenha sido cancelada." />}
      </SafeAreaView>
    );
  }

  const firstName = other.display_name.split(' ')[0];
  const canCounter = trade.status === 'proposed' && me === (trade.responder_id ?? trade.receiver_id);

  return (
    <SafeAreaView style={styles.screen}>
      <BackBar title="Contraproposta" subtitle={`com ${other.display_name}`} />
      <ScrollView contentContainerStyle={styles.content}>
        <Muted>
          Marque o que você quer receber e o que topa dar. {firstName} recebe a nova proposta e decide se aceita.
        </Muted>

        <Section title="Você recebe" color={colors.receive}>
          {options.get.length === 0 && <Muted>Nenhuma carta de {firstName} que você procura.</Muted>}
          {options.get.map((c) => (
            <Row key={c.id} card={c} on={!!selected[`g-${c.id}`]} accent={colors.receive} onPress={() => toggle(`g-${c.id}`)} />
          ))}
        </Section>

        <Section title="Você dá" color={colors.give}>
          {options.give.length === 0 && <Muted>{firstName} não procura nenhuma das suas repetidas.</Muted>}
          {options.give.map((c) => (
            <Row key={c.id} card={c} on={!!selected[`d-${c.id}`]} accent={colors.give} onPress={() => toggle(`d-${c.id}`)} />
          ))}
        </Section>

        {!canCounter && <Text style={styles.error}>Agora não é a sua vez de responder esta proposta.</Text>}
        {counter.error && <Text style={styles.error}>{counter.error.message}</Text>}
      </ScrollView>

      <View style={styles.footer}>
        <Button
          label={`Enviar contraproposta (${get.length} × ${give.length})`}
          loading={counter.isPending}
          disabled={!canCounter || unchanged || get.length + give.length === 0}
          onPress={() =>
            counter.mutate(
              { get: get.map((c) => c.id), give: give.map((c) => c.id) },
              {
                onSuccess: () => {
                  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                  router.back();
                },
              },
            )
          }
        />
      </View>
    </SafeAreaView>
  );
}

function Section({ title, color, children }: { title: string; color: string; children: React.ReactNode }) {
  return (
    <Animated.View entering={snappy(FadeInDown)} style={{ gap: 10 }}>
      <Text style={[styles.sectionTitle, { color }]}>{title.toUpperCase()}</Text>
      {children}
    </Animated.View>
  );
}

function Row({ card, on, accent, onPress }: { card: Card; on: boolean; accent: string; onPress: () => void }) {
  return (
    <PressableScale
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      accessibilityLabel={card.name}
      style={[styles.row, { borderColor: on ? accent : colors.border, opacity: on ? 1 : 0.6 }]}
    >
      <CardThumb card={card} width={40} />
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={styles.cardName}>{card.name}</Text>
        <Muted>{card.set_name}</Muted>
      </View>
      <View style={[styles.check, on && { backgroundColor: accent, borderColor: accent }]}>
        {on && <Icon name="check" size={16} color={colors.bg} strokeWidth={3} />}
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 20, gap: 18, paddingBottom: 40 },
  sectionTitle: { fontFamily: fonts.bodyBold, fontSize: 12, letterSpacing: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 10,
    borderRadius: 14,
    borderWidth: 1,
    backgroundColor: colors.surface,
  },
  cardName: { fontFamily: fonts.bodySemi, fontSize: 15, color: colors.text },
  check: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  error: { fontFamily: fonts.body, fontSize: 13, color: colors.danger },
  footer: { padding: 20, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: '#16181D', borderRadius: radius.sm },
});
