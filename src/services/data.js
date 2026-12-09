/**
 * Camada de dados da Squadia. Toda leitura passa pelo Supabase com o
 * token do usuário — as políticas RLS decidem o que cada perfil recebe.
 * Uma tabela sem permissão simplesmente volta vazia.
 */
import { supabase, friendlyError } from '../lib/supabase'
import { daysAgoISO } from '../lib/analytics'

async function run(q, fallback = 'Erro ao carregar dados.') {
  const { data, error } = await q
  if (error) throw new Error(friendlyError(error, fallback))
  return data
}

const isoDaysAgo = (n) => new Date(Date.now() - n * 86400000).toISOString()
const isoDaysAhead = (n) => new Date(Date.now() + n * 86400000).toISOString()

export const api = {
  overview: (clubId, plantelId) => {
    let q = supabase.from('player_overview').select('*').eq('club_id', clubId)
    if (plantelId) q = q.eq('plantel_id', plantelId)
    return run(q)
  },
  events: (clubId, { from = isoDaysAgo(35), to = isoDaysAhead(30), plantelId } = {}) => {
    let q = supabase.from('events').select('*').eq('club_id', clubId).gte('starts_at', from).lte('starts_at', to).order('starts_at')
    if (plantelId) q = q.in('plantel_id', [plantelId])
    return run(q)
  },
  alerts: (clubId, { open = true } = {}) => {
    let q = supabase.from('alerts').select('*').eq('club_id', clubId).order('created_at', { ascending: false }).limit(300)
    q = open ? q.is('resolved_at', null) : q.not('resolved_at', 'is', null)
    return run(q)
  },
  resolveAlert: async (id, userId) => {
    const r = await run(supabase.from('alerts').update({ resolved_at: new Date().toISOString(), resolved_by: userId }).eq('id', id))
    window.dispatchEvent(new Event('squadia:alerts-changed'))
    return r
  },
  generateAlerts: async (clubId) => {
    const r = await run(supabase.rpc('generate_alerts', { p_club: clubId }), 'Não foi possível atualizar os alertas.')
    window.dispatchEvent(new Event('squadia:alerts-changed'))
    return r
  },
  byPlayers: (table, ids, { dateCol, sinceDays, order = 'created_at', asc = false } = {}) => {
    if (!ids?.length) return Promise.resolve([])
    let q = supabase.from(table).select('*').in('player_id', ids)
    if (dateCol && sinceDays != null) q = q.gte(dateCol, daysAgoISO(sinceDays))
    return run(q.order(order, { ascending: asc }))
  },
  loads: (eventIds) => (eventIds?.length ? run(supabase.from('session_loads').select('*').in('event_id', eventIds)) : Promise.resolve([])),
  gps: (eventIds) => (eventIds?.length ? run(supabase.from('gps_metrics').select('*').in('event_id', eventIds)) : Promise.resolve([])),
  insert: (table, row, msg) => run(supabase.from(table).insert([row]).select().single(), msg || 'Não foi possível salvar.'),
  upsert: (table, row, onConflict, msg) => run(supabase.from(table).upsert([row], { onConflict }).select().single(), msg || 'Não foi possível salvar.'),
  update: (table, id, patch, msg) => run(supabase.from(table).update(patch).eq('id', id).select().single(), msg || 'Não foi possível salvar.'),
  remove: (table, id) => run(supabase.from(table).delete().eq('id', id), 'Não foi possível excluir.'),
  advanceStage: (injuryId, stage, notes) => run(supabase.rpc('advance_injury_stage', { p_injury: injuryId, p_stage: stage, p_notes: notes || null }), 'Não foi possível validar a etapa.'),
  stageLog: (injuryIds) => (injuryIds?.length ? run(supabase.from('injury_stage_log').select('*').in('injury_id', injuryIds).order('created_at')) : Promise.resolve([])),
  submitRpe: (eventId, rpe, minutes) => run(supabase.rpc('submit_session_rpe', { p_event: eventId, p_rpe: rpe, p_minutes: minutes }), 'Não foi possível registrar a PSE.'),
  // Scouting
  scoutPlayers: (clubId) => run(supabase.from('scout_players').select('*, scout_stats(*), scout_reports(*)').eq('club_id', clubId).order('created_at', { ascending: false })),
  syncRuns: (clubId) => run(supabase.from('data_sync_runs').select('*').eq('club_id', clubId).order('started_at', { ascending: false }).limit(20)),
  syncSource: async (clubId, source, params) => {
    const { data, error } = await supabase.functions.invoke('scouting-sync', { body: { club_id: clubId, source, ...params } })
    if (error) throw new Error(friendlyError(error, 'Falha ao sincronizar a fonte.'))
    return data
  },
  // Administração
  members: (clubId) => run(supabase.from('memberships').select('*, user:users(*), player:players(*)').eq('club_id', clubId).order('created_at')),
  invite: async (payload) => {
    const { data, error } = await supabase.functions.invoke('invite-user', { body: payload })
    if (error) throw new Error(friendlyError(error, 'Não foi possível enviar o convite.'))
    return data
  },
  audit: (clubId) => run(supabase.from('audit_log').select('*').eq('club_id', clubId).order('at', { ascending: false }).limit(200)),
}
