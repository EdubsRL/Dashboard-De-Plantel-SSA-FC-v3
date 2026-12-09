import { useMemo, useState } from 'react'
import {
  Search, Plus, GitCompareArrows, Database, Upload, RefreshCw, Target, FileText, X, ExternalLink, Trophy,
} from 'lucide-react'
import Baianao2027 from './scouting/Baianao2027'
import { ResponsiveContainer, RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis, Radar, Legend, Tooltip } from 'recharts'
import { useAuth } from '../context/AuthContext'
import { useSquad } from '../hooks/useSquad'
import { api } from '../services/data'
import { notify } from '../lib/notify'
import { per90, percentile, ageFrom, todayISO } from '../lib/analytics'
import { POSITIONS } from '../constants/positions'
import { PageHeader, Card, Kpi, Tabs, Empty, Badge, Modal, Field, Scale, Meter, useAsync, PlayerAvatar, SERIES, CHART } from '../components/ui'
import PageLoader from '../components/feedback/PageLoader'

/* Modelo de avaliação do clube — o mesmo nos relatórios de observação.
   Pilares (1–5) + fundamentos. Mantém a comparação "alvo × nosso elenco". */
export const SCOUT_MODEL = [
  ['tecnico', 'Técnico'], ['tatico', 'Tático'], ['fisico', 'Físico'], ['mental', 'Mental'],
  ['velocidade', 'Velocidade'], ['primeiro_toque', 'Primeiro toque'], ['tomada_de_decisao', 'Tomada de decisão'], ['jogo_aereo', 'Jogo aéreo'],
]
// Fundamentos da avaliação técnica interna → eixos do modelo de scouting
const INTERNAL_TO_MODEL = { tecnico: ['passe', 'dominio', 'drible'], tatico: ['marcacao', 'visao_de_jogo'], tomada_de_decisao: ['tomada_de_decisao'], primeiro_toque: ['dominio'], jogo_aereo: ['cabeceio'] }

const PIPE = { observar: 'Observar', monitorar: 'Monitorar', avaliar_presencial: 'Avaliar presencialmente', negociar: 'Negociar', contratado: 'Contratado', descartado: 'Descartado' }
const TIERS = ['C', 'D', 'Estadual', 'Base', 'B', 'A', 'Outro']
const REC = { contratar: ['ok', 'Contratar'], monitorar: ['warn', 'Monitorar'], descartar: ['danger', 'Descartar'] }

// Métricas por posição para percentis (comparar só com a mesma posição)
const METRICS = [
  ['goals', 'Gols/90'], ['assists', 'Assist./90'], ['chutes', 'Finalizações/90'], ['passes_chave', 'Passes-chave/90'],
  ['dribles', 'Dribles/90'], ['desarmes', 'Desarmes/90'], ['interceptacoes', 'Intercept./90'], ['duelos_aereos_ganhos', 'Aéreos ganhos/90'],
]

function enrich(list) {
  const rows = list.map((sp) => {
    const st = (sp.scout_stats || []).sort((a, b) => (a.season < b.season ? 1 : -1))[0]
    const mins = st?.minutes || 0
    const raw = { goals: st?.goals, assists: st?.assists, ...(st?.extra || {}) }
    const p90 = Object.fromEntries(METRICS.map(([k]) => [k, raw[k] != null ? per90(raw[k], mins) : null]))
    const reps = (sp.scout_reports || []).sort((a, b) => (a.observed_on < b.observed_on ? 1 : -1))
    const last = reps[0]
    const ratings = last?.ratings || null
    const modelScore = ratings ? Math.round((Object.values(ratings).reduce((a, b) => a + b, 0) / Object.values(ratings).length) * 20) : null
    return { ...sp, st, mins, p90, reps, last, ratings, modelScore, age: ageFrom(sp.birth_date) }
  })
  // percentis dentro da mesma posição e com mínimo de 450 minutos
  const byPos = {}
  rows.forEach((r) => (byPos[r.position] ||= []).push(r))
  rows.forEach((r) => {
    const pop = byPos[r.position].filter((x) => x.mins >= 450)
    r.pct = Object.fromEntries(METRICS.map(([k]) => [k, r.mins >= 450 ? percentile(r.p90[k], pop.map((x) => x.p90[k])) : null]))
    r.sample = pop.length
  })
  return rows
}

