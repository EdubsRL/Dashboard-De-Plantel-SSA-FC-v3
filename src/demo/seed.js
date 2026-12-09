/**
 * Dados FICTÍCIOS para o modo demonstração.
 * Nenhum nome, clube ou número representa pessoas reais.
 * Gerados de forma determinística (mesma semente → mesmos dados).
 */

let s = 20261207
const rnd = () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296)
const pick = (arr) => arr[Math.floor(rnd() * arr.length)]
const int = (a, b) => Math.floor(a + rnd() * (b - a + 1))
const round = (v, d = 1) => Math.round(v * 10 ** d) / 10 ** d
let idn = 1
const uid = (p = 'x') => `${p}-${String(idn++).padStart(6, '0')}`

const DAY = 86400000
const today = new Date(); today.setHours(0, 0, 0, 0)
const isoDate = (offset) => { const d = new Date(today.getTime() + offset * DAY); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const isoAt = (offset, h = 9, m = 0) => {
  const d = new Date(today.getTime() + offset * DAY); d.setHours(h, m, 0, 0); return d.toISOString()
}

const FIRST = ['Lucas', 'Gabriel', 'Pedro', 'Mateus', 'Rafael', 'Thiago', 'Caio', 'Davi', 'Enzo', 'Kauã', 'Arthur', 'Vitor', 'Igor', 'Ryan', 'Samuel', 'Bruno', 'Renan', 'Breno', 'Luan', 'Ícaro', 'Yuri', 'Henrique', 'Otávio', 'Wesley', 'Natan', 'Murilo', 'João', 'Felipe', 'Diego', 'Alan']
const LAST = ['Souza', 'Santos', 'Oliveira', 'Lima', 'Costa', 'Ribeiro', 'Almeida', 'Barbosa', 'Rocha', 'Nascimento', 'Moura', 'Teixeira', 'Pires', 'Cardoso', 'Freitas', 'Araújo', 'Batista', 'Reis', 'Campos', 'Duarte']
const POS = ['Goleiro', 'Goleiro', 'Lateral Direito', 'Lateral Direito', 'Zagueiro', 'Zagueiro', 'Zagueiro', 'Zagueiro', 'Lateral Esquerdo', 'Lateral Esquerdo', 'Volante', 'Volante', 'Volante', 'Meia', 'Meia', 'Meia', 'Ponta Direita', 'Ponta Direita', 'Ponta Esquerda', 'Ponta Esquerda', 'Centroavante', 'Centroavante']
const usedNames = new Set()
const name = () => {
  let n
  do { n = `${pick(FIRST)} ${pick(LAST)}` } while (usedNames.has(n))
  usedNames.add(n); return n
}

export function buildSeed() {
  s = 20261207; idn = 1; usedNames.clear()
  const club = { id: 'club-ssa', name: 'SSA FC', slug: 'ssa-fc', logo_url: '/ssa-fc-logo.webp' }
  const plantels = [
    { id: 'pl-sub15', club_id: club.id, name: 'Sub-15', category: 'Sub-15', season: '2026', created_at: isoAt(-300) },
    { id: 'pl-sub17', club_id: club.id, name: 'Sub-17', category: 'Sub-17', season: '2026', created_at: isoAt(-300) },
  ]

  // ---------- atletas ----------
  const players = []
  for (const pl of plantels) {
    const baseYear = pl.id === 'pl-sub15' ? 2011 : 2009
    POS.forEach((pos, i) => {
      const h = pos === 'Goleiro' ? int(178, 188) : pos === 'Zagueiro' ? int(176, 186) : int(163, 180)
      players.push({
        id: uid('pl'), plantel_id: pl.id, name: name(),
        birth_date: `${baseYear + (i % 2)}-${String(int(1, 12)).padStart(2, '0')}-${String(int(1, 28)).padStart(2, '0')}`,
        primary_position: pos, dominant_foot: pos.includes('Esquerd') ? 'Esquerdo' : pick(['Direito', 'Direito', 'Direito', 'Esquerdo', 'Ambos']),
        technical_rating: pick(['A', 'B', 'B', 'C', 'C', 'C', 'D']), status: 'No clube', is_registered: rnd() > 0.15,
        secondary_positions: [], indicated_by: pick(['', '', 'Peneira 2025', 'Escolinha parceira']),
        photo_url: null, documents: [], internal_id: `SSA-${pl.category.replace('Sub-', '')}-${String(i + 1).padStart(3, '0')}`,
        height_cm: h, weight_kg: round(h - 108 + rnd() * 10, 1),
        phone: null, guardian_name: `${pick(['Maria', 'Ana', 'Cláudia', 'José', 'Carlos'])} ${pick(LAST)}`, guardian_phone: '(71) 9 0000-0000',
        club_history: [], created_at: isoAt(-int(20, 300)),
      })
    })
  }

  // Sub-15 com carências (laterais esquerdos e centroavantes) → o scouting mostra a necessidade
  const sub15 = players.filter((x) => x.plantel_id === 'pl-sub15')
  sub15.filter((x) => x.primary_position === 'Lateral Esquerdo')[1].primary_position = 'Volante'
  sub15.filter((x) => x.primary_position === 'Centroavante')[1].primary_position = 'Ponta Direita'

  // ---------- usuários de demonstração (um por papel) ----------
  const roleUsers = [
    ['admin', 'Eduardo Admin'], ['diretor', 'Diretor Esportivo'], ['tecnico', 'Técnico Sub-15'],
    ['preparador', 'Preparador Físico'], ['nutricionista', 'Nutricionista'], ['fisioterapeuta', 'Fisioterapeuta'],
    ['medico', 'Médico do Clube'], ['psicologo', 'Psicóloga'], ['scout', 'Analista de Scouting'], ['atleta', null],
  ]
  const users = []; const memberships = []
  for (const [role, full] of roleUsers) {
    const id = `user-${role}`
    const player = role === 'atleta' ? players[13] : null
    users.push({ id, email: `${role}@demo.squadia.app`, full_name: full || player.name })
    memberships.push({ id: uid('mb'), user_id: id, club_id: club.id, role, player_id: player?.id || null, active: true })
  }

  // ---------- calendário ----------
  const events = []
  for (let d = -34; d <= 14; d++) {
    const date = new Date(today.getTime() + d * DAY); const wd = date.getDay()
    for (const pl of plantels) {
      if (wd === 0) continue
      if (wd === 6) {
        events.push({ id: uid('ev'), club_id: club.id, plantel_id: pl.id, type: 'jogo', title: `${pl.category} x ${pick(['Atlético Norte', 'União Litoral', 'Esporte Recôncavo', 'Serrano FC', 'Real Sertão'])}`, opponent: 'Adversário fictício', starts_at: isoAt(d, 15), ends_at: isoAt(d, 17), location: pick(['Casa', 'Fora']), planned_duration_min: 80, planned_rpe: 8, details: {}, visible_to_athletes: true })
      } else {
        const intense = wd === 3
        events.push({ id: uid('ev'), club_id: club.id, plantel_id: pl.id, type: wd === 1 ? 'recuperacao' : 'treino', title: wd === 1 ? 'Regenerativo' : intense ? 'Treino de alta intensidade' : pick(['Treino técnico-tático', 'Treino de transição', 'Bola parada']), objective: pick(['Pressão pós-perda', 'Saída de bola', 'Finalização', 'Organização defensiva']), content: 'Aquecimento, rondo 5x2, jogo posicional, finalização.', cycle: `Microciclo ${Math.floor((d + 40) / 7)}`, starts_at: isoAt(d, pl.id === 'pl-sub15' ? 8 : 15), ends_at: isoAt(d, pl.id === 'pl-sub15' ? 10 : 17), location: 'CT', planned_duration_min: wd === 1 ? 45 : 90, planned_rpe: wd === 1 ? 3 : intense ? 8 : 6, details: {}, visible_to_athletes: true })
      }
    }
  }
  events.push(
    { id: uid('ev'), club_id: club.id, plantel_id: 'pl-sub17', type: 'viagem', title: 'Viagem — Copa Regional', starts_at: isoAt(5, 6), ends_at: isoAt(7, 20), location: 'Feira de Santana', details: { hotel: 'Hotel Central', transporte: 'Ônibus do clube — saída 06:00', checklist: ['Uniformes', 'Kit de hidratação', 'Documentos'], nutricao: 'Lanches pré-viagem e jantar rico em carboidratos' }, visible_to_athletes: true },
    { id: uid('ev'), club_id: club.id, plantel_id: null, type: 'avaliacao', title: 'Avaliação física trimestral', starts_at: isoAt(3, 8), location: 'CT', details: {}, visible_to_athletes: true },
    { id: uid('ev'), club_id: club.id, plantel_id: null, type: 'reuniao', title: 'Reunião multidisciplinar', starts_at: isoAt(1, 17), location: 'Sala de análise', details: {}, visible_to_athletes: false },
    { id: uid('ev'), club_id: club.id, plantel_id: null, type: 'consulta', title: 'Consultas médicas de rotina', starts_at: isoAt(2, 14), location: 'DM', details: {}, visible_to_athletes: false },
  )

  // Baianão 2027 — jogos do SSA (datas do calendário oficial da planilha do clube)
  const BAIANAO = [
    [1, '2027-01-09', 'Bahia', 'Fora', '17591909'], [2, '2027-01-12', 'Fluminense de Feira', 'Casa', '17591916'],
    [3, '2027-01-16', 'Jacuipense', 'Fora', '17591919'], [4, '2027-01-19', 'AD Jequié', 'Fora', '17591924'],
    [5, '2027-01-23', 'Galícia', 'Casa', '17591932'], [6, '2027-01-30', 'Juazeirense', 'Fora', '17591935'],
    [7, '2027-02-06', 'Porto SC', 'Casa', '17591942'], [8, '2027-02-13', 'Vitória', 'Fora', '17591947'],
    [9, '2027-02-21', 'Barcelona de Ilhéus', 'Casa', '17591951'],
  ]
  for (const [r, date, opp, mando, ref] of BAIANAO) {
    const start = new Date(`${date}T15:30:00-03:00`)
    events.push({ id: uid('ev'), club_id: club.id, plantel_id: null, type: 'jogo', title: mando === 'Casa' ? `SSA FC x ${opp}` : `${opp} x SSA FC`, opponent: opp, starts_at: start.toISOString(), ends_at: new Date(start.getTime() + 2 * 3600e3).toISOString(), location: null, planned_duration_min: 90, planned_rpe: 8, details: { competicao: 'Baianão 2027', rodada: r, mando, ref }, visible_to_athletes: true })
  }

  // ---------- lesões (afetam disponibilidade e carga) ----------
  const injured = [
    { p: players[4], type: 'Muscular', loc: 'Posterior de coxa', stage: 'reabilitacao', days: 12, exp: 5, sev: 'moderada' },
    { p: players[15], type: 'Ligamentar', loc: 'Tornozelo', stage: 'tratamento', days: 4, exp: 9, sev: 'moderada' },
    { p: players[20], type: 'Muscular', loc: 'Adutor', stage: 'treino_parcial', days: 15, exp: 2, sev: 'leve' },
    { p: players[30], type: 'Contusão', loc: 'Joelho', stage: 'campo', days: 9, exp: 4, sev: 'leve' },
  ]
  const injuries = []; const injury_stage_log = []; const treatments = []
  const STAGES = ['lesao', 'tratamento', 'reabilitacao', 'campo', 'treino_parcial', 'treino_completo', 'liberado']
  for (const it of injured) {
    const id = uid('inj')
    injuries.push({ id, player_id: it.p.id, injury_date: isoDate(-it.days), type: it.type, body_location: it.loc, side: pick(['Direito', 'Esquerdo']), mechanism: pick(['Sem contato', 'Contato', 'Sobrecarga']), severity: it.sev, diagnosis: `${it.type} — ${it.loc} (grau ${it.sev === 'leve' ? 'I' : 'II'})`, expected_return: isoDate(it.exp), stage: it.stage, created_at: isoAt(-it.days) })
    it.p.status = 'Lesionado'
    const upTo = STAGES.indexOf(it.stage)
    for (let k = 0; k <= upTo; k++) injury_stage_log.push({ id: uid('isl'), injury_id: id, stage: STAGES[k], validated_role: k === 0 ? 'medico' : 'fisioterapeuta', notes: k === upTo ? 'Evolução dentro do esperado' : null, created_at: isoAt(-it.days + Math.round((k * it.days) / (upTo + 1)), 10) })
    for (let k = it.days; k > 0; k -= 2) treatments.push({ id: uid('tr'), injury_id: id, player_id: it.p.id, treated_on: isoDate(-k), procedures: pick(['Crioterapia + liberação miofascial', 'Fortalecimento excêntrico', 'Propriocepção', 'Eletroterapia']), exercises: 'Nórdicos 3x6, ponte unilateral 3x10', pain_0_10: Math.max(0, Math.round(7 - (it.days - k) / 2)), created_at: isoAt(-k, 11) })
  }
  // uma lesão antiga já liberada
  injuries.push({ id: uid('inj'), player_id: players[9].id, injury_date: isoDate(-60), type: 'Muscular', body_location: 'Panturrilha', side: 'Direito', mechanism: 'Sobrecarga', severity: 'leve', diagnosis: 'Estiramento grau I', expected_return: isoDate(-45), stage: 'liberado', closed_at: isoDate(-44), created_at: isoAt(-60) })
  const injuredIds = new Set(injured.map((x) => x.p.id))
  const partialIds = new Set(injured.filter((x) => ['campo', 'treino_parcial'].includes(x.stage)).map((x) => x.p.id))

  // ---------- carga, GPS, wellness ----------
  const session_loads = []; const gps_metrics = []; const wellness_checkins = []; const match_stats = []
  const overload = new Set([players[2].id, players[25].id, players[37].id]) // picos de carga → alertas
  const poorSleep = new Set([players[7].id, players[28].id])
  for (const ev of events.filter((e) => ['treino', 'jogo', 'recuperacao'].includes(e.type) && e.starts_at < isoAt(0, 23))) {
    const daysAgo = Math.round((today - new Date(ev.starts_at)) / DAY)
    for (const p of players.filter((x) => x.plantel_id === ev.plantel_id)) {
      if (injuredIds.has(p.id) && !partialIds.has(p.id) && daysAgo < 16) continue
      const isGK = p.primary_position === 'Goleiro'
      let minutes = ev.type === 'jogo' ? (rnd() > 0.35 ? int(55, 80) : int(0, 30)) : ev.planned_duration_min - int(0, 10)
      if (partialIds.has(p.id) && daysAgo < 6) minutes = Math.round(minutes * 0.5)
      if (minutes === 0) continue
      let rpe = Math.min(10, Math.max(1, Math.round(ev.planned_rpe + (rnd() - 0.5) * 3)))
      if (overload.has(p.id) && daysAgo < 7) { rpe = Math.min(10, rpe + 2); minutes += 15 }
      session_loads.push({ id: uid('sl'), event_id: ev.id, player_id: p.id, attended: true, minutes, rpe, load: minutes * rpe, created_at: ev.starts_at })
      if (ev.type !== 'recuperacao') {
        const dist = isGK ? int(2800, 4200) : int(5200, 8200) * (minutes / 90)
        gps_metrics.push({ id: uid('gps'), event_id: ev.id, player_id: p.id, recorded_on: ev.starts_at.slice(0, 10), total_distance_m: Math.round(dist), hsr_m: Math.round(dist * (isGK ? 0.02 : 0.08 + rnd() * 0.04)), sprint_m: Math.round(dist * (isGK ? 0.005 : 0.02 + rnd() * 0.02)), accelerations: int(20, 55), decelerations: int(18, 50), max_speed_kmh: round(isGK ? 24 + rnd() * 3 : 27 + rnd() * 6), player_load: Math.round(dist / 12), meters_per_min: Math.round(dist / Math.max(minutes, 1)) })
      }
      if (ev.type === 'jogo') {
        const att = ['Centroavante', 'Ponta Direita', 'Ponta Esquerda', 'Meia'].includes(p.primary_position)
        match_stats.push({ id: uid('ms'), event_id: ev.id, player_id: p.id, started: minutes >= 55, minutes, goals: att && rnd() > 0.78 ? int(1, 2) : 0, assists: rnd() > 0.85 ? 1 : 0, yellow_cards: rnd() > 0.88 ? 1 : 0, red_cards: 0, rating: round(5.5 + rnd() * 3), notes: null })
      }
    }
  }
  for (let d = -13; d <= 0; d++) {
    for (const p of players) {
      if (d === 0 && rnd() > 0.82) continue // nem todos responderam hoje
      const bad = poorSleep.has(p.id) && d >= -3
      const tired = overload.has(p.id) && d >= -4
      const base = injuredIds.has(p.id) ? 3 : 4
      const v = (b) => Math.max(1, Math.min(5, b + (rnd() > 0.75 ? -1 : 0) + (rnd() > 0.9 ? 1 : 0)))
      const w = { id: uid('wc'), player_id: p.id, checkin_date: isoDate(d), moment: 'pre', sleep_hours: bad ? round(5 + rnd()) : round(7 + rnd() * 2), sleep_quality: bad ? int(1, 2) : v(base), fatigue: tired ? int(1, 2) : v(base), soreness: tired || injuredIds.has(p.id) ? int(2, 3) : v(base), stress: v(4), mood: v(4), readiness: tired ? 2 : v(base), pain: injuredIds.has(p.id) && rnd() > 0.5, pain_location: injuredIds.has(p.id) ? injured.find((x) => x.p.id === p.id)?.loc : null, created_at: isoAt(d, 7) }
      w.recovery_score = Math.round(((w.sleep_quality + w.fatigue + w.soreness + w.stress + w.mood + w.readiness) / 30) * 100)
      wellness_checkins.push(w)
    }
  }
  // atleta com dor nova hoje
  const painToday = wellness_checkins.find((w) => w.player_id === players[11].id && w.checkin_date === isoDate(0))
  if (painToday) Object.assign(painToday, { pain: true, pain_location: 'Joelho direito' })

  // ---------- avaliações físicas e técnicas ----------
  const physical_assessments = []; const technical_evaluations = []
  for (const p of players) {
    for (const off of [-90, -2]) {
      const gk = p.primary_position === 'Goleiro'
      const better = off === -2 ? 1 : 0
      physical_assessments.push({ id: uid('pa'), player_id: p.id, assessed_on: isoDate(off), weight_kg: round(p.weight_kg - (better ? 0 : 1.2)), height_cm: p.height_cm - (better ? 0 : 1), body_fat_pct: round(10 + rnd() * 6 - better * 0.8), cmj_cm: round((gk ? 38 : 34) + rnd() * 10 + better * 1.5), sprint_10m_s: round(1.95 - rnd() * 0.2 - better * 0.03, 2), sprint_30m_s: round(4.6 - rnd() * 0.4 - better * 0.06, 2), agility_s: round(16.8 - rnd() * 1.2, 2), yoyo_m: int(1200, 2200) + better * 120, vo2max: round(48 + rnd() * 8 + better), notes: null, created_at: isoAt(off) })
    }
    const f = () => int(2, 5)
    technical_evaluations.push({ id: uid('te'), player_id: p.id, evaluated_on: isoDate(-int(3, 25)), fundamentals: { passe: f(), dominio: f(), finalizacao: f(), drible: f(), cabeceio: f(), marcacao: f(), visao_de_jogo: f(), tomada_de_decisao: f() }, overall: null, notes: null, created_at: isoAt(-10) })
  }
  technical_evaluations.forEach((t) => { const v = Object.values(t.fundamentals); t.overall = round(v.reduce((a, b) => a + b, 0) / v.length) })

  // ---------- saúde: prontuário e exames ----------
  const medical_records = []; const medical_exams = []
  for (const p of players.slice(0, 18)) {
    medical_records.push({ id: uid('mr'), player_id: p.id, kind: 'consulta', recorded_on: isoDate(-int(5, 60)), complaint: pick(['Avaliação pré-temporada', 'Dor lombar leve', 'Check-up']), diagnosis: pick(['Apto', 'Lombalgia mecânica', 'Sem alterações']), conduct: pick(['Liberado', 'Alongamento + reavaliação em 15 dias']), clearance: 'liberado', created_at: isoAt(-20) })
  }
  medical_records.push({ id: uid('mr'), player_id: players[6].id, kind: 'alergia', recorded_on: isoDate(-200), notes: 'Alergia a dipirona', created_at: isoAt(-200) })
  for (const p of players.slice(0, 22)) {
    medical_exams.push({ id: uid('me'), player_id: p.id, category: pick(['hemograma', 'cardiologico', 'bioquimico']), name: pick(['Hemograma completo', 'ECG de repouso', 'Ferritina e vitamina D']), scheduled_on: isoDate(-int(10, 40)), done_on: isoDate(-int(1, 9)), status: 'realizado', result_summary: 'Dentro da normalidade', created_at: isoAt(-30) })
  }
  medical_exams.push({ id: uid('me'), player_id: players[17].id, category: 'cardiologico', name: 'Ecocardiograma', scheduled_on: isoDate(-3), status: 'pendente', created_at: isoAt(-15) })
  medical_exams.push({ id: uid('me'), player_id: players[33].id, category: 'imagem', name: 'Ressonância de joelho', scheduled_on: isoDate(4), status: 'pendente', created_at: isoAt(-2) })

  // ---------- nutrição ----------
  const nutrition_plans = []; const nutrition_daily = []; const nutrition_assessments = []
  for (const p of players) {
    const kcal = Math.round(p.weight_kg * 48 / 50) * 50
    nutrition_plans.push({ id: uid('np'), player_id: p.id, valid_from: isoDate(-20), active: true, kcal, protein_g: Math.round(p.weight_kg * 1.6), carbs_g: Math.round(p.weight_kg * 6), fat_g: Math.round((kcal * 0.25) / 9), water_target_ml: Math.round(p.weight_kg * 45 / 100) * 100, meals: [{ name: 'Café da manhã', time: '07:00', items: 'Pão integral, ovos mexidos, fruta, leite' }, { name: 'Lanche', time: '10:30', items: 'Iogurte + granola' }, { name: 'Almoço', time: '12:30', items: 'Arroz, feijão, frango grelhado, salada, legumes' }, { name: 'Pré-treino', time: '14:30', items: 'Banana + mel, água' }, { name: 'Pós-treino', time: '17:15', items: 'Shake de leite com fruta + sanduíche natural' }, { name: 'Jantar', time: '20:00', items: 'Macarrão, carne magra, legumes' }], strategies: { pre_jogo: 'Refeição rica em carboidratos 3h antes; evitar frituras.', pos_jogo: 'Carboidrato + proteína em até 1h; reidratar 150% do peso perdido.', viagem: 'Levar lanches: frutas, sanduíches, água e isotônico.', concentracao: 'Cardápio alinhado com o hotel; evitar alimentos novos.' }, created_at: isoAt(-20) })
    nutrition_assessments.push({ id: uid('na'), player_id: p.id, assessed_on: isoDate(-20), goal: pick(['Manutenção', 'Ganho de massa magra', 'Ajuste de % de gordura']), restrictions: pick(['', '', 'Intolerância à lactose']), allergies: '', created_at: isoAt(-20) })
    for (let d = -7; d <= 0; d++) {
      if (d === -1 && [players[3].id, players[19].id, players[29].id].includes(p.id)) continue // sem registro ontem → alerta
      if (rnd() > 0.88) continue
      nutrition_daily.push({ id: uid('nd'), player_id: p.id, log_date: isoDate(d), meals: { cafe: 'Conforme plano', almoco: 'Conforme plano', jantar: rnd() > 0.8 ? 'Lanche rápido' : 'Conforme plano' }, water_ml: int(1800, 3600), urine_color: int(1, 5), weight_pre: p.weight_kg, weight_post: round(p.weight_kg - rnd() * 1.4), hunger: int(2, 4), energy: int(3, 5), created_at: isoAt(d, 21) })
    }
  }

  // ---------- psicologia (privado) ----------
  const psych_sessions = players.slice(0, 6).map((p) => ({ id: uid('ps'), player_id: p.id, session_date: isoDate(-int(2, 20)), mood: int(3, 5), stress: int(2, 4), anxiety: int(2, 4), motivation: int(3, 5), confidence: int(3, 5), sleep: int(3, 5), notes: 'Acompanhamento de rotina (registro fictício).', created_at: isoAt(-10) }))

  // ---------- scouting: alvos FICTÍCIOS de séries inferiores ----------
  const COMPS = [
    ['Série C', 'C', 'BA'], ['Série D', 'D', 'BA'], ['Série D', 'D', 'PE'], ['Baiano', 'Estadual', 'BA'], ['Baiano Série B', 'Estadual', 'BA'],
    ['Pernambucano', 'Estadual', 'PE'], ['Sergipano', 'Estadual', 'SE'], ['Brasileiro Sub-20', 'Base', 'BA'], ['Copa SP Jr.', 'Base', 'SP'], ['Série C', 'C', 'CE'],
  ]
  const TEAMS = ['Atlético Norte', 'União Litoral', 'Esporte Recôncavo', 'Serrano FC', 'Real Sertão', 'Juventude do Vale', 'Ferroviário do Agreste', 'Grêmio Chapada', 'Botafogo do Sertão (fict.)', 'Ipiranga da Serra']
  const SP_POS = ['Zagueiro', 'Lateral Direito', 'Lateral Esquerdo', 'Volante', 'Meia', 'Ponta Direita', 'Ponta Esquerda', 'Centroavante', 'Goleiro']
  const scout_players = []; const scout_stats = []; const scout_reports = []
  for (let i = 0; i < 36; i++) {
    const [comp, tier, uf] = pick(COMPS)
    const pos = pick(SP_POS)
    const age = tier === 'Base' ? int(17, 20) : int(19, 27)
    const sp = { id: uid('sp'), club_id: club.id, name: name(), birth_date: `${2026 - age}-${String(int(1, 12)).padStart(2, '0')}-15`, nationality: 'Brasil', position: pos, secondary_positions: [], foot: pick(['Direito', 'Direito', 'Esquerdo']), height_cm: int(168, 190), current_club: pick(TEAMS), competition: comp, tier, state: uf, contract_until: isoDate(int(30, 500)), agent: rnd() > 0.5 ? 'Agente fictício' : null, source: pick(['manual', 'manual', 'api-football', 'csv']), external_ids: {}, pipeline: pick(['observar', 'observar', 'monitorar', 'monitorar', 'avaliar_presencial', 'negociar', 'descartado']), priority: int(1, 3), created_at: isoAt(-int(1, 120)) }
    scout_players.push(sp)
    const apps = int(8, 22); const minutes = apps * int(45, 85)
    const att = ['Centroavante', 'Ponta Direita', 'Ponta Esquerda', 'Meia'].includes(pos)
    const def = ['Zagueiro', 'Volante', 'Lateral Direito', 'Lateral Esquerdo'].includes(pos)
    scout_stats.push({ id: uid('ss'), scout_player_id: sp.id, season: '2026', competition: comp, team: sp.current_club, appearances: apps, starts: Math.max(0, apps - int(0, 5)), minutes, goals: att ? int(1, 11) : int(0, 2), assists: att ? int(0, 6) : int(0, 3), yellow_cards: int(0, 6), red_cards: rnd() > 0.85 ? 1 : 0, extra: { chutes: att ? int(15, 55) : int(1, 10), passes_chave: int(4, 30), desarmes: def ? int(25, 70) : int(3, 20), interceptacoes: def ? int(15, 45) : int(2, 12), duelos_aereos_ganhos: pos === 'Zagueiro' || pos === 'Centroavante' ? int(30, 80) : int(3, 20), dribles: att ? int(10, 45) : int(1, 12) }, source: sp.source === 'manual' ? 'observação' : sp.source, fetched_at: isoAt(-int(1, 10)) })
    if (rnd() > 0.35) {
      const r = () => int(2, 5)
      const ratings = { tecnico: r(), tatico: r(), fisico: r(), mental: r(), velocidade: r(), primeiro_toque: r(), tomada_de_decisao: r(), jogo_aereo: r() }
      const avg = Object.values(ratings).reduce((a, b) => a + b, 0) / 8
      scout_reports.push({ id: uid('sr'), scout_player_id: sp.id, observed_on: isoDate(-int(1, 60)), match_observed: `${sp.current_club} x ${pick(TEAMS)}`, context: pick(['presencial', 'video', 'video', 'dados']), ratings, potential: avg > 4 ? 'A' : avg > 3.5 ? 'B' : avg > 3 ? 'C' : 'D', recommendation: avg > 3.9 ? 'contratar' : avg > 3 ? 'monitorar' : 'descartar', strengths: pick(['Leitura de jogo e passe vertical', 'Aceleração e 1x1', 'Jogo aéreo e liderança', 'Finalização com os dois pés']), weaknesses: pick(['Recomposição defensiva', 'Tomada de decisão sob pressão', 'Força nos duelos', 'Regularidade']), notes: 'Relatório fictício de demonstração.', created_by: 'user-scout', created_at: isoAt(-5) })
    }
  }

  const data_sync_runs = [
    { id: uid('ds'), club_id: club.id, source: 'api-football', started_at: isoAt(-1, 3), finished_at: isoAt(-1, 3, 2), status: 'ok', items: 42, message: 'Série C/D — estatísticas de temporada (demonstração)' },
    { id: uid('ds'), club_id: club.id, source: 'csv', started_at: isoAt(-6, 14), finished_at: isoAt(-6, 14, 1), status: 'ok', items: 12, message: 'Planilha da Copa SP Jr. importada' },
  ]

  const role_permissions = []
  const audit_log = [
    { id: 1, at: isoAt(0, 7, 40), actor: 'user-fisioterapeuta', action: 'UPDATE', table_name: 'injuries', row_id: injuries[0].id, club_id: club.id, changed_columns: ['stage'] },
    { id: 2, at: isoAt(0, 7, 12), actor: 'user-preparador', action: 'INSERT', table_name: 'session_loads', row_id: 'sl', club_id: club.id, changed_columns: null },
    { id: 3, at: isoAt(-1, 18, 5), actor: 'user-nutricionista', action: 'UPDATE', table_name: 'nutrition_plans', row_id: 'np', club_id: club.id, changed_columns: ['kcal', 'carbs_g'] },
    { id: 4, at: isoAt(-1, 16, 30), actor: 'user-admin', action: 'INSERT', table_name: 'memberships', row_id: 'mb', club_id: club.id, changed_columns: null },
    { id: 5, at: isoAt(-2, 10, 2), actor: 'user-medico', action: 'INSERT', table_name: 'medical_records', row_id: 'mr', club_id: club.id, changed_columns: null },
  ]

  return {
    clubs: [club], plantels, players, users, memberships, role_permissions,
    lineups: [], lineup_players: [], events, event_squad: [],
    session_loads, gps_metrics, physical_assessments, match_stats, technical_evaluations,
    injuries, injury_stage_log, treatments, medical_records, medical_exams,
    nutrition_assessments, nutrition_plans, nutrition_daily, wellness_checkins, psych_sessions,
    alerts: [], scout_players, scout_stats, scout_reports, data_sync_runs, audit_log,
  }
}
