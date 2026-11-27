import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  useReducedMotion,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';
import { colors } from '../theme';

const AnimatedEllipse = Animated.createAnimatedComponent(Ellipse);
const AnimatedPath = Animated.createAnimatedComponent(Path);

export type CartoMood = 'idle' | 'wave' | 'celebrate' | 'thinking';

interface Props {
  size?: number;
  mood?: CartoMood;
}

/**
 * Carto, o mascote: uma carta com rostinho.
 * Animações: flutua, pisca, acena e pula quando comemora.
 */
export function Carto({ size = 160, mood = 'idle' }: Props) {
  const s = size / 300;
  const float = useSharedValue(0);
  const blink = useSharedValue(1);
  const arm = useSharedValue(0);
  const jump = useSharedValue(0);
  const smile = useSharedValue(mood === 'celebrate' ? 1 : 0);
  // "Reduzir movimento" ligado: o Carto fica parado (sem flutuar, piscar ou acenar em loop).
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (reduceMotion) return;
    float.value = withRepeat(
      withTiming(1, { duration: 1600, easing: Easing.inOut(Easing.sin) }),
      -1,
      true,
    );
    const blinkLoop = withRepeat(
      withSequence(
        withDelay(2600, withTiming(0.1, { duration: 90 })),
        withTiming(1, { duration: 120 }),
      ),
      -1,
    );
    blink.value = blinkLoop;
  }, [float, blink, reduceMotion]);

  useEffect(() => {
    smile.value = withSpring(mood === 'celebrate' ? 1 : 0);
    if (!reduceMotion && (mood === 'wave' || mood === 'celebrate')) {
      arm.value = withRepeat(
        withSequence(withTiming(-28, { duration: 220 }), withTiming(10, { duration: 220 })),
        mood === 'celebrate' ? -1 : 4,
        true,
        () => {},
      );
    } else {
      arm.value = withSpring(0);
    }
    if (!reduceMotion && mood === 'celebrate') {
      jump.value = withRepeat(
        withSequence(
          withTiming(-26, { duration: 260, easing: Easing.out(Easing.quad) }),
          withTiming(0, { duration: 260, easing: Easing.in(Easing.quad) }),
        ),
        -1,
      );
    } else {
      jump.value = withSpring(0);
    }
  }, [mood, arm, jump, smile, reduceMotion]);

  const bodyStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: jump.value + (float.value - 0.5) * 10 * s },
      { rotate: `${(float.value - 0.5) * 4}deg` },
    ],
  }));

  const armStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${arm.value}deg` }],
  }));

  const shadowStyle = useAnimatedStyle(() => ({
    transform: [{ scaleX: 1 - float.value * 0.12 + jump.value / 200 }],
    opacity: 0.35 - float.value * 0.1 + jump.value / 300,
  }));

  const eyeProps = useAnimatedProps(() => ({ ry: 10 * blink.value }));
  const mouthProps = useAnimatedProps(() => {
    const depth = 14 + smile.value * 12;
    return { d: `M135 120 Q150 ${120 + depth} 165 120` };
  });

  return (
    <View style={{ width: size, height: size }} accessibilityRole="image" accessibilityLabel="Carto, o mascote">
      <Animated.View style={[StyleSheet.absoluteFill, shadowStyle]}>
        <Svg width={size} height={size} viewBox="0 0 300 300">
          <Ellipse cx={150} cy={288} rx={72} ry={8} fill="#000" />
        </Svg>
      </Animated.View>

      <Animated.View style={[StyleSheet.absoluteFill, bodyStyle]}>
        {/* pernas + braço direito (parados) */}
        <Svg width={size} height={size} viewBox="0 0 300 300" style={StyleSheet.absoluteFill}>
          <Path d="M130 246 L122 276" stroke={colors.text} strokeWidth={8} strokeLinecap="round" />
          <Path d="M172 246 L180 276" stroke={colors.text} strokeWidth={8} strokeLinecap="round" />
          <Ellipse cx={116} cy={280} rx={15} ry={7} fill={colors.give} />
          <Ellipse cx={186} cy={280} rx={15} ry={7} fill={colors.give} />
          <Path d="M210 168 Q238 178 244 206" fill="none" stroke={colors.text} strokeWidth={8} strokeLinecap="round" />
          <Circle cx={245} cy={212} r={10} fill={colors.give} />
        </Svg>

        {/* braço esquerdo, gira em torno do "ombro" */}
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            { transformOrigin: [92 * s, 150 * s, 0] },
            armStyle,
          ]}
        >
          <Svg width={size} height={size} viewBox="0 0 300 300">
            <Path d="M92 150 Q62 138 54 106" fill="none" stroke={colors.text} strokeWidth={8} strokeLinecap="round" />
            <Circle cx={53} cy={100} r={10} fill={colors.give} />
          </Svg>
        </Animated.View>

        {/* a carta */}
        <Svg width={size} height={size} viewBox="0 0 300 300" style={StyleSheet.absoluteFill}>
          <G rotation={-6} origin="150, 140">
            <Rect x={88} y={30} width={124} height={218} rx={14} fill={colors.receive} stroke={colors.bg} strokeWidth={4} />
            <Rect x={100} y={42} width={62} height={9} rx={4.5} fill={colors.receiveInk} />
            <Circle cx={194} cy={46.5} r={6} fill={colors.give} stroke={colors.receiveInk} strokeWidth={2} />
            <Rect x={100} y={60} width={100} height={90} rx={8} fill={colors.text} stroke={colors.receiveInk} strokeWidth={2.5} />
            <AnimatedEllipse cx={131} cy={100} rx={7.5} fill={colors.bg} animatedProps={eyeProps} />
            <AnimatedEllipse cx={169} cy={100} rx={7.5} fill={colors.bg} animatedProps={eyeProps} />
            <Circle cx={117} cy={118} r={6.5} fill={colors.give} opacity={0.8} />
            <Circle cx={183} cy={118} r={6.5} fill={colors.give} opacity={0.8} />
            <AnimatedPath fill="none" stroke={colors.bg} strokeWidth={4} strokeLinecap="round" animatedProps={mouthProps} />
            <Path d="M114 176 H180 M170 167 L180 176 L170 185" fill="none" stroke={colors.receiveInk} strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" />
            <Path d="M186 200 H120 M130 191 L120 200 L130 209" fill="none" stroke={colors.receiveInk} strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" />
            <Rect x={104} y={222} width={92} height={5} rx={2.5} fill={colors.receiveInk} opacity={0.4} />
            <Rect x={104} y={232} width={64} height={5} rx={2.5} fill={colors.receiveInk} opacity={0.4} />
          </G>
        </Svg>
      </Animated.View>
    </View>
  );
}
