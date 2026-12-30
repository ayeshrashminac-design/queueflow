import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowDownUp, ArrowRight, ArrowUpRight, CalendarDays, ChevronRight,
  Clock3, History as HistoryIcon, Monitor, Pause, Play, Plus, Radio, ScanLine, Search, Ticket,
  TicketCheck, TicketPlus, TicketX, Timer, Users } from 'lucide-react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Workspace } from '../../components/Workspace'
import { Button, Empty, EstimateText, Failure, Loading, Modal, Panel, Select, Status, displayPath, joinPath, statuses } from '../../components/ui'
import { useLive, useNow, useOperation, useQueue, useSettings, notify } from '../../lib/state'
import { anchor, clock, duration, prettyDate, secondsLeft, time, today } from '../../lib/time'
import type { Access, Action, Operation, Service, Token, TokenStatus } from '../../lib/types'

const ActivityChart = lazy(() => import('./ActivityChart'))
const Administrative = lazy(() => import('../admin'))
type View = 'overview' | 'queue' | 'walk-in' | 'missed' | 'history' | 'counter' | 'admin' | 'help'
const names: Record<View, string> = {
  overview: 'Overview', queue: 'Live Queue', 'walk-in': 'Walk-in Tokens', missed: 'Missed Tokens',
  history: 'Queue History', counter: 'My Counter', admin: 'Administration', help: 'Help',
}
const actionLabel: Record<Action, string> = {
  issue_digital: 'Get My Token', issue_walkin: 'Issue Walk-in Token', call_next: 'Call Next', start: 'Start Service',
  complete: 'Complete Service', miss: 'Mark as Missed', rejoin: 'Rejoin Token', cancel_walkin: 'Cancel walk-in token',
  cancel_customer: 'Cancel My Token', pause: 'Pause Queue', resume: 'Resume Queue', drain: 'Stop Token Issuance',
  close: 'Close Counter', configure: 'Save settings', assign_staff: 'Save', add_staff: 'Add staff', create_service: 'Create service', set_priority: 'Priority',
}
interface Confirmation { action: Action; token?: string; detail: string }

export default function Operations({ view }: { view: View }) {
  const { t } = useTranslation()
  const location = useLocation()
  const access = useQueue('operator', 'queue_access', {})
  const catalog = useQueue('public', 'queue_catalog', {})
  const choice = useSettings(state => state.service)
  const navigation = useNavigate()
  const data = access.data
  const services = (catalog.data ?? []).filter(s => data?.services.some(item => item.id === s.id))
  const eligible = view === 'admin' ? services.filter(s => data?.services.some(a => a.id === s.id && a.admin)) : services
  const service = eligible.find(s => s.id === choice) ?? eligible[0]
  if (access.isPending || catalog.isPending) return <div className="standalone-load"><Loading /></div>
  if (access.isError || catalog.isError) return <div className="standalone-load"><Failure retry={() => { void access.refetch(); void catalog.refetch() }} /></div>
  if (!data?.services.length) return <div className="standalone-load"><Empty title={t('Staff access required')} body={t('Sign in with an enabled facility assignment.')}>
    <Button onClick={() => navigation('/sign-in', { state: { from: location.pathname } })}>{t('Sign in')}</Button><Link className="button secondary" to="/customer">{t('Customer App')}</Link>
  </Empty></div>
  return <Workspace service={service} services={eligible} access={data} title={names[view]}>
    {!service ? <Empty title={t('No authorized service')} /> : view === 'admin'
      ? <Suspense fallback={<Loading />}><Administrative key={service.id} service={service} /></Suspense>
      : <Station key={service.id + view} service={service} access={data} view={view} />}
  </Workspace>
}

function Metric({ label, value, detail, icon, color }: { label: string; value: ReactNode; detail: string; icon: ReactNode; color: string }) {
  return <article className="metric panel"><div className={'metric-icon ' + color}>{icon}</div><div><p>{label}</p>
    <strong>{value}</strong><small>{detail}</small></div></article>
}

