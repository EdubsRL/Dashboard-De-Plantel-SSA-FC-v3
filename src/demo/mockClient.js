/**
 * Cliente de DEMONSTRAÇÃO com a mesma interface usada do supabase-js.
 * Roda 100% no navegador com dados fictícios e reproduz as regras de
 * permissão (RLS) da migração 006 — assim a apresentação mostra cada
 * profissional vendo apenas o que lhe cabe.
 */
import { buildSeed } from './seed'
import { DEFAULT_MATRIX, canWith } from '../lib/permissions'
import { buildOverview, computeAlerts, availabilityFromStage } from '../lib/analytics'

const SESSION_KEY = 'squadia:demo-role'
const db = buildSeed()

// tabela → (módulo, atleta lê o próprio?, atleta escreve o próprio?)
const PLAYER_TABLES = {
  session_loads: ['performance', true, false],
  gps_metrics: ['performance', true, false],
  physical_assessments: ['performance', true, false],
  match_stats: ['tecnico', true, false],
  technical_evaluations: ['tecnico', true, false],
  injuries: ['saude', true, false],
  treatments: ['saude', false, false],
  medical_records: ['medico', false, false],
  medical_exams: ['medico', false, false],
  nutrition_assessments: ['nutricao', false, false],
  nutrition_plans: ['nutricao', true, false],
  nutrition_daily: ['nutricao', true, true],
  wellness_checkins: ['recuperacao', true, true],
  psych_sessions: ['psicologia', false, false],
}

function getSession() {
  let role = null
  try { role = sessionStorage.getItem(SESSION_KEY) } catch { /* sem storage */ }
  if (!role) return null
  const user = db.users.find((u) => u.id === `user-${role}`)
  return user ? { access_token: 'demo', user: { id: user.id, email: user.email, user_metadata: { full_name: user.full_name } } } : null
}

function ctx() {
  const session = getSession()
  const uid = session?.user.id
  const mems = db.memberships.filter((m) => m.user_id === uid && m.active)
  const roles = mems.map((m) => m.role)
  const staff = roles.some((r) => r !== 'atleta')
  const selfPlayer = mems.find((m) => m.role === 'atleta')?.player_id || null
  const can = (module, write = false) => canWith(DEFAULT_MATRIX, roles, module, write)
  return { uid, roles, staff, selfPlayer, can, authed: !!uid }
}

const rlsError = { message: 'new row violates row-level security policy', code: '42501' }

function canRead(table, row, c) {
  if (!c.authed) return false
  if (PLAYER_TABLES[table]) {
    const [mod, selfRead] = PLAYER_TABLES[table]
    return c.can(mod) || (selfRead && row.player_id === c.selfPlayer)
  }
  switch (table) {
    case 'players': return c.staff || row.id === c.selfPlayer
    case 'plantels': case 'clubs': return true
    case 'events': return c.staff || row.visible_to_athletes
    case 'event_squad': return c.staff || row.player_id === c.selfPlayer
    case 'lineups': case 'lineup_players': return c.staff
    case 'alerts': return c.can(row.module)
    case 'injury_stage_log': return c.can('saude')
    case 'scout_players': case 'scout_stats': case 'scout_reports': case 'data_sync_runs': return c.can('scouting')
    case 'audit_log': return c.can('admin')
    case 'memberships': return row.user_id === c.uid || c.can('admin')
    case 'users': return row.id === c.uid || c.staff
    case 'role_permissions': return true
    default: return c.staff
  }
}

function canWrite(table, row, c) {
  if (!c.authed) return false
  if (PLAYER_TABLES[table]) {
    const [mod, , selfWrite] = PLAYER_TABLES[table]
    return c.can(mod, true) || (selfWrite && row.player_id === c.selfPlayer)
  }
  switch (table) {
    case 'players': case 'plantels': case 'lineups': case 'lineup_players': case 'event_squad': return c.can('gestao', true)
    case 'events': return c.staff && ['gestao', 'performance', 'saude', 'nutricao'].some((m) => c.can(m, true))
    case 'alerts': return c.can(row.module)
    case 'scout_players': case 'scout_stats': case 'scout_reports': return c.can('scouting', true)
    case 'memberships': case 'role_permissions': case 'clubs': return c.can('admin', true)
    case 'users': return row.id === c.uid
    default: return false
  }
}

