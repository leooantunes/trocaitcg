import { useQuery } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, LinearTransition, ZoomIn, ZoomOut } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CardThumb } from '../../components/CardThumb';
import { CardZoom } from '../../components/CardZoom';
import { Icon } from '../../components/Icon';
import { PressableScale } from '../../components/PressableScale';
import { Segmented } from '../../components/Segmented';
import { Skeleton } from '../../components/Skeleton';
import { Button, Chip, EmptyState, Muted, Title } from '../../components/ui';
import { myListQuery, useRemoveFromList } from '../../lib/api';
import { DURATION, snappy, stagger } from '../../lib/motion';
import type { ListKind, UserCard } from '../../lib/types';
import { colors, fonts } from '../../theme';

const GAP = 12;
const PADDING = 20;

export default function MinhaLista() {
  const [kind, setKind] = useState<ListKind>('have');
  const have = useQuery(myListQuery('have'));
  const want = useQuery(myListQuery('want'));
  const current = kind === 'have' ? have : want;
  const remove = useRemoveFromList(kind);
  const { width } = useWindowDimensions();
  const cardWidth = (width - PADDING * 2 - GAP * 2) / 3;
  const [zoomed, setZoomed] = useState<UserCard | null>(null);

  function confirmRemove(item: UserCard) {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    Alert.alert('Remover carta', `Tirar ${item.card.name} da lista?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Remover',
        style: 'destructive',
        // A carta volta sozinha à lista se der erro; avisa para não parecer que sumiu e voltou sem motivo.
        onPress: () =>
          remove.mutate(item.id, {
            onError: () => Alert.alert('Não deu para remover', 'Confira sua conexão e tente de novo.'),
          }),
      },
    ]);
  }

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={styles.header}>
        <Title>Minha lista</Title>
        <Segmented
          value={kind}
          onChange={setKind}
          options={[
            { value: 'have', label: `Tenho repetidas · ${have.data?.length ?? 0}` },
            { value: 'want', label: `Procuro · ${want.data?.length ?? 0}` },
          ]}
        />
        <Animated.View key={kind} entering={FadeIn.duration(DURATION.quick)}>
          <Muted>
            {kind === 'have'
              ? 'Cartas que você topa trocar. Toque para ampliar, segure para remover.'
              : 'Cartas que você procura, com a condição e o idioma que aceita. Toque para ampliar.'}
          </Muted>
        </Animated.View>
      </View>

      <ScrollView contentContainerStyle={{ paddingHorizontal: PADDING, paddingBottom: 120 }}>
        {current.isLoading ? (
          <View style={styles.grid}>
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} width={cardWidth} height={cardWidth * 1.4} radius={10} />
            ))}
          </View>
        ) : current.data?.length ? (
          <Animated.View key={kind} style={styles.grid} layout={snappy(LinearTransition)}>
            {current.data.map((item, i) => (
              <Animated.View
                key={item.id}
                entering={snappy(ZoomIn.delay(stagger(i, 25)))}
                exiting={ZoomOut.duration(DURATION.quick)}
                layout={snappy(LinearTransition)}
                style={{ width: cardWidth }}
              >
                <PressableScale
                  onPress={() => setZoomed(item)}
                  onLongPress={() => confirmRemove(item)}
                  accessibilityLabel={`${item.card.name}. Toque para ampliar, segure para remover`}
                  style={{ gap: 6 }}
                >
                  <View>
                    <CardThumb card={item.card} width={cardWidth} />
                    <View style={styles.qty}>
                      <Text style={styles.qtyText}>{kind === 'have' ? `×${item.quantity}` : 'quero'}</Text>
                    </View>
                  </View>
                  <Text style={styles.cardName} numberOfLines={2}>
                    {item.card.name}
                  </Text>
                  <View style={styles.tags}>
                    <Chip label={kind === 'want' ? `${item.condition}+` : item.condition} />
                    <Chip label={item.language} />
                  </View>
                </PressableScale>
              </Animated.View>
            ))}
          </Animated.View>
        ) : current.isError ? (
          <EmptyState
            title="Não consegui carregar sua lista"
            text="Confira sua conexão e tente de novo."
            action={<Button label="Tentar de novo" variant="secondary" onPress={() => void current.refetch()} />}
          />
        ) : (
          <EmptyState
            title={kind === 'have' ? 'Nenhuma repetida ainda' : 'Sua lista de procura está vazia'}
            text={
              kind === 'have'
                ? 'Adicione as cartas que você tem sobrando. Elas viram moeda de troca.'
                : 'Diga o que você está caçando e eu procuro quem tem perto de você.'
            }
          />
        )}
      </ScrollView>

      <View style={styles.cta}>
        <Button
          label={kind === 'have' ? 'Adicionar repetida' : 'Adicionar à procura'}
          icon={<Icon name="plus" color={colors.receiveInk} strokeWidth={2.4} />}
          onPress={() => router.push({ pathname: '/adicionar', params: { kind } })}
        />
      </View>

      <CardZoom card={zoomed?.card ?? null} onClose={() => setZoomed(null)}>
        {zoomed && (
          <View style={styles.tags}>
            {zoomed.kind === 'have' && <Chip label={`×${zoomed.quantity}`} />}
            <Chip label={zoomed.kind === 'want' ? `${zoomed.condition}+` : zoomed.condition} />
            <Chip label={zoomed.language} />
          </View>
        )}
      </CardZoom>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: PADDING, paddingTop: 16, paddingBottom: 14, gap: 14 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP },
  qty: {
    position: 'absolute',
    top: 6,
    right: 6,
    backgroundColor: colors.bg,
    borderRadius: 99,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  qtyText: { fontFamily: fonts.bodyBold, fontSize: 11, color: colors.text },
  cardName: { fontFamily: fonts.bodySemi, fontSize: 13, color: colors.text, lineHeight: 17 },
  tags: { flexDirection: 'row', gap: 4, flexWrap: 'wrap' },
  cta: { position: 'absolute', left: PADDING, right: PADDING, bottom: 16 },
});
