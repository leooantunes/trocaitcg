/**
 * Cria (ou recria do zero) as contas e cenários de QA do TrocaíTcg.
 *
 *   node --env-file=.env scripts/qa/seed.mjs            → apaga as contas QA e cria tudo de novo
 *   node --env-file=.env scripts/qa/seed.mjs --cleanup  → só apaga as contas QA
 *   node --env-file=.env scripts/qa/seed.mjs --check    → só confere se a conta do revisor entra e tem dados
 *
 * Usa só a chave pública (anon) e as regras normais do banco (RLS, RPCs): cada conta age
 * logada como ela mesma, igual ao app. Não precisa (e não deve usar) service role.
 *
 * Segurança: o banco é o de produção. Todas as contas QA usam e-mails qa.*@example.com
 * e moram em "Cidade QA", então não aparecem nos matches de usuários reais.
 * A conta do revisor (REVIEWER_EMAIL) nunca é apagada nem alterada aqui.
 */
import { createClient } from '@supabase/supabase-js';
import { mkdirSync, writeFileSync } from 'node:fs';

const URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
const KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
if (!URL || !KEY) {
  console.error('Faltam EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY. Rode com: node --env-file=.env scripts/qa/seed.mjs');
  process.exit(1);
}

const PASSWORD = process.env.QA_PASSWORD ?? 'qa-teste-123456';
const REVIEWER_EMAIL = process.env.QA_REVIEWER_EMAIL ?? 'revisao.apple@example.com';
const REVIEWER_PASSWORD = process.env.QA_REVIEWER_PASSWORD;
const CITY = 'Cidade QA';
const OTHER_CITY = 'Outra Cidade QA';
const STORE = 'Loja QA Centro';
const args = process.argv.slice(2);

/** Contas QA. `profile: null` = conta sem perfil (cai no onboarding). */
const ACCOUNTS = {
  principal: { name: 'QA Principal', neighborhood: 'Centro', store: STORE },
  duplo: { name: 'QA Duplo', neighborhood: 'Atalaia' },
  loja: { name: 'QA Loja', neighborhood: 'Jardins', store: STORE },
  sobusca: { name: 'QA Só Busca', neighborhood: 'Farolândia' },
  sobusca2: { name: 'QA Só Busca Dois', neighborhood: 'Siqueira Campos' },
  outracidade: { name: 'QA Outra Cidade', neighborhood: 'Boa Viagem', city: OTHER_CITY },
  bloqueado: { name: 'QA Bloqueado', neighborhood: 'Grageru' },
  limite: { name: 'QA Limite', neighborhood: 'Suíssa' },
  excluir: { name: 'QA Excluir', neighborhood: 'Inácio Barbosa' },
  vazio: null,
};
const email = (key) => `qa.${key}@example.com`;

function client() {
  return createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
}

function must(label, { data, error }) {
  if (error) throw new Error(`${label}: ${error.message}`);
  return data;
}

async function signIn(key) {
  const sb = client();
  const { data, error } = await sb.auth.signInWithPassword({ email: email(key), password: PASSWORD });
  return error ? null : { sb, id: data.user.id };
}

async function deleteAccount(key) {
  const s = await signIn(key);
  if (!s) return false;
  must(`excluir ${key}`, await s.sb.rpc('delete_my_account'));
  return true;
}

async function createAccount(key) {
  const sb = client();
  const data = must(`cadastro ${key}`, await sb.auth.signUp({ email: email(key), password: PASSWORD }));
  if (!data.session) throw new Error(`cadastro ${key}: sem sessão (confirmação de e-mail está ligada no Supabase?)`);
  const p = ACCOUNTS[key];
  if (p) {
    must(
      `perfil ${key}`,
      await sb.from('profiles').insert({
        id: data.user.id,
        display_name: p.name,
        city: p.city ?? CITY,
        neighborhood: p.neighborhood,
        store: p.store ?? null,
      }),
    );
  }
  return { sb, id: data.user.id };
}

