import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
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
  myReviewQuery,
  tradeQuery,
  useReviewTrade,
  useSendMessage,
  useUnblockUser,
  useUpdateTradeStatus,
} from '../../lib/api';
import { TAG_LABELS } from '../../components/RepBadge';
import { dayLabel, nextDays } from '../../lib/format';
import { useUserId } from '../../lib/auth';
import { DURATION, SPRING, snappy } from '../../lib/motion';
import { registerForPush, setActiveTrade, syncMeetingReminders } from '../../lib/notifications';
import { supabase } from '../../lib/supabase';
import type { Message, ReviewTag, TradeStatus } from '../../lib/types';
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
  const isResponder = !!trade && me === (trade.responder_id ?? trade.receiver_id);
  // Hora de abertura da tela: suficiente para saber se o encontro já passou.
  const [openedAt] = useState(() => Date.now());
  const meetingPassed = !!trade?.meeting_at && new Date(trade.meeting_at).getTime() < openedAt;

  // Lembrete local 1 h antes do encontro (e cancela se a troca mudar).
  useEffect(() => {
    if (trade) void syncMeetingReminders([trade], me);
  }, [trade, me]);

  function changeStatus(status: TradeStatus, meeting?: { place: string; at: string | null }) {
    update.mutate(
      { status, ...(meeting ? { meeting_place: meeting.place, meeting_at: meeting.at } : {}) },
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
                {other && trade.status !== 'completed' && (
                  <PressableScale
                    accessibilityRole="button"
                    onPress={() => router.push({ pathname: '/usuario/[id]', params: { id: other.id } })}
                    style={styles.reviewsLink}
                  >
                    <Text style={styles.reviewsLinkText}>Ver avaliações de {other.display_name.split(' ')[0]} ›</Text>
                  </PressableScale>
                )}
                {trade.meeting_place || trade.meeting_at ? (
                  <Muted>
                    Encontro: {[trade.meeting_place, trade.meeting_at ? formatMeeting(trade.meeting_at) : null].filter(Boolean).join(' · ')}
                  </Muted>
                ) : null}
                {trade.status === 'scheduled' && meetingPassed && (
                  <Text style={styles.passed}>O horário do encontro já passou. A troca rolou?</Text>
                )}
                {update.error && <Text style={styles.error}>Não deu para atualizar a troca: {update.error.message}</Text>}
                <Actions
                  status={trade.status}
                  isResponder={isResponder}
                  meetingPassed={meetingPassed}
                  loading={update.isPending}
                  onStatus={changeStatus}
                  onAskPlace={() => setAskingPlace(true)}
                  onCounter={() => router.push({ pathname: '/contraproposta/[id]', params: { id } })}
                />
                {askingPlace && (
                  <MeetingForm
                    loading={update.isPending}
                    onConfirm={(place, at) => changeStatus('scheduled', { place, at })}
                  />
                )}
                {trade.status === 'completed' && other && <ReviewCard tradeId={id} name={other.display_name} />}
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

function Actions({ status, isResponder, meetingPassed, loading, onStatus, onAskPlace, onCounter }: {
  status: TradeStatus;
  isResponder: boolean;
  meetingPassed: boolean;
  loading: boolean;
  onStatus: (s: TradeStatus) => void;
  onAskPlace: () => void;
  onCounter: () => void;
}) {
  if (status === 'proposed' && isResponder) {
    return (
      <View style={{ gap: 10 }}>
        <View style={styles.actions}>
          <View style={{ flex: 1 }}>
            <Button variant="secondary" label="Recusar" onPress={() => onStatus('cancelled')} disabled={loading} />
          </View>
          <View style={{ flex: 1 }}>
            <Button label="Aceitar" onPress={() => onStatus('accepted')} loading={loading} />
          </View>
        </View>
        <Button variant="ghost" label="Mudar as cartas (contraproposta)" onPress={onCounter} disabled={loading} />
      </View>
    );
  }
  if (status === 'proposed') return <Muted>Aguardando a outra pessoa responder.</Muted>;
  if (status === 'accepted') return <Button label="Marcar encontro" onPress={onAskPlace} />;
  if (status === 'scheduled') {
    return (
      <View style={{ gap: 10 }}>
        <Button label="Troca feita!" onPress={() => onStatus('completed')} loading={loading} />
        {meetingPassed && (
          <Button variant="secondary" label="Não rolou (cancelar troca)" onPress={() => onStatus('cancelled')} disabled={loading} />
        )}
      </View>
    );
  }
  return null;
}

/** "sáb., 20/12 às 15:00" no fuso do aparelho. */
function formatMeeting(iso: string) {
  const d = new Date(iso);
  const time = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return `${dayLabel(d)} às ${time}`;
}

const TIMES = Array.from({ length: 27 }, (_, i) => {
  const minutes = 8 * 60 + i * 30; // 08:00 até 21:00
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
});

/** Local + dia + horário. O horário vira o lembrete de 1 h antes. */
function MeetingForm({ loading, onConfirm }: { loading: boolean; onConfirm: (place: string, at: string | null) => void }) {
  const days = useMemo(() => nextDays(14), []);
  const [place, setPlace] = useState('');
  const [day, setDay] = useState(0);
  const [time, setTime] = useState<string | null>(null);
  const [now] = useState(() => new Date());

  function confirm() {
    let at: string | null = null;
    if (time) {
      const d = new Date(days[day]);
      const [h, m] = time.split(':').map(Number);
      d.setHours(h, m, 0, 0);
      at = d.toISOString();
    }
    onConfirm(place.trim(), at);
  }

  return (
    <Animated.View entering={FadeInDown.duration(DURATION.quick)} style={{ gap: 10 }}>
      <TextInput
        value={place}
        onChangeText={setPlace}
        placeholder="Onde? Ex.: Loja X, praça de alimentação"
        placeholderTextColor={colors.textFaint}
        accessibilityLabel="Local do encontro"
        style={styles.placeInput}
        maxLength={120}
        autoFocus
      />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }} keyboardShouldPersistTaps="handled">
        {days.map((d, i) => (
          <Pill key={d.toISOString()} label={dayLabel(d)} active={i === day} onPress={() => setDay(i)} />
        ))}
      </ScrollView>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }} keyboardShouldPersistTaps="handled">
        {TIMES.filter((t) => {
          if (day !== 0) return true;
          const [h, m] = t.split(':').map(Number);
          return h * 60 + m > now.getHours() * 60 + now.getMinutes();
        }).map((t) => (
          <Pill key={t} label={t} active={t === time} onPress={() => setTime(t === time ? null : t)} />
        ))}
      </ScrollView>
      <Muted>{time ? 'Vou te lembrar 1 hora antes.' : 'Escolha um horário para receber um lembrete (opcional).'}</Muted>
      <Button label="Confirmar encontro" disabled={!place.trim()} loading={loading} onPress={confirm} />
    </Animated.View>
  );
}

