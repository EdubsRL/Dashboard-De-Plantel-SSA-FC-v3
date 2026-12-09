\set ON_ERROR_STOP 1
set client_min_messages = warning;
-- usuários
insert into auth.users (id,email) values
 ('00000000-0000-0000-0000-0000000000a1','admin@x'),('00000000-0000-0000-0000-0000000000b1','tec@x'),
 ('00000000-0000-0000-0000-0000000000c1','nutri@x'),('00000000-0000-0000-0000-0000000000d1','med@x'),
 ('00000000-0000-0000-0000-0000000000e1','fisio@x'),('00000000-0000-0000-0000-0000000000f1','atleta@x'),
 ('00000000-0000-0000-0000-0000000000f2','outro@x'),('00000000-0000-0000-0000-000000000011','psi@x'),
 ('00000000-0000-0000-0000-000000000012','scout@x'),('00000000-0000-0000-0000-000000000013','intruso@x');
do $$
declare c uuid; pl uuid; p1 uuid; p2 uuid; ev uuid; c2 uuid;
begin
  select id into c from clubs limit 1;
  select id into pl from plantels where club_id=c limit 1;
  insert into players (plantel_id,name,birth_date) values (pl,'João Teste','2010-01-01') returning id into p1;
  insert into players (plantel_id,name,birth_date) values (pl,'Pedro Teste','2010-02-01') returning id into p2;
  insert into memberships (user_id,club_id,role,player_id) values
   ('00000000-0000-0000-0000-0000000000a1',c,'admin',null),('00000000-0000-0000-0000-0000000000b1',c,'tecnico',null),
   ('00000000-0000-0000-0000-0000000000c1',c,'nutricionista',null),('00000000-0000-0000-0000-0000000000d1',c,'medico',null),
   ('00000000-0000-0000-0000-0000000000e1',c,'fisioterapeuta',null),('00000000-0000-0000-0000-0000000000f1',c,'atleta',p1),
   ('00000000-0000-0000-0000-0000000000f2',c,'atleta',p2),('00000000-0000-0000-0000-000000000011',c,'psicologo',null),
   ('00000000-0000-0000-0000-000000000012',c,'scout',null);
  -- intruso pertence a OUTRO clube
  insert into clubs(name,slug) values ('Outro FC','outro') returning id into c2;
  insert into memberships (user_id,club_id,role) values ('00000000-0000-0000-0000-000000000013',c2,'admin');
  insert into medical_records (player_id,kind,diagnosis) values (p1,'consulta','Diagnóstico sigiloso');
  insert into psych_sessions (player_id,notes) values (p1,'Nota sigilosa');
  insert into nutrition_plans (player_id,kcal) values (p1,2800);
  insert into wellness_checkins (player_id,sleep_quality,fatigue,soreness,stress,mood,readiness) values (p2,4,4,4,4,4,4);
  insert into events (club_id,type,title,starts_at) values (c,'treino','Treino A',now()-interval '1 day') returning id into ev;
  insert into session_loads (event_id,player_id,minutes,rpe) values (ev,p1,90,7);
  insert into injuries (player_id,type,body_location) values (p1,'muscular','Posterior de coxa');
  insert into scout_players (club_id,name,competition,tier) values (c,'Alvo Série D','Série D','D');
end $$;

