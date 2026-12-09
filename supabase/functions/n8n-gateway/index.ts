// Porta de entrada ÚNICA do n8n no Supabase.
// • Requisição assinada (HMAC-SHA256 + timestamp, janela de 5 min)
// • Só ações da lista abaixo — o n8n nunca recebe a service_role
// • Devolve apenas o mínimo necessário para notificar (nada de prontuário)
import { admin } from '../_shared/auth.ts'
import { verifySignedRequest } from '../_shared/hmac.ts'
import { runSync, DEFAULT_LEAGUES } from '../_shared/scouting.ts'

const MODULE_ROLES: Record<string, string[]> = {
  performance: ['preparador', 'tecnico'], saude: ['fisioterapeuta', 'medico'], medico: ['medico'],
  nutricao: ['nutricionista'], recuperacao: ['preparador', 'fisioterapeuta'], psicologia: ['psicologo'],
}
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method !== 'POST') return reply({ error: 'Método não permitido' }, 405)
  const raw = await req.text()
  if (raw.length > 20_000) return reply({ error: 'Payload grande demais' }, 413)
  if (!(await verifySignedRequest(req, raw))) return reply({ error: 'Assinatura inválida' }, 401)

  let body: any
  try { body = JSON.parse(raw) } catch { return reply({ error: 'JSON inválido' }, 400) }
  const clubId = String(body.club_id ?? '')
  if (!/^[0-9a-f-]{36}$/i.test(clubId)) return reply({ error: 'club_id inválido' }, 400)

  switch (body.action) {
    case 'generate_alerts': {
      const { data, error } = await admin.rpc('generate_alerts', { p_club: clubId })
      return error ? reply({ error: error.message }, 500) : reply({ created: data })
    }
    case 'pending_notifications': {
      // alertas abertos ainda não notificados + destinatários (staff do módulo com telefone)
      const { data: alerts } = await admin.from('alerts').select('id, module, severity, title, message')
        .eq('club_id', clubId).is('resolved_at', null).is('notified_at', null)
        .in('severity', body.severities ?? ['vermelho']).limit(100)
      const { data: staff } = await admin.from('memberships').select('role, user:users(full_name, phone)')
        .eq('club_id', clubId).eq('active', true).neq('role', 'atleta')
      const out = (alerts ?? []).map((a) => ({
        ...a,
        recipients: (staff ?? []).filter((s: any) => (MODULE_ROLES[a.module] ?? []).includes(s.role) && s.user?.phone)
          .map((s: any) => ({ name: s.user.full_name, phone: s.user.phone })),
      }))
      return reply({ alerts: out })
    }
    case 'mark_notified': {
      const ids = (body.ids ?? []).filter((x: unknown) => typeof x === 'string').slice(0, 200)
      await admin.from('alerts').update({ notified_at: new Date().toISOString() }).eq('club_id', clubId).in('id', ids)
      return reply({ ok: true, count: ids.length })
    }
    case 'wellness_missing': {
      // atletas que ainda não responderam o questionário de hoje (para lembrete)
      const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' })
      const { data: players } = await admin.from('players').select('id, name, phone, guardian_phone, plantels!inner(club_id)').eq('plantels.club_id', clubId)
      const { data: done } = await admin.from('wellness_checkins').select('player_id').eq('checkin_date', today).eq('moment', 'pre')
      const answered = new Set((done ?? []).map((d) => d.player_id))
      return reply({ players: (players ?? []).filter((p: any) => !answered.has(p.id) && p.phone).map((p: any) => ({ name: p.name.split(' ')[0], phone: p.phone })) })
    }
    case 'scouting_sync': {
      try {
        const leagues = Array.isArray(body.league_ids) && body.league_ids.length ? body.league_ids.map(String) : DEFAULT_LEAGUES
        return reply(await runSync(clubId, Number(body.season) || new Date().getFullYear(), leagues))
      } catch (e) { return reply({ error: (e as Error).message }, 502) }
    }
    default:
      return reply({ error: 'Ação não permitida' }, 400)
  }
})
