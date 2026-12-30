import { lazy, Suspense, useState, type FormEvent } from 'react'
import { CalendarDays, Copy, Download, Printer, QrCode, Save } from 'lucide-react'
import { QRCodeCanvas } from 'qrcode.react'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import { Button, Empty, Failure, Loading, Panel, Select, Status, joinPath, useNames } from '../../components/ui'
import { csv, download } from '../../lib/export'
import { notify, useLive, useOperation, useQueue } from '../../lib/state'
import { duration, prettyDate, time, today } from '../../lib/time'
import type { Assignment, Service, StaffState } from '../../lib/types'

const ActivityChart = lazy(() => import('../operations/ActivityChart'))
const tabs = ['Reports', 'Facility Settings', 'Staff assignments', 'QR codes', 'Audit log'] as const
type Tab = typeof tabs[number]
const text = z.string().trim().min(1).max(80)
const schema = z.object({
  facility: text, facility_si: text, name: text, name_si: text,
  counter: z.string().trim().min(1).max(50), prefix: z.string().regex(/^[A-Z]{1,4}$/),
  timezone: z.string().min(1).max(100), grace_seconds: z.coerce.number().int().min(15).max(900),
})

export default function Administrative({ service }: { service: Service }) {
  const { t } = useTranslation()
  const [tab, setTab] = useState<Tab>('Reports')
  const [page, setPage] = useState(0)
  const admin = useQueue('operator', 'queue_admin', { p_service: service.id, p_offset: page * 30 }, tab === 'Staff assignments' || tab === 'Audit log')
  const live = useQueue('operator', 'queue_staff', { p_service: service.id }, tab === 'Facility Settings')
  const names = useNames(service)
  return <>
    <div className="tab-bar" aria-label={t('Administration')}>{tabs.map(item => <button key={item} type="button"
      aria-pressed={tab === item} className={tab === item ? 'selected' : ''} onClick={() => { setTab(item); setPage(0) }}>{t(item)}</button>)}</div>
    {tab === 'Reports' && <Reports service={service} />}
    {tab === 'QR codes' && <QrCodes service={service} />}
    {tab === 'Facility Settings' && (live.data ? <div className="stack"><Settings service={service} live={live.data} /><CreateService service={service} /></div> : live.isError ? <Failure retry={() => void live.refetch()} /> : <Loading />)}
    {tab === 'Staff assignments' && (admin.data ? <div className="stack"><AddStaff service={service} />
      <Panel title={t('Staff assignments')} subtitle={names.facility}>
      {admin.data.staff.length ? <div className="assignment-list">{admin.data.staff.map(item =>
        <StaffAssignment key={item.user_id + item.service_id} record={item} service={service} />)}</div>
        : <Empty title={t('No staff assignments')} />}
      </Panel></div> : admin.isError ? <Failure retry={() => void admin.refetch()} /> : <Loading />)}
    {tab === 'Audit log' && (admin.data ? <Panel title={t('Audit log')} subtitle={names.facility + ' · ' + names.service}>
      <div className="table-scroll" tabIndex={0}><table><thead><tr>
        {['Event', 'Timestamp', 'Token', 'Actor', 'Action', 'Previous state', 'Resulting state', 'Version'].map(title => <th key={title}>{t(title)}</th>)}</tr></thead>
        <tbody>{admin.data.events.slice(0, 30).map(item => <tr key={item.id}><td>{item.id}</td>
          <td>{prettyDate(item.occurred_at, service.timezone)} · {time(item.occurred_at, service.timezone)}</td><td>{item.label || '—'}</td>
          <td>{item.actor_name || '—'}</td><td>{t(item.action.replaceAll('_', ' '))}</td><td>{t(item.previous_status ?? '—')}</td>
          <td>{t(item.resulting_status ?? '—')}</td><td>{item.version}</td></tr>)}</tbody></table></div>
      {!admin.data.events.length && <Empty title={t('No audit events')} />}
      <div className="pager"><Button variant="secondary" disabled={page === 0} onClick={() => setPage(page - 1)}>{t('Previous')}</Button>
        <span>{t('Page {{page}}', { page: page + 1 })}</span><Button variant="secondary" disabled={admin.data.events.length < 31} onClick={() => setPage(page + 1)}>{t('Next')}</Button></div>
    </Panel> : admin.isError ? <Failure retry={() => void admin.refetch()} /> : <Loading />)}
  </>
}

