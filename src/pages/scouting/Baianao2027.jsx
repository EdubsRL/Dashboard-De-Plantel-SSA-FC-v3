import { useEffect, useMemo, useState } from 'react'
import { Plus, Search, Trophy, Users, Shield, History, CalendarDays, Info } from 'lucide-react'
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts'
import { api } from '../../services/data'
import { notify } from '../../lib/notify'
import { percentile } from '../../lib/analytics'
import { Card, Kpi, Tabs, Empty, Badge, Modal, Meter, PlayerAvatar, StatusPill, SERIES, CHART } from '../../components/ui'
import PageLoader from '../../components/feedback/PageLoader'

/* Dados do Baianão (Sofascore, planilha fornecida pelo clube) — carregados só quando a aba abre. */
let cache = null
export function useBaianao() {
  const [data, setData] = useState(cache)
  useEffect(() => { if (!cache) import('../../data/baianao2027.json').then((m) => { cache = m.default; setData(cache) }) }, [])
  return data
}

export const SSA = 'SSA FC'
const POS = { G: 'Goleiro', D: 'Defensor', M: 'Meio-campo', F: 'Atacante' }
const POS_TO_SQUADIA = { G: 'Goleiro', D: 'Zagueiro', M: 'Meia', F: 'Centroavante' }
const FOOT = { Right: 'Direito', Left: 'Esquerdo', Both: 'Ambos' }
const per90 = (v, min) => (min ? Math.round(((v || 0) / min) * 90 * 100) / 100 : null)
const money = (v) => (v == null ? '—' : v >= 1e6 ? `€ ${(v / 1e6).toFixed(1).replace('.', ',')} mi` : `€ ${Math.round(v / 1e3)} mil`)
const fmtDate = (s) => { const d = new Date(s.replace(' ', 'T')); return d.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' }) + ' · ' + s.slice(11, 16) }

// Métricas por posição para os percentis (só entre jogadores com 270+ minutos)
const METRICS = {
  G: [['defesas_p90', 'Defesas/90'], ['pct_passes', '% passes certos'], ['nota_media', 'Nota média']],
  D: [['desarmes_p90', 'Desarmes/90'], ['interceptacoes_p90', 'Interceptações/90'], ['cortes_p90', 'Cortes/90'], ['pct_passes', '% passes certos'], ['nota_media', 'Nota média']],
  M: [['passes_decisivos_p90', 'Passes decisivos/90'], ['gols_assist_por_90', 'G+A/90'], ['desarmes_p90', 'Desarmes/90'], ['pct_passes', '% passes certos'], ['nota_media', 'Nota média']],
  F: [['gols_p90', 'Gols/90'], ['xg_p90', 'xG/90'], ['chutes_no_alvo_p90', 'Chutes no alvo/90'], ['passes_decisivos_p90', 'Passes decisivos/90'], ['nota_media', 'Nota média']],
}

function buildPlayers(d) {
  const roster = Object.fromEntries(d.elencos.map((e) => [e.player_id, e]))
  const list = d.jogadores.map((j) => ({ ...j, cortes_p90: per90(j.cortes, j.minutos), xg_p90: per90(j.xg, j.minutos), elenco: roster[j.player_id] || null }))
  const groups = {}
  list.filter((j) => j.amostra_ok).forEach((j) => (groups[j.posicao] ||= []).push(j))
  list.forEach((j) => {
    j.pct = j.amostra_ok ? Object.fromEntries((METRICS[j.posicao] || []).map(([k]) => [k, percentile(j[k], (groups[j.posicao] || []).map((x) => x[k]))])) : {}
    const vals = Object.values(j.pct).filter((v) => v != null)
    j.indice = vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : null
  })
  return list
}

export default function Baianao2027({ clubId, write, targets = [], onAdded }) {
  const d = useBaianao()
  const [tab, setTab] = useState('ssa')
  const players = useMemo(() => (d ? buildPlayers(d) : []), [d])
  const imported = useMemo(() => new Set(targets.map((t) => t.external_ids?.sofascore).filter(Boolean)), [targets])
  const [open, setOpen] = useState(null)
  const [opp, setOpp] = useState(null)

  if (!d) return <PageLoader label="Carregando dados do Baianão..." />
  const ssa = d.resumoTimes.find((t) => t.time === SSA)

  const addTarget = async (j) => {
    try {
      const e = j.elenco
      const sp = await api.insert('scout_players', {
        club_id: clubId, name: j.nome, birth_date: e?.nascimento || null, nationality: e?.nacionalidade === 'Brazil' ? 'Brasil' : e?.nacionalidade || null,
        position: POS_TO_SQUADIA[j.posicao], foot: FOOT[e?.pe] || null, height_cm: e?.altura_cm || null,
        current_club: e?.time || j.time, competition: 'Baianão 2026', tier: 'Estadual', state: 'BA', contract_until: e?.contrato_ate || null,
        source: 'sofascore-planilha', external_ids: { sofascore: j.player_id }, pipeline: 'observar', priority: 2,
      })
      await api.insert('scout_stats', {
        scout_player_id: sp.id, season: '2026', competition: 'Baianão 2026', team: j.time,
        appearances: j.jogos, starts: j.titular, minutes: j.minutos, goals: j.gols, assists: j.assistencias,
        yellow_cards: j.amarelos, red_cards: j.vermelhos, source: 'sofascore-planilha',
        extra: { chutes: j.chutes, passes_chave: j.passes_decisivos, desarmes: j.desarmes, interceptacoes: j.interceptacoes, dribles: j.dribles_certos, duelos_aereos_ganhos: null, xg: j.xg, xa: j.xa, nota_media: j.nota_media, defesas: j.defesas },
      })
      notify.success(`${j.nome} adicionado aos alvos de scouting.`)
      onAdded?.()
    } catch (err) { notify.error(err.message) }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start gap-2 rounded-xl border border-graphite-800 p-3 text-xs text-gray-400">
        <Info size={15} className="text-pitch-400 shrink-0 mt-0.5" />
        <span><b className="text-gray-200">Fonte:</b> {d.meta.fonte}. {d.meta.observacoes.join(' ')}</span>
      </div>

      <div className="grid-kpi">
        <Kpi label="SSA FC em 2026" value={`${ssa?.vitorias}V ${ssa?.empates}E ${ssa?.derrotas}D`} hint="Série B baiana · vice-campeão" icon={Trophy} />
        <Kpi label="Aproveitamento 2026" value={`${ssa?.aproveitamento_pct}%`} hint={`${ssa?.gols_pro} gols pró · ${ssa?.gols_contra} contra`} />
        <Kpi label="Jogos do SSA em 2027" value={d.ssaAdversarios.length} hint="Fase de classificação · 9/jan a 21/fev" icon={CalendarDays} />
        <Kpi label="Jogadores analisados" value={players.length} hint={`${players.filter((p) => p.amostra_ok).length} com 270+ min`} icon={Users} />
      </div>

      <Tabs value={tab} onChange={setTab} tabs={[
        { key: 'ssa', label: 'Jogos do SSA', icon: CalendarDays },
        { key: 'jogadores', label: 'Jogadores 2026', icon: Search, count: players.length },
        { key: 'elencos', label: 'Elencos 2027', icon: Users },
        { key: 'times', label: 'Times 2026', icon: Shield },
        { key: 'historico', label: 'SSA 2026', icon: History },
      ]} />

      {tab === 'ssa' && (
        <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(300px,1fr))' }}>
          {d.ssaAdversarios.map((a) => (
            <button key={a.rodada} onClick={() => setOpp(a)} className="sq-card p-4 text-left hover:border-graphite-700">
              <div className="flex items-center justify-between text-xs text-gray-500"><span>Rodada {a.rodada} · {fmtDate(a.data_hora_brt)}</span><Badge tone={a.mando === 'Casa' ? 'accent' : 'default'}>{a.mando}</Badge></div>
              <p className="text-lg font-bold mt-2">{a.mando === 'Casa' ? `SSA FC x ${a.adversario}` : `${a.adversario} x SSA FC`}</p>
              <p className="text-xs text-gray-500">{a.adv_competicao}: {a.adv_vitorias}V {a.adv_empates}E {a.adv_derrotas}D · {a.adv_gols_pro} GP · {a.adv_gols_contra} GC</p>
              <div className="flex items-center gap-2 mt-3"><span className="text-xs text-gray-400 w-28">Aproveitamento</span><div className="flex-1"><Meter value={a.adv_aproveitamento_pct} color={SERIES[1]} /></div><span className="text-xs tabular-nums w-12 text-right">{a.adv_aproveitamento_pct}%</span></div>
              {a.adv_xg_medio != null && <p className="text-xs text-gray-400 mt-2">xG médio {a.adv_xg_medio} · xG contra {a.adv_xg_contra_medio} · posse {a.adv_posse_media}%</p>}
              {a.adv_destaques_2026 && <p className="text-xs text-gray-300 mt-2"><span className="text-gray-500">Destaques:</span> {a.adv_destaques_2026}</p>}
            </button>
          ))}
        </div>
      )}

      {tab === 'jogadores' && <PlayersTable players={players} imported={imported} write={write} onOpen={setOpen} onAdd={addTarget} />}
      {tab === 'elencos' && <Rosters d={d} players={players} onOpen={setOpen} />}
      {tab === 'times' && <Teams d={d} />}
      {tab === 'historico' && (
        <Card title="SSA FC — Série B baiana 2026" subtitle="Vice-campeão · perdeu a final para o Fluminense de Feira" pad={false}>
          <div className="table-scroll"><table className="sq-table"><thead><tr><th>Data</th><th>Fase</th><th>Jogo</th><th className="num">Placar</th><th>Resultado</th></tr></thead>
            <tbody>{d.ssaHistorico.map((g) => {
              const home = g.mandante === SSA; const pro = home ? g.gols_mandante : g.gols_visitante; const con = home ? g.gols_visitante : g.gols_mandante
              const r = pro > con ? ['verde', 'Vitória'] : pro < con ? ['vermelho', 'Derrota'] : ['amarelo', 'Empate']
              return <tr key={g.event_id}><td className="whitespace-nowrap">{new Date(g.data_brt.replace(' ', 'T')).toLocaleDateString('pt-BR')}</td><td className="text-xs text-gray-400">{g.fase === 'Semifinals' ? 'Semifinal' : g.fase === 'Final' ? 'Final' : `Rodada ${g.rodada}`}</td><td>{g.mandante} x {g.visitante}</td><td className="num font-semibold">{g.gols_mandante} x {g.gols_visitante}</td><td><StatusPill small level={r[0]} label={r[1]} /></td></tr>
            })}</tbody></table></div>
        </Card>
      )}

      {open && <PlayerModal j={open} imported={imported.has(open.player_id)} write={write} onAdd={() => addTarget(open)} onClose={() => setOpen(null)} />}
      {opp && <OpponentModal a={opp} d={d} players={players} onOpen={(j) => { setOpp(null); setOpen(j) }} onClose={() => setOpp(null)} />}
    </div>
  )
}

