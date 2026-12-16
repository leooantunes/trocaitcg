import { useQuery } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeInUp, FadeOutDown, LinearTransition } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CardThumb } from '../components/CardThumb';
import { Carto } from '../components/Carto';
import { Icon } from '../components/Icon';
import { PressableScale } from '../components/PressableScale';
import { Button, Muted, Title } from '../components/ui';
import { cardSearchQuery, useAddManyToList, useAddToList } from '../lib/api';
import { DURATION, snappy, stagger } from '../lib/motion';
import type { Card, CardCondition, ListKind } from '../lib/types';
import { colors, fonts, radius } from '../theme';

const CONDITIONS: CardCondition[] = ['NM', 'LP', 'MP', 'HP'];
const LANGUAGES = ['PT', 'EN', 'JP'];

function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}

export default function Adicionar() {
  const { kind = 'have' } = useLocalSearchParams<{ kind?: ListKind }>();
  const [text, setText] = useState('');
  const q = useDebounced(text);
  const search = useQuery(cardSearchQuery(q));
  const [selected, setSelected] = useState<Card | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [condition, setCondition] = useState<CardCondition>('NM');
  const [language, setLanguage] = useState('PT');
  const add = useAddToList();
  const addMany = useAddManyToList();
  const [done, setDone] = useState(false);
  // Modo "várias": marca cartas em buscas diferentes e adiciona todas de uma vez.
  const [multi, setMulti] = useState(false);
  const [picks, setPicks] = useState<Record<string, Card>>({});
  const [reviewing, setReviewing] = useState(false);
  const pickCount = Object.keys(picks).length;

  function togglePick(card: Card) {
    Haptics.selectionAsync().catch(() => {});
    setPicks((cur) => {
      const next = { ...cur };
      if (next[card.id]) delete next[card.id];
      else next[card.id] = card;
      return next;
    });
  }

  async function saveMany() {
    try {
      await addMany.mutateAsync({ card_ids: Object.keys(picks), kind, condition, language });
    } catch {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setDone(true);
  }

  async function save() {
    if (!selected) return;
    try {
      await add.mutateAsync({ card_id: selected.id, kind, quantity, condition, language });
    } catch {
      // O erro já aparece na tela (add.error); aqui só evita a rejeição sem tratamento.
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setDone(true);
  }

  // Fecha a tela depois da celebração. Com o timer preso ao ciclo de vida, se a pessoa
  // fechar antes, o `router.back()` não roda depois e não volta uma tela a mais.
  useEffect(() => {
    if (!done) return;
    const id = setTimeout(() => router.back(), 500);
    return () => clearTimeout(id);
  }, [done]);

  if (done) {
    return (
      <SafeAreaView style={[styles.screen, { alignItems: 'center', justifyContent: 'center', gap: 12 }]}>
        <Carto size={170} mood="celebrate" />
        <Animated.Text entering={snappy(FadeInUp)} style={styles.doneText}>
          {pickCount > 0 ? `${pickCount} cartas adicionadas!` : `${selected?.name} adicionada!`}
        </Animated.Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.header}>
        <Title style={{ fontSize: 24 }}>{kind === 'have' ? 'Adicionar repetida' : 'Adicionar à procura'}</Title>
        <PressableScale accessibilityLabel="Fechar" onPress={() => router.back()} style={styles.close}>
          <Text style={{ color: colors.text, fontSize: 20 }}>×</Text>
        </PressableScale>
      </View>
      <View style={styles.modeRow}>
        <Pills
          options={['Uma', 'Várias'] as const}
          value={multi ? 'Várias' : 'Uma'}
          onChange={(v) => {
            setMulti(v === 'Várias');
            setSelected(null);
            setReviewing(false);
          }}
        />
        <Muted style={{ flex: 1 }}>{multi ? 'Marque várias cartas, mesmo em buscas diferentes.' : 'Uma carta por vez, com quantidade.'}</Muted>
      </View>

      <View style={styles.search}>
        <Icon name="search" size={18} color={colors.textMuted} />
        <TextInput
          value={text}
          onChangeText={(t) => {
            setText(t);
            setSelected(null);
          }}
          placeholder="Buscar carta pelo nome"
          placeholderTextColor={colors.textFaint}
          accessibilityLabel="Buscar carta"
          autoFocus
          style={styles.searchInput}
        />
      </View>

      <FlatList
        data={selected ? [] : (search.data ?? [])}
        keyExtractor={(c) => c.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 20, gap: 8, paddingBottom: 120 }}
        ListEmptyComponent={
          selected ? undefined : (
            <Animated.View entering={FadeIn.duration(DURATION.quick)} style={{ alignItems: 'center', paddingTop: 24 }}>
              <Muted>{q.length < 2 ? 'Digite pelo menos 2 letras.' : search.isFetching ? 'Procurando…' : 'Nenhuma carta encontrada.'}</Muted>
            </Animated.View>
          )
        }
        renderItem={({ item, index }) => (
          <Animated.View entering={FadeInDown.duration(DURATION.base).delay(stagger(index, 15))} layout={LinearTransition.duration(DURATION.base)}>
            <PressableScale
              onPress={() => (multi ? togglePick(item) : setSelected(item))}
              style={[styles.result, multi && picks[item.id] ? styles.resultPicked : null]}
              accessibilityRole={multi ? 'checkbox' : 'button'}
              accessibilityState={multi ? { checked: !!picks[item.id] } : undefined}
            >
              <CardThumb card={item} width={36} />
              <View style={{ flex: 1 }}>
                <Text style={styles.resultName}>{item.name}</Text>
                <Muted>{item.set_name}</Muted>
              </View>
              {multi && picks[item.id] ? (
                <View style={styles.pickedCheck}>
                  <Icon name="check" size={16} color={colors.bg} strokeWidth={3} />
                </View>
              ) : (
                <Icon name="plus" size={20} color={colors.receive} />
              )}
            </PressableScale>
          </Animated.View>
        )}
      />

      {multi && pickCount > 0 && !reviewing && (
        <Animated.View entering={snappy(FadeInUp)} exiting={FadeOutDown.duration(DURATION.quick)} style={styles.bar}>
          <Button label={`Revisar ${pickCount} ${pickCount === 1 ? 'carta' : 'cartas'}`} onPress={() => setReviewing(true)} />
        </Animated.View>
      )}

      {multi && reviewing && (
        <Animated.View entering={snappy(FadeInUp)} exiting={FadeOutDown.duration(DURATION.quick)} style={styles.sheet}>
          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
            {Object.values(picks)
              .slice(0, 8)
              .map((c) => (
                <CardThumb key={c.id} card={c} width={34} />
              ))}
            {pickCount > 8 && <Muted>+{pickCount - 8}</Muted>}
          </View>
          <Muted>{kind === 'have' ? 'Cada uma entra com quantidade 1; dá para ajustar depois adicionando de novo.' : 'Todas com a mesma condição e idioma.'}</Muted>
          <Option label={kind === 'have' ? 'Condição' : 'Condição mínima'}>
            <Pills options={CONDITIONS} value={condition} onChange={setCondition} />
          </Option>
          <Option label="Idioma">
            <Pills options={LANGUAGES} value={language} onChange={setLanguage} />
          </Option>
          {addMany.error && <Text style={{ color: colors.danger }}>{addMany.error.message}</Text>}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Button variant="secondary" label="Voltar" onPress={() => setReviewing(false)} />
            </View>
            <View style={{ flex: 2 }}>
              <Button label={`Adicionar ${pickCount}`} loading={addMany.isPending} onPress={saveMany} />
            </View>
          </View>
        </Animated.View>
      )}

      {selected && (
        <Animated.View entering={snappy(FadeInUp)} exiting={FadeOutDown.duration(DURATION.quick)} style={styles.sheet}>
          <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
            <CardThumb card={selected} width={60} shine />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.resultName}>{selected.name}</Text>
              <Muted>{selected.set_name}</Muted>
            </View>
          </View>

          {kind === 'have' && (
            <Option label="Quantidade de repetidas">
              <View style={styles.stepper}>
                <PressableScale accessibilityLabel="Diminuir" style={styles.stepBtn} onPress={() => setQuantity(Math.max(1, quantity - 1))}>
                  <Text style={styles.stepText}>−</Text>
                </PressableScale>
                <Animated.Text key={quantity} entering={FadeInDown.duration(DURATION.quick)} style={styles.qty}>
                  {quantity}
                </Animated.Text>
                <PressableScale accessibilityLabel="Aumentar" style={styles.stepBtn} onPress={() => setQuantity(Math.min(99, quantity + 1))}>
                  <Text style={styles.stepText}>+</Text>
                </PressableScale>
              </View>
            </Option>
          )}

          <Option label={kind === 'have' ? 'Condição' : 'Condição mínima'}>
            <Pills options={CONDITIONS} value={condition} onChange={setCondition} />
          </Option>
          <Option label="Idioma">
            <Pills options={LANGUAGES} value={language} onChange={setLanguage} />
          </Option>

          {add.error && <Text style={{ color: colors.danger }}>{add.error.message}</Text>}
          <Button label="Salvar na lista" loading={add.isPending} onPress={save} />
        </Animated.View>
      )}
    </SafeAreaView>
  );
}