function Station({ service, access, view }: { service: Service; access: Access; view: Exclude<View, 'admin'> }) {
  const { t, i18n } = useTranslation()
  const live = useQueue('operator', 'queue_staff', { p_service: service.id })
  const report = useQueue('operator', 'queue_report', { p_service: service.id, p_day: live.data?.day ?? today(service.timezone) }, view === 'overview')
  const op = useOperation('operator')
  const now = useNow()
  const online = useLive(state => state.online)
  const reconnectedAt = useLive(state => state.reconnectedAt)
  const [confirm, setConfirm] = useState<Confirmation | null>(null)
  const [receipt, setReceipt] = useState<Operation | null>(null)
  const [week, setWeek] = useState(false)
  const [failure, setFailure] = useState('')
  const [priorityWalkin, setPriorityWalkin] = useState(false)
  const pendingRequest = useRef<{ signature: string; id: string } | null>(null)
  const liveData = live.data
  const active = liveData?.active
  const fresh = online && !live.isError && live.dataUpdatedAt >= reconnectedAt && now - live.dataUpdatedAt < 70_000
  async function run(action: Action, token?: string, data: Record<string, unknown> = {}) {
    if (!fresh || op.isPending) return
    setFailure('')
    const signature = action + ':' + (token ?? '') + ':' + JSON.stringify(data)
    if (pendingRequest.current?.signature !== signature) pendingRequest.current = { signature, id: crypto.randomUUID() }
    try {
      const response = await op.mutateAsync({ service: service.id, action, token, data, request: pendingRequest.current.id })
      pendingRequest.current = null
      if (action === 'issue_walkin') setReceipt(response)
      setConfirm(null)
      notify(t(action === 'issue_walkin' ? 'Token issued' : 'Queue updated'))
    } catch (error) {
      setFailure(error instanceof Error ? error.message : 'QueueFlow could not complete this request.')
    }
  }
  if (live.isPending) return <Loading />
  if (!liveData) return <Failure retry={() => void live.refetch()} />
  const currentServerTime = anchor(liveData.server_time, live.dataUpdatedAt, now)
  const canCall = fresh && !active && liveData.waiting.length > 0 && ['open','draining'].includes(service.availability)
  const activeGrace = secondsLeft(active?.grace_until ?? null, currentServerTime)
  const currentElapsed = active?.started_at ? Math.max(0, (currentServerTime - Date.parse(active.started_at)) / 1000) : 0
  const settings = <>
    <div className="queue-setting"><div><strong>{t('Service availability')}</strong><small>{t('Pause new calls or keep serving while issuance is stopped.')}</small></div><Status value={service.availability} /></div>
    <div className="setting-actions">
      <Button variant="secondary" disabled={!fresh || !['open','draining'].includes(service.availability) || op.isPending}
        onClick={() => setConfirm({ action: 'pause', detail: 'Stop new calls and hide waiting-time estimates until resumed.' })}><Pause size={16} />{t('Pause Queue')}</Button>
      <Button variant="secondary" disabled={!fresh || service.availability === 'open' || op.isPending}
        onClick={() => setConfirm({ action: 'resume', detail: 'Restore queue operations for this service.' })}><Play size={16} />{t('Resume Queue')}</Button>
      <Button variant="secondary" disabled={!fresh || service.availability !== 'open' || op.isPending}
        onClick={() => setConfirm({ action: 'drain', detail: 'Continue serving waiting customers while new tokens are blocked.' })}>{t('Stop Token Issuance')}</Button>
      <Button variant="danger" disabled={!fresh || service.availability === 'closed' || !!active || liveData.waiting.length > 0 || op.isPending}
        onClick={() => setConfirm({ action: 'close', detail: 'The counter will close until it is reopened.' })}>{t('Close Counter')}</Button>
    </div></>
  const activeCard = <div className="serving-hero">
    <div className="hero-art" aria-hidden><div className="hero-ring hero-ring-a" /><div className="hero-ring hero-ring-b" /><div className="hero-ring hero-ring-c" />
      <div className="hero-ticket"><Ticket size={75} strokeWidth={1.1} /><i /><i /><i /></div></div>
    <div className="hero-content"><span className="hero-label"><Radio size={15} />{t('Now serving')}</span>
      <div className={'hero-number' + (!active ? ' no-number' : '')}>{active?.label ?? '—'}</div>
      <div className="hero-meta"><span>{service.counter}</span><i /><span>{active ? t(statuses[active.status]) : t('Counter idle')}</span></div>
    </div>
    {view === 'overview' ? <Button asChild variant="white" className="hero-button">
      <Link to="/staff/queue">{t('Open live queue')}<ArrowRight size={15} /></Link>
    </Button>
      : <div className="hero-actions">{active?.status === 'called' ? <>
        <span className="hero-timer"><Timer size={17} />{fresh ? clock(activeGrace) : '—'}</span>
        <Button variant="white" disabled={!fresh || op.isPending} onClick={() => void run('start', active.id)}>{t('Start Service')}</Button>
        <Button variant="white" disabled={!fresh || activeGrace > 0 || op.isPending} onClick={() => setConfirm({
          action: 'miss', token: active.id, detail: 'Mark this call as missed and release the counter.',
        })}>{t('Mark as Missed')}</Button>
      </> : active?.status === 'in_service' ? <>
        <span className="hero-timer"><Timer size={17} />{fresh ? clock(currentElapsed) : '—'}</span>
        <Button variant="white" disabled={!fresh || op.isPending} onClick={() => void run('complete', active.id)}>{t('Complete Service')}</Button>
      </> : <Button variant="white" disabled={!canCall || op.isPending} onClick={() => void run('call_next')}>{t('Call Next')}<ArrowRight size={16} /></Button>}</div>}
  </div>
  const issue = <Button disabled={!fresh || !service.accepting || op.isPending} onClick={() => void run('issue_walkin', undefined, { priority: priorityWalkin })}><Plus size={18} />{t('Issue Walk-in Token')}</Button>
  return <>
    {!fresh && online && <div className="feedback warning">{t('Reconnecting')} <Button variant="secondary" onClick={() => void live.refetch()}>{t('Retry')}</Button></div>}
    {failure && <Failure message={failure} />}
    {view === 'overview' && <>
      <div className="metrics">
        <Metric icon={<Users size={21} />} color="blue" label={t('Waiting customers')} value={liveData.waiting.length} detail={t('In the live queue')} />
        <Metric icon={<TicketCheck size={21} />} color="green" label={t('Completed today')} value={liveData.completed} detail={t('Services completed')} />
        <Metric icon={<Clock3 size={21} />} color="violet" label={t('Avg. service time')} value={duration(liveData.average)} detail={t('Last 10 valid services')} />
        <Metric icon={<TicketX size={21} />} color="amber" label={t('Missed calls')} value={liveData.missed} detail={t('Call events today')} />
      </div>
      <div className="overview-grid"><div className="overview-left">
        {activeCard}
        <Panel title={t('Queue activity')} subtitle={t(week ? 'Tokens issued over seven days' : 'Today’s service activity')}
          aside={<Select aria-label={t('Chart range')} value={week ? 'week' : 'today'} onChange={e => setWeek(e.target.value === 'week')}>
            <option value="today">{t('Today')}</option><option value="week">{t('Last 7 days')}</option></Select>} className="activity-panel">
          {report.data ? <><div className="chart-legend"><span><i />{t(week ? 'Issued' : 'Digital')}</span>{!week && <span><i />{t('Walk-in')}</span>}</div>
            <Suspense fallback={<Loading />}><ActivityChart report={report.data} week={week} compact /></Suspense></> : report.isError ? <Failure retry={() => void report.refetch()} /> : <Loading />}
        </Panel>
      </div><div className="overview-right">
        <Panel title={t('Live waiting list')} subtitle={t('{{count}} waiting for this counter', { count: liveData.waiting.length })}
          aside={<Link to="/staff/queue" className="icon-button panel-link" aria-label={t('Live Queue')}><ArrowUpRight size={19} /></Link>} className="waiting-panel">
          {liveData.waiting.length ? <div className="waiting-list">
            {liveData.waiting.slice(0, 4).map((token, index) => <div className="waiting-row" key={token.id}>
              <span className={'rank ' + (index === 0 ? 'first' : '')}>{String(index + 1).padStart(2, '0')}</span>
              <div><strong>{token.label}</strong>{token.priority && <span className="next-tag"> {t('Priority')}</span>}<small>{t(token.source === 'digital' ? 'Digital' : 'Walk-in')}</small></div>
              {index === 0 ? <span className="next-tag">{t('Up next')}</span> : <time>{time(token.issued_at, service.timezone, i18n.language)}</time>}
            </div>)}</div> : <Empty title={t('No waiting tokens')} />}
          <Link className="button secondary full-list" to="/staff/queue">{t('View queue')}<ChevronRight size={16} /></Link>
        </Panel>
        <Panel title={t('Quick actions')} className="quick-panel">
          <button disabled={!fresh || !service.accepting || op.isPending} onClick={() => void run('issue_walkin')}><span className="quick-icon blue"><TicketPlus size={19} /></span><span><strong>{t('Issue walk-in token')}</strong><small>{t('Add a customer to the queue')}</small></span><ChevronRight size={17} /></button>
          <Link to={displayPath(service)}><span className="quick-icon violet"><Monitor size={19} /></span><span><strong>{t('Open public display')}</strong><small>{t('Show the current call on a screen')}</small></span><ChevronRight size={17} /></Link>
          <Link to="/staff/history"><span className="quick-icon green"><HistoryIcon size={19} /></span><span><strong>{t('Queue history')}</strong><small>{t('Review calls and completed visits')}</small></span><ChevronRight size={17} /></Link>
        </Panel>
      </div></div>
      <Panel title={t('Recent tokens')} subtitle={t('Latest activity for this service')} aside={<Link className="button secondary" to="/staff/history">{t('View all')}<ChevronRight size={15} /></Link>}>
        <TokenTable rows={liveData.recent.slice(0, 5)} service={service} />
      </Panel>
    </>}
    {view === 'queue' && <div className="overview-grid"><div className="overview-left">{activeCard}<Panel title={t('Ordered waiting list')} aside={issue}>
      <TokenTable rows={liveData.waiting} service={service} action={token => <>
        <Button variant="subtle" disabled={!fresh || op.isPending}
          onClick={() => void run('set_priority', token.id, { priority: !token.priority })}>{t(token.priority ? 'Remove priority' : 'Make priority')}</Button>
        {token.source === 'walk-in' && <Button variant="subtle" disabled={!fresh || op.isPending} onClick={() => setConfirm({ action: 'cancel_walkin', token: token.id, detail: 'Release this walk-in customer’s place in the queue.' })}>{t('Cancel')}</Button>}</>} />
    </Panel></div><div><Panel title={t('Counter status')}>{settings}</Panel></div></div>}
    {view === 'walk-in' && <Panel title={t('Walk-in Tokens')} subtitle={t('Walk-in and digital customers share the same queue.')}
      aside={<div className="setting-actions"><label className="check-row"><input type="checkbox" checked={priorityWalkin}
        onChange={event => setPriorityWalkin(event.target.checked)} />{t('Priority (elderly, disabled, pregnant)')}</label>{issue}</div>}>
      <TokenTable rows={liveData.waiting.filter(token => token.source === 'walk-in')} service={service} action={token => <>
        <Button variant="subtle" disabled={!fresh || op.isPending}
          onClick={() => void run('set_priority', token.id, { priority: !token.priority })}>{t(token.priority ? 'Remove priority' : 'Make priority')}</Button>
        <Button variant="subtle" disabled={!fresh || op.isPending} onClick={() => setConfirm({ action: 'cancel_walkin', token: token.id, detail: 'Release this walk-in customer’s place in the queue.' })}>{t('Cancel')}</Button></>} />
    </Panel>}
    {view === 'missed' && <Missed service={service} fresh={fresh} busy={op.isPending} onRejoin={token =>
      setConfirm({ action: 'rejoin', token, detail: 'Confirm the customer has returned in person. Rejoin them behind up to two waiting customers.' })} />}
    {view === 'history' && <History service={service} />}
    {view === 'counter' && <Panel title={service.counter} subtitle={access.name ?? undefined}>{settings}
      <dl className="detail-grid"><div><dt>{t('Grace period')}</dt><dd>{duration(liveData.settings.grace_seconds)}</dd></div>
        <div><dt>{t('Token prefix')}</dt><dd>{liveData.settings.prefix}</dd></div><div><dt>{t('Timezone')}</dt><dd>{service.timezone}</dd></div></dl>
    </Panel>}
    {view === 'help' && <Panel title={t('Counter help')}><div className="help-list">
      <details open><summary>{t('Calling and serving')}</summary><p>{t('Call the first waiting customer, start service after check-in, then complete the token.')}</p></details>
      <details><summary>{t('Missed turns')}</summary><p>{t('Wait until the grace period expires. Mark a missed call manually. A customer who returns can rejoin once behind up to two waiting customers.')}</p></details>
      <details><summary>{t('Joining by QR code')}</summary><p>{t('Customers can join in a mobile browser. The link below opens this counter’s service.')}</p><Link className="button secondary" to={joinPath(service)}><ScanLine size={16} />{t('Join Queue')}</Link></details>
    </div></Panel>}
    <Modal open={!!confirm} change={open => { if (!open && !op.isPending) setConfirm(null) }}
      title={confirm ? t(actionLabel[confirm.action]) : ''} description={confirm ? t(confirm.detail) : ''}>
      {failure && <Failure message={failure} />}<div className="dialog-buttons"><Button variant="secondary" disabled={op.isPending} onClick={() => setConfirm(null)}>{t('Cancel')}</Button>
      <Button disabled={op.isPending || !fresh} onClick={() => { if (confirm) void run(confirm.action, confirm.token) }}>{t(op.isPending ? 'Loading…' : 'Confirm')}</Button></div>
    </Modal>
    <Modal open={!!receipt} change={open => { if (!open) setReceipt(null) }} title={t('Walk-in token issued')} description={service.name + ' · ' + service.counter}>
      {receipt?.token && <div className="paper-token print-target"><img src="/icons/logo.svg" alt="" /><strong>{receipt.token.label}</strong>
        <p>{service.facility} · {service.name}</p><p>{service.counter} · {prettyDate(receipt.token.issued_at, service.timezone)} · {time(receipt.token.issued_at, service.timezone)}</p>
        <p>{t('People ahead')} · {receipt.ahead ?? '—'}</p><p>{t('Estimated wait')} · <EstimateText estimate={receipt.estimate} /></p>
      </div>}
      <Button onClick={() => window.print()}>{t('Print Token')}</Button>
    </Modal>
  </>
}

