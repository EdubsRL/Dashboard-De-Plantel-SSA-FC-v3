import { useState } from 'react'
import { Modal, Field, Scale } from '../ui'
import { api } from '../../services/data'
import { notify } from '../../lib/notify'
import { STAGES, todayISO, localISO } from '../../lib/analytics'

const localISODate = (iso) => localISO(new Date(iso))

/** Modal de formulário genérico: cuida de salvar, erros e toasts. */
function FormModal({ title, onClose, onSaved, save, children, wide, submitLabel = 'Salvar' }) {
  const [busy, setBusy] = useState(false)
  const submit = async (e) => {
    e?.preventDefault()
    setBusy(true)
    try {
      const r = await save()
      notify.success('Registro salvo.')
      onSaved?.(r); onClose()
    } catch (err) {
      notify.error(err.message)
    } finally { setBusy(false) }
  }
  return (
    <Modal title={title} onClose={onClose} wide={wide}
      footer={<><button type="button" className="btn-ghost" onClick={onClose}>Cancelar</button><button type="button" className="btn-primary" onClick={submit} disabled={busy}>{busy ? 'Salvando...' : submitLabel}</button></>}>
      <form onSubmit={submit} className="space-y-4">{children}</form>
    </Modal>
  )
}

const num = (v) => (v === '' || v == null ? null : Number(v))
const useForm = (init) => {
  const [f, setF] = useState(init)
  const bind = (k, type = 'text') => ({ value: f[k] ?? '', type, onChange: (e) => setF((s) => ({ ...s, [k]: e.target.value })) })
  return [f, setF, bind]
}

export function PlayerSelect({ players, value, onChange }) {
  return (
    <Field label="Atleta">
      <select value={value || ''} onChange={(e) => onChange(e.target.value)} required>
        <option value="">Selecione...</option>
        {players.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.primary_position}</option>)}
      </select>
    </Field>
  )
}

/* ---------------------------- RECUPERAÇÃO ---------------------------- */
export const WELLNESS_ITEMS = [
  ['sleep_quality', 'Qualidade do sono', ['Péssima', 'Ótima']],
  ['fatigue', 'Fadiga', ['Muito cansado', 'Descansado']],
  ['soreness', 'Dor muscular', ['Muita dor', 'Sem dor']],
  ['stress', 'Estresse', ['Muito estressado', 'Tranquilo']],
  ['mood', 'Humor', ['Muito ruim', 'Ótimo']],
  ['readiness', 'Disposição', ['Nenhuma', 'Total']],
]

export function WellnessForm({ players, playerId, onClose, onSaved, self = false }) {
  const [f, setF] = useState({ player_id: playerId || '', sleep_hours: 8, pain: false, pain_location: '', sleep_quality: 4, fatigue: 4, soreness: 4, stress: 4, mood: 4, readiness: 4 })
  return (
    <FormModal title={self ? 'Como você está hoje?' : 'Questionário pré-treino'} onClose={onClose} onSaved={onSaved}
      save={() => api.upsert('wellness_checkins', { ...f, sleep_hours: num(f.sleep_hours), checkin_date: todayISO(), moment: 'pre', pain_location: f.pain ? f.pain_location : null }, 'player_id,checkin_date,moment')}>
      {!self && <PlayerSelect players={players} value={f.player_id} onChange={(v) => setF((s) => ({ ...s, player_id: v }))} />}
      <Field label="Horas dormidas"><input type="number" step="0.5" min="0" max="16" value={f.sleep_hours} onChange={(e) => setF((s) => ({ ...s, sleep_hours: e.target.value }))} /></Field>
      {WELLNESS_ITEMS.map(([k, label, ends]) => (
        <div key={k}><p className="text-xs font-semibold text-gray-400 mb-1.5">{label}</p><Scale value={f[k]} onChange={(v) => setF((s) => ({ ...s, [k]: v }))} labels={ends} /></div>
      ))}
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.pain} onChange={(e) => setF((s) => ({ ...s, pain: e.target.checked }))} /> Sinto dor localizada</label>
      {f.pain && <Field label="Onde dói?"><input value={f.pain_location} onChange={(e) => setF((s) => ({ ...s, pain_location: e.target.value }))} placeholder="Ex.: joelho direito" /></Field>}
    </FormModal>
  )
}

