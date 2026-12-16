import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Alert, Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown, ZoomIn } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Carto } from '../../components/Carto';
import { Icon } from '../../components/Icon';
import { Button, Muted, Title } from '../../components/ui';
import { myListQuery, reputationQuery, tradesQuery, useDeleteAccount } from '../../lib/api';
import { RepBadge } from '../../components/RepBadge';
import { useMyProfile } from '../../lib/auth';
import { COMPANY_NAME, PRIVACY_POLICY_URL, SUPPORT_EMAIL } from '../../lib/links';
import { unregisterPush } from '../../lib/notifications';
import { DURATION, snappy, stagger } from '../../lib/motion';
import { supabase } from '../../lib/supabase';
import { colors, fonts, radius } from '../../theme';

export default function Perfil() {
  const profile = useMyProfile().data;
  const have = useQuery(myListQuery('have')).data ?? [];
  const want = useQuery(myListQuery('want')).data ?? [];
  const trades = useQuery(tradesQuery()).data ?? [];
  const completed = trades.filter((t) => t.status === 'completed').length;
  const deleteAccount = useDeleteAccount();
  const rep = useQuery(reputationQuery(profile ? [profile.id] : [])).data?.[profile?.id ?? ''];

  // Exigência 5.1.1(v) da App Store: excluir a conta pelo próprio app. Duas confirmações,
  // porque apaga tudo de forma definitiva (listas, trocas e conversas).
  function confirmDelete() {
    Alert.alert(
      'Excluir sua conta?',
      'Seu perfil, suas listas, suas trocas e todas as conversas serão apagados para sempre. As conversas também somem para as outras pessoas.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Continuar',
          style: 'destructive',
          onPress: () =>
            Alert.alert('Tem certeza?', 'Essa ação não pode ser desfeita.', [
              { text: 'Cancelar', style: 'cancel' },
              { text: 'Excluir conta', style: 'destructive', onPress: () => deleteAccount.mutate() },
            ]),
        },
      ],
    );
  }

  const stats = [
    { label: 'Repetidas', value: have.reduce((n, c) => n + c.quantity, 0), color: colors.give },
    { label: 'Procurando', value: want.length, color: colors.receive },
    { label: 'Trocas feitas', value: completed, color: colors.text },
  ];

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={styles.content}>
        <Title>Perfil</Title>
        <Animated.View entering={snappy(FadeInDown)} style={styles.card}>
          <Carto size={120} mood="wave" />
          <Text style={styles.name}>{profile?.display_name}</Text>
          <RepBadge rep={rep} showTags />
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
            <Animated.View key={s.label} entering={snappy(ZoomIn.delay(stagger(i, 50, 60)))} style={styles.stat}>
              <Text style={[styles.statValue, { color: s.color }]}>{s.value}</Text>
              <Muted>{s.label}</Muted>
            </Animated.View>
          ))}
        </View>

        <Animated.View entering={FadeInDown.duration(DURATION.base).delay(200)} style={{ gap: 10 }}>
          <Button
            variant="secondary"
            label="Editar perfil"
            icon={<Icon name="edit" size={18} />}
            onPress={() => router.push('/editar-perfil')}
          />
          {profile && (
            <Button
              variant="secondary"
              label="Minhas avaliações"
              icon={<Icon name="thumbUp" size={18} />}
              onPress={() => router.push({ pathname: '/usuario/[id]', params: { id: profile.id } })}
            />
          )}
          <Button
            variant="secondary"
            label="Sair"
            icon={<Icon name="logout" size={18} />}
            onPress={async () => {
              // Desliga o push deste aparelho antes de sair, para não receber avisos da conta.
              await unregisterPush();
              await supabase.auth.signOut();
            }}
          />
          <Button variant="ghost" label="Política de privacidade" onPress={() => void Linking.openURL(PRIVACY_POLICY_URL)} />
          <Button
            variant="ghost"
            label="Fale com a gente"
            onPress={() => void Linking.openURL(`mailto:${SUPPORT_EMAIL}?subject=TrocaíTcg`)}
          />
          <Button
            variant="ghost"
            label="Excluir conta"
            icon={<Icon name="trash" size={18} color={colors.textMuted} />}
            loading={deleteAccount.isPending}
            onPress={confirmDelete}
          />
          {deleteAccount.error && (
            <Text style={styles.error}>Não deu para excluir a conta: {deleteAccount.error.message}</Text>
          )}
        </Animated.View>
        <Muted style={{ textAlign: 'center' }}>
          TrocaíTcg é feito pela {COMPANY_NAME}. É um app de fãs, sem vínculo com Nintendo, Creatures, GAME FREAK ou The
          Pokémon Company.
        </Muted>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  error: { fontFamily: fonts.body, fontSize: 13, color: colors.danger, textAlign: 'center' },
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
