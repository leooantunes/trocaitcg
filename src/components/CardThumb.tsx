import { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  useReducedMotion,
  withTiming,
} from 'react-native-reanimated';
import { cardImage } from '../lib/api';
import type { Card } from '../lib/types';
import { cardColors, colors, fonts } from '../theme';

interface Props {
  card: Card;
  width?: number;
  /** Brilho holográfico passando pela carta. */
  shine?: boolean;
  shineDelay?: number;
}

export function CardThumb({ card, width = 40, shine = false, shineDelay = 0 }: Props) {
  const height = width * 1.4;
  const [bg, ink] = cardColors(card.types);
  const uri = cardImage(card);
  const [failed, setFailed] = useState(false);
  const sweep = useSharedValue(0);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (!shine || reduceMotion) return;
    sweep.value = withDelay(
      shineDelay,
      withRepeat(withTiming(1, { duration: 1800, easing: Easing.inOut(Easing.quad) }), -1),
    );
  }, [shine, shineDelay, sweep, reduceMotion]);

  const shineStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: interpolate(sweep.value, [0, 1], [-width * 1.5, width * 1.5]) },
      { rotate: '20deg' },
    ],
  }));

  return (
    <View
      style={[
        styles.card,
        { width, height, borderRadius: width * 0.1, backgroundColor: bg, borderWidth: Math.max(2, width * 0.045) },
      ]}
    >
      {uri && !failed ? (
        <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" onError={() => setFailed(true)} />
      ) : (
        <Text style={[styles.initials, { color: ink, fontSize: Math.max(10, width * 0.26) }]} numberOfLines={1}>
          {card.name.slice(0, 2).toUpperCase()}
        </Text>
      )}
      {shine && (
        <Animated.View
          pointerEvents="none"
          style={[styles.shine, { width: width * 0.45, height: height * 1.6, top: -height * 0.3 }, shineStyle]}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderColor: colors.text,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingBottom: 4,
  },
  initials: { fontFamily: fonts.bodyBold },
  shine: { position: 'absolute', backgroundColor: 'rgba(255,255,255,0.28)' },
});
