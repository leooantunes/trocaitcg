# Roteiro de QA — TrocaíTcg

`Q` = `node scripts/qa/android.mjs`. Senha de todas as contas QA: `qa-teste-123456` (ou `QA_PASSWORD`).
Avisos esperados no Expo Go (não são bug): `[push] canal não criado` e `[push] sem projectId do EAS` — push só existe em dev build.
Cada bloco: `Q mark` → passos → `Q screen <nome>` nos pontos marcados com 📸 → `Q logs` no fim.
"Tem que" = critério de aprovação; se falhar, é bug.

Cenários criados pelo seed para **qa.principal** (Cidade QA, loja "Loja QA Centro"):

| Conta | Papel |
|---|---|
| qa.duplo | match duplo 2×1 (tem Charizard + Gardevoir, quer Pikachu) |
| qa.loja | match duplo na mesma loja (tem Mewtwo, quer Eevee) |
| qa.sobusca / qa.sobusca2 | "só buscando" (têm Lucario / Gengar, não querem nada do principal) |
| qa.outracidade | mesmas cartas, outra cidade — **não pode** aparecer |
| qa.bloqueado | bloqueado pelo principal — **não pode** aparecer nos matches |
| qa.limite | já fez 20 propostas hoje — a 21ª tem que falhar com mensagem amigável |
| qa.excluir | conta descartável para testar "Excluir conta" |
| qa.vazio | conta sem perfil — cai no onboarding |

Trocas do principal: enviada (→ QA Duplo), recebida (de QA Loja), compra aceita (QA Só Busca, sem carta em troca), encontro marcado (QA Só Busca Dois), concluída (QA Duplo, com mensagem de 1000 caracteres), cancelada (QA Loja), e uma conversa com QA Bloqueado.

---

## A. Login e conta (sem sessão)

1. Na tela de login 📸. Tem que: Carto, logo, campos E-mail/Senha, "Entrar" desabilitado, "Política de privacidade".
2. Senha errada: e-mail `qa.principal@example.com`, senha `errada123` → Entrar. Tem que: "E-mail ou senha incorretos." (em português, sem código técnico).
3. "Política de privacidade" → abre o navegador na política (📸) → `key back` volta ao app.
4. "Ainda não tenho conta" → o botão vira "Criar conta"; "Já tenho conta" volta.

## B. Onboarding (qa.vazio)

1. Entrar com `qa.vazio@example.com`. Tem que cair em "Seu nome" (📸), não nas abas.
2. Nome com 1 letra → "Continuar" desabilitado. Nome `QA Vazio` → Continuar.
3. A cidade vem preenchida com "Aracaju": `tap "Cidade"` → `clear` → `type "Cidade QA"` (**nunca** deixe conta QA em cidade real — apareceria para usuários de verdade). Bairro opcional → "Começar a trocar". Tem que abrir Matches **com cabeçalho visível** (📸) e sem matches (estado vazio com texto que explica o que fazer).
4. Perfil → Sair. Tem que voltar para o login **com conteúdo** (📸 — tela em branco aqui já foi bug).
5. Rode o seed de novo no fim do QA (esta conta agora tem perfil).

## C. Matches (qa.principal)

1. Entrar com `qa.principal@example.com`. 📸. Tem que: cabeçalho "Trocas para você" + "Cidade QA"; hero "2 pessoas…"; filtros "Todos 4 · Match duplo 2 · Só buscando 2"; QA Duplo primeiro (2 × 1).
2. Tem que **não** existir "QA Outra Cidade" nem "QA Bloqueado" (role até o fim: `Q scroll down` + `screen`).
3. "Match duplo 2" → só QA Duplo e QA Loja. "Só buscando 2" → só QA Só Busca / Dois, com selo "tem N". "Todos 4" volta.
4. Busca: `tap "Filtrar matches"` → `type "lucario"` → só QA Só Busca. Busca sem acento tem que achar nomes com acento (ex.: `so busca`). Texto sem resultado → estado vazio com "Limpar filtros". Limpe.
5. "Na minha loja" → só QA Loja. Volta para "Cidade QA".
6. Puxar para atualizar (`Q scroll up` no topo) não pode quebrar a lista.

## D. Detalhe do match e proposta

1. Tocar em QA Duplo → tela do match 📸: "Buscando" (Charizard, Gardevoir) e "Passando" (Pikachu), botão "Propor troca", "Bloquear ou denunciar QA".
2. Desmarcar todas as cartas de "Buscando" → "Propor troca" tem que desabilitar. Marcar só Charizard e desmarcar Pikachu (compra) → tem que habilitar.
3. Propor → celebração → abre a conversa nova 📸 com mensagem do sistema sobre compra. `key back` até Matches.
4. QA Só Busca → propor (só "buscando", sem nada em troca) → tem que funcionar.
5. `key back` em cada tela tem que voltar uma tela; nas abas, não pode fechar o app de primeira sem estar na aba inicial.

## E. Conversas e status da troca

Aba Mensagens 📸 — tem que listar todas as trocas com selo de status.

