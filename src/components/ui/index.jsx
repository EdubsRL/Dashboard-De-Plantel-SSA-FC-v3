import { useEffect, useId, useState } from 'react'
import { X, Inbox } from 'lucide-react'

/* Paleta de gráficos validada para a superfície escura (#111111):
   ordem fixa laranja → azul → aqua (CVD-safe). Status reservados. */
export const SERIES = ['#e76624', '#338ced', '#00a888']
export const STATUS = { verde: '#0aac23', amarelo: '#fbb315', laranja: '#f18a59', vermelho: '#dc3c3d', neutro: '#6b6b6b' }
export const CHART = {
  grid: '#262626', axis: '#474747', tick: { fill: '#9c9c9c', fontSize: 11 },
  tooltip: { background: '#161616', border: '1px solid #2c2c2c', borderRadius: 10, color: '#efefef', fontSize: 12 },
}

export function PageHeader({ eyebrow, title, subtitle, actions }) {
  return (
    <header className="page-header">
      <div className="min-w-0">
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h2>{title}</h2>
        {subtitle && <p className="subtitle">{subtitle}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  )
}

export function Card({ title, subtitle, action, children, className = '', pad = true }) {
  return (
    <section className={`sq-card ${className}`}>
      {(title || action) && (
        <div className="sq-card-head">
          <div className="min-w-0">
            {title && <h3>{title}</h3>}
            {subtitle && <p>{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      <div className={pad ? 'sq-card-body' : ''}>{children}</div>
    </section>
  )
}

/** Tile de KPI: número grande + contexto. Sem gráfico → sem tooltip. */
export function Kpi({ label, value, hint, icon: Icon, tone, trend }) {
  return (
    <div className="kpi">
      <div className="kpi-top">
        <span>{label}</span>
        {Icon && <Icon size={16} style={tone ? { color: tone } : undefined} />}
      </div>
      <div className="kpi-value">{value ?? '—'}</div>
      {(hint || trend) && (
        <div className="kpi-hint">
          {trend && <span className={trend.startsWith('-') ? 'trend-down' : 'trend-up'}>{trend}</span>}
          {hint}
        </div>
      )}
    </div>
  )
}

/** Status sempre com ícone + rótulo, nunca só cor. */
export function StatusPill({ level, label, small }) {
  // forma + cor + rótulo: círculo (ok), losango (atenção), triângulo (crítico)
  const map = { verde: ['circle', STATUS.verde], amarelo: ['diamond', STATUS.amarelo], vermelho: ['triangle', STATUS.vermelho], info: ['circle', '#338ced'], null: ['dash', STATUS.neutro] }
  const [shape, color] = map[level] || map.null
  return (
    <span className={`status-pill ${small ? 'small' : ''}`} style={{ '--c': color }}>
      <i aria-hidden className={`shape ${shape}`} />{label}
    </span>
  )
}

export function Badge({ children, tone = 'default' }) {
  return <span className={`sq-badge ${tone}`}>{children}</span>
}

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="sq-tabs" role="tablist">
      {tabs.map((t) => (
        <button key={t.key} type="button" role="tab" aria-selected={value === t.key}
          className={value === t.key ? 'active' : ''} onClick={() => onChange(t.key)}>
          {t.icon && <t.icon size={15} />}{t.label}
          {t.count != null && <span className="tab-count">{t.count}</span>}
        </button>
      ))}
    </div>
  )
}

export function Empty({ title = 'Nada por aqui ainda', text, action, icon: Icon = Inbox }) {
  return (
    <div className="sq-empty">
      <Icon size={22} />
      <p className="font-semibold text-gray-200">{title}</p>
      {text && <p className="text-sm text-gray-500 max-w-sm">{text}</p>}
      {action}
    </div>
  )
}

export function Modal({ title, onClose, children, footer, wide }) {
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])
  return (
    <div className="sq-modal-backdrop" onMouseDown={onClose}>
      <div className={`sq-modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title} onMouseDown={(e) => e.stopPropagation()}>
        <div className="sq-modal-head">
          <h3>{title}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fechar"><X size={18} /></button>
        </div>
        <div className="sq-modal-body">{children}</div>
        {footer && <div className="sq-modal-foot">{footer}</div>}
      </div>
    </div>
  )
}

export function Field({ label, children, hint, className = '' }) {
  const id = useId()
  return (
    <label className={`sq-field ${className}`} htmlFor={id}>
      <span>{label}</span>
      {typeof children === 'function' ? children(id) : children}
      {hint && <small>{hint}</small>}
    </label>
  )
}

/** Escala 1–5 com botões grandes (bom para celular). */
export function Scale({ value, onChange, labels = ['Péssimo', 'Ótimo'], max = 5, min = 1 }) {
  const opts = Array.from({ length: max - min + 1 }, (_, i) => i + min)
  return (
    <div>
      <div className="scale">
        {opts.map((n) => (
          <button key={n} type="button" className={value === n ? 'on' : ''} onClick={() => onChange(n)} aria-pressed={value === n}>{n}</button>
        ))}
      </div>
      <div className="scale-labels"><span>{labels[0]}</span><span>{labels[1]}</span></div>
    </div>
  )
}

export function Meter({ value, max = 100, color = SERIES[0], label }) {
  const pct = value == null ? 0 : Math.max(0, Math.min(100, (value / max) * 100))
  return (
    <div className="meter" title={label}>
      <i style={{ width: `${pct}%`, background: color }} />
    </div>
  )
}

/** Anel de progresso para scores 0–100 (app do atleta). */
export function Ring({ value, size = 92, label, color }) {
  const r = (size - 10) / 2; const c = 2 * Math.PI * r
  const v = value == null ? 0 : value
  const col = color || (v >= 70 ? STATUS.verde : v >= 50 ? STATUS.amarelo : STATUS.vermelho)
  return (
    <div className="sq-ring" style={{ width: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} stroke="#262626" strokeWidth="8" fill="none" />
        <circle cx={size / 2} cy={size / 2} r={r} stroke={col} strokeWidth="8" fill="none" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c - (c * v) / 100} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </svg>
      <div className="sq-ring-center"><b>{value == null ? '—' : `${value}%`}</b>{label && <small>{label}</small>}</div>
    </div>
  )
}

export function Skeleton({ h = 120 }) {
  return <div className="skeleton" style={{ height: h }} />
}

export function useAsync(fn, deps = []) {
  const [state, setState] = useState({ data: null, loading: true, error: null })
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let alive = true
    setState((s) => ({ ...s, loading: true, error: null }))
    Promise.resolve()
      .then(fn)
      .then((data) => alive && setState({ data, loading: false, error: null }))
      .catch((error) => alive && setState({ data: null, loading: false, error }))
    return () => { alive = false }
  }, [...deps, tick]) // eslint-disable-line react-hooks/exhaustive-deps
  return { ...state, reload: () => setTick((t) => t + 1) }
}

export function PlayerAvatar({ name = '', photo, size = 32 }) {
  const parts = name.trim().split(/\s+/)
  const ini = ((parts[0]?.[0] || '') + (parts.length > 1 ? parts.at(-1)[0] : parts[0]?.[1] || '')).toUpperCase()
  return photo
    ? <img src={photo} alt={name} width={size} height={size} loading="lazy" className="avatar-img" style={{ width: size, height: size }} />
    : <span className="avatar-ini" style={{ width: size, height: size, fontSize: size * 0.36 }}>{ini || '?'}</span>
}
