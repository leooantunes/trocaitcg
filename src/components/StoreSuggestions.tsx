import { useQuery } from '@tanstack/react-query';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { storesInCityQuery } from '../lib/api';
import { colors, fonts, radius } from '../theme';
import { PressableScale } from './PressableScale';

/** Normaliza para comparar nomes de loja ("Loja X " = "loja x"). */
export function sameStore(a: string | null | undefined, b: string | null | undefined) {
  return (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase();
}

/**
 * Lojas que outros jogadores da cidade já usam. Tocar preenche o campo com o nome exato,
 * para o match "Na minha loja" funcionar (ele compara o nome).
 */
export function StoreSuggestions({ city, value, onPick }: { city: string; value: string; onPick: (store: string) => void }) {
  const stores = useQuery(storesInCityQuery(city)).data ?? [];
  const typed = value.trim().toLowerCase();
  const list = stores.filter((s) => !typed || s.store.toLowerCase().includes(typed) || sameStore(s.store, value)).slice(0, 8);
  if (list.length === 0) return null;

  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.label}>Lojas que a galera de {city.trim()} usa</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.row}>
        {list.map((s) => {
          const active = sameStore(s.store, value);
          return (
            <PressableScale
              key={s.store}
              onPress={() => onPick(s.store)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`${s.store}, ${s.players} ${s.players === 1 ? 'jogador' : 'jogadores'}`}
              style={[styles.chip, active && styles.chipActive]}
            >
              <Text style={[styles.chipText, active && { color: colors.bg }]}>
                {s.store} · {s.players}
              </Text>
            </PressableScale>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  label: { fontFamily: fonts.body, fontSize: 12, color: colors.textFaint },
  row: { gap: 8 },
  chip: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    justifyContent: 'center',
  },
  chipActive: { backgroundColor: colors.text, borderColor: colors.text },
  chipText: { fontFamily: fonts.bodySemi, fontSize: 13, color: colors.textSoft },
});