function Pill({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <PressableScale
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      style={[styles.pill, active && styles.pillActive]}
    >
      <Text style={[styles.pillText, active && { color: colors.bg }]}>{label}</Text>
    </PressableScale>
  );
}

const REVIEW_TAGS = Object.keys(TAG_LABELS) as ReviewTag[];

/** Depois de concluída: 👍/👎 e etiquetas. Vira a reputação que os outros veem. */
function ReviewCard({ tradeId, name }: { tradeId: string; name: string }) {
  const existing = useQuery(myReviewQuery(tradeId));
  const review = useReviewTrade(tradeId);
  const [positive, setPositive] = useState<boolean | null>(null);
  const [tags, setTags] = useState<ReviewTag[]>([]);
  const [editing, setEditing] = useState(false);
  const firstName = name.split(' ')[0];

  if (existing.isLoading) return null;
  if (existing.data && !editing) {
    return (
      <View style={styles.review}>
        <Text style={styles.reviewTitle}>Você avaliou {firstName} {existing.data.positive ? '👍' : '👎'}</Text>
        <Button
          variant="ghost"
          label="Mudar avaliação"
          onPress={() => {
            setPositive(existing.data?.positive ?? null);
            setTags(existing.data?.tags ?? []);
            setEditing(true);
          }}
        />
      </View>
    );
  }
  return (
    <Animated.View entering={FadeInDown.duration(DURATION.base)} style={styles.review}>
      <Text style={styles.reviewTitle}>Como foi trocar com {firstName}?</Text>
      <View style={styles.actions}>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="Foi bem"
          accessibilityState={{ selected: positive === true }}
          onPress={() => setPositive(true)}
          style={[styles.thumb, positive === true && { borderColor: colors.receive, backgroundColor: '#1E2A24' }]}
        >
          <Icon name="thumbUp" color={positive === true ? colors.receive : colors.textSoft} />
          <Text style={styles.thumbText}>Foi bem</Text>
        </PressableScale>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="Teve problema"
          accessibilityState={{ selected: positive === false }}
          onPress={() => {
            setPositive(false);
            setTags([]);
          }}
          style={[styles.thumb, positive === false && { borderColor: colors.danger, backgroundColor: '#2A1E1E' }]}
        >
          <Icon name="thumbDown" color={positive === false ? colors.danger : colors.textSoft} />
          <Text style={styles.thumbText}>Teve problema</Text>
        </PressableScale>
      </View>
      {positive === true && (
        <View style={styles.tagRow}>
          {REVIEW_TAGS.map((t) => (
            <Pill
              key={t}
              label={TAG_LABELS[t]}
              active={tags.includes(t)}
              onPress={() => setTags((cur) => (cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t]))}
            />
          ))}
        </View>
      )}
      {positive === false && (
        <Muted>Se foi algo grave (golpe, ofensa), use também “Denunciar” no menu ⋯ lá em cima.</Muted>
      )}
      {review.error && <Text style={styles.error}>Não deu para salvar: {review.error.message}</Text>}
      <Button
        label="Enviar avaliação"
        disabled={positive === null}
        loading={review.isPending}
        onPress={() =>
          positive !== null &&
          review.mutate(
            { positive, tags },
            {
              onSuccess: () => {
                void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                setEditing(false);
              },
            },
          )
        }
      />
    </Animated.View>
  );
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
  reviewsLink: { alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center' },
  reviewsLinkText: { fontFamily: fonts.bodySemi, fontSize: 13, color: colors.receive },
  passed: { fontFamily: fonts.bodySemi, fontSize: 13, color: colors.give },
  pill: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    justifyContent: 'center',
  },
  pillActive: { backgroundColor: colors.text, borderColor: colors.text },
  pillText: { fontFamily: fonts.bodySemi, fontSize: 13, color: colors.textSoft },
  review: { gap: 10, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.border },
  reviewTitle: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.text },
  thumb: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  thumbText: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.text },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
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
