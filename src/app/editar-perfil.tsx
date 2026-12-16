import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BackBar } from '../components/BackBar';
import { StoreSuggestions } from '../components/StoreSuggestions';
import { Button, Field, Muted } from '../components/ui';
import { useSaveProfile } from '../lib/api';
import { useMyProfile } from '../lib/auth';
import { DURATION } from '../lib/motion';
import type { Profile } from '../lib/types';
import { colors, fonts } from '../theme';

/** Edita nome, cidade, bairro e loja. Só é acessível com perfil carregado (guard no _layout). */
export default function EditarPerfil() {
  const profile = useMyProfile().data;
  if (!profile) return null;
  return <Form profile={profile} />;
}

function Form({ profile }: { profile: Profile }) {
  const [name, setName] = useState(profile.display_name);
  const [city, setCity] = useState(profile.city);
  const [neighborhood, setNeighborhood] = useState(profile.neighborhood ?? '');
  const [store, setStore] = useState(profile.store ?? '');
  const save = useSaveProfile();

  const next = {
    display_name: name.trim(),
    city: city.trim(),
    neighborhood: neighborhood.trim() || null,
    store: store.trim() || null,
  };
  const changed =
    next.display_name !== profile.display_name ||
    next.city !== profile.city ||
    next.neighborhood !== profile.neighborhood ||
    next.store !== profile.store;
  const valid = next.display_name.length >= 2 && next.city.length >= 2;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <BackBar title="Editar perfil" />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Field label="Seu nome" value={name} onChangeText={setName} placeholder="Ex.: Leo A." maxLength={40} />
          <Field label="Cidade" value={city} onChangeText={setCity} maxLength={60} />
          <Field
            label="Bairro (opcional)"
            value={neighborhood}
            onChangeText={setNeighborhood}
            placeholder="Ex.: Jardins"
            maxLength={60}
          />
          <Field
            label="Loja onde você joga (opcional)"
            value={store}
            onChangeText={setStore}
            placeholder="Nome da loja"
            maxLength={60}
          />
          <StoreSuggestions city={city} value={store} onPick={setStore} />
          <Muted>
            Cidade e loja definem com quem você dá match. Para aparecer nos matches da loja, escolha uma das lojas
            sugeridas ou use o mesmo nome que os outros jogadores de lá usam.
          </Muted>
          {save.error && (
            <Animated.View entering={FadeInDown.duration(DURATION.quick)}>
              <Text style={styles.error}>Não deu para salvar: {save.error.message}</Text>
            </Animated.View>
          )}
          <Button
            label="Salvar"
            loading={save.isPending}
            disabled={!changed || !valid}
            onPress={() =>
              save.mutate(next, {
                onSuccess: () => {
                  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                  router.back();
                },
              })
            }
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, gap: 14, paddingBottom: 40 },
  error: { fontFamily: fonts.body, fontSize: 13, color: colors.danger },
});
