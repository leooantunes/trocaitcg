import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import Animated, {
  FadeIn,
  FadeInDown,
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
  ZoomIn,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CardThumb } from '../../components/CardThumb';
import { Carto } from '../../components/Carto';
import { Icon } from '../../components/Icon';
import { PressableScale } from '../../components/PressableScale';
import { Skeleton } from '../../components/Skeleton';
import { Button, EmptyState, Muted } from '../../components/ui';
import { matchesQuery } from '../../lib/api';
import { useMyProfile } from '../../lib/auth';
import type { Match, MatchScope } from '../../lib/types';
import { colors, fonts, radius } from '../../theme';

export default function Matches() {
  const profile = useMyProfile().data;
  const [scope, setScope] = useState<MatchScope>('city');
  const matches = useQuery(matchesQuery(scope));
  const list = matches.data ?? [];

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <FlatList
        data={list}
        keyExtractor={(m) => m.user_id}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={matches.isRefetching} onRefresh={() => void matches.refetch()} tintColor={colors.receive} />
        }
        ListHeaderComponent={
          <View style={{ gap: 14 }}>
            <Header city={profile?.city ?? ''} />
            <View style={styles.chips}>
              <ScopeChip label={profile?.city ?? 'Cidade'} active={scope === 'city'} onPress={() => setScope('city')} />
              {profile?.store ? (
                <ScopeChip label="Na minha loja" active={scope === 'store'} onPress={() => setScope('store')} />
              ) : null}
            </View>
            {list.length > 0 && <Hero count={list.length} city={profile?.city ?? ''} />}
            {list.length > 0 && (
              <Animated.View entering={FadeIn.delay(200)} style={styles.sectionHead}>
                <Text style={styles.sectionTitle}>Melhores matches</Text>
                <Muted>ordenado por equilíbrio</Muted>
              </Animated.View>
            )}
            {matches.isLoading && <LoadingCards />}
          </View>
        }
        ItemSeparatorComponent={() => <View style={{ height: 14 }} />}
        renderItem={({ item, index }) => (
          <Animated.View entering={FadeInDown.delay(120 + index * 80).springify().damping(14)} layout={LinearTransition.springify()}>
            <MatchCard match={item} />
          </Animated.View>
        )}
        ListEmptyComponent={
          matches.isLoading ? undefined : matches.error ? (
            <EmptyState title="Ops, algo deu errado" text={matches.error.message} action={<Button label="Tentar de novo" onPress={() => void matches.refetch()} />} />
          ) : (
            <EmptyState
              title="Nenhum match ainda"
              text="Adicione suas repetidas e o que você procura. Eu aviso quando alguém perto de você combinar."
              action={<Button label="Montar minha lista" onPress={() => router.navigate('/lista')} />}
            />
          )
        }
      />
    </SafeAreaView>
  );
}

function Header({ city }: { city: string }) {
  return (
    <Animated.View entering={FadeInDown.springify()} style={{ gap: 14 }}>
      <View style={styles.headerRow}>
        <View style={styles.brand}>
          <View style={styles.brandIcon}>
            <Carto size={44} />
          </View>
          <Text style={styles.brandText}>
            Trocaí<Text style={{ color: colors.receive }}>Tcg</Text>
          </Text>
        </View>
        <PressableScale accessibilityLabel="Notificações" style={styles.iconButton}>
          <Icon name="bell" size={20} />
        </PressableScale>
      </View>
      <View style={{ gap: 4 }}>
        <Text style={styles.title}>Trocas para você</Text>
        <View style={styles.location}>
          <Icon name="pin" size={16} color={colors.textMuted} />
          <Muted>{city}</Muted>
        </View>
      </View>
    </Animated.View>
  );
}

function ScopeChip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <PressableScale
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      style={[styles.chip, active ? styles.chipActive : null]}
    >
      <Text style={[styles.chipText, { color: active ? colors.bg : colors.textSoft }]}>{label}</Text>
    </PressableScale>
  );
}