function TokenTable({ rows, service, detail, action }: {
  rows: Token[]; service: Service; detail?: boolean; action?: (token: Token) => ReactNode
}) {
  const { t, i18n } = useTranslation()
  if (!rows.length) return <Empty title={t('No matching tokens')} />
  return <div className="table-scroll" tabIndex={0}><table><thead><tr>
    <th>{t('Token')}</th><th>{t('Source')}</th><th>{t('Issued')}</th><th>{t('Status')}</th>
    {detail && <><th>{t('First call')}</th><th>{t('Repeat call')}</th><th>{t('Started')}</th><th>{t('Completed')}</th><th>{t('Rejoins')}</th></>}
    {action && <th>{t('Actions')}</th>}
  </tr></thead><tbody>{rows.map(token => <tr key={token.id}>
    <td><span className="table-token"><Ticket size={15} />{token.label}</span>{token.priority && <span className="next-tag"> {t('Priority')}</span>}</td>
    <td>{t(token.source === 'digital' ? 'Digital' : 'Walk-in')}</td>
    <td>{time(token.issued_at, service.timezone, i18n.language)}{detail && <small>{token.day}</small>}</td>
    <td><Status value={token.status} /></td>
    {detail && <><td>{time(token.first_call_at, service.timezone)}</td><td>{time(token.calls?.[1]?.called_at ?? null, service.timezone)}{token.calls?.[1]?.outcome && <small>{t(token.calls[1].outcome)}</small>}</td>
      <td>{time(token.started_at, service.timezone)}</td><td>{time(token.completed_at, service.timezone)}</td><td>{token.rejoin_count}</td></>}
    {action && <td>{action(token)}</td>}
  </tr>)}</tbody></table></div>
}

