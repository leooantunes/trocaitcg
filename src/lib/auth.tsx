import type { Session } from '@supabase/supabase-js';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { profileQuery } from './api';
import { supabase } from './supabase';

interface AuthState {
  session: Session | null;
  loading: boolean;
}

const AuthContext = createContext<AuthState>({ session: null, loading: true });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ session: null, loading: true });
  const qc = useQueryClient();
  const lastUserId = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    // As chaves de cache (lista, matches, trocas, mensagens) não levam o id do usuário.
    // Ao sair ou trocar de conta, limpa tudo para não mostrar dados da conta anterior.
    const apply = (session: Session | null) => {
      const userId = session?.user.id ?? null;
      if (lastUserId.current !== undefined && lastUserId.current !== userId) qc.clear();
      lastUserId.current = userId;
      setState({ session, loading: false });
    };
    // Se a sessão salva não puder ser lida, segue como deslogado em vez de travar na splash.
    supabase.auth
      .getSession()
      .then(({ data }) => apply(data.session))
      .catch(() => apply(null));
    const { data } = supabase.auth.onAuthStateChange((_event, session) => apply(session));
    return () => data.subscription.unsubscribe();
  }, [qc]);

  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);

export function useUserId() {
  const { session } = useAuth();
  return session?.user.id ?? null;
}

export function useMyProfile() {
  const userId = useUserId();
  return useQuery({ ...profileQuery(userId ?? ''), enabled: !!userId });
}
