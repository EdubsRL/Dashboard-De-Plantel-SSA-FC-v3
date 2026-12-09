/**
 * Motor de indicadores da Squadia.
 * Regras transparentes e explicáveis — organizam dados e geram alertas
 * para avaliação profissional. NÃO fazem diagnóstico.
 */

const DAY = 86400000
/** Data local (YYYY-MM-DD) — evita o "dia seguinte" do UTC à noite no Brasil. */
export const localISO = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const todayISO = () => localISO()
export const daysAgoISO = (n) => localISO(new Date(Date.now() - n * DAY))

export const STAGES = [
  { key: 'lesao', label: 'Lesão' },
  { key: 'tratamento', label: 'Tratamento' },
  { key: 'reabilitacao', label: 'Reabilitação' },
  { key: 'campo', label: 'Campo' },
  { key: 'treino_parcial', label: 'Treino parcial' },
  { key: 'treino_completo', label: 'Treino completo' },
  { key: 'liberado', label: 'Liberado' },
]
export const stageLabel = (k) => STAGES.find((s) => s.key === k)?.label || k || '—'

export function availabilityFromStage(stage) {
  if (!stage || stage === 'liberado') return 'liberado'
  if (['campo', 'treino_parcial', 'treino_completo'].includes(stage)) return 'transicao'
  return 'indisponivel'
}

export const AVAILABILITY = {
  liberado: { label: 'Liberado', color: '#0aac23', icon: '●' },
  transicao: { label: 'Transição', color: '#fbb315', icon: '◐' },
  indisponivel: { label: 'Indisponível', color: '#dc3c3d', icon: '○' },
}

/** Recovery score 0–100 do questionário (escala 1–5, 5 = melhor). */
export function recoveryScore(w) {
  if (!w) return null
  if (w.recovery_score != null) return w.recovery_score
  const keys = ['sleep_quality', 'fatigue', 'soreness', 'stress', 'mood', 'readiness']
  const sum = keys.reduce((a, k) => a + (Number(w[k]) || 3), 0)
  return Math.round((sum / 30) * 100)
}

/**
 * ACWR (Acute:Chronic Workload Ratio) — carga dos últimos 7 dias
 * dividida pela média semanal dos últimos 28 dias.
 */
export function loadsByPlayer(loads, eventsById, now = Date.now()) {
  const out = {}
  for (const l of loads) {
    const ev = eventsById[l.event_id]
    const t = ev ? new Date(ev.starts_at).getTime() : new Date(l.created_at).getTime()
    const age = (now - t) / DAY
    if (age < 0 || age > 28) continue
    const load = l.load ?? (l.minutes || 0) * (l.rpe || 0)
    out[l.player_id] ||= { acute: 0, chronic: 0, minutes7: 0 }
    out[l.player_id].chronic += load
    if (age <= 7) { out[l.player_id].acute += load; out[l.player_id].minutes7 += l.minutes || 0 }
  }
  for (const v of Object.values(out)) {
    v.acwr = v.chronic > 0 ? Math.round((v.acute / (v.chronic / 4)) * 100) / 100 : null
  }
  return out
}

export function acwrZone(acwr) {
  if (acwr == null) return { key: 'sem', label: 'Sem dados', color: '#6b6b6b' }
  if (acwr > 1.5) return { key: 'alto', label: 'Risco alto', color: '#dc3c3d' }
  if (acwr > 1.3) return { key: 'atencao', label: 'Atenção', color: '#fbb315' }
  if (acwr < 0.8) return { key: 'baixo', label: 'Subcarga', color: '#338ced' }
  return { key: 'ideal', label: 'Zona ideal', color: '#0aac23' }
}

/** Visão consolidada por atleta (equivalente à view player_overview). */
export function buildOverview({ players = [], plantels = [], injuries = [], wellness = [], loads = [], events = [] }) {
  const eventsById = Object.fromEntries(events.map((e) => [e.id, e]))
  const lp = loadsByPlayer(loads, eventsById)
  const plantelById = Object.fromEntries(plantels.map((p) => [p.id, p]))
  const openInj = {}
  for (const i of injuries) {
    if (i.stage === 'liberado') continue
    if (!openInj[i.player_id] || i.injury_date > openInj[i.player_id].injury_date) openInj[i.player_id] = i
  }
  const lastW = {}
  for (const w of wellness) {
    if (w.moment !== 'pre') continue
    if (!lastW[w.player_id] || w.checkin_date > lastW[w.player_id].checkin_date) lastW[w.player_id] = w
  }
  return players.map((p) => {
    const inj = openInj[p.id]; const w = lastW[p.id]; const l = lp[p.id] || {}
    return {
      player_id: p.id, name: p.name, plantel_id: p.plantel_id, club_id: plantelById[p.plantel_id]?.club_id,
      category: plantelById[p.plantel_id]?.category, primary_position: p.primary_position, status: p.status, photo_url: p.photo_url,
      injury_stage: inj?.stage || null, injury_location: inj?.body_location || null, expected_return: inj?.expected_return || null,
      availability: availabilityFromStage(inj?.stage),
      recovery_score: recoveryScore(w), sleep_hours: w?.sleep_hours ?? null, sleep_quality: w?.sleep_quality ?? null,
      last_checkin: w?.checkin_date || null,
      acute_load: l.acute || 0, chronic_load: l.chronic || 0, acwr: l.acwr ?? null, minutes7: l.minutes7 || 0,
    }
  })
}

