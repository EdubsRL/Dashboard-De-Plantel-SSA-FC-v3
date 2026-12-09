import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { RefreshCw, CheckCheck, BellRing } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { usePlayers } from '../context/PlayersContext'
import { api } from '../services/data'
import { notify } from '../lib/notify'
import { PageHeader, Card, Tabs, Empty, StatusPill, useAsync, STATUS } from '../components/ui'
import PageLoader from '../components/feedback/PageLoader'

const MODULES = { performance: 'Preparação física', saude: 'Fisioterapia', medico: 'Médico', nutricao: 'Nutrição', recuperacao: 'Recuperação', psicologia: 'Psicologia' }
const SEV = { vermelho: STATUS.vermelho, amarelo: STATUS.amarelo, info: '#338ced' }

export default function Alertas() {
  const { clubId, user } = useAuth()
  const { players } = usePlayers()
  const [tab, setTab] = useState('abertos')
  const [mod, setMod] = useState('')
  const [busy, setBusy] = useState(false)
  const { data, loading, error, reload } = useAsync(() => api.alerts(clubId, { open: tab === 'abertos' }), [clubId, tab])
  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players])

  const list = (data || []).filter((a) => !mod || a.module === mod)
  const modules = [...new Set((data || []).map((a) => a.module))]

  const resolve = async (a) => {
    try { await api.resolveAlert(a.id, user.id); notify.success('Alerta marcado como resolvido.'); reload() } catch (e) { notify.error(e.message) }
  }
  const generate = async () => {
    setBusy(true)
    try { const n = await api.generateAlerts(clubId); notify.success(n ? `${n} novo(s) alerta(s).` : 'Nenhum alerta novo.'); reload() } catch (e) { notify.error(e.message) } finally { setBusy(false) }
  }

  return (
    <div className="space-y-5 fade-in">
      <PageHeader eyebrow="Sistema de alertas" title="Alertas" subtitle="Gerados automaticamente a partir de carga, sono, questionários, exames, nutrição e fisioterapia. Cada profissional recebe apenas os do seu departamento. O n8n envia os críticos por WhatsApp/e-mail."
        actions={<button className="btn-secondary" onClick={generate} disabled={busy}><RefreshCw size={15} className={busy ? 'animate-spin' : ''} /> Verificar agora</button>} />
      <div className="flex flex-wrap gap-3 items-center justify-between">
        <Tabs value={tab} onChange={setTab} tabs={[{ key: 'abertos', label: 'Abertos' }, { key: 'resolvidos', label: 'Resolvidos' }]} />
        <div className="chip-row">
          <button className={`chip ${!mod ? 'on' : ''}`} onClick={() => setMod('')}>Todos</button>
          {modules.map((m) => <button key={m} className={`chip ${mod === m ? 'on' : ''}`} onClick={() => setMod(m)}>{MODULES[m] || m}</button>)}
        </div>
      </div>
      <Card pad>
        {loading ? <PageLoader /> : error ? <Empty title="Erro" text={error.message} /> : list.length ? list.map((a) => (
          <div key={a.id} className="alert-row items-start">
            <span className="sev self-stretch" style={{ background: SEV[a.severity] }} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <StatusPill small level={a.severity === 'vermelho' ? 'vermelho' : 'amarelo'} label={a.severity === 'vermelho' ? 'Crítico' : 'Atenção'} />
                <b>{a.title}</b>
                <span className="text-xs text-gray-500">{MODULES[a.module] || a.module} · {new Date(a.created_at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</span>
              </div>
              <p className="mt-1">{a.message}</p>
              {a.notified_at && <p className="text-[11px] text-gray-500 mt-1">Notificado via n8n em {new Date(a.notified_at).toLocaleString('pt-BR')}</p>}
            </div>
            <div className="flex gap-2 shrink-0">
              {a.player_id && byId[a.player_id] && <Link to={`/atletas/${a.player_id}`} className="btn-ghost text-xs">Ficha</Link>}
              {tab === 'abertos' && <button className="btn-secondary text-xs" onClick={() => resolve(a)}><CheckCheck size={14} /> Resolver</button>}
            </div>
          </div>
        )) : <Empty icon={BellRing} title={tab === 'abertos' ? 'Nenhum alerta aberto' : 'Nenhum alerta resolvido'} />}
      </Card>
    </div>
  )
}
