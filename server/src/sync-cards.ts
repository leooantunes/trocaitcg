/**
 * Importa o catálogo de cartas do TCGdex (https://tcgdex.dev) para a tabela public.cards.
 *
 *   npm run sync          → todas as coleções, dados básicos (nome, coleção, número, imagem)
 *   npm run sync:full     → também busca tipo, raridade e preço de cada carta (bem mais lento)
 *   npm run sync:prices   → só atualiza o preço de referência (Cardmarket, EUR) de cada carta
 *   npm run sync -- sv03  → só as coleções cujo id começa com "sv03"
 *
 * Roda com a SERVICE ROLE key (ignora RLS). Nunca coloque essa chave no app.
 */
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = required('SUPABASE_URL');
const SERVICE_KEY = required('SUPABASE_SERVICE_ROLE_KEY');
const LANG = process.env.TCGDEX_LANG ?? 'en';
const API = `https://api.tcgdex.net/v2/${LANG}`;

const args = process.argv.slice(2);
const FULL = args.includes('--full');
const PRICES = FULL || args.includes('--prices');
const FILTER = args.find((a) => !a.startsWith('--'));

const supabase = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

interface SetBrief {
  id: string;
  name: string;
}
interface CardBrief {
  id: string;
  localId: string;
  name: string;
  image?: string;
}
interface SetFull extends SetBrief {
  cards: CardBrief[];
}
interface CardFull extends CardBrief {
  rarity?: string;
  types?: string[];
  pricing?: { cardmarket?: { trend?: number | null; avg?: number | null } | null };
}

interface CardRow {
  id: string;
  name: string;
  set_id: string;
  set_name: string;
  local_id: string;
  image_url: string | null;
  rarity?: string | null;
  types?: string[];
  price_eur?: number | null;
  price_updated_at?: string | null;
  updated_at: string;
}

function required(name: string) {
  const v = process.env[name];
  if (!v) {
    console.error(`Falta a variável ${name} no server/.env (veja .env.example).`);
    process.exit(1);
  }
  return v;
}

async function get<T>(path: string, attempt = 1): Promise<T> {
  const res = await fetch(`${API}${path}`);
  if (res.status === 429 || res.status >= 500) {
    if (attempt > 4) throw new Error(`${path}: HTTP ${res.status}`);
    await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
    return get<T>(path, attempt + 1);
  }
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return res.json() as Promise<T>;
}

/** Executa `fn` em paralelo, no máximo `limit` por vez. */
async function pool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

async function upsert(rows: CardRow[]) {
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await supabase.from('cards').upsert(rows.slice(i, i + 500), { onConflict: 'id' });
    if (error) throw new Error(error.message);
  }
}

async function main() {
  const sets = (await get<SetBrief[]>('/sets')).filter((s) => !FILTER || s.id.startsWith(FILTER));
  console.log(`TCGdex (${LANG}): ${sets.length} coleções${FULL ? ', com tipos, raridade e preço' : PRICES ? ', com preço' : ''}`);

  let total = 0;
  for (const [n, brief] of sets.entries()) {
    const set = await get<SetFull>(`/sets/${encodeURIComponent(brief.id)}`);
    const now = new Date().toISOString();

    let rows: CardRow[] = (set.cards ?? []).map((c) => ({
      id: c.id,
      name: c.name,
      set_id: set.id,
      set_name: set.name,
      local_id: c.localId,
      image_url: c.image ?? null,
      updated_at: now,
    }));

    if (PRICES && rows.length) {
      const details = await pool(rows, 8, (r) =>
        get<CardFull>(`/cards/${encodeURIComponent(r.id)}`).catch(() => null),
      );
      rows = rows.map((r, i) => {
        const d = details[i];
        if (!d) return r; // a busca falhou: não apaga o que já está no banco
        const price = d.pricing?.cardmarket?.trend ?? d.pricing?.cardmarket?.avg ?? null;
        return {
          ...r,
          ...(FULL ? { rarity: d.rarity ?? null, types: d.types ?? [] } : {}),
          price_eur: typeof price === 'number' && price > 0 ? Math.round(price * 100) / 100 : null,
          price_updated_at: now,
        };
      });
    }

    await upsert(rows);
    total += rows.length;
    console.log(`[${n + 1}/${sets.length}] ${set.name}: ${rows.length} cartas`);
  }
  console.log(`Pronto: ${total} cartas sincronizadas.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
