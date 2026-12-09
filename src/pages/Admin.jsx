import { useMemo, useState } from 'react'
import { UserPlus, ShieldCheck, ScrollText, Workflow, Check, Lock } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { usePlayers } from '../context/PlayersContext'
import { supabase } from '../lib/supabase'
import { api } from '../services/data'
import { notify } from '../lib/notify'
import { ROLES } from '../lib/permissions'
import { PageHeader, Card, Tabs, Empty, Badge, Modal, Field, useAsync, PlayerAvatar } from '../components/ui'
import PageLoader from '../components/feedback/PageLoader'

const MODULES = [['gestao', 'Gestão'], ['performance', 'Performance'], ['tecnico', 'Técnico'], ['saude', 'Saúde/Fisio'], ['medico', 'Prontuário'], ['nutricao', 'Nutrição'], ['recuperacao', 'Recuperação'], ['psicologia', 'Psicologia'], ['scouting', 'Scouting'], ['admin', 'Admin']]
const TABLE_LABEL = { injuries: 'Lesões', session_loads: 'Cargas', nutrition_plans: 'Plano alimentar', memberships: 'Acessos', medical_records: 'Prontuário', players: 'Atletas', wellness_checkins: 'Questionário', events: 'Calendário', scout_players: 'Scouting', scout_reports: 'Relatório de scouting', medical_exams: 'Exames', role_permissions: 'Permissões' }

