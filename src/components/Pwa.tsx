import { useEffect, useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { Download } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button, Modal } from './ui'
type InstallEvent = Event & { prompt(): Promise<void>; userChoice: Promise<{ outcome: string }> }

export function Install() {
  const { t } = useTranslation()
  const [event, setEvent] = useState<InstallEvent>()
  const [instructions, setInstructions] = useState(false)
  const [installed, setInstalled] = useState(() => matchMedia('(display-mode: standalone)').matches)
  useEffect(() => {
    const offered = (e: Event) => { e.preventDefault(); setEvent(e as InstallEvent) }
    const done = () => setInstalled(true)
    window.addEventListener('beforeinstallprompt', offered)
    window.addEventListener('appinstalled', done)
    return () => { window.removeEventListener('beforeinstallprompt', offered); window.removeEventListener('appinstalled', done) }
  }, [])
  if (installed) return null
  return <><Button variant="subtle" onClick={async () => {
    if (!event) { setInstructions(true); return }
    await event.prompt()
    const choice = await event.userChoice
    if (choice.outcome === 'accepted') setInstalled(true)
    setEvent(undefined)
  }}><Download size={17} />{t('Install QueueFlow')}</Button>
  <Modal open={instructions} change={setInstructions} title={t('Install QueueFlow')}
    description={t('On iPhone or iPad, open the Share menu in Safari and choose Add to Home Screen. On supported desktop and Android browsers, look for Install in the browser menu.')}>
    <Button onClick={() => setInstructions(false)}>{t('Done')}</Button>
  </Modal></>
}

export function UpdateNotice() {
  const { t } = useTranslation()
  const { needRefresh: [refresh], updateServiceWorker } = useRegisterSW()
  return refresh ? <div className="update-bar">{t('A QueueFlow update is available.')} <Button onClick={() => void updateServiceWorker(true)}>{t('Update')}</Button></div> : null
}

