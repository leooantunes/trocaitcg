import type { ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, View, type TextInputProps, type TextStyle } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { snappy } from '../lib/motion';
import { colors, fonts, radius } from '../theme';
import { Carto, type CartoMood } from './Carto';
import { PressableScale } from './PressableScale';

export function Title({ children, style }: { children: ReactNode; style?: TextStyle }) {
  return <Text style={[styles.title, style]}>{children}</Text>;
}

export function Muted({ children, style }: { children: ReactNode; style?: TextStyle }) {
  return <Text style={[styles.muted, style]}>{children}</Text>;
}

export function Button({ label, onPress, variant = 'primary', loading, disabled, icon }: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'ghost';
  loading?: boolean;
  disabled?: boolean;
  icon?: ReactNode;
}) {
  const v = buttonVariants[variant];
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[styles.button, v.box, (disabled || loading) && { opacity: 0.5 }]}
    >
      {loading ? (
        <ActivityIndicator color={v.text.color} />
      ) : (
        <>
          {icon}
          <Text style={[styles.buttonText, v.text]}>{label}</Text>
        </>
      )}
    </PressableScale>
  );
}

const buttonVariants = {
  primary: { box: { backgroundColor: colors.receive }, text: { color: colors.receiveInk } },
  secondary: { box: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.borderStrong }, text: { color: colors.text } },
  ghost: { box: { backgroundColor: 'transparent' }, text: { color: colors.textMuted } },
} as const;

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        placeholderTextColor={colors.textFaint}
        accessibilityLabel={label}
        {...props}
        style={[styles.input, props.style]}
      />
    </View>
  );
}

export function EmptyState({ title, text, mood = 'thinking', action }: {
  title: string;
  text: string;
  mood?: CartoMood;
  action?: ReactNode;
}) {
  return (
    <Animated.View entering={snappy(FadeInDown)} style={styles.empty}>
      <Carto size={150} mood={mood} />
      <Text style={styles.emptyTitle}>{title}</Text>
      <Muted style={{ textAlign: 'center' }}>{text}</Muted>
      {action}
    </Animated.View>
  );
}

export function Chip({ label, tone = 'neutral' }: { label: string; tone?: 'neutral' | 'receive' | 'give' }) {
  const color = tone === 'receive' ? colors.receive : tone === 'give' ? colors.give : colors.textSoft;
  return (
    <View style={[styles.chip, { borderColor: tone === 'neutral' ? colors.borderStrong : color }]}>
      <Text style={[styles.chipText, { color }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: fonts.display, fontSize: 30, color: colors.text, letterSpacing: -0.5 },
  muted: { fontFamily: fonts.body, fontSize: 13, color: colors.textMuted, lineHeight: 19 },
  button: {
    minHeight: 52,
    borderRadius: 14,
    paddingHorizontal: 18,
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { fontFamily: fonts.bodyBold, fontSize: 16 },
  fieldLabel: { fontFamily: fonts.bodySemi, fontSize: 13, color: colors.textSoft },
  input: {
    minHeight: 50,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    color: colors.text,
    paddingHorizontal: 14,
    fontFamily: fonts.body,
    fontSize: 15,
  },
  empty: { alignItems: 'center', gap: 10, paddingVertical: 32, paddingHorizontal: 24 },
  emptyTitle: { fontFamily: fonts.displayMedium, fontSize: 20, color: colors.text, textAlign: 'center' },
  chip: { borderWidth: 1, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  chipText: { fontFamily: fonts.bodySemi, fontSize: 11 },
});
