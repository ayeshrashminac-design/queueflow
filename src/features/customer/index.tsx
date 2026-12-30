import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Bell, Building2, CircleHelp, Clock3, Home, Hospital, Landmark,
  MapPin, Radio, ScanLine, Ticket, Users, Volume2 } from 'lucide-react'
import { Link, NavLink, useNavigate, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Brand, Button, Connection, Empty, EstimateText, Failure, Language, Loading, Modal, Offline,
  Panel, Status, estimateReasons, joinPath, useNames } from '../../components/ui'
import { Captcha, needsCaptcha } from '../../components/Captcha'
import { Install } from '../../components/Pwa'
import { client, demoMode, ensureCustomer } from '../../lib/backend'
import { notify, useLive, useNow, useOperation, useQueue, useSettings } from '../../lib/state'
import { anchor, clock, prettyDate, secondsLeft, time } from '../../lib/time'
import type { CustomerToken, Service } from '../../lib/types'
import { customerMessage } from './status'

type Page = 'home' | 'facilities' | 'facility' | 'join' | 'tokens' | 'ticket' | 'track' | 'notifications' | 'help'
const category = { hospital: Hospital, bank: Landmark, government: Building2 }
const nav = [
  { to: '/customer', label: 'Home', icon: Home }, { to: '/tokens', label: 'My Tokens', icon: Ticket },
  { to: '/notifications', label: 'Notifications', icon: Bell }, { to: '/help', label: 'Help', icon: CircleHelp },
]
function serviceIcon(service: Service) { return category[service.facility_slug as keyof typeof category] ?? Building2 }
type AlertItem = { key: string; label: string; message: string; counter: string; at: number }
function loadAlerts(): AlertItem[] {
  try { return JSON.parse(localStorage.getItem('queueflow-notifications') ?? '[]') as AlertItem[] }
  catch { return [] }
}
function browserNotify(title: string, body: string) {
  try {
    if ('Notification' in window && Notification.permission === 'granted') new Notification(title, { body })
    navigator.vibrate?.([200, 100, 200])
  } catch { /* Notification support varies by platform. */ }
}
let audio: AudioContext | undefined
function sound() {
  try {
    if (audio?.state !== 'running') return
    const oscillator = audio.createOscillator()
    const gain = audio.createGain()
    oscillator.frequency.value = 650; gain.gain.value = 0.12
    oscillator.connect(gain); gain.connect(audio.destination)
    oscillator.start(); oscillator.stop(audio.currentTime + 0.16)
  } catch { /* Sound support varies by platform. */ }
}
async function enableSound() {
  try {
    audio ??= new AudioContext()
    await audio.resume()
    sound()
  } catch { /* The live status remains available. */ }
}

