// CORS restrito às origens do app (defina ALLOWED_ORIGINS nos secrets do Supabase)
const DEFAULT_ORIGINS = 'https://dashboard-de-plantel-ssa-fc-v3.vercel.app,http://localhost:5173'
const allowed = (Deno.env.get('ALLOWED_ORIGINS') || DEFAULT_ORIGINS).split(',').map((s) => s.trim()).filter(Boolean)
// Previews do Vercel (branch/commit) do mesmo projeto também são aceitos
const PREVIEW = /^https:\/\/dashboard-de-plantel-ssa-fc-v3-[a-z0-9-]+-edubsrls-projects\.vercel\.app$/

export function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('origin') ?? ''
  const ok = allowed.includes(origin) || PREVIEW.test(origin) ? origin : allowed[0]
  return {
    'Access-Control-Allow-Origin': ok,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  }
}

export function json(req: Request, body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders(req), 'Content-Type': 'application/json' } })
}