/* ---------------------------- PERFORMANCE ---------------------------- */
export function AssessmentForm({ players, playerId, onClose, onSaved }) {
  const [f, setF, bind] = useForm({ player_id: playerId || '', assessed_on: todayISO() })
  const fields = [['weight_kg', 'Peso (kg)'], ['height_cm', 'Altura (cm)'], ['body_fat_pct', '% gordura'], ['cmj_cm', 'Salto vertical CMJ (cm)'], ['sprint_10m_s', 'Sprint 10 m (s)'], ['sprint_30m_s', 'Sprint 30 m (s)'], ['agility_s', 'Agilidade (s)'], ['yoyo_m', 'Yo-Yo IR1 (m)'], ['vo2max', 'VO₂máx']]
  return (
    <FormModal title="Avaliação física" wide onClose={onClose} onSaved={onSaved}
      save={() => api.insert('physical_assessments', { ...Object.fromEntries(Object.entries(f).map(([k, v]) => [k, ['player_id', 'assessed_on', 'notes'].includes(k) ? v : num(v)])) })}>
      <div className="form-grid">
        <PlayerSelect players={players} value={f.player_id} onChange={(v) => setF((s) => ({ ...s, player_id: v }))} />
        <Field label="Data"><input {...bind('assessed_on', 'date')} /></Field>
        {fields.map(([k, l]) => <Field key={k} label={l}><input {...bind(k, 'number')} step="0.01" /></Field>)}
      </div>
      <Field label="Observações"><textarea {...bind('notes')} /></Field>
    </FormModal>
  )
}

export function LoadSheet({ event, players, existing = [], onClose, onSaved }) {
  const init = Object.fromEntries(players.map((p) => {
    const ex = existing.find((l) => l.player_id === p.id)
    return [p.id, { attended: ex ? ex.attended !== false : true, minutes: ex?.minutes ?? event.planned_duration_min ?? 90, rpe: ex?.rpe ?? '' }]
  }))
  const [rows, setRows] = useState(init)
  const set = (id, k, v) => setRows((r) => ({ ...r, [id]: { ...r[id], [k]: v } }))
  return (
    <FormModal title={`Carga da sessão — ${event.title}`} wide onClose={onClose} onSaved={onSaved} submitLabel="Salvar cargas"
      save={async () => {
        const list = Object.entries(rows).filter(([, r]) => r.attended && r.rpe !== '')
        for (const [pid, r] of list) await api.upsert('session_loads', { event_id: event.id, player_id: pid, attended: true, minutes: num(r.minutes), rpe: num(r.rpe) }, 'event_id,player_id')
        return list.length
      }}>
      <p className="text-xs text-gray-500">Carga interna = PSE (0–10, escala CR-10) × minutos. Atletas sem PSE não são salvos.</p>
      <div className="table-scroll" style={{ maxHeight: 420 }}>
        <table className="sq-table">
          <thead><tr><th>Atleta</th><th>Presente</th><th>Minutos</th><th>PSE</th><th className="num">Carga</th></tr></thead>
          <tbody>{players.map((p) => {
            const r = rows[p.id]
            return (
              <tr key={p.id}>
                <td className="font-semibold">{p.name}</td>
                <td><input type="checkbox" checked={r.attended} onChange={(e) => set(p.id, 'attended', e.target.checked)} /></td>
                <td><input className="sq-input" style={{ width: 80, minHeight: 32 }} type="number" value={r.minutes} onChange={(e) => set(p.id, 'minutes', e.target.value)} /></td>
                <td><input className="sq-input" style={{ width: 70, minHeight: 32 }} type="number" min="0" max="10" value={r.rpe} onChange={(e) => set(p.id, 'rpe', e.target.value)} /></td>
                <td className="num">{r.rpe !== '' ? (Number(r.minutes) || 0) * Number(r.rpe) : '—'}</td>
              </tr>
            )
          })}</tbody>
        </table>
      </div>
    </FormModal>
  )
}