const visible = (table, c) => (db[table] || []).filter((r) => canRead(table, r, c))

function overviewRows(c) {
  return buildOverview({
    players: visible('players', c), plantels: db.plantels,
    injuries: visible('injuries', c), wellness: visible('wellness_checkins', c),
    loads: visible('session_loads', c), events: db.events,
  })
}

const singular = (t) => (t.endsWith('ies') ? `${t.slice(0, -3)}y` : t.replace(/s$/, ''))
let seq = 1
const newId = (t) => `${singular(t)}-new-${Date.now().toString(36)}-${seq++}`

function parseSelect(sel = '*') {
  const embeds = []
  const re = /(?:(\w+):)?(\w+)\(([^)]*)\)/g
  let m
  while ((m = re.exec(sel))) embeds.push({ alias: m[1] || m[2], table: m[2] })
  return embeds
}

class Query {
  constructor(table) {
    this.table = table; this.filters = []; this.orders = []; this.op = 'select'
    this.sel = '*'; this.lim = null; this.mode = 'many'; this.payload = null; this.opts = {}
  }
  select(sel = '*', opts = {}) { if (this.op === 'select') this.opts = opts; this.sel = sel; this.returning = true; return this }
  eq(c, v) { this.filters.push((r) => String(r[c]) === String(v)); return this }
  neq(c, v) { this.filters.push((r) => String(r[c]) !== String(v)); return this }
  in(c, vs) { const s = new Set(vs.map(String)); this.filters.push((r) => s.has(String(r[c]))); return this }
  gte(c, v) { this.filters.push((r) => r[c] != null && r[c] >= v); return this }
  lte(c, v) { this.filters.push((r) => r[c] != null && r[c] <= v); return this }
  gt(c, v) { this.filters.push((r) => r[c] != null && r[c] > v); return this }
  lt(c, v) { this.filters.push((r) => r[c] != null && r[c] < v); return this }
  is(c, v) { this.filters.push((r) => (v === null ? r[c] == null : r[c] === v)); return this }
  not(c, op, v) { if (op === 'is' && v === null) this.filters.push((r) => r[c] != null); return this }
  ilike(c, v) { const q = String(v).replaceAll('%', '').toLowerCase(); this.filters.push((r) => String(r[c] || '').toLowerCase().includes(q)); return this }
  or() { return this } // não usado nos fluxos de demonstração
  order(c, { ascending = true } = {}) { this.orders.push([c, ascending]); return this }
  limit(n) { this.lim = n; return this }
  range(a, b) { this.rangeAB = [a, b]; return this }
  single() { this.mode = 'single'; return this }
  maybeSingle() { this.mode = 'maybe'; return this }
  insert(rows) { this.op = 'insert'; this.payload = Array.isArray(rows) ? rows : [rows]; return this }
  upsert(rows, opts = {}) { this.op = 'upsert'; this.payload = Array.isArray(rows) ? rows : [rows]; this.upsertOn = opts.onConflict; return this }
  update(obj) { this.op = 'update'; this.payload = obj; return this }
  delete() { this.op = 'delete'; return this }
  then(res, rej) { return Promise.resolve().then(() => this.exec()).then(res, rej) }

  embed(rows, c) {
    const embeds = parseSelect(this.sel)
    if (!embeds.length) return rows
    return rows.map((row) => {
      const out = { ...row }
      for (const { alias, table } of embeds) {
        const fk = `${alias}_id`
        if (fk in row) out[alias] = visible(table, c).find((x) => x.id === row[fk]) || null
        else {
          const childFk = `${singular(this.table)}_id`
          out[alias] = visible(table, c).filter((x) => x[childFk] === row.id)
        }
      }
      return out
    })
  }

