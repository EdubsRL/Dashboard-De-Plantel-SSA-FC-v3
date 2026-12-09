import {
  LayoutDashboard, Users, CalendarDays, Dumbbell, HeartPulse, Stethoscope,
  Salad, MoonStar, Brain, Radar, BellRing, FileText, ShieldCheck, LayoutGrid, Layers,
} from 'lucide-react'

/** Papéis do sistema (mesma lista do enum app_role no banco). */
export const ROLES = {
  admin: 'Administrador',
  diretor: 'Diretor',
  tecnico: 'Técnico',
  preparador: 'Preparador físico',
  nutricionista: 'Nutricionista',
  fisioterapeuta: 'Fisioterapeuta',
  medico: 'Médico',
  psicologo: 'Psicólogo',
  scout: 'Analista de scouting',
  atleta: 'Atleta',
}

/**
 * Matriz padrão de permissões — espelho da tabela role_permissions
 * (migração 006). O banco é a fonte da verdade; esta cópia serve para
 * o modo demonstração e como fallback de interface.
 * [módulo]: { read: [...papéis], write: [...papéis] }
 */
export const DEFAULT_MATRIX = {
  gestao:      { read: ['admin', 'diretor', 'tecnico', 'preparador', 'nutricionista', 'fisioterapeuta', 'medico', 'psicologo', 'scout'], write: ['admin', 'diretor', 'tecnico'] },
  performance: { read: ['admin', 'diretor', 'tecnico', 'preparador', 'fisioterapeuta', 'medico'], write: ['tecnico', 'preparador'] },
  tecnico:     { read: ['admin', 'diretor', 'tecnico', 'preparador', 'scout'], write: ['tecnico'] },
  saude:       { read: ['admin', 'diretor', 'tecnico', 'preparador', 'nutricionista', 'fisioterapeuta', 'medico'], write: ['fisioterapeuta', 'medico'] },
  medico:      { read: ['fisioterapeuta', 'medico'], write: ['medico'] },
  nutricao:    { read: ['preparador', 'nutricionista', 'medico'], write: ['nutricionista'] },
  recuperacao: { read: ['admin', 'diretor', 'tecnico', 'preparador', 'nutricionista', 'fisioterapeuta', 'medico', 'psicologo'], write: ['preparador'] },
  psicologia:  { read: ['psicologo'], write: ['psicologo'] },
  scouting:    { read: ['admin', 'diretor', 'tecnico', 'scout'], write: ['admin', 'diretor', 'tecnico', 'scout'] },
  admin:       { read: ['admin'], write: ['admin'] },
}

export function matrixFromRows(rows = []) {
  if (!rows.length) return DEFAULT_MATRIX
  const m = {}
  // linhas específicas do clube têm prioridade sobre as padrão (club_id null)
  const sorted = [...rows].sort((a, b) => (a.club_id ? 1 : 0) - (b.club_id ? 1 : 0))
  const eff = {}
  for (const r of sorted) eff[`${r.role}:${r.module}`] = r
  for (const r of Object.values(eff)) {
    m[r.module] ||= { read: [], write: [] }
    if (r.can_read) m[r.module].read.push(r.role)
    if (r.can_write) m[r.module].write.push(r.role)
  }
  return m
}

export function canWith(matrix, roles, module, write = false) {
  const entry = matrix?.[module]
  if (!entry) return false
  const list = write ? entry.write : entry.read
  return roles.some((r) => list.includes(r))
}

/** Os 5 pilares do produto + módulos transversais. */
export const PILLARS = {
  performance: { label: 'Performance', color: '#e76624' },
  saude: { label: 'Saúde', color: '#dc3c3d' },
  nutricao: { label: 'Nutrição', color: '#00a888' },
  recuperacao: { label: 'Recuperação', color: '#338ced' },
  gestao: { label: 'Gestão', color: '#9c9c9c' },
}

/** Navegação: cada item aparece só para quem pode ler o módulo. */
export const NAV = [
  { section: 'Clube' },
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, module: 'gestao', end: true },
  { to: '/alertas', label: 'Alertas', icon: BellRing, module: 'gestao', badge: 'alerts' },
  { to: '/calendario', label: 'Calendário', icon: CalendarDays, module: 'gestao' },
  { to: '/plantel', label: 'Atletas', icon: Users, module: 'gestao' },
  { to: '/escalacao', label: 'Escalação', icon: LayoutGrid, module: 'gestao' },
  { to: '/profundidade', label: 'Profundidade', icon: Layers, module: 'gestao' },
  { section: 'Departamentos' },
  { to: '/performance', label: 'Performance', icon: Dumbbell, module: 'performance' },
  { to: '/saude', label: 'Saúde & Fisio', icon: HeartPulse, module: 'saude' },
  { to: '/medico', label: 'Prontuário', icon: Stethoscope, module: 'medico' },
  { to: '/nutricao', label: 'Nutrição', icon: Salad, module: 'nutricao' },
  { to: '/recuperacao', label: 'Recuperação', icon: MoonStar, module: 'recuperacao' },
  { to: '/psicologia', label: 'Psicologia', icon: Brain, module: 'psicologia' },
  { section: 'Mercado' },
  { to: '/scouting', label: 'Scouting', icon: Radar, module: 'scouting' },
  { section: 'Sistema' },
  { to: '/relatorios', label: 'Relatórios', icon: FileText, module: 'gestao' },
  { to: '/admin', label: 'Administração', icon: ShieldCheck, module: 'admin' },
]
