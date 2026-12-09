import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { FileDown, Users } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useSquad } from '../../hooks/useSquad'
import { athleteRadar, insightText, daysAgoISO, stageLabel } from '../../lib/analytics'
import { exportAthleteReportPDF, exportSquadDailyPDF } from '../../utils/export'
import { Card, StatusPill } from '../ui'

const LEVEL = { verde: 'Adequado', amarelo: 'Atenção', vermelho: 'Crítico' }

/** Relatório multidisciplinar — "Atleta: João · Carga: alta · Sono: baixo · ⚠️ Alerta…" */
export default function MultidisciplinaryReports() {
  const { can } = useAuth()
  const [params] = useSearchParams()
  const sq = useSquad(['overview', 'alerts', 'wellness', 'nutritionDaily', 'plans', 'injuries'], { days: 14 })
  const [pid, setPid] = useState(params.get('atleta') || '')

  const report = useMemo(() => {
    const id = pid || sq.players[0]?.id
    const ov = (sq.overview || []).find((o) => o.player_id === id)
    const p = sq.playerById[id]
    if (!ov || !p) return null
    const w7 = (sq.wellness || []).filter((w) => w.player_id === id && w.checkin_date > daysAgoISO(7))
    const hasPlan = (sq.plans || []).some((x) => x.player_id === id && x.active)
    const n7 = can('nutricao') && hasPlan ? new Set((sq.nutritionDaily || []).filter((x) => x.player_id === id && x.log_date > daysAgoISO(7)).map((x) => x.log_date)).size : null
    const dims = athleteRadar({ overview: { ...ov, acwr: can('performance') ? ov.acwr : null, recovery_score: can('recuperacao') ? ov.recovery_score : null }, wellnessLast7: can('recuperacao') ? w7 : [], nutritionLast7: n7 })
    const alerts = (sq.alerts || []).filter((a) => a.player_id === id)
    return { p, ov, dims, insight: insightText(p.name.split(' ')[0], dims), alerts }
  }, [pid, sq, can])

  const daily = () => {
    const alertsBy = {}
    ;(sq.alerts || []).forEach((a) => { alertsBy[a.player_id] = (alertsBy[a.player_id] || 0) + 1 })
    const rows = [...(sq.overview || [])].sort((a, b) => a.name.localeCompare(b.name)).map((o) => [o.name, o.primary_position, o.availability === 'liberado' ? 'Liberado' : stageLabel(o.injury_stage), o.recovery_score != null ? `${o.recovery_score}%` : '—', o.sleep_hours ?? '—', o.acwr != null ? o.acwr.toFixed(2) : '—', alertsBy[o.player_id] || 0])
    const al = (sq.alerts || []).filter((a) => !a.player_id || sq.playerById[a.player_id]).map((a) => [a.severity === 'vermelho' ? 'Crítico' : 'Atenção', a.title, a.message])
    exportSquadDailyPDF({ plantel: sq.plantel, rows, alerts: al })
  }

  const individual = () => {
    if (!report) return
    const lines = report.dims.map((d) => [d.label, `${d.level ? LEVEL[d.level] : 'Sem dado'} — ${d.detail}`])
    report.alerts.forEach((a) => lines.push(['Alerta', a.message]))
    exportAthleteReportPDF({ player: report.p, plantel: sq.plantel, dims: report.dims, insight: report.insight, lines })
  }

  return (
    <div className="grid-2">
      <Card title="Relatório multidisciplinar individual" subtitle="Carga, recuperação, sono, nutrição e disponibilidade do atleta em uma página"
        action={<button className="btn-primary text-xs" onClick={individual} disabled={!report}><FileDown size={14} /> PDF</button>}>
        <select className="sq-input mb-3" value={pid || sq.players[0]?.id || ''} onChange={(e) => setPid(e.target.value)}>
          {sq.players.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        {report ? (
          <div className="rounded-xl border border-graphite-800 p-4 bg-graphite-950/60 space-y-2">
            <p className="font-bold">Atleta: {report.p.name}</p>
            {report.dims.map((d) => <div key={d.key} className="flex items-center justify-between gap-2 text-sm"><span className="text-gray-400">{d.label}</span><span className="flex items-center gap-2"><span className="text-gray-300 text-xs">{d.detail}</span><StatusPill small level={d.level} label={d.level ? LEVEL[d.level] : 'Sem dado'} /></span></div>)}
            {report.alerts.map((a) => <p key={a.id} className="text-sm text-[#fbd27a]">Alerta: {a.message}</p>)}
            <p className="text-sm text-gray-300 pt-2 border-t border-graphite-800">{report.insight}</p>
          </div>
        ) : <p className="text-sm text-gray-500">Carregando...</p>}
      </Card>
      <Card title="Relatório do dia do elenco" subtitle="Disponibilidade, recuperação, carga e alertas de todos os atletas da categoria"
        action={<button className="btn-primary text-xs" onClick={daily} disabled={!sq.overview}><Users size={14} /> PDF</button>}>
        <p className="text-sm text-gray-400">Ideal para a reunião multidisciplinar e para a comissão técnica antes do treino. Cada perfil exporta apenas o que pode ver.</p>
        <p className="text-sm text-gray-500 mt-3">{sq.overview?.length || 0} atletas · {(sq.alerts || []).length} alertas abertos visíveis para você.</p>
      </Card>
    </div>
  )
}
