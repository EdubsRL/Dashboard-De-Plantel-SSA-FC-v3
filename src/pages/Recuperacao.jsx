import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useSquad } from '../hooks/useSquad'
import { daysAgoISO, todayISO } from '../lib/analytics'
import { PageHeader, Card, Kpi, Empty, StatusPill, STATUS } from '../components/ui'
import { WellnessForm } from '../components/forms'
import PageLoader from '../components/feedback/PageLoader'

// Rampa sequencial de um só tom (azul): mais escuro/saturado = melhor recuperação.
const RAMP = ['#cce3fd', '#9dc8f7', '#6aabf1', '#338ced', '#2370cd', '#1757ac', '#0e3d7e']
const cellColor = (v) => (v == null ? '#161616' : RAMP[Math.max(0, Math.min(6, Math.floor((v - 30) / 10)))])
const inkOn = (v) => (v == null ? '#555' : v < 60 ? '#0b0b0b' : '#ffffff')

export default function Recuperacao() {
  const { can } = useAuth()
  const sq = useSquad(['wellness'], { days: 14 })
  const [modal, setModal] = useState(false)

  const m = useMemo(() => {
    if (!sq.wellness) return null
    const days = Array.from({ length: 14 }, (_, i) => daysAgoISO(13 - i))
    const map = {}
    sq.wellness.filter((w) => w.moment === 'pre').forEach((w) => { map[`${w.player_id}:${w.checkin_date}`] = w })
    const today = todayISO()
    const todayList = sq.players.map((p) => ({ p, w: map[`${p.id}:${today}`] }))
    const answered = todayList.filter((x) => x.w)
    const avg = (arr, k) => (arr.length ? arr.reduce((a, x) => a + Number(x.w[k] || 0), 0) / arr.length : null)
    const rows = sq.players.map((p) => ({ p, cells: days.map((d) => map[`${p.id}:${d}`]?.recovery_score ?? null) }))
      .sort((a, b) => (a.cells.at(-1) ?? 101) - (b.cells.at(-1) ?? 101))
    return { days, rows, todayList, answered, avgRec: avg(answered, 'recovery_score'), avgSleep: avg(answered, 'sleep_hours'), low: answered.filter((x) => x.w.recovery_score < 50) }
  }, [sq])

  if (!m) return <PageLoader />

  return (
    <div className="space-y-5 fade-in">
      <PageHeader eyebrow="Pilar Recuperação" title="Sono, wellness e recuperação" subtitle="O atleta responde pelo celular antes do treino (sono, fadiga, dor, estresse, humor, disposição). O sistema calcula o Recovery Score e cruza com carga, fisioterapia e nutrição."
        actions={can('recuperacao', true) && <button className="btn-secondary" onClick={() => setModal(true)}><Plus size={15} /> Registrar questionário</button>} />
      <div className="grid-kpi">
        <Kpi label="Responderam hoje" value={`${m.answered.length}/${sq.players.length}`} />
        <Kpi label="Recuperação média" value={m.avgRec != null ? `${Math.round(m.avgRec)}%` : '—'} />
        <Kpi label="Sono médio" value={m.avgSleep != null ? `${m.avgSleep.toFixed(1)} h` : '—'} />
        <Kpi label="Recuperação < 50%" value={m.low.length} tone={m.low.length ? STATUS.vermelho : undefined} />
      </div>

      <Card title="Mapa de recuperação — 14 dias" subtitle="Recovery Score por atleta e dia · ordenado pelo pior valor de hoje · ▲ = abaixo de 50%" pad={false}>
        <div className="table-scroll p-3">
          <div className="heat" style={{ gridTemplateColumns: `minmax(150px,1.4fr) repeat(14, minmax(34px,1fr))`, minWidth: 720 }}>
            <div />
            {m.days.map((d) => <div key={d} className="text-center text-[10px] text-gray-500 pb-1">{d.slice(8)}/{d.slice(5, 7)}</div>)}
            {m.rows.map(({ p, cells }) => [
              <Link key={p.id} to={`/atletas/${p.id}`} className="text-[12px] text-gray-200 truncate pr-2 self-center hover:text-pitch-300">{p.name}</Link>,
              ...cells.map((v, i) => <div key={`${p.id}-${i}`} className="heat-cell" style={{ background: cellColor(v), color: inkOn(v) }} title={`${p.name} · ${m.days[i]} · ${v ?? 'sem resposta'}${v != null ? '%' : ''}`}>{v == null ? '·' : `${v < 50 ? '▲' : ''}${v}`}</div>),
            ])}
          </div>
        </div>
        <div className="flex items-center gap-2 px-4 pb-4 text-[11px] text-gray-500">Pior <div className="flex">{RAMP.map((c) => <span key={c} style={{ background: c, width: 22, height: 10 }} />)}</div> Melhor · <span style={{ background: '#161616', width: 14, height: 10, border: '1px solid #333' }} /> sem resposta</div>
      </Card>

      <Card title="Questionário de hoje" pad={false}>
        <div className="table-scroll"><table className="sq-table">
          <thead><tr><th>Atleta</th><th>Recuperação</th><th className="num">Sono</th><th className="num">Qualid.</th><th className="num">Fadiga</th><th className="num">Dor musc.</th><th className="num">Estresse</th><th className="num">Humor</th><th>Dor localizada</th></tr></thead>
          <tbody>{[...m.todayList].sort((a, b) => (a.w?.recovery_score ?? 999) - (b.w?.recovery_score ?? 999)).map(({ p, w }) => (
            <tr key={p.id}><td className="font-semibold">{p.name}</td>
              <td>{w ? <StatusPill small level={w.recovery_score >= 70 ? 'verde' : w.recovery_score >= 50 ? 'amarelo' : 'vermelho'} label={`${w.recovery_score}%`} /> : <span className="text-xs text-gray-600">Não respondeu</span>}</td>
              <td className="num">{w?.sleep_hours ?? '—'}</td><td className="num">{w?.sleep_quality ?? '—'}</td><td className="num">{w?.fatigue ?? '—'}</td><td className="num">{w?.soreness ?? '—'}</td><td className="num">{w?.stress ?? '—'}</td><td className="num">{w?.mood ?? '—'}</td>
              <td className="text-xs">{w?.pain ? <span className="inline-flex items-center gap-1.5 text-[#fbd27a]" style={{ '--c': '#fbb315' }}><i className="shape diamond" />{w.pain_location || 'sim'}</span> : '—'}</td></tr>
          ))}</tbody>
        </table></div>
        <p className="text-[11px] text-gray-500 p-3">Escala 1–5 em que 5 é sempre o melhor estado. Recovery Score = soma dos 6 itens ÷ 30.</p>
      </Card>
      {modal && <WellnessForm players={sq.players} onClose={() => setModal(false)} onSaved={sq.reload} />}
      {!sq.players.length && <Empty title="Nenhum atleta" />}
    </div>
  )
}
