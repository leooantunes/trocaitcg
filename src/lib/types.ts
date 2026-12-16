export type ListKind = 'have' | 'want';
export type CardCondition = 'NM' | 'LP' | 'MP' | 'HP' | 'DMG';
export type TradeStatus = 'proposed' | 'accepted' | 'scheduled' | 'completed' | 'cancelled';

export interface Profile {
  id: string;
  display_name: string;
  city: string;
  neighborhood: string | null;
  store: string | null;
  created_at?: string;
}

/** Uma avaliação recebida, sem quem avaliou. */
export interface PublicReview {
  positive: boolean;
  tags: ReviewTag[];
  created_at: string;
}

export interface Card {
  id: string;
  name: string;
  set_name: string;
  types: string[] | null;
  image_url: string | null;
  /** Preço de referência (tendência Cardmarket, EUR). Nem toda carta tem. */
  price_eur?: number | null;
}

export interface UserCard {
  id: string;
  card_id: string;
  kind: ListKind;
  quantity: number;
  condition: CardCondition;
  language: string;
  /** Caminho no Storage (bucket card-photos) da foto da carta real. */
  photo_path: string | null;
  card: Card;
}

/** Como a outra pessoa descreveu uma carta que ela tem (para a tela de match). */
export interface ListingDetail {
  card_id: string;
  condition: CardCondition;
  language: string;
  photo_path: string | null;
}

export interface Reputation {
  user_id: string;
  completed: number;
  positive: number;
  reviews: number;
  top_tags: ReviewTag[];
}

export type ReviewTag = 'pontual' | 'carta_como_descrita' | 'gente_boa' | 'negociacao_justa';

export interface TradeReview {
  trade_id: string;
  positive: boolean;
  tags: ReviewTag[];
}

export interface StoreVisit {
  id: string;
  user_id: string;
  display_name: string;
  store: string;
  /** AAAA-MM-DD */
  visit_date: string;
  note: string | null;
}

export interface Match {
  user_id: string;
  display_name: string;
  neighborhood: string | null;
  store: string | null;
  get_cards: Card[];
  give_cards: Card[];
  get_count: number;
  give_count: number;
}

export interface Trade {
  id: string;
  proposer_id: string;
  receiver_id: string;
  status: TradeStatus;
  meeting_place: string | null;
  meeting_at: string | null;
  /** Quem precisa responder a proposta agora; null = receiver_id. */
  responder_id: string | null;
  created_at: string;
  updated_at: string;
  proposer: Pick<Profile, 'id' | 'display_name' | 'neighborhood'>;
  receiver: Pick<Profile, 'id' | 'display_name' | 'neighborhood'>;
}

export interface TradeItem {
  id: string;
  card: Card;
  from_user: string;
  to_user: string;
}

export interface Message {
  id: string;
  trade_id: string;
  sender_id: string | null;
  body: string;
  created_at: string;
}

export type MatchScope = 'city' | 'store';