export default function Scouting() {
  const { clubId, can } = useAuth()
  const squad = useSquad(['evaluations'])
  const { data, loading, error, reload } = useAsync(() => api.scoutPlayers(clubId), [clubId])
  const [tab, setTab] = useState('descoberta')
  const [q, setQ] = useState('')
  const [f, setF] = useState({ pos: '', tier: '', uf: '', maxAge: 30, pipe: '', needOnly: false })
  const [compare, setCompare] = useState([])
  const [open, setOpen] = useState(null)
  const [modal, setModal] = useState(null)
  const write = can('scouting', true)

  const rows = useMemo(() => enrich(data || []), [data])
  const ufs = [...new Set(rows.map((r) => r.state).filter(Boolean))].sort()

  // Necessidades do elenco: posições com menos de 2 atletas (primária + secundária) ou nota média baixa
  const needs = useMemo(() => {
    const count = Object.fromEntries(POSITIONS.map((p) => [p, 0]))
    squad.players.forEach((p) => { count[p.primary_position] = (count[p.primary_position] || 0) + 1; (p.secondary_positions || []).forEach((s) => { count[s] = (count[s] || 0) + 0.5 }) })
    return POSITIONS.filter((p) => count[p] < 2).map((p) => ({ pos: p, count: count[p] }))
  }, [squad.players])

  // Média do NOSSO elenco por posição, no mesmo modelo (a partir da avaliação técnica interna)
  const squadModel = useMemo(() => {
    const out = {}
    const evals = {}
    ;(squad.evaluations || []).forEach((e) => { if (!evals[e.player_id] || e.evaluated_on > evals[e.player_id].evaluated_on) evals[e.player_id] = e })
    for (const p of squad.players) {
      const e = evals[p.id]; if (!e) continue
      const pos = p.primary_position
      out[pos] ||= { n: 0, sums: {} }
      out[pos].n++
      for (const [axis, keys] of Object.entries(INTERNAL_TO_MODEL)) {
        const vals = keys.map((k) => e.fundamentals?.[k]).filter((v) => v != null)
        if (vals.length) out[pos].sums[axis] = (out[pos].sums[axis] || 0) + vals.reduce((a, b) => a + b, 0) / vals.length
      }
    }
    return Object.fromEntries(Object.entries(out).map(([pos, v]) => [pos, Object.fromEntries(Object.entries(v.sums).map(([k, s]) => [k, Math.round((s / v.n) * 10) / 10]))]))
  }, [squad.players, squad.evaluations])

  const filtered = rows.filter((r) =>
    (!q || r.name.toLowerCase().includes(q.toLowerCase()) || (r.current_club || '').toLowerCase().includes(q.toLowerCase())) &&
    (!f.pos || r.position === f.pos) && (!f.tier || r.tier === f.tier) && (!f.uf || r.state === f.uf) &&
    (!f.pipe || r.pipeline === f.pipe) && (r.age == null || r.age <= f.maxAge) &&
    (!f.needOnly || needs.some((n) => n.pos === r.position)))

  const toggleCompare = (r) => setCompare((c) => (c.some((x) => x.id === r.id) ? c.filter((x) => x.id !== r.id) : c.length < 3 ? [...c, r] : c))

  const setPipeline = async (r, pipeline) => {
    try { await api.update('scout_players', r.id, { pipeline }); notify.success(`${r.name} → ${PIPE[pipeline]}`); reload() } catch (e) { notify.error(e.message) }
  }

  if (loading) return <PageLoader />
  if (error) return <Empty title="Erro ao carregar scouting" text={error.message} />

  const kpis = { total: rows.length, reports: rows.reduce((a, r) => a + r.reps.length, 0), contratar: rows.filter((r) => r.last?.recommendation === 'contratar').length, negociar: rows.filter((r) => r.pipeline === 'negociar').length }

  return (
    <div className="space-y-5 fade-in">
      <PageHeader eyebrow="Mercado · séries inferiores" title="Scouting" subtitle="Alvos de Série C, Série D, estaduais e base, avaliados no mesmo modelo usado para o nosso elenco. Percentis por posição (mínimo de 450 minutos)."
        actions={write && <><button className="btn-secondary" onClick={() => setModal('import')}><Upload size={15} /> Importar planilha</button><button className="btn-primary" onClick={() => setModal('new')}><Plus size={16} /> Novo alvo</button></>} />

      <div className="grid-kpi">
        <Kpi label="Alvos monitorados" value={kpis.total} icon={Target} />
        <Kpi label="Relatórios de observação" value={kpis.reports} icon={FileText} />
        <Kpi label="Recomendados (contratar)" value={kpis.contratar} tone="#0aac23" />
        <Kpi label="Em negociação" value={kpis.negociar} />
      </div>

      {needs.length > 0 && (
        <div className="sq-card p-4 flex flex-wrap items-center gap-3">
          <span className="text-sm font-semibold">Carências do elenco ({squad.plantel?.name}):</span>
          {needs.map((n) => <button key={n.pos} className={`chip ${f.pos === n.pos ? 'on' : ''}`} onClick={() => { setF((s) => ({ ...s, pos: s.pos === n.pos ? '' : n.pos })); setTab('descoberta') }}>{n.pos} · {n.count} atleta(s)</button>)}
          <label className="flex items-center gap-2 text-xs text-gray-400 ml-auto"><input type="checkbox" checked={f.needOnly} onChange={(e) => setF((s) => ({ ...s, needOnly: e.target.checked }))} /> Mostrar só posições carentes</label>
        </div>
      )}

      <Tabs value={tab} onChange={setTab} tabs={[
        { key: 'descoberta', label: 'Descoberta', icon: Search, count: filtered.length },
        { key: 'pipeline', label: 'Pipeline', icon: Target },
        { key: 'comparar', label: 'Comparador', icon: GitCompareArrows, count: compare.length || null },
        { key: 'baiano', label: 'Baianão 2027', icon: Trophy },
        { key: 'fontes', label: 'Fontes de dados', icon: Database },
      ]} />

      {tab === 'descoberta' && (
        <Card pad={false}>
          <div className="flex flex-wrap gap-2 p-4 border-b border-graphite-800">
            <div className="relative flex-1 min-w-[200px]"><Search size={15} className="absolute left-3 top-3 text-gray-500" /><input className="sq-input" style={{ paddingLeft: 34 }} placeholder="Buscar atleta ou clube..." value={q} onChange={(e) => setQ(e.target.value)} /></div>
            <select className="sq-input" style={{ width: 170 }} value={f.pos} onChange={(e) => setF((s) => ({ ...s, pos: e.target.value }))}><option value="">Todas as posições</option>{POSITIONS.map((p) => <option key={p}>{p}</option>)}</select>
            <select className="sq-input" style={{ width: 150 }} value={f.tier} onChange={(e) => setF((s) => ({ ...s, tier: e.target.value }))}><option value="">Todas as séries</option>{TIERS.map((t) => <option key={t} value={t}>{['A', 'B', 'C', 'D'].includes(t) ? `Série ${t}` : t}</option>)}</select>
            <select className="sq-input" style={{ width: 100 }} value={f.uf} onChange={(e) => setF((s) => ({ ...s, uf: e.target.value }))}><option value="">UF</option>{ufs.map((u) => <option key={u}>{u}</option>)}</select>
            <select className="sq-input" style={{ width: 170 }} value={f.pipe} onChange={(e) => setF((s) => ({ ...s, pipe: e.target.value }))}><option value="">Todo o pipeline</option>{Object.entries(PIPE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            <label className="flex items-center gap-2 text-xs text-gray-400">Idade máx. <input className="sq-input" style={{ width: 64 }} type="number" value={f.maxAge} onChange={(e) => setF((s) => ({ ...s, maxAge: Number(e.target.value) || 40 }))} /></label>
          </div>
          <div className="table-scroll" style={{ maxHeight: 620 }}>
            <table className="sq-table">
              <thead><tr><th>Atleta</th><th>Pos.</th><th className="num">Idade</th><th>Clube · competição</th><th className="num">Min</th><th className="num">G/90</th><th className="num">A/90</th><th className="num">Desarmes/90</th><th>Modelo</th><th>Recomendação</th><th>Pipeline</th><th /></tr></thead>
              <tbody>{filtered.map((r) => (
                <tr key={r.id} className="cursor-pointer" onClick={() => setOpen(r)}>
                  <td><div className="flex items-center gap-2"><PlayerAvatar name={r.name} size={26} /><div><b className="text-gray-100 text-[13px]">{r.name}</b><small className="block text-[11px] text-gray-500">{r.state || '—'} · {r.foot || '—'}</small></div></div></td>
                  <td className="text-xs">{r.position}</td><td className="num">{r.age ?? '—'}</td>
                  <td className="text-xs"><span className="text-gray-200">{r.current_club}</span><span className="block text-gray-500">{r.competition}</span></td>
                  <td className="num">{r.mins || '—'}</td>
                  <td className="num">{r.p90.goals?.toFixed(2) ?? '—'}</td><td className="num">{r.p90.assists?.toFixed(2) ?? '—'}</td><td className="num">{r.p90.desarmes?.toFixed(2) ?? '—'}</td>
                  <td style={{ minWidth: 110 }}>{r.modelScore != null ? <div className="flex items-center gap-2"><div className="flex-1"><Meter value={r.modelScore} color={SERIES[0]} /></div><span className="text-xs tabular-nums">{r.modelScore}</span></div> : <span className="text-xs text-gray-600">Sem relatório</span>}</td>
                  <td>{r.last?.recommendation ? <Badge tone={REC[r.last.recommendation][0]}>{REC[r.last.recommendation][1]}</Badge> : '—'}</td>
                  <td className="text-xs text-gray-400">{PIPE[r.pipeline]}</td>
                  <td><button className={`icon-btn ${compare.some((x) => x.id === r.id) ? 'text-pitch-400' : ''}`} title="Comparar" onClick={(e) => { e.stopPropagation(); toggleCompare(r) }}><GitCompareArrows size={16} /></button></td>
                </tr>
              ))}</tbody>
            </table>
            {!filtered.length && <Empty title="Nenhum alvo com esses filtros" />}
          </div>
          <p className="text-[11px] text-gray-500 p-3">"Modelo" = média do último relatório de observação (escala 0–100). Estatísticas por 90 minutos; dados de séries inferiores costumam ter cobertura parcial — confira a fonte de cada registro.</p>
        </Card>
      )}

      {tab === 'pipeline' && (
        <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(210px,1fr))' }}>
          {Object.entries(PIPE).map(([k, label]) => {
            const items = rows.filter((r) => r.pipeline === k)
            return (
              <div key={k} className="sq-card p-3 min-h-[160px]">
                <div className="flex items-center justify-between mb-2"><b className="text-sm">{label}</b><span className="tab-count">{items.length}</span></div>
                <div className="space-y-2">{items.map((r) => (
                  <button key={r.id} onClick={() => setOpen(r)} className="w-full text-left rounded-lg border border-graphite-800 bg-graphite-950 p-2.5 hover:border-graphite-700">
                    <b className="block text-[13px]">{r.name}</b><small className="text-[11px] text-gray-500">{r.position} · {r.age} anos · {r.competition}</small>
                    {r.modelScore != null && <div className="mt-1.5"><Meter value={r.modelScore} color={SERIES[0]} /></div>}
                  </button>
                ))}</div>
              </div>
            )
          })}
        </div>
      )}

      {tab === 'comparar' && <ComparePanel compare={compare} onRemove={toggleCompare} squadModel={squadModel} />}

      {tab === 'baiano' && <Baianao2027 clubId={clubId} write={write} targets={data || []} onAdded={reload} />}

      {tab === 'fontes' && <SourcesPanel clubId={clubId} write={write} onImport={() => setModal('import')} />}

      {open && <TargetDrawer r={open} squadModel={squadModel} write={write} onClose={() => setOpen(null)} onPipeline={(p) => setPipeline(open, p)} onReport={() => setModal({ report: open })} onCompare={() => toggleCompare(open)} comparing={compare.some((x) => x.id === open.id)} />}
      {modal === 'new' && <NewTargetModal clubId={clubId} onClose={() => setModal(null)} onSaved={reload} />}
      {modal === 'import' && <ImportModal clubId={clubId} onClose={() => setModal(null)} onSaved={reload} />}
      {modal?.report && <ReportModal target={modal.report} onClose={() => setModal(null)} onSaved={() => { setOpen(null); reload() }} />}
    </div>
  )
}

function modelRadarData(ratings, squadAvg) {
  return SCOUT_MODEL.map(([k, l]) => ({ eixo: l, alvo: ratings?.[k] ?? 0, elenco: squadAvg?.[k] ?? null }))
}

function TargetDrawer({ r, squadModel, write, onClose, onPipeline, onReport, onCompare, comparing }) {
  const avg = squadModel[r.position]
  return (
    <Modal title={r.name} onClose={onClose} wide footer={<>
      <button className="btn-ghost" onClick={onCompare}><GitCompareArrows size={15} /> {comparing ? 'Remover da comparação' : 'Comparar'}</button>
      {write && <button className="btn-primary" onClick={onReport}><FileText size={15} /> Relatório de observação</button>}
    </>}>
      <div className="flex flex-wrap gap-2 mb-4"><Badge tone="accent">{r.position}</Badge><Badge>{r.age} anos</Badge><Badge>{r.current_club}</Badge><Badge>{r.competition} · {r.state}</Badge>{r.height_cm && <Badge>{r.height_cm} cm</Badge>}<Badge>Fonte: {r.st?.source || r.source}</Badge></div>
      <div className="grid-2">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-gray-500 mb-2">Modelo do clube · alvo × nosso elenco ({r.position})</p>
          {r.ratings ? (
            <div style={{ height: 270 }}>
              <ResponsiveContainer><RadarChart data={modelRadarData(r.ratings, avg)} outerRadius="72%">
                <PolarGrid stroke="#2a2a2a" /><PolarAngleAxis dataKey="eixo" tick={{ fill: '#9c9c9c', fontSize: 10 }} /><PolarRadiusAxis domain={[0, 5]} tick={false} axisLine={false} />
                <Radar name={r.name.split(' ')[0]} dataKey="alvo" stroke={SERIES[0]} fill={SERIES[0]} fillOpacity={0.25} strokeWidth={2} />
                {avg && <Radar name="Média do elenco" dataKey="elenco" stroke={SERIES[1]} fill={SERIES[1]} fillOpacity={0.12} strokeWidth={2} />}
                <Legend wrapperStyle={{ fontSize: 12 }} /><Tooltip contentStyle={CHART.tooltip} />
              </RadarChart></ResponsiveContainer>
            </div>
          ) : <Empty title="Sem relatório de observação" text="Crie um relatório para comparar com o elenco." />}
          {r.ratings && !avg && <p className="text-[11px] text-gray-500">Sem avaliações técnicas internas nesta posição para comparar.</p>}
        </div>
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-gray-500 mb-2">Percentil na posição · {r.st?.season} · {r.mins} min · amostra {r.sample}</p>
          {METRICS.map(([k, l]) => (
            <div key={k} className="flex items-center gap-3 py-1">
              <span className="w-32 text-xs text-gray-300">{l}</span>
              <div className="flex-1"><Meter value={r.pct?.[k] ?? 0} color={SERIES[1]} /></div>
              <span className="w-24 text-right text-xs tabular-nums text-gray-400">{r.p90[k]?.toFixed(2) ?? '—'} · {r.pct?.[k] != null ? `${r.pct[k]}º` : '—'}</span>
            </div>
          ))}
          {r.mins < 450 && <p className="text-[11px] text-[#fbd27a] mt-2">Menos de 450 minutos: percentil não calculado (amostra pequena).</p>}
        </div>
      </div>
      {r.last && (
        <div className="mt-4 rounded-xl border border-graphite-800 p-3 text-sm space-y-1">
          <div className="flex flex-wrap items-center gap-2"><b>Último relatório</b><span className="text-xs text-gray-500">{new Date(r.last.observed_on + 'T12:00').toLocaleDateString('pt-BR')} · {r.last.match_observed} · {r.last.context}</span>{r.last.recommendation && <Badge tone={REC[r.last.recommendation][0]}>{REC[r.last.recommendation][1]}</Badge>}<Badge>Potencial {r.last.potential}</Badge></div>
          <p><span className="text-gray-500">Pontos fortes:</span> {r.last.strengths}</p>
          <p><span className="text-gray-500">A desenvolver:</span> {r.last.weaknesses}</p>
        </div>
      )}
      {write && (
        <div className="mt-4 flex flex-wrap items-center gap-2"><span className="text-xs text-gray-500">Mover para:</span>{Object.entries(PIPE).map(([k, l]) => <button key={k} className={`chip ${r.pipeline === k ? 'on' : ''}`} onClick={() => onPipeline(k)}>{l}</button>)}</div>
      )}
    </Modal>
  )
}

function ComparePanel({ compare, onRemove, squadModel }) {
  if (!compare.length) return <Card><Empty icon={GitCompareArrows} title="Selecione até 3 alvos" text="Use o ícone de comparação na lista de descoberta." /></Card>
  const data = SCOUT_MODEL.map(([k, l]) => ({ eixo: l, ...Object.fromEntries(compare.map((r, i) => [`s${i}`, r.ratings?.[k] ?? 0])) }))
  const samePos = compare.every((r) => r.position === compare[0].position)
  const avg = samePos ? squadModel[compare[0].position] : null
  if (avg) data.forEach((d, i) => { d.elenco = avg[SCOUT_MODEL[i][0]] ?? null })
  const rows = [['Idade', (r) => r.age], ['Competição', (r) => r.competition], ['Minutos', (r) => r.mins], ...METRICS.map(([k, l]) => [l, (r) => (r.p90[k] != null ? `${r.p90[k].toFixed(2)} (${r.pct?.[k] ?? '—'}º)` : '—')]), ['Nota no modelo', (r) => r.modelScore ?? '—'], ['Potencial', (r) => r.last?.potential ?? '—'], ['Recomendação', (r) => (r.last?.recommendation ? REC[r.last.recommendation][1] : '—')]]
  return (
    <div className="grid-main">
      <Card title="Comparação lado a lado" subtitle={samePos ? `Mesma posição (${compare[0].position}) — percentis comparáveis` : 'Posições diferentes: compare com cautela'} pad={false}>
        <div className="table-scroll"><table className="sq-table">
          <thead><tr><th>Indicador</th>{compare.map((r, i) => <th key={r.id}><span className="inline-flex items-center gap-1.5"><i style={{ background: SERIES[i], width: 8, height: 8, borderRadius: 2, display: 'inline-block' }} />{r.name}</span><button className="ml-1 text-gray-500" onClick={() => onRemove(r)} aria-label="Remover"><X size={12} /></button></th>)}</tr></thead>
          <tbody>{rows.map(([l, fn]) => <tr key={l}><td className="text-gray-400">{l}</td>{compare.map((r) => <td key={r.id} className="tabular-nums">{fn(r)}</td>)}</tr>)}</tbody>
        </table></div>
      </Card>
      <Card title="Modelo do clube" subtitle={avg ? 'Inclui a média do nosso elenco na posição' : 'Notas 1–5 do último relatório'}>
        <div style={{ height: 320 }}>
          <ResponsiveContainer><RadarChart data={data} outerRadius="70%">
            <PolarGrid stroke="#2a2a2a" /><PolarAngleAxis dataKey="eixo" tick={{ fill: '#9c9c9c', fontSize: 10 }} /><PolarRadiusAxis domain={[0, 5]} tick={false} axisLine={false} />
            {compare.map((r, i) => <Radar key={r.id} name={r.name.split(' ')[0]} dataKey={`s${i}`} stroke={SERIES[i]} fill={SERIES[i]} fillOpacity={0.12} strokeWidth={2} />)}
            {avg && <Radar name="Elenco" dataKey="elenco" stroke="#9c9c9c" strokeDasharray="4 4" fill="none" strokeWidth={1.5} />}
            <Legend wrapperStyle={{ fontSize: 12 }} /><Tooltip contentStyle={CHART.tooltip} />
          </RadarChart></ResponsiveContainer>
        </div>
      </Card>
    </div>
  )
}

const SOURCES = [
  { key: 'api-football', name: 'API-Football (api-sports.io)', type: 'API REST', cover: 'Fixtures, elencos e estatísticas de jogadores de competições brasileiras (confira a cobertura de Série C/D e estaduais na página oficial).', free: 'Plano grátis: 100 requisições/dia; temporadas recentes.', how: 'Edge Function "scouting-sync" com a chave guardada no servidor (nunca no navegador). n8n agenda a sincronização noturna.', url: 'https://www.api-football.com/coverage', sync: true },
  { key: 'thesportsdb', name: 'TheSportsDB', type: 'API REST', cover: 'Cadastro de times, jogadores e jogos (dados abertos colaborativos).', free: 'Chave pública "123", 30 req/min, resultados reduzidos.', how: 'Enriquecer cadastro (foto, clube, posição) de alvos já mapeados.', url: 'https://www.thesportsdb.com/docs_api_guide', sync: true },
  { key: 'cbf', name: 'Súmulas e documentos públicos da CBF', type: 'Documentos públicos', cover: 'Escalações, gols, cartões e substituições das séries nacionais — base para minutos jogados.', free: 'Gratuito (PDF público).', how: 'Fluxo n8n: baixa súmula → extrai texto → planilha → importação. Respeitar termos de uso e não sobrecarregar o site.', url: 'https://www.cbf.com.br', sync: false },
  { key: 'baiano', name: 'Planilha Baianão 2026/2027 (Sofascore)', type: 'Planilha', cover: 'Calendário 2027, elencos, estatísticas por jogador e por jogo do Baianão 2026, histórico do SSA na Série B.', free: 'Carregada no app (aba Baianão 2027).', how: 'Dados do Sofascore baixados pelo clube: use para análise interna e cite a fonte; para revenda/produto, prefira uma API licenciada.', sync: false },
  { key: 'csv', name: 'Planilhas dos observadores / federações', type: 'CSV / Excel', cover: 'Qualquer competição (estaduais, base, Copinha) com colunas padronizadas.', free: 'Gratuito.', how: 'Botão "Importar planilha" — valida colunas e registra a origem.', sync: false },
  { key: 'football-data', name: 'football-data.org', type: 'API REST', cover: 'Plano grátis cobre apenas 12 competições principais (inclui Série A) — não cobre séries inferiores.', free: '10 chamadas/min.', how: 'Útil só como referência de Série A.', url: 'https://www.football-data.org', sync: false },
]

function SourcesPanel({ clubId, write, onImport }) {
  const { data: runs, reload } = useAsync(() => api.syncRuns(clubId), [clubId])
  const [busy, setBusy] = useState(null)
  const sync = async (s) => {
    setBusy(s.key)
    try { const r = await api.syncSource(clubId, s.key, { competitions: ['Série C', 'Série D'], season: new Date().getFullYear() }); notify.success(r?.simulated ? 'Sincronização simulada (modo demonstração).' : `${r?.items ?? 0} registro(s) atualizados.`); reload() } catch (e) { notify.error(e.message) } finally { setBusy(null) }
  }
  return (
    <div className="grid-main">
      <Card title="Fontes gratuitas e públicas" subtitle="Somente fontes que permitem uso. Nada de raspagem de sites que proíbem (ex.: Transfermarkt, Sofascore, FBref).">
        {SOURCES.map((s) => (
          <div key={s.key} className="py-3 border-b border-graphite-800 last:border-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2"><b>{s.name}</b><Badge>{s.type}</Badge></div>
              <div className="flex gap-2">
                {s.url && <a className="btn-ghost text-xs" href={s.url} target="_blank" rel="noreferrer"><ExternalLink size={13} /> Docs</a>}
                {write && s.sync && <button className="btn-secondary text-xs" disabled={busy === s.key} onClick={() => sync(s)}><RefreshCw size={13} className={busy === s.key ? 'animate-spin' : ''} /> Sincronizar</button>}
                {write && s.key === 'csv' && <button className="btn-secondary text-xs" onClick={onImport}><Upload size={13} /> Importar</button>}
              </div>
            </div>
            <p className="text-xs text-gray-300 mt-1">{s.cover}</p>
            <p className="text-xs text-gray-500 mt-0.5">{s.free} · {s.how}</p>
          </div>
        ))}
      </Card>
      <Card title="Histórico de sincronizações">
        {(runs || []).length ? runs.map((r) => <div key={r.id} className="list-row"><div className="grow"><b>{r.source}</b><small>{new Date(r.started_at).toLocaleString('pt-BR')} · {r.items} itens</small><small>{r.message}</small></div><Badge tone={r.status === 'ok' ? 'ok' : r.status === 'error' ? 'danger' : 'warn'}>{r.status}</Badge></div>) : <Empty title="Nenhuma sincronização" />}
      </Card>
    </div>
  )
}

function NewTargetModal({ clubId, onClose, onSaved }) {
  const [f, setF] = useState({ name: '', birth_date: '', position: 'Meia', foot: 'Direito', height_cm: '', current_club: '', competition: 'Série D', tier: 'D', state: 'BA', contract_until: '', agent: '' })
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }))
  const [busy, setBusy] = useState(false)
  const save = async () => {
    if (!f.name.trim()) return notify.error('Informe o nome.')
    setBusy(true)
    try { await api.insert('scout_players', { ...f, club_id: clubId, birth_date: f.birth_date || null, contract_until: f.contract_until || null, height_cm: f.height_cm ? Number(f.height_cm) : null, source: 'manual', pipeline: 'observar' }); notify.success('Alvo cadastrado.'); onSaved(); onClose() } catch (e) { notify.error(e.message) } finally { setBusy(false) }
  }
  return (
    <Modal title="Novo alvo de scouting" wide onClose={onClose} footer={<><button className="btn-ghost" onClick={onClose}>Cancelar</button><button className="btn-primary" disabled={busy} onClick={save}>Salvar</button></>}>
      <div className="form-grid">
        <Field label="Nome"><input value={f.name} onChange={set('name')} /></Field>
        <Field label="Nascimento"><input type="date" value={f.birth_date} onChange={set('birth_date')} /></Field>
        <Field label="Posição"><select value={f.position} onChange={set('position')}>{POSITIONS.map((p) => <option key={p}>{p}</option>)}</select></Field>
        <Field label="Pé"><select value={f.foot} onChange={set('foot')}>{['Direito', 'Esquerdo', 'Ambos'].map((p) => <option key={p}>{p}</option>)}</select></Field>
        <Field label="Altura (cm)"><input type="number" value={f.height_cm} onChange={set('height_cm')} /></Field>
        <Field label="Clube atual"><input value={f.current_club} onChange={set('current_club')} /></Field>
        <Field label="Competição"><input value={f.competition} onChange={set('competition')} /></Field>
        <Field label="Nível"><select value={f.tier} onChange={set('tier')}>{TIERS.map((t) => <option key={t}>{t}</option>)}</select></Field>
        <Field label="UF"><input value={f.state} maxLength={2} onChange={set('state')} /></Field>
        <Field label="Contrato até"><input type="date" value={f.contract_until} onChange={set('contract_until')} /></Field>
        <Field label="Empresário"><input value={f.agent} onChange={set('agent')} /></Field>
      </div>
    </Modal>
  )
}

