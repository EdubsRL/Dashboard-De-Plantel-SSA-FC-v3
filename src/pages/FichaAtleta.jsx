import { useMemo, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import {
  ArrowLeft, Dumbbell, HeartPulse, Salad, MoonStar, Brain, Activity, LayoutDashboard, Plus, Stethoscope, Sparkles, FileDown,
} from 'lucide-react'
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, LineChart, Line, ReferenceLine,
} from 'recharts'
import { useAuth } from '../context/AuthContext'
import { usePlayers } from '../context/PlayersContext'
import { supabase } from '../lib/supabase'
import { api } from '../services/data'
import {
  buildOverview, athleteRadar, insightText, ageFrom, stageLabel, STAGES, daysAgoISO, acwrZone, localISO,
} from '../lib/analytics'
import {
  PageHeader, Card, Kpi, StatusPill, Tabs, Empty, PlayerAvatar, Meter, Badge, useAsync, SERIES, STATUS, CHART,
} from '../components/ui'
import { FUNDAMENTALS, TechEvalForm, AssessmentForm, InjuryForm, StageForm, TreatmentForm, NutritionPlanForm, PsychForm, MedicalRecordForm, ExamForm } from '../components/forms'
import PageLoader from '../components/feedback/PageLoader'

const LEVEL = { verde: 'Adequado', amarelo: 'Atenção', vermelho: 'Crítico' }

async function loadAthlete(id) {
  const ids = [id]
  const get = (t, order) => api.byPlayers(t, ids, { order })
  const [player, injuries, wellness, assessments, evaluations, matchStats, plans, daily, records, exams, psych, treatments, nAssess] = await Promise.all([
    supabase.from('players').select('*').eq('id', id).maybeSingle().then((r) => r.data),
    get('injuries', 'injury_date'), api.byPlayers('wellness_checkins', ids, { dateCol: 'checkin_date', sinceDays: 28, order: 'checkin_date', asc: true }),
    get('physical_assessments', 'assessed_on'), get('technical_evaluations', 'evaluated_on'), get('match_stats', 'created_at'),
    get('nutrition_plans', 'valid_from'), api.byPlayers('nutrition_daily', ids, { dateCol: 'log_date', sinceDays: 14, order: 'log_date' }),
    get('medical_records', 'recorded_on'), get('medical_exams', 'scheduled_on'), get('psych_sessions', 'session_date'), get('treatments', 'treated_on'),
    get('nutrition_assessments', 'assessed_on'),
  ])
  if (!player) return { player: null }
  const { data: plantel } = await supabase.from('plantels').select('*').eq('id', player.plantel_id).maybeSingle()
  const events = await api.events(plantel.club_id, { from: new Date(Date.now() - 42 * 864e5).toISOString() })
  const loads = (await api.loads(events.map((e) => e.id))).filter((l) => l.player_id === id)
  const gps = (await api.gps(events.map((e) => e.id))).filter((g) => g.player_id === id)
  const stageLog = await api.stageLog(injuries.map((i) => i.id))
  return { player, plantel, injuries, wellness, assessments, evaluations, matchStats, plans, daily, records, exams, psych, treatments, nAssess, events, loads, gps, stageLog }
}

