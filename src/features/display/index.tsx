import { Maximize, Radio } from 'lucide-react'
import { useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Brand, Button, Connection, Empty, Failure, Language, Loading, Status, useNames } from '../../components/ui'
import { useLive, useNow, useQueue } from '../../lib/state'
import { prettyDate, time } from '../../lib/time'
import type { Service } from '../../lib/types'

export default function Display() {
  const { t } = useTranslation()
  const { facility, service } = useParams()
  const catalog = useQueue('public', 'queue_catalog', {})
  const item = catalog.data?.find(s => s.facility_slug === facility && s.slug === service)
  if (!item) return <main className="display-page"><Brand to="/customer" />{catalog.isPending ? <Loading />
    : catalog.isError ? <Failure retry={() => void catalog.refetch()} /> : <Empty title={t('Service unavailable')} />}</main>
  return <Board service={item} updated={catalog.dataUpdatedAt} failed={catalog.isError} />
}
function Board({ service, updated, failed }: { service: Service; updated: number; failed: boolean }) {
  const { t, i18n } = useTranslation()
  const names = useNames(service)
  const now = useNow()
  const online = useLive(state => state.online)
  const reconnectedAt = useLive(state => state.reconnectedAt)
  const fresh = online && !failed && updated >= reconnectedAt && now - updated < 70_000
  return <main className="display-page">
    <header className="display-header"><Brand to="/customer" /><div><strong>{time(now, service.timezone, i18n.language)}</strong><small>{prettyDate(now, service.timezone, i18n.language)}</small></div></header>
    <div className="display-title"><div><h1>{names.facility}</h1><p>{names.service}</p></div><div>{fresh && <Status value={service.availability} />}<Connection fresh={fresh} /></div></div>
    <div className="display-grid">
      <section className="display-hero"><span><Radio size={27} />{t('Now serving')}</span><strong>{fresh ? service.active_label ?? '—' : '—'}</strong><h2>{service.counter}</h2></section>
      <section className="display-details"><h2>{t('Counter status')}</h2>
        <strong>{t(!online ? 'Offline' : !fresh ? 'Reconnecting' : service.availability === 'closed' ? 'Queue closed' : service.availability === 'paused'
          ? 'Queue paused' : service.active_status === 'called' ? 'Called' : service.active_status === 'in_service' ? 'In service'
          : service.availability === 'draining' ? 'Queue draining' : 'Counter idle')}</strong>
        <hr /><small>{t('Waiting customers')}</small><strong>{fresh ? service.waiting : '—'}</strong>
      </section>
    </div>
    <footer><p>{t('Please proceed to the counter when your number appears.')}</p><div><Language />
      {document.fullscreenEnabled && <Button variant="secondary" onClick={() => {
        const toggle = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()
        void toggle.catch(() => undefined)
      }}><Maximize size={18} />{t('Full screen')}</Button>}</div></footer>
  </main>
}