  exec() {
    const c = ctx()
    if (!c.authed) return { data: null, error: { message: 'JWT ausente — faça login', code: '401' } }
    const t = this.table
    if (t === 'player_overview') {
      let rows = overviewRows(c).filter((r) => this.filters.every((f) => f(r)))
      return { data: rows, error: null, count: rows.length }
    }
    db[t] ||= []
    if (this.op === 'insert' || this.op === 'upsert') {
      const created = []
      for (const raw of this.payload) {
        const row = { id: newId(t), created_at: new Date().toISOString(), ...raw }
        if (t === 'session_loads') row.load = (row.minutes || 0) * (row.rpe || 0)
        if (!canWrite(t, row, c)) return { data: null, error: rlsError }
        let existing = null
        if (this.op === 'upsert') {
          const keys = (this.upsertOn || 'id').split(',')
          existing = db[t].find((r) => keys.every((k) => String(r[k]) === String(row[k])))
        }
        if (existing) { Object.assign(existing, raw); created.push(existing) } else { db[t].push(row); created.push(row) }
        this.after(t, row)
      }
      const data = this.embed(created.map((r) => ({ ...r })), c)
      return { data: this.mode === 'many' ? data : data[0], error: null }
    }
    let rows = db[t].filter((r) => canRead(t, r, c) && this.filters.every((f) => f(r)))
    if (this.op === 'update') {
      for (const r of rows) {
        if (!canWrite(t, { ...r, ...this.payload }, c)) return { data: null, error: rlsError }
        Object.assign(r, this.payload)
        if (t === 'session_loads') r.load = (r.minutes || 0) * (r.rpe || 0)
        this.after(t, r)
      }
    }
    if (this.op === 'delete') {
      if (rows.some((r) => !canWrite(t, r, c))) return { data: null, error: rlsError }
      const ids = new Set(rows.map((r) => r.id))
      db[t] = db[t].filter((r) => !ids.has(r.id))
      return { data: null, error: null }
    }
    for (const [col, asc] of [...this.orders].reverse()) {
      rows = [...rows].sort((a, b) => {
        const x = a[col]; const y = b[col]
        if (x == null && y == null) return 0
        if (x == null) return 1
        if (y == null) return -1
        return (x > y ? 1 : x < y ? -1 : 0) * (asc ? 1 : -1)
      })
    }
    const count = rows.length
    if (this.rangeAB) rows = rows.slice(this.rangeAB[0], this.rangeAB[1] + 1)
    if (this.lim != null) rows = rows.slice(0, this.lim)
    if (this.opts.head) return { data: null, error: null, count }
    const data = this.embed(rows.map((r) => ({ ...r })), c)
    if (this.mode === 'single') return data.length === 1 ? { data: data[0], error: null } : { data: null, error: { message: 'Registro não encontrado', code: 'PGRST116' } }
    if (this.mode === 'maybe') return { data: data[0] || null, error: null }
    return { data, error: null, count }
  }

  // efeitos colaterais equivalentes aos triggers do banco
  after(t, row) {
    if (t === 'injuries') syncInjuryStatus(row.player_id)
  }
}

function syncInjuryStatus(playerId) {
  const open = db.injuries.some((i) => i.player_id === playerId && i.stage !== 'liberado')
  const p = db.players.find((x) => x.id === playerId)
  if (p) p.status = open ? 'Lesionado' : p.status === 'Lesionado' ? 'No clube' : p.status
}

function regenerateAlerts() {
  const sys = { authed: true, staff: true, can: () => true, roles: ['admin'] }
  const overview = buildOverview({ players: db.players, plantels: db.plantels, injuries: db.injuries, wellness: db.wellness_checkins, loads: db.session_loads, events: db.events })
  const fresh = computeAlerts({ clubId: 'club-ssa', overview, players: db.players, wellness: db.wellness_checkins, exams: db.medical_exams, plans: db.nutrition_plans, nutritionDaily: db.nutrition_daily, injuries: db.injuries })
  let n = 0
  for (const a of fresh) {
    if (!db.alerts.some((x) => x.dedupe_key === a.dedupe_key)) { db.alerts.push(a); n++ }
  }
  void sys
  return n
}
regenerateAlerts()
// alguns alertas antigos já resolvidos, para o histórico
db.alerts.slice(-3).forEach((a, i) => { if (i === 0) { a.resolved_at = new Date().toISOString(); a.resolved_by = 'user-fisioterapeuta' } })

const listeners = new Set()

