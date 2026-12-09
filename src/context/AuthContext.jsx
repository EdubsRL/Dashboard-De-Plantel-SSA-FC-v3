import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { supabase, isDemoMode, friendlyError } from '../lib/supabase'
import { DEFAULT_MATRIX, matrixFromRows, canWith } from '../lib/permissions'

const AuthContext = createContext(null)
const CLUB_KEY = 'squadia:club'

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [ready, setReady] = useState(false)
  const [memberships, setMemberships] = useState([])
  const [clubs, setClubs] = useState([])
  const [profile, setProfile] = useState(null)
  const [matrix, setMatrix] = useState(DEFAULT_MATRIX)
  const [activeClubId, setActiveClubId] = useState(() => {
    try { return localStorage.getItem(CLUB_KEY) } catch { return null }
  })
  const [loadingAccess, setLoadingAccess] = useState(false)
  const [accessError, setAccessError] = useState(null)
  // Link de convite/recuperação: a pessoa entra sem senha e precisa definir uma
  const [recovering, setRecovering] = useState(() => {
    try { return /type=(recovery|invite)/.test(window.location.hash) } catch { return false }
  })

  useEffect(() => {
    if (!supabase) { setReady(true); return }
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true) })
    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === 'PASSWORD_RECOVERY') setRecovering(true)
      setSession(s)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  const loadAccess = useCallback(async () => {
    if (!session?.user) { setMemberships([]); setClubs([]); setProfile(null); return }
    setLoadingAccess(true); setAccessError(null)
    try {
      const [mem, clb, prof, perms] = await Promise.all([
        supabase.from('memberships').select('*').eq('user_id', session.user.id).eq('active', true),
        supabase.from('clubs').select('*').order('name'),
        supabase.from('users').select('*').eq('id', session.user.id).maybeSingle(),
        supabase.from('role_permissions').select('*'),
      ])
      if (mem.error) throw mem.error
      setMemberships(mem.data || [])
      setClubs(clb.data || [])
      setProfile(prof.data || { id: session.user.id, email: session.user.email, full_name: session.user.user_metadata?.full_name })
      setMatrix(perms.data?.length ? matrixFromRows(perms.data) : DEFAULT_MATRIX)
    } catch (err) {
      setAccessError(friendlyError(err, 'Não foi possível carregar suas permissões.'))
    } finally {
      setLoadingAccess(false)
    }
  }, [session?.user?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { loadAccess() }, [loadAccess])

  const clubIds = [...new Set(memberships.map((m) => m.club_id))]
  const clubId = clubIds.includes(activeClubId) ? activeClubId : clubIds[0] || null
  const club = clubs.find((c) => c.id === clubId) || null
  const roles = memberships.filter((m) => m.club_id === clubId).map((m) => m.role)
  const athleteMembership = memberships.find((m) => m.club_id === clubId && m.role === 'atleta')
  const isAthleteOnly = roles.length > 0 && roles.every((r) => r === 'atleta')

  const selectClub = useCallback((id) => {
    setActiveClubId(id)
    try { localStorage.setItem(CLUB_KEY, id) } catch { /* ignore */ }
  }, [])

  const can = useCallback((module, write = false) => canWith(matrix, roles, module, write), [matrix, roles.join(',')]) // eslint-disable-line react-hooks/exhaustive-deps

  const signIn = useCallback(async (email, password) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) throw new Error(error.message === 'Invalid login credentials' ? 'E-mail ou senha incorretos.' : friendlyError(error))
  }, [])

  // Convidado que nunca definiu senha (entrou só pelo link do e-mail)
  const u = session?.user
  const needsPassword = Boolean(u) && !isDemoMode && (recovering || (Boolean(u.invited_at) && !u.user_metadata?.password_set))

  const setPassword = useCallback(async (password) => {
    const { error } = await supabase.auth.updateUser({ password, data: { password_set: true } })
    if (error) throw new Error(friendlyError(error))
    setRecovering(false)
    try { if (window.location.hash) window.history.replaceState(null, '', window.location.pathname + window.location.search) } catch { /* ignore */ }
    const { data } = await supabase.auth.getSession()
    setSession(data.session)
  }, [])

  const signOut = useCallback(async () => {
    await supabase.auth.signOut()
    setMemberships([]); setProfile(null)
  }, [])

  const value = useMemo(() => ({
    ready, session, user: session?.user || null, profile, memberships, clubs, club, clubId, roles,
    playerId: athleteMembership?.player_id || null, isAthleteOnly, isDemo: isDemoMode,
    loadingAccess, accessError, can, matrix, selectClub, signIn, signOut, reloadAccess: loadAccess,
    needsPassword, setPassword,
    signInDemo: (role) => supabase.auth.signInDemo?.(role),
  }), [ready, session, profile, memberships, clubs, club, clubId, roles.join(','), athleteMembership?.player_id, isAthleteOnly, loadingAccess, accessError, can, matrix, selectClub, signIn, signOut, loadAccess, needsPassword, setPassword]) // eslint-disable-line react-hooks/exhaustive-deps

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth deve ser usado dentro de AuthProvider')
  return ctx
}
