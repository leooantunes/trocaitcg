import { useEffect, useMemo } from 'react';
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
  const cfg = useMemo(
    () => ({
      x: Math.random() * width,
      drift: (Math.random() - 0.5) * 160,
      spin: (Math.random() - 0.5) * 900,
      delay: Math.random() * 500,
      duration: 1600 + Math.random() * 1200,
      w: 6 + Math.random() * 6,
      h: 10 + Math.random() * 8,
      color: PALETTE[index % PALETTE.length],
    }),
    [index, width],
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
