import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  Users, ShieldCheck, Activity, HeartPulse, ClipboardCheck, BellRing, RefreshCw,
  CalendarDays, ChevronRight, MoonStar, Dumbbell, Salad, Stethoscope,
} from 'lucide-react'
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, LineChart, Line, ReferenceLine, ReferenceArea,
} from 'recharts'
import { useAuth } from '../context/AuthContext'
import { useSquad } from '../hooks/useSquad'
import { api } from '../services/data'
import { notify } from '../lib/notify'
import { AVAILABILITY, acwrZone, todayISO, daysAgoISO, stageLabel, localISO } from '../lib/analytics'
import { PageHeader, Card, Kpi, StatusPill, Empty, Meter, PlayerAvatar, SERIES, STATUS, CHART } from '../components/ui'
import PageLoader from '../components/feedback/PageLoader'

const SEV = { vermelho: STATUS.vermelho, amarelo: STATUS.amarelo, info: '#338ced' }
const MODULE_LABEL = { performance: 'Preparação física', saude: 'Fisioterapia', medico: 'Médico', nutricao: 'Nutrição', recuperacao: 'Recuperação', psicologia: 'Psicologia', tecnico: 'Técnico', gestao: 'Gestão' }
const EVENT_ICON = { treino: Dumbbell, jogo: Activity, recuperacao: MoonStar, consulta: Stethoscope, avaliacao: ClipboardCheck }
const fmtDay = (iso) => new Date(iso).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' })
const fmtTime = (iso) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })

function greeting() {
  const h = new Date().getHours()
  return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'
}

