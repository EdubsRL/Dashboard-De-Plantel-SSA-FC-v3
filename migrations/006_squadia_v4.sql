-- =====================================================================
-- MIGRAÇÃO 006 — SQUADIA v4
-- Plataforma multidisciplinar: Performance, Saúde, Nutrição,
-- Recuperação, Gestão + Scouting.
--
-- • Segura para bancos existentes (não apaga atletas/plantéis/escalações).
-- • A partir desta versão o acesso exige LOGIN. As políticas públicas
--   (anon) da versão 004 são removidas.
-- • Cada profissional enxerga apenas os módulos do seu papel
--   (tabela role_permissions — editável pelo admin).
-- Rode no Supabase: SQL Editor → cole o arquivo → Run.
-- =====================================================================

create extension if not exists "uuid-ossp";
create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 1. CLUBES, PAPÉIS E PERMISSÕES
-- ---------------------------------------------------------------------
create table if not exists public.clubs (
  id uuid primary key default uuid_generate_v4(),
  name text not null,
  slug text unique,
  logo_url text,
  created_at timestamptz default now()
);

alter table public.plantels add column if not exists club_id uuid references public.clubs(id) on delete cascade;

do $$
declare cid uuid;
begin
  if not exists (select 1 from public.clubs) then
    insert into public.clubs (name, slug) values ('SSA FC', 'ssa-fc') returning id into cid;
  else
    select id into cid from public.clubs order by created_at limit 1;
  end if;
  update public.plantels set club_id = cid where club_id is null;
end $$;

alter table public.plantels alter column club_id set not null;
create index if not exists idx_plantels_club on public.plantels (club_id);

-- Perfil do usuário (reaproveita public.users da versão anterior)
alter table public.users add column if not exists phone text;
alter table public.users add column if not exists avatar_url text;
alter table public.users drop constraint if exists users_role_check;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.users (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Papéis do sistema
do $$ begin
  create type public.app_role as enum (
    'admin', 'diretor', 'tecnico', 'preparador', 'nutricionista',
    'fisioterapeuta', 'medico', 'psicologo', 'scout', 'atleta'
  );
exception when duplicate_object then null; end $$;

create table if not exists public.memberships (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references auth.users(id) on delete cascade,
  club_id uuid not null references public.clubs(id) on delete cascade,
  role public.app_role not null,
  player_id uuid references public.players(id) on delete set null, -- só para papel 'atleta'
  active boolean not null default true,
  created_at timestamptz default now(),
  unique (user_id, club_id, role),
  constraint athlete_needs_player check (role <> 'atleta' or player_id is not null)
);
create index if not exists idx_memberships_user on public.memberships (user_id) where active;

-- Perfis para usuários que já existiam antes desta migração
insert into public.users (id, email, full_name)
select u.id, u.email, coalesce(u.raw_user_meta_data->>'full_name', split_part(u.email, '@', 1))
from auth.users u on conflict (id) do nothing;

-- Permite à API embutir o perfil do usuário (memberships → users)
do $$ begin
  alter table public.memberships add constraint memberships_user_profile_fkey
    foreign key (user_id) references public.users(id) on delete cascade;
exception when duplicate_object then null; end $$;

-- Módulos: gestao, performance, tecnico, saude, medico, nutricao,
--          recuperacao, psicologia, scouting, admin
create table if not exists public.role_permissions (
  id uuid primary key default uuid_generate_v4(),
  club_id uuid references public.clubs(id) on delete cascade, -- null = padrão da plataforma
  role public.app_role not null,
  module text not null,
  can_read boolean not null default false,
  can_write boolean not null default false
);
create unique index if not exists uq_role_permissions on public.role_permissions (coalesce(club_id, '00000000-0000-0000-0000-000000000000'::uuid), role, module);
-- usado pelo upsert da tela de permissões (on conflict club_id, role, module)
create unique index if not exists uq_role_permissions_club on public.role_permissions (club_id, role, module);

-- Matriz padrão (segue o documento: cada profissional acessa só o que precisa)
insert into public.role_permissions (club_id, role, module, can_read, can_write)
select null, r::public.app_role, m, rd, wr from (values
  -- role,           module,        read, write
  ('admin',          'gestao',      true, true),
  ('admin',          'performance', true, false),
  ('admin',          'tecnico',     true, false),
  ('admin',          'saude',       true, false),
  ('admin',          'recuperacao', true, false),
  ('admin',          'scouting',    true, true),
  ('admin',          'admin',       true, true),
  ('diretor',        'gestao',      true, true),
  ('diretor',        'performance', true, false),
  ('diretor',        'tecnico',     true, false),
  ('diretor',        'saude',       true, false),
  ('diretor',        'recuperacao', true, false),
  ('diretor',        'scouting',    true, true),
  ('tecnico',        'gestao',      true, true),
  ('tecnico',        'performance', true, true),
  ('tecnico',        'tecnico',     true, true),
  ('tecnico',        'saude',       true, false),
  ('tecnico',        'recuperacao', true, false),
  ('tecnico',        'scouting',    true, true),
  ('preparador',     'gestao',      true, false),
  ('preparador',     'performance', true, true),
  ('preparador',     'tecnico',     true, false),
  ('preparador',     'saude',       true, false),
  ('preparador',     'recuperacao', true, true),
  ('preparador',     'nutricao',    true, false),
  ('nutricionista',  'gestao',      true, false),
  ('nutricionista',  'nutricao',    true, true),
  ('nutricionista',  'recuperacao', true, false),
  ('nutricionista',  'saude',       true, false),
  ('fisioterapeuta', 'gestao',      true, false),
  ('fisioterapeuta', 'performance', true, false),
  ('fisioterapeuta', 'saude',       true, true),
  ('fisioterapeuta', 'medico',      true, false),
  ('fisioterapeuta', 'recuperacao', true, false),
  ('medico',         'gestao',      true, false),
  ('medico',         'performance', true, false),
  ('medico',         'saude',       true, true),
  ('medico',         'medico',      true, true),
  ('medico',         'nutricao',    true, false),
  ('medico',         'recuperacao', true, false),
  ('psicologo',      'gestao',      true, false),
  ('psicologo',      'psicologia',  true, true),
  ('psicologo',      'recuperacao', true, false),
  ('scout',          'gestao',      true, false),
  ('scout',          'tecnico',     true, false),
  ('scout',          'scouting',    true, true)
) as t(r, m, rd, wr)
on conflict do nothing;

-- ---------------------------------------------------------------------
-- 2. FUNÇÕES DE AUTORIZAÇÃO (usadas pelas políticas RLS)
-- ---------------------------------------------------------------------
create or replace function public.can(p_club uuid, p_module text, p_write boolean default false)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.memberships m
    join lateral (
      -- regra específica do clube tem prioridade sobre a padrão
      select rp.can_read, rp.can_write
      from public.role_permissions rp
      where rp.role = m.role and rp.module = p_module
        and (rp.club_id = m.club_id or rp.club_id is null)
      order by rp.club_id nulls last
      limit 1
    ) perm on true
    where m.user_id = auth.uid() and m.club_id = p_club and m.active
      and (case when p_write then perm.can_write else perm.can_read end)
  )
