// Brand kit "Kape't Gatas": same colours as the website. Cream paper, walnut ink, terracotta REC.
export const C = {
  bg: '#f3ecdf', card: '#fbf7ef', deep: '#efe5d3', line: '#ddd0b9', ink: '#2a241d', dim: '#6f6455',
  acc: '#b04c2f', hot: '#9c3f25', ok: '#4f6b3a',
  amber: '#e3b04b', sky: '#a9c6dd', sage: '#a3b18a', paper: '#fbf7ef', tan: '#c9a97e',
};

export const F = {
  display: 'Fraunces_700Bold',
  displaySemi: 'Fraunces_600SemiBold',
  sans: 'InstrumentSans_400Regular',
  sansMed: 'InstrumentSans_500Medium',
  sansSemi: 'InstrumentSans_600SemiBold',
  sansBold: 'InstrumentSans_700Bold',
};

/** Flat hard offset shadow instead of a soft blur (brand rule). */
export const HARD = {
  shadowColor: C.ink, shadowOffset: { width: 3, height: 3 }, shadowOpacity: 1, shadowRadius: 0, elevation: 3,
} as const;

export const RADIUS = 20;
