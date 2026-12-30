import * as Dialog from '@radix-ui/react-dialog'
import { AlertCircle, CheckCircle2, ChevronDown, CircleHelp, Globe2, Wifi, WifiOff, X } from 'lucide-react'
import type { ReactNode, SelectHTMLAttributes } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useLive } from '../lib/state'
import type { Availability, Estimate, Service, TokenStatus } from '../lib/types'
import { Button } from './button'

export { Button }

export const statuses: Record<Availability | TokenStatus, string> = {
  open: 'Open', paused: 'Paused', draining: 'Draining', closed: 'Closed', waiting: 'Waiting', called: 'Called',
  in_service: 'In service', missed: 'Missed', completed: 'Completed', cancelled: 'Cancelled',
}
export function Status({ value }: { value: Availability | TokenStatus }) {
  const { t } = useTranslation()
  return <span className={'status status-' + value}><i />{t(statuses[value])}</span>
}
export function Brand({ to = '/', dark = false }: { to?: string; dark?: boolean }) {
  return <Link className={'brand' + (dark ? ' brand-dark' : '')} to={to}><img src="/icons/logo.svg" alt="" /><span>QueueFlow</span></Link>
}
export function Language() {
  const { t, i18n } = useTranslation()
  const next = i18n.language === 'en' ? 'si' : i18n.language === 'si' ? 'ta' : 'en'
  const label = next === 'si' ? <span lang="si">සිංහල</span> : next === 'ta' ? <span lang="ta">தமிழ்</span> : <span lang="en">English</span>
  return <button className="button subtle language" aria-label={t('Switch language')} onClick={() => void i18n.changeLanguage(next)}>
    <Globe2 size={17} />{label}
  </button>
}
export function Connection({ fresh = true }: { fresh?: boolean }) {
  const { t } = useTranslation()
  const { online, realtime } = useLive()
  return <span className={'connection ' + (online && fresh ? 'connected' : 'disconnected')}>
    {online && fresh ? <i /> : <WifiOff size={14} />}
    {t(!online ? 'Offline' : !fresh ? 'Reconnecting' : realtime ? 'Live updates' : 'Polling')}
  </span>
}
export function Select({ children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <div className="select"><select {...props}>{children}</select><ChevronDown size={14} aria-hidden /></div>
}
export function Modal({ open, change, title, description, children }: {
  open: boolean; change: (open: boolean) => void; title: string; description: string; children: ReactNode
}) {
  const { t } = useTranslation()
  return <Dialog.Root open={open} onOpenChange={change}><Dialog.Portal>
    <Dialog.Overlay className="overlay" /><Dialog.Content className="modal">
      <Dialog.Title>{title}</Dialog.Title><Dialog.Description>{description}</Dialog.Description>
      <Dialog.Close className="icon-button modal-close" aria-label={t('Close')}><X size={18} /></Dialog.Close>
      <div className="modal-body">{children}</div>
    </Dialog.Content>
  </Dialog.Portal></Dialog.Root>
}
export function Panel({ title, subtitle, aside, children, className = '' }: {
  title: string; subtitle?: string; aside?: ReactNode; children: ReactNode; className?: string
}) {
  return <section className={'panel ' + className}>
    <header className="panel-heading"><div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>{aside}</header>{children}
  </section>
}
export function Loading() {
  const { t } = useTranslation()
  return <div className="skeleton-block" role="status" aria-label={t('Loading…')}><div /><div /><div /></div>
}
export function Empty({ title, body, children }: { title: string; body?: string; children?: ReactNode }) {
  return <div className="empty"><div className="empty-icon"><CircleHelp size={24} /></div><h3>{title}</h3>{body && <p>{body}</p>}{children}</div>
}
export function Failure({ retry, message }: { retry?: () => void; message?: string }) {
  const { t } = useTranslation()
  return <div className="feedback error" role="alert"><AlertCircle size={18} /><span>{t(message || 'QueueFlow could not complete this request.')}</span>
    {retry && <Button variant="secondary" onClick={retry}>{t('Retry')}</Button>}</div>
}
export function Offline() {
  const { t } = useTranslation()
  const online = useLive(state => state.online)
  return online ? null : <div className="feedback warning" role="status"><Wifi size={18} />{t('You’re offline. Reconnect for current queue information and actions.')}</div>
}
export function Toasts() {
  const notices = useLive(state => state.notices)
  return <div className="toasts" aria-live="polite">{notices.map(item => <div key={item.id} className={'toast ' + item.kind}>
    {item.kind === 'error' ? <AlertCircle size={19} /> : <CheckCircle2 size={19} />}{item.text}</div>)}</div>
}
export function displayPath(s: Service) { return '/display/' + s.facility_slug + '/' + s.slug }
export function joinPath(s: Service) { return '/join/' + s.facility_slug + '/' + s.slug }
export function useNames(s: Service) {
  const { i18n } = useTranslation()
  return { facility: i18n.language === 'si' ? s.facility_si : s.facility, service: i18n.language === 'si' ? s.name_si : s.name }
}
export const estimateReasons = {
  history: 'Estimate unavailable.', check_in: 'Waiting for customer check-in.',
  paused: 'Queue paused', closed: 'Queue closed',
}
export function EstimateText({ estimate }: { estimate: Estimate | null }) {
  const { t } = useTranslation()
  return estimate?.reason === 'available'
    ? <>{t('{{minutes}} min', { minutes: Math.ceil(estimate.seconds / 60) })}</>
    : <>{t(estimate ? estimateReasons[estimate.reason] : 'Estimate unavailable.')}</>
}