/**
 * Regras de alerta (espelho da função generate_alerts do banco).
 * Cada alerta tem módulo → só quem pode ver o módulo recebe.
 */
export function computeAlerts({ clubId, overview, players, wellness, exams, plans, nutritionDaily, injuries }) {
  const today = todayISO(); const yesterday = daysAgoISO(1)
  const name = Object.fromEntries(players.map((p) => [p.id, p.name]))
  const alerts = []
  const add = (a) => alerts.push({ id: `al-${a.dedupe_key}`, club_id: clubId, created_at: new Date().toISOString(), resolved_at: null, ...a })

  for (const o of overview) {
    if (o.acwr > 1.3 && o.chronic_load > 0) add({ player_id: o.player_id, module: 'performance', severity: o.acwr > 1.5 ? 'vermelho' : 'amarelo', kind: 'carga', title: 'Alerta de carga', message: `${o.name}: carga aguda ${Math.round((o.acwr - 1) * 100)}% acima da média das últimas 4 semanas (ACWR ${o.acwr.toFixed(2)}).`, dedupe_key: `carga:${o.player_id}:${today}` })
  }
  const byPlayer = {}
  for (const w of wellness) if (w.moment === 'pre') (byPlayer[w.player_id] ||= []).push(w)
  for (const [pid, list] of Object.entries(byPlayer)) {
    const last3 = list.filter((w) => w.checkin_date > daysAgoISO(3))
    if (last3.length >= 3 && last3.every((w) => w.sleep_quality <= 2)) add({ player_id: pid, module: 'recuperacao', severity: 'amarelo', kind: 'sono', title: 'Alerta de sono', message: `${name[pid]}: queda na qualidade do sono por 3 dias.`, dedupe_key: `sono:${pid}:${today}` })
    const t = list.find((w) => w.checkin_date === today)
    if (t && recoveryScore(t) < 50) add({ player_id: pid, module: 'recuperacao', severity: 'amarelo', kind: 'wellness', title: 'Recuperação baixa', message: `${name[pid]}: recuperação de ${recoveryScore(t)}% no questionário de hoje.`, dedupe_key: `wellness:${pid}:${today}` })
  }
  for (const w of wellness) {
    if (w.checkin_date === today && w.pain) add({ player_id: w.player_id, module: 'saude', severity: 'amarelo', kind: 'dor', title: 'Dor informada pelo atleta', message: `${name[w.player_id]}: relatou dor${w.pain_location ? ` em ${w.pain_location.toLowerCase()}` : ''} hoje.`, dedupe_key: `dor:${w.player_id}:${today}:${w.moment}` })
  }
  for (const e of exams) {
    if (e.status === 'pendente' && e.scheduled_on && e.scheduled_on < today) add({ player_id: e.player_id, module: 'medico', severity: 'vermelho', kind: 'medico', title: 'Exame pendente', message: `${name[e.player_id]}: exame "${e.name}" previsto para ${e.scheduled_on.slice(8, 10)}/${e.scheduled_on.slice(5, 7)} ainda pendente.`, dedupe_key: `exame:${e.id}` })
  }
  const logged = new Set(nutritionDaily.filter((d) => d.log_date === yesterday).map((d) => d.player_id))
  for (const p of plans) {
    if (p.active && !logged.has(p.player_id)) add({ player_id: p.player_id, module: 'nutricao', severity: 'amarelo', kind: 'nutricao', title: 'Registro alimentar ausente', message: `${name[p.player_id]}: não registrou a alimentação de ontem.`, dedupe_key: `nutricao:${p.player_id}:${yesterday}` })
  }
  for (const i of injuries) {
    if (!['treino_completo', 'liberado'].includes(i.stage)) add({ player_id: i.player_id, module: 'saude', severity: 'vermelho', kind: 'fisioterapia', title: 'Atleta não liberado', message: `${name[i.player_id]}: ainda não está liberado para treino completo (etapa: ${stageLabel(i.stage).toLowerCase()}).`, dedupe_key: `fisio:${i.id}:${i.stage}` })
  }
  return alerts
}

