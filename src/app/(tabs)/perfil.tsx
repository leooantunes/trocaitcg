import { useQuery } from '@tanstack/react-query';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown, ZoomIn } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Carto } from '../../components/Carto';
import { Icon } from '../../components/Icon';
import { Button, Muted, Title } from '../../components/ui';
import { myListQuery, tradesQuery } from '../../lib/api';
import { useMyProfile } from '../../lib/auth';
import { supabase } from '../../lib/supabase';
import { colors, fonts, radius } from '../../theme';

export default function Perfil() {
  const profile = useMyProfile().data;
  const have = useQuery(myListQuery('have')).data ?? [];
  const want = useQuery(myListQuery('want')).data ?? [];
  const trades = useQuery(tradesQuery()).data ?? [];
  const completed = trades.filter((t) => t.status === 'completed').length;

  const stats = [
    { label: 'Repetidas', value: have.reduce((n, c) => n + c.quantity, 0), color: colors.give },
    { label: 'Procurando', value: want.length, color: colors.receive },
    { label: 'Trocas feitas', value: completed, color: colors.text },
  ];

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={styles.content}>
        <Title>Perfil</Title>
        <Animated.View entering={FadeInDown.springify()} style={styles.card}>
          <Carto size={120} mood="wave" />
          <Text style={styles.name}>{profile?.display_name}</Text>
          <View style={styles.row}>
            <Icon name="pin" size={16} color={colors.textMuted} />
            <Muted>{[profile?.neighborhood, profile?.city].filter(Boolean).join(', ')}</Muted>
          </View>
          {profile?.store ? (
            <View style={styles.row}>
              <Icon name="store" size={16} color={colors.textMuted} />
              <Muted>{profile.store}</Muted>
            </View>
          ) : null}
        </Animated.View>

        <View style={styles.stats}>
          {stats.map((s, i) => (
            <Animated.View key={s.label} entering={ZoomIn.delay(150 + i * 100).springify()} style={styles.stat}>
              <Text style={[styles.statValue, { color: s.color }]}>{s.value}</Text>
              <Muted>{s.label}</Muted>
            </Animated.View>
          ))}
        </View>

        <Animated.View entering={FadeInDown.delay(450)}>
          <Button
            variant="secondary"
            label="Sair"
            icon={<Icon name="logout" size={18} />}
            onPress={() => supabase.auth.signOut()}
          />
        </Animated.View>
        <Muted style={{ textAlign: 'center' }}>
          TrocaíTcg é um app de fãs, sem vínculo com Nintendo, Creatures, GAME FREAK ou The Pokémon Company.
        </Muted>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, gap: 18, paddingBottom: 40 },
  card: {
    alignItems: 'center',
    gap: 8,
    padding: 20,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  name: { fontFamily: fonts.display, fontSize: 24, color: colors.text },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stats: { flexDirection: 'row', gap: 10 },
  stat: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
    paddingVertical: 16,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  statValue: { fontFamily: fonts.display, fontSize: 28 },
});
