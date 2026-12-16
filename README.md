# TrocaíTcg

App de trocas de cartas de Pokémon TCG entre colecionadores da mesma cidade ou loja.
Cada pessoa cadastra o que **tem repetido** e o que **procura**, e o app cruza as listas:
"3 pessoas em Aracaju têm o que você quer e querem o que você tem".

> App de fãs, sem vínculo com Nintendo, Creatures, GAME FREAK ou The Pokémon Company.

## Stack

| Camada | Tecnologia |
| --- | --- |
| App | Expo SDK 58, React Native 0.88, Expo Router, TypeScript |
| Dados no app | TanStack Query v5 (cache, atualização otimista, refetch ao voltar ao app) |
| Animações | Reanimated 4, react-native-svg, expo-haptics |
| Banco, login e tempo real | Supabase (Postgres + RLS, Auth, Realtime) |
| Backend | Node.js (`/server`): importa o catálogo de cartas do TCGdex |

## Estrutura

```
src/
  app/                    rotas (Expo Router)
    _layout.tsx           providers, fontes e proteção de rotas (Stack.Protected)
    login.tsx             entrar / criar conta
    onboarding.tsx        nome, cidade, bairro e loja (2 passos animados)
    (tabs)/index.tsx      matches perto de você
    (tabs)/lista.tsx      tenho repetidas / procuro
    (tabs)/mensagens.tsx  trocas em andamento
    (tabs)/perfil.tsx
    adicionar.tsx         busca no catálogo e adiciona à lista (modal)
    match/[userId].tsx    detalhe do match e proposta de troca
    trade/[id].tsx        chat em tempo real + status da troca
  components/             Carto (mascote), TabBar, CardThumb, Confetti...
  lib/                    supabase, api (queries e mutations), auth, tipos
supabase/
  migrations/             tabelas, RLS, funções find_matches e create_trade
  seed.sql                8 cartas de teste
server/                   sync do catálogo (Node)
```

## Como rodar

### 1. Supabase

1. Crie um projeto em supabase.com.
2. Aplique o esquema. Com a CLI: `supabase link` e depois `supabase db push`. Sem a CLI: cole
   `supabase/migrations/20261126000000_init.sql` no SQL Editor e rode.
3. Para testar sem o catálogo completo, rode também `supabase/seed.sql`.
4. Em **Authentication → Providers → Email**, desligue "Confirm email" durante o desenvolvimento
   se quiser entrar direto após criar a conta.

### 2. Catálogo de cartas (backend Node)

```bash
cd server
cp .env.example .env        # preencha SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY
npm install
npm run sync                # todas as coleções (rápido, sem tipo/raridade)
npm run sync:full           # inclui tipo, raridade e preço (mais lento)
npm run sync:prices         # só atualiza o preço de referência (Cardmarket, EUR); rode de tempos em tempos
npm run sync -- sv          # só coleções cujo id começa com "sv"
```

A service role key fica só no servidor; o app usa apenas a anon key.
O script usa a API pública do TCGdex (`/v2/{idioma}/sets` e `/v2/{idioma}/sets/{id}`).
Não consegui chamar a API de dentro do ambiente onde o projeto foi gerado, então confira a
primeira execução. Para agendar, rode `npm run sync` em um cron (GitHub Actions, Railway etc.)
depois de cada lançamento de coleção.

### 3. App

```bash
cp .env.example .env        # EXPO_PUBLIC_SUPABASE_URL e EXPO_PUBLIC_SUPABASE_ANON_KEY
npm install
npx expo start
```

Reanimated 4 e Worklets precisam de código nativo: use um **development build**
(`npx expo run:android` / `npx expo run:ios` ou EAS Build) se o Expo Go não tiver as mesmas versões.

Scripts úteis: `npm run typecheck`, `npx expo-doctor`, `npx expo install --fix`.

## Animações

- **Carto, o mascote**: flutua, pisca, acena (login, onboarding, perfil) e pula comemorando
  (proposta enviada, carta adicionada). Feito em SVG com props animadas.
- **Barra de abas**: pílula que desliza com mola até a aba ativa e ícone que "quica".
- **Listas**: cartões entram em cascata com mola; cartas da lista surgem com zoom e somem ao remover.
- **Cartas**: brilho holográfico passando nas miniaturas dos matches.
- **Match**: destaque que conta os matches e pulsa; seleção das cartas com check animado e barra
  de equilíbrio verde × laranja que se ajusta.
- **Troca**: confete ao propor e ao concluir; etapas que se preenchem; bolhas do chat entram
  do lado de quem enviou.
- **Toques**: todos os botões afundam com mola e dão vibração leve.

## Regras no banco

- `find_matches(p_scope)`: só retorna pessoas da mesma cidade (ou loja) que têm algo que você
  procura **e** procuram algo que você tem, ordenadas pelo equilíbrio da troca.
- `create_trade(...)`: cria troca, itens e mensagem inicial de uma vez, validando que as cartas
  estão nas listas certas.
- Status da troca só avança em transições válidas: proposta → aceita (só quem recebeu pode aceitar)
  → encontro marcado → concluída, ou cancelada. Cada mudança gera uma mensagem automática no chat.
- RLS: listas e perfis são visíveis para usuários logados (necessário para o cruzamento); trocas,
  itens e mensagens só para os dois participantes.

## Próximos passos sugeridos

- Preço médio em reais por carta (equilíbrio em R$).
- Notificações push quando surgir um match novo ou mensagem.
- Cadastro de cartas pela câmera.
- Avaliação entre usuários após a troca.