export default function FichaAtleta() {
  const { id } = useParams()
  const { can } = useAuth()
  const { players } = usePlayers()
  const { data, loading, error, reload } = useAsync(() => loadAthlete(id), [id])
  const [tab, setTab] = useState('geral')
  const [modal, setModal] = useState(null)

  const d = useMemo(() => {
    if (!data?.player) return null
    const ov = buildOverview({ players: [data.player], plantels: [data.plantel], injuries: data.injuries, wellness: data.wellness, loads: data.loads, events: data.events })[0]
    const w7 = data.wellness.filter((w) => w.checkin_date > daysAgoISO(7))
    const hasPlan = data.plans.some((p) => p.active)
    const n7 = can('nutricao') && hasPlan ? new Set(data.daily.filter((x) => x.log_date > daysAgoISO(7)).map((x) => x.log_date)).size : null
    const dims = athleteRadar({ overview: { ...ov, acwr: can('performance') ? ov.acwr : null, recovery_score: can('recuperacao') ? ov.recovery_score : null }, wellnessLast7: can('recuperacao') ? w7 : [], nutritionLast7: n7 })
    const recs = data.wellness.filter((w) => w.moment === 'pre').map((w) => w.recovery_score)
    const recoveryDrop = recs.length >= 4 && recs.slice(-3).reduce((a, b) => a + b, 0) / 3 < recs.slice(0, -3).reduce((a, b) => a + b, 0) / Math.max(1, recs.length - 3) - 8
    const evById = Object.fromEntries(data.events.map((e) => [e.id, e]))
    const loadByDay = {}
    data.loads.forEach((l) => { const e = evById[l.event_id]; if (e) { const k = localISO(new Date(e.starts_at)); loadByDay[k] = (loadByDay[k] || 0) + (l.load ?? l.minutes * l.rpe) } })
    const loadSeries = Array.from({ length: 28 }, (_, i) => { const k = daysAgoISO(27 - i); return { label: `${k.slice(8)}/${k.slice(5, 7)}`, carga: loadByDay[k] || 0 } })
    const recSeries = data.wellness.filter((w) => w.moment === 'pre').map((w) => ({ label: `${w.checkin_date.slice(8)}/${w.checkin_date.slice(5, 7)}`, rec: w.recovery_score, sono: w.sleep_hours }))
    const ms = data.matchStats
    const season = { jogos: ms.length, titular: ms.filter((x) => x.started).length, minutos: ms.reduce((a, x) => a + (x.minutes || 0), 0), gols: ms.reduce((a, x) => a + (x.goals || 0), 0), assist: ms.reduce((a, x) => a + (x.assists || 0), 0), cartoes: ms.reduce((a, x) => a + (x.yellow_cards || 0) + (x.red_cards || 0), 0) }
    const trainings = data.events.filter((e) => e.type === 'treino' && e.starts_at < new Date().toISOString() && (!e.plantel_id || e.plantel_id === data.player.plantel_id))
    const attended = new Set(data.loads.map((l) => l.event_id))
    const presence = trainings.length ? Math.round((trainings.filter((t) => attended.has(t.id)).length / trainings.length) * 100) : null
    return { ov, dims, insight: insightText(data.player.name.split(' ')[0], dims, { recoveryDrop }), loadSeries, recSeries, season, presence, evById }
  }, [data, can])

  if (loading) return <PageLoader />
  if (error) return <Empty title="Erro ao carregar a ficha" text={error.message} />
  if (!data?.player) return <Empty title="Atleta não encontrado" text="Ele pode ter sido removido ou você não tem acesso." action={<Link to="/plantel" className="btn-secondary">Voltar</Link>} />

  const p = data.player
  const tabs = [
    { key: 'geral', label: 'Visão geral', icon: LayoutDashboard },
    can('performance') && { key: 'fisico', label: 'Preparação física', icon: Dumbbell },
    can('tecnico') && { key: 'tecnico', label: 'Técnico', icon: Activity },
    can('saude') && { key: 'saude', label: 'Saúde', icon: HeartPulse, count: data.injuries.filter((i) => i.stage !== 'liberado').length || null },
    can('nutricao') && { key: 'nutricao', label: 'Nutrição', icon: Salad },
    can('recuperacao') && { key: 'recuperacao', label: 'Recuperação', icon: MoonStar },
    can('psicologia') && { key: 'psicologia', label: 'Psicologia', icon: Brain },
  ].filter(Boolean)
  const close = () => setModal(null)
  const saved = () => { setModal(null); reload() }
  const openInjury = data.injuries.find((i) => i.stage !== 'liberado')

  return (
    <div className="space-y-5 fade-in">
      <Link to="/plantel" className="btn-ghost -ml-3"><ArrowLeft size={15} /> Atletas</Link>

      <section className="sq-card p-5">
        <div className="flex flex-wrap items-center gap-5">
          <PlayerAvatar name={p.name} photo={p.photo_url} size={76} />
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-extrabold tracking-[.16em] uppercase text-pitch-400">Ficha única · {data.plantel?.name}</p>
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">{p.name}</h2>
            <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1 text-sm text-gray-400">
              <span>{p.primary_position}</span><span>{ageFrom(p.birth_date)} anos</span><span>Pé {p.dominant_foot?.toLowerCase()}</span>
              {p.height_cm && <span>{p.height_cm} cm</span>}{p.weight_kg && <span>{p.weight_kg} kg</span>}{p.internal_id && <span>ID {p.internal_id}</span>}
            </div>
            {p.guardian_name && <p className="text-xs text-gray-500 mt-1">Responsável: {p.guardian_name}{p.guardian_phone ? ` · ${p.guardian_phone}` : ''}</p>}
          </div>
          <div className="flex flex-col items-end gap-2">
            <StatusPill level={d.ov.availability === 'liberado' ? 'verde' : d.ov.availability === 'transicao' ? 'amarelo' : 'vermelho'} label={d.ov.availability === 'liberado' ? 'Liberado' : stageLabel(d.ov.injury_stage)} />
            <Badge tone={p.is_registered ? 'ok' : 'warn'}>{p.is_registered ? 'Inscrito' : 'Não inscrito'}</Badge>
            <Link to={`/relatorios?atleta=${p.id}`} className="btn-ghost text-xs"><FileDown size={14} /> Relatório multidisciplinar</Link>
          </div>
        </div>

        <div className="mt-5 grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))' }}>
          {d.dims.map((x) => (
            <div key={x.key} className="rounded-xl border border-graphite-800 bg-graphite-950/60 p-3">
              <div className="flex items-center justify-between text-xs text-gray-400 font-semibold">{x.label}<StatusPill small level={x.level} label={x.level ? LEVEL[x.level] : 'Sem dado'} /></div>
              <p className="text-[13px] text-gray-200 mt-2">{x.detail}</p>
            </div>
          ))}
        </div>
        <div className="mt-3 flex gap-3 items-start rounded-xl border border-graphite-800 p-3 bg-[linear-gradient(90deg,rgba(255,90,0,.08),transparent)]">
          <Sparkles size={18} className="text-pitch-400 shrink-0 mt-0.5" />
          <div>
            <p className="text-sm text-gray-100">{d.insight}</p>
            <p className="text-[11px] text-gray-500 mt-1">Resumo gerado por regras a partir dos dados que você pode ver. Não substitui avaliação médica, fisioterapêutica ou nutricional.</p>
          </div>
        </div>
      </section>

      <Tabs tabs={tabs} value={tab} onChange={setTab} />

      {tab === 'geral' && (
        <div className="space-y-4">
          <div className="grid-kpi">
            <Kpi label="Jogos" value={d.season.jogos} hint={`${d.season.titular} como titular`} />
            <Kpi label="Minutos" value={d.season.minutos.toLocaleString('pt-BR')} />
            <Kpi label="Gols" value={d.season.gols} />
            <Kpi label="Assistências" value={d.season.assist} />
            <Kpi label="Cartões" value={d.season.cartoes} />
            <Kpi label="Presença em treinos" value={d.presence != null ? `${d.presence}%` : '—'} hint="Últimas 6 semanas" />
          </div>
          <Card title="Fluxo multidisciplinar" subtitle="Último registro de cada departamento neste atleta">
            {[
              can('performance') && { icon: Dumbbell, dept: 'Preparação física', text: data.assessments[0] ? `Avaliação em ${new Date(data.assessments[0].assessed_on).toLocaleDateString('pt-BR')} · CMJ ${data.assessments[0].cmj_cm ?? '—'} cm · sprint 30 m ${data.assessments[0].sprint_30m_s ?? '—'} s` : 'Sem avaliação física' },
              can('tecnico') && { icon: Activity, dept: 'Técnico', text: data.evaluations[0] ? `Avaliação técnica: média ${data.evaluations[0].overall} / 5` : 'Sem avaliação técnica' },
              can('nutricao') && { icon: Salad, dept: 'Nutrição', text: data.plans.find((x) => x.active) ? `Plano ativo: ${data.plans.find((x) => x.active).kcal} kcal · ${data.daily.length} registros em 14 dias` : 'Sem plano alimentar' },
              can('saude') && { icon: HeartPulse, dept: 'Fisioterapia', text: openInjury ? `${openInjury.body_location} · etapa ${stageLabel(openInjury.stage).toLowerCase()}` : 'Sem lesão ativa' },
              can('medico') && { icon: Stethoscope, dept: 'Médico', text: data.records[0] ? `${data.records[0].complaint || data.records[0].kind} · ${data.records[0].clearance === 'liberado' ? 'liberado' : data.records[0].clearance || ''}` : 'Sem registros' },
              can('psicologia') && { icon: Brain, dept: 'Psicologia', text: data.psych[0] ? `Último acompanhamento em ${new Date(data.psych[0].session_date).toLocaleDateString('pt-BR')}` : 'Sem acompanhamentos' },
              can('recuperacao') && { icon: MoonStar, dept: 'Recuperação', text: d.ov.recovery_score != null ? `${d.ov.recovery_score}% no último questionário · ${d.ov.sleep_hours ?? '—'} h de sono` : 'Sem questionário' },
            ].filter(Boolean).map((x) => (
              <div key={x.dept} className="list-row"><span className="icon-btn border border-graphite-700"><x.icon size={15} /></span><div className="grow"><b>{x.dept}</b><small>{x.text}</small></div></div>
            ))}
          </Card>
        </div>
      )}

      {tab === 'fisico' && (
        <div className="space-y-4">
          <div className="grid-kpi">
            <Kpi label="Carga aguda (7d)" value={Math.round(d.ov.acute_load).toLocaleString('pt-BR')} hint="UA" />
            <Kpi label="Carga crônica (28d)" value={Math.round(d.ov.chronic_load / 4).toLocaleString('pt-BR')} hint="Média semanal UA" />
            <Kpi label="ACWR" value={d.ov.acwr != null ? d.ov.acwr.toFixed(2) : '—'} hint={acwrZone(d.ov.acwr).label} tone={acwrZone(d.ov.acwr).color} />
            <Kpi label="Minutos (7d)" value={d.ov.minutes7} />
          </div>
          <Card title="Carga diária" subtitle="PSE × minutos · últimos 28 dias">
            <div style={{ height: 220 }}>
              <ResponsiveContainer><BarChart data={d.loadSeries} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid stroke={CHART.grid} vertical={false} /><XAxis dataKey="label" tick={CHART.tick} interval={3} tickLine={false} axisLine={{ stroke: CHART.axis }} /><YAxis tick={CHART.tick} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={CHART.tooltip} cursor={{ fill: 'rgba(255,255,255,.04)' }} formatter={(v) => [`${v} UA`, 'Carga']} /><Bar dataKey="carga" fill={SERIES[0]} radius={[4, 4, 0, 0]} maxBarSize={16} />
              </BarChart></ResponsiveContainer>
            </div>
          </Card>
          <Card title="Avaliações físicas" subtitle="Evolução — comparação com a avaliação anterior" action={can('performance', true) && <button className="btn-secondary text-xs" onClick={() => setModal('assess')}><Plus size={14} /> Nova avaliação</button>} pad={false}>
            <AssessmentCompare list={data.assessments} />
          </Card>
          {data.gps.length > 0 && (
            <Card title="GPS — últimas sessões" pad={false}>
              <div className="table-scroll"><table className="sq-table"><thead><tr><th>Sessão</th><th className="num">Distância</th><th className="num">Alta veloc.</th><th className="num">Sprint</th><th className="num">Acel.</th><th className="num">Vel. máx</th><th className="num">m/min</th></tr></thead>
                <tbody>{[...data.gps].sort((a, b) => (b.recorded_on > a.recorded_on ? 1 : -1)).slice(0, 8).map((g) => (
                  <tr key={g.id}><td>{d.evById[g.event_id]?.title || g.recorded_on} <small className="text-gray-500">{new Date(g.recorded_on).toLocaleDateString('pt-BR')}</small></td><td className="num">{g.total_distance_m?.toLocaleString('pt-BR')} m</td><td className="num">{g.hsr_m} m</td><td className="num">{g.sprint_m} m</td><td className="num">{g.accelerations}</td><td className="num">{g.max_speed_kmh} km/h</td><td className="num">{g.meters_per_min}</td></tr>
                ))}</tbody></table></div>
            </Card>
          )}
        </div>
      )}

      {tab === 'tecnico' && (
        <div className="grid-2">
          <Card title="Avaliação por fundamento" subtitle={data.evaluations[0] ? `Em ${new Date(data.evaluations[0].evaluated_on).toLocaleDateString('pt-BR')} · escala 1–5` : ''} action={can('tecnico', true) && <button className="btn-secondary text-xs" onClick={() => setModal('eval')}><Plus size={14} /> Avaliar</button>}>
            {data.evaluations[0] ? FUNDAMENTALS.map(([k, l]) => (
              <div key={k} className="flex items-center gap-3 py-1.5"><span className="w-36 text-sm text-gray-300">{l}</span><div className="flex-1"><Meter value={data.evaluations[0].fundamentals?.[k] || 0} max={5} /></div><b className="w-6 text-right text-sm">{data.evaluations[0].fundamentals?.[k] ?? '—'}</b></div>
            )) : <Empty title="Sem avaliação técnica" />}
          </Card>
          <Card title="Jogos" subtitle="Minutos, participação e nota" pad={false}>
            {data.matchStats.length ? <div className="table-scroll" style={{ maxHeight: 360 }}><table className="sq-table"><thead><tr><th>Jogo</th><th className="num">Min</th><th className="num">G</th><th className="num">A</th><th className="num">Nota</th></tr></thead>
              <tbody>{data.matchStats.map((m) => <tr key={m.id}><td>{d.evById[m.event_id]?.title || '—'} {m.started && <Badge>Titular</Badge>}</td><td className="num">{m.minutes}</td><td className="num">{m.goals}</td><td className="num">{m.assists}</td><td className="num">{m.rating ?? '—'}</td></tr>)}</tbody></table></div> : <Empty title="Sem jogos registrados" />}
          </Card>
        </div>
      )}

      {tab === 'saude' && (
        <div className="space-y-4">
          <Card title="Lesões e retorno ao esporte" action={can('saude', true) && <button className="btn-secondary text-xs" onClick={() => setModal('injury')}><Plus size={14} /> Registrar lesão</button>}>
            {data.injuries.length ? data.injuries.map((i) => (
              <div key={i.id} className="py-3 border-b border-graphite-800 last:border-0">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div><b>{i.body_location}</b> <span className="text-gray-500 text-sm">· {i.type} · {i.severity} · desde {new Date(i.injury_date).toLocaleDateString('pt-BR')}</span>{i.diagnosis && <p className="text-xs text-gray-500 mt-0.5">{i.diagnosis}</p>}</div>
                  {i.stage !== 'liberado' && can('saude', true) && <div className="flex gap-2"><button className="btn-ghost text-xs" onClick={() => setModal({ treat: i })}>+ Tratamento</button><button className="btn-primary text-xs" onClick={() => setModal({ stage: i })}>Validar próxima etapa</button></div>}
                </div>
                <StagePipeline stage={i.stage} log={data.stageLog.filter((s) => s.injury_id === i.id)} />
              </div>
            )) : <Empty title="Nenhuma lesão registrada" />}
          </Card>
          {data.treatments.length > 0 && <Card title="Tratamentos" pad={false}><div className="table-scroll"><table className="sq-table"><thead><tr><th>Data</th><th>Procedimentos</th><th>Exercícios</th><th className="num">Dor</th></tr></thead><tbody>{data.treatments.slice(0, 10).map((t) => <tr key={t.id}><td>{new Date(t.treated_on).toLocaleDateString('pt-BR')}</td><td>{t.procedures}</td><td className="text-gray-400">{t.exercises}</td><td className="num">{t.pain_0_10 ?? '—'}</td></tr>)}</tbody></table></div></Card>}
          {can('medico') && (
            <div className="grid-2">
              <Card title="Prontuário" action={can('medico', true) && <button className="btn-secondary text-xs" onClick={() => setModal('record')}><Plus size={14} /> Registro</button>}>
                {data.records.length ? data.records.map((r) => <div key={r.id} className="list-row"><div className="grow"><b>{r.complaint || r.kind}</b><small>{new Date(r.recorded_on).toLocaleDateString('pt-BR')} · {r.diagnosis || r.notes || ''}</small></div>{r.clearance && <Badge tone={r.clearance === 'liberado' ? 'ok' : 'warn'}>{r.clearance.replaceAll('_', ' ')}</Badge>}</div>) : <Empty title="Sem registros" />}
              </Card>
              <Card title="Exames" action={can('medico', true) && <button className="btn-secondary text-xs" onClick={() => setModal('exam')}><Plus size={14} /> Exame</button>}>
                {data.exams.length ? data.exams.map((e) => <div key={e.id} className="list-row"><div className="grow"><b>{e.name}</b><small>{e.category} · {e.scheduled_on ? new Date(e.scheduled_on).toLocaleDateString('pt-BR') : ''} {e.result_summary ? `· ${e.result_summary}` : ''}</small></div><Badge tone={e.status === 'realizado' ? 'ok' : 'warn'}>{e.status}</Badge></div>) : <Empty title="Sem exames" />}
              </Card>
            </div>
          )}
        </div>
      )}

      {tab === 'nutricao' && <NutritionTab data={data} canWrite={can('nutricao', true)} onEdit={() => setModal('plan')} />}

      {tab === 'recuperacao' && (
        <div className="space-y-4">
          <Card title="Recovery score" subtitle="Questionário pré-treino · 28 dias · linha tracejada = 70%">
            <div style={{ height: 230 }}>
              <ResponsiveContainer><LineChart data={d.recSeries} margin={{ top: 6, right: 12, left: -18, bottom: 0 }}>
                <CartesianGrid stroke={CHART.grid} vertical={false} /><XAxis dataKey="label" tick={CHART.tick} tickLine={false} axisLine={{ stroke: CHART.axis }} interval={3} /><YAxis domain={[20, 100]} tick={CHART.tick} axisLine={false} tickLine={false} unit="%" />
                <ReferenceLine y={70} stroke={STATUS.verde} strokeDasharray="4 4" strokeOpacity={0.6} />
                <Tooltip contentStyle={CHART.tooltip} formatter={(v) => [`${v}%`, 'Recuperação']} /><Line dataKey="rec" stroke={SERIES[1]} strokeWidth={2} dot={{ r: 3, fill: SERIES[1], stroke: '#111', strokeWidth: 2 }} />
              </LineChart></ResponsiveContainer>
            </div>
          </Card>
          <Card title="Sono" subtitle="Horas dormidas · referência 8 h">
            <div style={{ height: 200 }}>
              <ResponsiveContainer><BarChart data={d.recSeries} margin={{ top: 6, right: 12, left: -18, bottom: 0 }}>
                <CartesianGrid stroke={CHART.grid} vertical={false} /><XAxis dataKey="label" tick={CHART.tick} tickLine={false} axisLine={{ stroke: CHART.axis }} interval={3} /><YAxis domain={[0, 10]} tick={CHART.tick} axisLine={false} tickLine={false} />
                <ReferenceLine y={8} stroke="#9c9c9c" strokeDasharray="4 4" /><Tooltip contentStyle={CHART.tooltip} cursor={{ fill: 'rgba(255,255,255,.04)' }} formatter={(v) => [`${v} h`, 'Sono']} /><Bar dataKey="sono" fill={SERIES[2]} radius={[4, 4, 0, 0]} maxBarSize={14} />
              </BarChart></ResponsiveContainer>
            </div>
          </Card>
        </div>
      )}

      {tab === 'psicologia' && (
        <Card title="Acompanhamentos" subtitle="Privado: visível apenas para a psicologia" action={can('psicologia', true) && <button className="btn-secondary text-xs" onClick={() => setModal('psych')}><Plus size={14} /> Registrar</button>}>
          {data.psych.length ? data.psych.map((s) => <div key={s.id} className="list-row"><div className="grow"><b>{new Date(s.session_date).toLocaleDateString('pt-BR')}</b><small>Humor {s.mood} · Estresse {s.stress} · Ansiedade {s.anxiety} · Motivação {s.motivation} · Confiança {s.confidence}</small><small>{s.notes}</small></div></div>) : <Empty title="Sem acompanhamentos" />}
        </Card>
      )}

      {modal === 'eval' && <TechEvalForm players={players} playerId={p.id} onClose={close} onSaved={saved} />}
      {modal === 'assess' && <AssessmentForm players={players} playerId={p.id} onClose={close} onSaved={saved} />}
      {modal === 'injury' && <InjuryForm players={players} playerId={p.id} onClose={close} onSaved={saved} />}
      {modal === 'record' && <MedicalRecordForm players={players} playerId={p.id} onClose={close} onSaved={saved} />}
      {modal === 'exam' && <ExamForm players={players} playerId={p.id} onClose={close} onSaved={saved} />}
      {modal === 'psych' && <PsychForm players={players} playerId={p.id} onClose={close} onSaved={saved} />}
      {modal === 'plan' && <NutritionPlanForm players={players} playerId={p.id} current={data.plans.find((x) => x.active)} onClose={close} onSaved={saved} />}
      {modal?.stage && <StageForm injury={modal.stage} onClose={close} onSaved={saved} />}
      {modal?.treat && <TreatmentForm injury={modal.treat} onClose={close} onSaved={saved} />}
    </div>
  )
}

