import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { colors } from '../theme';

const PALETTE = [colors.receive, colors.give, colors.text, '#3B7DD8', '#E5B323'];

function Piece({ index, height, width }: { index: number; height: number; width: number }) {
  const progress = useSharedValue(0);
  // Sorteado uma vez por peça (inicializador do useState): render continua puro.
  const [rand] = useState(() => Array.from({ length: 7 }, Math.random));
  const cfg = useMemo(
    () => ({
      x: rand[0] * width,
      drift: (rand[1] - 0.5) * 160,
      spin: (rand[2] - 0.5) * 900,
      delay: rand[3] * 250,
      duration: 900 + rand[4] * 600,
      w: 6 + rand[5] * 6,
      h: 10 + rand[6] * 8,
      color: PALETTE[index % PALETTE.length],
    }),
    [rand, index, width],
  );

  useEffect(() => {
    progress.value = withDelay(cfg.delay, withTiming(1, { duration: cfg.duration, easing: Easing.out(Easing.quad) }));
  }, [cfg, progress]);

  const style = useAnimatedStyle(() => ({
    opacity: progress.value < 0.85 ? 1 : (1 - progress.value) / 0.15,
    transform: [
      { translateX: cfg.x + cfg.drift * progress.value },
      { translateY: -40 + (height + 80) * progress.value },
      { rotate: `${cfg.spin * progress.value}deg` },
    ],
  }));

  return (
    <Animated.View
      style={[{ position: 'absolute', width: cfg.w, height: cfg.h, borderRadius: 2, backgroundColor: cfg.color }, style]}
    />
  );
}

/** Chuva de confete. Monte com uma `key` nova para disparar de novo. */
export function Confetti({ count = 60 }: { count?: number }) {
  const { width, height } = useWindowDimensions();
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {Array.from({ length: count }, (_, i) => (
        <Piece key={i} index={i} width={width} height={height} />
      ))}
    </View>
  );
}
