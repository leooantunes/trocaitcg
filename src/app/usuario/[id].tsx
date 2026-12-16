import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BackBar } from '../../components/BackBar';
import { Icon } from '../../components/Icon';
import { TAG_LABELS } from '../../components/RepBadge';
import { Skeleton } from '../../components/Skeleton';
import { Button, EmptyState, Muted } from '../../components/ui';
import { profileQuery, reputationQuery, userReviewsQuery } from '../../lib/api';
import { useUserId } from '../../lib/auth';
import { snappy, stagger } from '../../lib/motion';
import type { PublicReview, ReviewTag } from '../../lib/types';
import { colors, fonts, radius } from '../../theme';

/**
 * Avaliações de uma pessoa: números, o que mais elogiam e as avaliações recentes.
 * Serve para decidir se vale trocar com ela. Quem avaliou não aparece.
 */
export default function Avaliacoes() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useUserId();
  const profile = useQuery(profileQuery(id ?? ''));
  const rep = useQuery(reputationQuery(id ? [id] : [])).data?.[id ?? ''];
  const reviews = useQuery(userReviewsQuery(id ?? ''));
  const list = useMemo(() => reviews.data ?? [], [reviews.data]);
  const isMe = id === me;

  const tagCounts = useMemo(() => {
    const counts = new Map<ReviewTag, number>();
    for (const r of list) if (r.positive) for (const t of r.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [list]);

  const p = profile.data;
  const name = p?.display_name ?? '';
  const firstName = name.split(' ')[0];
  const positive = list.filter((r) => r.positive).length;
  const pct = list.length ? Math.round((positive / list.length) * 100) : null;

  if (profile.isError || (!profile.isLoading && !p)) {
    return (
      <SafeAreaView style={styles.screen}>
        <BackBar title="Avaliações" />
        <EmptyState
          title="Não consegui abrir esse perfil"
          text="A pessoa pode ter excluído a conta, ou a conexão caiu."
          action={profile.isError ? <Button variant="secondary" label="Tentar de novo" onPress={() => void profile.refetch()} /> : undefined}
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.screen}>
      <BackBar title={isMe ? 'Minhas avaliações' : `Avaliações de ${firstName}`} />
      <ScrollView contentContainerStyle={styles.content}>
        {p ? (
          <Animated.View entering={snappy(FadeInDown)} style={styles.head}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{initials(name)}</Text>
            </View>
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={styles.name}>{name}</Text>
              <Muted>{[p.neighborhood, p.store].filter(Boolean).join(' · ') || p.city}</Muted>
              {p.created_at ? <Text style={styles.since}>No TrocaíTcg desde {memberSince(p.created_at)}</Text> : null}
            </View>
          </Animated.View>
        ) : (
          <Skeleton height={64} radius={16} />
        )}

        <View style={styles.stats}>
          <Stat value={rep ? String(rep.completed) : '–'} label={rep?.completed === 1 ? 'troca feita' : 'trocas feitas'} />
          <Stat value={reviews.isLoading ? '–' : String(list.length)} label={list.length === 1 ? 'avaliação' : 'avaliações'} />
          <Stat
            value={pct === null ? '–' : `${pct}%`}
            label="positivas"
            color={pct === null ? colors.text : pct >= 90 ? colors.receive : pct >= 70 ? colors.give : colors.danger}
          />
        </View>

        {tagCounts.length > 0 && (
          <Animated.View entering={snappy(FadeInDown.delay(80))} style={styles.block}>
            <Text style={styles.blockTitle}>O que mais elogiam</Text>
            {tagCounts.map(([tag, n]) => (
              <View key={tag} style={{ gap: 6 }}>
                <View style={styles.tagHead}>
                  <Text style={styles.tagName}>{TAG_LABELS[tag] ?? tag}</Text>
                  <Text style={styles.tagCount}>{n}</Text>
                </View>
                <View style={styles.track}>
                  <View style={[styles.fill, { width: `${Math.round((n / Math.max(1, positive)) * 100)}%` }]} />
                </View>
              </View>
            ))}
          </Animated.View>
        )}

        <View style={{ gap: 10 }}>
          <Text style={styles.blockTitle}>Avaliações recentes</Text>
          {reviews.isLoading ? (
            [0, 1, 2].map((i) => <Skeleton key={i} height={64} radius={14} />)
          ) : reviews.isError ? (
            <EmptyState
              title="Não consegui carregar as avaliações"
              text="Confira sua conexão e tente de novo."
              action={<Button variant="secondary" label="Tentar de novo" onPress={() => void reviews.refetch()} />}
            />
          ) : list.length === 0 ? (
            <EmptyState
              title="Ainda sem avaliações"
              text={
                isMe
                  ? 'Depois de cada troca concluída, a outra pessoa pode te avaliar. As avaliações aparecem aqui.'
                  : `${firstName} ainda não foi avaliado. Na primeira troca, combinem num lugar público, como uma loja.`
              }
            />
          ) : (
            list.slice(0, 30).map((r, i) => <ReviewRow key={`${r.created_at}-${i}`} review={r} index={i} />)
          )}
        </View>

        <Muted style={{ textAlign: 'center' }}>
          Só quem concluiu uma troca pode avaliar, e quem avaliou não aparece.
        </Muted>
      </ScrollView>
    </SafeAreaView>
  );
}

function Stat({ value, label, color = colors.text }: { value: string; label: string; color?: string }) {
  return (
    <View style={styles.stat}>
      <Text style={[styles.statValue, { color }]}>{value}</Text>
      <Muted>{label}</Muted>
    </View>
  );
}

function ReviewRow({ review, index }: { review: PublicReview; index: number }) {
  return (
    <Animated.View entering={snappy(FadeInDown.delay(stagger(index, 30, 40)))} style={styles.review}>
      <View style={[styles.thumb, { backgroundColor: review.positive ? '#1E2A24' : '#2A1E1E' }]}>
        <Icon name={review.positive ? 'thumbUp' : 'thumbDown'} size={18} color={review.positive ? colors.receive : colors.danger} />
      </View>
      <View style={{ flex: 1, gap: 6 }}>
        <View style={styles.reviewHead}>
          <Text style={styles.reviewTitle}>{review.positive ? 'Foi bem' : 'Teve problema'}</Text>
          <Text style={styles.when}>{timeAgo(review.created_at)}</Text>
        </View>
        {review.tags.length > 0 && (
          <View style={styles.tags}>
            {review.tags.map((t) => (
              <Text key={t} style={styles.tag}>
                {TAG_LABELS[t] ?? t}
              </Text>
            ))}
          </View>
        )}
      </View>
    </Animated.View>
  );
}

function initials(name: string) {
  return name
    .split(' ')
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

/** "dez. de 2026" */
function memberSince(iso: string) {
  return new Date(iso).toLocaleDateString('pt-BR', { month: 'short', year: 'numeric' });
}

/** "hoje", "há 3 dias", "há 2 meses" */
function timeAgo(iso: string) {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days <= 0) return 'hoje';
  if (days === 1) return 'ontem';
  if (days < 30) return `há ${days} dias`;
  const months = Math.floor(days / 30);
  if (months < 12) return `há ${months} ${months === 1 ? 'mês' : 'meses'}`;
  const years = Math.floor(months / 12);
  return `há ${years} ${years === 1 ? 'ano' : 'anos'}`;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 20, gap: 18, paddingBottom: 40 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatar: { width: 60, height: 60, borderRadius: 30, backgroundColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: fonts.bodyBold, fontSize: 19, color: colors.text },
  name: { fontFamily: fonts.display, fontSize: 22, color: colors.text },
  since: { fontFamily: fonts.body, fontSize: 12, color: colors.textFaint },
  stats: { flexDirection: 'row', gap: 10 },
  stat: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
    paddingVertical: 14,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  statValue: { fontFamily: fonts.display, fontSize: 26 },
  block: {
    gap: 12,
    padding: 16,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  blockTitle: { fontFamily: fonts.bodySemi, fontSize: 15, color: colors.text },
  tagHead: { flexDirection: 'row', justifyContent: 'space-between' },
  tagName: { fontFamily: fonts.body, fontSize: 14, color: colors.textSoft },
  tagCount: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.text },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.border, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3, backgroundColor: colors.receive },
  review: {
    flexDirection: 'row',
    gap: 12,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  thumb: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  reviewHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  reviewTitle: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.text },
  when: { fontFamily: fonts.body, fontSize: 12, color: colors.textFaint },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tag: {
    fontFamily: fonts.body,
    fontSize: 12,
    color: colors.textSoft,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
});
