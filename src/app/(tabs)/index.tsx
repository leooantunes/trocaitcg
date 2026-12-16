import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, {
  FadeIn,
  FadeInDown,
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  useReducedMotion,
  withSequence,
  withTiming,
  ZoomIn,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CardThumb } from '../../components/CardThumb';
import { Carto } from '../../components/Carto';
import { Icon } from '../../components/Icon';
import { PressableScale } from '../../components/PressableScale';
import { Segmented } from '../../components/Segmented';
import { Skeleton } from '../../components/Skeleton';
import { Button, EmptyState, Muted } from '../../components/ui';
import { agendaQuery, matchesQuery, reputationQuery } from '../../lib/api';
import { RepBadge } from '../../components/RepBadge';
import { dayLabel, parseIsoDate } from '../../lib/format';
import { DURATION, snappy, stagger } from '../../lib/motion';
import { useMyProfile } from '../../lib/auth';
import type { Match, MatchScope, Reputation, StoreVisit } from '../../lib/types';
import { colors, fonts, radius } from '../../theme';

export default function Matches() {
  const profile = useMyProfile().data;
  const [scope, setScope] = useState<MatchScope>('city');
  const matches = useQuery(matchesQuery(scope));
  const list = useMemo(() => matches.data ?? [], [matches.data]);
  const doubles = list.filter((m) => m.give_count > 0).length;
  const reputation = useQuery(reputationQuery(list.map((m) => m.user_id))).data ?? {};
  const agenda = useQuery(agendaQuery()).data;
  // Próxima ida de cada pessoa a uma loja (a agenda já vem ordenada por data).
  const nextVisit = useMemo(() => {
    const out: Record<string, StoreVisit> = {};
    for (const v of agenda ?? []) out[v.user_id] ??= v;
    return out;
  }, [agenda]);

  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<MatchKind>('all');
  const filtering = query.trim() !== '' || kind !== 'all';
  const showFilters = list.length >= FILTER_MIN || filtering;
  const visible = useMemo(() => filterMatches(list, query, kind), [list, query, kind]);
  const clearFilters = () => {
    setQuery('');
    setKind('all');
  };

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <FlatList
        data={visible}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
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
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel="Agenda das lojas: quem vai estar em cada loja"
                onPress={() => router.push('/lojas')}
                style={[styles.chip, styles.agendaChip]}
              >
                <Icon name="calendar" size={16} color={colors.receive} />
                <Text style={[styles.chipText, { color: colors.receive }]}>Agenda das lojas</Text>
              </PressableScale>
            </View>
            {doubles > 0 && <Hero count={doubles} city={profile?.city ?? ''} />}
            {showFilters && (
              <MatchFilters
                query={query}
                onQuery={setQuery}
                kind={kind}
                onKind={setKind}
                counts={{ all: list.length, double: doubles, oneSided: list.length - doubles }}
              />
            )}
            {visible.length > 0 && (
              <Animated.View entering={FadeIn.duration(DURATION.base).delay(100)} style={styles.sectionHead}>
                <Text style={styles.sectionTitle}>{doubles > 0 ? 'Melhores matches' : 'Têm o que você procura'}</Text>
                <Muted>{sectionNote(visible.length, list.length, filtering, doubles > 0)}</Muted>
              </Animated.View>
            )}
            {matches.isLoading && <LoadingCards />}
          </View>
        }
        ItemSeparatorComponent={() => <View style={{ height: 14 }} />}
        renderItem={({ item, index }) => (
          <Animated.View entering={snappy(FadeInDown.delay(stagger(index, 40, 60)))} layout={snappy(LinearTransition)}>
            <MatchCard match={item} rep={reputation[item.user_id]} visit={nextVisit[item.user_id]} />
          </Animated.View>
        )}
        ListEmptyComponent={
          matches.isLoading ? undefined : list.length > 0 ? (
            <EmptyState
              title="Nenhum match com esse filtro"
              text="Tente outro nome de carta, pessoa ou bairro."
              action={<Button label="Limpar filtros" variant="secondary" onPress={clearFilters} />}
            />
          ) : matches.error ? (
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

/** A partir de quantos matches o filtro aparece. */
const FILTER_MIN = 4;

type MatchKind = 'all' | 'double' | 'oneSided';

/** Minúsculas e sem acento, para "farolandia" achar "Farolândia". */
function normalize(s: string | null | undefined) {
  return (s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

function filterMatches(list: Match[], query: string, kind: MatchKind) {
  const q = normalize(query.trim());
  return list.filter((m) => {
    if (kind === 'double' && m.give_count === 0) return false;
    if (kind === 'oneSided' && m.give_count > 0) return false;
    if (!q) return true;
    const haystack = [m.display_name, m.neighborhood, m.store, ...m.get_cards.map((c) => c.name), ...m.give_cards.map((c) => c.name)];
    return haystack.some((s) => normalize(s).includes(q));
  });
}

function sectionNote(shown: number, total: number, filtering: boolean, hasDoubles: boolean) {
  if (filtering) return `${shown} de ${total}`;
  if (hasDoubles) return 'ordenado por equilíbrio';
  return `${total} ${total === 1 ? 'pessoa' : 'pessoas'}`;
}

function MatchFilters({ query, onQuery, kind, onKind, counts }: {
  query: string;
  onQuery: (q: string) => void;
  kind: MatchKind;
  onKind: (k: MatchKind) => void;
  counts: Record<MatchKind, number>;
}) {
  return (
    <Animated.View entering={FadeIn.duration(DURATION.base).delay(80)} style={{ gap: 10 }}>
      <View style={styles.search}>
        <Icon name="search" size={18} color={colors.textMuted} />
        <TextInput
          value={query}
          onChangeText={onQuery}
          placeholder="Buscar carta, pessoa ou bairro"
          placeholderTextColor={colors.textFaint}
          accessibilityLabel="Filtrar matches"
          returnKeyType="search"
          autoCorrect={false}
          style={styles.searchInput}
        />
        {query ? (
          <PressableScale accessibilityLabel="Limpar busca" onPress={() => onQuery('')} hitSlop={10} style={styles.clear}>
            <Text style={styles.clearText}>×</Text>
          </PressableScale>
        ) : null}
      </View>
      {counts.double > 0 && counts.oneSided > 0 && (
        <Segmented<MatchKind>
          value={kind}
          onChange={onKind}
          options={[
            { value: 'all', label: `Todos ${counts.all}` },
            { value: 'double', label: `Match duplo ${counts.double}` },
            { value: 'oneSided', label: `Só buscando ${counts.oneSided}` },
          ]}
        />
      )}
    </Animated.View>
  );
}

function Header({ city }: { city: string }) {
  return (
    <Animated.View entering={snappy(FadeInDown)} style={{ gap: 14 }}>
      <View style={styles.headerRow}>
        <View style={styles.brand}>
          <View style={styles.brandIcon}>
            <Carto size={44} />
          </View>
          <Text style={styles.brandText}>
            Trocaí<Text style={{ color: colors.receive }}>Tcg</Text>
          </Text>
        </View>
        {/* Sino de notificações removido até existir a tela: botão sem ação é motivo de rejeição na App Store (2.1). */}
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
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    let n = 0;
    const id = setInterval(() => {
      n += 1;
      setShown(Math.min(n, count));
      if (n >= count) clearInterval(id);
    }, Math.max(20, 250 / count));
    if (!reduceMotion) pulse.value = withRepeat(withSequence(withTiming(1.015, { duration: 900 }), withTiming(1, { duration: 900 })), -1);
    return () => clearInterval(id);
  }, [count, pulse, reduceMotion]);

  const style = useAnimatedStyle(() => ({ transform: [{ scale: pulse.value }] }));
  const people = shown === 1 ? 'pessoa' : 'pessoas';
  const verb = shown === 1 ? 'tem' : 'têm';
  const verb2 = shown === 1 ? 'quer' : 'querem';

  return (
    // A entrada (zoom) fica no invólucro e o pulso no filho: as duas mexem em `transform`
    // e, no mesmo componente, uma sobrescrevia a outra (aviso do Reanimated nos logs).
    <Animated.View entering={snappy(ZoomIn)}>
      <Animated.View style={[styles.hero, style]}>
        <Text style={styles.heroKicker}>MATCH DUPLO</Text>
        <Text style={styles.heroText}>
          {shown} {people} em {city} {verb} o que você quer e {verb2} o que você tem.
        </Text>
        <Text style={styles.heroSub}>Você dá suas repetidas e recebe cartas da sua lista de procura.</Text>
      </Animated.View>
    </Animated.View>
  );
}

function MatchCard({ match, rep, visit }: { match: Match; rep?: Reputation; visit?: StoreVisit }) {
  const initials = match.display_name
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  const where = [match.neighborhood, match.store].filter(Boolean).join(' · ');
  const oneSided = match.give_count === 0;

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
          <RepBadge rep={rep} />
        </View>
        <View style={[styles.badge, oneSided && styles.badgeOneSided]}>
          <Text style={[styles.badgeText, oneSided && { color: colors.textSoft }]}>
            {oneSided ? `tem ${match.get_count}` : `${match.get_count} × ${match.give_count}`}
          </Text>
        </View>
      </View>
      {visit ? (
        <View style={styles.visit}>
          <Icon name="calendar" size={14} color={colors.receive} />
          <Text style={styles.visitText} numberOfLines={1}>
            Vai estar na {visit.store} · {dayLabel(parseIsoDate(visit.visit_date))}
          </Text>
        </View>
      ) : null}
      <View style={styles.sides}>
        <Side title="Buscando" color={colors.receive} cards={match.get_cards} />
        <Side
          title="Passando"
          color={colors.give}
          cards={match.give_cards}
          empty="Nenhuma das suas repetidas está na lista dessa pessoa."
        />
      </View>
    </PressableScale>
  );
}

function Side({ title, color, cards, empty }: { title: string; color: string; cards: Match['get_cards']; empty?: string }) {
  if (cards.length === 0) {
    return (
      <View style={styles.side}>
        <Text style={[styles.sideTitle, { color: colors.textMuted }]}>{title.toUpperCase()}</Text>
        <Text style={styles.sideNames}>{empty}</Text>
      </View>
    );
  }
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
  agendaChip: { flexDirection: 'row', alignItems: 'center', gap: 6, borderColor: '#2E4A3C' },
  visit: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: -4 },
  visitText: { flex: 1, fontFamily: fonts.bodySemi, fontSize: 12, color: colors.receive },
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
  badgeOneSided: { backgroundColor: colors.surfaceAlt },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  searchInput: { flex: 1, minHeight: 48, color: colors.text, fontFamily: fonts.body, fontSize: 15 },
  clear: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  clearText: { color: colors.textSoft, fontSize: 16, lineHeight: 18 },
  sides: { flexDirection: 'row', gap: 10 },
  side: { flex: 1, backgroundColor: colors.surfaceAlt, borderRadius: radius.md, padding: 10, gap: 8 },
  sideTitle: { fontFamily: fonts.bodyBold, fontSize: 11, letterSpacing: 0.8 },
  sideNames: { fontFamily: fonts.body, fontSize: 12, color: colors.textSoft, lineHeight: 16 },
});