/**
 * "Radar do atleta" — cada dimensão vira 🟢🟡🔴 com regra explícita.
 * Dimensões sem dado (ou sem permissão para ver) ficam neutras.
 */
export function athleteRadar({ overview, wellnessLast7 = [], nutritionLast7 = null }) {
  const level = (v) => v // helper legível
  const dims = []
  const acwr = overview?.acwr
  dims.push({ key: 'fisico', label: 'Risco físico', level: acwr == null ? null : acwr > 1.5 ? 'vermelho' : acwr > 1.3 || acwr < 0.8 ? 'amarelo' : 'verde', detail: acwr == null ? 'Sem carga registrada' : `ACWR ${acwr.toFixed(2)}` })
  const rec = overview?.recovery_score
  dims.push({ key: 'recuperacao', label: 'Recuperação', level: rec == null ? null : rec < 50 ? 'vermelho' : rec < 70 ? 'amarelo' : 'verde', detail: rec == null ? 'Sem questionário' : `${rec}% no último questionário` })
  const sleeps = wellnessLast7.filter((w) => w.sleep_hours != null)
  const avgSleep = sleeps.length ? sleeps.reduce((a, w) => a + Number(w.sleep_hours), 0) / sleeps.length : null
  dims.push({ key: 'sono', label: 'Sono', level: avgSleep == null ? null : avgSleep < 6.5 ? 'vermelho' : avgSleep < 7.5 ? 'amarelo' : 'verde', detail: avgSleep == null ? 'Sem registros' : `${avgSleep.toFixed(1)} h/noite (7 dias)` })
  dims.push({ key: 'nutricao', label: 'Nutrição', level: nutritionLast7 == null ? null : nutritionLast7 >= 6 ? 'verde' : nutritionLast7 >= 4 ? 'amarelo' : 'vermelho', detail: nutritionLast7 == null ? 'Sem acesso ou sem plano' : `${nutritionLast7}/7 dias registrados` })
  const av = overview?.availability
  dims.push({ key: 'disponibilidade', label: 'Disponibilidade', level: !av ? null : av === 'liberado' ? 'verde' : av === 'transicao' ? 'amarelo' : 'vermelho', detail: av ? (av === 'liberado' ? 'Liberado' : `${stageLabel(overview.injury_stage)} · ${overview.injury_location || ''}`) : '—' })
  return dims.map((d) => ({ ...d, level: level(d.level) }))
}

/** Texto-resumo baseado em regras (não é IA generativa nem diagnóstico). */
export function insightText(name, dims, trend = {}) {
  const bad = dims.filter((d) => d.level === 'vermelho' || d.level === 'amarelo')
  if (!bad.length) return `${name} está com todos os indicadores dentro do esperado.`
  const parts = []
  if (trend.recoveryDrop) parts.push('queda de recuperação nos últimos dias')
  const sono = dims.find((d) => d.key === 'sono'); if (sono?.level && sono.level !== 'verde') parts.push('redução do sono')
  const fis = dims.find((d) => d.key === 'fisico'); if (fis?.level && fis.level !== 'verde') parts.push(fis.detail.includes('ACWR') && Number(fis.detail.split(' ')[1]) < 0.8 ? 'carga abaixo do habitual' : 'aumento da carga de treinamento')
  const disp = dims.find((d) => d.key === 'disponibilidade'); if (disp?.level && disp.level !== 'verde') parts.push(`processo de retorno (${disp.detail})`)
  const nut = dims.find((d) => d.key === 'nutricao'); if (nut?.level && nut.level !== 'verde') parts.push('baixa adesão ao registro alimentar')
  if (!parts.length) parts.push(bad.map((d) => d.label.toLowerCase()).join(', '))
  const txt = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} e ${parts.at(-1)}` : parts[0]
  return `${name} apresenta ${txt}. Recomenda-se avaliação dos profissionais responsáveis.`
}

/** Métricas por 90 minutos e percentis dentro de uma população. */
export const per90 = (v, minutes) => (minutes ? Math.round(((v || 0) / minutes) * 90 * 100) / 100 : null)
export function percentile(value, population) {
  const vals = population.filter((v) => v != null)
  if (value == null || !vals.length) return null
  return Math.round((vals.filter((v) => v <= value).length / vals.length) * 100)
}

export const ageFrom = (birth) => {
  if (!birth) return null
  const b = new Date(birth); const n = new Date()
  let a = n.getFullYear() - b.getFullYear()
  if (n < new Date(n.getFullYear(), b.getMonth(), b.getDate())) a--
  return a
}
