import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, {
  FadeIn,
  FadeInDown,
  FadeInLeft,
  FadeInRight,
  LinearTransition,
  useAnimatedStyle,
  withDelay,
  withSpring,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BackBar } from '../../components/BackBar';
import { CardThumb } from '../../components/CardThumb';
import { Confetti } from '../../components/Confetti';
import { Icon } from '../../components/Icon';
import { PressableScale } from '../../components/PressableScale';
import { Button, Muted } from '../../components/ui';
import { SafetySheet } from '../../components/SafetySheet';
import {
  keys,
  messagesQuery,
  myBlocksQuery,
  tradeQuery,
  useSendMessage,
  useUnblockUser,
  useUpdateTradeStatus,
} from '../../lib/api';
import { useUserId } from '../../lib/auth';
import { DURATION, SPRING, snappy } from '../../lib/motion';
import { registerForPush, setActiveTrade } from '../../lib/notifications';
import { supabase } from '../../lib/supabase';
import type { Message, TradeStatus } from '../../lib/types';
import { colors, fonts, radius } from '../../theme';

const STEPS: { status: TradeStatus; label: string }[] = [
  { status: 'proposed', label: 'Enviada' },
  { status: 'accepted', label: 'Aceita' },
  { status: 'scheduled', label: 'Encontro' },
  { status: 'completed', label: 'Concluída' },
];

