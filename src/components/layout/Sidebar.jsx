import { NavLink } from 'react-router-dom'
import { Menu, X, Plus, Pencil, LogOut } from 'lucide-react'
import { useEffect, useState } from 'react'
import { usePlantels } from '../../context/PlantelsContext'
import { useAuth } from '../../context/AuthContext'
import { NAV, ROLES } from '../../lib/permissions'
import { supabase } from '../../lib/supabase'
import { PlayerAvatar } from '../ui'
import CreatePlantelModal from '../plantel/CreatePlantelModal'

function useOpenAlerts(clubId) {
  const [count, setCount] = useState(0)
  useEffect(() => {
    if (!clubId) return
    let alive = true
    const load = async () => {
      const { count: c } = await supabase.from('alerts').select('id', { count: 'exact', head: true })
        .eq('club_id', clubId).is('resolved_at', null)
      if (alive) setCount(c || 0)
    }
    load()
    const t = setInterval(load, 60000)
    window.addEventListener('squadia:alerts-changed', load)
    return () => { alive = false; clearInterval(t); window.removeEventListener('squadia:alerts-changed', load) }
  }, [clubId])
  return count
}

function SidebarContent({ onNavigate, onCreate, onManage }) {
  const { plantels, selectedPlantel, setSelectedPlantel } = usePlantels()
  const { can, profile, roles, club, clubs, memberships, selectClub, clubId, signOut, isDemo } = useAuth()
  const alerts = useOpenAlerts(clubId)
  const myClubs = clubs.filter((c) => memberships.some((m) => m.club_id === c.id))

  const items = NAV.filter((n, i) => {
    if (n.section) {
      // mostra o título só se a seção tiver algum item visível
      const next = NAV.slice(i + 1)
      const end = next.findIndex((x) => x.section)
      return (end === -1 ? next : next.slice(0, end)).some((x) => can(x.module))
    }
    return can(n.module)
  })

  return (
    <div className="flex h-full flex-col">
      <div className="brand-block">
        <img src={club?.logo_url || '/ssa-fc-logo.webp'} alt="" width="40" height="40" decoding="async" className="brand-logo" style={{ width: 40, height: 40 }} />
        <div className="min-w-0">
          <h1>Squadia</h1>
          <p className="truncate">{club?.name || 'Clube'}</p>
        </div>
      </div>

      {isDemo && <div className="demo-ribbon">Modo demonstração · dados fictícios</div>}

      <div className="plantel-selector">
        {myClubs.length > 1 && (
          <select value={clubId || ''} onChange={(e) => selectClub(e.target.value)} aria-label="Clube" className="mb-2">
            {myClubs.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        )}
        <p>Categoria</p>
        <div className="flex gap-2">
          <select value={selectedPlantel?.id || ''} onChange={(e) => setSelectedPlantel(plantels.find((p) => p.id === e.target.value) || null)} aria-label="Selecionar plantel" className="min-w-0 flex-1">
            {!plantels.length && <option value="">Nenhum plantel</option>}
            {plantels.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          {selectedPlantel && can('gestao', true) && (
            <button type="button" onClick={() => onManage(selectedPlantel)} className="icon-btn border border-graphite-700" title="Editar plantel" aria-label="Editar plantel">
              <Pencil size={15} />
            </button>
          )}
        </div>
      </div>

      <nav className="sidebar-nav">
        {items.map((n) => n.section
          ? <div key={n.section} className="sidebar-section">{n.section}</div>
          : (
            <NavLink key={n.to} to={n.to} end={n.end} onClick={onNavigate} className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`}>
              <n.icon size={17} />
              <span>{n.label}</span>
              {n.badge === 'alerts' && alerts > 0 && <span className="nav-badge">{alerts > 99 ? '99+' : alerts}</span>}
            </NavLink>
          ))}
        {can('gestao', true) && (
          <button type="button" onClick={onCreate} className="sidebar-create"><Plus size={17} /><span>Nova categoria</span></button>
        )}
      </nav>

      <div className="user-card">
        <PlayerAvatar name={profile?.full_name || profile?.email || ''} size={34} />
        <div className="min-w-0 flex-1">
          <b className="truncate">{profile?.full_name || profile?.email}</b>
          <small className="truncate">{roles.map((r) => ROLES[r]).join(' · ')}</small>
        </div>
        <button type="button" className="icon-btn" onClick={signOut} title="Sair" aria-label="Sair"><LogOut size={16} /></button>
      </div>
    </div>
  )
}

export default function Sidebar() {
  const [open, setOpen] = useState(false)
  const [plantelModal, setPlantelModal] = useState(null)

  const openCreate = () => { setPlantelModal('create'); setOpen(false) }
  const openManage = (p) => { if (p?.id) { setPlantelModal(p); setOpen(false) } }

  return (
    <>
      {plantelModal && <CreatePlantelModal initialPlantel={plantelModal === 'create' ? null : plantelModal} onClose={() => setPlantelModal(null)} />}
      <button type="button" className="mobile-menu-button" onClick={() => setOpen((v) => !v)} aria-label={open ? 'Fechar menu' : 'Abrir menu'}>
        {open ? <X size={20} /> : <Menu size={20} />}
      </button>
      {open && (
        <div className="mobile-sidebar-overlay" onClick={() => setOpen(false)}>
          <aside className="mobile-sidebar" onClick={(e) => e.stopPropagation()}>
            <SidebarContent onNavigate={() => setOpen(false)} onCreate={openCreate} onManage={openManage} />
          </aside>
        </div>
      )}
      <aside className="desktop-sidebar">
        <SidebarContent onNavigate={() => {}} onCreate={openCreate} onManage={openManage} />
      </aside>
    </>
  )
}
