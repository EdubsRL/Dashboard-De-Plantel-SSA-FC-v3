// Sincroniza estatísticas de séries inferiores a partir da API-Football (lógica em _shared/scouting.ts).
import { requirePermission, HttpError } from '../_shared/auth.ts'
import { corsHeaders, json } from '../_shared/cors.ts'
import { runSync, DEFAULT_LEAGUES } from '../_shared/scouting.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) })
  try {
    const body = await req.json()
    const clubId = String(body.club_id ?? '')
    await requirePermission(req, clubId, 'scouting', true)
    if (body.source && body.source !== 'api-football') throw new HttpError(400, 'Fonte ainda não automatizada — use a importação de planilha')
    const leagues = Array.isArray(body.league_ids) && body.league_ids.length ? body.league_ids.map(String) : DEFAULT_LEAGUES
    if (!leagues.length) throw new HttpError(400, 'Configure SCOUT_LEAGUE_IDS com os IDs das ligas')
    return json(req, await runSync(clubId, Number(body.season) || new Date().getFullYear(), leagues))
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500
    return json(req, { error: (e as Error).message }, status)
  }
})