function Option({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <Text style={styles.optionLabel}>{label}</Text>
      {children}
    </View>
  );
}

function Pills<T extends string>({ options, value, onChange }: { options: readonly T[]; value: T; onChange: (v: T) => void }) {
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      {options.map((o) => {
        const active = o === value;
        return (
          <PressableScale
            key={o}
            onPress={() => onChange(o)}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            style={[styles.pill, active && { backgroundColor: colors.text, borderColor: colors.text }]}
          >
            <Text style={[styles.pillText, { color: active ? colors.bg : colors.textSoft }]}>{o}</Text>
          </PressableScale>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, paddingBottom: 8 },
  close: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 20,
    paddingHorizontal: 14,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  searchInput: { flex: 1, minHeight: 48, color: colors.text, fontFamily: fonts.body, fontSize: 15 },
  result: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 10,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  resultName: { fontFamily: fonts.bodySemi, fontSize: 15, color: colors.text },
  resultPicked: { borderWidth: 1, borderColor: colors.receive },
  pickedCheck: { width: 26, height: 26, borderRadius: 13, backgroundColor: colors.receive, alignItems: 'center', justifyContent: 'center' },
  modeRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingBottom: 12 },
  bar: { position: 'absolute', left: 20, right: 20, bottom: 24 },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 20,
    paddingBottom: 36,
    gap: 16,
  },
  optionLabel: { fontFamily: fonts.bodySemi, fontSize: 13, color: colors.textMuted },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  stepBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: { color: colors.text, fontSize: 22, fontFamily: fonts.bodySemi },
  qty: { fontFamily: fonts.display, fontSize: 24, color: colors.text, minWidth: 32, textAlign: 'center' },
  pill: {
    minWidth: 52,
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillText: { fontFamily: fonts.bodySemi, fontSize: 14 },
  doneText: { fontFamily: fonts.displayMedium, fontSize: 20, color: colors.text },
});
