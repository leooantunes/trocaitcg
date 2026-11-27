import type { BottomTabBarProps } from 'expo-router/js-tabs';
import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SPRING } from '../lib/motion';
import { colors, fonts } from '../theme';
import { Icon, type IconName } from './Icon';

const ICONS: Record<string, { icon: IconName; label: string }> = {
  index: { icon: 'swap', label: 'Matches' },
  lista: { icon: 'list', label: 'Minha lista' },
  mensagens: { icon: 'chat', label: 'Mensagens' },
  perfil: { icon: 'user', label: 'Perfil' },
};

function TabItem({ focused, name, onPress }: { focused: boolean; name: string; onPress: () => void }) {
  const bounce = useSharedValue(1);
  useEffect(() => {
    if (focused) bounce.value = withSequence(withSpring(1.25, { damping: 10, stiffness: 500 }), withSpring(1, SPRING));
  }, [focused, bounce]);
  const iconStyle = useAnimatedStyle(() => ({ transform: [{ scale: bounce.value }] }));
  const meta = ICONS[name] ?? { icon: 'list' as IconName, label: name };
  const tint = focused ? colors.receive : colors.textMuted;

  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      accessibilityLabel={meta.label}
      onPress={onPress}
      style={styles.item}
    >
      <Animated.View style={iconStyle}>
        <Icon name={meta.icon} color={tint} />
      </Animated.View>
      <Text style={[styles.label, { color: tint, fontFamily: focused ? fonts.bodySemi : fonts.body }]}>{meta.label}</Text>
    </Pressable>
  );
}

/** Barra de abas com uma "pílula" que desliza até a aba ativa. */
export function TabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const [width, setWidth] = useState(0);
  const tabWidth = width / state.routes.length;

  const pill = useAnimatedStyle(() => ({
    width: tabWidth - 16,
    transform: [{ translateX: withSpring(state.index * tabWidth + 8, SPRING) }],
  }));

  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 10) }]} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {width > 0 && <Animated.View style={[styles.pill, pill]} />}
      {state.routes.map((route, i) => (
        <TabItem
          key={route.key}
          name={route.name}
          focused={state.index === i}
          onPress={() => {
            const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (state.index !== i && !event.defaultPrevented) {
              Haptics.selectionAsync().catch(() => {});
              navigateToTab(route.key);
            }
          }}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    backgroundColor: '#16181D',
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 8,
  },
  pill: {
    position: 'absolute',
    top: 6,
    height: 52,
    borderRadius: 16,
    backgroundColor: '#1F2A25',
  },
  item: { flex: 1, alignItems: 'center', gap: 4, paddingVertical: 6, minHeight: 52 },
  label: { fontSize: 11 },
});