1. **Recebida (QA Loja, "Proposta")**: abrir → botões "Recusar" / "Aceitar" → Aceitar. Tem que aparecer mensagem "Troca aceita!" e o passo "Aceita" verde.
2. Na mesma: "Marcar encontro" → `type "Loja QA sabado 15h"` → "Confirmar encontro" → "Encontro marcado: …".
3. "Troca feita!" → status concluído + confete 📸. Voltar e reabrir: confete não pode travar a tela.
4. **Enviada (QA Duplo)**: "Aguardando a outra pessoa responder." e sem botão Aceitar (só quem recebe aceita).
5. **Compra aceita (QA Só Busca)**: mensagem "Fecho por R$ 30…" visível; "Marcar encontro" disponível.
6. **Concluída com mensagem longa**: a bolha de 1000 caracteres tem que quebrar linha dentro da tela 📸 (nada cortado na lateral).
7. **Cancelada**: "Troca cancelada", sem botões de ação.
8. Enviar mensagem: campo "Mensagem" → `type "teste do QA"` → "Enviar". Tem que aparecer na hora, campo limpo, lista rolada para o fim. Teclado aberto: campo **acima** do teclado 📸.
9. Mensagem só com espaços → "Enviar" não faz nada.

## F. Segurança (UGC — exigência das duas lojas)

1. **Conversa com QA Bloqueado**: tem que mostrar faixa "Você bloqueou QA Bloqueado…" + "Desbloquear", sem campo de mensagem 📸.
2. "Desbloquear" → campo de mensagem volta. Botão "⋯" (rótulo "Bloquear ou denunciar …") → "Bloquear QA" → volta a faixa.
3. Numa conversa com QA Duplo: "⋯" → escolher motivo "Spam" → detalhes `teste QA` → "Enviar denúncia" → confirmação 📸. Tem que bloquear também (faixa aparece). Desbloqueie para não afetar os blocos seguintes.
4. Na tela do match: "Bloquear ou denunciar QA" abre a mesma folha; `key back` fecha a folha (não a tela).

## G. Minha lista

1. Aba Minha lista 📸: "Tenho repetidas · 3", "Procuro · 5", imagens das cartas carregadas.
2. Tocar numa carta → zoom com imagem grande; tocar/`key back` fecha.
3. Segurar uma carta (`Q longpress "<nome>"`) → alerta "Remover carta" → Cancelar (não remove).
4. "Adicionar repetida" → buscar `pikachu` → escolher uma → quantidade +/− → "Salvar na lista" → volta e a carta aparece. Repita em "Procuro".
5. Busca sem resultado (`zzzz`) → mensagem de nada encontrado, sem crash. Fechar com "Fechar".

## H. Perfil e exclusão de conta

1. Aba Perfil (qa.principal) 📸: nome, cidade, loja, contadores; "Sair", "Política de privacidade", "Fale com a gente", "Excluir conta", rodapé "feito pela SideQuest Studio… sem vínculo com Nintendo…".
2. "Fale com a gente" → abre app de e-mail (ou o seletor) — no emulador sem app de e-mail, não pode crashar.
3. Sair → login com conteúdo.
4. Entrar com `qa.excluir@example.com` → Perfil → "Excluir conta" → "Continuar" → "Excluir conta". Tem que voltar ao login. Tentar entrar de novo com qa.excluir → "E-mail ou senha incorretos." (conta apagada de verdade).

## I. Limite diário (qa.limite)

1. Entrar com `qa.limite@example.com` → QA Duplo nos matches → Propor troca. Tem que mostrar "Você chegou ao limite de 20 propostas em 24 horas…" em português, sem crash e sem conversa criada.

## R. Robustez (com qa.principal)

1. **Sem internet**: `Q net off` → trocar de aba, abrir conversa, enviar mensagem. Tem que mostrar erro amigável / estado "Tentar de novo", nunca tela branca nem crash. `Q net on` → "Tentar de novo" recupera.
2. **Processo morto**: abrir uma conversa → `Q key home` → `Q kill` → `Q open`. Tem que reabrir logado, sem crash.
3. **Fonte grande**: `Q font 1.3` → percorrer Matches, conversa, Perfil 📸. Texto pode quebrar linha, mas nada sobreposto nem botão inacessível. `Q font 1`.
4. **Paisagem**: `Q rotate on` 📸 (o app é retrato; em telas grandes o Android pode ignorar a trava — não pode quebrar). `Q rotate off`.
5. **Toque duplo**: tocar duas vezes rápido em "Propor troca" e em "Enviar" (`Q tap` duas vezes seguidas). Tem que criar **uma** troca / **uma** mensagem.
6. **Notificação negada**: `Q perm revoke notif` → abrir Mensagens. O app tem que seguir normal (push é opcional). `Q perm grant notif`.
7. **Animações ligadas**: `Q restore` e repetir A.1, C.1 e H.3 só com capturas (`adb exec-out screencap`), porque o `screen` não lê a tela com animação. Conteúdo tem que aparecer igual.

## Conta do revisor

`QA_REVIEWER_PASSWORD=… node --env-file=.env scripts/qa/seed.mjs --check` — tem que entrar, ter perfil, cartas e matches. **Não** faça fluxos destrutivos com ela.