/** Destaque verde que "pulsa" de leve e conta o número de matches. */
function Hero({ count, city }: { count: number; city: string }) {
  const [shown, setShown] = useState(0);
  const pulse = useSharedValue(1);

  useEffect(() => {
    let n = 0;
    const id = setInterval(() => {
      n += 1;
      setShown(Math.min(n, count));
      if (n >= count) clearInterval(id);
    }, Math.max(40, 500 / count));
    pulse.value = withRepeat(withSequence(withTiming(1.015, { duration: 900 }), withTiming(1, { duration: 900 })), -1);
    return () => clearInterval(id);
  }, [count, pulse]);

  const style = useAnimatedStyle(() => ({ transform: [{ scale: pulse.value }] }));
  const people = shown === 1 ? 'pessoa' : 'pessoas';
  const verb = shown === 1 ? 'tem' : 'têm';
  const verb2 = shown === 1 ? 'quer' : 'querem';

  return (
    <Animated.View entering={ZoomIn.springify().damping(12)} style={[styles.hero, style]}>
      <Text style={styles.heroKicker}>MATCH DUPLO</Text>
      <Text style={styles.heroText}>
        {shown} {people} em {city} {verb} o que você quer e {verb2} o que você tem.
      </Text>
      <Text style={styles.heroSub}>Você dá suas repetidas e recebe cartas da sua lista de procura.</Text>
    </Animated.View>
  );
}

function MatchCard({ match }: { match: Match }) {
  const initials = match.display_name
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  const where = [match.neighborhood, match.store].filter(Boolean).join(' · ');

  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`Match com ${match.display_name}`}
      onPress={() => router.push({ pathname: '/match/[userId]', params: { userId: match.user_id } })}
      style={styles.card}
    >
      <View style={styles.cardHead}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{initials}</Text>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.name}>{match.display_name}</Text>
          {where ? <Muted>{where}</Muted> : null}
        </View>
        <View style={styles.badge}>
          <Text style={styles.badgeText}>
            {match.get_count} × {match.give_count}
          </Text>
        </View>
      </View>
      <View style={styles.sides}>
        <Side title="Você recebe" color={colors.receive} cards={match.get_cards} />
        <Side title="Você dá" color={colors.give} cards={match.give_cards} />
      </View>
    </PressableScale>
  );
}

function Side({ title, color, cards }: { title: string; color: string; cards: Match['get_cards'] }) {
  return (
    <View style={styles.side}>
      <Text style={[styles.sideTitle, { color }]}>{title.toUpperCase()}</Text>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {cards.slice(0, 3).map((c, i) => (
          <CardThumb key={c.id} card={c} width={38} shine shineDelay={i * 300} />
        ))}
      </View>
      <Text style={styles.sideNames} numberOfLines={2}>
        {cards.map((c) => c.name).join(', ')}
      </Text>
    </View>
  );
}

function LoadingCards() {
  return (
    <View style={{ gap: 14 }}>
      {[0, 1, 2].map((i) => (
        <View key={i} style={[styles.card, { gap: 12 }]}>
          <Skeleton width="60%" height={18} />
          <Skeleton height={90} radius={12} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, paddingBottom: 32, gap: 0 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  brandIcon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  brandText: { fontFamily: fonts.display, fontSize: 18, color: colors.text },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontFamily: fonts.display, fontSize: 30, color: colors.text, letterSpacing: -0.5 },
  location: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  chips: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  chip: {
    minHeight: 36,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    justifyContent: 'center',
  },
  chipActive: { backgroundColor: colors.text, borderColor: colors.text },
  chipText: { fontFamily: fonts.bodySemi, fontSize: 13 },
  hero: { backgroundColor: colors.receive, borderRadius: radius.lg, padding: 18, gap: 8 },
  heroKicker: { fontFamily: fonts.bodyBold, fontSize: 12, letterSpacing: 1, color: colors.receiveInk },
  heroText: { fontFamily: fonts.displayMedium, fontSize: 21, lineHeight: 26, color: colors.receiveInk },
  heroSub: { fontFamily: fonts.body, fontSize: 13, color: '#1D4A36' },
  sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 2 },
  sectionTitle: { fontFamily: fonts.bodySemi, fontSize: 15, color: colors.text },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: 16,
    gap: 14,
  },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.text },
  name: { fontFamily: fonts.bodySemi, fontSize: 15, color: colors.text },
  badge: { backgroundColor: '#26302B', borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 6 },
  badgeText: { fontFamily: fonts.bodyBold, fontSize: 12, color: colors.receive },
  sides: { flexDirection: 'row', gap: 10 },
  side: { flex: 1, backgroundColor: colors.surfaceAlt, borderRadius: radius.md, padding: 10, gap: 8 },
  sideTitle: { fontFamily: fonts.bodyBold, fontSize: 11, letterSpacing: 0.8 },
  sideNames: { fontFamily: fonts.body, fontSize: 12, color: colors.textSoft, lineHeight: 16 },
});