/* ------------------------------- TÉCNICO ------------------------------ */
export const FUNDAMENTALS = [['passe', 'Passe'], ['dominio', 'Domínio'], ['finalizacao', 'Finalização'], ['drible', 'Drible'], ['cabeceio', 'Cabeceio'], ['marcacao', 'Marcação'], ['visao_de_jogo', 'Visão de jogo'], ['tomada_de_decisao', 'Tomada de decisão']]
export function TechEvalForm({ players, playerId, onClose, onSaved }) {
  const [pid, setPid] = useState(playerId || '')
  const [vals, setVals] = useState(Object.fromEntries(FUNDAMENTALS.map(([k]) => [k, 3])))
  const [notes, setNotes] = useState('')
  return (
    <FormModal title="Avaliação técnica por fundamento" onClose={onClose} onSaved={onSaved}
      save={() => {
        const v = Object.values(vals)
        return api.insert('technical_evaluations', { player_id: pid, evaluated_on: todayISO(), fundamentals: vals, overall: Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10, notes })
      }}>
      {!playerId && <PlayerSelect players={players} value={pid} onChange={setPid} />}
      {FUNDAMENTALS.map(([k, l]) => <div key={k}><p className="text-xs font-semibold text-gray-400 mb-1.5">{l}</p><Scale value={vals[k]} onChange={(v) => setVals((s) => ({ ...s, [k]: v }))} labels={['Fraco', 'Excelente']} /></div>)}
      <Field label="Observações do treinador"><textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
    </FormModal>
  )
}

/* -------------------------------- SAÚDE ------------------------------- */
export function InjuryForm({ players, playerId, onClose, onSaved }) {
  const [f, setF, bind] = useForm({ player_id: playerId || '', injury_date: todayISO(), type: 'Muscular', body_location: '', side: 'Direito', mechanism: 'Sem contato', severity: 'leve', diagnosis: '', expected_return: '' })
  return (
    <FormModal title="Registrar lesão" wide onClose={onClose} onSaved={onSaved}
      save={() => api.insert('injuries', { ...f, expected_return: f.expected_return || null, stage: 'lesao' })}>
      <div className="form-grid">
        <PlayerSelect players={players} value={f.player_id} onChange={(v) => setF((s) => ({ ...s, player_id: v }))} />
        <Field label="Data"><input {...bind('injury_date', 'date')} /></Field>
        <Field label="Tipo"><select {...bind('type')}>{['Muscular', 'Ligamentar', 'Tendínea', 'Óssea', 'Contusão', 'Articular', 'Outra'].map((x) => <option key={x}>{x}</option>)}</select></Field>
        <Field label="Local"><input {...bind('body_location')} placeholder="Ex.: posterior de coxa" required /></Field>
        <Field label="Lado"><select {...bind('side')}>{['Direito', 'Esquerdo', 'Bilateral'].map((x) => <option key={x}>{x}</option>)}</select></Field>
        <Field label="Mecanismo"><select {...bind('mechanism')}>{['Sem contato', 'Contato', 'Sobrecarga', 'Trauma direto'].map((x) => <option key={x}>{x}</option>)}</select></Field>
        <Field label="Gravidade"><select {...bind('severity')}>{['leve', 'moderada', 'grave'].map((x) => <option key={x}>{x}</option>)}</select></Field>
        <Field label="Previsão de retorno"><input {...bind('expected_return', 'date')} /></Field>
      </div>
      <Field label="Diagnóstico"><textarea {...bind('diagnosis')} /></Field>
    </FormModal>
  )
}

