import { useMemo, useState } from 'react'
import { Home, CalendarDays, Salad, Activity, User, ClipboardCheck, Droplets, Flame, LogOut, AlertCircle, ChevronRight } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { supabase } from '../../lib/supabase'
import { api } from '../../services/data'
import { notify } from '../../lib/notify'
import { todayISO, localISO, loadsByPlayer, stageLabel } from '../../lib/analytics'
import { Ring, Card, Empty, Modal, Meter, useAsync, Scale, PlayerAvatar } from '../../components/ui'
import { WellnessForm, NutritionDailyForm, FUNDAMENTALS } from '../../components/forms'
import PageLoader from '../../components/feedback/PageLoader'

async function loadMe(playerId, clubId) {
  const ids = [playerId]
  const [me, events, wellness, plans, daily, assessments, evals, injuries] = await Promise.all([
    supabase.from('players').select('*').eq('id', playerId).maybeSingle().then((r) => r.data),
    api.events(clubId, { from: new Date(Date.now() - 28 * 864e5).toISOString(), to: new Date(Date.now() + 14 * 864e5).toISOString() }),
    api.byPlayers('wellness_checkins', ids, { dateCol: 'checkin_date', sinceDays: 14, order: 'checkin_date' }),
    api.byPlayers('nutrition_plans', ids, { order: 'valid_from' }),
    api.byPlayers('nutrition_daily', ids, { dateCol: 'log_date', sinceDays: 7, order: 'log_date' }),
    api.byPlayers('physical_assessments', ids, { order: 'assessed_on' }),
    api.byPlayers('technical_evaluations', ids, { order: 'evaluated_on' }),
    api.byPlayers('injuries', ids, { order: 'injury_date' }),
  ])
  const loads = await api.loads(events.map((e) => e.id))
  return { me, events: events.filter((e) => !e.plantel_id || e.plantel_id === me?.plantel_id), wellness, plans, daily, assessments, evals, injuries, loads }
}