export default function Customer({ page }: { page: Page }) {
  const { t, i18n } = useTranslation()
  const { facility, service: slug, tokenId } = useParams()
  const catalog = useQueue('public', 'queue_catalog', {}, page !== 'help')
  const [alerts, setAlerts] = useState(loadAlerts)
  const [sessionKnown, setSessionKnown] = useState(demoMode)
  const online = useLive(state => state.online)
  const wantsSound = useSettings(state => state.sound)
  const customer = useQueue('customer', 'queue_customer', {}, sessionKnown || ['tokens','ticket','track','notifications'].includes(page))
  const services = catalog.data ?? []
  const service = services.find(s => s.facility_slug === facility && s.slug === slug)
  const token = customer.data?.find(item => item.id === tokenId)
  const tokenService = services.find(item => item.id === token?.service_id)
  useEffect(() => {
    if (demoMode) return
    let mounted = true
    void client('customer').auth.getSession().then(result => { if (mounted) setSessionKnown(!!result.data.session) })
    return () => { mounted = false }
  }, [])
  const lastMessage = useRef<Record<string, string>>({})
  useEffect(() => {
    if (!customer.data || !catalog.data || !online || customer.isError) return
    const newAlerts: AlertItem[] = []
    for (const entry of customer.data) {
      const current = catalog.data.find(item => item.id === entry.service_id)
      if (!current) continue
      const key = customerMessage(entry, true, Infinity)
      if (entry.rejoined_at) newAlerts.push({
        key: entry.id + ':rejoined:' + entry.rejoined_at, label: entry.label, message: 'Rejoined',
        counter: current.counter, at: Date.parse(entry.rejoined_at),
      })
      if (entry.status === 'waiting' && entry.ahead !== null && entry.ahead <= 3) {
        const nearKey = entry.id + ':near:' + entry.rejoin_count
        const notified: string[] = JSON.parse(localStorage.getItem('queueflow-notified') ?? '[]') as string[]
        if (!notified.includes(nearKey)) {
          localStorage.setItem('queueflow-notified', JSON.stringify([...notified, nearKey].slice(-50)))
          browserNotify('QueueFlow · ' + entry.label, t('Your turn is approaching. Please get ready.'))
          if (wantsSound) sound()
        }
      }
      if (lastMessage.current[entry.id] === key) continue
      lastMessage.current[entry.id] = key
      if (key === 'Waiting') continue
      newAlerts.push({ key: entry.id + ':' + entry.status + ':' + entry.rejoin_count + ':' + key + ':' + entry.queue.availability + ':' + (entry.status_at ?? entry.issued_at),
        label: entry.label, message: key, counter: current.counter, at: Date.now() })
    }
    if (newAlerts.length) {
      const previous = loadAlerts()
      const additions = newAlerts.filter(item => !previous.some(saved => saved.key === item.key))
      if (additions.length) {
        const next = [...additions, ...previous].slice(0, 100)
        localStorage.setItem('queueflow-notifications', JSON.stringify(next))
        setAlerts(next)
        if (wantsSound && additions.some(item => item.message.startsWith('Your turn is now!'))) sound()
        for (const item of additions) {
          if (item.message.startsWith('Your turn is now!') || item.message === "You're next."
            || item.message === 'Your turn is approaching. Please get ready.') {
            browserNotify('QueueFlow · ' + item.label, t(item.message, { counter: item.counter }))
          }
        }
      }
    }
  }, [catalog.data, customer.data, customer.isError, online, wantsSound, t])
  return <div className="customer-page"><header className="customer-header"><div><Brand to="/customer" /><div className="customer-header-actions">
    <Language /><Link className="button secondary staff-entry" to="/staff">{t('Staff portal')}</Link></div></div></header>
    <main className="customer-content">
      {demoMode && <span className="demo-inline"><i />{t('Demo workspace')}</span>}
      <Offline />
      {page === 'home' && <><section className="welcome-hero"><div><span className="hero-label"><Ticket size={16} />QueueFlow</span>
        <h1>{t('Spend less time in line.')}</h1><p>{t('Get a digital ticket and follow your place in the queue from your phone.')}</p>
        <div className="welcome-actions"><Link className="button white" to="/facilities">{t('Get Started')}<ArrowRight size={17} /></Link>
          <Link className="button outline-white" to="/tokens">{t('My Tokens')}</Link></div>
      </div><div className="welcome-art" aria-hidden><Ticket size={138} strokeWidth={0.75} /><span /><span /><span /></div></section>
        <div className="customer-home-panels"><Panel title={t('Join Queue')} subtitle={t('Scan the service QR code or choose a facility to get started.')}>
          <Link className="button primary" to="/facilities"><ScanLine size={17} />{t('Choose a facility')}</Link></Panel>
          <Panel title={t('Help')} subtitle={t('Find out how to join, track or cancel a token.')}><Link className="button secondary" to="/help">{t('Help')}</Link><Install /></Panel></div></>}
      {['facilities','facility','join'].includes(page) && (catalog.isPending ? <Loading />
        : catalog.isError ? <Failure retry={() => void catalog.refetch()} />
        : page === 'facilities' ? <><h1>{t('Choose a facility')}</h1><div className="facility-grid">
          {[...new Map(services.map(s => [s.facility_slug, s])).values()].map(s =>
            <FacilityCard key={s.id} service={s} services={services.filter(item => item.facility_slug === s.facility_slug)}
              available={services.some(item => item.facility_slug === s.facility_slug && item.accepting)} />)}
          {!services.length && <Empty title={t('No services available')} />}</div></>
        : page === 'facility' ? <><Link className="back-link" to="/facilities"><ArrowLeft size={16} />{t('Back')}</Link><h1>{t('Choose a service')}</h1>
          <div className="facility-grid">{services.filter(s => s.facility_slug === facility).map(s => <ServiceCard key={s.id} service={s} />)}</div>
          {!services.some(s => s.facility_slug === facility) && <Empty title={t('Service unavailable')} />}</>
        : service ? <Join service={service} onIssued={issued => {
          setSessionKnown(true)
          const item = { key: issued.id + ':issued', label: issued.label, message: 'Token issued', counter: service.counter, at: Date.now() }
          const next = [item, ...loadAlerts().filter(saved => saved.key !== item.key)].slice(0, 100)
          localStorage.setItem('queueflow-notifications', JSON.stringify(next)); setAlerts(next)
        }} /> : <Empty title={t('Service unavailable')}><Link to="/facilities" className="button secondary">{t('Choose a facility')}</Link></Empty>)}
      {page === 'tokens' && <><h1>{t('My Tokens')}</h1>{customer.isPending ? <Loading /> : customer.isError ? <Failure retry={() => void customer.refetch()} />
        : customer.data?.length ? <div className="token-grid">{customer.data.map(item => {
          const s = services.find(service => service.id === item.service_id)
          return <Link to={'/track/' + item.id} className="panel token-summary" key={item.id}><div><Ticket size={19} /><strong>{item.label}</strong>
            <small>{i18n.language === 'si' ? s?.name_si : s?.name}</small></div><Status value={item.status} /><ArrowRight size={17} /></Link>
        })}</div> : <Empty title={t('No tokens yet')} body={t('Your queue status will appear here.')}><Link className="button primary" to="/facilities">{t('Join Queue')}</Link></Empty>}</>}
      {(page === 'ticket' || page === 'track') && (customer.isPending || catalog.isPending ? <Loading />
        : token && tokenService ? <Track token={token} service={tokenService} updated={customer.dataUpdatedAt}
          failed={customer.isError || catalog.isError} ticket={page === 'ticket'} />
        : customer.isError || catalog.isError ? <Failure retry={() => { void customer.refetch(); void catalog.refetch() }} />
        : <Empty title={t('Token unavailable')}><Link className="button secondary" to="/tokens">{t('My Tokens')}</Link></Empty>)}
      {page === 'notifications' && <><h1>{t('Notifications')}</h1><Panel title={t('Queue alerts')}>
        <label className="check-row"><Volume2 size={19} />{t('Sound alerts')}<input type="checkbox" checked={wantsSound} onChange={event => {
          useSettings.getState().setSound(event.target.checked); if (event.target.checked) void enableSound()
        }} /></label>
        <BrowserAlerts />
        {!alerts.length ? <Empty title={t('No notifications yet')} /> : <div className="notice-list">{alerts.map(item => <div key={item.key}>
          <Bell size={17} /><div><strong>{item.label} · {t(item.message, { counter: item.counter })}</strong><small>{prettyDate(item.at, undefined, i18n.language)} · {time(item.at, undefined, i18n.language)}</small></div></div>)}</div>}</Panel></>}
      {page === 'help' && <><h1>{t('Help')}</h1><Panel title={t('Using QueueFlow')}><div className="help-list">
        <details open><summary>{t('How do I get a token?')}</summary><p>{t('Scan the service QR code or choose a facility to get started.')}</p></details>
        <details><summary>{t('What if I miss my turn?')}</summary><p>{t('Your turn was missed. Please contact counter staff to rejoin the queue.')}</p></details>
        <details><summary>{t('Why did the estimated wait change?')}</summary><p>{t('This estimate may change as the queue moves.')}</p></details>
        <details><summary>{t('Can I get a token without a phone?')}</summary><p>{t('Ask counter staff for a printed walk-in token and follow the public display.')}</p></details>
        <Install /></div></Panel></>}
    </main>
    <nav className="customer-nav" aria-label={t('Customer navigation')}>{nav.map(item => <NavLink end key={item.to} to={item.to}><item.icon size={21} /><span>{t(item.label)}</span></NavLink>)}</nav>
  </div>
}
function BrowserAlerts() {
  const { t } = useTranslation()
  const [permission, setPermission] = useState(() => 'Notification' in window ? Notification.permission : 'unsupported')
  return <div className="stack">
    <p className="muted">{t('Browser alerts tell you when 3 or fewer people are ahead and when your token is called. They work only while QueueFlow is open in this browser — keep the tab open.')}</p>
    {permission === 'granted' ? <p className="feedback success">{t('Browser alerts are on for this device.')}</p>
      : permission === 'denied' ? <p className="feedback warning">{t('Browser alerts are blocked. Allow notifications for this site in your browser settings.')}</p>
      : permission === 'unsupported' ? <p className="feedback warning">{t('This browser does not support notifications.')}</p>
      : <Button variant="secondary" onClick={() => void Notification.requestPermission().then(setPermission)}>
          <Bell size={16} />{t('Enable browser alerts')}</Button>}
  </div>
}
function FacilityCard({ service, services, available }: { service: Service; services: Service[]; available: boolean }) {
  const { t, i18n } = useTranslation()
  const names = useNames(service)
  const Icon = serviceIcon(service)
  return <article className="panel facility-card"><div className="metric-icon blue"><Icon size={24} /></div>
    <h2>{names.facility}</h2><p>{services.map(item => i18n.language === 'si' ? item.name_si : item.name).join(' · ')}</p>
    <Status value={available ? 'open' : service.availability} />
    <Link className="button secondary" to={'/facilities/' + service.facility_slug}>{t('Continue')}<ArrowRight size={16} /></Link></article>
}
function ServiceCard({ service }: { service: Service }) {
  const { t } = useTranslation()
  const names = useNames(service)
  return <article className="panel facility-card"><div className="metric-icon blue"><Ticket size={24} /></div>
    <h2>{names.service}</h2><p>{service.counter}</p><Status value={service.availability} />
    <p>{t('Waiting customers')} · {service.waiting}</p><p><EstimateText estimate={service.estimate} /></p>
    {service.accepting ? <Link className="button primary" to={joinPath(service)}>{t('Join Queue')}<ArrowRight size={16} /></Link>
      : <Button disabled>{t('Join Queue')}</Button>}</article>
}
function Join({ service, onIssued }: { service: Service; onIssued: (token: { id: string; label: string }) => void }) {
  const { t } = useTranslation()
  const names = useNames(service)
  const online = useLive(state => state.online)
  const action = useOperation('customer')
  const [captcha, setCaptcha] = useState('')
  const [nic, setNic] = useState('')
  const [mobile, setMobile] = useState('')
  const [revision, setRevision] = useState(0)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const request = useRef(crypto.randomUUID())
  const locked = useRef(false)
  const navigate = useNavigate()
  const nicValid = /^([0-9]{12}|[0-9]{9}[VvXx])$/.test(nic.replace(/[\s-]/g, ''))
  const mobileValid = /^(\+94|94|0)7[0-9]{8}$/.test(mobile.replace(/[\s-]/g, ''))
  async function issue() {
    if (locked.current || !online || !service.accepting || !nicValid || !mobileValid) return
    locked.current = true; setBusy(true); setError('')
    try {
      await ensureCustomer(captcha || undefined)
      const result = await action.mutateAsync({ service: service.id, action: 'issue_digital', request: request.current, data: { nic, mobile } })
      if (result.token) { onIssued(result.token); navigate('/ticket/' + result.token.id) }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'QueueFlow could not complete this request.')
      setCaptcha(''); setRevision(value => value + 1)
    } finally { locked.current = false; setBusy(false) }
  }
  return <div className="customer-narrow"><Link className="back-link" to={'/facilities/' + service.facility_slug}><ArrowLeft size={17} />{t('Back')}</Link>
    <h1>{t('Review your queue')}</h1><Panel title={names.service} subtitle={names.facility + ' · ' + service.counter}>
      <Status value={service.availability} />
      <dl className="detail-grid"><div><dt>{t('Waiting customers')}</dt><dd>{service.waiting}</dd></div>
        <div><dt>{t('Estimated wait')}</dt><dd><EstimateText estimate={online ? service.estimate : null} /></dd></div></dl>
      <p className="muted">{t('This estimate may change as the queue moves.')}</p>
      <p className="feedback info"><CircleHelp size={18} />{t('Please arrive when called. If you miss your turn, speak to counter staff to rejoin.')}</p>
      {!service.accepting && <p className="feedback warning">{t('This service is not issuing new tokens.')}</p>}
      <label>{t('NIC number')}<input value={nic} onChange={event => setNic(event.target.value)}
        placeholder="200012345678 or 741922757V" autoComplete="off" maxLength={15} inputMode="text" />
        {nic && !nicValid && <small role="alert">{t('Enter a valid NIC number')}</small>}</label>
      <label>{t('Mobile number')}<input value={mobile} onChange={event => setMobile(event.target.value)}
        placeholder="07X XXX XXXX" autoComplete="tel" maxLength={15} inputMode="tel" />
        {mobile && !mobileValid && <small role="alert">{t('Enter a valid mobile number')}</small>}</label>
      <p className="muted">{t('One token per NIC and mobile number. Your NIC is stored only as a secure hash.')}</p>
      {!demoMode && <Captcha onToken={setCaptcha} revision={revision} />}
      {error && <Failure message={error} />}
      <Button disabled={busy || !online || !service.accepting || !nicValid || !mobileValid || (!demoMode && needsCaptcha && !captcha)} onClick={() => void issue()}><Ticket size={18} />{t(busy ? 'Loading…' : 'Get My Token')}</Button>
    </Panel></div>
}
function Track({ token, service, updated, failed, ticket }: { token: CustomerToken; service: Service; updated: number; failed: boolean; ticket: boolean }) {
  const { t, i18n } = useTranslation()
  const names = useNames(service)
  const online = useLive(state => state.online)
  const now = useNow()
  const mutation = useOperation('customer')
  const [confirm, setConfirm] = useState(false)
  const [error, setError] = useState('')
  const request = useRef(crypto.randomUUID())
  const reconnectedAt = useLive(state => state.reconnectedAt)
  const fresh = online && !failed && updated >= reconnectedAt && now - updated < 70_000
  const estimate = fresh && token.status === 'waiting' ? token.estimate : null
  const remaining = estimate?.reason === 'available' ? secondsLeft(estimate.target, anchor(token.server_time, updated, now)) : 0
  const state = !online ? 'Offline' : customerMessage(token, fresh, remaining)
  async function cancel() {
    setError('')
    try {
      await mutation.mutateAsync({ service: service.id, action: 'cancel_customer', token: token.id, request: request.current })
      setConfirm(false); notify(t('Cancelled'))
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'QueueFlow could not complete this request.') }
  }
  return <div className="customer-narrow"><Link className="back-link" to="/tokens"><ArrowLeft size={17} />{t('My Tokens')}</Link>
    <h1>{t(ticket ? 'Your digital ticket' : 'Track My Queue')}</h1>
    <div className="digital-ticket"><div><span className="hero-label"><Ticket size={17} />{t('Token')}</span><strong>{token.label}</strong>
      <p>{names.facility} · {names.service}</p><span className="hero-meta"><MapPin size={16} />{service.counter}</span>
    </div><div className="ticket-bottom"><span>{prettyDate(token.issued_at, service.timezone, i18n.language)} · {time(token.issued_at, service.timezone, i18n.language)}</span><Status value={token.status} /></div></div>
    <div className={'feedback ' + (token.status === 'called' && fresh ? 'success' : 'info')} role="status"><Radio size={18} />{t(state, { counter: service.counter })}</div>
    {token.rejoin_count > 0 && token.status === 'waiting' && <div className="feedback info">{t('Rejoined')}</div>}
    {token.queue.availability === 'draining' && token.status === 'waiting' && <div className="feedback warning">{t('Queue draining')}</div>}
    <Panel title={t('Queue position')} aside={<Connection fresh={fresh} />}>
      <div className="track-metrics">
        <div><Users size={18} /><small>{t('People ahead')}</small><strong>{fresh ? token.ahead ?? '—' : '—'}</strong></div>
        <div><Ticket size={18} /><small>{t('Now serving')}</small><strong>{fresh ? token.queue.active_label ?? '—' : '—'}</strong></div>
        <div><Clock3 size={18} /><small>{t('Estimated wait')}</small><strong>{estimate?.reason === 'available' ? clock(remaining) : '—'}</strong></div>
      </div>
      {estimate && estimate.reason !== 'available' && state !== estimateReasons[estimate.reason] &&
        <p className="muted">{t(estimateReasons[estimate.reason])}</p>}
      <p className="muted">{t('Last updated')} · {time(updated, service.timezone, i18n.language, true)}</p>
      {ticket ? <Link className="button primary" to={'/track/' + token.id}>{t('Track My Queue')}<ArrowRight size={16} /></Link>
        : token.status === 'waiting' && <Button variant="danger" disabled={!fresh} onClick={() => setConfirm(true)}>{t('Cancel My Token')}</Button>}
    </Panel>
    <Modal open={confirm} change={setConfirm} title={t('Cancel this token?')} description={t('Your place in this queue will be released.')}>
      {error && <Failure message={error} />}<div className="dialog-buttons"><Button variant="secondary" onClick={() => setConfirm(false)}>{t('Back')}</Button>
        <Button variant="danger" disabled={!fresh || mutation.isPending} onClick={() => void cancel()}>{t('Cancel My Token')}</Button></div></Modal>
  </div>
}