function PlayersTable({ players, imported, write, onOpen, onAdd }) {
  const teams = [...new Set(players.map((p) => p.time))].sort()
  const [f, setF] = useState({ q: '', team: '', pos: '', sample: true, sort: 'indice' })
  const list = players
    .filter((p) => (!f.q || p.nome.toLowerCase().includes(f.q.toLowerCase())) && (!f.team || p.time === f.team) && (!f.pos || p.posicao === f.pos) && (!f.sample || p.amostra_ok))
    .sort((a, b) => (b[f.sort] ?? -1) - (a[f.sort] ?? -1))
  return (
    <Card pad={false}>
      <div className="flex flex-wrap gap-2 p-4 border-b border-graphite-800">
        <div className="relative flex-1 min-w-[180px]"><Search size={15} className="absolute left-3 top-3 text-gray-500" /><input className="sq-input" style={{ paddingLeft: 34 }} placeholder="Buscar jogador..." value={f.q} onChange={(e) => setF((s) => ({ ...s, q: e.target.value }))} /></div>
        <select className="sq-input" style={{ width: 180 }} value={f.team} onChange={(e) => setF((s) => ({ ...s, team: e.target.value }))}><option value="">Todos os times</option>{teams.map((t) => <option key={t}>{t}</option>)}</select>
        <select className="sq-input" style={{ width: 150 }} value={f.pos} onChange={(e) => setF((s) => ({ ...s, pos: e.target.value }))}><option value="">Todas as posições</option>{Object.entries(POS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <select className="sq-input" style={{ width: 170 }} value={f.sort} onChange={(e) => setF((s) => ({ ...s, sort: e.target.value }))}><option value="indice">Ordenar: índice na posição</option><option value="nota_media">Ordenar: nota média</option><option value="minutos">Ordenar: minutos</option><option value="gols">Ordenar: gols</option><option value="gols_assist_por_90">Ordenar: G+A/90</option></select>
        <label className="flex items-center gap-2 text-xs text-gray-400"><input type="checkbox" checked={f.sample} onChange={(e) => setF((s) => ({ ...s, sample: e.target.checked }))} /> Só 270+ minutos</label>
      </div>
      <div className="table-scroll" style={{ maxHeight: 620 }}>
        <table className="sq-table">
          <thead><tr><th>Jogador</th><th>Pos.</th><th>Time 2026 → 2027</th><th className="num">Idade</th><th className="num">Min</th><th className="num">G</th><th className="num">A</th><th className="num">xG</th><th className="num">Nota</th><th style={{ minWidth: 130 }}>Índice na posição</th><th /></tr></thead>
          <tbody>{list.map((p) => (
            <tr key={p.player_id} className="cursor-pointer" onClick={() => onOpen(p)}>
              <td><div className="flex items-center gap-2"><PlayerAvatar name={p.nome} size={26} /><b className="text-gray-100 text-[13px]">{p.nome}</b></div></td>
              <td className="text-xs">{POS[p.posicao] || '—'}</td>
              <td className="text-xs">{p.time}{p.elenco && p.elenco.time !== p.time ? <span className="text-pitch-300"> → {p.elenco.time}</span> : ''}{!p.elenco && <span className="text-gray-600"> · fora dos elencos 2027</span>}</td>
              <td className="num">{p.elenco?.idade ?? '—'}</td><td className="num">{p.minutos}</td><td className="num">{p.gols}</td><td className="num">{p.assistencias}</td><td className="num">{p.xg?.toFixed?.(2) ?? p.xg}</td><td className="num font-semibold">{p.nota_media ?? '—'}</td>
              <td>{p.indice != null ? <div className="flex items-center gap-2"><div className="flex-1"><Meter value={p.indice} color={SERIES[0]} /></div><span className="text-xs tabular-nums w-7 text-right">{p.indice}</span></div> : <span className="text-xs text-gray-600">amostra pequena</span>}</td>
              <td>{write && (imported.has(p.player_id) ? <Badge tone="ok">Nos alvos</Badge> : <button className="btn-ghost text-xs" onClick={(e) => { e.stopPropagation(); onAdd(p) }}><Plus size={13} /> Alvo</button>)}</td>
            </tr>
          ))}</tbody>
        </table>
        {!list.length && <Empty title="Nenhum jogador com esses filtros" />}
      </div>
      <p className="text-[11px] text-gray-500 p-3">Índice na posição = média dos percentis do jogador nas métricas da sua posição, comparado só com jogadores da mesma posição com 270+ minutos no Baianão 2026.</p>
    </Card>
  )
}

function PlayerModal({ j, imported, write, onAdd, onClose }) {
  const e = j.elenco
  return (
    <Modal title={j.nome} onClose={onClose} wide footer={write && (imported ? <Badge tone="ok">Já está nos alvos de scouting</Badge> : <button className="btn-primary" onClick={() => { onAdd(); onClose() }}><Plus size={15} /> Adicionar aos alvos</button>)}>
      <div className="flex flex-wrap gap-2 mb-4">
        <Badge tone="accent">{POS[j.posicao]}</Badge><Badge>{j.time} (2026)</Badge>{e && <Badge>{e.time} (2027)</Badge>}
        {e?.idade && <Badge>{e.idade} anos</Badge>}{e?.altura_cm && <Badge>{e.altura_cm} cm</Badge>}{e?.pe && <Badge>Pé {FOOT[e.pe] || e.pe}</Badge>}
        {e?.contrato_ate && <Badge tone={e.contrato_ate <= '2027-06-30' ? 'warn' : 'default'}>Contrato até {new Date(e.contrato_ate + 'T12:00').toLocaleDateString('pt-BR')}</Badge>}
        {e?.valor_mercado_eur && <Badge>{money(e.valor_mercado_eur)}</Badge>}
      </div>
      <div className="grid-2">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-gray-500 mb-2">Percentil na posição {j.amostra_ok ? '' : '(amostra < 270 min)'}</p>
          {(METRICS[j.posicao] || []).map(([k, l]) => (
            <div key={k} className="flex items-center gap-3 py-1.5">
              <span className="w-36 text-xs text-gray-300">{l}</span>
              <div className="flex-1"><Meter value={j.pct?.[k] ?? 0} color={SERIES[1]} /></div>
              <span className="w-20 text-right text-xs tabular-nums text-gray-400">{j[k] ?? '—'} · {j.pct?.[k] != null ? `${j.pct[k]}º` : '—'}</span>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-2 content-start">
          {[['Jogos', j.jogos], ['Titular', j.titular], ['Minutos', j.minutos], ['Gols', j.gols], ['Assist.', j.assistencias], ['xG', j.xg], ['xA', j.xa], ['Chutes', j.chutes], ['No alvo', j.chutes_no_alvo], ['Passes certos', `${j.pct_passes ?? '—'}%`], ['Dribles', j.dribles_certos], ['Desarmes', j.desarmes], ['Intercept.', j.interceptacoes], ['Duelos ganhos', j.duelos_ganhos], ['Faltas sofridas', j.faltas_sofridas], ['Cartões', `${j.amarelos}A ${j.vermelhos}V`], ['Defesas', j.defesas], ['Nota média', j.nota_media]].map(([l, v]) => (
            <div key={l} className="rounded-lg border border-graphite-800 p-2"><p className="text-[10px] text-gray-500 uppercase tracking-wide">{l}</p><b className="text-sm">{v ?? '—'}</b></div>
          ))}
        </div>
      </div>
    </Modal>
  )
}

function OpponentModal({ a, d, players, onOpen, onClose }) {
  const games = d.statsPorJogo.filter((g) => g.time === a.adversario).sort((x, y) => (x.data_brt < y.data_brt ? -1 : 1))
  const results = d.resultados.filter((r) => r.mandante === a.adversario || r.visitante === a.adversario)
  const key = players.filter((p) => p.time === a.adversario && p.amostra_ok).sort((x, y) => (y.nota_media ?? 0) - (x.nota_media ?? 0)).slice(0, 8)
  const team = d.resumoTimes.find((t) => t.time === a.adversario)
  const chart = games.map((g) => ({ label: `R${g.rodada}`, xg: g.xg, xg_contra: g.xg_contra }))
  return (
    <Modal title={`Adversário: ${a.adversario}`} wide onClose={onClose}>
      <p className="text-sm text-gray-400 mb-3">Rodada {a.rodada} · {fmtDate(a.data_hora_brt)} · SSA joga {a.mando === 'Casa' ? 'em casa' : 'fora'}</p>
      <div className="grid-kpi mb-4">
        <Kpi label="Campanha 2026" value={`${team?.vitorias}V ${team?.empates}E ${team?.derrotas}D`} hint={team?.competicao} />
        <Kpi label="Gols pró / contra" value={`${team?.gols_pro} / ${team?.gols_contra}`} hint={`${team?.jogos_sem_sofrer} jogos sem sofrer gol`} />
        {team?.posse_media != null && <Kpi label="Posse média" value={`${team.posse_media}%`} hint={`${team.passes_media} passes/jogo`} />}
        {team?.chutes_media != null && <Kpi label="Chutes / sofridos" value={`${team.chutes_media} / ${team.chutes_contra_media}`} hint="Por jogo" />}
      </div>
      {chart.length > 0 ? (
        <Card title="xG criado × xG sofrido por jogo (2026)" subtitle="Barras laranja = criado · azuis = sofrido">
          <div style={{ height: 200 }}><ResponsiveContainer><BarChart data={chart} margin={{ top: 6, right: 6, left: -20, bottom: 0 }} barGap={2}>
            <CartesianGrid stroke={CHART.grid} vertical={false} /><XAxis dataKey="label" tick={CHART.tick} tickLine={false} axisLine={{ stroke: CHART.axis }} /><YAxis tick={CHART.tick} axisLine={false} tickLine={false} />
            <Tooltip contentStyle={CHART.tooltip} cursor={{ fill: 'rgba(255,255,255,.04)' }} />
            <Bar dataKey="xg" name="xG criado" fill={SERIES[0]} radius={[4, 4, 0, 0]} maxBarSize={14} /><Bar dataKey="xg_contra" name="xG sofrido" fill={SERIES[1]} radius={[4, 4, 0, 0]} maxBarSize={14} />
          </BarChart></ResponsiveContainer></div>
        </Card>
      ) : <p className="text-sm text-gray-500 mb-3">Sem estatísticas por jogo (o time disputou a Série B em 2026, que só tem placares).</p>}
      <div className="grid-2 mt-4">
        <Card title="Jogadores-chave (nota 2026)">
          {key.length ? key.map((p) => <button key={p.player_id} className="list-row w-full text-left" onClick={() => onOpen(p)}><PlayerAvatar name={p.nome} size={26} /><div className="grow"><b>{p.nome}</b><small>{POS[p.posicao]} · {p.minutos} min · {p.gols} G · {p.assistencias} A</small></div><b className="text-sm">{p.nota_media}</b></button>) : <Empty title="Sem jogadores com amostra" />}
        </Card>
        <Card title="Resultados 2026">
          {results.map((r) => <div key={r.event_id} className="list-row"><div className="grow"><b>{r.mandante} {r.gols_mandante} x {r.gols_visitante} {r.visitante}</b><small>{r.competicao} · {new Date(r.data_brt.replace(' ', 'T')).toLocaleDateString('pt-BR')}</small></div></div>)}
        </Card>
      </div>
    </Modal>
  )
}

function Rosters({ d, players, onOpen }) {
  const teams = [...new Set(d.elencos.map((e) => e.time))].sort()
  const [team, setTeam] = useState('')
  const stats = Object.fromEntries(players.map((p) => [p.player_id, p]))
  const list = d.elencos.filter((e) => !team || e.time === team).sort((a, b) => (a.time || '').localeCompare(b.time || '') || (a.posicao || 'Z').localeCompare(b.posicao || 'Z'))
  const expiring = d.elencos.filter((e) => e.contrato_ate && e.contrato_ate <= '2027-06-30').length
  return (
    <Card title="Elencos 2027" subtitle={`O SSA não tem elenco na fonte · ${expiring} jogador(es) com contrato até jun/2027 (oportunidade de mercado)`} pad={false}
      action={<select className="sq-input" style={{ width: 200 }} value={team} onChange={(e) => setTeam(e.target.value)}><option value="">Todos os times</option>{teams.map((t) => <option key={t}>{t}</option>)}</select>}>
      <div className="table-scroll" style={{ maxHeight: 620 }}>
        <table className="sq-table">
          <thead><tr><th>#</th><th>Jogador</th><th>Time</th><th>Pos.</th><th className="num">Idade</th><th className="num">Altura</th><th>Pé</th><th>Contrato até</th><th className="num">Valor</th><th className="num">Min 2026</th><th className="num">Nota 2026</th></tr></thead>
          <tbody>{list.map((e) => {
            const s = stats[e.player_id]
            return (
              <tr key={e.player_id + e.time} className={s ? 'cursor-pointer' : ''} onClick={() => s && onOpen(s)}>
                <td className="text-gray-500">{e.camisa ?? '—'}</td><td className="font-semibold">{e.nome}</td><td className="text-xs">{e.time}</td><td className="text-xs">{POS[e.posicao] || '—'}</td>
                <td className="num">{e.idade ?? '—'}</td><td className="num">{e.altura_cm ? `${e.altura_cm}` : '—'}</td><td className="text-xs">{FOOT[e.pe] || '—'}</td>
                <td>{e.contrato_ate ? <Badge tone={e.contrato_ate <= '2027-06-30' ? 'warn' : 'default'}>{new Date(e.contrato_ate + 'T12:00').toLocaleDateString('pt-BR', { month: '2-digit', year: 'numeric' })}</Badge> : '—'}</td>
                <td className="num text-xs">{money(e.valor_mercado_eur)}</td><td className="num">{s?.minutos ?? '—'}</td><td className="num">{s?.nota_media ?? '—'}</td>
              </tr>
            )
          })}</tbody>
        </table>
      </div>
    </Card>
  )
}

function Teams({ d }) {
  const list = [...d.resumoTimes].sort((a, b) => b.aproveitamento_pct - a.aproveitamento_pct)
  return (
    <Card title="Campanha 2026 dos times do Baianão 2027" subtitle="Baianão 2026 para quem jogou a elite; Série B (só placares) para SSA e Fluminense de Feira" pad={false}>
      <div className="table-scroll"><table className="sq-table">
        <thead><tr><th>Time</th><th>Competição</th><th className="num">J</th><th className="num">V</th><th className="num">E</th><th className="num">D</th><th className="num">GP</th><th className="num">GC</th><th style={{ minWidth: 140 }}>Aproveitamento</th><th className="num">Posse</th><th className="num">xG</th><th className="num">xG contra</th><th className="num">Chutes</th></tr></thead>
        <tbody>{list.map((t) => (
          <tr key={t.time} className={t.time === SSA ? 'bg-[rgba(255,90,0,.06)]' : ''}>
            <td className="font-semibold">{t.time}</td><td className="text-xs text-gray-400">{t.competicao}</td><td className="num">{t.jogos}</td><td className="num">{t.vitorias}</td><td className="num">{t.empates}</td><td className="num">{t.derrotas}</td><td className="num">{t.gols_pro}</td><td className="num">{t.gols_contra}</td>
            <td><div className="flex items-center gap-2"><div className="flex-1"><Meter value={t.aproveitamento_pct} color={t.time === SSA ? SERIES[0] : SERIES[1]} /></div><span className="text-xs tabular-nums w-10 text-right">{t.aproveitamento_pct}%</span></div></td>
            <td className="num">{t.posse_media ?? '—'}</td><td className="num">{t.xg_medio ?? '—'}</td><td className="num">{t.xg_contra_medio ?? '—'}</td><td className="num">{t.chutes_media ?? '—'}</td>
          </tr>
        ))}</tbody>
      </table></div>
    </Card>
  )
}
