import { lazy, Suspense, useEffect, useLayoutEffect, useState } from 'react'
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { client, demoMode } from './lib/backend'
import { Brand, Empty, Loading, Toasts } from './components/ui'
import { UpdateNotice } from './components/Pwa'

const Operations = lazy(() => import('./features/operations'))
const Customer = lazy(() => import('./features/customer'))
const Display = lazy(() => import('./features/display'))
const SignIn = lazy(() => import('./features/auth'))
const Research = lazy(() => import('./features/research'))

function Entry() {
  const [staff, setStaff] = useState<boolean | undefined>(demoMode ? true : undefined)
  useEffect(() => {
    if (demoMode) return
    let mounted = true
    void client('operator').auth.getSession().then(({ data }) => { if (mounted) setStaff(!!data.session) })
      .catch(() => { if (mounted) setStaff(false) })
    return () => { mounted = false }
  }, [])
  return staff === undefined ? <Loading /> : staff ? <Operations view="overview" /> : <Navigate to="/customer" replace />
}
function NotFound() {
  const { t } = useTranslation()
  return <div className="standalone-load"><Brand /><Empty title={t('Page unavailable')}>
    <Link className="button primary" to="/">{t('Home')}</Link></Empty></div>
}
export default function App() {
  const { pathname } = useLocation()
  useLayoutEffect(() => { window.scrollTo(0, 0) }, [pathname])
  return <><Suspense fallback={<div className="standalone-load"><Brand /><Loading /></div>}><Routes>
    <Route path="/" element={<Entry />} />
    <Route path="/staff" element={<Operations view="overview" />} />
    <Route path="/staff/queue" element={<Operations view="queue" />} />
    <Route path="/staff/walk-in" element={<Operations view="walk-in" />} />
    <Route path="/staff/missed" element={<Operations view="missed" />} />
    <Route path="/staff/history" element={<Operations view="history" />} />
    <Route path="/staff/counter" element={<Operations view="counter" />} />
    <Route path="/staff/help" element={<Operations view="help" />} />
    <Route path="/admin" element={<Operations view="admin" />} />
    <Route path="/customer" element={<Customer page="home" />} />
    <Route path="/facilities" element={<Customer page="facilities" />} />
    <Route path="/facilities/:facility" element={<Customer page="facility" />} />
    <Route path="/join/:facility/:service" element={<Customer page="join" />} />
    <Route path="/tokens" element={<Customer page="tokens" />} />
    <Route path="/ticket/:tokenId" element={<Customer page="ticket" />} />
    <Route path="/track/:tokenId" element={<Customer page="track" />} />
    <Route path="/notifications" element={<Customer page="notifications" />} />
    <Route path="/help" element={<Customer page="help" />} />
    <Route path="/display/:facility/:service" element={<Display />} />
    <Route path="/sign-in" element={<SignIn />} />
    <Route path="/research" element={<Research />} />
    <Route path="*" element={<NotFound />} />
  </Routes></Suspense><Toasts /><UpdateNotice /></>
}

