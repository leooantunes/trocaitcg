# Requisitos das lojas — o que comprovar rodando o app

Motivos de recusa que o revisor encontra **usando** o app. Para cada item: regra, como comprovar, onde está no app.
As regras mudam: em caso de dúvida, confira as [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/) e a [Central de políticas da Google Play](https://play.google/developer-content-policy/).

| # | Exigência | Loja | Como comprovar | Bloco do roteiro |
|---|---|---|---|---|
| 1 | Sem crash, tela em branco ou travamento em nenhum fluxo | Apple 2.1 · Play (Android vitals) | `logs` limpo em todos os blocos; nenhuma captura vazia | todos |
| 2 | Revisor consegue entrar (conta demo funcionando, sem confirmação de e-mail/2FA) | Apple 2.1 · Play "Acesso ao app" | `seed.mjs --check` ✓ e login manual com a conta do revisor | Conta do revisor |
| 3 | Excluir conta **dentro do app**, apagando de verdade | Apple 5.1.1(v) · Play | H.4: conta some e não entra mais | H |
| 4 | URL web para excluir conta sem o app | Play | `curl -I https://sidequeststud-io.netlify.app/apps/trocaitcg/excluir-conta` → 200 | — |
| 5 | Política de privacidade acessível no app (login e perfil) | Apple 5.1.1 · Play | A.3 e H.1 abrem a URL | A, H |
| 6 | Conteúdo de usuários: denunciar, bloquear, contato do desenvolvedor | Apple 1.2 · Play UGC | F.1–F.4 e "Fale com a gente" | F, H |
| 7 | Nenhum botão sem ação, "em breve", placeholder ou texto de debug visível | Apple 2.1/2.3 · Play qualidade mínima | olhar todas as capturas; nada de "TODO", "lorem", mensagens técnicas em inglês | todos |
| 8 | Erros em português e compreensíveis (sem stack trace, código SQL ou JSON na tela) | Apple 2.1 | A.2, I.1, R.1 | A, I, R |
| 9 | Funciona sem internet de forma digna (mensagem e retomada) | Apple 2.1 | R.1 | R |
| 10 | Push opcional: app funciona com notificação negada | Apple 4.5.4 · Play | R.6 | R |
| 11 | Propriedade intelectual: aviso de app de fãs sem vínculo com Nintendo/The Pokémon Company | Apple 5.2 · Play IP | rodapé do Perfil (H.1); nada de logo oficial no ícone | H |
| 12 | Compra de cartas acontece fora do app, entre pessoas (bem físico) — sem pagamento digital dentro do app | Apple 3.1.3(e)/3.1.5 · Play Payments | nenhum fluxo de pagamento in-app; "compra" só combina na conversa | D, E |
| 13 | Encontros presenciais: conteúdo não sugere menores sem responsável / não é app de encontros | Apple 1.1 · Play público-alvo | texto da política (13–17 com responsável) | — |
| 14 | Acessibilidade básica: botões só de ícone com rótulo (TalkBack/VoiceOver) | Apple (recomendado) · Play relatório pré-lançamento | `screen` lista rótulos: "Enviar", "Fechar", "Bloquear ou denunciar …" | todos |
| 15 | Fonte grande e "reduzir movimento" não quebram telas | Apple (acessibilidade) · Play | R.3 e todo o roteiro (animações desligadas = reduzir movimento) | R |

Fora do alcance desta skill (configuração e painéis — use `ios-readiness` / `android-readiness`): privacy manifest, Segurança dos dados, classificação etária, `targetSdk`, permissões no manifesto, credenciais de push, capturas da ficha da loja.