/** Uma carta com imagem para cada nome, para as telas ficarem parecidas com o uso real. */
async function pickCards(sb) {
  const names = ['Pikachu', 'Charizard', 'Gardevoir', 'Mewtwo', 'Eevee', 'Lucario', 'Gengar', 'Snorlax'];
  const out = {};
  for (const n of names) {
    const rows = must(
      `carta ${n}`,
      await sb.from('cards').select('id, name').ilike('name', n).not('image_url', 'is', null).order('id', { ascending: false }).limit(1),
    );
    if (!rows.length) throw new Error(`nenhuma carta "${n}" com imagem no catálogo`);
    out[n] = rows[0].id;
  }
  return out;
}

async function list(acc, kind, cardIds) {
  if (!cardIds.length) return;
  must(
    `lista ${kind}`,
    await acc.sb.from('user_cards').insert(cardIds.map((card_id) => ({ user_id: acc.id, card_id, kind }))),
  );
}

async function propose(from, to, get, give = []) {
  return must('proposta', await from.sb.rpc('create_trade', { p_receiver: to.id, p_get: get, p_give: give }));
}

async function setStatus(acc, tradeId, status, meeting_place) {
  const patch = meeting_place ? { status, meeting_place } : { status };
  must(`status ${status}`, await acc.sb.from('trades').update(patch).eq('id', tradeId));
}

async function say(acc, tradeId, body) {
  must('mensagem', await acc.sb.from('messages').insert({ trade_id: tradeId, sender_id: acc.id, body }));
}

async function cleanup() {
  let n = 0;
  for (const key of Object.keys(ACCOUNTS)) if (await deleteAccount(key)) n++;
  console.log(`Contas QA apagadas: ${n}`);
}

async function checkReviewer() {
  if (!REVIEWER_PASSWORD) {
    console.log(`(conta do revisor não conferida: defina QA_REVIEWER_PASSWORD para checar ${REVIEWER_EMAIL})`);
    return;
  }
  const sb = client();
  const { data, error } = await sb.auth.signInWithPassword({ email: REVIEWER_EMAIL, password: REVIEWER_PASSWORD });
  if (error) {
    console.log(`✗ Conta do revisor NÃO entra (${error.message}) — a Apple/Google vão recusar o app.`);
    process.exitCode = 1;
    return;
  }
  const profile = must('perfil revisor', await sb.from('profiles').select('display_name, city').eq('id', data.user.id).maybeSingle());
  const cards = must('lista revisor', await sb.from('user_cards').select('id').eq('user_id', data.user.id));
  const matches = must('matches revisor', await sb.rpc('find_matches', { p_scope: 'city' }));
  const ok = profile && cards.length > 0 && matches.length > 0;
  console.log(
    `${ok ? '✓' : '✗'} Conta do revisor: perfil ${profile ? `${profile.display_name} (${profile.city})` : 'AUSENTE'}, ` +
      `${cards.length} cartas na lista, ${matches.length} matches`,
  );
  if (!ok) process.exitCode = 1;
}

