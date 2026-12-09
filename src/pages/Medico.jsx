import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus, Lock } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useSquad } from '../hooks/useSquad'
import { api } from '../services/data'
import { notify } from '../lib/notify'
import { todayISO } from '../lib/analytics'
import { PageHeader, Card, Kpi, Tabs, Empty, Badge } from '../components/ui'
import { MedicalRecordForm, ExamForm } from '../components/forms'
import PageLoader from '../components/feedback/PageLoader'

const KIND = { consulta: 'Consulta', historico: 'Histórico', doenca: 'Doença', cirurgia: 'Cirurgia', medicamento: 'Medicamento', alergia: 'Alergia' }
const CLEAR = { liberado: ['ok', 'Liberado'], liberado_com_restricao: ['warn', 'Com restrição'], nao_liberado: ['danger', 'Não liberado'] }

export default function Medico() {
  const { can } = useAuth()
  const sq = useSquad(['records', 'exams'])
  const [tab, setTab] = useState('exames')
  const [modal, setModal] = useState(null)
  const write = can('medico', true)
  if (sq.loading && !sq.records) return <PageLoader />
  const today = todayISO()
  const exams = sq.exams || []
  const pending = exams.filter((e) => e.status === 'pendente')
  const overdue = pending.filter((e) => e.scheduled_on && e.scheduled_on < today)
  const allergies = (sq.records || []).filter((r) => r.kind === 'alergia')

  const markDone = async (e) => {
    try { await api.update('medical_exams', e.id, { status: 'realizado', done_on: today }); notify.success('Exame marcado como realizado.'); sq.reload() } catch (err) { notify.error(err.message) }
  }

  return (
    <div className="space-y-5 fade-in">
      <PageHeader eyebrow="Pilar Saúde · acesso restrito" title="Departamento médico" subtitle="Prontuário, exames e liberações. Visível somente para médicos e fisioterapeutas (leitura). Arquivos ficam em armazenamento privado."
        actions={write && <><button className="btn-secondary" onClick={() => setModal('exam')}><Plus size={15} /> Exame</button><button className="btn-primary" onClick={() => setModal('record')}><Plus size={15} /> Registro</button></>} />
      <div className="grid-kpi">
        <Kpi label="Exames pendentes" value={pending.length} />
        <Kpi label="Atrasados" value={overdue.length} tone={overdue.length ? '#dc3c3d' : undefined} hint="Gera alerta médico" />
        <Kpi label="Registros no prontuário" value={(sq.records || []).length} />
        <Kpi label="Alergias registradas" value={allergies.length} />
      </div>
      {allergies.length > 0 && (
        <div className="rounded-xl border border-[rgba(220,60,61,.35)] bg-[rgba(220,60,61,.08)] p-3 text-sm">
          <b className="text-[#f3a0a0]">▲ Alergias:</b> {allergies.map((a) => `${sq.playerById[a.player_id]?.name} (${a.notes})`).join(' · ')}
        </div>
      )}
      <Tabs value={tab} onChange={setTab} tabs={[{ key: 'exames', label: 'Exames', count: exams.length }, { key: 'prontuario', label: 'Prontuário', count: (sq.records || []).length }]} />
      {tab === 'exames' && (
        <Card pad={false}>
          {exams.length ? <div className="table-scroll"><table className="sq-table"><thead><tr><th>Atleta</th><th>Exame</th><th>Categoria</th><th>Previsto</th><th>Status</th><th>Resultado</th><th /></tr></thead>
            <tbody>{[...exams].sort((a, b) => (a.status === 'pendente' ? -1 : 1) - (b.status === 'pendente' ? -1 : 1)).map((e) => {
              const late = e.status === 'pendente' && e.scheduled_on < today
              return <tr key={e.id}><td><Link to={`/atletas/${e.player_id}`} className="font-semibold hover:text-pitch-300">{sq.playerById[e.player_id]?.name}</Link></td><td>{e.name}</td><td className="capitalize text-gray-400">{e.category}</td>
                <td>{e.scheduled_on ? new Date(e.scheduled_on + 'T12:00').toLocaleDateString('pt-BR') : '—'}</td>
                <td><Badge tone={e.status === 'realizado' ? 'ok' : late ? 'danger' : 'warn'}>{late ? 'Atrasado' : e.status}</Badge></td>
                <td className="text-gray-400 text-xs">{e.result_summary || '—'}</td>
                <td>{write && e.status === 'pendente' && <button className="btn-ghost text-xs" onClick={() => markDone(e)}>Marcar realizado</button>}</td></tr>
            })}</tbody></table></div> : <Empty icon={Lock} title="Sem exames visíveis" text="Se você deveria ver exames, confira seu perfil com o administrador." />}
        </Card>
      )}
      {tab === 'prontuario' && (
        <Card pad={false}>
          {(sq.records || []).length ? <div className="table-scroll"><table className="sq-table"><thead><tr><th>Data</th><th>Atleta</th><th>Tipo</th><th>Queixa</th><th>Diagnóstico</th><th>Conduta</th><th>Liberação</th></tr></thead>
            <tbody>{sq.records.map((r) => <tr key={r.id}><td>{new Date(r.recorded_on + 'T12:00').toLocaleDateString('pt-BR')}</td><td className="font-semibold">{sq.playerById[r.player_id]?.name}</td><td>{KIND[r.kind]}</td><td>{r.complaint || '—'}</td><td className="text-gray-300">{r.diagnosis || r.notes || '—'}</td><td className="text-gray-400 text-xs">{r.conduct || '—'}</td><td>{r.clearance ? <Badge tone={CLEAR[r.clearance][0]}>{CLEAR[r.clearance][1]}</Badge> : '—'}</td></tr>)}</tbody></table></div> : <Empty title="Prontuário vazio" />}
        </Card>
      )}
      {modal === 'record' && <MedicalRecordForm players={sq.players} onClose={() => setModal(null)} onSaved={sq.reload} />}
      {modal === 'exam' && <ExamForm players={sq.players} onClose={() => setModal(null)} onSaved={sq.reload} />}
    </div>
  )
}
