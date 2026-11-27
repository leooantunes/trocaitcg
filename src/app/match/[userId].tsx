import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, {
  FadeIn,
  FadeInDown,
  FadeInUp,
  useAnimatedStyle,
  withSpring,
  withTiming,
  ZoomIn,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CardThumb } from '../../components/CardThumb';
import { Carto } from '../../components/Carto';
import { Confetti } from '../../components/Confetti';
import { Icon } from '../../components/Icon';
import { PressableScale } from '../../components/PressableScale';
import { BackBar } from '../../components/BackBar';
import { SafetySheet } from '../../components/SafetySheet';
import { Button, EmptyState, Muted } from '../../components/ui';
import { matchesQuery, useCreateTrade } from '../../lib/api';
import { DURATION, SPRING, snappy } from '../../lib/motion';
import type { Card, Match } from '../../lib/types';
import { colors, fonts, radius } from '../../theme';

export default function MatchDetail() {
  const { userId } = useLocalSearchParams<{ userId: string }>();
  const qc = useQueryClient();
  // Reaproveita o cache da lista de matches; se não houver, busca pela cidade.
  const cached = useMemo(
    () =>
      qc
        .getQueriesData<Match[]>({ queryKey: ['matches'] })
        .flatMap(([, d]) => d ?? [])
        .find((m) => m.user_id === userId),
    [qc, userId],
  );
  const fallback = useQuery({ ...matchesQuery('city'), enabled: !cached });
  const match = cached ?? fallback.data?.find((m) => m.user_id === userId);

  const [off, setOff] = useState<Record<string, boolean>>({});
  const create = useCreateTrade();
  const [safetyOpen, setSafetyOpen] = useState(false);
  /** Id da troca criada; enquanto existe, a celebração aparece e depois abre a conversa. */
  const [celebrating, setCelebrating] = useState<string | null>(null);

  // Timer preso ao ciclo de vida: se a pessoa sair antes, não é arrastada para a conversa depois.
  useEffect(() => {
    if (!celebrating) return;
    const id = setTimeout(() => router.replace({ pathname: '/trade/[id]', params: { id: celebrating } }), 1100);
    return () => clearTimeout(id);
  }, [celebrating]);

  if (!match) {
    return (
      <SafeAreaView style={styles.screen}>
        <BackBar title="Match" />
        {fallback.isLoading ? null : <EmptyState title="Esse match sumiu" text="Talvez a lista da pessoa tenha mudado." />}
      </SafeAreaView>
    );
  }

  const get = match.get_cards.filter((c) => !off[`g-${c.id}`]);
  const give = match.give_cards.filter((c) => !off[`d-${c.id}`]);
  const firstName = match.display_name.split(' ')[0];

  async function propose() {
    if (!match) return;
    try {
      const tradeId = await create.mutateAsync({
        receiver: match.user_id,
        get: get.map((c) => c.id),
        give: give.map((c) => c.id),
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setCelebrating(tradeId);
    } catch {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    }
  }

  return (
    <SafeAreaView style={styles.screen}>
      <BackBar title={`Match com ${firstName}`} />
      <ScrollView contentContainerStyle={styles.content}>
        <Animated.View entering={snappy(FadeInDown)} style={styles.profile}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{match.display_name.slice(0, 2).toUpperCase()}</Text>
          </View>
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={styles.name}>{match.display_name}</Text>
            {match.neighborhood ? <Muted>{match.neighborhood}</Muted> : null}
          </View>
        </Animated.View>

        <Section title="Buscando" color={colors.receive} delay={50}>
          {match.get_cards.map((c, i) => (
            <ToggleCard key={c.id} card={c} index={i} accent={colors.receive} on={!off[`g-${c.id}`]} onToggle={() => setOff((o) => ({ ...o, [`g-${c.id}`]: !o[`g-${c.id}`] }))} />
          ))}
        </Section>

        <Section title="Passando" color={match.give_cards.length ? colors.give : colors.textMuted} delay={120}>
          {match.give_cards.length === 0 && (
            <Muted>
              {firstName} não procura nenhuma das suas repetidas. Você pode mandar a proposta mesmo assim e combinar a
              compra na conversa.
            </Muted>
          )}
          {match.give_cards.map((c, i) => (
            <ToggleCard key={c.id} card={c} index={i} accent={colors.give} on={!off[`d-${c.id}`]} onToggle={() => setOff((o) => ({ ...o, [`d-${c.id}`]: !o[`d-${c.id}`] }))} />
          ))}
        </Section>

        <Animated.View entering={FadeInUp.duration(DURATION.base).delay(200)} style={styles.balance}>
          <Muted>Equilíbrio</Muted>
          <BalanceBar left={get.length} right={give.length} />
          <Text style={styles.balanceText}>
            {get.length} × {give.length} cartas
          </Text>
        </Animated.View>

        {match.store ? (
          <Animated.View entering={FadeInUp.duration(DURATION.base).delay(250)} style={styles.place}>
            <Icon name="store" color={colors.receive} />
            <View style={{ flex: 1 }}>
              <Text style={styles.placeTitle}>Ponto sugerido: {match.store}</Text>
              <Muted>Loja que {firstName} frequenta</Muted>
            </View>
          </Animated.View>
        ) : null}

        {create.error && <Text style={{ color: colors.danger }}>{create.error.message}</Text>}

        <Button variant="ghost" label={`Bloquear ou denunciar ${firstName}`} onPress={() => setSafetyOpen(true)} />
      </ScrollView>

      <View style={styles.footer}>
        <Button
          label="Propor troca"
          loading={create.isPending}
          disabled={get.length === 0}
          onPress={propose}
        />
      </View>

      <SafetySheet
        visible={safetyOpen}
        user={{ id: match.user_id, name: match.display_name }}
        onClose={() => setSafetyOpen(false)}
        onDone={() => router.back()}
      />

      {celebrating && (
        <Animated.View entering={FadeIn.duration(DURATION.quick)} style={styles.celebration}>
          <Confetti />
          <Carto size={200} mood="celebrate" />
          <Animated.Text entering={snappy(ZoomIn.delay(100))} style={styles.celebrationText}>
            Proposta enviada!
          </Animated.Text>
          <Muted>Vou avisar quando {firstName} responder.</Muted>
        </Animated.View>
      )}
    </SafeAreaView>
  );
}

function Section({ title, color, delay, children }: { title: string; color: string; delay: number; children: React.ReactNode }) {
  return (
    <Animated.View entering={snappy(FadeInDown.delay(delay))} style={{ gap: 10 }}>
      <Text style={[styles.sectionTitle, { color }]}>{title.toUpperCase()}</Text>
      {children}
    </Animated.View>
  );
}

function ToggleCard({ card, on, onToggle, accent, index }: {
  card: Card;
  on: boolean;
  onToggle: () => void;
  accent: string;
  index: number;
}) {
  const style = useAnimatedStyle(() => ({
    opacity: withTiming(on ? 1 : 0.5, { duration: DURATION.quick }),
    borderColor: withTiming(on ? accent : colors.border, { duration: DURATION.quick }),
    transform: [{ translateX: withSpring(on ? 0 : 6, SPRING) }],
  }));
  return (
    <PressableScale onPress={onToggle} accessibilityRole="checkbox" accessibilityState={{ checked: on }}>
      <Animated.View style={[styles.toggle, style]}>
        <CardThumb card={card} width={40} shine={on} shineDelay={index * 400} />
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={styles.cardName}>{card.name}</Text>
          <Muted>{card.set_name}</Muted>
        </View>
        <View style={[styles.check, on ? { backgroundColor: accent, borderColor: accent } : null]}>
          {on && (
            <Animated.View entering={snappy(ZoomIn)}>
              <Icon name="check" size={16} color={colors.bg} strokeWidth={3} />
            </Animated.View>
          )}
        </View>
      </Animated.View>
    </PressableScale>
  );
}

/** Barra verde × laranja que se ajusta conforme você marca as cartas. */
function BalanceBar({ left, right }: { left: number; right: number }) {
  const total = Math.max(1, left + right);
  const leftStyle = useAnimatedStyle(() => ({ flex: withSpring(left / total, SPRING) }));
  const rightStyle = useAnimatedStyle(() => ({ flex: withSpring(right / total, SPRING) }));
  return (
    <View style={styles.bar}>
      <Animated.View style={[{ backgroundColor: colors.receive }, leftStyle]} />
      <Animated.View style={[{ backgroundColor: colors.give }, rightStyle]} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 20, gap: 18, paddingBottom: 40 },
  profile: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatar: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: fonts.bodyBold, fontSize: 18, color: colors.text },
  name: { fontFamily: fonts.display, fontSize: 20, color: colors.text },
  sectionTitle: { fontFamily: fonts.bodyBold, fontSize: 12, letterSpacing: 1 },
  toggle: {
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
  balance: { backgroundColor: colors.surface, borderRadius: 16, borderWidth: 1, borderColor: colors.border, padding: 14, gap: 10 },
  bar: { height: 10, borderRadius: 5, overflow: 'hidden', flexDirection: 'row', backgroundColor: colors.border, gap: 2 },
  balanceText: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.text },
  place: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  placeTitle: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.text },
  footer: { padding: 20, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: '#16181D' },
  celebration: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(18,20,24,0.94)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    borderRadius: radius.xl,
  },
  celebrationText: { fontFamily: fonts.display, fontSize: 28, color: colors.receive },
});