export function StagePipeline({ stage, log = [] }) {
  const idx = STAGES.findIndex((s) => s.key === stage)
  return (
    <div className="pipeline" aria-label={`Etapa atual: ${stageLabel(stage)}`}>
      {STAGES.map((s, i) => {
        const entry = log.find((l) => l.stage === s.key)
        return (
          <div key={s.key} className={`pipe-step ${i < idx ? 'done' : i === idx ? 'current' : ''}`} title={entry ? `Validado por ${entry.validated_role} em ${new Date(entry.created_at).toLocaleDateString('pt-BR')}` : ''}>
            <span className="dot">{i < idx ? '✓' : i + 1}</span>
            <span>{s.label}</span>
            {entry && <span className="text-[10px] text-gray-500">{new Date(entry.created_at).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}</span>}
          </div>
        )
      })}
    </div>
  )
}

function AssessmentCompare({ list }) {
  if (!list.length) return <Empty title="Sem avaliações físicas" />
  const sorted = [...list].sort((a, b) => (a.assessed_on > b.assessed_on ? -1 : 1))
  const [cur, prev] = sorted
  const rows = [['weight_kg', 'Peso', 'kg', 0], ['body_fat_pct', '% gordura', '%', -1], ['cmj_cm', 'Salto vertical (CMJ)', 'cm', 1], ['sprint_10m_s', 'Sprint 10 m', 's', -1], ['sprint_30m_s', 'Sprint 30 m', 's', -1], ['agility_s', 'Agilidade', 's', -1], ['yoyo_m', 'Yo-Yo IR1', 'm', 1], ['vo2max', 'VO₂máx', '', 1]]
  return (
    <div className="table-scroll"><table className="sq-table">
      <thead><tr><th>Teste</th><th className="num">Atual {new Date(cur.assessed_on).toLocaleDateString('pt-BR')}</th><th className="num">Anterior</th><th className="num">Variação</th></tr></thead>
      <tbody>{rows.map(([k, l, u, better]) => {
        const a = cur[k]; const b = prev?.[k]
        const diff = a != null && b != null ? Math.round((a - b) * 100) / 100 : null
        const good = diff == null || better === 0 ? null : diff * better > 0
        return <tr key={k}><td>{l}</td><td className="num font-semibold">{a ?? '—'} {a != null && u}</td><td className="num text-gray-500">{b ?? '—'}</td><td className="num">{diff == null || diff === 0 ? '—' : <span style={{ color: good == null ? '#cfcfcf' : good ? '#53c556' : '#eb6263' }}>{diff > 0 ? '▲' : '▼'} {Math.abs(diff)}</span>}</td></tr>
      })}</tbody>
    </table></div>
  )
}