export default function Dashboard() {
  const { profile, can, clubId } = useAuth()
  const navigate = useNavigate()
  const sq = useSquad(['overview', 'events', 'alerts', 'loads', 'wellness', 'injuries', 'nutritionDaily', 'plans'], { days: 35 })
  const [refreshing, setRefreshing] = useState(false)

  const m = useMemo(() => {
    if (sq.loading || sq.error) return null
    const overview = sq.overview || []
    const today = todayISO()
    const avail = { liberado: 0, transicao: 0, indisponivel: 0 }
    overview.forEach((o) => { avail[o.availability] = (avail[o.availability] || 0) + 1 })
    const wToday = (sq.wellness || []).filter((w) => w.checkin_date === today && w.moment === 'pre')
    const avgRec = wToday.length ? Math.round(wToday.reduce((a, w) => a + (w.recovery_score ?? 0), 0) / wToday.length) : null

    // carga diária da equipe (28 dias) e média de recuperação (14 dias)
    const evById = Object.fromEntries((sq.events || []).map((e) => [e.id, e]))
    const loadByDay = {}
    for (const l of sq.loads || []) {
      const ev = evById[l.event_id]; const d = ev ? localISO(new Date(ev.starts_at)) : null; if (!d || d < daysAgoISO(27)) continue
      loadByDay[d] = (loadByDay[d] || 0) + (l.load ?? l.minutes * l.rpe)
    }
    const n = Math.max(1, overview.length)
    const loadSeries = Array.from({ length: 28 }, (_, i) => {
      const d = daysAgoISO(27 - i)
      return { d, label: `${d.slice(8, 10)}/${d.slice(5, 7)}`, carga: Math.round((loadByDay[d] || 0) / n) }
    })
    const recByDay = {}
    for (const w of sq.wellness || []) {
      if (w.moment !== 'pre') continue
      ;(recByDay[w.checkin_date] ||= []).push(w.recovery_score ?? 0)
    }
    const recSeries = Array.from({ length: 14 }, (_, i) => {
      const d = daysAgoISO(13 - i); const arr = recByDay[d] || []
      return { d, label: `${d.slice(8, 10)}/${d.slice(5, 7)}`, rec: arr.length ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : null }
    })
    const weekLoad = overview.length ? Math.round(overview.reduce((a, o) => a + (o.acute_load || 0), 0) / overview.length) : null
    const inZone = overview.filter((o) => o.acwr != null && o.acwr >= 0.8 && o.acwr <= 1.3).length
    const withAcwr = overview.filter((o) => o.acwr != null).length

    // adesão ao registro alimentar (7 dias)
    const withPlan = new Set((sq.plans || []).filter((p) => p.active).map((p) => p.player_id))
    const logs7 = (sq.nutritionDaily || []).filter((d) => d.log_date > daysAgoISO(7) && withPlan.has(d.player_id)).length
    const adherence = withPlan.size ? Math.round((logs7 / (withPlan.size * 7)) * 100) : null

    const alerts = (sq.alerts || []).filter((a) => !a.player_id || sq.playerById[a.player_id])
    const alertsByPlayer = {}
    alerts.forEach((a) => { if (a.player_id) alertsByPlayer[a.player_id] = (alertsByPlayer[a.player_id] || 0) + 1 })
    const byModule = Object.entries(alerts.reduce((acc, a) => ({ ...acc, [a.module]: (acc[a.module] || 0) + 1 }), {}))
      .map(([k, v]) => ({ module: MODULE_LABEL[k] || k, total: v })).sort((a, b) => b.total - a.total)

    const riskScore = (o) => (o.availability === 'indisponivel' ? 100 : o.availability === 'transicao' ? 60 : 0)
      + (o.acwr > 1.5 ? 40 : o.acwr > 1.3 ? 20 : 0) + (o.recovery_score != null && o.recovery_score < 50 ? 30 : o.recovery_score < 70 ? 10 : 0)
      + (alertsByPlayer[o.player_id] || 0) * 5
    const readiness = [...overview].sort((a, b) => riskScore(b) - riskScore(a) || a.name.localeCompare(b.name))

    const now = new Date().toISOString()
    const upcoming = (sq.events || []).filter((e) => e.starts_at >= now).slice(0, 6)
    const openInjuries = (sq.injuries || []).filter((i) => i.stage !== 'liberado')

    return { overview, avail, wToday, avgRec, loadSeries, recSeries, weekLoad, inZone, withAcwr, adherence, alerts, alertsByPlayer, byModule, readiness, upcoming, openInjuries }
  }, [sq])

  const refreshAlerts = async () => {
    setRefreshing(true)
    try {
      const n = await api.generateAlerts(clubId)
      notify.success(n ? `${n} novo(s) alerta(s) gerado(s).` : 'Nenhum alerta novo. Tudo em dia.')
      sq.reload()
    } catch (e) { notify.error(e.message) } finally { setRefreshing(false) }
  }

  if (sq.loading && !m) return <PageLoader label="Carregando dashboard..." />
  if (sq.error) return <Empty title="Não foi possível carregar o dashboard" text={sq.error} action={<button className="btn-secondary" onClick={sq.reload}>Tentar novamente</button>} />
  if (!m) return null

  const total = m.overview.length
  const red = m.alerts.filter((a) => a.severity === 'vermelho').length
  const firstName = (profile?.full_name || '').split(' ')[0]

  return (
    <div className="space-y-5 fade-in">
      <PageHeader
        eyebrow={`${sq.plantel?.name || 'Clube'} · ${new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' })}`}
        title={`${greeting()}${firstName ? `, ${firstName}` : ''}`}
        subtitle="Status do elenco em tempo real: disponibilidade, carga, recuperação e pendências de cada departamento."
        actions={<>
          <button type="button" className="btn-secondary" onClick={refreshAlerts} disabled={refreshing}><RefreshCw size={15} className={refreshing ? 'animate-spin' : ''} /> Atualizar alertas</button>
          <Link to="/relatorios" className="btn-primary">Relatório do dia</Link>
        </>}
      />

      <div className="grid-kpi">
        <Kpi label="Atletas na categoria" value={total} icon={Users} hint={sq.plantel?.category} />
        <Kpi label="Liberados" value={m.avail.liberado} icon={ShieldCheck} tone={STATUS.verde} hint={total ? `${Math.round((m.avail.liberado / total) * 100)}% do elenco` : ''} />
        <Kpi label="Em transição" value={m.avail.transicao} icon={Activity} tone={STATUS.amarelo} hint="Retorno progressivo" />
        <Kpi label="Indisponíveis" value={m.avail.indisponivel} icon={HeartPulse} tone={STATUS.vermelho} hint={`${m.openInjuries.length} lesão(ões) ativa(s)`} />
        {can('recuperacao') && <Kpi label="Recuperação hoje" value={m.avgRec != null ? `${m.avgRec}%` : '—'} icon={MoonStar} hint={`${m.wToday.length}/${total} questionários`} />}
        {can('performance') && <Kpi label="Carga semanal média" value={m.weekLoad != null ? m.weekLoad.toLocaleString('pt-BR') : '—'} icon={Dumbbell} hint="UA (PSE × min) · 7 dias" />}
        {can('nutricao') && <Kpi label="Adesão alimentar" value={m.adherence != null ? `${m.adherence}%` : '—'} icon={Salad} hint="Registros nos últimos 7 dias" />}
        <Kpi label="Alertas abertos" value={m.alerts.length} icon={BellRing} tone={red ? STATUS.vermelho : undefined} hint={red ? `${red} crítico(s)` : 'Nenhum crítico'} />
      </div>

      <div className="grid-main">
        <Card title="Prontidão do elenco" subtitle="Ordenado por prioridade de atenção · clique para abrir a ficha única" pad={false}
          action={<div className="legend pr-1">{Object.entries(AVAILABILITY).map(([k, v]) => <span key={k}><i style={{ background: v.color }} />{v.label}</span>)}</div>}>
          <div className="table-scroll" style={{ maxHeight: 720 }}>
            <table className="sq-table">
              <thead><tr><th>Atleta</th><th>Status</th>{can('recuperacao') && <th>Recuperação</th>}{can('performance') && <th>ACWR</th>}{can('recuperacao') && <th className="num">Sono</th>}<th className="num">Alertas</th></tr></thead>
              <tbody>
                {m.readiness.map((o) => {
                  const z = acwrZone(o.acwr)
                  return (
                    <tr key={o.player_id} onClick={() => navigate(`/atletas/${o.player_id}`)} className="cursor-pointer">
                      <td><div className="flex items-center gap-2.5"><PlayerAvatar name={o.name} photo={o.photo_url} size={28} /><div className="min-w-0"><b className="block text-[13px] text-gray-100 truncate">{o.name}</b><small className="text-[11px] text-gray-500">{o.primary_position}</small></div></div></td>
                      <td>
                        <StatusPill small level={o.availability === 'liberado' ? 'verde' : o.availability === 'transicao' ? 'amarelo' : 'vermelho'} label={o.availability === 'liberado' ? 'Liberado' : stageLabel(o.injury_stage)} />
                      </td>
                      {can('recuperacao') && <td style={{ minWidth: 120 }}>{o.recovery_score != null ? <div className="flex items-center gap-2"><div className="flex-1"><Meter value={o.recovery_score} color={o.recovery_score >= 70 ? STATUS.verde : o.recovery_score >= 50 ? STATUS.amarelo : STATUS.vermelho} /></div><span className="text-xs tabular-nums w-9 text-right">{o.recovery_score}%</span></div> : <span className="text-gray-600 text-xs">sem registro</span>}</td>}
                      {can('performance') && <td><span className="text-xs font-semibold tabular-nums" title={z.label}><span style={{ color: z.color }}>●</span> {o.acwr != null ? o.acwr.toFixed(2) : '—'}</span></td>}
                      {can('recuperacao') && <td className="num text-xs">{o.sleep_hours != null ? `${o.sleep_hours} h` : '—'}</td>}
                      <td className="num">{m.alertsByPlayer[o.player_id] ? <span className="sq-badge danger">{m.alertsByPlayer[o.player_id]}</span> : <span className="text-gray-600">—</span>}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            {!m.readiness.length && <Empty title="Nenhum atleta nesta categoria" />}
          </div>
        </Card>

        <div className="space-y-4 min-w-0">
          <Card title="Alertas prioritários" subtitle="Somente os do seu departamento" action={<Link to="/alertas" className="text-xs text-pitch-400 font-semibold flex items-center">Ver todos <ChevronRight size={14} /></Link>}>
            {m.alerts.length ? [...m.alerts].sort((a, b) => (a.severity === 'vermelho' ? -1 : 1) - (b.severity === 'vermelho' ? -1 : 1)).slice(0, 5).map((a) => (
              <div key={a.id} className="alert-row">
                <span className="sev" style={{ background: SEV[a.severity] }} />
                <div className="min-w-0"><b className="inline-flex items-center gap-2" style={{ '--c': SEV[a.severity] }}><i className={`shape ${a.severity === 'vermelho' ? 'triangle' : 'diamond'}`} />{a.title}</b><p>{a.message}</p></div>
              </div>
            )) : <Empty title="Sem alertas abertos" text="Rode 'Atualizar alertas' após registrar os dados do dia." />}
          </Card>

          <Card title="Agenda" subtitle="Próximos compromissos" action={<Link to="/calendario" className="text-xs text-pitch-400 font-semibold flex items-center">Calendário <ChevronRight size={14} /></Link>}>
            {m.upcoming.length ? m.upcoming.map((e) => {
              const Icon = EVENT_ICON[e.type] || CalendarDays
              return (
                <div key={e.id} className="list-row">
                  <span className="icon-btn border border-graphite-700"><Icon size={15} /></span>
                  <div className="grow"><b>{e.title}</b><small>{fmtDay(e.starts_at)} · {fmtTime(e.starts_at)}{e.location ? ` · ${e.location}` : ''}</small></div>
                </div>
              )
            }) : <Empty title="Sem eventos próximos" />}
          </Card>
        </div>
      </div>

      <div className="grid-2">
        {can('performance') && (
          <Card title="Carga interna da equipe" subtitle="Média por atleta por dia · últimos 28 dias (UA)">
            <div style={{ height: 230 }}>
              <ResponsiveContainer>
                <BarChart data={m.loadSeries} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid stroke={CHART.grid} vertical={false} />
                  <XAxis dataKey="label" tick={CHART.tick} axisLine={{ stroke: CHART.axis }} tickLine={false} interval={3} />
                  <YAxis tick={CHART.tick} axisLine={false} tickLine={false} />
                  <Tooltip cursor={{ fill: 'rgba(255,255,255,.04)' }} contentStyle={CHART.tooltip} formatter={(v) => [`${v} UA`, 'Carga média']} />
                  <Bar dataKey="carga" fill={SERIES[0]} radius={[4, 4, 0, 0]} maxBarSize={18} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        )}
        {can('recuperacao') && (
          <Card title="Recuperação média do elenco" subtitle="Questionário pré-treino · últimos 14 dias · faixa ideal ≥ 70%">
            <div style={{ height: 230 }}>
              <ResponsiveContainer>
                <LineChart data={m.recSeries} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                  <CartesianGrid stroke={CHART.grid} vertical={false} />
                  <ReferenceArea y1={70} y2={100} fill={STATUS.verde} fillOpacity={0.06} />
                  <ReferenceLine y={70} stroke={STATUS.verde} strokeDasharray="4 4" strokeOpacity={0.6} />
                  <XAxis dataKey="label" tick={CHART.tick} axisLine={{ stroke: CHART.axis }} tickLine={false} interval={1} />
                  <YAxis domain={[30, 100]} tick={CHART.tick} axisLine={false} tickLine={false} unit="%" />
                  <Tooltip contentStyle={CHART.tooltip} formatter={(v) => [`${v}%`, 'Recuperação média']} />
                  <Line type="monotone" dataKey="rec" stroke={SERIES[1]} strokeWidth={2} dot={{ r: 3, fill: SERIES[1], stroke: '#111', strokeWidth: 2 }} activeDot={{ r: 5 }} connectNulls />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Card>
        )}
      </div>

      <div className="grid-2">
        <Card title="Controle de lesões" subtitle="Linha de retorno validada pelo profissional responsável" pad={false}
          action={can('saude') && <Link to="/saude" className="text-xs text-pitch-400 font-semibold flex items-center pr-1">Saúde <ChevronRight size={14} /></Link>}>
          {m.openInjuries.length ? (
            <div className="table-scroll">
              <table className="sq-table">
                <thead><tr><th>Atleta</th><th>Lesão</th><th className="num">Dias</th><th>Fase</th><th>Previsão</th></tr></thead>
                <tbody>{m.openInjuries.map((i) => {
                  const days = Math.round((Date.now() - new Date(i.injury_date)) / 864e5)
                  const left = i.expected_return ? Math.round((new Date(i.expected_return) - Date.now()) / 864e5) : null
                  const av = ['campo', 'treino_parcial', 'treino_completo'].includes(i.stage) ? 'amarelo' : 'vermelho'
                  return (
                    <tr key={i.id} className="cursor-pointer" onClick={() => navigate(`/atletas/${i.player_id}`)}>
                      <td className="font-semibold">{sq.playerById[i.player_id]?.name}</td>
                      <td>{i.body_location}</td>
                      <td className="num">{days}</td>
                      <td><StatusPill small level={av} label={stageLabel(i.stage)} /></td>
                      <td className="text-xs text-gray-400">{left == null ? '—' : left > 0 ? `${left} dia(s)` : 'Reavaliar'}</td>
                    </tr>
                  )
                })}</tbody>
              </table>
            </div>
          ) : <Empty title="Nenhuma lesão ativa" text="Todo o elenco está liberado." />}
        </Card>

        <Card title="Pendências por departamento" subtitle="Alertas abertos visíveis para você">
          {m.byModule.length ? (
            <div style={{ height: Math.max(140, m.byModule.length * 42) }}>
              <ResponsiveContainer>
                <BarChart data={m.byModule} layout="vertical" margin={{ top: 0, right: 30, left: 10, bottom: 0 }}>
                  <XAxis type="number" hide allowDecimals={false} />
                  <YAxis type="category" dataKey="module" tick={{ ...CHART.tick, fill: '#cfcfcf' }} axisLine={false} tickLine={false} width={120} />
                  <Tooltip cursor={{ fill: 'rgba(255,255,255,.04)' }} contentStyle={CHART.tooltip} formatter={(v) => [v, 'Alertas']} />
                  <Bar dataKey="total" fill={SERIES[0]} radius={[0, 4, 4, 0]} maxBarSize={20} label={{ position: 'right', fill: '#efefef', fontSize: 12 }} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : <Empty title="Sem pendências" />}
        </Card>
      </div>
    </div>
  )
}