$$;

create or replace function public.is_member(p_club uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.memberships
                 where user_id = auth.uid() and club_id = p_club and active)
$$;

create or replace function public.is_staff(p_club uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.memberships
                 where user_id = auth.uid() and club_id = p_club and active and role <> 'atleta')
$$;

create or replace function public.player_club_id(p_player uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select pl.club_id from public.players p join public.plantels pl on pl.id = p.plantel_id where p.id = p_player
$$;

create or replace function public.is_self(p_player uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.memberships
                 where user_id = auth.uid() and player_id = p_player and role = 'atleta' and active)
$$;

create or replace function public.my_player_id()
returns uuid language sql stable security definer set search_path = public as $$
  select player_id from public.memberships
  where user_id = auth.uid() and role = 'atleta' and active limit 1
$$;

-- Data "de hoje" no fuso do Brasil (o servidor do Supabase roda em UTC;
-- sem isso, depois das 21h os registros cairiam no dia seguinte).
create or replace function public.local_today()
returns date language sql stable as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;

-- ---------------------------------------------------------------------
-- 3. ATLETA — CADASTRO COMPLETO (ficha única)
-- ---------------------------------------------------------------------
alter table public.players add column if not exists internal_id text;
alter table public.players add column if not exists height_cm numeric;
alter table public.players add column if not exists weight_kg numeric;
alter table public.players add column if not exists phone text;
alter table public.players add column if not exists guardian_name text;
alter table public.players add column if not exists guardian_phone text;
alter table public.players add column if not exists club_history jsonb not null default '[]'::jsonb;

-- ---------------------------------------------------------------------
-- 4. CALENDÁRIO (treinos, jogos, viagens, consultas...)
-- ---------------------------------------------------------------------
create table if not exists public.events (
  id uuid primary key default uuid_generate_v4(),
  club_id uuid not null references public.clubs(id) on delete cascade,
  plantel_id uuid references public.plantels(id) on delete cascade,
  type text not null check (type in ('treino','jogo','viagem','concentracao','avaliacao',
                                      'consulta','fisioterapia','reuniao','folga','competicao','recuperacao')),
  title text not null,
  starts_at timestamptz not null,
  ends_at timestamptz,
  location text,
  -- Treino/jogo: planejamento
  objective text,
  content text,
  cycle text,                 -- ex.: "Microciclo 12 · Mesociclo 3"
  planned_duration_min int,
  planned_rpe numeric check (planned_rpe between 0 and 10),
  opponent text,
  -- Viagem/jogo: hotel, transporte, checklist, estratégia nutricional...
  details jsonb not null default '{}'::jsonb,
  visible_to_athletes boolean not null default true,
  created_by uuid default auth.uid(),
  created_at timestamptz default now()
);
create index if not exists idx_events_club_date on public.events (club_id, starts_at);

-- Convocados de um jogo/viagem
create table if not exists public.event_squad (
  event_id uuid references public.events(id) on delete cascade,
  player_id uuid references public.players(id) on delete cascade,
  primary key (event_id, player_id)
);

-- ---------------------------------------------------------------------
-- 5. PERFORMANCE — carga, GPS, testes físicos
-- ---------------------------------------------------------------------
create table if not exists public.session_loads (
  id uuid primary key default uuid_generate_v4(),
  event_id uuid not null references public.events(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  attended boolean not null default true,
  minutes int check (minutes >= 0),
  rpe numeric check (rpe between 0 and 10),          -- PSE (CR-10)
  load numeric generated always as (coalesce(minutes, 0) * coalesce(rpe, 0)) stored, -- carga interna (UA)
  notes text,
  created_at timestamptz default now(),
  unique (event_id, player_id)
);
create index if not exists idx_session_loads_player on public.session_loads (player_id);

create table if not exists public.gps_metrics (
  id uuid primary key default uuid_generate_v4(),
  event_id uuid references public.events(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  recorded_on date not null default public.local_today(),
  total_distance_m numeric, hsr_m numeric, sprint_m numeric,
  accelerations int, decelerations int,
  max_speed_kmh numeric, player_load numeric, meters_per_min numeric,
  speed_zones jsonb default '{}'::jsonb,
  created_at timestamptz default now()
);

create table if not exists public.physical_assessments (
  id uuid primary key default uuid_generate_v4(),
  player_id uuid not null references public.players(id) on delete cascade,
  assessed_on date not null default public.local_today(),
  weight_kg numeric, height_cm numeric, body_fat_pct numeric, lean_mass_kg numeric,
  skinfolds jsonb default '{}'::jsonb, perimeters jsonb default '{}'::jsonb,
  cmj_cm numeric,            -- salto vertical
  sprint_10m_s numeric, sprint_30m_s numeric,
  agility_s numeric, yoyo_m numeric, vo2max numeric,
  strength jsonb default '{}'::jsonb, other_tests jsonb default '{}'::jsonb,
  notes text,
  created_by uuid default auth.uid(),
  created_at timestamptz default now()
);

-- ---------------------------------------------------------------------
-- 6. COMISSÃO TÉCNICA — jogos e avaliações
-- ---------------------------------------------------------------------
create table if not exists public.match_stats (
  id uuid primary key default uuid_generate_v4(),
  event_id uuid not null references public.events(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  started boolean default false,
  minutes int default 0, goals int default 0, assists int default 0,
  yellow_cards int default 0, red_cards int default 0,
  rating numeric check (rating between 0 and 10),
  notes text,
  unique (event_id, player_id)
);

create table if not exists public.technical_evaluations (
  id uuid primary key default uuid_generate_v4(),
  player_id uuid not null references public.players(id) on delete cascade,
  evaluated_on date not null default public.local_today(),
  fundamentals jsonb not null default '{}'::jsonb, -- {"passe":4,"finalizacao":3,...} (1–5)
  overall numeric,
  notes text,
  created_by uuid default auth.uid(),
  created_at timestamptz default now()
);

-- ---------------------------------------------------------------------
-- 7. SAÚDE — lesões, retorno ao esporte, prontuário, exames
-- ---------------------------------------------------------------------
do $$ begin
  create type public.rtp_stage as enum (
    'lesao','tratamento','reabilitacao','campo','treino_parcial','treino_completo','liberado'
  );
exception when duplicate_object then null; end $$;

create table if not exists public.injuries (
  id uuid primary key default uuid_generate_v4(),
  player_id uuid not null references public.players(id) on delete cascade,
  injury_date date not null default public.local_today(),
  type text not null,              -- muscular, ligamentar, contusão...
  body_location text not null,     -- posterior de coxa, tornozelo...
  side text check (side in ('Direito','Esquerdo','Bilateral')),
  mechanism text,                  -- contato, sem contato, sobrecarga
  severity text check (severity in ('leve','moderada','grave')),
  diagnosis text,
  expected_return date,
  stage public.rtp_stage not null default 'lesao',
  closed_at date,
  created_by uuid default auth.uid(),
  created_at timestamptz default now()
);
create index if not exists idx_injuries_player on public.injuries (player_id);

-- Linha do tempo do retorno: cada etapa é validada por um profissional
create table if not exists public.injury_stage_log (
  id uuid primary key default uuid_generate_v4(),
  injury_id uuid not null references public.injuries(id) on delete cascade,
  stage public.rtp_stage not null,
  validated_by uuid default auth.uid(),
  validated_role text,
  notes text,
  created_at timestamptz default now()
);

create table if not exists public.treatments (
  id uuid primary key default uuid_generate_v4(),
  injury_id uuid not null references public.injuries(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  treated_on date not null default public.local_today(),
  procedures text, exercises text, frequency text,
  pain_0_10 int check (pain_0_10 between 0 and 10),
  rom text, strength text, notes text,
  created_by uuid default auth.uid(),
  created_at timestamptz default now()
);

create table if not exists public.medical_records (
  id uuid primary key default uuid_generate_v4(),
  player_id uuid not null references public.players(id) on delete cascade,
  kind text not null check (kind in ('historico','doenca','cirurgia','medicamento','alergia','consulta')),
  recorded_on date not null default public.local_today(),
  complaint text, diagnosis text, conduct text,
  clearance text check (clearance in ('liberado','liberado_com_restricao','nao_liberado')),
  restrictions text, notes text,
  created_by uuid default auth.uid(),
  created_at timestamptz default now()
);

create table if not exists public.medical_exams (
  id uuid primary key default uuid_generate_v4(),
  player_id uuid not null references public.players(id) on delete cascade,
  category text not null check (category in ('hemograma','bioquimico','cardiologico','ortopedico','imagem','outro')),
  name text not null,
  scheduled_on date,
  done_on date,
  status text not null default 'pendente' check (status in ('pendente','realizado','cancelado')),
  result_summary text,
  file_path text,                  -- bucket privado 'medical-files': <club_id>/<player_id>/<arquivo>
  created_by uuid default auth.uid(),
  created_at timestamptz default now()
);

-- ---------------------------------------------------------------------
-- 8. NUTRIÇÃO
-- ---------------------------------------------------------------------
create table if not exists public.nutrition_assessments (
  id uuid primary key default uuid_generate_v4(),
  player_id uuid not null references public.players(id) on delete cascade,
  assessed_on date not null default public.local_today(),
  anamnesis text, food_history text, recall_24h text, preferences text,
  restrictions text, allergies text, goal text,
  body_composition jsonb default '{}'::jsonb, hydration_notes text,
  created_by uuid default auth.uid(),
  created_at timestamptz default now()
);

create table if not exists public.nutrition_plans (
  id uuid primary key default uuid_generate_v4(),
  player_id uuid not null references public.players(id) on delete cascade,
  valid_from date not null default public.local_today(),
  active boolean not null default true,
  kcal int, protein_g int, carbs_g int, fat_g int,
  water_target_ml int default 3000,
  meals jsonb not null default '[]'::jsonb,       -- [{"name":"Café","time":"07:00","items":"..."}]
  strategies jsonb not null default '{}'::jsonb,  -- pre_treino, pos_treino, pre_jogo, pos_jogo, viagem, concentracao
  created_by uuid default auth.uid(),
  created_at timestamptz default now()
);

-- Registro diário feito pelo atleta no celular
create table if not exists public.nutrition_daily (
  id uuid primary key default uuid_generate_v4(),
  player_id uuid not null references public.players(id) on delete cascade,
  log_date date not null default public.local_today(),
  meals jsonb not null default '{}'::jsonb,  -- {"cafe":"...","almoco":"...","pre_treino":"..."}
  water_ml int default 0,
  urine_color int check (urine_color between 1 and 8),
  weight_pre numeric, weight_post numeric,
  hunger int check (hunger between 1 and 5),
  energy int check (energy between 1 and 5),
  created_at timestamptz default now(),
  unique (player_id, log_date)
);

-- ---------------------------------------------------------------------
-- 9. RECUPERAÇÃO — questionário diário (wellness) e sono
-- Escala 1–5 em que 5 é SEMPRE o melhor estado.
-- ---------------------------------------------------------------------
create table if not exists public.wellness_checkins (
  id uuid primary key default uuid_generate_v4(),
  player_id uuid not null references public.players(id) on delete cascade,
  checkin_date date not null default public.local_today(),
  moment text not null default 'pre' check (moment in ('pre','pos')),
  sleep_hours numeric check (sleep_hours between 0 and 24),
  bedtime time, wake_time time,
  sleep_quality int check (sleep_quality between 1 and 5),
  fatigue int check (fatigue between 1 and 5),
  soreness int check (soreness between 1 and 5),
  stress int check (stress between 1 and 5),
  mood int check (mood between 1 and 5),
  readiness int check (readiness between 1 and 5),
  pain boolean default false,
  pain_location text,
  -- pós-treino
  rpe numeric check (rpe between 0 and 10),
  duration_min int,
  overall int check (overall between 1 and 5),
  notes text,
  recovery_score int generated always as (
    case when moment = 'pre' then
      round(( coalesce(sleep_quality,3) + coalesce(fatigue,3) + coalesce(soreness,3)
            + coalesce(stress,3) + coalesce(mood,3) + coalesce(readiness,3)) / 30.0 * 100)::int
    end
  ) stored,
  created_at timestamptz default now(),
  unique (player_id, checkin_date, moment)
);
create index if not exists idx_wellness_player_date on public.wellness_checkins (player_id, checkin_date desc);

-- ---------------------------------------------------------------------
-- 10. PSICOLOGIA (privacidade reforçada: só psicólogo)
-- ---------------------------------------------------------------------
create table if not exists public.psych_sessions (
  id uuid primary key default uuid_generate_v4(),
  player_id uuid not null references public.players(id) on delete cascade,
  session_date date not null default public.local_today(),
  mood int check (mood between 1 and 5), stress int check (stress between 1 and 5),
  anxiety int check (anxiety between 1 and 5), motivation int check (motivation between 1 and 5),
  confidence int check (confidence between 1 and 5), sleep int check (sleep between 1 and 5),
  notes text,
  created_by uuid default auth.uid(),
  created_at timestamptz default now()
);

-- ---------------------------------------------------------------------
-- 11. ALERTAS
-- ---------------------------------------------------------------------
create table if not exists public.alerts (
  id uuid primary key default uuid_generate_v4(),
  club_id uuid not null references public.clubs(id) on delete cascade,
  player_id uuid references public.players(id) on delete cascade,
  module text not null,              -- define quem vê o alerta
  severity text not null check (severity in ('vermelho','amarelo','info')),
  kind text not null,                -- carga, sono, medico, nutricao, fisioterapia, wellness, dor
  title text not null,
  message text not null,
  dedupe_key text not null,
  created_at timestamptz default now(),
  resolved_at timestamptz,
  resolved_by uuid,
  notified_at timestamptz,           -- preenchido pelo n8n após enviar WhatsApp/e-mail
  unique (club_id, dedupe_key)
);
create index if not exists idx_alerts_open on public.alerts (club_id) where resolved_at is null;

-- ---------------------------------------------------------------------
-- 12. SCOUTING (séries inferiores) — privado por clube
-- ---------------------------------------------------------------------
create table if not exists public.scout_players (
  id uuid primary key default uuid_generate_v4(),
  club_id uuid not null references public.clubs(id) on delete cascade,
  name text not null,
  birth_date date,
  nationality text default 'Brasil',
  position text,
  secondary_positions text[] default '{}',
  foot text, height_cm int,
  current_club text,
  competition text,               -- Série C, Série D, Baiano, Copa SP...
  tier text check (tier in ('A','B','C','D','Estadual','Base','Outro')),
  state text,                     -- UF
  contract_until date,
  agent text,
  photo_url text,
  source text default 'manual',   -- manual | api-football | thesportsdb | csv
  external_ids jsonb not null default '{}'::jsonb,
  pipeline text not null default 'observar'
    check (pipeline in ('observar','monitorar','avaliar_presencial','negociar','contratado','descartado')),
  priority int default 2 check (priority between 1 and 3),
  created_by uuid default auth.uid(),
  created_at timestamptz default now()
);
create index if not exists idx_scout_players_club on public.scout_players (club_id);

create table if not exists public.scout_stats (
  id uuid primary key default uuid_generate_v4(),
  scout_player_id uuid not null references public.scout_players(id) on delete cascade,
  season text not null,
  competition text not null,
  team text,
  appearances int default 0, starts int default 0, minutes int default 0,
  goals int default 0, assists int default 0,
  yellow_cards int default 0, red_cards int default 0,
  extra jsonb not null default '{}'::jsonb,   -- chutes, passes-chave, desarmes... quando a fonte fornecer
  source text not null default 'manual',
  fetched_at timestamptz default now(),
  unique (scout_player_id, season, competition)
);

-- Relatório de observação seguindo o mesmo modelo de avaliação do clube
create table if not exists public.scout_reports (
  id uuid primary key default uuid_generate_v4(),
  scout_player_id uuid not null references public.scout_players(id) on delete cascade,
  observed_on date not null default public.local_today(),
  match_observed text,
  context text check (context in ('presencial','video','dados')),
  -- notas 1–5 por pilar: tecnico, tatico, fisico, mental + fundamentos
  ratings jsonb not null default '{}'::jsonb,
  potential text check (potential in ('A','B','C','D')),
  recommendation text check (recommendation in ('contratar','monitorar','descartar')),
  strengths text, weaknesses text, notes text,
  created_by uuid default auth.uid(),
  created_at timestamptz default now()
);

create table if not exists public.data_sync_runs (
  id uuid primary key default uuid_generate_v4(),
  club_id uuid references public.clubs(id) on delete cascade,
  source text not null,
  started_at timestamptz default now(),
  finished_at timestamptz,
  status text default 'running' check (status in ('running','ok','error')),
  items int default 0,
  message text
);

-- ---------------------------------------------------------------------
-- 13. AUDITORIA (quem fez o quê; sem copiar dado sensível)
-- ---------------------------------------------------------------------
create table if not exists public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz default now(),
  actor uuid default auth.uid(),
  action text not null,
  table_name text not null,
  row_id text,
  club_id uuid,
  changed_columns text[]
);
create index if not exists idx_audit_club_at on public.audit_log (club_id, at desc);

create or replace function public.audit_row()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  r jsonb := to_jsonb(coalesce(new, old));
  o jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else '{}'::jsonb end;
  cols text[];
  v_club uuid;
begin
  if tg_op = 'UPDATE' then
    select array_agg(k) into cols from jsonb_each(r) e(k, v) where o->k is distinct from v;
  end if;
  v_club := coalesce(
    (r->>'club_id')::uuid,
    public.player_club_id((r->>'player_id')::uuid),
    case when tg_table_name = 'players' then public.player_club_id((r->>'id')::uuid) end,
    (select club_id from public.plantels where id = (r->>'plantel_id')::uuid));
  insert into public.audit_log (action, table_name, row_id, club_id, changed_columns)
  values (tg_op, tg_table_name, r->>'id', v_club, cols);
  return coalesce(new, old);
end $$;

-- ---------------------------------------------------------------------
-- 14. REGRAS DE NEGÓCIO
-- ---------------------------------------------------------------------
-- Ao registrar lesão / mudar etapa, a situação do atleta acompanha.
create or replace function public.sync_player_injury_status()
returns trigger language plpgsql security definer set search_path = public as $$
declare open_count int;
begin
  select count(*) into open_count from public.injuries
  where player_id = coalesce(new.player_id, old.player_id) and stage <> 'liberado';
  update public.players
     set status = case when open_count > 0 then 'Lesionado'
                       when status = 'Lesionado' then 'No clube' else status end
   where id = coalesce(new.player_id, old.player_id);
  return coalesce(new, old);
end $$;

drop trigger if exists trg_injury_status on public.injuries;
create trigger trg_injury_status after insert or update of stage or delete on public.injuries
  for each row execute function public.sync_player_injury_status();

-- Avançar etapa do retorno ao esporte (validação profissional obrigatória)
create or replace function public.advance_injury_stage(p_injury uuid, p_stage public.rtp_stage, p_notes text default null)
returns public.injuries language plpgsql security definer set search_path = public as $$
declare
  inj public.injuries;
  v_role text;
begin
  select * into inj from public.injuries where id = p_injury;
  if inj.id is null then raise exception 'Lesão não encontrada'; end if;
  if not public.can(public.player_club_id(inj.player_id), 'saude', true) then
    raise exception 'Apenas fisioterapeuta ou médico podem validar etapas do retorno';
  end if;
  select role::text into v_role from public.memberships
   where user_id = auth.uid() and club_id = public.player_club_id(inj.player_id)
     and role in ('medico','fisioterapeuta') and active limit 1;
  if p_stage = 'liberado' and v_role is null then
    raise exception 'A liberação final precisa ser feita por médico ou fisioterapeuta';
  end if;
  update public.injuries
     set stage = p_stage, closed_at = case when p_stage = 'liberado' then public.local_today() end
   where id = p_injury returning * into inj;
  insert into public.injury_stage_log (injury_id, stage, validated_role, notes)
  values (p_injury, p_stage, coalesce(v_role, 'staff'), p_notes);
  return inj;
end $$;

-- Disponibilidade 🟢🟡🔴 a partir da etapa da lesão
create or replace function public.availability_from_stage(s public.rtp_stage)
returns text language sql immutable as $$
  select case
    when s is null or s = 'liberado' then 'liberado'
    when s in ('campo','treino_parcial','treino_completo') then 'transicao'
    else 'indisponivel' end
$$;

-- Visão consolidada por atleta (respeita RLS de quem consulta)
create or replace view public.player_overview with (security_invoker = on) as
select
  p.id as player_id, p.name, p.plantel_id, pl.club_id, pl.category,
  p.primary_position, p.status, p.photo_url,
  inj.stage as injury_stage, inj.body_location as injury_location, inj.expected_return,
  public.availability_from_stage(inj.stage) as availability,
  w.recovery_score, w.sleep_hours, w.sleep_quality, w.checkin_date as last_checkin,
  coalesce(acute.load, 0) as acute_load,
  coalesce(chronic.load, 0) as chronic_load,
  case when coalesce(chronic.load, 0) > 0
       then round((acute.load / (chronic.load / 4.0))::numeric, 2) end as acwr
from public.players p
join public.plantels pl on pl.id = p.plantel_id
left join lateral (
  select i.stage, i.body_location, i.expected_return from public.injuries i
  where i.player_id = p.id and i.stage <> 'liberado' order by i.injury_date desc limit 1
) inj on true
left join lateral (
  select wc.recovery_score, wc.sleep_hours, wc.sleep_quality, wc.checkin_date from public.wellness_checkins wc
  where wc.player_id = p.id and wc.moment = 'pre' order by wc.checkin_date desc limit 1
) w on true
left join lateral (
  select sum(sl.load) as load from public.session_loads sl join public.events e on e.id = sl.event_id
  where sl.player_id = p.id and e.starts_at >= now() - interval '7 days'
) acute on true
left join lateral (
  select sum(sl.load) as load from public.session_loads sl join public.events e on e.id = sl.event_id
  where sl.player_id = p.id and e.starts_at >= now() - interval '28 days'
) chronic on true;

-- Motor de alertas (rodado pelo n8n diariamente ou pelo botão "Atualizar alertas")
create or replace function public.generate_alerts(p_club uuid)
returns int language plpgsql security definer set search_path = public as $$
declare n int := 0; c int;
begin
  -- Permitido para: n8n/servidor (service_role), conexão direta de administrador
  -- do banco/pg_cron (sem papel de API) ou staff do próprio clube.
  -- Obs.: dentro de SECURITY DEFINER, current_user é o dono da função,
  -- por isso olhamos o papel da sessão (setting "role").
  if not (auth.role() = 'service_role'
          or coalesce(current_setting('role', true), 'none') not in ('authenticated', 'anon')
          or public.is_staff(p_club)) then
    raise exception 'Sem permissão';
  end if;

  -- 🔴/🟡 CARGA: ACWR (agudo 7d / crônico 28d) acima de 1,5 ou 1,3
  insert into public.alerts (club_id, player_id, module, severity, kind, title, message, dedupe_key)
  select p_club, o.player_id, 'performance',
         case when o.acwr > 1.5 then 'vermelho' else 'amarelo' end, 'carga',
         'Alerta de carga',
         format('%s: carga aguda %s%% acima da média das últimas 4 semanas (ACWR %s).',
                o.name, round((o.acwr - 1) * 100), o.acwr),
         'carga:' || o.player_id || ':' || public.local_today()
  from public.player_overview o
  where o.club_id = p_club and o.acwr > 1.3 and o.chronic_load > 0
  on conflict (club_id, dedupe_key) do nothing;
  get diagnostics c = row_count; n := n + c;

  -- 🟡 SONO: qualidade ≤ 2 por 3 dias seguidos
  insert into public.alerts (club_id, player_id, module, severity, kind, title, message, dedupe_key)
  select p_club, p.id, 'recuperacao', 'amarelo', 'sono', 'Alerta de sono',
         p.name || ': queda na qualidade do sono por 3 dias.',
         'sono:' || p.id || ':' || public.local_today()
  from public.players p join public.plantels pl on pl.id = p.plantel_id
  where pl.club_id = p_club and (
    select count(*) from public.wellness_checkins w
    where w.player_id = p.id and w.moment = 'pre' and w.sleep_quality <= 2
      and w.checkin_date > public.local_today() - 3) >= 3
  on conflict (club_id, dedupe_key) do nothing;
  get diagnostics c = row_count; n := n + c;

  -- 🟡 RECUPERAÇÃO baixa hoje (< 50%) e 🟡 dor localizada informada
  insert into public.alerts (club_id, player_id, module, severity, kind, title, message, dedupe_key)
  select p_club, w.player_id, 'recuperacao', 'amarelo', 'wellness', 'Recuperação baixa',
         p.name || ': recuperação de ' || w.recovery_score || '% no questionário de hoje.',
         'wellness:' || w.player_id || ':' || public.local_today()
  from public.wellness_checkins w join public.players p on p.id = w.player_id
  where public.player_club_id(w.player_id) = p_club and w.checkin_date = public.local_today()
    and w.moment = 'pre' and w.recovery_score < 50
  on conflict (club_id, dedupe_key) do nothing;
  get diagnostics c = row_count; n := n + c;

  insert into public.alerts (club_id, player_id, module, severity, kind, title, message, dedupe_key)
  select p_club, w.player_id, 'saude', 'amarelo', 'dor', 'Dor informada pelo atleta',
         p.name || ': relatou dor' || coalesce(' em ' || w.pain_location, '') || ' hoje.',
         'dor:' || w.player_id || ':' || public.local_today() || ':' || w.moment
  from public.wellness_checkins w join public.players p on p.id = w.player_id
  where public.player_club_id(w.player_id) = p_club and w.checkin_date = public.local_today() and w.pain
  on conflict (club_id, dedupe_key) do nothing;
  get diagnostics c = row_count; n := n + c;

  -- 🔴 MÉDICO: exame pendente com data vencida
  insert into public.alerts (club_id, player_id, module, severity, kind, title, message, dedupe_key)
  select p_club, e.player_id, 'medico', 'vermelho', 'medico', 'Exame pendente',
         p.name || ': exame "' || e.name || '" previsto para ' || to_char(e.scheduled_on, 'DD/MM') || ' ainda pendente.',
         'exame:' || e.id
  from public.medical_exams e join public.players p on p.id = e.player_id
  where public.player_club_id(e.player_id) = p_club and e.status = 'pendente' and e.scheduled_on < public.local_today()
  on conflict (club_id, dedupe_key) do nothing;
  get diagnostics c = row_count; n := n + c;

  -- 🟡 NUTRIÇÃO: plano ativo e nenhum registro alimentar ontem
  insert into public.alerts (club_id, player_id, module, severity, kind, title, message, dedupe_key)
  select p_club, np.player_id, 'nutricao', 'amarelo', 'nutricao', 'Registro alimentar ausente',
         p.name || ': não registrou a alimentação de ontem.',
         'nutricao:' || np.player_id || ':' || (public.local_today() - 1)
  from public.nutrition_plans np join public.players p on p.id = np.player_id
  where np.active and public.player_club_id(np.player_id) = p_club
    and not exists (select 1 from public.nutrition_daily d where d.player_id = np.player_id and d.log_date = public.local_today() - 1)
  on conflict (club_id, dedupe_key) do nothing;
  get diagnostics c = row_count; n := n + c;

  -- 🔴 FISIOTERAPIA: atleta ainda não liberado para treino completo
  insert into public.alerts (club_id, player_id, module, severity, kind, title, message, dedupe_key)
  select p_club, i.player_id, 'saude', 'vermelho', 'fisioterapia', 'Atleta não liberado',
         p.name || ': ainda não está liberado para treino completo (etapa: ' || replace(i.stage::text, '_', ' ') || ').',
         'fisio:' || i.id || ':' || i.stage
  from public.injuries i join public.players p on p.id = i.player_id
  where public.player_club_id(i.player_id) = p_club and i.stage not in ('treino_completo','liberado')
  on conflict (club_id, dedupe_key) do nothing;
  get diagnostics c = row_count; n := n + c;

  return n;
end $$;

-- Atleta registra a PSE após o treino (só a própria linha)
create or replace function public.submit_session_rpe(p_event uuid, p_rpe numeric, p_minutes int)
returns void language plpgsql security definer set search_path = public as $$
declare pid uuid := public.my_player_id();
begin
  if pid is null then raise exception 'Somente atletas'; end if;
  if (select club_id from public.events where id = p_event) is distinct from public.player_club_id(pid) then
    raise exception 'Evento inválido';
  end if;
  insert into public.session_loads (event_id, player_id, minutes, rpe)
  values (p_event, pid, p_minutes, p_rpe)
  on conflict (event_id, player_id) do update set rpe = excluded.rpe, minutes = coalesce(excluded.minutes, public.session_loads.minutes);
end $$;

-- Primeiro acesso: o primeiro usuário de um clube SEM membros vira admin.
-- (Depois disso, novos usuários só entram por convite.)
drop function if exists public.bootstrap_club_admin(uuid);
create or replace function public.bootstrap_club_admin(p_club uuid default null)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_club uuid := coalesce(p_club, (select id from public.clubs order by created_at limit 1));
begin
  if auth.uid() is null then raise exception 'Faça login'; end if;
  if v_club is null then raise exception 'Nenhum clube cadastrado'; end if;
  if exists (select 1 from public.memberships where club_id = v_club and user_id = auth.uid() and role = 'admin' and active) then
    return true;
  end if;
  -- Até 2 administradores podem se autoconfigurar (ex.: dono do sistema + clube).
  -- A partir daí, novos acessos só por convite de um admin.
  if (select count(distinct user_id) from public.memberships
       where club_id = v_club and role = 'admin' and active) >= 2 then
    raise exception 'Este clube já possui 2 administradores. Peça um convite.';
  end if;
  insert into public.memberships (user_id, club_id, role) values (auth.uid(), v_club, 'admin')
  on conflict (user_id, club_id, role) do update set active = true;
  return true;
end $$;

-- Impede que um admin suspenda/rebaixe a si mesmo (evita ficar trancado fora do sistema)
create or replace function public.memberships_self_guard()
returns trigger language plpgsql as $$
begin
  if old.user_id = auth.uid() and old.role = 'admin' and old.active
     and (not new.active or new.role <> 'admin') then
    raise exception 'Você não pode suspender o seu próprio acesso de administrador.';
  end if;
  return new;
end $$;
drop trigger if exists memberships_self_guard on public.memberships;
create trigger memberships_self_guard before update on public.memberships
  for each row execute function public.memberships_self_guard();

-- ---------------------------------------------------------------------
-- 15. ROW LEVEL SECURITY
-- ---------------------------------------------------------------------
-- Remove o acesso público da versão sem login
drop policy if exists "plantels_anon_all" on public.plantels;
drop policy if exists "players_anon_all" on public.players;
drop policy if exists "lineups_anon_all" on public.lineups;
drop policy if exists "lineup_players_anon_all" on public.lineup_players;
revoke all on all tables in schema public from anon;

alter table public.clubs enable row level security;
alter table public.users enable row level security;
alter table public.memberships enable row level security;
alter table public.role_permissions enable row level security;

drop policy if exists clubs_read on public.clubs;
create policy clubs_read on public.clubs for select to authenticated using (public.is_member(id));
drop policy if exists clubs_admin on public.clubs;
create policy clubs_admin on public.clubs for update to authenticated using (public.can(id, 'admin', true));

drop policy if exists users_self on public.users;
create policy users_self on public.users for select to authenticated using (
  id = auth.uid() or exists (
    select 1 from public.memberships a join public.memberships b on a.club_id = b.club_id
    where a.user_id = auth.uid() and a.role <> 'atleta' and b.user_id = public.users.id));
drop policy if exists users_self_update on public.users;
create policy users_self_update on public.users for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists memberships_read on public.memberships;
create policy memberships_read on public.memberships for select to authenticated
  using (user_id = auth.uid() or public.can(club_id, 'admin'));
drop policy if exists memberships_admin on public.memberships;
create policy memberships_admin on public.memberships for all to authenticated
  using (public.can(club_id, 'admin', true)) with check (public.can(club_id, 'admin', true));

drop policy if exists role_permissions_read on public.role_permissions;
create policy role_permissions_read on public.role_permissions for select to authenticated using (true);
drop policy if exists role_permissions_admin on public.role_permissions;
create policy role_permissions_admin on public.role_permissions for all to authenticated
  using (club_id is not null and public.can(club_id, 'admin', true))
  with check (club_id is not null and public.can(club_id, 'admin', true));

-- Plantéis, atletas e escalações (módulo "gestao")
drop policy if exists plantels_read on public.plantels;
create policy plantels_read on public.plantels for select to authenticated using (public.is_member(club_id));
drop policy if exists plantels_write on public.plantels;
create policy plantels_write on public.plantels for all to authenticated
  using (public.can(club_id, 'gestao', true)) with check (public.can(club_id, 'gestao', true));

drop policy if exists players_read on public.players;
create policy players_read on public.players for select to authenticated
  using (public.is_staff(public.player_club_id(id)) or public.is_self(id));
drop policy if exists players_insert on public.players;
create policy players_insert on public.players for insert to authenticated
  with check (public.can((select club_id from public.plantels where id = plantel_id), 'gestao', true));
drop policy if exists players_update on public.players;
create policy players_update on public.players for update to authenticated
  using (public.can(public.player_club_id(id), 'gestao', true))
  with check (public.can((select club_id from public.plantels where id = plantel_id), 'gestao', true));
drop policy if exists players_delete on public.players;
create policy players_delete on public.players for delete to authenticated
  using (public.can(public.player_club_id(id), 'gestao', true));

drop policy if exists lineups_rw on public.lineups;
create policy lineups_rw on public.lineups for all to authenticated
  using (public.is_staff((select club_id from public.plantels where id = plantel_id)))
  with check (public.can((select club_id from public.plantels where id = plantel_id), 'gestao', true));
drop policy if exists lineup_players_rw on public.lineup_players;
create policy lineup_players_rw on public.lineup_players for all to authenticated
  using (exists (select 1 from public.lineups l join public.plantels p on p.id = l.plantel_id
                 where l.id = lineup_id and public.is_staff(p.club_id)))
  with check (exists (select 1 from public.lineups l join public.plantels p on p.id = l.plantel_id
                 where l.id = lineup_id and public.can(p.club_id, 'gestao', true)));

-- Calendário: staff vê tudo; atleta vê eventos marcados como visíveis
alter table public.events enable row level security;
drop policy if exists events_read on public.events;
create policy events_read on public.events for select to authenticated
  using (public.is_staff(club_id) or (visible_to_athletes and public.is_member(club_id)));
drop policy if exists events_write on public.events;
create policy events_write on public.events for all to authenticated
  using (public.is_staff(club_id) and (public.can(club_id, 'gestao', true) or public.can(club_id, 'performance', true)
         or public.can(club_id, 'saude', true) or public.can(club_id, 'nutricao', true)))
  with check (public.is_staff(club_id) and (public.can(club_id, 'gestao', true) or public.can(club_id, 'performance', true)
         or public.can(club_id, 'saude', true) or public.can(club_id, 'nutricao', true)));

alter table public.event_squad enable row level security;
drop policy if exists event_squad_rw on public.event_squad;
create policy event_squad_rw on public.event_squad for all to authenticated
  using (public.is_staff(public.player_club_id(player_id)) or public.is_self(player_id))
  with check (public.can(public.player_club_id(player_id), 'gestao', true));

-- Tabelas por atleta: (tabela, módulo, atleta pode ler?, atleta pode escrever?)
do $$
declare
  t record;
begin
  for t in select * from (values
    ('session_loads',         'performance', true,  false),
    ('gps_metrics',           'performance', true,  false),
    ('physical_assessments',  'performance', true,  false),
    ('match_stats',           'tecnico',     true,  false),
    ('technical_evaluations', 'tecnico',     true,  false),
    ('injuries',              'saude',       true,  false),
    ('treatments',            'saude',       false, false),
    ('medical_records',       'medico',      false, false),
    ('medical_exams',         'medico',      false, false),
    ('nutrition_assessments', 'nutricao',    false, false),
    ('nutrition_plans',       'nutricao',    true,  false),
    ('nutrition_daily',       'nutricao',    true,  true),
    ('wellness_checkins',     'recuperacao', true,  true),
    ('psych_sessions',        'psicologia',  false, false)
  ) as x(tbl, module, self_read, self_write)
  loop
    execute format('alter table public.%I enable row level security', t.tbl);
    execute format('drop policy if exists %I on public.%I', t.tbl || '_read', t.tbl);
    execute format('drop policy if exists %I on public.%I', t.tbl || '_write', t.tbl);
    execute format('drop policy if exists %I on public.%I', t.tbl || '_self_write', t.tbl);

    execute format($p$create policy %I on public.%I for select to authenticated
      using (public.can(public.player_club_id(player_id), %L) %s)$p$,
      t.tbl || '_read', t.tbl, t.module,
      case when t.self_read then 'or public.is_self(player_id)' else '' end);

    execute format($p$create policy %I on public.%I for all to authenticated
      using (public.can(public.player_club_id(player_id), %L, true))
      with check (public.can(public.player_club_id(player_id), %L, true))$p$,
      t.tbl || '_write', t.tbl, t.module, t.module);

    if t.self_write then
      execute format($p$create policy %I on public.%I for all to authenticated
        using (public.is_self(player_id)) with check (public.is_self(player_id))$p$,
        t.tbl || '_self_write', t.tbl);
    end if;

    -- auditoria em todas as tabelas de atleta
    execute format('drop trigger if exists trg_audit on public.%I', t.tbl);
    execute format('create trigger trg_audit after insert or update or delete on public.%I
                    for each row execute function public.audit_row()', t.tbl);
  end loop;
end $$;

-- Tabelas ligadas a outra tabela
alter table public.injury_stage_log enable row level security;
drop policy if exists injury_stage_log_read on public.injury_stage_log;
create policy injury_stage_log_read on public.injury_stage_log for select to authenticated
  using (exists (select 1 from public.injuries i where i.id = injury_id
                 and (public.can(public.player_club_id(i.player_id), 'saude') or public.is_self(i.player_id))));
-- escrita apenas pela função advance_injury_stage (security definer)

alter table public.alerts enable row level security;
drop policy if exists alerts_read on public.alerts;
create policy alerts_read on public.alerts for select to authenticated using (public.can(club_id, module));
drop policy if exists alerts_resolve on public.alerts;
create policy alerts_resolve on public.alerts for update to authenticated
  using (public.can(club_id, module)) with check (public.can(club_id, module));

alter table public.scout_players enable row level security;
alter table public.scout_reports enable row level security;
alter table public.scout_stats enable row level security;
alter table public.data_sync_runs enable row level security;
drop policy if exists scout_players_read on public.scout_players;
create policy scout_players_read on public.scout_players for select to authenticated using (public.can(club_id, 'scouting'));
drop policy if exists scout_players_write on public.scout_players;
create policy scout_players_write on public.scout_players for all to authenticated
  using (public.can(club_id, 'scouting', true)) with check (public.can(club_id, 'scouting', true));
drop policy if exists scout_reports_read on public.scout_reports;
create policy scout_reports_read on public.scout_reports for select to authenticated
  using (exists (select 1 from public.scout_players s where s.id = scout_player_id and public.can(s.club_id, 'scouting')));
drop policy if exists scout_reports_write on public.scout_reports;
create policy scout_reports_write on public.scout_reports for all to authenticated
  using (exists (select 1 from public.scout_players s where s.id = scout_player_id and public.can(s.club_id, 'scouting', true)))
  with check (exists (select 1 from public.scout_players s where s.id = scout_player_id and public.can(s.club_id, 'scouting', true)));
drop policy if exists scout_stats_read on public.scout_stats;
create policy scout_stats_read on public.scout_stats for select to authenticated
  using (exists (select 1 from public.scout_players s where s.id = scout_player_id and public.can(s.club_id, 'scouting')));
drop policy if exists scout_stats_write on public.scout_stats;
create policy scout_stats_write on public.scout_stats for all to authenticated
  using (exists (select 1 from public.scout_players s where s.id = scout_player_id and public.can(s.club_id, 'scouting', true)))
  with check (exists (select 1 from public.scout_players s where s.id = scout_player_id and public.can(s.club_id, 'scouting', true)));
drop policy if exists data_sync_runs_read on public.data_sync_runs;
create policy data_sync_runs_read on public.data_sync_runs for select to authenticated using (public.can(club_id, 'scouting'));

alter table public.audit_log enable row level security;
drop policy if exists audit_admin on public.audit_log;
create policy audit_admin on public.audit_log for select to authenticated using (public.can(club_id, 'admin'));

-- Auditoria também nas tabelas de gestão
do $$
declare t text;
begin
  foreach t in array array['players','plantels','lineups','events','memberships','role_permissions','scout_players','scout_reports'] loop
    execute format('drop trigger if exists trg_audit on public.%I', t);
    execute format('create trigger trg_audit after insert or update or delete on public.%I
                    for each row execute function public.audit_row()', t);
  end loop;
end $$;

-- Ping público usado pelo keep-alive do GitHub Actions (não expõe dados)
create or replace function public.ping()
returns boolean language sql stable as $$ select true $$;
grant execute on function public.ping() to anon, authenticated;

-- Funções: só usuários autenticados executam
revoke execute on function public.generate_alerts(uuid) from anon, public;
revoke execute on function public.advance_injury_stage(uuid, public.rtp_stage, text) from anon, public;
revoke execute on function public.submit_session_rpe(uuid, numeric, int) from anon, public;
revoke execute on function public.bootstrap_club_admin(uuid) from anon, public;
grant execute on function public.generate_alerts(uuid) to authenticated, service_role;
grant execute on function public.advance_injury_stage(uuid, public.rtp_stage, text) to authenticated;
grant execute on function public.submit_session_rpe(uuid, numeric, int) to authenticated;
grant execute on function public.bootstrap_club_admin(uuid) to authenticated;
grant select on public.player_overview to authenticated;

-- ---------------------------------------------------------------------
-- 16. STORAGE — fotos (privado ao clube) e exames (privado ao médico)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public) values ('medical-files', 'medical-files', false)
on conflict (id) do update set public = false;

drop policy if exists "player_photos_anon_read" on storage.objects;
drop policy if exists "player_photos_anon_write" on storage.objects;
drop policy if exists "player_photos_anon_update" on storage.objects;
drop policy if exists "player_photos_anon_delete" on storage.objects;
drop policy if exists player_photos_read on storage.objects;
create policy player_photos_read on storage.objects for select to authenticated using (bucket_id = 'player-photos');
-- Converte texto em uuid sem quebrar (caminhos inválidos viram null → acesso negado)
create or replace function public.try_uuid(t text)
returns uuid language plpgsql immutable as $$
begin return t::uuid; exception when others then return null; end $$;

-- Caminho das fotos: <club_id>/<player_id ou temp>/<arquivo>
drop policy if exists player_photos_write on storage.objects;
create policy player_photos_write on storage.objects for insert to authenticated
  with check (bucket_id = 'player-photos' and public.can(public.try_uuid((storage.foldername(name))[1]), 'gestao', true));
drop policy if exists player_photos_update on storage.objects;
create policy player_photos_update on storage.objects for update to authenticated
  using (bucket_id = 'player-photos' and public.can(public.try_uuid((storage.foldername(name))[1]), 'gestao', true));

-- Exames: <club_id>/<player_id>/<arquivo> — só equipe médica
drop policy if exists medical_files_read on storage.objects;
create policy medical_files_read on storage.objects for select to authenticated
  using (bucket_id = 'medical-files' and public.can(public.try_uuid((storage.foldername(name))[1]), 'medico'));
drop policy if exists medical_files_write on storage.objects;
create policy medical_files_write on storage.objects for insert to authenticated
  with check (bucket_id = 'medical-files' and public.can(public.try_uuid((storage.foldername(name))[1]), 'medico', true));