function ReportModal({ target, onClose, onSaved }) {
  const [ratings, setRatings] = useState(Object.fromEntries(SCOUT_MODEL.map(([k]) => [k, target.ratings?.[k] || 3])))
  const [f, setF] = useState({ match_observed: '', context: 'presencial', potential: 'B', recommendation: 'monitorar', strengths: '', weaknesses: '', notes: '' })
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }))
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    try { await api.insert('scout_reports', { ...f, ratings, scout_player_id: target.id, observed_on: todayISO() }); notify.success('Relatório salvo.'); onSaved(); onClose() } catch (e) { notify.error(e.message) } finally { setBusy(false) }
  }
  return (
    <Modal title={`Relatório de observação — ${target.name}`} wide onClose={onClose} footer={<><button className="btn-ghost" onClick={onClose}>Cancelar</button><button className="btn-primary" disabled={busy} onClick={save}>Salvar relatório</button></>}>
      <div className="form-grid mb-4">
        <Field label="Jogo observado"><input value={f.match_observed} onChange={set('match_observed')} placeholder="Time A x Time B" /></Field>
        <Field label="Contexto"><select value={f.context} onChange={set('context')}><option value="presencial">Presencial</option><option value="video">Vídeo</option><option value="dados">Somente dados</option></select></Field>
        <Field label="Potencial"><select value={f.potential} onChange={set('potential')}>{['A', 'B', 'C', 'D'].map((p) => <option key={p}>{p}</option>)}</select></Field>
        <Field label="Recomendação"><select value={f.recommendation} onChange={set('recommendation')}><option value="contratar">Contratar</option><option value="monitorar">Monitorar</option><option value="descartar">Descartar</option></select></Field>
      </div>
      <p className="text-xs font-bold uppercase tracking-wider text-gray-500 mb-2">Modelo do clube (1–5)</p>
      <div className="grid-2">{SCOUT_MODEL.map(([k, l]) => <div key={k}><p className="text-xs font-semibold text-gray-400 mb-1.5">{l}</p><Scale value={ratings[k]} onChange={(v) => setRatings((s) => ({ ...s, [k]: v }))} labels={['Fraco', 'Excelente']} /></div>)}</div>
      <div className="form-grid mt-4">
        <Field label="Pontos fortes"><textarea value={f.strengths} onChange={set('strengths')} /></Field>
        <Field label="A desenvolver"><textarea value={f.weaknesses} onChange={set('weaknesses')} /></Field>
      </div>
      <Field label="Observações"><textarea value={f.notes} onChange={set('notes')} /></Field>
    </Modal>
  )
}

