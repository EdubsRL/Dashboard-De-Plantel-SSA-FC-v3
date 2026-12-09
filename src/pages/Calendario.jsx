import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Plus, MapPin, Clock, Pencil, Trophy, CalendarDays } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { usePlantels } from '../context/PlantelsContext'
import { api } from '../services/data'
import { localISO } from '../lib/analytics'
import { PageHeader, Card, Empty, Badge, Modal, Tabs, useAsync } from '../components/ui'
import GamesView from './calendario/GamesView'
import { EventForm, EVENT_TYPES } from '../components/forms'
import PageLoader from '../components/feedback/PageLoader'

const TYPE_COLOR = { treino: '#e76624', jogo: '#338ced', recuperacao: '#00a888', viagem: '#9c9c9c', avaliacao: '#9c9c9c', consulta: '#9c9c9c', fisioterapia: '#9c9c9c', reuniao: '#9c9c9c', folga: '#474747', concentracao: '#9c9c9c', competicao: '#338ced' }
const WEEK = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']

function startOfWeek(d) { const x = new Date(d); const day = (x.getDay() + 6) % 7; x.setDate(x.getDate() - day); x.setHours(0, 0, 0, 0); return x }

export default function Calendario() {
  const { clubId, can } = useAuth()
  const { selectedPlantel } = usePlantels()
  const [anchor, setAnchor] = useState(() => new Date())
  const [creating, setCreating] = useState(null)
  const [open, setOpen] = useState(null)
  const [typeFilter, setTypeFilter] = useState('')
  const [view, setView] = useState('mes')
  const [editing, setEditing] = useState(null)
  const [gamesKey, setGamesKey] = useState(0)
  const refresh = () => { reload(); setGamesKey((k) => k + 1) }

  const monthStart = new Date(anchor.getFullYear(), anchor.getMonth(), 1)
  const gridStart = startOfWeek(monthStart)
  const days = Array.from({ length: 42 }, (_, i) => new Date(gridStart.getTime() + i * 864e5))
  const { data, loading, reload } = useAsync(() => api.events(clubId, { from: days[0].toISOString(), to: days[41].toISOString() }), [clubId, anchor.getMonth(), anchor.getFullYear()])

  const byDay = useMemo(() => {
    const m = {}
    for (const e of data || []) {
      if (e.plantel_id && selectedPlantel && e.plantel_id !== selectedPlantel.id) continue
      if (typeFilter && e.type !== typeFilter) continue
      ;(m[localISO(new Date(e.starts_at))] ||= []).push(e)
    }
    return m
  }, [data, selectedPlantel, typeFilter])
  const today = localISO()
  const canCreate = ['gestao', 'performance', 'saude', 'nutricao'].some((m) => can(m, true))

  return (
    <div className="space-y-5 fade-in">
      <PageHeader eyebrow="Calendário central" title="Calendário" subtitle="Treinos, jogos, viagens, concentração, avaliações, consultas e reuniões. Cada profissional vê o que interessa à sua função; atletas veem só o que estiver marcado como visível."
        actions={canCreate && <><button className="btn-secondary" onClick={() => setCreating({ preset: { type: 'jogo', start: '15:30', end: '17:30' } })}><Trophy size={15} /> Novo jogo</button><button className="btn-primary" onClick={() => setCreating(today)}><Plus size={16} /> Novo evento</button></>} />
      <Tabs value={view} onChange={setView} tabs={[{ key: 'mes', label: 'Mês', icon: CalendarDays }, { key: 'jogos', label: 'Jogos & competições', icon: Trophy }]} />
      {view === 'jogos' && <GamesView key={gamesKey} clubId={clubId} canWrite={canCreate} onEdit={setEditing} onNewGame={() => setCreating({ preset: { type: 'jogo', start: '15:30', end: '17:30' } })} onGoToMonth={(d) => { setAnchor(d); setView('mes') }} onChanged={reload} />}
      {view === 'mes' && <>
      <Card pad={false}>
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 border-b border-graphite-800">
          <div className="flex items-center gap-2">
            <button className="icon-btn" aria-label="Mês anterior" onClick={() => setAnchor(new Date(anchor.getFullYear(), anchor.getMonth() - 1, 1))}><ChevronLeft size={18} /></button>
            <h3 className="text-lg font-bold capitalize w-48 text-center">{monthStart.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })}</h3>
            <button className="icon-btn" aria-label="Próximo mês" onClick={() => setAnchor(new Date(anchor.getFullYear(), anchor.getMonth() + 1, 1))}><ChevronRight size={18} /></button>
            <button className="btn-ghost text-xs" onClick={() => setAnchor(new Date())}>Hoje</button>
          </div>
          <select className="sq-input" style={{ width: 200 }} value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
            <option value="">Todos os tipos</option>{Object.entries(EVENT_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </div>
        {loading ? <div className="p-4"><PageLoader /></div> : (
          <div className="overflow-x-auto">
            <div className="grid grid-cols-7 min-w-[760px]">
              {WEEK.map((w) => <div key={w} className="px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-gray-500 border-b border-graphite-800">{w}</div>)}
              {days.map((d) => {
                const k = localISO(d); const evs = byDay[k] || []; const inMonth = d.getMonth() === monthStart.getMonth()
                return (
                  <div key={k} className={`min-h-[112px] p-1.5 border-b border-r border-graphite-800 ${inMonth ? '' : 'opacity-40'} ${k === today ? 'bg-[rgba(255,90,0,.06)]' : ''}`}
                    onDoubleClick={() => canCreate && setCreating(k)}>
                    <div className={`text-xs font-bold mb-1 px-1 ${k === today ? 'text-pitch-400' : 'text-gray-400'}`}>{d.getDate()}</div>
                    <div className="space-y-1">
                      {evs.slice(0, 3).map((e) => (
                        <button key={e.id} onClick={() => setOpen(e)} className="w-full text-left rounded-md px-1.5 py-1 text-[11px] leading-tight bg-graphite-850 border border-graphite-800 hover:border-graphite-700 truncate" style={{ boxShadow: `inset 3px 0 0 ${TYPE_COLOR[e.type] || '#9c9c9c'}` }}>
                          <span className="text-gray-500 mr-1">{new Date(e.starts_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span>{e.title}
                        </button>
                      ))}
                      {evs.length > 3 && <p className="text-[10px] text-gray-500 px-1">+{evs.length - 3} evento(s)</p>}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}
        <div className="legend p-4"><span><i style={{ background: TYPE_COLOR.treino }} />Treino</span><span><i style={{ background: TYPE_COLOR.jogo }} />Jogo/competição</span><span><i style={{ background: TYPE_COLOR.recuperacao }} />Recuperação</span><span><i style={{ background: '#9c9c9c' }} />Outros</span></div>
      </Card>

      </>}
      {creating && <EventForm clubId={clubId} plantelId={creating.preset?.type === 'jogo' ? null : selectedPlantel?.id} date={typeof creating === 'string' ? creating : undefined} preset={creating.preset} onClose={() => setCreating(null)} onSaved={refresh} />}
      {editing && <EventForm initial={editing} onClose={() => setEditing(null)} onSaved={() => { setOpen(null); refresh() }} />}
      {open && (
        <Modal title={open.title} onClose={() => setOpen(null)} footer={canCreate && <button className="btn-secondary" onClick={() => { setEditing(open); setOpen(null) }}><Pencil size={14} /> Editar</button>}>
          <div className="space-y-3 text-sm">
            <div className="flex flex-wrap gap-2"><Badge tone="accent">{EVENT_TYPES[open.type]}</Badge>{open.details?.competicao && <Badge>{open.details.competicao}{open.details.rodada ? ` · R${open.details.rodada}` : ''}</Badge>}{open.details?.mando && <Badge>{open.details.mando}</Badge>}{open.cycle && <Badge>{open.cycle}</Badge>}{!open.visible_to_athletes && <Badge tone="warn">Só staff</Badge>}</div>
            <p className="flex items-center gap-2 text-gray-300"><Clock size={15} /> {new Date(open.starts_at).toLocaleString('pt-BR', { dateStyle: 'full', timeStyle: 'short' })}</p>
            <p className="flex items-center gap-2 text-gray-300"><MapPin size={15} /> {open.location || <span className="text-gray-500">Local a definir</span>}</p>
            {open.objective && <p><span className="text-gray-500">Objetivo:</span> {open.objective}</p>}
            {open.content && <p><span className="text-gray-500">Conteúdo:</span> {open.content}</p>}
            {open.planned_duration_min && <p><span className="text-gray-500">Planejado:</span> {open.planned_duration_min} min · PSE {open.planned_rpe}</p>}
            {open.details && Object.keys(open.details).length > 0 && (
              <div className="rounded-xl border border-graphite-800 p-3 space-y-1">
                {open.details.hotel && <p><span className="text-gray-500">Hotel:</span> {open.details.hotel}</p>}
                {open.details.transporte && <p><span className="text-gray-500">Transporte:</span> {open.details.transporte}</p>}
                {open.details.nutricao && <p><span className="text-gray-500">Nutrição:</span> {open.details.nutricao}</p>}
                {open.details.checklist?.length > 0 && <ul className="list-disc list-inside text-gray-300">{open.details.checklist.map((c) => <li key={c}>{c}</li>)}</ul>}
              </div>
            )}
          </div>
        </Modal>
      )}
      {view === 'mes' && !loading && !Object.keys(byDay).length && <Empty title="Nenhum evento neste mês" />}
    </div>
  )
}
