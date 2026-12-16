import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BackBar } from '../components/BackBar';
import { Icon } from '../components/Icon';
import { PressableScale } from '../components/PressableScale';
import { SafetySheet } from '../components/SafetySheet';
import { StoreSuggestions } from '../components/StoreSuggestions';
import { Button, EmptyState, Field, Muted } from '../components/ui';
import { agendaQuery, keys, matchesQuery, useCancelVisit, usePlanVisit } from '../lib/api';
import { useMyProfile, useUserId } from '../lib/auth';
import { dayLabel, isoDate, nextDays, parseIsoDate } from '../lib/format';
import { DURATION, snappy, stagger } from '../lib/motion';
import type { StoreVisit } from '../lib/types';
import { colors, fonts, radius } from '../theme';

/**
 * Agenda das lojas: cada pessoa diz em qual loja vai estar e quando. Quem tem match com
 * você aparece destacado, para combinar a troca no mesmo dia.
 */
export default function Lojas() {
  const me = useUserId();
  const profile = useMyProfile().data;
  const agenda = useQuery(agendaQuery());
  const matches = useQuery(matchesQuery('city')).data;
  const matchIds = useMemo(() => new Set((matches ?? []).map((m) => m.user_id)), [matches]);
  const [planning, setPlanning] = useState(false);

  const groups = useMemo(() => {
    const out: { date: string; visits: StoreVisit[] }[] = [];
    for (const v of agenda.data ?? []) {
      const last = out[out.length - 1];
      if (last?.date === v.visit_date) last.visits.push(v);
      else out.push({ date: v.visit_date, visits: [v] });
    }
    return out;
  }, [agenda.data]);

  return (
    <SafeAreaView style={styles.screen}>
      <BackBar title="Agenda das lojas" subtitle={profile?.city} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Muted>Veja quem vai estar em cada loja nos próximos dias e marque quando você vai. Só aparece para quem é da sua cidade.</Muted>

          {planning ? (
            <PlanForm defaultStore={profile?.store ?? ''} city={profile?.city ?? ''} onDone={() => setPlanning(false)} />
          ) : (
            <Button label="Vou a uma loja" onPress={() => setPlanning(true)} />
          )}

          {agenda.isError ? (
            <EmptyState
              title="Não consegui carregar a agenda"
              text="Confira sua conexão e tente de novo."
              action={<Button variant="secondary" label="Tentar de novo" onPress={() => void agenda.refetch()} />}
            />
          ) : !agenda.isLoading && groups.length === 0 ? (
            <EmptyState
              title="Ninguém marcou ainda"
              text="Seja a primeira pessoa: diga em qual loja vai estar e quem tiver match com você fica sabendo."
            />
          ) : (
            groups.map((g, gi) => (
              <Animated.View key={g.date} entering={snappy(FadeInDown.delay(stagger(gi, 40, 60)))} style={{ gap: 8 }}>
                <Text style={styles.day}>{dayLabel(parseIsoDate(g.date))}</Text>
                {g.visits.map((v) => (
                  <VisitRow key={v.id} visit={v} mine={v.user_id === me} isMatch={matchIds.has(v.user_id)} />
                ))}
              </Animated.View>
            ))
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function VisitRow({ visit, mine, isMatch }: { visit: StoreVisit; mine: boolean; isMatch: boolean }) {
  const cancel = useCancelVisit();
  const qc = useQueryClient();
  const [safetyOpen, setSafetyOpen] = useState(false);
  const body = (
    <View style={[styles.row, isMatch && styles.rowMatch]}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.store}>{visit.store}</Text>
        <Text style={styles.who}>
          {mine ? 'Você' : visit.display_name}
          {isMatch ? ' · tem match com você' : ''}
        </Text>
        {visit.note ? <Muted>{visit.note}</Muted> : null}
      </View>
      {mine ? (
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={`Cancelar ida à ${visit.store}`}
          disabled={cancel.isPending}
          onPress={() =>
            Alert.alert('Cancelar ida?', `Tirar ${visit.store} da agenda?`, [
              { text: 'Manter', style: 'cancel' },
              {
                text: 'Cancelar ida',
                style: 'destructive',
                onPress: () =>
                  cancel.mutate(visit.id, {
                    onError: () => Alert.alert('Não deu para cancelar', 'Confira sua conexão e tente de novo.'),
                  }),
              },
            ])
          }
          style={styles.cancel}
        >
          <Text style={styles.cancelText}>Cancelar</Text>
        </PressableScale>
      ) : (
        <>
          {isMatch ? <Text style={styles.cta}>Ver match ›</Text> : null}
          {/* Exigência 1.2 da App Store: o recado é texto de outra pessoa, então dá para denunciar/bloquear. */}
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={`Bloquear ou denunciar ${visit.display_name}`}
            onPress={() => setSafetyOpen(true)}
            style={styles.more}
          >
            <Icon name="more" size={20} color={colors.textMuted} />
          </PressableScale>
        </>
      )}
    </View>
  );
  const sheet = mine ? null : (
    <SafetySheet
      visible={safetyOpen}
      user={{ id: visit.user_id, name: visit.display_name }}
      onClose={() => setSafetyOpen(false)}
      onDone={() => qc.invalidateQueries({ queryKey: keys.agenda })}
    />
  );
  if (!isMatch || mine) {
    return (
      <>
        {body}
        {sheet}
      </>
    );
  }
  return (
    <>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={`${visit.display_name} vai à ${visit.store}. Ver match`}
        onPress={() => router.push({ pathname: '/match/[userId]', params: { userId: visit.user_id } })}
      >
        {body}
      </PressableScale>
      {sheet}
    </>
  );
}

function PlanForm({ defaultStore, city, onDone }: { defaultStore: string; city: string; onDone: () => void }) {
  const days = useMemo(() => nextDays(14), []);
  const [store, setStore] = useState(defaultStore);
  const [date, setDate] = useState(isoDate(days[0]));
  const [note, setNote] = useState('');
  const plan = usePlanVisit();

  return (
    <Animated.View entering={FadeInDown.duration(DURATION.base)} style={styles.form}>
      <Field label="Loja" value={store} onChangeText={setStore} placeholder="Nome da loja" maxLength={60} />
      <StoreSuggestions city={city} value={store} onPick={setStore} />
      <Text style={styles.label}>Dia</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {days.map((d) => {
          const value = isoDate(d);
          const active = value === date;
          return (
            <PressableScale
              key={value}
              onPress={() => setDate(value)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              style={[styles.dayChip, active && styles.dayChipActive]}
            >
              <Text style={[styles.dayChipText, active && { color: colors.bg }]}>{dayLabel(d)}</Text>
            </PressableScale>
          );
        })}
      </ScrollView>
      <Field
        label="Recado (opcional)"
        value={note}
        onChangeText={setNote}
        placeholder="Ex.: à tarde, levo meu fichário"
        maxLength={120}
      />
      {plan.error && <Text style={styles.error}>{plan.error.message}</Text>}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Button variant="secondary" label="Fechar" onPress={onDone} />
        </View>
        <View style={{ flex: 1 }}>
          <Button
            label="Marcar"
            loading={plan.isPending}
            disabled={store.trim().length < 2}
            onPress={() =>
              plan.mutate(
                { store: store.trim(), date, note: note.trim() || undefined },
                {
                  onSuccess: () => {
                    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                    onDone();
                  },
                },
              )
            }
          />
        </View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 20, gap: 16, paddingBottom: 40 },
  day: { fontFamily: fonts.bodyBold, fontSize: 13, letterSpacing: 0.6, color: colors.textMuted, textTransform: 'uppercase' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  rowMatch: { borderColor: '#2E4A3C' },
  store: { fontFamily: fonts.bodySemi, fontSize: 15, color: colors.text },
  who: { fontFamily: fonts.body, fontSize: 13, color: colors.textSoft },
  cta: { fontFamily: fonts.bodySemi, fontSize: 13, color: colors.receive },
  more: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -8 },
  cancel: { minHeight: 44, paddingHorizontal: 10, justifyContent: 'center' },
  cancelText: { fontFamily: fonts.bodySemi, fontSize: 13, color: colors.textMuted },
  form: {
    gap: 12,
    padding: 16,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  label: { fontFamily: fonts.bodySemi, fontSize: 13, color: colors.textMuted },
  dayChip: {
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    justifyContent: 'center',
  },
  dayChipActive: { backgroundColor: colors.text, borderColor: colors.text },
  dayChipText: { fontFamily: fonts.bodySemi, fontSize: 13, color: colors.textSoft },
  error: { fontFamily: fonts.body, fontSize: 13, color: colors.danger },
});
