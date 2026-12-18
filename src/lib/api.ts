import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from './supabase';
import type {
  Card,
  CardCondition,
  ListingDetail,
  ListKind,
  Match,
  MatchScope,
  Message,
  Profile,
  PublicReview,
  Reputation,
  ReviewTag,
  StoreVisit,
  Trade,
  TradeItem,
  TradeReview,
  TradeStatus,
  UserCard,
} from './types';

const CARD_FIELDS = 'id, name, set_name, types, image_url, price_eur';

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
  reputation: (ids: string[]) => ['reputation', [...ids].sort().join(',')] as const,
  myReview: (tradeId: string) => ['my-review', tradeId] as const,
  stores: (city: string) => ['stores', city.trim().toLowerCase()] as const,
  agenda: ['agenda'] as const,
  listings: (userId: string) => ['listings', userId] as const,
  cardPrices: (ids: string[]) => ['card-prices', [...ids].sort().join(',')] as const,
  photoUrls: (paths: string[]) => ['photo-urls', [...paths].sort().join(',')] as const,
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
          .select(`id, card_id, kind, quantity, condition, language, photo_path, card:cards(${CARD_FIELDS})`)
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
          .select(CARD_FIELDS)
          .ilike('name', `%${q.trim()}%`)
          .order('name')
          .limit(30),
      ),
  });

const tradeSelect =
  'id, proposer_id, receiver_id, status, meeting_place, meeting_at, responder_id, created_at, updated_at,' +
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
          .select(`id, from_user, to_user, card:cards(${CARD_FIELDS})`)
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

/** Várias cartas de uma vez, com a mesma condição e idioma. */
export function useAddManyToList() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { card_ids: string[]; kind: ListKind; condition: CardCondition; language: string }) => {
      const user_id = await currentUserId();
      const rows = input.card_ids.map((card_id) => ({
        user_id,
        card_id,
        kind: input.kind,
        quantity: 1,
        condition: input.condition,
        language: input.language,
      }));
      unwrap(await supabase.from('user_cards').upsert(rows, { onConflict: 'user_id,card_id,kind' }));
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
    mutationFn: async (id: string) => {
      const item = qc.getQueryData<UserCard[]>(keys.myList(kind))?.find((c) => c.id === id);
      unwrap(await supabase.from('user_cards').delete().eq('id', id));
      // Foto órfã: apaga depois; se falhar, só sobra um arquivo sem uso.
      if (item?.photo_path) await supabase.storage.from(PHOTO_BUCKET).remove([item.photo_path]).catch(() => {});
    },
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
    mutationFn: async (input: { status: TradeStatus; meeting_place?: string; meeting_at?: string | null }) =>
      unwrap(await supabase.from('trades').update(input).eq('id', tradeId)),
    onSuccess: (_d, input) => {
      qc.invalidateQueries({ queryKey: keys.trade(tradeId) });
      qc.invalidateQueries({ queryKey: keys.trades });
      // Concluir tira as cartas das listas no servidor; o app precisa recarregar.
      if (input.status === 'completed') {
        qc.invalidateQueries({ queryKey: ['my-list'] });
        qc.invalidateQueries({ queryKey: ['matches'] });
        qc.invalidateQueries({ queryKey: ['reputation'] });
      }
    },
  });
}

/** Contraproposta: troca as cartas da proposta e passa a vez para a outra pessoa. */
export function useCounterTrade(tradeId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { get: string[]; give: string[] }) =>
      unwrap(await supabase.rpc('counter_trade', { p_trade: tradeId, p_get: input.get, p_give: input.give })),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.trade(tradeId) });
      qc.invalidateQueries({ queryKey: keys.trades });
    },
  });
}

// ---------- Reputação ----------

export const reputationQuery = (userIds: string[]) =>
  queryOptions({
    queryKey: keys.reputation(userIds),
    enabled: userIds.length > 0,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const rows = unwrap<Reputation[]>(await supabase.rpc('reputation', { p_users: userIds })) ?? [];
      return Object.fromEntries(rows.map((r) => [r.user_id, r])) as Record<string, Reputation>;
    },
  });

/** Avaliações que a pessoa recebeu (as mais recentes primeiro), sem quem avaliou. */
export const userReviewsQuery = (userId: string) =>
  queryOptions({
    queryKey: ['user-reviews', userId] as const,
    enabled: !!userId,
    queryFn: async () => unwrap<PublicReview[]>(await supabase.rpc('user_reviews', { p_user: userId })) ?? [],
  });

export const myReviewQuery = (tradeId: string) =>
  queryOptions({
    queryKey: keys.myReview(tradeId),
    queryFn: async () => {
      const userId = await currentUserId();
      return unwrap<TradeReview | null>(
        await supabase
          .from('trade_reviews')
          .select('trade_id, positive, tags')
          .eq('trade_id', tradeId)
          .eq('reviewer_id', userId)
          .maybeSingle(),
      );
    },
  });

