import { StyleSheet, Text, View } from 'react-native';
import type { Reputation, ReviewTag } from '../lib/types';
import { colors, fonts, radius } from '../theme';

export const TAG_LABELS: Record<ReviewTag, string> = {
  pontual: 'Pontual',
  carta_como_descrita: 'Carta como descrita',
  gente_boa: 'Gente boa',
  negociacao_justa: 'Negociação justa',
};

/** "12 trocas · 100% positivas", ou "Nova por aqui" para quem ainda não trocou. */
export function reputationText(rep: Reputation | undefined) {
  if (!rep || rep.completed === 0) return 'Nova por aqui';
  const trades = `${rep.completed} ${rep.completed === 1 ? 'troca' : 'trocas'}`;
  if (rep.reviews === 0) return trades;
  return `${trades} · ${Math.round((rep.positive / rep.reviews) * 100)}% positivas`;
}

/** Selo compacto para cards e cabeçalhos. Sem dados ainda, não ocupa espaço. */
export function RepBadge({ rep, showTags = false }: { rep: Reputation | undefined; showTags?: boolean }) {
  if (!rep) return null;
  const good = rep.reviews > 0 && rep.positive / rep.reviews >= 0.9;
  return (
    <View style={{ gap: 6 }}>
      <View style={[styles.badge, good && styles.good]}>
        <Text style={[styles.text, good && { color: colors.receive }]}>
          {good ? '★ ' : ''}
          {reputationText(rep)}
        </Text>
      </View>
      {showTags && rep.top_tags.length > 0 && (
        <View style={styles.tags}>
          {rep.top_tags.map((t) => (
            <Text key={t} style={styles.tag}>
              {TAG_LABELS[t] ?? t}
            </Text>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  good: { backgroundColor: '#1E2A24' },
  text: { fontFamily: fonts.bodySemi, fontSize: 11, color: colors.textMuted },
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