export default function Admin() {
  const { clubId, matrix, reloadAccess, isDemo } = useAuth()
  const { players } = usePlayers()
  const [tab, setTab] = useState('usuarios')
  const [invite, setInvite] = useState(false)
  const members = useAsync(() => api.members(clubId), [clubId])
  const audit = useAsync(() => (tab === 'auditoria' ? api.audit(clubId) : Promise.resolve([])), [clubId, tab])
  const userName = useMemo(() => Object.fromEntries((members.data || []).map((m) => [m.user_id, m.user?.full_name || m.user?.email])), [members.data])

  const toggleActive = async (m) => {
    try { await api.update('memberships', m.id, { active: !m.active }); notify.success(m.active ? 'Acesso suspenso.' : 'Acesso reativado.'); members.reload() } catch (e) { notify.error(e.message) }
  }

  const togglePerm = async (role, module, kind) => {
    const cur = matrix[module] || { read: [], write: [] }
    const read = cur.read.includes(role); const write = cur.write.includes(role)
    const next = kind === 'read' ? { can_read: !read, can_write: !read ? write : false } : { can_read: !write ? true : read, can_write: !write }
    try {
      const { error } = await supabase.from('role_permissions').upsert([{ club_id: clubId, role, module, ...next }], { onConflict: 'club_id,role,module' })
      if (error) throw error
      notify.success('Permissão atualizada para este clube.'); reloadAccess()
    } catch (e) { notify.error(e.message) }
  }

  return (
    <div className="space-y-5 fade-in">
      <PageHeader eyebrow="Sistema" title="Administração" subtitle="Convites, perfis de acesso por departamento, trilha de auditoria e integrações (n8n/WhatsApp)."
        actions={<button className="btn-primary" onClick={() => setInvite(true)}><UserPlus size={16} /> Convidar usuário</button>} />
      <Tabs value={tab} onChange={setTab} tabs={[{ key: 'usuarios', label: 'Usuários', icon: UserPlus, count: members.data?.length }, { key: 'permissoes', label: 'Permissões', icon: ShieldCheck }, { key: 'auditoria', label: 'Auditoria', icon: ScrollText }, { key: 'integracoes', label: 'Integrações & segurança', icon: Workflow }]} />

      {tab === 'usuarios' && (
        <Card pad={false}>
          {members.loading ? <PageLoader /> : (members.data || []).length ? (
            <div className="table-scroll"><table className="sq-table">
              <thead><tr><th>Usuário</th><th>Perfil</th><th>Vínculo</th><th>Status</th><th /></tr></thead>
              <tbody>{members.data.map((m) => (
                <tr key={m.id}>
                  <td><div className="flex items-center gap-2"><PlayerAvatar name={m.user?.full_name || m.user?.email || '?'} size={28} /><div><b className="text-gray-100 text-[13px]">{m.user?.full_name || '—'}</b><small className="block text-[11px] text-gray-500">{m.user?.email}</small></div></div></td>
                  <td><Badge tone={m.role === 'admin' ? 'accent' : 'default'}>{ROLES[m.role]}</Badge></td>
                  <td className="text-xs text-gray-400">{m.player?.name ? `Atleta: ${m.player.name}` : '—'}</td>
                  <td><Badge tone={m.active ? 'ok' : 'warn'}>{m.active ? 'Ativo' : 'Suspenso'}</Badge></td>
                  <td><button className="btn-ghost text-xs" onClick={() => toggleActive(m)}>{m.active ? 'Suspender' : 'Reativar'}</button></td>
                </tr>
              ))}</tbody>
            </table></div>
          ) : <Empty title="Nenhum usuário" />}
        </Card>
      )}

      {tab === 'permissoes' && (
        <Card title="Matriz de acesso" subtitle="L = ler · E = editar. Alterações valem só para este clube e são aplicadas no banco (RLS), não apenas na tela." pad={false}>
          <div className="table-scroll"><table className="sq-table">
            <thead><tr><th>Perfil</th>{MODULES.map(([k, l]) => <th key={k} className="text-center">{l}</th>)}</tr></thead>
            <tbody>{Object.entries(ROLES).filter(([r]) => r !== 'atleta').map(([role, label]) => (
              <tr key={role}><td className="font-semibold whitespace-nowrap">{label}</td>
                {MODULES.map(([mod]) => {
                  const r = matrix[mod]?.read.includes(role); const w = matrix[mod]?.write.includes(role)
                  const locked = mod === 'admin' && role === 'admin'
                  return (
                    <td key={mod} className="text-center whitespace-nowrap">
                      <button disabled={locked || isDemo} onClick={() => togglePerm(role, mod, 'read')} className={`chip ${r ? 'on' : ''}`} style={{ padding: '2px 7px' }} title="Ler">L</button>{' '}
                      <button disabled={locked || isDemo} onClick={() => togglePerm(role, mod, 'write')} className={`chip ${w ? 'on' : ''}`} style={{ padding: '2px 7px' }} title="Editar">E</button>
                    </td>
                  )
                })}
              </tr>
            ))}</tbody>
          </table></div>
          <p className="text-[11px] text-gray-500 p-3">Atletas acessam apenas os próprios dados no app (questionários, plano alimentar, agenda, avaliações). Prontuário e psicologia nunca ficam visíveis para a diretoria por padrão.{isDemo && ' Edição desativada no modo demonstração.'}</p>
        </Card>
      )}

      {tab === 'auditoria' && (
        <Card title="Trilha de auditoria" subtitle="Quem alterou o quê e quando. Para dados clínicos, registra apenas os campos alterados — nunca o conteúdo." pad={false}>
          {audit.loading ? <PageLoader /> : (audit.data || []).length ? (
            <div className="table-scroll" style={{ maxHeight: 560 }}><table className="sq-table">
              <thead><tr><th>Quando</th><th>Quem</th><th>Ação</th><th>Área</th><th>Campos</th></tr></thead>
              <tbody>{audit.data.map((a) => <tr key={a.id}><td className="whitespace-nowrap text-xs">{new Date(a.at).toLocaleString('pt-BR')}</td><td>{userName[a.actor] || a.actor?.slice(0, 8) || 'sistema'}</td><td><Badge tone={a.action === 'DELETE' ? 'danger' : a.action === 'INSERT' ? 'ok' : 'default'}>{{ INSERT: 'Criou', UPDATE: 'Alterou', DELETE: 'Excluiu' }[a.action]}</Badge></td><td>{TABLE_LABEL[a.table_name] || a.table_name}</td><td className="text-xs text-gray-400">{a.changed_columns?.join(', ') || '—'}</td></tr>)}</tbody>
            </table></div>
          ) : <Empty title="Sem registros" />}
        </Card>
      )}

      {tab === 'integracoes' && <Integrations />}

      {invite && <InviteModal clubId={clubId} players={players} onClose={() => setInvite(false)} onSaved={members.reload} />}
    </div>
  )
}