function Pager({ page, count, setPage }: { page: number; count: number; setPage: (page: number) => void }) {
  const { t } = useTranslation()
  return <div className="pager"><Button variant="secondary" disabled={page === 0} onClick={() => setPage(page - 1)}>{t('Previous')}</Button>
    <span>{t('Page {{page}}', { page: page + 1 })}</span><Button variant="secondary" disabled={count < 31} onClick={() => setPage(page + 1)}>{t('Next')}</Button></div>
}
function Missed({ service, fresh, busy, onRejoin }: { service: Service; fresh: boolean; busy: boolean; onRejoin: (id: string) => void }) {
  const { t } = useTranslation()
  const [page, setPage] = useState(0)
  const rows = useQueue('operator', 'queue_history', { p_service: service.id, p_status: 'missed', p_day: null, p_search: null, p_offset: page * 30 })
  return <Panel title={t('Missed Tokens')} subtitle={t('Approve one rejoin after the customer returns to the counter.')}>
    {rows.data ? <><TokenTable rows={rows.data.slice(0, 30)} service={service} action={token => <Button variant="secondary"
      disabled={token.rejoin_count > 0 || service.availability === 'closed' || !fresh || busy} onClick={() => onRejoin(token.id)}>
      {t(token.rejoin_count ? 'Already rejoined' : 'Rejoin Token')}</Button>} /><Pager page={page} count={rows.data.length} setPage={setPage} /></>
      : rows.isError ? <Failure retry={() => void rows.refetch()} /> : <Loading />}
  </Panel>
}
function History({ service }: { service: Service }) {
  const { t } = useTranslation()
  const [params, setParams] = useSearchParams()
  const search = params.get('q') ?? ''
  const [filter, setFilter] = useState(search)
  const [page, setPage] = useState(0)
  const day = params.get('day') || ''
  const status = params.get('status') || ''
  useEffect(() => { setFilter(search); setPage(0) }, [search])
  useEffect(() => {
    const timer = setTimeout(() => { if (filter !== search) setParams(prev => {
      const next = new URLSearchParams(prev)
      if (filter) next.set('q', filter); else next.delete('q')
      return next
    }, { replace: true }) }, 250)
    return () => clearTimeout(timer)
  }, [filter, search, setParams])
  const rows = useQueue('operator', 'queue_history', {
    p_service: service.id, p_day: day || null, p_status: status || null, p_search: search || null, p_offset: page * 30,
  })
  function param(key: string, value: string) {
    setPage(0)
    setParams(prev => { const next = new URLSearchParams(prev); if (value) next.set(key, value); else next.delete(key); return next })
  }
  return <Panel title={t('Queue History')} subtitle={t('Search issued tokens, service outcomes and call attempts.')}>
    <div className="filters"><label><Search size={15} />{t('Search tokens')}<input value={filter} onChange={e => { setPage(0); setFilter(e.target.value) }} placeholder="A-001" maxLength={80} /></label>
      <label><CalendarDays size={15} />{t('Date')}<input type="date" value={day} onChange={e => param('day', e.target.value)} /></label>
      <label><ArrowDownUp size={15} />{t('Status')}<Select value={status} onChange={e => param('status', e.target.value)}><option value="">{t('All statuses')}</option>
        {(['waiting','called','in_service','completed','missed','cancelled'] as TokenStatus[]).map(value => <option key={value} value={value}>{t(statuses[value])}</option>)}</Select></label></div>
    {rows.data ? <><TokenTable rows={rows.data.slice(0, 30)} service={service} detail /><Pager page={page} count={rows.data.length} setPage={setPage} /></>
      : rows.isError ? <Failure retry={() => void rows.refetch()} /> : <Loading />}
  </Panel>
}

