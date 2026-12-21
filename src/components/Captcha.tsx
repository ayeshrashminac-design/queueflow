import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

const sitekey = import.meta.env.VITE_TURNSTILE_SITE_KEY?.trim()
type Widget = { render(el: HTMLElement, options: Record<string, unknown>): string; remove(id: string): void }
let loading: Promise<Widget> | undefined
function script() {
  if (!loading) loading = new Promise((resolve, reject) => {
    const element = document.createElement('script')
    element.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
    element.async = true
    element.onload = () => {
      const widget = (window as Window & { turnstile?: Widget }).turnstile
      if (widget) resolve(widget)
      else reject(new Error('Verification unavailable'))
    }
    element.onerror = () => { loading = undefined; element.remove(); reject(new Error('Verification unavailable')) }
    document.head.append(element)
  })
  return loading
}
export const needsCaptcha = !!sitekey
export function Captcha({ onToken, revision = 0 }: { onToken: (token: string) => void; revision?: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const [error, setError] = useState(false)
  const { t } = useTranslation()
  useEffect(() => {
    if (!sitekey) return
    let mounted = true
    let cleanup: (() => void) | undefined
    void script().then(widget => {
      if (!mounted || !ref.current) return
      const id = widget.render(ref.current, { sitekey, callback: onToken,
        'expired-callback': () => onToken(''), 'error-callback': () => onToken('') })
      cleanup = () => widget.remove(id)
    }).catch(() => { if (mounted) setError(true) })
    return () => { mounted = false; cleanup?.() }
  }, [onToken, revision])
  return sitekey ? <div><div ref={ref} />{error && <p role="alert">{t('Verification unavailable. Reload to try again.')}</p>}</div> : null
}

