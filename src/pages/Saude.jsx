import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus, HeartPulse } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useSquad } from '../hooks/useSquad'
import { api } from '../services/data'
import { availabilityFromStage, AVAILABILITY, todayISO } from '../lib/analytics'
import { PageHeader, Card, Kpi, Tabs, Empty, StatusPill, useAsync } from '../components/ui'
import { InjuryForm, StageForm, TreatmentForm } from '../components/forms'
import { StagePipeline } from './FichaAtleta'
import PageLoader from '../components/feedback/PageLoader'

export default function Saude() {
  const { can } = useAuth()
  const sq = useSquad(['injuries', 'treatments', 'wellness'], { days: 7 })
  const [tab, setTab] = useState('ativas')
  const [modal, setModal] = useState(null)
  const write = can('saude', true)
  const injuries = useMemo(() => sq.injuries || [], [sq.injuries])
  const open = injuries.filter((i) => i.stage !== 'liberado')
  const closed = injuries.filter((i) => i.stage === 'liberado')
  const { data: log, reload: reloadLog } = useAsync(() => api.stageLog(injuries.map((i) => i.id)), [injuries.map((i) => i.id).join(',')])
  const painToday = (sq.wellness || []).filter((w) => w.pain && w.checkin_date === todayISO())

  if (sq.loading && !sq.injuries) return <PageLoader />
  const counts = { indisponivel: 0, transicao: 0 }
  open.forEach((i) => { counts[availabilityFromStage(i.stage)]++ })
  const avgDays = closed.length ? Math.round(closed.reduce((a, i) => a + (new Date(i.closed_at || i.expected_return) - new Date(i.injury_date)) / 864e5, 0) / closed.length) : null
  const refresh = () => { sq.reload(); reloadLog() }

  return (
    <div className="space-y-5 fade-in">
      <PageHeader eyebrow="Pilar Saúde" title="Lesões, fisioterapia e retorno" subtitle="Lesão → Tratamento → Reabilitação → Campo → Treino parcial → Treino completo → Liberado. Cada etapa é validada pelo profissional responsável e fica registrada."
        actions={write && <button className="btn-primary" onClick={() => setModal('injury')}><Plus size={16} /> Registrar lesão</button>} />
      <div className="grid-kpi">
        <Kpi label="Lesões ativas" value={open.length} icon={HeartPulse} />
        <Kpi label={AVAILABILITY.indisponivel.label} value={counts.indisponivel} tone={AVAILABILITY.indisponivel.color} hint="Lesão, tratamento ou reabilitação" />
        <Kpi label={AVAILABILITY.transicao.label} value={counts.transicao} tone={AVAILABILITY.transicao.color} hint="Campo / treino parcial / completo" />
        <Kpi label="Dor relatada hoje" value={painToday.length} hint="Pelo questionário do atleta" />
        <Kpi label="Tempo médio afastado" value={avgDays != null ? `${avgDays} dias` : '—'} hint="Lesões encerradas" />
      </div>

      {painToday.length > 0 && (
        <Card title="Dor relatada no questionário de hoje" subtitle="Avalie antes do treino">
          {painToday.map((w) => <div key={w.id} className="list-row"><div className="grow"><b>{sq.playerById[w.player_id]?.name}</b><small>{w.pain_location || 'Local não informado'}</small></div>{write && <button className="btn-ghost text-xs" onClick={() => setModal({ injuryFor: w.player_id })}>Registrar lesão</button>}</div>)}
        </Card>
      )}

      <Tabs value={tab} onChange={setTab} tabs={[{ key: 'ativas', label: 'Em acompanhamento', count: open.length }, { key: 'historico', label: 'Histórico', count: closed.length }]} />

      {tab === 'ativas' && (open.length ? open.map((i) => {
        const days = Math.round((Date.now() - new Date(i.injury_date)) / 864e5)
        const left = i.expected_return ? Math.round((new Date(i.expected_return) - Date.now()) / 864e5) : null
        const av = availabilityFromStage(i.stage)
        const tr = (sq.treatments || []).filter((t) => t.injury_id === i.id)
        return (
          <Card key={i.id}>
            <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
              <div>
                <Link to={`/atletas/${i.player_id}`} className="text-lg font-bold hover:text-pitch-300">{sq.playerById[i.player_id]?.name || 'Atleta'}</Link>
                <p className="text-sm text-gray-400">{i.body_location} · {i.type} · {i.severity} · {i.mechanism}</p>
                {i.diagnosis && <p className="text-xs text-gray-500 mt-1">{i.diagnosis}</p>}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <StatusPill level={av === 'transicao' ? 'amarelo' : 'vermelho'} label={AVAILABILITY[av].label} />
                <span className="sq-badge">{days} dias afastado</span>
                <span className="sq-badge">{left == null ? 'Sem previsão' : left > 0 ? `Retorno em ${left} dia(s)` : 'Reavaliar previsão'}</span>
              </div>
            </div>
            <StagePipeline stage={i.stage} log={(log || []).filter((l) => l.injury_id === i.id)} />
            <div className="flex flex-wrap items-center justify-between gap-2 mt-4">
              <p className="text-xs text-gray-500">{tr.length} sessão(ões) de tratamento{tr.at(-1) ? ` · última dor ${tr.at(-1).pain_0_10}/10` : ''}</p>
              {write && <div className="flex gap-2"><button className="btn-ghost text-xs" onClick={() => setModal({ treat: i })}>+ Tratamento</button><button className="btn-primary text-xs" onClick={() => setModal({ stage: i })}>Validar próxima etapa</button></div>}
            </div>
          </Card>
        )
      }) : <Card><Empty title="Nenhuma lesão ativa" text="Todo o elenco está liberado." /></Card>)}

      {tab === 'historico' && (
        <Card pad={false}>
          {closed.length ? <div className="table-scroll"><table className="sq-table"><thead><tr><th>Atleta</th><th>Lesão</th><th>Início</th><th>Liberado</th><th className="num">Dias</th></tr></thead>
            <tbody>{closed.map((i) => <tr key={i.id}><td className="font-semibold">{sq.playerById[i.player_id]?.name}</td><td>{i.body_location} · {i.type}</td><td>{new Date(i.injury_date).toLocaleDateString('pt-BR')}</td><td>{i.closed_at ? new Date(i.closed_at).toLocaleDateString('pt-BR') : '—'}</td><td className="num">{i.closed_at ? Math.round((new Date(i.closed_at) - new Date(i.injury_date)) / 864e5) : '—'}</td></tr>)}</tbody></table></div> : <Empty title="Sem histórico" />}
        </Card>
      )}

      {(modal === 'injury' || modal?.injuryFor) && <InjuryForm players={sq.players} playerId={modal?.injuryFor} onClose={() => setModal(null)} onSaved={refresh} />}
      {modal?.stage && <StageForm injury={modal.stage} onClose={() => setModal(null)} onSaved={refresh} />}
      {modal?.treat && <TreatmentForm injury={modal.treat} onClose={() => setModal(null)} onSaved={refresh} />}
    </div>
  )
}

