// Sincroniza estatísticas de séries inferiores a partir da API-Football.
// A chave fica no secret API_FOOTBALL_KEY (nunca no navegador).
// Chamado pelo app (usuário com permissão de scouting) ou pelo n8n (via n8n-gateway).
// Plano grátis: 100 requisições/dia → MAX_PAGES limita o consumo por execução.
import { admin, HttpError } from './auth.ts'

const API = 'https://v3.football.api-sports.io'
// IDs das ligas na API-Football. CONFIRA em /leagues?country=Brazil antes de usar.
export const DEFAULT_LEAGUES = (Deno.env.get('SCOUT_LEAGUE_IDS') ?? '').split(',').map((s) => s.trim()).filter(Boolean)
const MAX_PAGES = Number(Deno.env.get('SCOUT_MAX_PAGES') ?? '15')

const POS: Record<string, string> = { Goalkeeper: 'Goleiro', Defender: 'Zagueiro', Midfielder: 'Meia', Attacker: 'Centroavante' }

async function apiGet(path: string) {
  const key = Deno.env.get('API_FOOTBALL_KEY')
  if (!key) throw new HttpError(500, 'API_FOOTBALL_KEY não configurada')
  const r = await fetch(`${API}${path}`, { headers: { 'x-apisports-key': key } })
  if (r.status === 429) throw new HttpError(429, 'Limite diário da API atingido')
  if (!r.ok) throw new HttpError(502, `API-Football respondeu ${r.status}`)
  return r.json()
}

export async function runSync(clubId: string, season: number, leagues: string[]) {
  const { data: run } = await admin.from('data_sync_runs').insert([{ club_id: clubId, source: 'api-football', status: 'running' }]).select().single()
  let items = 0; let pagesUsed = 0
  try {
    for (const league of leagues) {
      let page = 1; let total = 1
      while (page <= total && pagesUsed < MAX_PAGES) {
        const res = await apiGet(`/players?league=${encodeURIComponent(league)}&season=${season}&page=${page}`)
        pagesUsed++
        total = res.paging?.total ?? 1
        for (const item of res.response ?? []) {
          const pl = item.player; const st = item.statistics?.[0]
          if (!pl?.id || !st) continue
          const ext = String(pl.id)
          const { data: found } = await admin.from('scout_players').select('id').eq('club_id', clubId).contains('external_ids', { api_football: ext }).maybeSingle()
          const base = {
            club_id: clubId, name: pl.name, birth_date: pl.birth?.date ?? null, nationality: pl.nationality ?? null,
            position: POS[st.games?.position] ?? null, height_cm: pl.height ? parseInt(pl.height) : null,
            current_club: st.team?.name ?? null, competition: st.league?.name ?? null, source: 'api-football',
            external_ids: { api_football: ext }, photo_url: pl.photo ?? null,
          }
          let id = found?.id
          if (id) await admin.from('scout_players').update(base).eq('id', id)
          else { const { data: ins } = await admin.from('scout_players').insert([{ ...base, tier: 'Outro', pipeline: 'observar' }]).select('id').single(); id = ins?.id }
          if (!id) continue
          await admin.from('scout_stats').upsert([{
            scout_player_id: id, season: String(season), competition: st.league?.name ?? league, team: st.team?.name ?? null,
            appearances: st.games?.appearences ?? 0, starts: st.games?.lineups ?? 0, minutes: st.games?.minutes ?? 0,
            goals: st.goals?.total ?? 0, assists: st.goals?.assists ?? 0, yellow_cards: st.cards?.yellow ?? 0, red_cards: st.cards?.red ?? 0,
            extra: { chutes: st.shots?.total, passes_chave: st.passes?.key, desarmes: st.tackles?.total, interceptacoes: st.tackles?.interceptions, dribles: st.dribbles?.success, duelos_aereos_ganhos: null },
            source: 'api-football', fetched_at: new Date().toISOString(),
          }], { onConflict: 'scout_player_id,season,competition' })
          items++
        }
        page++
      }
    }
    await admin.from('data_sync_runs').update({ status: 'ok', items, finished_at: new Date().toISOString(), message: `${pagesUsed} requisição(ões) usadas` }).eq('id', run.id)
    return { ok: true, items, requests: pagesUsed }
  } catch (e) {
    await admin.from('data_sync_runs').update({ status: 'error', items, finished_at: new Date().toISOString(), message: (e as Error).message }).eq('id', run.id)
    throw e
  }
}

