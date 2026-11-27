import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { type ReportReason, useBlockUser, useReportUser } from '../lib/api';
import { colors, fonts, radius } from '../theme';
import { Button, Muted } from './ui';

const REASONS: { value: ReportReason; label: string }[] = [
  { value: 'ofensivo', label: 'Ofensivo ou assédio' },
  { value: 'golpe', label: 'Golpe ou fraude' },
  { value: 'spam', label: 'Spam' },
  { value: 'improprio', label: 'Conteúdo impróprio' },
  { value: 'outro', label: 'Outro motivo' },
];

/**
 * Bloquear e denunciar um usuário (exigência 1.2 da App Store para apps com chat e perfis).
 * Denunciar também bloqueia. `onDone` roda depois de bloquear ou denunciar com sucesso.
 */
export function SafetySheet({ visible, user, tradeId, onClose, onDone }: {
  visible: boolean;
  user: { id: string; name: string };
  tradeId?: string;
  onClose: () => void;
  onDone?: () => void;
}) {
  const insets = useSafeAreaInsets();
  const block = useBlockUser();
  const report = useReportUser();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState('');
  const firstName = user.name.split(' ')[0];

  function finish() {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setReason(null);
    setDetails('');
    onClose();
    onDone?.();
  }

  const error = block.error ?? report.error;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Fechar" />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={[styles.sheet, { paddingBottom: 20 + insets.bottom }]}>
          <Text style={styles.title}>{user.name}</Text>

          <View style={{ gap: 6 }}>
            <Button
              variant="secondary"
              label={`Bloquear ${firstName}`}
              loading={block.isPending}
              onPress={() => block.mutate(user.id, { onSuccess: finish })}
            />
            <Muted>Vocês deixam de aparecer um para o outro e não podem mais trocar mensagens nem propostas.</Muted>
          </View>

          <View style={styles.divider} />

          <Text style={styles.subtitle}>Denunciar</Text>
          <View style={styles.reasons}>
            {REASONS.map((r) => {
              const active = reason === r.value;
              return (
                <Pressable
                  key={r.value}
                  onPress={() => setReason(r.value)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: active }}
                  style={[styles.reason, active && styles.reasonActive]}
                >
                  <Text style={[styles.reasonText, active && { color: colors.bg }]}>{r.label}</Text>
                </Pressable>
              );
            })}
          </View>
          <TextInput
            value={details}
            onChangeText={setDetails}
            placeholder="Conte o que aconteceu (opcional)"
            placeholderTextColor={colors.textFaint}
            accessibilityLabel="Detalhes da denúncia"
            maxLength={500}
            multiline
            style={styles.input}
          />
          <Button
            label="Enviar denúncia"
            disabled={!reason}
            loading={report.isPending}
            onPress={() =>
              reason &&
              report.mutate({ reportedId: user.id, reason, details, tradeId }, { onSuccess: finish })
            }
          />
          <Muted>A denúncia vai para a nossa equipe, e o bloqueio de {firstName} vale na hora.</Muted>
          {error && <Text style={styles.error}>Não deu certo: {error.message}</Text>}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    padding: 20,
    gap: 12,
  },
  title: { fontFamily: fonts.display, fontSize: 20, color: colors.text },
  subtitle: { fontFamily: fonts.bodySemi, fontSize: 15, color: colors.text },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: 4 },
  reasons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  reason: {
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    justifyContent: 'center',
  },
  reasonActive: { backgroundColor: colors.text, borderColor: colors.text },
  reasonText: { fontFamily: fonts.bodySemi, fontSize: 13, color: colors.textSoft },
  input: {
    minHeight: 64,
    maxHeight: 120,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bg,
    color: colors.text,
    fontFamily: fonts.body,
    fontSize: 14,
    padding: 12,
    textAlignVertical: 'top',
  },
  error: { fontFamily: fonts.body, fontSize: 13, color: colors.danger },
});