export const demoClient = {
  isDemo: true,
  from: (table) => new Query(table),
  async rpc(name, args = {}) {
    const c = ctx()
    if (!c.authed) return { data: null, error: { message: 'Faça login' } }
    if (name === 'generate_alerts') {
      if (!c.staff) return { data: null, error: { message: 'Sem permissão' } }
      return { data: regenerateAlerts(), error: null }
    }
    if (name === 'advance_injury_stage') {
      if (!c.can('saude', true)) return { data: null, error: { message: 'Apenas fisioterapeuta ou médico podem validar etapas do retorno' } }
      const inj = db.injuries.find((i) => i.id === args.p_injury)
      if (!inj) return { data: null, error: { message: 'Lesão não encontrada' } }
      inj.stage = args.p_stage
      inj.closed_at = args.p_stage === 'liberado' ? new Date().toISOString().slice(0, 10) : null
      db.injury_stage_log.push({ id: newId('injury_stage_log'), injury_id: inj.id, stage: args.p_stage, validated_role: c.roles.find((r) => ['medico', 'fisioterapeuta'].includes(r)) || 'staff', notes: args.p_notes || null, created_at: new Date().toISOString() })
      syncInjuryStatus(inj.player_id)
      return { data: { ...inj, availability: availabilityFromStage(inj.stage) }, error: null }
    }
    if (name === 'submit_session_rpe') {
      if (!c.selfPlayer) return { data: null, error: { message: 'Somente atletas' } }
      const ex = db.session_loads.find((l) => l.event_id === args.p_event && l.player_id === c.selfPlayer)
      if (ex) Object.assign(ex, { rpe: args.p_rpe, minutes: args.p_minutes ?? ex.minutes, load: (args.p_minutes ?? ex.minutes) * args.p_rpe })
      else db.session_loads.push({ id: newId('session_loads'), event_id: args.p_event, player_id: c.selfPlayer, minutes: args.p_minutes, rpe: args.p_rpe, load: args.p_minutes * args.p_rpe, created_at: new Date().toISOString() })
      return { data: null, error: null }
    }
    return { data: null, error: { message: `Função ${name} indisponível na demonstração` } }
  },
  auth: {
    async getSession() { return { data: { session: getSession() }, error: null } },
    onAuthStateChange(cb) { listeners.add(cb); return { data: { subscription: { unsubscribe: () => listeners.delete(cb) } } } },
    async signInWithPassword() { return { data: null, error: { message: 'No modo demonstração, escolha um perfil abaixo.' } } },
    async signInDemo(role) {
      try { sessionStorage.setItem(SESSION_KEY, role) } catch { /* ignore */ }
      const s = getSession(); listeners.forEach((cb) => cb('SIGNED_IN', s)); return { data: { session: s }, error: null }
    },
    async signOut() {
      try { sessionStorage.removeItem(SESSION_KEY) } catch { /* ignore */ }
      listeners.forEach((cb) => cb('SIGNED_OUT', null)); return { error: null }
    },
    async resetPasswordForEmail() { return { error: null } },
    async updateUser() { return { error: null } },
  },
  storage: {
    from: () => ({
      upload: async () => ({ data: null, error: { message: 'Upload de arquivos desativado na demonstração.' } }),
      getPublicUrl: () => ({ data: { publicUrl: null } }),
      createSignedUrl: async () => ({ data: null, error: { message: 'Arquivos indisponíveis na demonstração.' } }),
    }),
  },
  functions: {
    async invoke(name, { body } = {}) {
      const c = ctx()
      if (name === 'invite-user') {
        if (!c.can('admin', true)) return { data: null, error: { message: 'Sem permissão' } }
        const id = `user-inv-${seq++}`
        db.users.push({ id, email: body.email, full_name: body.full_name || body.email })
        db.memberships.push({ id: newId('memberships'), user_id: id, club_id: body.club_id, role: body.role, player_id: body.player_id || null, active: true })
        return { data: { ok: true, invited: body.email }, error: null }
      }
      if (name === 'scouting-sync') {
        if (!c.can('scouting', true)) return { data: null, error: { message: 'Sem permissão' } }
        db.data_sync_runs.unshift({ id: newId('data_sync_runs'), club_id: 'club-ssa', source: body?.source || 'api-football', started_at: new Date().toISOString(), finished_at: new Date().toISOString(), status: 'ok', items: 0, message: 'Simulação: na versão real a Edge Function consulta a API com a chave guardada no servidor.' })
        return { data: { ok: true, items: 0, simulated: true }, error: null }
      }
      if (name === 'ai-insight') return { data: null, error: { message: 'IA generativa desativada na demonstração — usando resumo por regras.' } }
      return { data: null, error: { message: `Função ${name} indisponível na demonstração` } }
    },
  },
}