export default function AthleteApp() {
  const { playerId, clubId, signOut, isDemo } = useAuth()
  const { data, loading, reload } = useAsync(() => loadMe(playerId, clubId), [playerId, clubId])
  const [tab, setTab] = useState('inicio')
  const [modal, setModal] = useState(null)

  const v = useMemo(() => {
    if (!data?.me) return null
    const today = todayISO()
    const wToday = data.wellness.find((w) => w.checkin_date === today && w.moment === 'pre')
    const lastW = [...data.wellness].filter((w) => w.moment === 'pre').sort((a, b) => (a.checkin_date < b.checkin_date ? 1 : -1))[0]
    const plan = data.plans.find((p) => p.active)
    const dToday = data.daily.find((d) => d.log_date === today)
    const evById = Object.fromEntries(data.events.map((e) => [e.id, e]))
    const lp = loadsByPlayer(data.loads, evById)[playerId] || {}
    const sleepPct = lastW?.sleep_hours != null ? Math.min(100, Math.round((lastW.sleep_hours / 8.5) * 100)) : null
    const hydration = plan && dToday ? Math.min(100, Math.round(((dToday.water_ml || 0) / (plan.water_target_ml || 3000)) * 100)) : dToday ? null : 0
    const todays = data.events.filter((e) => localISO(new Date(e.starts_at)) === today)
    const pendingRpe = todays.filter((e) => ['treino', 'jogo'].includes(e.type) && new Date(e.starts_at) < new Date() && !data.loads.some((l) => l.event_id === e.id && l.player_id === playerId && l.rpe))
    const loadLevel = lp.acwr == null ? '—' : lp.acwr > 1.3 ? 'Alta' : lp.acwr < 0.8 ? 'Baixa' : 'Moderada'
    const injury = data.injuries.find((i) => i.stage !== 'liberado')
    return { wToday, lastW, plan, dToday, sleepPct, hydration, todays, pendingRpe, loadLevel, injury, upcoming: data.events.filter((e) => e.starts_at >= new Date().toISOString()).slice(0, 12) }
  }, [data, playerId])

  if (loading) return <div className="athlete-shell"><PageLoader /></div>
  if (!data?.me) return <div className="athlete-shell"><Empty title="Cadastro não encontrado" text="Peça ao clube para vincular sua conta ao seu cadastro de atleta." action={<button className="btn-secondary" onClick={signOut}>Sair</button>} /></div>

  const first = data.me.name.split(' ')[0]
  const h = new Date().getHours()
  const nav = [['inicio', 'Início', Home], ['agenda', 'Agenda', CalendarDays], ['nutricao', 'Nutrição', Salad], ['avaliacoes', 'Avaliações', Activity], ['perfil', 'Perfil', User]]

  return (
    <>
      <div className="athlete-shell fade-in">
        {isDemo && <div className="demo-ribbon mx-0 mb-3">Modo demonstração · app do atleta</div>}
        {tab === 'inicio' && (
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <PlayerAvatar name={data.me.name} photo={data.me.photo_url} size={44} />
              <div><p className="text-xs text-gray-500">{new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' })}</p><h1 className="text-xl font-extrabold">{h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'}, {first}!</h1></div>
            </div>

            {v.injury && (
              <div className="rounded-xl border border-[rgba(251,179,21,.35)] bg-[rgba(251,179,21,.08)] p-3 text-sm flex gap-2"><AlertCircle size={18} className="text-[#fbb315] shrink-0" /><span>Retorno de lesão em andamento: <b>{stageLabel(v.injury.stage)}</b>. Siga as orientações da fisioterapia.</span></div>
            )}

            <div className="sq-card p-4">
              <div className="grid grid-cols-2 gap-4 place-items-center">
                <Ring value={v.wToday?.recovery_score ?? v.lastW?.recovery_score ?? null} label="Recuperação" />
                <Ring value={v.sleepPct} label="Sono" color="#338ced" />
                <Ring value={v.hydration} label="Hidratação" color="#00a888" />
                <div className="text-center"><Flame size={22} className="mx-auto text-pitch-400" /><b className="block text-lg mt-1">{v.loadLevel}</b><small className="text-[11px] text-gray-500">Carga da semana</small></div>
              </div>
            </div>

            {!v.wToday ? (
              <button className="tile-btn" style={{ borderColor: 'rgba(255,90,0,.5)', background: 'linear-gradient(90deg,rgba(255,90,0,.14),#111)' }} onClick={() => setModal('wellness')}>
                <ClipboardCheck className="text-pitch-400" /><div className="flex-1">Como você está hoje?<small>Questionário pré-treino · 1 minuto</small></div><ChevronRight size={18} />
              </button>
            ) : <div className="tile-btn"><ClipboardCheck className="text-[#0aac23]" /><div className="flex-1">Questionário respondido<small>Recuperação de hoje: {v.wToday.recovery_score}%</small></div></div>}

            {v.pendingRpe.map((e) => (
              <button key={e.id} className="tile-btn" onClick={() => setModal({ rpe: e })}><Activity className="text-[#338ced]" /><div className="flex-1">Qual foi a dificuldade do treino?<small>{e.title} · registre sua PSE</small></div><ChevronRight size={18} /></button>
            ))}

            <div className="grid grid-cols-2 gap-2">
              <button className="tile-btn" onClick={() => setModal('daily')}><Salad size={18} className="text-[#00a888]" /><div>Refeições<small>Registrar</small></div></button>
              <button className="tile-btn" onClick={() => setModal('daily')}><Droplets size={18} className="text-[#338ced]" /><div>Água<small>{v.dToday?.water_ml || 0} ml hoje</small></div></button>
              <button className="tile-btn col-span-2" onClick={() => setModal('pain')}><AlertCircle size={18} className="text-[#fbb315]" /><div>Comunicar dor<small>Avisa a fisioterapia e o departamento médico</small></div></button>
            </div>

            <Card title="Hoje">
              {v.todays.length ? v.todays.map((e) => <div key={e.id} className="list-row"><b className="w-12 text-pitch-400 text-sm">{new Date(e.starts_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</b><div className="grow"><b>{e.title}</b><small>{e.location}</small></div></div>) : <p className="text-sm text-gray-500">Sem atividades hoje. Bom descanso!</p>}
            </Card>
          </div>
        )}

        {tab === 'agenda' && (
          <div className="space-y-3">
            <h1 className="text-xl font-extrabold">Agenda</h1>
            {v.upcoming.length ? v.upcoming.map((e) => (
              <div key={e.id} className="sq-card p-3 flex gap-3">
                <div className="text-center w-12"><b className="block text-lg">{new Date(e.starts_at).getDate()}</b><small className="text-[10px] uppercase text-gray-500">{new Date(e.starts_at).toLocaleDateString('pt-BR', { weekday: 'short' })}</small></div>
                <div className="flex-1"><b>{e.title}</b><p className="text-xs text-gray-500">{new Date(e.starts_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} · {e.location}</p>{e.details?.checklist?.length > 0 && <p className="text-xs text-gray-400 mt-1">Levar: {e.details.checklist.join(', ')}</p>}</div>
              </div>
            )) : <Empty title="Agenda vazia" />}
          </div>
        )}

        {tab === 'nutricao' && (
          <div className="space-y-3">
            <h1 className="text-xl font-extrabold">Meu plano alimentar</h1>
            {v.plan ? (<>
              <div className="sq-card p-4 grid grid-cols-4 gap-2 text-center">
                <div><b className="block">{v.plan.kcal}</b><small className="text-[10px] text-gray-500">kcal</small></div><div><b className="block">{v.plan.protein_g}g</b><small className="text-[10px] text-gray-500">proteína</small></div><div><b className="block">{v.plan.carbs_g}g</b><small className="text-[10px] text-gray-500">carbo</small></div><div><b className="block">{(v.plan.water_target_ml / 1000).toFixed(1)}L</b><small className="text-[10px] text-gray-500">água</small></div>
              </div>
              <div className="sq-card p-3"><p className="text-xs text-gray-500 mb-2">Água hoje</p><Meter value={v.dToday?.water_ml || 0} max={v.plan.water_target_ml} color="#338ced" /><p className="text-xs mt-1">{v.dToday?.water_ml || 0} / {v.plan.water_target_ml} ml</p></div>
              <Card title="Refeições">{v.plan.meals.map((m, i) => <div key={i} className="list-row"><b className="w-12 text-pitch-400 text-xs">{m.time}</b><div className="grow"><b>{m.name}</b><small className="whitespace-normal">{m.items}</small></div></div>)}</Card>
              {Object.entries(v.plan.strategies || {}).filter(([, t]) => t).length > 0 && <Card title="Estratégias">{Object.entries(v.plan.strategies).filter(([, t]) => t).map(([k, t]) => <div key={k} className="mb-2"><p className="text-[11px] uppercase font-bold text-gray-500">{k.replaceAll('_', ' ')}</p><p className="text-sm">{t}</p></div>)}</Card>}
              <button className="btn-primary w-full" onClick={() => setModal('daily')}>Registrar refeições e água de hoje</button>
            </>) : <Empty title="Você ainda não tem plano alimentar" text="A nutricionista vai liberar em breve." />}
          </div>
        )}

        {tab === 'avaliacoes' && (
          <div className="space-y-3">
            <h1 className="text-xl font-extrabold">Minhas avaliações</h1>
            {data.assessments[0] ? (
              <Card title="Avaliação física" subtitle={new Date(data.assessments[0].assessed_on + 'T12:00').toLocaleDateString('pt-BR')}>
                {[['Salto vertical', 'cmj_cm', 'cm'], ['Sprint 30 m', 'sprint_30m_s', 's'], ['Yo-Yo IR1', 'yoyo_m', 'm'], ['% gordura', 'body_fat_pct', '%'], ['Peso', 'weight_kg', 'kg']].map(([l, k, u]) => {
                  const prev = data.assessments[1]?.[k]; const cur = data.assessments[0][k]
                  return <div key={k} className="list-row"><div className="grow"><b>{l}</b></div><span className="tabular-nums">{cur ?? '—'} {u}</span>{prev != null && cur != null && cur !== prev && <small className="w-14 text-right" style={{ color: '#9c9c9c' }}>{cur > prev ? '▲' : '▼'} {Math.abs(Math.round((cur - prev) * 100) / 100)}</small>}</div>
                })}
              </Card>
            ) : <Empty title="Sem avaliação física" />}
            {data.evals[0] && <Card title="Avaliação técnica" subtitle={`Média ${data.evals[0].overall}/5`}>{FUNDAMENTALS.map(([k, l]) => <div key={k} className="flex items-center gap-3 py-1"><span className="w-32 text-sm">{l}</span><div className="flex-1"><Meter value={data.evals[0].fundamentals?.[k] || 0} max={5} /></div></div>)}</Card>}
          </div>
        )}

        {tab === 'perfil' && (
          <div className="space-y-3">
            <h1 className="text-xl font-extrabold">Perfil</h1>
            <div className="sq-card p-4 flex items-center gap-3"><PlayerAvatar name={data.me.name} size={52} /><div><b>{data.me.name}</b><p className="text-sm text-gray-500">{data.me.primary_position} · {data.me.internal_id}</p></div></div>
            <div className="sq-card p-4 text-sm text-gray-400 space-y-1"><p>Seus dados são vistos apenas pelos profissionais responsáveis por cada área.</p><p>Informações médicas e psicológicas têm acesso ainda mais restrito.</p></div>
            <button className="btn-secondary w-full" onClick={signOut}><LogOut size={16} /> Sair</button>
          </div>
        )}
      </div>

      <nav className="athlete-nav"><div>{nav.map(([k, l, I]) => <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}><I size={20} />{l}</button>)}</div></nav>

      {modal === 'wellness' && <WellnessForm self playerId={playerId} onClose={() => setModal(null)} onSaved={reload} />}
      {modal === 'pain' && <PainModal playerId={playerId} existing={v.wToday} onClose={() => setModal(null)} onSaved={reload} />}
      {modal === 'daily' && <NutritionDailyForm playerId={playerId} current={v.dToday} onClose={() => setModal(null)} onSaved={reload} />}
      {modal?.rpe && <RpeModal event={modal.rpe} onClose={() => setModal(null)} onSaved={reload} />}
    </>
  )
}

function RpeModal({ event, onClose, onSaved }) {
  const [rpe, setRpe] = useState(6)
  const [min, setMin] = useState(event.planned_duration_min || 90)
  const labels = ['Repouso', 'Muito, muito leve', 'Muito leve', 'Moderado', 'Um pouco difícil', 'Difícil', 'Difícil+', 'Muito difícil', 'Muito difícil+', 'Quase máximo', 'Máximo']
  const save = async () => {
    try { await api.submitRpe(event.id, rpe, Number(min)); notify.success('PSE registrada. Bom descanso!'); onSaved(); onClose() } catch (e) { notify.error(e.message) }
  }
  return (
    <Modal title="Qual foi a dificuldade do treino?" onClose={onClose} footer={<button className="btn-primary w-full" onClick={save}>Enviar</button>}>
      <p className="text-sm text-gray-400 mb-3">{event.title}</p>
      <div className="text-center mb-3"><b className="text-4xl">{rpe}</b><p className="text-sm text-pitch-300">{labels[rpe]}</p></div>
      <input type="range" min="0" max="10" value={rpe} onChange={(e) => setRpe(Number(e.target.value))} className="w-full" aria-label="PSE de 0 a 10" />
      <label className="sq-field mt-4"><span>Minutos que você treinou</span><input type="number" value={min} onChange={(e) => setMin(e.target.value)} /></label>
    </Modal>
  )
}

function PainModal({ playerId, existing, onClose, onSaved }) {
  const [where, setWhere] = useState('')
  const [level, setLevel] = useState(3)
  const save = async () => {
    try {
      await api.upsert('wellness_checkins', { ...(existing || {}), id: undefined, recovery_score: undefined, player_id: playerId, checkin_date: todayISO(), moment: existing ? existing.moment : 'pre', pain: true, pain_location: where, notes: `Intensidade informada: ${level}/5`, ...(existing ? {} : { soreness: Math.max(1, 6 - level) }) }, 'player_id,checkin_date,moment')
      notify.success('Fisioterapia avisada. Procure o departamento antes do treino.'); onSaved(); onClose()
    } catch (e) { notify.error(e.message) }
  }
  return (
    <Modal title="Comunicar dor" onClose={onClose} footer={<button className="btn-primary w-full" onClick={save} disabled={!where}>Enviar para a fisioterapia</button>}>
      <label className="sq-field"><span>Onde está doendo?</span><input value={where} onChange={(e) => setWhere(e.target.value)} placeholder="Ex.: posterior da coxa esquerda" /></label>
      <p className="text-xs font-semibold text-gray-400 mt-4 mb-1.5">Intensidade</p><Scale value={level} onChange={setLevel} labels={['Leve', 'Forte']} />
      <p className="text-[11px] text-gray-500 mt-3">Isto não substitui a avaliação de um profissional. Em caso de dor forte, procure o departamento médico.</p>
    </Modal>
  )
}