function Reports({ service }: { service: Service }) {
  const { t } = useTranslation()
  const [date, setDate] = useState(today(service.timezone))
  const report = useQueue('operator', 'queue_report', { p_service: service.id, p_day: date })
  const names = useNames(service)
  const data = report.data
  const stats = data ? [
    ['Tokens issued', data.issued], ['Completed', data.completed], ['Waiting', data.waiting], ['Missed call events', data.missed],
    ['Unique missed tokens', data.unique_missed], ['Cancelled', data.cancelled], ['Repeat calls', data.repeat_calls],
    ['Mean first-call wait', duration(data.average_wait)],
  ] as const : []
  return <div className="stack">
    <Panel title={t('Daily queue report')} subtitle={names.facility + ' · ' + names.service} aside={<Status value={service.availability} />}>
      <div className="filters"><label><CalendarDays size={16} />{t('Date')}<input aria-label={t('Report date')} type="date" value={date}
        onChange={event => { if (event.target.value) setDate(event.target.value) }} /></label>
        <Button variant="secondary" disabled={!data} onClick={() => {
          if (!data) return
          download('queueflow-' + service.slug + '-' + date + '.csv', csv([
            ['Facility', service.facility], ['Service', service.name], ['Report date', date],
            ['Metric', 'Value'], ...stats.map(([label, value]) => [label, value]), ['Mean first-call wait seconds', data.average_wait],
            ['Hour', 'Total', 'Digital', 'Walk-in'], ...data.hours.map(item => [item.hour,item.total,item.digital,item.walkin]),
            ['Day', 'Issued'], ...data.days.map(item => [item.day,item.total]),
          ]), 'text/csv;charset=utf-8')
        }}><Download size={16} />{t('Export CSV')}</Button></div>
      {data ? <dl className="report-grid">{stats.map(([label, value]) => <div key={label}><dt>{t(label)}</dt><dd>{value}</dd></div>)}</dl>
        : report.isError ? <Failure retry={() => void report.refetch()} /> : <Loading />}
    </Panel>
    {data && <><div className="overview-grid"><Panel title={t('Tokens issued by hour')}>
      <Suspense fallback={<Loading />}><ActivityChart report={data} /></Suspense></Panel>
      <div className="stack"><Panel title={t('Token sources')}><Distribution first={data.digital} second={data.walkin} labels={['Digital','Walk-in']} /></Panel>
      <Panel title={t('Service outcomes')}><Distribution first={data.completed} second={data.cancelled} labels={['Completed','Cancelled']} /></Panel></div>
    </div><Panel title={t('Daily queue activity')} subtitle={t('Last 7 days')}>
      <Suspense fallback={<Loading />}><ActivityChart report={data} week /></Suspense></Panel></>}
  </div>
}
function Distribution({ first, second, labels }: { first: number; second: number; labels: [string,string] }) {
  const { t } = useTranslation()
  const ratio = first + second ? first / (first + second) * 100 : 0
  return <><div className={'distribution ' + (!first && !second ? 'none' : '')}><span style={{ width: ratio + '%' }} /></div>
    <div className="chart-legend"><span><i />{t(labels[0])} · {first}</span><span><i />{t(labels[1])} · {second}</span></div></>
}
function Settings({ service, live }: { service: Service; live: StaffState }) {
  const { t } = useTranslation()
  const action = useOperation('operator')
  const online = useLive(state => state.online)
  const [error, setError] = useState('')
  const busy = !online || action.isPending
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    const result = schema.safeParse(Object.fromEntries(new FormData(event.currentTarget)))
    if (!result.success) { setError('Check the names, prefix, timezone and grace period.'); return }
    try {
      await action.mutateAsync({ service: service.id, action: 'configure', data: result.data, request: crypto.randomUUID() })
      notify(t('Settings saved'))
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'QueueFlow could not complete this request.') }
  }
  async function change(operation: 'resume' | 'pause' | 'drain' | 'close') {
    setError('')
    try { await action.mutateAsync({ service: service.id, action: operation, request: crypto.randomUUID() }); notify(t('Queue updated')) }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'QueueFlow could not complete this request.') }
  }
  return <div className="stack"><Panel title={t('Service settings')} aside={<Status value={service.availability} />}>
    <div className="setting-actions">
      <Button variant="secondary" disabled={busy || !['open','draining'].includes(service.availability)} onClick={() => void change('pause')}>{t('Pause Queue')}</Button>
      <Button variant="secondary" disabled={busy || service.availability === 'open'} onClick={() => void change('resume')}>{t('Resume Queue')}</Button>
      <Button variant="secondary" disabled={busy || service.availability !== 'open'} onClick={() => void change('drain')}>{t('Stop Token Issuance')}</Button>
      <Button variant="danger" disabled={busy || service.availability === 'closed' || !!live.active || !!live.waiting.length} onClick={() => void change('close')}>{t('Close Counter')}</Button>
    </div>
    {(live.active || live.waiting.length > 0) && <p className="muted">{t('Resolve active and waiting tokens before editing service details.')}</p>}
    <form className="admin-form" onSubmit={submit}>
      <div className="form-grid">
        <label>{t('Facility name')}<input name="facility" required maxLength={80} defaultValue={service.facility} /></label>
        <label>{t('Sinhala facility name')}<input name="facility_si" required maxLength={80} defaultValue={service.facility_si} /></label>
        <label>{t('English service name')}<input name="name" required maxLength={80} defaultValue={service.name} /></label>
        <label>{t('Sinhala service name')}<input name="name_si" required maxLength={80} defaultValue={service.name_si} /></label>
        <label>{t('Token prefix')}<input name="prefix" required maxLength={4} pattern="[A-Z]{1,4}" defaultValue={live.settings.prefix} /></label>
        <label>{t('Counter label')}<input name="counter" required maxLength={50} defaultValue={service.counter} /></label>
        <label>{t('Grace period in seconds')}<input name="grace_seconds" required type="number" min={15} max={900} defaultValue={live.settings.grace_seconds} /></label>
        <label>{t('Business timezone')}<input name="timezone" required maxLength={100} defaultValue={service.timezone} /></label>
      </div>
      {error && <Failure message={error} />}
      <Button type="submit" disabled={busy || !!live.active || !!live.waiting.length}><Save size={16} />{t('Save settings')}</Button>
    </form>
  </Panel><Panel title={t('Queue policy')}><div className="help-list"><p>{t('A returned customer can rejoin once behind up to two waiting customers.')}</p>
    <p>{t('Wait estimates use the mean of up to ten completed service durations, with a minimum of three observations.')}</p></div></Panel></div>
}
function StaffAssignment({ record, service }: { record: Assignment; service: Service }) {
  const { t } = useTranslation()
  const mutation = useOperation('operator')
  const online = useLive(state => state.online)
  const [error, setError] = useState('')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    const form = new FormData(event.currentTarget)
    try {
      await mutation.mutateAsync({ service: service.id, action: 'assign_staff', request: crypto.randomUUID(), data: {
        user_id: record.user_id, name: String(form.get('name')).trim(), enabled: form.get('enabled') === 'true',
      } })
      notify(t('Assignment saved'))
    } catch (error) { setError(error instanceof Error ? error.message : 'QueueFlow could not complete this request.') }
  }
  return <div className="assignment"><form onSubmit={submit} className="filters">
    <label>{t('Staff display name')}<input name="name" required maxLength={80} defaultValue={record.display_name} /></label>
    <label>{t('Role')}<input value={t('Counter staff')} readOnly /></label>
    <label>{t('Assignment for selected service')}<Select name="enabled" defaultValue={String(record.enabled && record.service_id === service.id)}>
      <option value="true">{t('Enabled')}</option><option value="false">{t('Disabled')}</option></Select></label>
    <Button disabled={!online || mutation.isPending} type="submit">{t('Save')}</Button>
  </form>{error && <Failure message={error} />}</div>
}
function AddStaff({ service }: { service: Service }) {
  const { t } = useTranslation()
  const mutation = useOperation('operator')
  const online = useLive(state => state.online)
  const [error, setError] = useState('')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    const formEl = event.currentTarget
    const form = new FormData(formEl)
    try {
      await mutation.mutateAsync({ service: service.id, action: 'add_staff', request: crypto.randomUUID(), data: {
        email: String(form.get('email')).trim(), name: String(form.get('name')).trim(),
      } })
      notify(t('Staff member added'))
      formEl.reset()
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'QueueFlow could not complete this request.') }
  }
  return <Panel title={t('Add staff')}>
    <p className="muted">{t('Ask the staff member to create an account on the sign-in page first (Create staff account), then enter the email they used here. They will be assigned to the selected service.')}</p>
    <form onSubmit={submit} className="filters">
      <label>{t('Staff email')}<input name="email" type="email" required maxLength={120} placeholder="name@example.com" /></label>
      <label>{t('Staff display name')}<input name="name" required maxLength={80} /></label>
      <Button disabled={!online || mutation.isPending} type="submit">{t('Add staff')}</Button>
    </form>{error && <Failure message={error} />}
  </Panel>
}
function CreateService({ service }: { service: Service }) {
  const { t } = useTranslation()
  const mutation = useOperation('operator')
  const online = useLive(state => state.online)
  const [error, setError] = useState('')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    const formEl = event.currentTarget
    const form = new FormData(formEl)
    try {
      await mutation.mutateAsync({ service: service.id, action: 'create_service', request: crypto.randomUUID(), data: {
        name: String(form.get('name')).trim(), name_si: String(form.get('name_si')).trim(),
        counter: String(form.get('counter')).trim(), prefix: String(form.get('prefix')).trim().toUpperCase(),
      } })
      notify(t('Service created. Select it above, add staff, then resume it to open.'))
      formEl.reset()
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'QueueFlow could not complete this request.') }
  }
  return <Panel title={t('Create a new service')}>
    <p className="muted">{t('The new service starts closed. After creating it, select it in the service menu, add its staff, print its QR code, then resume it to start issuing tokens.')}</p>
    <form onSubmit={submit} className="admin-form"><div className="form-grid">
      <label>{t('English service name')}<input name="name" required maxLength={80} /></label>
      <label>{t('Sinhala service name')}<input name="name_si" required maxLength={80} /></label>
      <label>{t('Counter label')}<input name="counter" required maxLength={50} placeholder="Counter 04" /></label>
      <label>{t('Token prefix')}<input name="prefix" required maxLength={4} pattern="[A-Za-z]{1,4}" placeholder="D" /></label>
    </div>{error && <Failure message={error} />}
    <Button disabled={!online || mutation.isPending} type="submit">{t('Create service')}</Button></form>
  </Panel>
}
function QrCodes({ service }: { service: Service }) {
  const { t } = useTranslation()
  const url = window.location.origin + joinPath(service)
  return <Panel title={t('Service QR code')} subtitle={service.name}>
    <div className="qr-layout"><div className="qr-poster print-target"><img src="/icons/logo.svg" alt="" /><strong>QueueFlow</strong><h2>{service.facility}</h2><p>{service.name}</p>
      <QRCodeCanvas id="service-qr" value={url} size={240} marginSize={4} level="M" title={t('Scan to join the queue')} />
      <h3>Scan to join the queue</h3><p lang="si">පෝලිමට එක් වීමට පරිලෝකනය කරන්න</p></div>
      <div className="qr-actions"><h3><QrCode size={19} />{t('Share this service')}</h3>
        <label>{t('Service URL')}<input readOnly value={url} onFocus={event => event.currentTarget.select()} /></label>
        <Button variant="secondary" onClick={() => void navigator.clipboard.writeText(url).then(() => notify(t('URL copied')),
          () => notify(t('Select the URL to copy it manually.'), 'error'))}><Copy size={16} />{t('Copy URL')}</Button>
        <Button variant="secondary" onClick={() => {
          const canvas = document.getElementById('service-qr')
          if (!(canvas instanceof HTMLCanvasElement)) return
          const link = document.createElement('a'); link.href = canvas.toDataURL(); link.download = 'queueflow-' + service.slug + '.png'; link.click()
        }}><Download size={16} />{t('Download QR')}</Button>
        <Button onClick={() => window.print()}><Printer size={16} />{t('Print poster')}</Button>
      </div>
    </div>
  </Panel>
}