function InviteModal({ clubId, players, onClose, onSaved }) {
  const [f, setF] = useState({ email: '', full_name: '', role: 'tecnico', player_id: '' })
  const [busy, setBusy] = useState(false)
  const save = async () => {
    if (!/^\S+@\S+\.\S+$/.test(f.email)) return notify.error('Informe um e-mail válido.')
    if (f.role === 'atleta' && !f.player_id) return notify.error('Selecione o cadastro do atleta.')
    setBusy(true)
    try { await api.invite({ ...f, club_id: clubId, player_id: f.role === 'atleta' ? f.player_id : null, redirect_to: window.location.origin }); notify.success(`Convite enviado para ${f.email}.`); onSaved(); onClose() } catch (e) { notify.error(e.message) } finally { setBusy(false) }
  }
  return (
    <Modal title="Convidar usuário" onClose={onClose} footer={<><button className="btn-ghost" onClick={onClose}>Cancelar</button><button className="btn-primary" disabled={busy} onClick={save}>{busy ? 'Enviando...' : 'Enviar convite'}</button></>}>
      <div className="space-y-3">
        <Field label="E-mail"><input type="email" value={f.email} onChange={(e) => setF((s) => ({ ...s, email: e.target.value }))} /></Field>
        <Field label="Nome"><input value={f.full_name} onChange={(e) => setF((s) => ({ ...s, full_name: e.target.value }))} /></Field>
        <Field label="Perfil"><select value={f.role} onChange={(e) => setF((s) => ({ ...s, role: e.target.value }))}>{Object.entries(ROLES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        {f.role === 'atleta' && <Field label="Cadastro do atleta"><select value={f.player_id} onChange={(e) => setF((s) => ({ ...s, player_id: e.target.value }))}><option value="">Selecione...</option>{players.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>}
        <p className="text-[11px] text-gray-500">O convite é enviado pela Edge Function "invite-user" (a chave de serviço fica só no servidor). A pessoa recebe um e-mail para criar a senha.</p>
      </div>
    </Modal>
  )
}

function Integrations() {
  const items = [
    ['Alertas diários', 'n8n roda todo dia 06:30 → gera alertas → envia os críticos por WhatsApp/e-mail para cada departamento.', 'n8n/squadia-alertas-diarios.json'],
    ['Lembrete do questionário', 'n8n às 07:00 envia lembrete por WhatsApp para atletas que ainda não responderam o pré-treino.', 'n8n/squadia-lembrete-wellness.json'],
    ['Sincronização de scouting', 'n8n às 03:00 chama a Edge Function scouting-sync (API-Football) — chave da API nunca vai para o navegador.', 'n8n/squadia-scouting-sync.json'],
  ]
  const security = [
    'Login obrigatório (Supabase Auth); cadastro público desativado — entrada só por convite',
    'Permissões aplicadas no banco (Row Level Security), testadas para cada perfil',
    'Prontuário e psicologia isolados; arquivos de exames em bucket privado',
    'Auditoria de criação/alteração/exclusão sem copiar conteúdo clínico',
    'n8n → Supabase via Edge Function com assinatura HMAC + timestamp (anti-replay) e IP/secret dedicados',
    'Chaves de serviço (service_role, API-Football, WhatsApp) somente em segredos do servidor/n8n',
    'Cabeçalhos de segurança na Vercel (CSP, HSTS, X-Frame-Options, Referrer-Policy)',
    'Consentimento LGPD do responsável legal para atletas menores de idade (ver README)',
  ]
  return (
    <div className="grid-2">
      <Card title="Automações n8n" subtitle="Fluxos prontos em /n8n — importe no seu n8n">
        {items.map(([t, d, f]) => <div key={t} className="list-row"><span className="icon-btn border border-graphite-700"><Workflow size={15} /></span><div className="grow"><b>{t}</b><small className="whitespace-normal">{d}</small><small className="text-pitch-300">{f}</small></div></div>)}
      </Card>
      <Card title="Segurança" subtitle="O que está ativo nesta versão">
        {security.map((s) => <div key={s} className="flex gap-2 py-1.5 text-sm"><Check size={16} className="text-[#0aac23] shrink-0 mt-0.5" /><span className="text-gray-300">{s}</span></div>)}
        <div className="flex gap-2 py-1.5 text-sm mt-2 text-gray-500"><Lock size={15} className="shrink-0 mt-0.5" /> A IA nunca diagnostica: organiza dados e sinaliza padrões para avaliação profissional.</div>
      </Card>
    </div>
  )
}