export function useReviewTrade(tradeId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { positive: boolean; tags: ReviewTag[] }) =>
      unwrap(await supabase.rpc('review_trade', { p_trade: tradeId, p_positive: input.positive, p_tags: input.tags })),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.myReview(tradeId) });
      qc.invalidateQueries({ queryKey: ['reputation'] });
      qc.invalidateQueries({ queryKey: ['user-reviews'] });
    },
  });
}

// ---------- Lojas e agenda ----------

/** Lojas que outros jogadores da cidade já usam, da mais comum à menos. */
export const storesInCityQuery = (city: string) =>
  queryOptions({
    queryKey: keys.stores(city),
    enabled: city.trim().length >= 2,
    staleTime: 10 * 60_000,
    queryFn: async () =>
      unwrap<{ store: string; players: number }[]>(await supabase.rpc('stores_in_city', { p_city: city.trim() })) ?? [],
  });

export const agendaQuery = () =>
  queryOptions({
    queryKey: keys.agenda,
    queryFn: async () => unwrap<StoreVisit[]>(await supabase.rpc('store_agenda')) ?? [],
  });

export function usePlanVisit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { store: string; date: string; note?: string }) =>
      unwrap<string>(
        await supabase.rpc('plan_store_visit', { p_store: input.store, p_date: input.date, p_note: input.note ?? null }),
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.agenda }),
  });
}

export function useCancelVisit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => unwrap(await supabase.from('store_visits').delete().eq('id', id)),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.agenda }),
  });
}

// ---------- Detalhes de um match: condição, foto e preço ----------

/** Como a pessoa descreveu as repetidas dela (condição, idioma, foto). */
export const listingsQuery = (userId: string, cardIds: string[]) =>
  queryOptions({
    queryKey: [...keys.listings(userId), [...cardIds].sort().join(',')],
    enabled: cardIds.length > 0,
    queryFn: async () => {
      const rows = unwrap<ListingDetail[]>(
        await supabase
          .from('user_cards')
          .select('card_id, condition, language, photo_path')
          .eq('user_id', userId)
          .eq('kind', 'have')
          .in('card_id', cardIds),
      );
      return Object.fromEntries(rows.map((r) => [r.card_id, r])) as Record<string, ListingDetail>;
    },
  });

/** Preço de referência das cartas (find_matches não traz o preço). */
export const cardPricesQuery = (cardIds: string[]) =>
  queryOptions({
    queryKey: keys.cardPrices(cardIds),
    enabled: cardIds.length > 0,
    staleTime: 60 * 60_000,
    queryFn: async () => {
      const rows = unwrap<{ id: string; price_eur: number | null }[]>(
        await supabase.from('cards').select('id, price_eur').in('id', cardIds),
      );
      return Object.fromEntries(rows.map((r) => [r.id, r.price_eur])) as Record<string, number | null>;
    },
  });

// ---------- Fotos das cartas (Storage) ----------

const PHOTO_BUCKET = 'card-photos';

/** Links temporários (1 h) para as fotos; o bucket é privado. */
export const photoUrlsQuery = (paths: string[]) =>
  queryOptions({
    queryKey: keys.photoUrls(paths),
    enabled: paths.length > 0,
    staleTime: 50 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.storage.from(PHOTO_BUCKET).createSignedUrls(paths, 3600);
      if (error) throw new Error(error.message);
      return Object.fromEntries(
        (data ?? []).filter((d) => d.signedUrl && d.path).map((d) => [d.path as string, d.signedUrl]),
      ) as Record<string, string>;
    },
  });

/** Envia (ou troca) a foto de uma carta da lista. `uri: null` remove a foto. */
export function useSetCardPhoto(kind: ListKind) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { item: UserCard; uri: string | null; mimeType?: string }) => {
      const userId = await currentUserId();
      let path: string | null = null;
      if (input.uri) {
        const mime = input.mimeType ?? 'image/jpeg';
        // O bucket só aceita estes; HEIC (padrão do iPhone) chegaria aqui se a conversão falhasse.
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(mime)) {
          throw new Error('Formato de foto não suportado. Tente tirar a foto pelo app ou escolher outra.');
        }
        const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
        path = `${userId}/${input.item.id}-${Date.now()}.${ext}`;
        const body = await (await fetch(input.uri)).arrayBuffer();
        const up = await supabase.storage.from(PHOTO_BUCKET).upload(path, body, { contentType: mime });
        if (up.error) throw new Error(up.error.message);
      }
      const res = await supabase.from('user_cards').update({ photo_path: path }).eq('id', input.item.id);
      if (res.error) {
        if (path) await supabase.storage.from(PHOTO_BUCKET).remove([path]);
        throw new Error(res.error.message);
      }
      // A foto antiga só sai depois que a nova está gravada.
      if (input.item.photo_path) await supabase.storage.from(PHOTO_BUCKET).remove([input.item.photo_path]);
      return path;
    },
    // A carta pode ser da outra lista (foto recuperada depois de o Android encerrar o app).
    onSuccess: (_path, input) => qc.invalidateQueries({ queryKey: keys.myList(input.item.kind ?? kind) }),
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
