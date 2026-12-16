import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet } from 'react-native';
import Animated, { FadeInDown, FadeInRight, FadeOutLeft } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Carto } from '../components/Carto';
import { StoreSuggestions } from '../components/StoreSuggestions';
import { Button, Field, Muted, Title } from '../components/ui';
import { useSaveProfile } from '../lib/api';
import { DURATION, snappy } from '../lib/motion';
import { colors } from '../theme';

/** Dois passos: nome → onde você troca. Cada passo entra deslizando. */
export default function Onboarding() {
  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [city, setCity] = useState('Aracaju');
  const [neighborhood, setNeighborhood] = useState('');
  const [store, setStore] = useState('');
  const save = useSaveProfile();

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          <Carto size={140} mood={step === 0 ? 'wave' : 'idle'} />

          {step === 0 ? (
            <Animated.View key="s0" entering={snappy(FadeInRight)} exiting={FadeOutLeft.duration(DURATION.quick)} style={styles.step}>
              <Title>Prazer! Eu sou o Carto.</Title>
              <Muted>Como os outros colecionadores vão te chamar?</Muted>
              <Field label="Seu nome" value={name} onChangeText={setName} placeholder="Ex.: Leo A." maxLength={40} autoFocus />
              <Button label="Continuar" disabled={name.trim().length < 2} onPress={() => setStep(1)} />
            </Animated.View>
          ) : (
            <Animated.View key="s1" entering={snappy(FadeInRight)} exiting={FadeOutLeft.duration(DURATION.quick)} style={styles.step}>
              <Title>Onde você troca?</Title>
              <Muted>Usamos isso para achar matches perto de você. Ninguém vê seu endereço.</Muted>
              <Field label="Cidade" value={city} onChangeText={setCity} />
              <Field label="Bairro (opcional)" value={neighborhood} onChangeText={setNeighborhood} placeholder="Ex.: Jardins" />
              <Field label="Loja onde você joga (opcional)" value={store} onChangeText={setStore} placeholder="Nome da loja" maxLength={60} />
              <StoreSuggestions city={city} value={store} onPick={setStore} />
              {save.error && (
                <Animated.Text entering={FadeInDown.duration(DURATION.quick)} style={{ color: colors.danger }}>
                  {save.error.message}
                </Animated.Text>
              )}
              <Button
                label="Começar a trocar"
                loading={save.isPending}
                disabled={city.trim().length < 2}
                onPress={() =>
                  save.mutate({
                    display_name: name.trim(),
                    city: city.trim(),
                    neighborhood: neighborhood.trim() || null,
                    store: store.trim() || null,
                  })
                }
              />
              <Button variant="ghost" label="Voltar" onPress={() => setStep(0)} />
            </Animated.View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 24, gap: 16, flexGrow: 1, justifyContent: 'center', alignItems: 'stretch' },
  step: { gap: 14 },
});
