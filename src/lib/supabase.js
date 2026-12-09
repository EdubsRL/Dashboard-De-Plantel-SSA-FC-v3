import { createClient } from '@supabase/supabase-js'
import { demoClient } from '../demo/mockClient'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

/**
 * Em vez de lançar um erro no carregamento do módulo (o que deixava a
 * tela inteira branca), expomos a falha de configuração para a interface
 * mostrar uma mensagem clara.
 */
export const supabaseConfigError = !supabaseUrl
  ? 'VITE_SUPABASE_URL não foi configurada.'
  : !supabaseAnonKey
    ? 'VITE_SUPABASE_ANON_KEY não foi configurada.'
    : null

if (import.meta.env.DEV && supabaseConfigError) {
  console.warn('[Supabase]', supabaseConfigError)
}

// Evita que uma requisição fique "carregando para sempre" em redes ruins.
const REQUEST_TIMEOUT_MS = 20000

function fetchWithTimeout(input, init = {}) {
  if (init.signal) return fetch(input, init) // respeita cancelamentos próprios
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  return fetch(input, { ...init, signal: controller.signal }).finally(() => clearTimeout(timer))
}

const DEMO_FLAG = 'squadia:demo'

function readDemoFlag() {
  try {
    const url = new URL(window.location.href)
    if (url.searchParams.get('demo') === '1') localStorage.setItem(DEMO_FLAG, '1')
    return localStorage.getItem(DEMO_FLAG) === '1'
  } catch {
    return false
  }
}

/**
 * Modo demonstração: dados fictícios no navegador, sem banco.
 * Ativado pelo botão na tela de login, por ?demo=1 ou VITE_DEMO_MODE=true.
 */
export const isDemoMode =
  import.meta.env.VITE_DEMO_MODE === 'true' || Boolean(supabaseConfigError) || readDemoFlag()

export function setDemoMode(on) {
  try {
    if (on) localStorage.setItem(DEMO_FLAG, '1')
    else localStorage.removeItem(DEMO_FLAG)
  } catch {
    /* ignore */
  }
  const url = new URL(window.location.href)
  url.searchParams.delete('demo')
  window.location.replace(url.pathname)
}

const realClient = supabaseConfigError
  ? null
  : createClient(supabaseUrl, supabaseAnonKey, {
      global: { fetch: fetchWithTimeout },
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    })

export const supabase = isDemoMode ? demoClient : realClient

/**
 * Converte erros técnicos (rede, Supabase/PostgREST) em mensagens
 * compreensíveis para quem usa o sistema.
 */
export function friendlyError(err, fallback = 'Ocorreu um erro inesperado.') {
  if (!err) return fallback
  if (supabaseConfigError && !isDemoMode) return `Configuração ausente: ${supabaseConfigError}`

  const raw = typeof err === 'string' ? err : err.message || ''
  const msg = raw.toLowerCase()

  if (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('load failed')
  ) {
    return typeof navigator !== 'undefined' && navigator.onLine === false
      ? 'Você está sem conexão com a internet. Verifique sua rede e tente novamente.'
      : 'Não foi possível conectar ao banco de dados. O servidor pode estar fora do ar ou pausado. Tente novamente em instantes.'
  }

  if (err.name === 'AbortError' || msg.includes('aborted')) {
    return 'O servidor demorou demais para responder. Tente novamente.'
  }

  if (err.code === '42501' || msg.includes('row-level security')) {
    return 'Seu perfil não tem permissão para esta ação.'
  }
  if (err.code === '23505') return 'Já existe um registro com esses dados.'
  if (err.code === '23503') return 'Este registro está vinculado a outros dados e não pode ser alterado/excluído.'
  if (err.code === 'PGRST116') return 'Registro não encontrado.'

  return raw || fallback
}

/** Indica se o erro é de conectividade (útil para mostrar o botão "Tentar novamente"). */
export function isNetworkError(err) {
  const msg = String(err?.message || err || '').toLowerCase()
  return msg.includes('failed to fetch') || msg.includes('networkerror') || msg.includes('load failed') || msg.includes('conectar')
}
