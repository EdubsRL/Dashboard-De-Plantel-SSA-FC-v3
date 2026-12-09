import { createClient, SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1'

const URL = Deno.env.get('SUPABASE_URL')!
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

/** Cliente com a chave de serviço — SÓ dentro da Edge Function, nunca no navegador. */
export const admin: SupabaseClient = createClient(URL, SERVICE, { auth: { persistSession: false } })

/** Cliente "como o usuário": respeita RLS. Usado para checar permissões reais. */
export function asUser(req: Request): SupabaseClient {
  return createClient(URL, ANON, {
    auth: { persistSession: false },
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  })
}

/** Confere no banco (função can) se o usuário tem a permissão. */
export async function requirePermission(req: Request, clubId: string, module: string, write = true) {
  const client = asUser(req)
  const { data: user } = await client.auth.getUser()
  if (!user?.user) throw new HttpError(401, 'Sessão inválida')
  const { data, error } = await client.rpc('can', { p_club: clubId, p_module: module, p_write: write })
  if (error || data !== true) throw new HttpError(403, 'Sem permissão')
  return user.user
}

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message) }
}