/* Importação de planilha: colunas padronizadas, origem registrada. */
const COLS = ['nome', 'nascimento', 'posicao', 'clube', 'competicao', 'nivel', 'uf', 'temporada', 'jogos', 'minutos', 'gols', 'assistencias', 'amarelos', 'vermelhos']
function ImportModal({ clubId, onClose, onSaved }) {
  const [rows, setRows] = useState(null)
  const [busy, setBusy] = useState(false)
  const read = async (file) => {
    const XLSX = await import('xlsx')
    const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' })
    const data = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' })
    const norm = (k) => k.toString().normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
    setRows(data.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [norm(k), v]))).filter((r) => r.nome))
  }
  const template = async () => {
    const XLSX = await import('xlsx')
    const ws = XLSX.utils.json_to_sheet([{ nome: 'Atleta Exemplo', nascimento: '2004-05-10', posicao: 'Meia', clube: 'Clube X', competicao: 'Série D', nivel: 'D', uf: 'BA', temporada: '2026', jogos: 14, minutos: 1080, gols: 3, assistencias: 4, amarelos: 2, vermelhos: 0 }])
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'scouting'); XLSX.writeFile(wb, 'modelo_scouting_squadia.xlsx')
  }
  const save = async () => {
    setBusy(true)
    let ok = 0
    try {
      for (const r of rows) {
        const sp = await api.insert('scout_players', { club_id: clubId, name: String(r.nome).trim(), birth_date: r.nascimento || null, position: r.posicao || null, current_club: r.clube || null, competition: r.competicao || null, tier: TIERS.includes(String(r.nivel)) ? String(r.nivel) : 'Outro', state: r.uf || null, source: 'csv', pipeline: 'observar' })
        await api.insert('scout_stats', { scout_player_id: sp.id, season: String(r.temporada || new Date().getFullYear()), competition: r.competicao || '—', team: r.clube || null, appearances: Number(r.jogos) || 0, minutes: Number(r.minutos) || 0, goals: Number(r.gols) || 0, assists: Number(r.assistencias) || 0, yellow_cards: Number(r.amarelos) || 0, red_cards: Number(r.vermelhos) || 0, source: 'csv' })
        ok++
      }
      notify.success(`${ok} alvo(s) importado(s).`); onSaved(); onClose()
    } catch (e) { notify.error(`${ok} importado(s) antes do erro: ${e.message}`) } finally { setBusy(false) }
  }
  return (
    <Modal title="Importar planilha de scouting" onClose={onClose} footer={<><button className="btn-ghost" onClick={template}>Baixar modelo</button><button className="btn-primary" disabled={!rows?.length || busy} onClick={save}>{busy ? 'Importando...' : `Importar ${rows?.length || 0}`}</button></>}>
      <p className="text-sm text-gray-400 mb-3">Colunas aceitas: {COLS.join(', ')}.</p>
      <input type="file" accept=".xlsx,.xls,.csv" onChange={(e) => e.target.files?.[0] && read(e.target.files[0])} />
      {rows && <p className="text-sm mt-3">{rows.length} linha(s) válidas encontradas.</p>}
    </Modal>
  )
}
