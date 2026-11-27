---
name: qa-completo
description: Recria todas as contas e cenários de teste do TrocaíTcg no Supabase e percorre o app inteiro no emulador Android testando cada funcionalidade — procura crash, tela em branco, erro JS e qualquer coisa que faça a Apple ou a Google Play recusar o app. Use quando o usuário pedir "testa o app todo", "roda o QA", "teste completo", "vê se crasha", "testa antes de enviar pra loja", "regressão", "smoke test", "cria as contas de teste" ou similar.
---

# QA completo — TrocaíTcg

Objetivo: depois desta skill, dá para afirmar com evidência (capturas + log) que **nenhum fluxo do app crasha ou trava** e que **nada visível ao revisor da App Store / Google Play é motivo de recusa**. Bug achado tem tela, passo para reproduzir e causa.

## Regras

- **O banco é o de produção.** Só mexa nas contas `qa.*@example.com` (cidade "Cidade QA", invisível para usuários reais) através de `scripts/qa/seed.mjs`. Nunca apague, edite ou use para ações destrutivas a conta do revisor (`revisao.apple@example.com`) nem contas reais. Nada de service role.
- **Evidência ou nada.** Cada passo do roteiro termina com `screen` (captura + texto da tela). Olhe a captura (Read no PNG) sempre que o texto não bastar — tela em branco, layout quebrado e sobreposição só aparecem na imagem.
- **Log depois de cada bloco.** `mark` no começo, `logs` no fim. Qualquer `FATAL EXCEPTION`, erro JS ou tela vermelha é bug.
- **Bug achado:** reproduza duas vezes, ache a causa no código, corrija se for claro e local (seguindo AGENTS.md: docs da versão do Expo, lint e typecheck), e repita o bloco. Se a correção mudar produto/comportamento, pergunte antes. Não faça commit sem o usuário pedir.
- Responda em português.

## Ferramentas

- `node --env-file=.env scripts/qa/seed.mjs` — apaga e recria as 10 contas QA e todos os cenários (≈1 min). `--cleanup` só apaga; `--check` confere a conta do revisor (precisa `QA_REVIEWER_PASSWORD`).
- `node scripts/qa/android.mjs <comando>` — dirige o emulador: `setup`, `open`, `screen`, `tap`, `type`, `key`, `scroll`, `wait`, `mark`, `logs`, `net`, `font`, `rotate`, `kill`, `perm`, `restore`. Ajuda completa no topo do arquivo.
- Capturas e contas ficam em `.qa/` (ignorado pelo git).

## Fluxo

### 1. Preparar

1. Emulador ligado (`adb devices`; se não, abra pelo Android Studio — se o boot falhar com erro de GPU, `emulator -avd <nome> -gpu swiftshader_indirect`).
2. Metro rodando (`npx expo start --port 8081`), sem outro na porta.
3. `node scripts/qa/android.mjs setup` — **desliga as animações do sistema**. Sem isso o `uiautomator` não consegue ler a tela ("could not get idle state") por causa das animações contínuas do app. Isso também ativa o "reduzir movimento" do Reanimated, que é um cenário de acessibilidade real a testar.
4. `node --env-file=.env scripts/qa/seed.mjs` (defina `QA_REVIEWER_PASSWORD` para conferir a conta do revisor no mesmo passo). Confirme na saída: 4 matches na cidade, 1 na loja, e a conta do revisor entrando com dados.
5. `open --reload` e `wait "Entrar"` (ou o texto da tela atual). Se o app já estiver logado, saia pelo Perfil.

Dev build em vez de Expo Go: `QA_APP=dev` antes do comando (push só funciona em dev build).

### 2. Percorrer o roteiro

Siga [references/roteiro.md](references/roteiro.md) na ordem — cada bloco diz com que conta entrar, o que fazer e o que **tem** que aparecer. Não pule blocos: os cenários do seed são consumidos em sequência (ex.: aceitar a proposta recebida muda a lista de trocas).

Para digitar: `tap "<rótulo do campo>"` → `type "<texto>"` → `key back` (fecha o teclado). O `type` do adb não digita acentos/emoji: use textos ASCII e confira campos acentuados só pela captura.

### 3. Testes de robustez

Ainda no roteiro (bloco R): sem internet, processo morto em segundo plano, fonte grande, paisagem, voltar em todas as telas, toque duplo em botões de envio, permissão de notificação negada. Restaure tudo no fim com `restore`.

### 4. Conferir requisitos das lojas

Percorra [references/lojas.md](references/lojas.md): cada item diz o que a Apple/Google exige e como comprovar no app ou na configuração. Para a análise completa de configuração nativa, existem as skills `ios-readiness` e `android-readiness` — esta skill cobre o que se vê **rodando o app**.

iOS: em Windows não há simulador. O roteiro é o mesmo; rode-o num Mac (`npx expo run:ios`) ou num build de TestFlight quando possível e diga no relatório que iOS não foi exercitado.

### 5. Limpar

`node scripts/qa/android.mjs restore` (animações, fonte, rede, rotação). As contas QA podem ficar (são invisíveis para usuários reais); apague com `--cleanup` se o usuário preferir.

### 6. Relatório

1. **Veredito** em 1–2 frases: pode enviar para as lojas? O que bloqueia?
2. **Bugs** — tabela: gravidade (crash / bloqueia uso / recusa na loja / visual) · tela · passos · causa `arquivo:linha` · corrigido? (como verificou).
3. **Roteiro** — cada bloco: ✓ / ✗ / não testado (e por quê).
4. **Lojas** — itens de [lojas.md](references/lojas.md) que dependem do usuário (Play Console, App Store Connect).
5. **Não coberto** — iOS real, push em dev build, aparelhos físicos.
Capturas citadas pelo caminho completo em `.qa/shots/`.
