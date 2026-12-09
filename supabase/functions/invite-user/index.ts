// Convida um usuário para o clube com um perfil (admin apenas).
// Deploy: supabase functions deploy invite-user
import { admin, requirePermission, HttpError } from '../_shared/auth.ts'
import { corsHeaders, json } from '../_shared/cors.ts'

const ROLES = ['admin', 'diretor', 'tecnico', 'preparador', 'nutricionista', 'fisioterapeuta', 'medico', 'psicologo', 'scout', 'atleta']

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) })
  try {
    if (req.method !== 'POST') throw new HttpError(405, 'Método não permitido')
    const body = await req.json()
    const email = String(body.email ?? '').trim().toLowerCase()
    const role = String(body.role ?? '')
    const clubId = String(body.club_id ?? '')
    if (!/^\S+@\S+\.\S+$/.test(email) || email.length > 254) throw new HttpError(400, 'E-mail inválido')
    if (!ROLES.includes(role)) throw new HttpError(400, 'Perfil inválido')
    if (role === 'atleta' && !body.player_id) throw new HttpError(400, 'Atleta precisa estar vinculado a um cadastro')

    await requirePermission(req, clubId, 'admin', true)

    // o cadastro do atleta precisa ser do mesmo clube
    if (body.player_id) {
      const { data: p } = await admin.from('players').select('id, plantels!inner(club_id)').eq('id', body.player_id).maybeSingle()
      if (!p || (p as any).plantels.club_id !== clubId) throw new HttpError(400, 'Atleta não pertence a este clube')
    }

    // usuário já existe? senão, envia convite por e-mail
    let userId: string | null = null
    const { data: list } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 })
    const existing = list?.users.find((u) => u.email?.toLowerCase() === email)
    if (existing) userId = existing.id
    else {
      const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
        data: { full_name: String(body.full_name ?? '').slice(0, 120) },
        redirectTo: Deno.env.get('APP_URL') || 'https://dashboard-de-plantel-ssa-fc-v3.vercel.app',
      })
      if (error) throw new HttpError(400, error.message)
      userId = data.user.id
    }

    const { error: mErr } = await admin.from('memberships').upsert(
      [{ user_id: userId, club_id: clubId, role, player_id: role === 'atleta' ? body.player_id : null, active: true }],
      { onConflict: 'user_id,club_id,role' },
    )
    if (mErr) throw new HttpError(400, mErr.message)
    return json(req, { ok: true, invited: email, existing: Boolean(existing) })
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500
    return json(req, { error: status === 500 ? 'Erro interno' : (e as Error).message }, status)
  }
})