export function StageForm({ injury, onClose, onSaved }) {
  const idx = STAGES.findIndex((s) => s.key === injury.stage)
  const [stage, setStage] = useState(STAGES[Math.min(idx + 1, STAGES.length - 1)].key)
  const [notes, setNotes] = useState('')
  return (
    <FormModal title="Validar etapa do retorno ao esporte" onClose={onClose} onSaved={onSaved} submitLabel="Validar etapa"
      save={() => api.advanceStage(injury.id, stage, notes)}>
      <p className="text-sm text-gray-400">Etapa atual: <b className="text-white">{STAGES[idx]?.label}</b>. A validação fica registrada com seu nome e função.</p>
      <Field label="Nova etapa"><select value={stage} onChange={(e) => setStage(e.target.value)}>{STAGES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select></Field>
      <Field label="Observações"><textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Critérios atingidos, testes realizados..." /></Field>
    </FormModal>
  )
}

export function TreatmentForm({ injury, onClose, onSaved }) {
  const [f, , bind] = useForm({ treated_on: todayISO(), procedures: '', exercises: '', frequency: '', pain_0_10: '', rom: '', strength: '', notes: '' })
  return (
    <FormModal title="Sessão de tratamento" wide onClose={onClose} onSaved={onSaved}
      save={() => api.insert('treatments', { ...f, pain_0_10: num(f.pain_0_10), injury_id: injury.id, player_id: injury.player_id })}>
      <div className="form-grid">
        <Field label="Data"><input {...bind('treated_on', 'date')} /></Field>
        <Field label="Dor (0–10)"><input {...bind('pain_0_10', 'number')} min="0" max="10" /></Field>
        <Field label="Amplitude de movimento"><input {...bind('rom')} /></Field>
        <Field label="Força"><input {...bind('strength')} /></Field>
        <Field label="Frequência"><input {...bind('frequency')} placeholder="Ex.: 5x/semana" /></Field>
      </div>
      <Field label="Procedimentos"><textarea {...bind('procedures')} /></Field>
      <Field label="Exercícios"><textarea {...bind('exercises')} /></Field>
      <Field label="Observações"><textarea {...bind('notes')} /></Field>
    </FormModal>
  )
}

export function MedicalRecordForm({ players, playerId, onClose, onSaved }) {
  const [f, setF, bind] = useForm({ player_id: playerId || '', kind: 'consulta', recorded_on: todayISO(), complaint: '', diagnosis: '', conduct: '', clearance: 'liberado', restrictions: '', notes: '' })
  return (
    <FormModal title="Registro no prontuário" wide onClose={onClose} onSaved={onSaved} save={() => api.insert('medical_records', f)}>
      <div className="form-grid">
        <PlayerSelect players={players} value={f.player_id} onChange={(v) => setF((s) => ({ ...s, player_id: v }))} />
        <Field label="Tipo"><select {...bind('kind')}>{[['consulta', 'Consulta'], ['historico', 'Histórico'], ['doenca', 'Doença'], ['cirurgia', 'Cirurgia'], ['medicamento', 'Medicamento'], ['alergia', 'Alergia']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
        <Field label="Data"><input {...bind('recorded_on', 'date')} /></Field>
        <Field label="Liberação"><select {...bind('clearance')}><option value="liberado">Liberado</option><option value="liberado_com_restricao">Liberado com restrição</option><option value="nao_liberado">Não liberado</option></select></Field>
      </div>
      <Field label="Queixa"><input {...bind('complaint')} /></Field>
      <Field label="Diagnóstico"><textarea {...bind('diagnosis')} /></Field>
      <Field label="Conduta"><textarea {...bind('conduct')} /></Field>
      <Field label="Restrições"><input {...bind('restrictions')} /></Field>
    </FormModal>
  )
}

export function ExamForm({ players, playerId, onClose, onSaved }) {
  const [f, setF, bind] = useForm({ player_id: playerId || '', category: 'hemograma', name: '', scheduled_on: todayISO(), status: 'pendente', result_summary: '' })
  return (
    <FormModal title="Exame" onClose={onClose} onSaved={onSaved} save={() => api.insert('medical_exams', { ...f, done_on: f.status === 'realizado' ? todayISO() : null })}>
      <PlayerSelect players={players} value={f.player_id} onChange={(v) => setF((s) => ({ ...s, player_id: v }))} />
      <div className="form-grid">
        <Field label="Categoria"><select {...bind('category')}>{[['hemograma', 'Hemograma'], ['bioquimico', 'Bioquímico'], ['cardiologico', 'Cardiológico'], ['ortopedico', 'Ortopédico'], ['imagem', 'Imagem'], ['outro', 'Outro']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
        <Field label="Nome do exame"><input {...bind('name')} required /></Field>
        <Field label="Data prevista"><input {...bind('scheduled_on', 'date')} /></Field>
        <Field label="Status"><select {...bind('status')}><option value="pendente">Pendente</option><option value="realizado">Realizado</option></select></Field>
      </div>
      <Field label="Resumo do resultado" hint="O arquivo (PDF/imagem) fica no bucket privado 'medical-files', acessível só à equipe médica."><textarea {...bind('result_summary')} /></Field>
    </FormModal>
  )
}

/* ------------------------------- NUTRIÇÃO ----------------------------- */
const MEALS = [['Café da manhã', '07:00'], ['Lanche', '10:00'], ['Almoço', '12:30'], ['Pré-treino', '14:30'], ['Pós-treino', '17:30'], ['Jantar', '20:00']]
export function NutritionPlanForm({ players, playerId, current, onClose, onSaved }) {
  const [f, setF, bind] = useForm({
    player_id: playerId || current?.player_id || '', kcal: current?.kcal || 2800, protein_g: current?.protein_g || 120, carbs_g: current?.carbs_g || 380, fat_g: current?.fat_g || 80, water_target_ml: current?.water_target_ml || 3000,
    meals: current?.meals?.length ? current.meals : MEALS.map(([name, time]) => ({ name, time, items: '' })),
    strategies: { pre_treino: '', pos_treino: '', pre_jogo: '', pos_jogo: '', viagem: '', concentracao: '', ...(current?.strategies || {}) },
  })
  const setMeal = (i, k, v) => setF((s) => ({ ...s, meals: s.meals.map((m, j) => (j === i ? { ...m, [k]: v } : m)) }))
  return (
    <FormModal title="Plano alimentar" wide onClose={onClose} onSaved={onSaved}
      save={async () => {
        if (current?.id) await api.update('nutrition_plans', current.id, { active: false })
        return api.insert('nutrition_plans', { player_id: f.player_id, valid_from: todayISO(), active: true, kcal: num(f.kcal), protein_g: num(f.protein_g), carbs_g: num(f.carbs_g), fat_g: num(f.fat_g), water_target_ml: num(f.water_target_ml), meals: f.meals, strategies: f.strategies })
      }}>
      <div className="form-grid">
        {!playerId && <PlayerSelect players={players} value={f.player_id} onChange={(v) => setF((s) => ({ ...s, player_id: v }))} />}
        <Field label="Calorias (kcal)"><input {...bind('kcal', 'number')} /></Field>
        <Field label="Proteínas (g)"><input {...bind('protein_g', 'number')} /></Field>
        <Field label="Carboidratos (g)"><input {...bind('carbs_g', 'number')} /></Field>
        <Field label="Gorduras (g)"><input {...bind('fat_g', 'number')} /></Field>
        <Field label="Meta de água (ml)"><input {...bind('water_target_ml', 'number')} /></Field>
      </div>
      <p className="text-xs font-bold uppercase tracking-wider text-gray-500 pt-2">Distribuição das refeições</p>
      {f.meals.map((m, i) => (
        <div key={i} className="grid grid-cols-[1fr_90px_2fr] gap-2">
          <input className="sq-input" value={m.name} onChange={(e) => setMeal(i, 'name', e.target.value)} />
          <input className="sq-input" type="time" value={m.time} onChange={(e) => setMeal(i, 'time', e.target.value)} />
          <input className="sq-input" value={m.items} onChange={(e) => setMeal(i, 'items', e.target.value)} placeholder="Alimentos e quantidades" />
        </div>
      ))}
      <p className="text-xs font-bold uppercase tracking-wider text-gray-500 pt-2">Estratégias</p>
      <div className="form-grid">
        {[['pre_treino', 'Pré-treino'], ['pos_treino', 'Pós-treino'], ['pre_jogo', 'Pré-jogo'], ['pos_jogo', 'Pós-jogo'], ['viagem', 'Viagem'], ['concentracao', 'Concentração']].map(([k, l]) => (
          <Field key={k} label={l}><textarea value={f.strategies[k]} onChange={(e) => setF((s) => ({ ...s, strategies: { ...s.strategies, [k]: e.target.value } }))} /></Field>
        ))}
      </div>
    </FormModal>
  )
}

export function NutritionDailyForm({ playerId, current, onClose, onSaved }) {
  const [f, setF] = useState({ cafe: '', almoco: '', lanche: '', jantar: '', pre_treino: '', pos_treino: '', ...(current?.meals || {}) })
  const [water, setWater] = useState(current?.water_ml || 0)
  const [urine, setUrine] = useState(current?.urine_color || 2)
  const [hunger, setHunger] = useState(current?.hunger || 3)
  const [energy, setEnergy] = useState(current?.energy || 4)
  return (
    <FormModal title="Registro alimentar de hoje" onClose={onClose} onSaved={onSaved}
      save={() => api.upsert('nutrition_daily', { player_id: playerId, log_date: todayISO(), meals: f, water_ml: Number(water), urine_color: urine, hunger, energy }, 'player_id,log_date')}>
      {[['cafe', 'Café da manhã'], ['almoco', 'Almoço'], ['lanche', 'Lanche'], ['pre_treino', 'Pré-treino'], ['pos_treino', 'Pós-treino'], ['jantar', 'Jantar']].map(([k, l]) => (
        <Field key={k} label={l}><input value={f[k]} onChange={(e) => setF((s) => ({ ...s, [k]: e.target.value }))} placeholder="O que você comeu?" /></Field>
      ))}
      <Field label={`Água hoje: ${water} ml`}><input type="range" min="0" max="5000" step="250" value={water} onChange={(e) => setWater(e.target.value)} /></Field>
      <div><p className="text-xs font-semibold text-gray-400 mb-1.5">Cor da urina (1 = clara, 8 = escura)</p>
        <div className="scale" style={{ gridTemplateColumns: 'repeat(8,1fr)' }}>
          {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => <button key={n} type="button" onClick={() => setUrine(n)} className={urine === n ? 'on' : ''} style={{ background: urine === n ? undefined : `hsl(${55 - n * 4} ${40 + n * 6}% ${88 - n * 7}%)`, color: '#111' }}>{n}</button>)}
        </div>
      </div>
      <div><p className="text-xs font-semibold text-gray-400 mb-1.5">Fome</p><Scale value={hunger} onChange={setHunger} labels={['Nenhuma', 'Muita']} /></div>
      <div><p className="text-xs font-semibold text-gray-400 mb-1.5">Energia</p><Scale value={energy} onChange={setEnergy} labels={['Sem energia', 'Muita energia']} /></div>
    </FormModal>
  )
}

/* ------------------------------ PSICOLOGIA ---------------------------- */
export function PsychForm({ players, playerId, onClose, onSaved }) {
  const [pid, setPid] = useState(playerId || '')
  const [v, setV] = useState({ mood: 3, stress: 3, anxiety: 3, motivation: 3, confidence: 3, sleep: 3 })
  const [notes, setNotes] = useState('')
  return (
    <FormModal title="Acompanhamento psicológico" onClose={onClose} onSaved={onSaved} save={() => api.insert('psych_sessions', { player_id: pid, session_date: todayISO(), ...v, notes })}>
      {!playerId && <PlayerSelect players={players} value={pid} onChange={setPid} />}
      {[['mood', 'Humor'], ['stress', 'Estresse'], ['anxiety', 'Ansiedade'], ['motivation', 'Motivação'], ['confidence', 'Confiança'], ['sleep', 'Sono']].map(([k, l]) => (
        <div key={k}><p className="text-xs font-semibold text-gray-400 mb-1.5">{l}</p><Scale value={v[k]} onChange={(x) => setV((s) => ({ ...s, [k]: x }))} labels={['Baixo', 'Alto']} /></div>
      ))}
      <Field label="Anotações (visíveis apenas para psicologia)"><textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
    </FormModal>
  )
}

/* ------------------------------ CALENDÁRIO ---------------------------- */
export const EVENT_TYPES = { treino: 'Treino', jogo: 'Jogo', recuperacao: 'Recuperação', viagem: 'Viagem', concentracao: 'Concentração', avaliacao: 'Avaliação', consulta: 'Consulta', fisioterapia: 'Fisioterapia', reuniao: 'Reunião', folga: 'Folga', competicao: 'Competição' }
export const COMPETITIONS = ['Baianão 2027', 'Copa do Brasil 2027', 'Série D 2027', 'Copa do Nordeste', 'Amistoso', 'Baiano Sub-20', 'Copa SP Jr.']
const hhmm = (iso) => { const d = new Date(iso); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }

/** Cria ou edita um evento. Para jogos: adversário, competição, mando e local. */
export function EventForm({ clubId, plantelId, date, initial, preset, onClose, onSaved }) {
  const ev = initial || null
  const det = ev?.details || {}
  const [f, setF, bind] = useForm({
    type: ev?.type || preset?.type || 'treino', title: ev?.title || '', date: ev ? localISODate(ev.starts_at) : date || todayISO(),
    start: ev ? hhmm(ev.starts_at) : preset?.start || '08:00', end: ev?.ends_at ? hhmm(ev.ends_at) : preset?.end || '10:00',
    location: ev?.location ?? (preset?.type === 'jogo' ? '' : 'CT'), objective: ev?.objective || '', content: ev?.content || '', cycle: ev?.cycle || '',
    planned_duration_min: ev?.planned_duration_min ?? 90, planned_rpe: ev?.planned_rpe ?? 6, opponent: ev?.opponent || '',
    visible_to_athletes: ev?.visible_to_athletes ?? true, hotel: det.hotel || '', transporte: det.transporte || '', checklist: (det.checklist || []).join(', '),
    competition: det.competicao || preset?.competition || '', mando: det.mando || 'Casa', round: det.rodada ?? '',
  })
  const isSession = ['treino', 'jogo', 'recuperacao'].includes(f.type)
  const isGame = f.type === 'jogo'
  const autoTitle = isGame && f.opponent ? (f.mando === 'Fora' ? `${f.opponent} x SSA FC` : `SSA FC x ${f.opponent}`) : EVENT_TYPES[f.type]
  const payload = () => ({
    type: f.type, title: f.title || autoTitle,
    starts_at: new Date(`${f.date}T${f.start}`).toISOString(), ends_at: f.end ? new Date(`${f.date}T${f.end}`).toISOString() : null,
    location: f.location || null, objective: f.objective || null, content: f.content || null, cycle: f.cycle || null,
    planned_duration_min: isSession ? num(f.planned_duration_min) : null, planned_rpe: isSession ? num(f.planned_rpe) : null,
    opponent: isGame ? f.opponent || null : null, visible_to_athletes: f.visible_to_athletes,
    details: {
      ...det,
      ...(f.type === 'viagem' ? { hotel: f.hotel, transporte: f.transporte, checklist: f.checklist.split(',').map((x) => x.trim()).filter(Boolean) } : {}),
      ...(isGame ? { competicao: f.competition || null, mando: f.mando, rodada: f.round === '' ? null : num(f.round) } : {}),
    },
  })
  return (
    <FormModal title={ev ? 'Editar evento' : isGame ? 'Novo jogo' : 'Novo evento'} wide onClose={onClose} onSaved={onSaved}
      save={() => (ev ? api.update('events', ev.id, payload()) : api.insert('events', { club_id: clubId, plantel_id: plantelId || null, ...payload() }))}>
      <div className="form-grid">
        <Field label="Tipo"><select {...bind('type')}>{Object.entries(EVENT_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        {isGame && <Field label="Adversário"><input {...bind('opponent')} placeholder="Ex.: Jacuipense" /></Field>}
        {isGame && <Field label="Competição"><input {...bind('competition')} list="sq-competitions" placeholder="Ex.: Baianão 2027" /></Field>}
        {isGame && <Field label="Mando"><select {...bind('mando')}><option>Casa</option><option>Fora</option><option>Neutro</option></select></Field>}
        {isGame && <Field label="Rodada"><input {...bind('round', 'number')} /></Field>}
        <Field label="Título"><input {...bind('title')} placeholder={autoTitle} /></Field>
        <Field label="Data"><input {...bind('date', 'date')} /></Field>
        <Field label="Início"><input {...bind('start', 'time')} /></Field>
        <Field label="Fim"><input {...bind('end', 'time')} /></Field>
        <Field label={isGame ? 'Local (estádio / cidade)' : 'Local'}><input {...bind('location')} placeholder={isGame ? 'Ex.: Estádio X — Cidade' : ''} /></Field>
        {isSession && !isGame && <Field label="Duração planejada (min)"><input {...bind('planned_duration_min', 'number')} /></Field>}
        {isSession && <Field label="PSE planejada (0–10)"><input {...bind('planned_rpe', 'number')} /></Field>}
        {isSession && !isGame && <Field label="Ciclo"><input {...bind('cycle')} placeholder="Microciclo 12 · Mesociclo 3" /></Field>}
      </div>
      <datalist id="sq-competitions">{COMPETITIONS.map((c) => <option key={c} value={c} />)}</datalist>
      {isSession && !isGame && <Field label="Objetivo do treino"><input {...bind('objective')} /></Field>}
      {isSession && <Field label={isGame ? 'Observações / plano de jogo' : 'Conteúdo'}><textarea {...bind('content')} /></Field>}
      {f.type === 'viagem' && <div className="form-grid"><Field label="Hotel"><input {...bind('hotel')} /></Field><Field label="Transporte"><input {...bind('transporte')} /></Field><Field label="Checklist (separe por vírgula)"><input {...bind('checklist')} /></Field></div>}
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.visible_to_athletes} onChange={(e) => setF((s) => ({ ...s, visible_to_athletes: e.target.checked }))} /> Visível no app dos atletas</label>
    </FormModal>
  )
}
