/** "€ 1,25" — preço de referência do Cardmarket. */
export function formatEur(value: number) {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'EUR' });
}

/** Soma os preços conhecidos; `missing` conta as cartas sem preço. */
export function sumPrices(ids: string[], prices: Record<string, number | null | undefined>) {
  let total = 0;
  let missing = 0;
  for (const id of ids) {
    const p = prices[id];
    if (typeof p === 'number') total += p;
    else missing += 1;
  }
  return { total, missing };
}

/** Data local no formato do banco (AAAA-MM-DD), sem passar por UTC. */
export function isoDate(d: Date) {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

/** "Hoje", "Amanhã" ou "sáb., 20/12". */
export function dayLabel(d: Date) {
  const today = new Date();
  const tomorrow = new Date();
  tomorrow.setDate(today.getDate() + 1);
  if (isoDate(d) === isoDate(today)) return 'Hoje';
  if (isoDate(d) === isoDate(tomorrow)) return 'Amanhã';
  return d.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' });
}

/** Próximos `n` dias a partir de hoje (meia-noite local). */
export function nextDays(n: number) {
  const base = new Date();
  base.setHours(0, 0, 0, 0);
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(base);
    d.setDate(base.getDate() + i);
    return d;
  });
}

/** "2026-12-20" → Date local (meia-noite), sem o deslocamento de fuso do `new Date(iso)`. */
export function parseIsoDate(s: string) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}
