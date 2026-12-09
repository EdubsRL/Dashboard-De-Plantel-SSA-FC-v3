import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus, ClipboardList } from 'lucide-react'
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Legend } from 'recharts'
import { useAuth } from '../context/AuthContext'
import { useSquad } from '../hooks/useSquad'
import { acwrZone } from '../lib/analytics'
import { PageHeader, Card, Tabs, Kpi, Empty, Meter, StatusPill, SERIES, CHART } from '../components/ui'
import { LoadSheet, AssessmentForm } from '../components/forms'
import PageLoader from '../components/feedback/PageLoader'

const fmt = (iso) => new Date(iso).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' })

export default function Performance() {
  const { can } = useAuth()
  const sq = useSquad(['overview', 'events', 'loads', 'gps', 'assessments'], { days: 42 })
  const [tab, setTab] = useState('carga')
  const [modal, setModal] = useState(null)
  const write = can('performance', true)

  const m = useMemo(() => {
    if (sq.loading || sq.error) return null
    const sessions = (sq.events || []).filter((e) => ['treino', 'jogo', 'recuperacao'].includes(e.type))
    const past = sessions.filter((e) => e.starts_at <= new Date().toISOString()).reverse()
    const loadsByEvent = {}
    ;(sq.loads || []).forEach((l) => (loadsByEvent[l.event_id] ||= []).push(l))
    const plannedVsReal = past.slice(0, 14).reverse().map((e) => {
      const ls = loadsByEvent[e.id] || []
      return { label: `${new Date(e.starts_at).getDate()}/${new Date(e.starts_at).getMonth() + 1}`, planejada: (e.planned_duration_min || 0) * (e.planned_rpe || 0), realizada: ls.length ? Math.round(ls.reduce((a, l) => a + (l.load ?? l.minutes * l.rpe), 0) / ls.length) : 0 }
    })
    const ov = [...(sq.overview || [])].sort((a, b) => (b.acwr ?? 0) - (a.acwr ?? 0))
    const zones = { alto: 0, atencao: 0, ideal: 0, baixo: 0, sem: 0 }
    ov.forEach((o) => { zones[acwrZone(o.acwr).key]++ })
    // última avaliação por atleta + média da categoria
    const latest = {}
    ;(sq.assessments || []).forEach((a) => { if (!latest[a.player_id] || a.assessed_on > latest[a.player_id].assessed_on) latest[a.player_id] = a })
    const avg = (k) => { const v = Object.values(latest).map((x) => x[k]).filter((x) => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null }
    const catAvg = { cmj_cm: avg('cmj_cm'), sprint_30m_s: avg('sprint_30m_s'), yoyo_m: avg('yoyo_m'), body_fat_pct: avg('body_fat_pct') }
    // GPS: última sessão com dados
    const gpsByEvent = {}
    ;(sq.gps || []).forEach((g) => (gpsByEvent[g.event_id] ||= []).push(g))
    const lastGpsEvent = past.find((e) => gpsByEvent[e.id]?.length)
    return { sessions, past, loadsByEvent, plannedVsReal, ov, zones, latest, catAvg, gpsByEvent, lastGpsEvent }
  }, [sq])

  if (sq.loading && !m) return <PageLoader />
  if (sq.error) return <Empty title="Erro ao carregar" text={sq.error} />

  const upcoming = m.sessions.filter((e) => e.starts_at > new Date().toISOString()).slice(0, 6)

  return (
    <div className="space-y-5 fade-in">
      <PageHeader eyebrow="Pilar Performance" title="Preparação física" subtitle="Controle de carga interna (PSE × minutos), ACWR, GPS, testes físicos e planejamento dos ciclos."
        actions={write && <><button className="btn-secondary" onClick={() => setModal('assess')}><Plus size={15} /> Avaliação física</button></>} />
      <div className="grid-kpi">
        <Kpi label="Risco alto (ACWR > 1,5)" value={m.zones.alto} tone="#dc3c3d" hint="Atletas" />
        <Kpi label="Atenção (1,3–1,5)" value={m.zones.atencao} tone="#fbb315" />
        <Kpi label="Zona ideal (0,8–1,3)" value={m.zones.ideal} tone="#0aac23" />
        <Kpi label="Subcarga (< 0,8)" value={m.zones.baixo} tone="#338ced" />
        <Kpi label="Sessões (6 semanas)" value={m.past.length} />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ key: 'carga', label: 'Carga & ACWR' }, { key: 'sessoes', label: 'Sessões', count: m.past.length }, { key: 'testes', label: 'Testes físicos' }, { key: 'gps', label: 'GPS' }]} />

      {tab === 'carga' && (
        <div className="grid-main">
          <Card title="Relação carga aguda : crônica" subtitle="Aguda = 7 dias · crônica = média semanal de 28 dias" pad={false}>
            <div className="table-scroll" style={{ maxHeight: 560 }}>
              <table className="sq-table">
                <thead><tr><th>Atleta</th><th className="num">Aguda</th><th className="num">Crônica/sem</th><th style={{ minWidth: 160 }}>ACWR</th><th>Zona</th></tr></thead>
                <tbody>{m.ov.map((o) => { const z = acwrZone(o.acwr); return (
                  <tr key={o.player_id}>
                    <td><Link to={`/atletas/${o.player_id}`} className="font-semibold hover:text-pitch-300">{o.name}</Link></td>
                    <td className="num">{Math.round(o.acute_load)}</td><td className="num">{Math.round(o.chronic_load / 4)}</td>
                    <td><div className="flex items-center gap-2"><div className="flex-1"><Meter value={o.acwr ?? 0} max={2} color={z.color} /></div><span className="tabular-nums text-xs w-10 text-right">{o.acwr?.toFixed(2) ?? '—'}</span></div></td>
                    <td><StatusPill small level={z.key === 'alto' ? 'vermelho' : z.key === 'atencao' ? 'amarelo' : z.key === 'ideal' ? 'verde' : null} label={z.label} /></td>
                  </tr>) })}</tbody>
              </table>
            </div>
          </Card>
          <Card title="Planejada × realizada" subtitle="Carga por atleta nas últimas 14 sessões (UA)">
            <div style={{ height: 320 }}>
              <ResponsiveContainer><BarChart data={m.plannedVsReal} margin={{ top: 6, right: 6, left: -18, bottom: 0 }} barGap={2}>
                <CartesianGrid stroke={CHART.grid} vertical={false} /><XAxis dataKey="label" tick={CHART.tick} tickLine={false} axisLine={{ stroke: CHART.axis }} /><YAxis tick={CHART.tick} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={CHART.tooltip} cursor={{ fill: 'rgba(255,255,255,.04)' }} /><Legend wrapperStyle={{ fontSize: 12, color: '#9c9c9c' }} />
                <Bar dataKey="planejada" name="Planejada" fill={SERIES[1]} radius={[4, 4, 0, 0]} maxBarSize={12} />
                <Bar dataKey="realizada" name="Realizada" fill={SERIES[0]} radius={[4, 4, 0, 0]} maxBarSize={12} />
              </BarChart></ResponsiveContainer>
            </div>
          </Card>
        </div>
      )}

      {tab === 'sessoes' && (
        <div className="grid-main">
          <Card title="Sessões realizadas" subtitle="Registre PSE e minutos de cada atleta" pad={false}>
            <div className="table-scroll" style={{ maxHeight: 560 }}>
              <table className="sq-table"><thead><tr><th>Data</th><th>Sessão</th><th className="num">Planejado</th><th className="num">Atletas</th><th className="num">Carga média</th><th /></tr></thead>
                <tbody>{m.past.map((e) => { const ls = m.loadsByEvent[e.id] || []; return (
                  <tr key={e.id}><td className="whitespace-nowrap">{fmt(e.starts_at)}</td><td><b className="text-gray-100">{e.title}</b>{e.cycle && <small className="block text-gray-500 text-[11px]">{e.cycle}</small>}</td>
                    <td className="num">{e.planned_duration_min ?? '—'}′ · {e.planned_rpe ?? '—'}</td><td className="num">{ls.length}</td>
                    <td className="num">{ls.length ? Math.round(ls.reduce((a, l) => a + (l.load ?? 0), 0) / ls.length) : '—'}</td>
                    <td>{write && <button className="btn-ghost text-xs" onClick={() => setModal({ sheet: e })}><ClipboardList size={14} /> Cargas</button>}</td></tr>) })}</tbody></table>
            </div>
          </Card>
          <Card title="Próximas sessões" subtitle="Planejamento do microciclo">
            {upcoming.length ? upcoming.map((e) => <div key={e.id} className="list-row"><div className="grow"><b>{e.title}</b><small>{fmt(e.starts_at)} · {e.objective || 'sem objetivo definido'}</small></div><span className="text-xs text-gray-400 tabular-nums">{e.planned_duration_min}′ · PSE {e.planned_rpe}</span></div>) : <Empty title="Nada planejado" text="Crie sessões no Calendário." />}
          </Card>
        </div>
      )}

      {tab === 'testes' && (
        <Card title="Última avaliação por atleta" subtitle={`Comparação com a média da categoria · CMJ ${m.catAvg.cmj_cm?.toFixed(1) ?? '—'} cm · sprint 30 m ${m.catAvg.sprint_30m_s?.toFixed(2) ?? '—'} s · Yo-Yo ${Math.round(m.catAvg.yoyo_m ?? 0)} m`} pad={false}>
          <div className="table-scroll"><table className="sq-table">
            <thead><tr><th>Atleta</th><th>Data</th><th className="num">Peso</th><th className="num">% gord.</th><th className="num">CMJ</th><th className="num">Sprint 10</th><th className="num">Sprint 30</th><th className="num">Yo-Yo</th><th className="num">VO₂</th></tr></thead>
            <tbody>{sq.players.map((p) => { const a = m.latest[p.id]; const cmp = (k, better) => (a?.[k] == null || m.catAvg[k] == null ? '' : (a[k] - m.catAvg[k]) * better > 0 ? 'text-[#53c556]' : 'text-[#eb6263]'); return (
              <tr key={p.id}><td><Link to={`/atletas/${p.id}`} className="font-semibold hover:text-pitch-300">{p.name}</Link></td><td className="text-xs text-gray-500">{a ? new Date(a.assessed_on).toLocaleDateString('pt-BR') : '—'}</td>
                <td className="num">{a?.weight_kg ?? '—'}</td><td className={`num ${cmp('body_fat_pct', -1)}`}>{a?.body_fat_pct ?? '—'}</td><td className={`num ${cmp('cmj_cm', 1)}`}>{a?.cmj_cm ?? '—'}</td><td className="num">{a?.sprint_10m_s ?? '—'}</td><td className={`num ${cmp('sprint_30m_s', -1)}`}>{a?.sprint_30m_s ?? '—'}</td><td className={`num ${cmp('yoyo_m', 1)}`}>{a?.yoyo_m ?? '—'}</td><td className="num">{a?.vo2max ?? '—'}</td></tr>) })}</tbody>
          </table></div>
          <p className="text-[11px] text-gray-500 p-3">Verde = melhor que a média da categoria; vermelho = abaixo. Compare também com o próprio histórico na ficha do atleta.</p>
        </Card>
      )}

      {tab === 'gps' && (
        <Card title="GPS — última sessão monitorada" subtitle={m.lastGpsEvent ? `${m.lastGpsEvent.title} · ${fmt(m.lastGpsEvent.starts_at)}` : 'Sem dados de GPS'} pad={false}>
          {m.lastGpsEvent ? <div className="table-scroll"><table className="sq-table">
            <thead><tr><th>Atleta</th><th className="num">Distância</th><th className="num">Alta veloc.</th><th className="num">Sprint</th><th className="num">Acel.</th><th className="num">Desacel.</th><th className="num">Vel. máx</th><th className="num">Player Load</th><th className="num">m/min</th></tr></thead>
            <tbody>{[...m.gpsByEvent[m.lastGpsEvent.id]].sort((a, b) => b.total_distance_m - a.total_distance_m).map((g) => (
              <tr key={g.id}><td className="font-semibold">{sq.playerById[g.player_id]?.name}</td><td className="num">{g.total_distance_m?.toLocaleString('pt-BR')} m</td><td className="num">{g.hsr_m} m</td><td className="num">{g.sprint_m} m</td><td className="num">{g.accelerations}</td><td className="num">{g.decelerations}</td><td className="num">{g.max_speed_kmh}</td><td className="num">{g.player_load}</td><td className="num">{g.meters_per_min}</td></tr>
            ))}</tbody></table></div> : <Empty title="Sem GPS" text="Importe os dados do seu fornecedor de GPS (CSV) ou integre via n8n." />}
        </Card>
      )}

      {modal === 'assess' && <AssessmentForm players={sq.players} onClose={() => setModal(null)} onSaved={sq.reload} />}
      {modal?.sheet && <LoadSheet event={modal.sheet} players={sq.players} existing={m.loadsByEvent[modal.sheet.id] || []} onClose={() => setModal(null)} onSaved={sq.reload} />}
    </div>
  )
}
