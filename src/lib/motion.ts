import type { ComplexAnimationBuilder } from 'react-native-reanimated';

/**
 * Tempos de animação do app, num só lugar. Para deixar tudo mais rápido ou
 * mais lento, ajuste os valores aqui.
 */
export const DURATION = {
  /** Textos, erros, trocas de conteúdo pequenas. */
  quick: 140,
  /** Entrada padrão de blocos e transições de layout. */
  base: 200,
  /** Entradas maiores (ex.: logo na tela de login). */
  slow: 280,
  /** Troca de aba. */
  tab: 100,
  /** Navegação entre telas (só iOS; no Android o sistema define). */
  screen: 250,
} as const;

/** Mola rápida, com pouco quique: assenta em ~250 ms. */
export const SPRING = { damping: 18, stiffness: 320 } as const;

/**
 * Atraso escalonado para itens de lista. Para no 8º item, para que listas
 * longas não demorem a aparecer.
 */
export function stagger(index: number, step = 30, base = 0) {
  return base + Math.min(index, 8) * step;
}

/**
 * Aplica a mola rápida a uma animação de entrada, saída ou layout do Reanimated.
 * Aceita a classe (`FadeInDown`) ou uma instância (`FadeInDown.delay(100)`).
 */
export function snappy(builder: { springify(...args: never[]): unknown }): ComplexAnimationBuilder {
  // A classe e a instância expõem a mesma API encadeável (springify/damping/stiffness),
  // mas os tipos genéricos do Reanimated não permitem descrever as duas formas juntas.
  const b = builder as unknown as ComplexAnimationBuilder;
  return b.springify().damping(SPRING.damping).stiffness(SPRING.stiffness);
}
