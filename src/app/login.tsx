import { useState } from 'react';
import { KeyboardAvoidingView, Linking, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeInUp, LinearTransition } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Carto } from '../components/Carto';
import { Button, Field, Muted } from '../components/ui';
import { PRIVACY_POLICY_URL } from '../lib/links';
import { DURATION, snappy } from '../lib/motion';
import { supabase } from '../lib/supabase';
import { colors, fonts } from '../theme';

/** Mensagens em português para os erros de login mais comuns (pelo código, não pelo texto). */
function authErrorText(code: string | undefined, fallback: string) {
  switch (code) {
    case 'invalid_credentials':
      return 'E-mail ou senha incorretos.';
    case 'email_not_confirmed':
      return 'Confirme seu e-mail pelo link que enviamos antes de entrar.';
    case 'user_already_exists':
    case 'email_exists':
      return 'Já existe uma conta com esse e-mail. Tente entrar.';
    case 'weak_password':
      return 'Senha fraca. Use pelo menos 6 caracteres.';
    case 'email_address_invalid':
    case 'validation_failed':
      return 'Confira o e-mail digitado.';
    case 'over_email_send_rate_limit':
    case 'over_request_rate_limit':
      return 'Muitas tentativas. Espere um pouco e tente de novo.';
    default:
      return fallback;
  }
}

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
    if (error) return setMessage({ tone: 'error', text: authErrorText(error.code, error.message) });
    if (mode === 'criar' && !data.session) {
      setMessage({ tone: 'info', text: 'Conta criada! Confirme pelo link que enviamos para o seu e-mail.' });
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          <Animated.View entering={FadeIn.duration(DURATION.slow)} style={{ alignItems: 'center' }}>
            <Carto size={190} mood="wave" />
          </Animated.View>

          <Animated.View entering={snappy(FadeInDown.delay(80))} style={{ alignItems: 'center', gap: 6 }}>
            <Text style={styles.logo}>
              Trocaí<Text style={{ color: colors.receive }}>Tcg</Text>
            </Text>
            <Muted style={{ textAlign: 'center' }}>Troque suas repetidas com colecionadores perto de você.</Muted>
          </Animated.View>

          <Animated.View entering={snappy(FadeInUp.delay(150))} layout={snappy(LinearTransition)} style={styles.form}>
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
                entering={FadeInDown.duration(DURATION.quick)}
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
            {PRIVACY_POLICY_URL ? (
              <Button variant="ghost" label="Política de privacidade" onPress={() => void Linking.openURL(PRIVACY_POLICY_URL)} />
            ) : null}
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