async function seed() {
  await cleanup();
  const a = {};
  for (const key of Object.keys(ACCOUNTS)) a[key] = await createAccount(key);
  const c = await pickCards(a.principal.sb);
  const { Pikachu, Charizard, Gardevoir, Mewtwo, Eevee, Lucario, Gengar, Snorlax } = c;

  // Listas — o principal é quem você usa para testar.
  await list(a.principal, 'have', [Pikachu, Eevee, Snorlax]);
  await list(a.principal, 'want', [Charizard, Gardevoir, Mewtwo, Lucario, Gengar]);
  await list(a.duplo, 'have', [Charizard, Gardevoir]); // match duplo 2×1
  await list(a.duplo, 'want', [Pikachu]);
  await list(a.loja, 'have', [Mewtwo]); // match duplo na mesma loja
  await list(a.loja, 'want', [Eevee]);
  await list(a.sobusca, 'have', [Lucario]); // só buscando (não quer nada do principal)
  await list(a.sobusca2, 'have', [Gengar]);
  await list(a.sobusca2, 'want', [Charizard]);
  await list(a.outracidade, 'have', [Charizard, Gardevoir]); // outra cidade: NÃO pode aparecer
  await list(a.outracidade, 'want', [Pikachu]);
  await list(a.bloqueado, 'have', [Gardevoir]); // bloqueado: NÃO pode aparecer
  await list(a.bloqueado, 'want', [Snorlax]);
  await list(a.limite, 'want', [Charizard]);
  await list(a.excluir, 'have', [Pikachu]);
  await list(a.excluir, 'want', [Charizard]);

  // Trocas do principal, uma em cada estado.
  const t = {};
  t.enviada = await propose(a.principal, a.duplo, [Charizard], [Pikachu]);
  await say(a.principal, t.enviada, 'Oi! Topa trocar? Posso levar na loja no sábado.');

  t.recebida = await propose(a.loja, a.principal, [Eevee], [Mewtwo]);
  await say(a.loja, t.recebida, 'Vi que você tem o Eevee, troco pelo meu Mewtwo 🙂');

  t.compra = await propose(a.principal, a.sobusca, [Lucario]); // sem carta em troca (compra)
  await setStatus(a.sobusca, t.compra, 'accepted');
  await say(a.sobusca, t.compra, 'Fecho por R$ 30. Onde fica bom pra você?');

  t.marcada = await propose(a.principal, a.sobusca2, [Gengar]);
  await setStatus(a.sobusca2, t.marcada, 'accepted');
  await setStatus(a.principal, t.marcada, 'scheduled', `${STORE}, sábado 15h`);

  t.concluida = await propose(a.principal, a.duplo, [Gardevoir], [Pikachu]);
  await setStatus(a.duplo, t.concluida, 'accepted');
  await setStatus(a.duplo, t.concluida, 'scheduled', STORE);
  await setStatus(a.principal, t.concluida, 'completed');
  await say(a.duplo, t.concluida, 'Valeu pela troca!');
  // Mensagem longa (limite de 1000 caracteres) para testar quebra de layout.
  await say(a.principal, t.concluida, ('Mensagem longa de teste com acentuação, emoji 🎴⚡ e palavras compridas. ').repeat(13).slice(0, 1000));

  t.cancelada = await propose(a.principal, a.loja, [Mewtwo], [Eevee]);
  await setStatus(a.principal, t.cancelada, 'cancelled');

  t.bloqueada = await propose(a.bloqueado, a.principal, [Snorlax], [Gardevoir]);
  await say(a.bloqueado, t.bloqueada, 'Oi, ainda tem o Snorlax?');
  must('bloqueio', await a.principal.sb.from('blocks').insert({ blocker_id: a.principal.id, blocked_id: a.bloqueado.id }));

  // Limite diário: 20 propostas nas últimas 24h → a próxima, pelo app, tem que dar erro amigável.
  for (let i = 0; i < 20; i++) await propose(a.limite, a.duplo, [Charizard]);

  // Confere o que os matches do principal devolvem, igual à tela inicial.
  const matches = must('matches', await a.principal.sb.rpc('find_matches', { p_scope: 'city' }));
  const storeMatches = must('matches loja', await a.principal.sb.rpc('find_matches', { p_scope: 'store' }));
  const names = (rows) => rows.map((r) => r.display_name ?? r.other_name ?? r.name ?? JSON.stringify(r)).join(', ');
  console.log(`Matches do principal na cidade (${matches.length}): ${names(matches)}`);
  console.log(`Matches do principal na loja (${storeMatches.length}): ${names(storeMatches)}`);

  const accounts = Object.keys(ACCOUNTS).map((k) => ({ conta: k, email: email(k), senha: PASSWORD, id: a[k].id }));
  mkdirSync('.qa', { recursive: true });
  writeFileSync('.qa/accounts.json', JSON.stringify({ criadoEm: new Date().toISOString(), cartas: c, trocas: t, contas: accounts }, null, 2));
  console.table(accounts.map(({ conta, email: e }) => ({ conta, email: e })));
  console.log(`Senha de todas as contas QA: ${PASSWORD}`);
  console.log('Detalhes (ids das trocas e cartas) em .qa/accounts.json');
}

try {
  if (args.includes('--cleanup')) await cleanup();
  else if (args.includes('--check')) await checkReviewer();
  else {
    await seed();
    await checkReviewer();
  }
} catch (e) {
  console.error('✗', e instanceof Error ? e.message : e);
  process.exit(1);
}