export default function TradeChat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useUserId();
  const qc = useQueryClient();
  const tradeData = useQuery(tradeQuery(id));
  const messages = useQuery(messagesQuery(id));
  const send = useSendMessage(id);
  const update = useUpdateTradeStatus(id);
  const [draft, setDraft] = useState('');
  const [place, setPlace] = useState('');
  const [askingPlace, setAskingPlace] = useState(false);
  const [safetyOpen, setSafetyOpen] = useState(false);
  const blocks = useQuery(myBlocksQuery());
  const unblock = useUnblockUser();
  const listRef = useRef<FlatList<Message>>(null);

  // Com a conversa aberta, notificações dela não viram banner; e é um bom momento para pedir permissão.
  useEffect(() => {
    setActiveTrade(id);
    void registerForPush({ ask: true });
    return () => setActiveTrade(null);
  }, [id]);

  // Realtime: mensagens novas e mudanças de status chegam sozinhas.
  useEffect(() => {
    const channel = supabase
      .channel(`trade-${id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `trade_id=eq.${id}` }, (payload) => {
        const msg = payload.new as Message;
        qc.setQueryData<Message[]>(keys.messages(id), (old = []) =>
          old.some((m) => m.id === msg.id) ? old : [...old.filter((m) => !(m.id.startsWith('temp-') && m.body === msg.body && m.sender_id === msg.sender_id)), msg],
        );
        if (msg.sender_id && msg.sender_id !== me) Haptics.selectionAsync().catch(() => {});
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'trades', filter: `id=eq.${id}` }, () => {
        qc.invalidateQueries({ queryKey: keys.trade(id) });
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [id, me, qc]);

  const trade = tradeData.data?.trade;
  const items = tradeData.data?.items ?? [];
  const other = trade ? (trade.proposer_id === me ? trade.receiver : trade.proposer) : null;
  const stage = trade ? STEPS.findIndex((s) => s.status === trade.status) : -1;
  const iBlocked = !!other && (blocks.data ?? []).includes(other.id);

  function changeStatus(status: TradeStatus, meeting_place?: string) {
    update.mutate(
      { status, meeting_place },
      {
        onSuccess: () => {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          setAskingPlace(false);
        },
        onError: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {}),
      },
    );
  }

  function submit() {
    const body = draft.trim();
    if (!body) return;
    setDraft('');
    send.reset();
    // Se o envio falhar, devolve o texto ao campo para não perder a mensagem.
    send.mutate(body, { onError: () => setDraft((current) => current || body) });
  }

  const iReceive = items.filter((i) => i.to_user === me);
  const iGive = items.filter((i) => i.from_user === me);

  return (
    <SafeAreaView style={styles.screen}>
      <BackBar
        title={other?.display_name ?? 'Troca'}
        subtitle={trade ? `Troca ${iReceive.length} × ${iGive.length}${other?.neighborhood ? ` · ${other.neighborhood}` : ''}` : undefined}
        right={
          other ? (
            <PressableScale accessibilityLabel={`Bloquear ou denunciar ${other.display_name}`} onPress={() => setSafetyOpen(true)} style={styles.more}>
              <Icon name="more" />
            </PressableScale>
          ) : null
        }
      />

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={8}>
        <FlatList
          ref={listRef}
          data={messages.data ?? []}
          keyExtractor={(m) => m.id}
          contentContainerStyle={{ padding: 20, gap: 10 }}
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
          ListHeaderComponent={
            trade ? (
              <Animated.View entering={snappy(FadeInDown)} style={styles.status}>
                <Text style={styles.statusTitle}>
                  {trade.status === 'cancelled' ? 'Troca cancelada' : 'Status da troca'}
                </Text>
                {trade.status !== 'cancelled' && (
                  <View style={styles.steps}>
                    {STEPS.map((s, i) => (
                      <Step key={s.status} label={s.label} done={i <= stage} index={i} />
                    ))}
                  </View>
                )}
                <View style={styles.items}>
                  {iReceive.length === 0 && <Muted>a combinar</Muted>}
                  {iReceive.map((i) => (
                    <CardThumb key={i.id} card={i.card} width={30} />
                  ))}
                  <Icon name="swap" size={18} color={colors.textMuted} />
                  {iGive.map((i) => (
                    <CardThumb key={i.id} card={i.card} width={30} />
                  ))}
                  {iGive.length === 0 && <Muted>a combinar</Muted>}
                </View>
                {trade.meeting_place ? <Muted>Encontro: {trade.meeting_place}</Muted> : null}
                {update.error && <Text style={styles.error}>Não deu para atualizar a troca: {update.error.message}</Text>}
                <Actions
                  status={trade.status}
                  isReceiver={trade.receiver_id === me}
                  loading={update.isPending}
                  onStatus={changeStatus}
                  onAskPlace={() => setAskingPlace(true)}
                />
                {askingPlace && (
                  <Animated.View entering={FadeInDown.duration(DURATION.quick)} style={{ gap: 8 }}>
                    <TextInput
                      value={place}
                      onChangeText={setPlace}
                      placeholder="Ex.: loja X, sábado 15h"
                      placeholderTextColor={colors.textFaint}
                      accessibilityLabel="Local e horário do encontro"
                      style={styles.placeInput}
                      autoFocus
                    />
                    <Button label="Confirmar encontro" disabled={!place.trim()} onPress={() => changeStatus('scheduled', place.trim())} />
                  </Animated.View>
                )}
              </Animated.View>
            ) : undefined
          }
          renderItem={({ item }) => <Bubble message={item} mine={item.sender_id === me} />}
        />

        {send.error && !iBlocked && <Text style={[styles.error, { paddingHorizontal: 20 }]}>Mensagem não enviada. Toque em enviar para tentar de novo.</Text>}
        {iBlocked && other ? (
          <View style={styles.blocked}>
            <Muted style={{ flex: 1 }}>Você bloqueou {other.display_name}. Vocês não podem trocar mensagens.</Muted>
            <Button
              variant="secondary"
              label="Desbloquear"
              loading={unblock.isPending}
              onPress={() => unblock.mutate(other.id)}
            />
          </View>
        ) : (
        <View style={styles.composer}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            maxLength={1000}
            placeholder="Escreva uma mensagem"
            placeholderTextColor={colors.textFaint}
            accessibilityLabel="Mensagem"
            style={styles.input}
            onSubmitEditing={submit}
            returnKeyType="send"
          />
          <PressableScale accessibilityLabel="Enviar" onPress={submit} style={styles.send} disabled={!draft.trim()}>
            <Icon name="send" size={20} color={colors.receiveInk} strokeWidth={2.4} />
          </PressableScale>
        </View>
        )}
      </KeyboardAvoidingView>

      {trade?.status === 'completed' && <Confetti />}
      {other && (
        <SafetySheet
          visible={safetyOpen}
          user={{ id: other.id, name: other.display_name }}
          tradeId={id}
          onClose={() => setSafetyOpen(false)}
        />
      )}
    </SafeAreaView>
  );
}

function Step({ label, done, index }: { label: string; done: boolean; index: number }) {
  const fill = useAnimatedStyle(() => ({
    width: withDelay(index * 60, withSpring(done ? '100%' : '0%', SPRING)),
  }));
  return (
    <View style={{ flex: 1, gap: 6 }}>
      <View style={styles.stepTrack}>
        <Animated.View style={[styles.stepFill, fill]} />
      </View>
      <Text style={[styles.stepLabel, { color: done ? colors.text : colors.textFaint }]}>{label}</Text>
    </View>
  );
}

function Actions({ status, isReceiver, loading, onStatus, onAskPlace }: {
  status: TradeStatus;
  isReceiver: boolean;
  loading: boolean;
  onStatus: (s: TradeStatus) => void;
  onAskPlace: () => void;
}) {
  if (status === 'proposed' && isReceiver) {
    return (
      <View style={styles.actions}>
        <View style={{ flex: 1 }}>
          <Button variant="secondary" label="Recusar" onPress={() => onStatus('cancelled')} disabled={loading} />
        </View>
        <View style={{ flex: 1 }}>
          <Button label="Aceitar" onPress={() => onStatus('accepted')} loading={loading} />
        </View>
      </View>
    );
  }
  if (status === 'proposed') return <Muted>Aguardando a outra pessoa responder.</Muted>;
  if (status === 'accepted') return <Button label="Marcar encontro" onPress={onAskPlace} />;
  if (status === 'scheduled') return <Button label="Troca feita!" onPress={() => onStatus('completed')} loading={loading} />;
  return null;
}

function Bubble({ message, mine }: { message: Message; mine: boolean }) {
  const system = message.sender_id === null;
  const pending = message.id.startsWith('temp-');
  if (system) {
    return (
      <Animated.View entering={FadeIn.duration(DURATION.base)} layout={LinearTransition.duration(DURATION.base)} style={styles.systemWrap}>
        <Text style={styles.system}>{message.body}</Text>
      </Animated.View>
    );
  }
  return (
    <Animated.View
      entering={snappy(mine ? FadeInRight : FadeInLeft)}
      layout={snappy(LinearTransition)}
      style={{ alignItems: mine ? 'flex-end' : 'flex-start' }}
    >
      <View style={[styles.bubble, mine ? styles.mine : styles.theirs, pending && { opacity: 0.6 }]}>
        <Text style={[styles.bubbleText, { color: mine ? colors.receiveInk : colors.text }]}>{message.body}</Text>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  error: { fontFamily: fonts.body, fontSize: 13, color: colors.danger },
  more: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  blocked: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  status: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 12,
    marginBottom: 8,
  },
  statusTitle: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.text },
  steps: { flexDirection: 'row', gap: 6 },
  stepTrack: { height: 6, borderRadius: 3, backgroundColor: colors.border, overflow: 'hidden' },
  stepFill: { height: 6, borderRadius: 3, backgroundColor: colors.receive },
  stepLabel: { fontFamily: fonts.bodySemi, fontSize: 11 },
  items: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  actions: { flexDirection: 'row', gap: 10 },
  placeInput: {
    minHeight: 46,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceAlt,
    color: colors.text,
    paddingHorizontal: 12,
    fontFamily: fonts.body,
  },
  systemWrap: { alignItems: 'center' },
  system: {
    maxWidth: 300,
    textAlign: 'center',
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSoft,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.borderStrong,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    overflow: 'hidden',
  },
  bubble: { maxWidth: 270, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 18 },
  mine: { backgroundColor: colors.receive, borderBottomRightRadius: 6 },
  theirs: { backgroundColor: '#262A33', borderBottomLeftRadius: 6 },
  bubbleText: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20 },
  composer: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: '#16181D',
  },
  input: {
    flex: 1,
    minHeight: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: 16,
    color: colors.text,
    fontFamily: fonts.body,
    fontSize: 15,
  },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.receive, alignItems: 'center', justifyContent: 'center' },
});
