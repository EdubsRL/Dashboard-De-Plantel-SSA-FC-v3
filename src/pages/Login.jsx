import { useState } from 'react'
import { LogIn, Sparkles, ArrowLeft } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { supabase, setDemoMode, friendlyError } from '../lib/supabase'
import { ROLES } from '../lib/permissions'
import { notify } from '../lib/notify'

const DEMO_HINTS = {
  admin: 'Usuários, permissões, auditoria',
  diretor: 'Visão geral do clube',
  tecnico: 'Desempenho e disponibilidade',
  preparador: 'Cargas, GPS e testes',
  nutricionista: 'Planos e registros',
  fisioterapeuta: 'Lesões e retorno',
  medico: 'Prontuário e exames',
  psicologo: 'Acompanhamento mental',
  scout: 'Mercado e observação',
  atleta: 'App do atleta (celular)',
}

export default function Login() {
  const { signIn, signInDemo, isDemo } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [forgot, setForgot] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true); setError(null)
    try {
      if (forgot) {
        const { error: err } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin })
        if (err) throw err
        notify.success('Se o e-mail estiver cadastrado, você receberá um link para redefinir a senha.')
        setForgot(false)
      } else {
        await signIn(email.trim(), password)
      }
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth-shell">
      <aside className="auth-hero">
        <div className="flex items-center gap-3">
          <img src="/ssa-fc-logo.webp" alt="" width="44" height="44" className="rounded-lg object-contain" />
          <div>
            <b className="text-lg tracking-tight">Squadia</b>
            <p className="text-xs text-gray-500 m-0">Gestão multidisciplinar do futebol</p>
          </div>
        </div>
        <div className="max-w-xl">
          <h1>Todos os departamentos.<br /><span>Um só atleta.</span></h1>
          <p className="text-gray-400 mt-4 text-[15px] leading-relaxed">
            Preparação física, saúde, nutrição, recuperação e gestão alimentando a mesma ficha —
            cada profissional vendo só o que precisa.
          </p>
        </div>
        <div className="auth-pillars">
          <div><b>Performance</b>Carga, GPS e testes</div>
          <div><b>Saúde</b>Lesões e retorno ao jogo</div>
          <div><b>Nutrição</b>Planos e hidratação</div>
          <div><b>Recuperação</b>Sono e wellness</div>
          <div><b>Scouting</b>Séries inferiores</div>
        </div>
      </aside>

      <main className="auth-panel">
        <div className="auth-box fade-in">
          {isDemo ? (
            <>
              <p className="eyebrow text-[11px] font-extrabold tracking-[.16em] uppercase text-pitch-400">Modo demonstração</p>
              <h2 className="text-2xl font-extrabold tracking-tight mt-1 mb-1">Escolha um perfil</h2>
              <p className="text-sm text-gray-400 mb-5">Dados fictícios. Cada perfil vê apenas os módulos permitidos — experimente trocar.</p>
              <div className="role-grid">
                {Object.entries(ROLES).map(([key, label]) => (
                  <button key={key} type="button" onClick={() => signInDemo(key)}>
                    {label}<small>{DEMO_HINTS[key]}</small>
                  </button>
                ))}
              </div>
              <button type="button" className="btn-ghost mt-5 w-full" onClick={() => setDemoMode(false)}>
                <ArrowLeft size={15} /> Sair da demonstração
              </button>
            </>
          ) : (
            <>
              <h2 className="text-2xl font-extrabold tracking-tight mb-1">{forgot ? 'Recuperar senha' : 'Entrar'}</h2>
              <p className="text-sm text-gray-400 mb-6">{forgot ? 'Enviaremos um link para o seu e-mail.' : 'Acesso restrito a profissionais e atletas convidados pelo clube.'}</p>
              <form onSubmit={submit} className="space-y-3">
                <label className="sq-field"><span>E-mail</span>
                  <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
                </label>
                {!forgot && (
                  <label className="sq-field"><span>Senha</span>
                    <input type="password" autoComplete="current-password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} />
                  </label>
                )}
                {error && <p className="text-sm text-red-400" role="alert">{error}</p>}
                <button type="submit" className="btn-primary w-full" disabled={busy}>
                  <LogIn size={16} /> {busy ? 'Aguarde...' : forgot ? 'Enviar link' : 'Entrar'}
                </button>
              </form>
              <button type="button" className="btn-ghost mt-2 w-full" onClick={() => { setForgot((v) => !v); setError(null) }}>
                {forgot ? 'Voltar ao login' : 'Esqueci minha senha'}
              </button>
              <div className="mt-8 pt-6 border-t border-graphite-800">
                <button type="button" className="btn-secondary w-full" onClick={() => setDemoMode(true)}>
                  <Sparkles size={16} /> Explorar demonstração
                </button>
                <p className="text-[11px] text-gray-500 mt-2 text-center">Dados fictícios, sem acesso ao banco do clube.</p>
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  )
}

export function NoAccess() {
  const { signOut, user, reloadAccess, accessError } = useAuth()
  const [busy, setBusy] = useState(false)
  const bootstrap = async () => {
    setBusy(true)
    const { error } = await supabase.rpc('bootstrap_club_admin', {})
    setBusy(false)
    if (error) notify.error(friendlyError(error))
    else { notify.success('Você agora é administrador do clube.'); reloadAccess() }
  }
  return (
    <div className="auth-panel min-h-screen">
      <div className="auth-box sq-card p-6 text-center">
        <h2 className="text-xl font-bold mb-2">Sem acesso a nenhum clube</h2>
        <p className="text-sm text-gray-400 mb-4">
          {accessError || `A conta ${user?.email} ainda não foi vinculada a um clube. Peça ao administrador um convite.`}
        </p>
        <div className="flex flex-col gap-2">
          <button type="button" className="btn-secondary" onClick={bootstrap} disabled={busy}>Sou o primeiro usuário — configurar como administrador</button>
          <button type="button" className="btn-ghost" onClick={signOut}>Sair</button>
        </div>
      </div>
    </div>
  )
}

export function SetPassword() {
  const { setPassword, signOut, user } = useAuth()
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const submit = async (e) => {
    e.preventDefault()
    if (pw.length < 8) { setError('Use pelo menos 8 caracteres.'); return }
    if (pw !== pw2) { setError('As senhas não conferem.'); return }
    setBusy(true); setError(null)
    try { await setPassword(pw); notify.success('Senha definida. Use-a nos próximos acessos.') } catch (err) { setError(err.message) } finally { setBusy(false) }
  }
  return (
    <div className="auth-panel min-h-screen">
      <div className="auth-box sq-card p-6">
        <h2 className="text-xl font-bold mb-1">Defina sua senha</h2>
        <p className="text-sm text-gray-400 mb-5">Você entrou pelo link do e-mail como <b>{user?.email}</b>. Crie uma senha para os próximos acessos.</p>
        <form onSubmit={submit} className="space-y-3">
          <label className="sq-field"><span>Nova senha</span>
            <input type="password" autoComplete="new-password" required minLength={8} value={pw} onChange={(e) => setPw(e.target.value)} />
          </label>
          <label className="sq-field"><span>Confirmar senha</span>
            <input type="password" autoComplete="new-password" required minLength={8} value={pw2} onChange={(e) => setPw2(e.target.value)} />
          </label>
          {error && <p className="text-sm text-red-400" role="alert">{error}</p>}
          <button type="submit" className="btn-primary w-full" disabled={busy}>{busy ? 'Salvando...' : 'Salvar senha'}</button>
        </form>
        <button type="button" className="btn-ghost mt-2 w-full" onClick={signOut}>Sair</button>
      </div>
    </div>
  )
}
