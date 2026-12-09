import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus, Lock } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useSquad } from '../hooks/useSquad'
import { PageHeader, Card, Empty } from '../components/ui'
import { PsychForm } from '../components/forms'
import PageLoader from '../components/feedback/PageLoader'

export default function Psicologia() {
  const { can } = useAuth()
  const sq = useSquad(['psych'])
  const [modal, setModal] = useState(false)
  if (sq.loading && !sq.psych) return <PageLoader />
  const list = sq.psych || []
  return (
    <div className="space-y-5 fade-in">
      <PageHeader eyebrow="Privacidade reforçada" title="Psicologia" subtitle="Registros acessíveis apenas ao psicólogo do clube. Nem a diretoria nem a comissão técnica enxergam estas anotações."
        actions={can('psicologia', true) && <button className="btn-primary" onClick={() => setModal(true)}><Plus size={16} /> Acompanhamento</button>} />
      <div className="flex items-center gap-2 text-xs text-gray-400 rounded-xl border border-graphite-800 p-3"><Lock size={14} className="text-pitch-400" /> Protegido por política de acesso no banco (RLS): o bloqueio acontece no servidor, não só na tela.</div>
      <Card pad={false}>
        {list.length ? <div className="table-scroll"><table className="sq-table"><thead><tr><th>Data</th><th>Atleta</th><th className="num">Humor</th><th className="num">Estresse</th><th className="num">Ansiedade</th><th className="num">Motivação</th><th className="num">Confiança</th><th className="num">Sono</th><th>Anotações</th></tr></thead>
          <tbody>{list.map((s) => <tr key={s.id}><td>{new Date(s.session_date + 'T12:00').toLocaleDateString('pt-BR')}</td><td><Link to={`/atletas/${s.player_id}`} className="font-semibold hover:text-pitch-300">{sq.playerById[s.player_id]?.name}</Link></td><td className="num">{s.mood}</td><td className="num">{s.stress}</td><td className="num">{s.anxiety}</td><td className="num">{s.motivation}</td><td className="num">{s.confidence}</td><td className="num">{s.sleep}</td><td className="text-xs text-gray-400">{s.notes}</td></tr>)}</tbody></table></div> : <Empty title="Sem acompanhamentos nesta categoria" />}
      </Card>
      {modal && <PsychForm players={sq.players} onClose={() => setModal(false)} onSaved={sq.reload} />}
    </div>
  )
}
