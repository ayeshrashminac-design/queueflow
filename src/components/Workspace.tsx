import { useState, type FormEvent, type ReactNode } from 'react'
import { Activity, Bell, BookOpen, Building2, CalendarDays, ChevronDown, CircleHelp, FlaskConical, History, LayoutDashboard,
  ListOrdered, LogOut, Menu, Monitor, Search, Settings2, TicketPlus, TicketX, X } from 'lucide-react'
import { Link, NavLink, useNavigate, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useQueryClient } from '@tanstack/react-query'
import { client, demoMode } from '../lib/backend'
import { useLive, useNow, useSettings } from '../lib/state'
import { prettyDate, time } from '../lib/time'
import type { Access, Service } from '../lib/types'
import { Brand, Button, Connection, Language, Offline, Select, displayPath } from './ui'

const primary = [
  { path: '/', label: 'Overview', icon: LayoutDashboard }, { path: '/staff/queue', label: 'Live Queue', icon: ListOrdered },
  { path: '/staff/walk-in', label: 'Walk-in Tokens', icon: TicketPlus }, { path: '/staff/missed', label: 'Missed Tokens', icon: TicketX },
  { path: '/staff/history', label: 'Queue History', icon: History },
]
export function Workspace({ service, services, access, title, children }: {
  service?: Service; services: Service[]; access: Access; title: string; children: ReactNode
}) {
  const { t, i18n } = useTranslation()
  const [drawer, setDrawer] = useState(false)
  const [menu, setMenu] = useState(false)
  const [alerts, setAlerts] = useState(false)
  const [search, setSearch] = useState('')
  const setService = useSettings(state => state.setService)
  const online = useLive(state => state.online)
  const now = useNow(15000)
  const navigate = useNavigate()
  const location = useLocation()
  const cache = useQueryClient()
  const admin = access.services.some(item => item.id === service?.id && item.admin)
  const name = access.name || t('Operator')
  const initials = name.split(' ').slice(0, 2).map(word => word[0]).join('').toUpperCase()
  const workspace = [
    { path: '/staff/counter', label: 'My Counter', icon: Settings2 },
    ...(admin ? [{ path: '/admin', label: 'Administration', icon: Building2 }] : []),
    { path: '/research', label: 'Research Lab', icon: FlaskConical }, { path: '/staff/help', label: 'Help', icon: CircleHelp },
  ]
  async function logout() {
    if (!demoMode) { await client('operator').auth.signOut(); cache.removeQueries({ queryKey: ['queue', 'operator'] }) }
    navigate(demoMode ? '/customer' : '/sign-in')
  }
  function submitSearch(event: FormEvent) {
    event.preventDefault()
    if (search.trim()) { navigate('/staff/history?q=' + encodeURIComponent(search.trim())); setSearch('') }
  }
  return <div className="workspace">
    <a className="skip-link" href="#main">{t('Skip to content')}</a>
    {drawer && <button className="drawer-scrim" aria-label={t('Close')} onClick={() => setDrawer(false)} />}
    <aside className={'sidebar' + (drawer ? ' shown' : '')}>
      <div className="side-brand"><Brand dark /><button className="icon-button side-close" onClick={() => setDrawer(false)} aria-label={t('Close')}><X size={19} /></button></div>
      <div className="side-facility"><div className="facility-icon"><Building2 size={19} /></div><div><strong>{service ? i18n.language === 'si' ? service.facility_si : service.facility : t('Workspace')}</strong><span>{t('Queue Operations')}</span></div></div>
      <nav aria-label={t('Workspace')}>
        <div className="side-label">{t('Operations')}</div>
        {primary.map(item => <NavLink end={item.path === '/'} key={item.path} to={item.path}
          className={item.path === '/' && location.pathname === '/staff' ? 'active' : undefined}
          onClick={() => setDrawer(false)}><item.icon size={18} />{t(item.label)}</NavLink>)}
        <div className="side-label second">{t('Workspace')}</div>
        {workspace.map(item => <NavLink end key={item.path} to={item.path} onClick={() => setDrawer(false)}><item.icon size={18} />{t(item.label)}</NavLink>)}
      </nav>
      <div className="sidebar-bottom">
        <Link to="/customer" onClick={() => setDrawer(false)}><BookOpen size={17} />{t('Customer App')}</Link>
        {demoMode && <div className="demo-tag"><i />{t('Demo workspace')}</div>}
        <div className="side-profile"><span className="avatar">{initials}</span><div><strong>{name}</strong><span>{t(admin ? 'Facility administrator' : 'Counter operator')}</span></div>
          <button className="icon-button" aria-label={t('Sign out')} onClick={() => void logout()}><LogOut size={17} /></button></div>
      </div>
    </aside>
    <div className="workspace-main">
      <header className="topbar">
        <button className="icon-button nav-toggle" aria-label={t('Toggle navigation')} onClick={() => setDrawer(!drawer)}><Menu size={22} /></button>
        <div className="breadcrumb"><span>{t('Workspace')}</span><span>/</span><strong>{t(title)}</strong></div>
        <div className="top-actions">
          {service && <time className="workspace-time" dateTime={new Date(now).toISOString()}><CalendarDays size={15} />
            {prettyDate(now, service.timezone, i18n.language)} · {time(now, service.timezone, i18n.language)}</time>}
          <form className="quick-search" onSubmit={submitSearch}><Search size={16} /><input aria-label={t('Search tokens')} placeholder={t('Search tokens')} value={search} onChange={e => setSearch(e.target.value)} maxLength={80} /></form>
          <Language />
          <div className="popover-anchor"><button className="icon-button alert-button" aria-label={t('Notifications')} aria-expanded={alerts} onClick={() => { setAlerts(!alerts); setMenu(false) }}><Bell size={20} /><i /></button>
            {alerts && <div className="popover"><strong>{t('Notifications')}</strong><div className="popover-row"><Activity size={17} /><span>{online ? t('Queue updates appear in the live workspace.') : t('Offline')}</span></div>
              <Link to="/staff/queue" onClick={() => setAlerts(false)}>{t('Live Queue')}</Link></div>}</div>
          <div className="popover-anchor"><button className="profile-trigger" aria-label={t('Open profile menu')} aria-expanded={menu} onClick={() => { setMenu(!menu); setAlerts(false) }}><span className="avatar">{initials}</span><ChevronDown size={14} /></button>
            {menu && <div className="popover"><strong>{name}</strong><Link to="/staff/counter" onClick={() => setMenu(false)}>{t('My Counter')}</Link>
              <Button variant="subtle" onClick={() => void logout()}>{t('Sign out')}</Button></div>}</div>
        </div>
      </header>
      <main id="main" className="content">
        <div className="page-heading"><div><h1>{t(title)}</h1>
          <p>{location.pathname === '/' || location.pathname === '/staff' ? t('Track queue activity and manage your counter in real time.') : service ? (i18n.language === 'si' ? service.name_si : service.name) + ' · ' + service.counter : t('QueueFlow workspace')}</p>
        </div><div className="page-actions">
          <Connection />
          {services.length > 0 && <Select aria-label={t('Facility')} value={service?.id || ''} onChange={event => setService(event.target.value)}>
            {services.map(s => <option value={s.id} key={s.id}>{i18n.language === 'si' ? s.facility_si : s.facility}{services.filter(item => item.facility_slug === s.facility_slug).length > 1 ? ' · ' + s.name : ''}</option>)}
          </Select>}
          {service && <Link className="button secondary display-link" to={displayPath(service)}><Monitor size={17} />{t('Public Display')}</Link>}
        </div></div>
        <Offline />
        {children}
      </main>
    </div>
  </div>
}

