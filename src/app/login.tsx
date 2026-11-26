import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeInUp, LinearTransition } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Carto } from '../components/Carto';
import { Button, Field, Muted } from '../components/ui';
import { supabase } from '../lib/supabase';
import { colors, fonts } from '../theme';

export default function Login() {
  const [mode, setMode] = useState<'entrar' | 'criar'>('entrar');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ tone: 'error' | 'info'; text: string } | null>(null);

  async function submit() {
    setLoading(true);
    setMessage(null);
    const creds = { email: email.trim(), password };
    const { data, error } =
      mode === 'entrar' ? await supabase.auth.signInWithPassword(creds) : await supabase.auth.signUp(creds);
    setLoading(false);
    if (error) return setMessage({ tone: 'error', text: error.message });
    if (mode === 'criar' && !data.session) {
      setMessage({ tone: 'info', text: 'Conta criada! Confirme pelo link que enviamos para o seu e-mail.' });
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          <Animated.View entering={FadeIn.duration(600)} style={{ alignItems: 'center' }}>
            <Carto size={190} mood="wave" />
          </Animated.View>

          <Animated.View entering={FadeInDown.delay(150).springify()} style={{ alignItems: 'center', gap: 6 }}>
            <Text style={styles.logo}>
              Trocaí<Text style={{ color: colors.receive }}>Tcg</Text>
            </Text>
            <Muted style={{ textAlign: 'center' }}>Troque suas repetidas com colecionadores perto de você.</Muted>
          </Animated.View>

          <Animated.View entering={FadeInUp.delay(300).springify()} layout={LinearTransition.springify()} style={styles.form}>
            <Field
              label="E-mail"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              keyboardType="email-address"
              autoComplete="email"
              placeholder="voce@email.com"
            />
            <Field
              label="Senha"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoComplete={mode === 'entrar' ? 'current-password' : 'new-password'}
              placeholder="Mínimo de 6 caracteres"
            />
            {message && (
              <Animated.Text
                entering={FadeInDown}
                style={[styles.message, { color: message.tone === 'error' ? colors.danger : colors.receive }]}
              >
                {message.text}
              </Animated.Text>
            )}
            <Button
              label={mode === 'entrar' ? 'Entrar' : 'Criar conta'}
              onPress={submit}
              loading={loading}
              disabled={!email || password.length < 6}
            />
            <Button
              variant="ghost"
              label={mode === 'entrar' ? 'Ainda não tenho conta' : 'Já tenho conta'}
              onPress={() => {
                setMode(mode === 'entrar' ? 'criar' : 'entrar');
                setMessage(null);
              }}
            />
          </Animated.View>
          <View style={{ height: 24 }} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 24, gap: 20, flexGrow: 1, justifyContent: 'center' },
  logo: { fontFamily: fonts.display, fontSize: 40, color: colors.text, letterSpacing: -1 },
  form: { gap: 14 },
  message: { fontFamily: fonts.bodyMedium, fontSize: 13, lineHeight: 19 },
});
