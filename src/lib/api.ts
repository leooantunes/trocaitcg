import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from './supabase';
import type {
  Card,
  CardCondition,
  ListKind,
  Match,
  MatchScope,
  Message,
  Profile,
  Trade,
  TradeItem,
  TradeStatus,
  UserCard,
} from './types';

function unwrap<T>({ data, error }: { data: T | null; error: { message: string } | null }): T {
  if (error) throw new Error(error.message);
  return data as T;
}

async function currentUserId() {
  const { data } = await supabase.auth.getSession();
  const id = data.session?.user.id;
  if (!id) throw new Error('Sessão expirada');
  return id;
}

/** Chaves centralizadas para invalidar com segurança. */
export const keys = {
  profile: (id: string) => ['profile', id] as const,
  matches: (scope: MatchScope) => ['matches', scope] as const,
  myList: (kind: ListKind) => ['my-list', kind] as const,
  cardSearch: (q: string) => ['card-search', q] as const,
  trades: ['trades'] as const,
  trade: (id: string) => ['trade', id] as const,
  messages: (tradeId: string) => ['messages', tradeId] as const,
  blocks: ['blocks'] as const,
};

// ---------- Queries ----------

export const profileQuery = (userId: string) =>
  queryOptions({
    queryKey: keys.profile(userId),
    queryFn: async () =>
      unwrap<Profile | null>(await supabase.from('profiles').select('*').eq('id', userId).maybeSingle()),
  });

export const matchesQuery = (scope: MatchScope) =>
  queryOptions({
    queryKey: keys.matches(scope),
    queryFn: async () =>
      unwrap<Match[]>(await supabase.rpc('find_matches', { p_scope: scope })) ?? [],
  });

export const myListQuery = (kind: ListKind) =>
  queryOptions({
    queryKey: keys.myList(kind),
    queryFn: async () => {
      const userId = await currentUserId();
      return unwrap<UserCard[]>(
        await supabase
          .from('user_cards')
          .select('id, card_id, kind, quantity, condition, language, card:cards(id, name, set_name, types, image_url)')
          .eq('user_id', userId)
          .eq('kind', kind)
          .order('created_at', { ascending: false })
          .returns<UserCard[]>(),
      );
    },
  });

export const cardSearchQuery = (q: string) =>
  queryOptions({
    queryKey: keys.cardSearch(q),
    enabled: q.trim().length >= 2,
    staleTime: 5 * 60_000,
    queryFn: async () =>
      unwrap<Card[]>(
        await supabase
          .from('cards')
          .select('id, name, set_name, types, image_url')
          .ilike('name', `%${q.trim()}%`)
          .order('name')
          .limit(30),
      ),
  });

const tradeSelect =
  'id, proposer_id, receiver_id, status, meeting_place, created_at, updated_at,' +
  'proposer:profiles!trades_proposer_id_fkey(id, display_name, neighborhood),' +
  'receiver:profiles!trades_receiver_id_fkey(id, display_name, neighborhood)';

export const tradesQuery = () =>
  queryOptions({
    queryKey: keys.trades,
    queryFn: async () =>
      unwrap<Trade[]>(
        await supabase.from('trades').select(tradeSelect).order('updated_at', { ascending: false }).returns<Trade[]>(),
      ),
  });

export const tradeQuery = (id: string) =>
  queryOptions({
    queryKey: keys.trade(id),
    queryFn: async () => {
      // As duas buscas não dependem uma da outra: em paralelo, a tela abre em uma ida ao servidor.
      const [tradeRes, itemsRes] = await Promise.all([
        supabase.from('trades').select(tradeSelect).eq('id', id).single<Trade>(),
        supabase
          .from('trade_items')
          .select('id, from_user, to_user, card:cards(id, name, set_name, types, image_url)')
          .eq('trade_id', id)
          .returns<TradeItem[]>(),
      ]);
      return { trade: unwrap<Trade>(tradeRes), items: unwrap<TradeItem[]>(itemsRes) };
    },
  });

export const messagesQuery = (tradeId: string) =>
  queryOptions({
    queryKey: keys.messages(tradeId),
    queryFn: async () =>
      unwrap<Message[]>(
        await supabase.from('messages').select('*').eq('trade_id', tradeId).order('created_at'),
      ),
  });

// ---------- Mutations ----------

export function useSaveProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (p: Omit<Profile, 'id'>) => {
      const id = await currentUserId();
      return unwrap<Profile>(await supabase.from('profiles').upsert({ id, ...p }).select().single());
    },
    onSuccess: (profile) => {
      qc.setQueryData(keys.profile(profile.id), profile);
      qc.invalidateQueries({ queryKey: ['matches'] });
    },
  });
}

export function useAddToList() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      card_id: string;
      kind: ListKind;
      quantity: number;
      condition: CardCondition;
      language: string;
    }) => {
      const user_id = await currentUserId();
      unwrap(
        await supabase.from('user_cards').upsert({ user_id, ...input }, { onConflict: 'user_id,card_id,kind' }),
      );
    },
    onSuccess: (_d, input) => {
      qc.invalidateQueries({ queryKey: keys.myList(input.kind) });
      qc.invalidateQueries({ queryKey: ['matches'] });
    },
  });
}