create or replace function pg_temp.as_user(uid text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', uid, false); perform set_config('request.jwt.claim.role','authenticated',false); end $$;

create temp table results(test text, ok boolean);
grant all on results to authenticated, anon;

set role authenticated;
-- NUTRICIONISTA
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
insert into results select 'nutri NÃO vê prontuário', (select count(*) from medical_records)=0;
insert into results select 'nutri NÃO vê psicologia', (select count(*) from psych_sessions)=0;
insert into results select 'nutri vê planos', (select count(*) from nutrition_plans)=1;
insert into results select 'nutri vê wellness', (select count(*) from wellness_checkins)=1;
insert into results select 'nutri NÃO vê scouting', (select count(*) from scout_players)=0;
-- MÉDICO
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
insert into results select 'médico vê prontuário', (select count(*) from medical_records)=1;
insert into results select 'médico NÃO vê psicologia', (select count(*) from psych_sessions)=0;
-- PSICÓLOGO
select pg_temp.as_user('00000000-0000-0000-0000-000000000011');
insert into results select 'psicólogo vê psicologia', (select count(*) from psych_sessions)=1;
insert into results select 'psicólogo NÃO vê prontuário', (select count(*) from medical_records)=0;
-- TÉCNICO
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
insert into results select 'técnico NÃO vê prontuário', (select count(*) from medical_records)=0;
insert into results select 'técnico vê lesões (disponibilidade)', (select count(*) from injuries)=1;
insert into results select 'técnico vê carga', (select count(*) from session_loads)=1;
insert into results select 'técnico vê scouting', (select count(*) from scout_players)=1;
insert into results select 'técnico vê visão consolidada', (select count(*) from player_overview where availability='indisponivel')=1;
-- ATLETA 1
select pg_temp.as_user('00000000-0000-0000-0000-0000000000f1');
insert into results select 'atleta vê só o próprio cadastro', (select count(*) from players)=1;
insert into results select 'atleta NÃO vê wellness do colega', (select count(*) from wellness_checkins)=0;
insert into results select 'atleta vê o próprio plano alimentar', (select count(*) from nutrition_plans)=1;
insert into results select 'atleta NÃO vê o próprio prontuário clínico', (select count(*) from medical_records)=0;
insert into results select 'atleta NÃO vê scouting', (select count(*) from scout_players)=0;
insert into wellness_checkins (player_id,sleep_quality,fatigue,soreness,stress,mood,readiness,pain,pain_location)
  select id,2,2,2,3,3,2,true,'joelho' from players;
insert into results select 'atleta registra o próprio questionário', (select count(*) from wellness_checkins)=1;
do $$ begin
  begin
    insert into wellness_checkins (player_id,sleep_quality) values ((select id from public.players where name='Pedro Teste' limit 1), 1);
    insert into results values ('atleta NÃO escreve pelo colega', false);
  exception when others then insert into results values ('atleta NÃO escreve pelo colega', true); end;
end $$;
select submit_session_rpe((select id from events limit 1), 6, 80);
insert into results select 'atleta registra PSE via função', (select rpe from session_loads limit 1)=6;
-- INTRUSO de outro clube (admin lá)
select pg_temp.as_user('00000000-0000-0000-0000-000000000013');
insert into results select 'outro clube NÃO vê atletas', (select count(*) from players)=0;
insert into results select 'outro clube NÃO vê plantéis', (select count(*) from plantels)=0;
do $$ begin
  begin perform generate_alerts((select id from public.clubs where slug='ssa-fc'));
    insert into results values ('outro clube NÃO gera alertas aqui', false);
  exception when others then insert into results values ('outro clube NÃO gera alertas aqui', true); end;
end $$;
-- ANON
reset role; set role anon; select set_config('request.jwt.claim.sub','',false);
do $$ begin
  begin perform count(*) from public.players; insert into results values ('anônimo NÃO lê atletas', false);
  exception when others then insert into results values ('anônimo NÃO lê atletas', true); end;
end $$;
reset role; set role authenticated;
-- TÉCNICO tenta liberar lesão (deve falhar), FISIO avança etapa
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
do $$ begin
  begin perform advance_injury_stage((select id from public.injuries limit 1),'liberado');
    insert into results values ('técnico NÃO libera lesão', false);
  exception when others then insert into results values ('técnico NÃO libera lesão', true); end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e1');
select advance_injury_stage((select id from injuries limit 1),'reabilitacao','Evoluindo bem') is not null;
insert into results select 'fisio avança etapa e registra validação', (select count(*) from injury_stage_log where validated_role='fisioterapeuta')=1;
-- ALERTAS gerados e vistos por quem pode
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select generate_alerts((select id from clubs limit 1)) as alertas_gerados;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
insert into results select 'nutri vê alerta nutricional e NÃO vê alerta médico/fisio', 
  (select count(*) from alerts where module='nutricao')>=1 and (select count(*) from alerts where module in ('medico'))=0;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e1');
insert into results select 'fisio vê alerta de dor/não liberado', (select count(*) from alerts where module='saude')>=2;
reset role;
insert into results select 'lesão marcou atleta como Lesionado', (select status from players where name='João Teste')='Lesionado';
insert into results select 'auditoria registrou ações', (select count(*) from audit_log)>5;
insert into results select 'auditoria NÃO guarda conteúdo clínico', not exists(select 1 from audit_log where changed_columns::text ilike '%sigiloso%');
select test, case when ok then 'OK' else 'FALHOU' end from results;
select count(*) filter (where not ok) as falhas from results;
