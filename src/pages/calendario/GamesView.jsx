import { useMemo, useState } from 'react'
import { Download, Pencil, MapPin, Plus, CalendarDays, Check } from 'lucide-react'
import { api } from '../../services/data'
import { notify } from '../../lib/notify'
import { Card, Kpi, Empty, Badge, useAsync } from '../../components/ui'
import { useBaianao, SSA } from '../scouting/Baianao2027'
import PageLoader from '../../components/feedback/PageLoader'

const BAIANAO = 'Baianão 2027'
// "2027-01-09 15:30" (horário de Brasília) → Date
const brt = (s) => new Date(`${s.replace(' ', 'T')}:00-03:00`)
const fmt = (d) => d.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' })
const time = (d) => d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })

/** Jogos do clube + calendário oficial do Baianão 2027 (datas da planilha). */
export default function GamesView({ clubId, canWrite, onEdit, onNewGame, onGoToMonth, onChanged }) {
  const d = useBaianao()
  const { data: events, loading, reload } = useAsync(
    () => api.events(clubId, { from: new Date(Date.now() - 7 * 864e5).toISOString(), to: new Date(Date.now() + 400 * 864e5).toISOString() }),
    [clubId],
  )
  const [busy, setBusy] = useState(false)
  const [round, setRound] = useState('ssa')

  const games = useMemo(() => (events || []).filter((e) => e.type === 'jogo' || e.type === 'competicao'), [events])
  const byRef = useMemo(() => Object.fromEntries(games.filter((g) => g.details?.ref).map((g) => [String(g.details.ref), g])), [games])

  if (!d || loading) return <PageLoader />

  const ssaGames = d.calendario.filter((g) => g.mandante === SSA || g.visitante === SSA)
  const missing = ssaGames.filter((g) => !byRef[g.event_id])
  const rounds = [...new Set(d.calendario.map((g) => g.rodada))]
  const shown = round === 'ssa' ? ssaGames : round === 'todas' ? d.calendario : d.calendario.filter((g) => g.rodada === Number(round))
  const upcoming = games.filter((g) => g.starts_at >= new Date().toISOString())
  const next = upcoming[0]

  const importAll = async () => {
    setBusy(true)
    let n = 0
    try {
      for (const g of missing) {
        const home = g.mandante === SSA
        const start = brt(g.data_hora_brt)
        await api.insert('events', {
          club_id: clubId, plantel_id: null, type: 'jogo',
          title: `${g.mandante} x ${g.visitante}`, opponent: home ? g.visitante : g.mandante,
          starts_at: start.toISOString(), ends_at: new Date(start.getTime() + 2 * 3600e3).toISOString(),
          location: null, planned_duration_min: 90, planned_rpe: 8, visible_to_athletes: true,
          details: { competicao: BAIANAO, rodada: g.rodada, mando: home ? 'Casa' : 'Fora', ref: g.event_id, fonte: 'Calendário Baianão 2027 (planilha do clube)' },
        })
        n++
      }
      notify.success(`${n} jogo(s) do Baianão 2027 adicionados à agenda. Informe o local de cada um.`)
      reload(); onChanged?.()
    } catch (e) { notify.error(`${n} adicionado(s) antes do erro: ${e.message}`) } finally { setBusy(false) }
  }

  return (
    <div className="space-y-4">
      <div className="grid-kpi">
        <Kpi label="Próximo jogo" value={next ? next.title : '—'} hint={next ? `${fmt(new Date(next.starts_at))} · ${time(new Date(next.starts_at))}` : 'Nenhum jogo agendado'} icon={CalendarDays} />
        <Kpi label="Jogos agendados" value={upcoming.length} hint="Todas as competições" />
        <Kpi label="Baianão 2027 na agenda" value={`${ssaGames.length - missing.length}/${ssaGames.length}`} hint="Fase de classificação" />
        <Kpi label="Sem local definido" value={upcoming.filter((g) => !g.location).length} hint="Clique em editar para informar" />
      </div>

      <div className="grid-main">
        <Card title="Calendário oficial — Baianão 2027" subtitle="Fase de classificação · 9 rodadas · 9/jan a 21/fev · horários de Brasília" pad={false}
          action={canWrite && missing.length > 0 && <button className="btn-primary text-xs" disabled={busy} onClick={importAll}><Download size={14} /> {busy ? 'Importando...' : `Adicionar os ${missing.length} jogos do SSA à agenda`}</button>}>
          <div className="flex flex-wrap gap-1.5 p-3 border-b border-graphite-800">
            <button className={`chip ${round === 'ssa' ? 'on' : ''}`} onClick={() => setRound('ssa')}>Jogos do SSA</button>
            <button className={`chip ${round === 'todas' ? 'on' : ''}`} onClick={() => setRound('todas')}>Todas as rodadas</button>
            {rounds.map((r) => <button key={r} className={`chip ${String(round) === String(r) ? 'on' : ''}`} onClick={() => setRound(String(r))}>R{r}</button>)}
          </div>
          <div className="table-scroll" style={{ maxHeight: 560 }}>
            <table className="sq-table">
              <thead><tr><th>Rod.</th><th>Data</th><th>Jogo</th><th>Local</th><th>Agenda</th></tr></thead>
              <tbody>{shown.map((g) => {
                const isSSA = g.mandante === SSA || g.visitante === SSA
                const ev = byRef[g.event_id]
                const dt = brt(g.data_hora_brt)
                return (
                  <tr key={g.event_id} className={isSSA ? 'bg-[rgba(255,90,0,.06)]' : ''}>
                    <td className="text-gray-400">R{g.rodada}</td>
                    <td className="whitespace-nowrap text-xs"><button className="hover:text-pitch-300" onClick={() => onGoToMonth(dt)}>{fmt(dt)}</button><span className="block text-gray-500">{time(dt)}</span></td>
                    <td className={isSSA ? 'font-semibold text-gray-100' : ''}>{g.mandante} <span className="text-gray-500">x</span> {g.visitante}</td>
                    <td className="text-xs">{ev ? (ev.location ? <span className="inline-flex items-center gap-1 text-gray-300"><MapPin size={12} />{ev.location}</span> : <span className="text-[#fbd27a]">A definir</span>) : <span className="text-gray-600">—</span>}</td>
                    <td>{isSSA && (ev
                      ? <div className="flex items-center gap-1.5"><Badge tone="ok"><Check size={11} /> Na agenda</Badge>{canWrite && <button className="icon-btn" title="Editar data, horário e local" onClick={() => onEdit(ev)}><Pencil size={14} /></button>}</div>
                      : <span className="text-xs text-gray-500">Não importado</span>)}</td>
                  </tr>
                )
              })}</tbody>
            </table>
          </div>
        </Card>

        <Card title="Próximos jogos do clube" subtitle="Inclui amistosos, copas e outras competições adicionadas" action={canWrite && <button className="btn-secondary text-xs whitespace-nowrap" onClick={onNewGame}><Plus size={14} /> Novo jogo</button>}>
          {upcoming.length ? upcoming.slice(0, 14).map((g) => {
            const dt = new Date(g.starts_at)
            return (
              <div key={g.id} className="list-row">
                <div className="text-center w-12 shrink-0"><b className="block text-lg leading-none">{dt.getDate()}</b><small className="text-[10px] uppercase text-gray-500">{dt.toLocaleDateString('pt-BR', { month: 'short' })}</small></div>
                <div className="grow">
                  <b>{g.title}</b>
                  <small>{time(dt)} · {g.details?.competicao || 'Jogo'}{g.details?.rodada ? ` · R${g.details.rodada}` : ''}{g.details?.mando ? ` · ${g.details.mando}` : ''}</small>
                  <small className={g.location ? '' : 'text-[#fbd27a]'}>{g.location || 'Local a definir'}</small>
                </div>
                {canWrite && <button className="icon-btn" title="Editar" onClick={() => onEdit(g)}><Pencil size={14} /></button>}
              </div>
            )
          }) : <Empty title="Nenhum jogo agendado" text="Adicione os jogos do Baianão ou crie um novo jogo." />}
        </Card>
      </div>
    </div>
  )
}