function NutritionTab({ data, canWrite, onEdit }) {
  const plan = data.plans.find((x) => x.active)
  const last = [...data.daily].sort((a, b) => (a.log_date > b.log_date ? -1 : 1))
  const ass = data.nAssess?.[0]
  return (
    <div className="space-y-4">
      <div className="grid-main">
        <Card title="Plano alimentar ativo" subtitle={plan ? `Desde ${new Date(plan.valid_from).toLocaleDateString('pt-BR')}` : ''} action={canWrite && <button className="btn-secondary text-xs" onClick={onEdit}>{plan ? 'Atualizar plano' : 'Criar plano'}</button>}>
          {plan ? (<>
            <div className="grid-kpi mb-4">
              <Kpi label="Calorias" value={plan.kcal} hint="kcal/dia" /><Kpi label="Proteínas" value={`${plan.protein_g} g`} /><Kpi label="Carboidratos" value={`${plan.carbs_g} g`} /><Kpi label="Gorduras" value={`${plan.fat_g} g`} /><Kpi label="Água" value={`${(plan.water_target_ml / 1000).toFixed(1)} L`} />
            </div>
            {plan.meals.map((m, i) => <div key={i} className="list-row"><span className="text-xs font-bold text-pitch-400 w-12">{m.time}</span><div className="grow"><b>{m.name}</b><small>{m.items}</small></div></div>)}
          </>) : <Empty title="Sem plano alimentar" />}
        </Card>
        <Card title="Avaliação nutricional">
          {ass ? (<div className="space-y-2 text-sm">
            <p><span className="text-gray-500">Objetivo:</span> {ass.goal || '—'}</p>
            <p><span className="text-gray-500">Restrições:</span> {ass.restrictions || 'Nenhuma'}</p>
            <p><span className="text-gray-500">Alergias:</span> {ass.allergies || 'Nenhuma'}</p>
          </div>) : <Empty title="Sem avaliação" />}
          {plan?.strategies && <div className="mt-4 space-y-2">{Object.entries(plan.strategies).filter(([, v]) => v).map(([k, v]) => <div key={k}><p className="text-[11px] uppercase tracking-wider text-gray-500 font-bold">{k.replaceAll('_', ' ')}</p><p className="text-sm text-gray-300">{v}</p></div>)}</div>}
        </Card>
      </div>
      <Card title="Registros do atleta" subtitle="Últimos 14 dias — feito pelo celular" pad={false}>
        {last.length ? <div className="table-scroll"><table className="sq-table"><thead><tr><th>Dia</th><th className="num">Água</th><th className="num">Urina</th><th className="num">Peso pré/pós</th><th className="num">Energia</th><th>Refeições</th></tr></thead>
          <tbody>{last.map((x) => <tr key={x.id}><td>{new Date(x.log_date + 'T12:00').toLocaleDateString('pt-BR')}</td><td className="num">{x.water_ml} ml</td><td className="num">{x.urine_color ?? '—'}</td><td className="num">{x.weight_pre ?? '—'} / {x.weight_post ?? '—'}</td><td className="num">{x.energy ?? '—'}</td><td className="text-gray-400 text-xs">{Object.values(x.meals || {}).filter(Boolean).length} registradas</td></tr>)}</tbody></table></div> : <Empty title="Sem registros" />}
      </Card>
    </div>
  )
}