/** Remoção otimista: o item some na hora com animação e volta se der erro. */
export function useRemoveFromList(kind: ListKind) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => unwrap(await supabase.from('user_cards').delete().eq('id', id)),
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: keys.myList(kind) });
      const previous = qc.getQueryData<UserCard[]>(keys.myList(kind));
      qc.setQueryData<UserCard[]>(keys.myList(kind), (old) => old?.filter((c) => c.id !== id));
      return { previous };
    },
    onError: (_e, _id, ctx) => qc.setQueryData(keys.myList(kind), ctx?.previous),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: keys.myList(kind) });
      qc.invalidateQueries({ queryKey: ['matches'] });
    },
  });
}

export function useCreateTrade() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { receiver: string; get: string[]; give: string[] }) =>
      unwrap<string>(
        await supabase.rpc('create_trade', {
          p_receiver: input.receiver,
          p_get: input.get,
          p_give: input.give,
        }),
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.trades }),
  });
}

export function useUpdateTradeStatus(tradeId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { status: TradeStatus; meeting_place?: string }) =>
      unwrap(await supabase.from('trades').update(input).eq('id', tradeId)),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.trade(tradeId) });
      qc.invalidateQueries({ queryKey: keys.trades });
    },
  });
}

/** Envio otimista: a bolha aparece animada antes da confirmação do servidor. */
export function useSendMessage(tradeId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: string) => {
      const sender_id = await currentUserId();
      return unwrap<Message>(
        await supabase.from('messages').insert({ trade_id: tradeId, sender_id, body }).select().single(),
      );
    },
    onMutate: async (body) => {
      const sender_id = await currentUserId();
      const temp: Message = {
        id: `temp-${Date.now()}`,
        trade_id: tradeId,
        sender_id,
        body,
        created_at: new Date().toISOString(),
      };
      qc.setQueryData<Message[]>(keys.messages(tradeId), (old) => [...(old ?? []), temp]);
      return { tempId: temp.id };
    },
    onSuccess: (msg, _b, ctx) =>
      qc.setQueryData<Message[]>(keys.messages(tradeId), (old) => {
        const withoutTemp = (old ?? []).filter((m) => m.id !== ctx?.tempId);
        return withoutTemp.some((m) => m.id === msg.id) ? withoutTemp : [...withoutTemp, msg];
      }),
    onError: (_e, _b, ctx) =>
      qc.setQueryData<Message[]>(keys.messages(tradeId), (old) => old?.filter((m) => m.id !== ctx?.tempId)),
  });
}

// ---------- Segurança entre usuários e conta (exigências da App Store) ----------

/** Ids das pessoas que eu bloqueei. */
export const myBlocksQuery = () =>
  queryOptions({
    queryKey: keys.blocks,
    queryFn: async () => {
      const rows = unwrap<{ blocked_id: string }[]>(await supabase.from('blocks').select('blocked_id'));
      return rows.map((r) => r.blocked_id);
    },
  });

function invalidateAfterBlock(qc: ReturnType<typeof useQueryClient>) {
  qc.invalidateQueries({ queryKey: keys.blocks });
  qc.invalidateQueries({ queryKey: ['matches'] });
  qc.invalidateQueries({ queryKey: keys.trades });
}

export function useBlockUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (blockedId: string) => {
      const blocker_id = await currentUserId();
      const { error } = await supabase.from('blocks').insert({ blocker_id, blocked_id: blockedId });
      // Já bloqueado (chave duplicada) não é erro para quem usa o app.
      if (error && error.code !== '23505') throw new Error(error.message);
    },
    onSuccess: () => invalidateAfterBlock(qc),
  });
}

export function useUnblockUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (blockedId: string) =>
      unwrap(await supabase.from('blocks').delete().eq('blocked_id', blockedId)),
    onSuccess: () => invalidateAfterBlock(qc),
  });
}

export type ReportReason = 'ofensivo' | 'golpe' | 'spam' | 'improprio' | 'outro';

/** Registra a denúncia e já bloqueia a pessoa. */
export function useReportUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { reportedId: string; reason: ReportReason; details?: string; tradeId?: string }) =>
      unwrap(
        await supabase.rpc('report_user', {
          p_reported: input.reportedId,
          p_reason: input.reason,
          p_details: input.details ?? null,
          p_trade: input.tradeId ?? null,
        }),
      ),
    onSuccess: () => invalidateAfterBlock(qc),
  });
}

/** Apaga a conta e tudo ligado a ela no servidor, depois encerra a sessão neste aparelho. */
export function useDeleteAccount() {
  return useMutation({
    mutationFn: async () => {
      unwrap(await supabase.rpc('delete_my_account'));
      // O login já não existe no servidor; só limpa a sessão local (o cache é limpo pelo AuthProvider).
      await supabase.auth.signOut({ scope: 'local' });
    },
  });
}

/** Imagem pequena do TCGdex. */
export function cardImage(card: Pick<Card, 'image_url'>, quality: 'low' | 'high' = 'low') {
  return card.image_url ? `${card.image_url}/${quality}.webp` : null;
}
