/**
 * Assinatura das chamadas do n8n.
 * Header X-Squadia-Timestamp = epoch em segundos
 * Header X-Squadia-Signature = hex(HMAC_SHA256(secret, `${timestamp}.${corpo}`))
 * Janela de 5 minutos contra replay. Comparação em tempo constante.
 */
const enc = new TextEncoder()

async function hmacHex(secret: string, msg: string) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(msg))
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false
  let r = 0
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return r === 0
}

export async function verifySignedRequest(req: Request, rawBody: string) {
  const secret = Deno.env.get('N8N_SIGNING_SECRET')
  if (!secret || secret.length < 32) throw new Error('N8N_SIGNING_SECRET ausente ou curto (mín. 32 caracteres)')
  const ts = req.headers.get('x-squadia-timestamp') ?? ''
  const sig = (req.headers.get('x-squadia-signature') ?? '').toLowerCase()
  const now = Math.floor(Date.now() / 1000)
  if (!/^\d+$/.test(ts) || Math.abs(now - Number(ts)) > 300) return false
  const expected = await hmacHex(secret, `${ts}.${rawBody}`)
  return safeEqual(expected, sig)
}
