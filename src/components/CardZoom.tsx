import { useState } from 'react';
import { Image, Modal, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, ZoomIn } from 'react-native-reanimated';
import { cardImage } from '../lib/api';
import { DURATION, snappy } from '../lib/motion';
import type { Card } from '../lib/types';
import { colors, fonts } from '../theme';
import { CardThumb } from './CardThumb';

/**
 * Mostra a carta ampliada por cima da tela. Começa pela imagem leve (já em cache)
 * e troca para a de alta resolução quando ela termina de carregar.
 * Fecha com toque em qualquer lugar ou com o botão voltar do Android.
 */
export function CardZoom({ card, onClose, children }: {
  card: Card | null;
  onClose: () => void;
  /** Conteúdo extra abaixo do nome (ex.: quantidade, condição). */
  children?: React.ReactNode;
}) {
  const { width, height } = useWindowDimensions();
  // Proporção de carta (63×88 mm); limita pela altura em telas baixas.
  const cardWidth = Math.min(width * 0.82, (height * 0.62) / 1.4, 420);

  return (
    <Modal visible={!!card} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityRole="button" accessibilityLabel="Fechar carta ampliada">
        {card && <ZoomedCard key={card.id} card={card} width={cardWidth} extra={children} />}
        <Animated.Text entering={FadeIn.duration(DURATION.base).delay(200)} style={styles.hint}>
          Toque para fechar
        </Animated.Text>
      </Pressable>
    </Modal>
  );
}

function ZoomedCard({ card, width, extra }: { card: Card; width: number; extra?: React.ReactNode }) {
  const [highLoaded, setHighLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const low = cardImage(card, 'low');
  const high = cardImage(card, 'high');
  const height = width * 1.4;

  return (
    <View style={{ alignItems: 'center', gap: 16 }}>
      <Animated.View entering={snappy(ZoomIn)} style={styles.shadow}>
        {low && !failed ? (
          <View style={[styles.frame, { width, height, borderRadius: width * 0.045 }]}>
            {!highLoaded && (
              <Image source={{ uri: low }} style={StyleSheet.absoluteFill} resizeMode="cover" onError={() => setFailed(true)} />
            )}
            {high && (
              <Image
                source={{ uri: high }}
                style={[StyleSheet.absoluteFill, { opacity: highLoaded ? 1 : 0 }]}
                resizeMode="cover"
                onLoad={() => setHighLoaded(true)}
              />
            )}
          </View>
        ) : (
          <CardThumb card={card} width={width} />
        )}
      </Animated.View>
      <Animated.View entering={snappy(FadeInDown.delay(60))} style={{ alignItems: 'center', gap: 6, maxWidth: width }}>
        <Text style={styles.name} numberOfLines={2}>
          {card.name}
        </Text>
        <Text style={styles.set} numberOfLines={1}>
          {card.set_name}
        </Text>
        {extra}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(8, 9, 12, 0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  shadow: {
    shadowColor: '#000',
    shadowOpacity: 0.5,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
    elevation: 16,
  },
  frame: { overflow: 'hidden', backgroundColor: colors.surface },
  name: { fontFamily: fonts.display, fontSize: 22, color: colors.text, textAlign: 'center' },
  set: { fontFamily: fonts.body, fontSize: 14, color: colors.textSoft },
  hint: { position: 'absolute', bottom: 48, fontFamily: fonts.body, fontSize: 13, color: colors.textMuted },
});
