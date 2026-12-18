import { useQuery } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useMemo, useState } from 'react';
import { Alert, Image, Linking, Platform, ScrollView, Share, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, LinearTransition, ZoomIn, ZoomOut } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CardThumb } from '../../components/CardThumb';
import { CardZoom } from '../../components/CardZoom';
import { Icon } from '../../components/Icon';
import { PressableScale } from '../../components/PressableScale';
import { Segmented } from '../../components/Segmented';
import { Skeleton } from '../../components/Skeleton';
import { Button, Chip, EmptyState, Muted, Title } from '../../components/ui';
import { matchesQuery, myListQuery, photoUrlsQuery, useRemoveFromList, useSetCardPhoto } from '../../lib/api';
import { useMyProfile } from '../../lib/auth';
import { DURATION, snappy, stagger } from '../../lib/motion';
import { formatEur } from '../../lib/format';
import type { ListKind, UserCard } from '../../lib/types';
import { colors, fonts } from '../../theme';

const GAP = 12;
const PADDING = 20;
const PENDING_PHOTO_KEY = 'pending-card-photo';

export default function MinhaLista() {
  const [kind, setKind] = useState<ListKind>('have');
  const have = useQuery(myListQuery('have'));
  const want = useQuery(myListQuery('want'));
  const current = kind === 'have' ? have : want;
  const remove = useRemoveFromList(kind);
  const { width } = useWindowDimensions();
  const cardWidth = (width - PADDING * 2 - GAP * 2) / 3;
  const [zoomed, setZoomed] = useState<UserCard | null>(null);
  const profile = useMyProfile().data;
  const setPhoto = useSetCardPhoto(kind);
  const zoomedPhoto = useQuery(photoUrlsQuery(zoomed?.photo_path ? [zoomed.photo_path] : [])).data;

  // Progresso da caçada: quantas cartas da procura têm alguém na cidade.
  const cityMatches = useQuery(matchesQuery('city')).data;
  const available = useMemo(() => {
    const ids = new Set((cityMatches ?? []).flatMap((m) => m.get_cards.map((c) => c.id)));
    return (want.data ?? []).filter((w) => ids.has(w.card_id)).length;
  }, [cityMatches, want.data]);

  // Foto tirada antes de o Android encerrar o app: envia agora para a carta guardada.
  const listsReady = have.isSuccess && want.isSuccess;
  const savePhoto = setPhoto.mutate;
  useEffect(() => {
    if (Platform.OS !== 'android' || !listsReady) return;
    let cancelled = false;
    void (async () => {
      const id = await AsyncStorage.getItem(PENDING_PHOTO_KEY).catch(() => null);
      if (!id) return;
      await AsyncStorage.removeItem(PENDING_PHOTO_KEY).catch(() => {});
      const pending = await ImagePicker.getPendingResultAsync().catch(() => null);
      const asset = pending && 'canceled' in pending && !pending.canceled ? pending.assets[0] : null;
      const item = [...(have.data ?? []), ...(want.data ?? [])].find((c) => c.id === id);
      if (cancelled || !asset || !item) return;
      savePhoto(
        { item, uri: asset.uri, mimeType: asset.mimeType },
        { onError: (e) => Alert.alert('Não deu para enviar a foto', e.message) },
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [listsReady, have.data, want.data, savePhoto]);

  async function pickPhoto(item: UserCard, source: 'camera' | 'library') {
    // Fecha a carta ampliada e espera o modal sumir: no iOS, abrir o seletor do sistema
    // enquanto um modal ainda está fechando falha em silêncio.
    setZoomed(null);
    await new Promise((resolve) => setTimeout(resolve, 450));

    // Galeria não precisa de permissão (o seletor do sistema já é privado); só a câmera.
    if (source === 'camera') {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Câmera bloqueada', 'Libere a câmera nos Ajustes para fotografar a carta, ou escolha uma foto da galeria.', [
          { text: 'Agora não', style: 'cancel' },
          { text: 'Abrir Ajustes', onPress: () => void Linking.openSettings() },
        ]);
        return;
      }
    }
    const options: ImagePicker.ImagePickerOptions = {
      mediaTypes: ['images'],
      quality: 0.6,
      allowsEditing: true,
      aspect: [5, 7], // só o Android respeita; no iOS o corte é livre
      // iPhone salva em HEIC; "compatible" entrega JPEG, que é o que o Storage aceita.
      preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
    };
    // Android pode encerrar o app enquanto a câmera/galeria está aberta (pouca memória).
    // Guarda a carta para enviar a foto quando o app reabrir (ver efeito acima).
    if (Platform.OS === 'android') await AsyncStorage.setItem(PENDING_PHOTO_KEY, item.id).catch(() => {});
    const result = source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    if (Platform.OS === 'android') AsyncStorage.removeItem(PENDING_PHOTO_KEY).catch(() => {});
    const asset = result.canceled ? null : result.assets[0];
    if (!asset) return;
    setPhoto.mutate(
      { item, uri: asset.uri, mimeType: asset.mimeType },
      {
        onSuccess: () => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success),
        onError: (e) => Alert.alert('Não deu para enviar a foto', e.message),
      },
    );
  }

  function photoMenu(item: UserCard) {
    const buttons: { text: string; style?: 'cancel' | 'destructive'; onPress?: () => void }[] = [
      { text: 'Tirar foto', onPress: () => void pickPhoto(item, 'camera') },
      { text: 'Escolher da galeria', onPress: () => void pickPhoto(item, 'library') },
    ];
    if (item.photo_path) {
      buttons.push({
        text: 'Remover foto',
        style: 'destructive',
        onPress: () => {
          setZoomed(null);
          setPhoto.mutate({ item, uri: null }, { onError: (e) => Alert.alert('Não deu para remover', e.message) });
        },
      });
    }
    // O Android mostra no máximo 3 botões e descarta o resto. Com 3 ações, o "Cancelar" sairia
    // e o alerta não fecharia: lá ele fecha tocando fora ou no voltar (cancelable).
    if (Platform.OS !== 'android' || buttons.length < 3) buttons.push({ text: 'Cancelar', style: 'cancel' });
    Alert.alert('Foto da sua carta', 'Uma foto da carta real mostra o estado dela para quem quer trocar com você.', buttons, {
      cancelable: true,
    });
  }

  async function shareList() {
    const line = (c: UserCard) =>
      `• ${c.card.name} (${c.card.set_name})${c.kind === 'have' && c.quantity > 1 ? ` ×${c.quantity}` : ''} · ${c.condition}${c.kind === 'want' ? '+' : ''} · ${c.language}`;
    const haveList = have.data ?? [];
    const wantList = want.data ?? [];
    const parts = [
      `Minhas trocas de Pokémon TCG${profile?.city ? ` em ${profile.city}` : ''}${profile?.store ? ` (jogo na ${profile.store})` : ''}`,
      haveList.length ? `\nTENHO REPETIDAS:\n${haveList.map(line).join('\n')}` : '',
      wantList.length ? `\nPROCURO:\n${wantList.map(line).join('\n')}` : '',
      '\nMe chama no TrocaíTcg para trocar!',
    ];
    try {
      await Share.share({ message: parts.filter(Boolean).join('\n') });
    } catch {
      // A pessoa fechou o menu ou o sistema não tem para onde compartilhar.
    }
  }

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
        <View style={styles.titleRow}>
          <Title>Minha lista</Title>
          {(have.data?.length ?? 0) + (want.data?.length ?? 0) > 0 && (
            <PressableScale accessibilityRole="button" accessibilityLabel="Compartilhar minha lista" onPress={() => void shareList()} style={styles.shareBtn}>
              <Icon name="share" size={20} />
            </PressableScale>
          )}
        </View>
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
          {kind === 'want' && (want.data?.length ?? 0) > 0 && cityMatches && (
            <View style={styles.progress}>
              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${Math.round((available / (want.data?.length || 1)) * 100)}%` }]} />
              </View>
              <Text style={styles.progressText}>
                {available} de {want.data?.length} têm alguém em {profile?.city ?? 'sua cidade'}
              </Text>
            </View>
          )}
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
                    {item.photo_path ? (
                      <View style={styles.hasPhoto} accessibilityLabel="Tem foto">
                        <Icon name="camera" size={12} color={colors.text} />
                      </View>
                    ) : null}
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
          <View style={{ alignItems: 'center', gap: 10 }}>
            <View style={styles.tags}>
              {zoomed.kind === 'have' && <Chip label={`×${zoomed.quantity}`} />}
              <Chip label={zoomed.kind === 'want' ? `${zoomed.condition}+` : zoomed.condition} />
              <Chip label={zoomed.language} />
              {typeof zoomed.card.price_eur === 'number' && <Chip label={`≈ ${formatEur(zoomed.card.price_eur)}`} />}
            </View>
            {zoomed.kind === 'have' && (
              <View style={styles.photoRow}>
                {zoomed.photo_path && zoomedPhoto?.[zoomed.photo_path] ? (
                  <Image source={{ uri: zoomedPhoto[zoomed.photo_path] }} style={styles.photoThumb} accessibilityLabel="Sua foto da carta" />
                ) : null}
                <PressableScale accessibilityRole="button" onPress={() => photoMenu(zoomed)} style={styles.photoBtn}>
                  <Icon name="camera" size={18} color={colors.receive} />
                  <Text style={styles.photoBtnText}>
                    {setPhoto.isPending ? 'Enviando…' : zoomed.photo_path ? 'Trocar foto' : 'Adicionar foto da carta'}
                  </Text>
                </PressableScale>
              </View>
            )}
          </View>
        )}
      </CardZoom>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: PADDING, paddingTop: 16, paddingBottom: 14, gap: 14 },
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  shareBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  progress: { gap: 6 },
  progressTrack: { height: 6, borderRadius: 3, backgroundColor: colors.border, overflow: 'hidden' },
  progressFill: { height: 6, borderRadius: 3, backgroundColor: colors.receive },
  progressText: { fontFamily: fonts.bodySemi, fontSize: 12, color: colors.textSoft },
  hasPhoto: { position: 'absolute', top: 6, left: 6, backgroundColor: colors.bg, borderRadius: 99, padding: 4 },
  photoRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  photoThumb: { width: 44, height: 60, borderRadius: 6 },
  photoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: '#2E4A3C',
    backgroundColor: colors.surface,
  },
  photoBtnText: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.receive },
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
