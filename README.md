# Squadia — Gestão multidisciplinar do futebol (v4)

Evolução do Dashboard de Plantel do SSA FC. Todos os departamentos trabalham sobre o **mesmo atleta** (ficha única), e cada profissional vê **só o que precisa**.

**Os 5 pilares:**

- **Performance:** carga interna (PSE × min), ACWR, GPS, testes físicos e microciclo.
- **Saúde:** lesões, linha de retorno ao esporte validada por etapa, prontuário e exames.
- **Nutrição:** planos individuais, estratégias de jogo e viagem, registro diário pelo atleta.
- **Recuperação:** questionário diário (wellness), sono e Recovery Score.
- **Gestão:** atletas, calendário, escalação, relatórios, alertas e permissões.

O **Scouting** cobre jogadores brasileiros de séries inferiores. Os alvos são comparados no mesmo modelo de avaliação usado para o elenco e cruzados com as carências da categoria.

---

## Experimentar sem banco (modo demonstração)

```bash
npm install
npm run dev
```

Abra `http://localhost:5173/?demo=1` (ou clique em **Explorar demonstração** na tela de login) e escolha um perfil: técnico, fisioterapeuta, nutricionista, atleta etc. Os dados são **fictícios** e cada perfil vê apenas os módulos permitidos. É o modo ideal para apresentações.

---

## Instalação real (Supabase)

1. **Banco:** no SQL Editor do Supabase, rode `migrations/006_squadia_v4.sql`.
   - Ela não apaga atletas, plantéis nem escalações.
   - Ela **ativa o login**: a partir dela, o acesso anônimo da v3 deixa de funcionar.
2. **Auth:** em Authentication → Providers → Email, **desative "Allow new users to sign up"**. Assim a entrada fica só por convite.
3. **Primeiro administrador:** crie seu usuário (Authentication → Users → Add user), entre no app e clique em *"Sou o primeiro usuário — configurar como administrador"*. Isso só funciona enquanto o clube não tem nenhum membro.
4. **Variáveis da Vercel:** `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` (veja `.env.example`).
5. **Edge Functions** (pasta `supabase/functions`):

```bash
supabase functions deploy invite-user
supabase functions deploy scouting-sync
supabase functions deploy n8n-gateway --no-verify-jwt   # autenticada por HMAC, não por JWT
supabase secrets set ALLOWED_ORIGINS=https://seu-app.vercel.app APP_URL=https://seu-app.vercel.app
supabase secrets set N8N_SIGNING_SECRET=$(openssl rand -hex 32)
supabase secrets set API_FOOTBALL_KEY=... SCOUT_LEAGUE_IDS=... SCOUT_MAX_PAGES=15
```

> Antes de configurar `SCOUT_LEAGUE_IDS`, confira os IDs das ligas brasileiras (Série C, Série D, estaduais) na própria API: `GET /leagues?country=Brazil`. O plano grátis tem 100 requisições por dia.

## Perfis e permissões

Os perfis são: Administrador, Diretor, Técnico, Preparador físico, Nutricionista, Fisioterapeuta, Médico, Psicólogo, Analista de scouting e Atleta.

- A matriz padrão está em `role_permissions`. O admin pode ajustá-la por clube na tela **Administração → Permissões**.
- A regra é aplicada **no banco (RLS)**, não só na tela. Mesmo chamando a API direto, um nutricionista não lê o prontuário.
- **Prontuário:** médico (fisioterapeuta só lê).
- **Psicologia:** somente o psicólogo.
- **Atleta:** vê apenas os próprios dados no app (questionário, PSE, plano alimentar, agenda e avaliações).

Os testes de permissão estão em `tests/sql` (33 cenários, como "nutricionista não vê prontuário", "atleta não escreve pelo colega" e "outro clube não vê nada"). Rode com `./tests/sql/run.sh` apontando para um Postgres local.

## Alertas

A função `generate_alerts(club)` cria os alertas com regras explícitas:

| Alerta | Regra | Quem recebe |
|---|---|---|
| 🔴/🟡 Carga | ACWR > 1,5 / > 1,3 | Preparação física |
| 🟡 Sono | Qualidade ≤ 2 por 3 dias | Recuperação |
| 🟡 Recuperação baixa | Recovery Score < 50% hoje | Recuperação |
| 🟡 Dor | Atleta relatou dor hoje | Saúde |
| 🔴 Médico | Exame pendente com data vencida | Médico |
| 🟡 Nutrição | Plano ativo sem registro ontem | Nutrição |
| 🔴 Fisioterapia | Atleta ainda não liberado para treino completo | Saúde |

O "resumo do atleta" é gerado **por regras** a partir dos dados. Ele **não diagnostica** e não substitui o profissional.

## n8n (automações)

Importe os arquivos da pasta `n8n/`:

- `squadia-alertas-diarios.json`: 06:30, gera os alertas e envia os críticos por WhatsApp ao profissional responsável.
- `squadia-lembrete-wellness.json`: 07:00, lembra quem não respondeu o questionário.
- `squadia-scouting-sync.json`: 03:00, atualiza as estatísticas de scouting.

**Segurança da integração:**

- O n8n **nunca recebe a service_role**. Ele chama só a função `n8n-gateway`, que:
  - exige assinatura **HMAC-SHA256 + timestamp**, com janela de 5 minutos contra replay e comparação em tempo constante;
  - aceita **apenas** as ações da lista (`generate_alerts`, `pending_notifications`, `mark_notified`, `wellness_missing`, `scouting_sync`);
  - devolve o mínimo necessário para notificar (nunca conteúdo clínico).
- No n8n, configure:
  - `SQUADIA_GATEWAY_URL`, `SQUADIA_N8N_SECRET` e `SQUADIA_CLUB_ID`;
  - `NODE_FUNCTION_ALLOW_BUILTIN=crypto`;
  - a credencial *Header Auth* do WhatsApp Cloud API.
- O WhatsApp exige **templates aprovados**: `squadia_alerta` (nome, título, mensagem) e `squadia_lembrete_wellness` (nome).

## Segurança (checklist)

- [x] Login obrigatório, entrada só por convite (Edge Function `invite-user`).
- [x] RLS por clube, módulo e perfil, com funções `security definer` e `search_path` fixo.
- [x] Auditoria (`audit_log`) de inserções, alterações e exclusões. Para dados clínicos guarda só os nomes dos campos, nunca o conteúdo.
- [x] Exames em bucket **privado** (`medical-files`), com caminho por clube.
- [x] Cabeçalhos na Vercel: CSP restritiva, HSTS, X-Frame-Options DENY, nosniff, Referrer-Policy e Permissions-Policy.
- [x] Chaves sensíveis só em secrets (Supabase e n8n). O navegador só conhece a anon key.
- [x] Datas no fuso de Brasília (`local_today()`), para que registros feitos à noite não caiam no dia seguinte.
- [ ] **LGPD:** a maioria dos atletas é menor de idade. Colete o consentimento do responsável legal para dados de saúde, defina o prazo de retenção e nomeie um encarregado (DPO) antes do uso real.
- [ ] Fotos: o bucket `player-photos` continua público (URL não adivinhável). Para máxima privacidade, troque por bucket privado com URLs assinadas.

## Fontes de dados de scouting (gratuitas)

| Fonte | Uso | Observação |
|---|---|---|
| API-Football | Estatísticas de jogadores por liga e temporada | Grátis: 100 req/dia. Confirme a cobertura de Série C/D e estaduais |
| TheSportsDB | Cadastro de times e jogadores | Chave pública `123`, resultados reduzidos |
| Súmulas públicas da CBF | Escalações, gols, cartões, minutos | Via fluxo n8n + planilha, respeitando os termos |
| Planilhas (CSV/Excel) | Observadores, federações, Copinha | Botão "Importar planilha" com modelo pronto |

Não faça raspagem de sites que proíbem esse uso (Transfermarkt, Sofascore, FBref etc.).

## Baianão 2027

- **Scouting → aba "Baianão 2027"** (dados em `src/data/baianao2027.json`, gerados da planilha do clube):
  - jogos do SSA com o perfil de cada adversário em 2026 (xG, posse, destaques e resultados);
  - jogadores de 2026 com estatísticas por 90 minutos e percentis por posição (mínimo de 270 minutos);
  - elencos de 2027, com contratos até jun/2027 em destaque;
  - campanha de 2026 de cada time e histórico do SSA na Série B.
  - O botão "Alvo" leva o jogador para a lista de scouting.
- **Calendário → "Jogos & competições":**
  - calendário oficial do Baianão 2027 (45 jogos);
  - importação dos 9 jogos do SSA para a agenda com um clique;
  - edição de data, horário e local de cada jogo;
  - "Novo jogo" para amistosos e outras competições, com mando, rodada e local.
- **Fonte:** Sofascore (baixado em 09/12/2026). Use para análise interna, citando a fonte. Para revender como produto, prefira uma API licenciada.
- **Atualizar os dados:** substitua o JSON com `python3 scripts/baianao_to_json.py <pasta da planilha>` ou importe uma planilha nova.

## Estrutura

```
migrations/006_squadia_v4.sql   banco, permissões, alertas, auditoria
supabase/functions/             invite-user, scouting-sync, n8n-gateway (+ _shared)
n8n/                            fluxos prontos para importar
src/lib/permissions.js          perfis, módulos, navegação
src/lib/analytics.js            ACWR, Recovery Score, alertas, radar do atleta
src/demo/                       modo demonstração (dados fictícios + RLS simulado)
src/pages/                      Dashboard, Ficha do atleta, Performance, Saúde, Prontuário,
                                Nutrição, Recuperação, Psicologia, Scouting, Calendário,
                                Alertas, Relatórios, Administração, app do atleta
```
