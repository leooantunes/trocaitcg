export const colors = {
  bg: '#121418',
  surface: '#1C1F26',
  surfaceAlt: '#15171C',
  border: '#2B2F38',
  borderStrong: '#3A3F4B',
  text: '#F2F1EC',
  textSoft: '#D6D8DE',
  textMuted: '#B9BCC6',
  textFaint: '#8F93A0',
  receive: '#5EE6A8', // você recebe
  receiveInk: '#0E2A1E',
  give: '#FFAE73', // você dá
  giveInk: '#3A1E08',
  danger: '#FF7A7A',
} as const;

export const fonts = {
  display: 'SpaceGrotesk_700Bold',
  displayMedium: 'SpaceGrotesk_600SemiBold',
  body: 'Inter_400Regular',
  bodyMedium: 'Inter_500Medium',
  bodySemi: 'Inter_600SemiBold',
  bodyBold: 'Inter_700Bold',
} as const;

export const radius = { sm: 8, md: 12, lg: 18, xl: 24, pill: 999 } as const;

/** Cor da "arte" da carta pelo tipo de energia (nomes em inglês, como vêm do TCGdex). */
const typeColors: Record<string, [string, string]> = {
  Fire: ['#E8553D', '#FFFFFF'],
  Water: ['#3B7DD8', '#FFFFFF'],
  Grass: ['#3E9B5B', '#FFFFFF'],
  Lightning: ['#E5B323', '#1A1405'],
  Psychic: ['#9B5BC9', '#FFFFFF'],
  Fighting: ['#B5653A', '#FFFFFF'],
  Darkness: ['#3A3F4B', '#FFFFFF'],
  Metal: ['#8A94A6', '#121418'],
  Dragon: ['#7A6A2E', '#FFFFFF'],
  Fairy: ['#E58AB8', '#2A0F1C'],
  Colorless: ['#C9C6BC', '#121418'],
};

export function cardColors(types?: string[] | null): [string, string] {
  const t = types?.[0];
  return (t && typeColors[t]) || ['#4A5060', '#FFFFFF'];
}
