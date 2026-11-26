export type ListKind = 'have' | 'want';
export type CardCondition = 'NM' | 'LP' | 'MP' | 'HP' | 'DMG';
export type TradeStatus = 'proposed' | 'accepted' | 'scheduled' | 'completed' | 'cancelled';

export interface Profile {
  id: string;
  display_name: string;
  city: string;
  neighborhood: string | null;
  store: string | null;
}

export interface Card {
  id: string;
  name: string;
  set_name: string;
  types: string[] | null;
  image_url: string | null;
}

export interface UserCard {
  id: string;
  card_id: string;
  kind: ListKind;
  quantity: number;
  condition: CardCondition;
  language: string;
  card: Card;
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
