import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, ReferenceLine } from 'recharts'
import { useAuth } from '../context/AuthContext'
import { useSquad } from '../hooks/useSquad'
import { daysAgoISO } from '../lib/analytics'
import { PageHeader, Card, Kpi, Empty, Meter, StatusPill, SERIES, STATUS, CHART } from '../components/ui'
import { NutritionPlanForm } from '../components/forms'
import PageLoader from '../components/feedback/PageLoader'

export default function Nutricao() {
  const { can } = useAuth()
  const sq = useSquad(['plans', 'nutritionDaily', 'nutritionAssessments'], { days: 14 })
  const [modal, setModal] = useState(null)
  const write = can('nutricao', true)

  const m = useMemo(() => {
    if (!sq.plans) return null
    const active = Object.fromEntries((sq.plans || []).filter((p) => p.active).map((p) => [p.player_id, p]))
    const daily = sq.nutritionDaily || []
    const rows = sq.players.map((p) => {
      const logs = daily.filter((d) => d.player_id === p.id && d.log_date > daysAgoISO(7))
      const plan = active[p.id]
      const water = logs.length ? Math.round(logs.reduce((a, d) => a + (d.water_ml || 0), 0) / logs.length) : null
      const urine = logs.length ? logs.reduce((a, d) => a + (d.urine_color || 0), 0) / logs.length : null
      const loss = logs.filter((d) => d.weight_pre && d.weight_post).map((d) => ((d.weight_pre - d.weight_post) / d.weight_pre) * 100)
      return { p, plan, days: new Set(logs.map((l) => l.log_date)).size, water, urine, loss: loss.length ? loss.reduce((a, b) => a + b, 0) / loss.length : null, ass: (sq.nutritionAssessments || []).find((a) => a.player_id === p.id) }
    })
    const series = Array.from({ length: 14 }, (_, i) => {
      const d = daysAgoISO(13 - i); const ds = daily.filter((x) => x.log_date === d)
      return { label: `${d.slice(8)}/${d.slice(5, 7)}`, agua: ds.length ? Math.round(ds.reduce((a, x) => a + (x.water_ml || 0), 0) / ds.length) : null }
    })
    const withPlan = rows.filter((r) => r.plan)
    const adherence = withPlan.length ? Math.round((withPlan.reduce((a, r) => a + r.days, 0) / (withPlan.length * 7)) * 100) : null
    return { rows, series, adherence, withPlan: withPlan.length, dehydrated: rows.filter((r) => r.urine != null && r.urine >= 5).length, restrictions: rows.filter((r) => r.ass?.restrictions).length }
  }, [sq])

  if (!m) return <PageLoader />

  return (
    <div className="space-y-5 fade-in">
      <PageHeader eyebrow="Pilar Nutrição" title="Nutrição" subtitle="Planos individuais, estratégias de jogo e viagem, e o registro diário feito pelo atleta no celular — com alerta quando algo foge do planejado."
        actions={write && <button className="btn-primary" onClick={() => setModal({})}><Plus size={16} /> Plano alimentar</button>} />
      <div className="grid-kpi">
        <Kpi label="Atletas com plano ativo" value={`${m.withPlan}/${sq.players.length}`} />
        <Kpi label="Adesão ao registro" value={m.adherence != null ? `${m.adherence}%` : '—'} hint="Últimos 7 dias" />
        <Kpi label="Sinais de desidratação" value={m.dehydrated} hint="Cor da urina média ≥ 5" tone={m.dehydrated ? STATUS.amarelo : undefined} />
        <Kpi label="Com restrições alimentares" value={m.restrictions} />
      </div>
      <Card title="Hidratação média do elenco" subtitle="ml por dia, registrado pelos atletas · referência 3.000 ml">
        <div style={{ height: 210 }}>
          <ResponsiveContainer><BarChart data={m.series} margin={{ top: 6, right: 12, left: -10, bottom: 0 }}>
            <CartesianGrid stroke={CHART.grid} vertical={false} /><XAxis dataKey="label" tick={CHART.tick} tickLine={false} axisLine={{ stroke: CHART.axis }} /><YAxis tick={CHART.tick} axisLine={false} tickLine={false} />
            <ReferenceLine y={3000} stroke="#9c9c9c" strokeDasharray="4 4" /><Tooltip contentStyle={CHART.tooltip} cursor={{ fill: 'rgba(255,255,255,.04)' }} formatter={(v) => [`${v} ml`, 'Água média']} />
            <Bar dataKey="agua" fill={SERIES[2]} radius={[4, 4, 0, 0]} maxBarSize={22} />
          </BarChart></ResponsiveContainer>
        </div>
      </Card>
      <Card title="Acompanhamento individual" subtitle="Últimos 7 dias" pad={false}>
        <div className="table-scroll"><table className="sq-table">
          <thead><tr><th>Atleta</th><th>Plano</th><th style={{ minWidth: 150 }}>Registros (7d)</th><th className="num">Água média</th><th className="num">Urina</th><th className="num">Perda de peso no treino</th><th>Restrições</th><th /></tr></thead>
          <tbody>{m.rows.map((r) => (
            <tr key={r.p.id}>
              <td><Link to={`/atletas/${r.p.id}`} className="font-semibold hover:text-pitch-300">{r.p.name}</Link></td>
              <td className="text-xs text-gray-400">{r.plan ? `${r.plan.kcal} kcal · P${r.plan.protein_g} C${r.plan.carbs_g} G${r.plan.fat_g}` : 'Sem plano'}</td>
              <td><div className="flex items-center gap-2"><div className="flex-1"><Meter value={r.days} max={7} color={r.days >= 6 ? STATUS.verde : r.days >= 4 ? STATUS.amarelo : STATUS.vermelho} /></div><span className="text-xs w-8 text-right">{r.days}/7</span></div></td>
              <td className="num">{r.water != null ? `${r.water} ml` : '—'}</td>
              <td className="num">{r.urine != null ? r.urine.toFixed(1) : '—'}</td>
              <td className="num">{r.loss != null ? <StatusPill small level={r.loss > 2 ? 'vermelho' : r.loss > 1 ? 'amarelo' : 'verde'} label={`${r.loss.toFixed(1)}%`} /> : '—'}</td>
              <td className="text-xs text-gray-400">{r.ass?.restrictions || '—'}</td>
              <td>{write && <button className="btn-ghost text-xs" onClick={() => setModal({ pid: r.p.id, current: r.plan })}>{r.plan ? 'Editar' : 'Criar plano'}</button>}</td>
            </tr>
          ))}</tbody>
        </table></div>
        <p className="text-[11px] text-gray-500 p-3">Perda de peso no treino acima de 2% indica reposição hídrica insuficiente.</p>
      </Card>
      {modal && <NutritionPlanForm players={sq.players} playerId={modal.pid} current={modal.current} onClose={() => setModal(null)} onSaved={sq.reload} />}
      {!sq.players.length && <Empty title="Nenhum atleta" />}
    </div>
  )
}
