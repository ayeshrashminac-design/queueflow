import { useEffect, useState } from 'react'
import { ArrowLeft, Eye, EyeOff, ShieldCheck } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Brand, Button, Failure, Language } from '../../components/ui'
import { Captcha, needsCaptcha } from '../../components/Captcha'
import { client, demoMode, rpc } from '../../lib/backend'
import { useLive } from '../../lib/state'
const schema = z.object({ email: z.email().or(z.literal('')), password: z.string() })
type Fields = z.infer<typeof schema>

export default function SignIn() {
  const { t } = useTranslation()
  const [mode, setMode] = useState<'login' | 'forgot' | 'reset' | 'signup'>('login')
  const [show, setShow] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState('')
  const [captcha, setCaptcha] = useState('')
  const [revision, setRevision] = useState(0)
  const { register, handleSubmit, formState: { isSubmitting, errors } } = useForm<Fields>({ resolver: zodResolver(schema), defaultValues: { email: '', password: '' } })
  const navigate = useNavigate()
  const location = useLocation()
  const cache = useQueryClient()
  const online = useLive(state => state.online)
  useEffect(() => {
    if (demoMode) return
    const { data } = client('operator').auth.onAuthStateChange(event => {
      if (event === 'PASSWORD_RECOVERY') setMode('reset')
    })
    return () => data.subscription.unsubscribe()
  }, [])
  if (demoMode) return <div className="auth-page"><div className="auth-card"><Brand /><h1>{t('Demo workspace')}</h1>
    <p>{t('This browser uses a local practice database and sample staff accounts.')}</p>
    <Link className="button primary" to="/">{t('Open workspace')}</Link><Link className="button secondary" to="/customer">{t('Customer App')}</Link>
  </div></div>
  async function submit(fields: Fields) {
    setError(''); setSent('')
    if (mode !== 'reset' && !fields.email) { setError('Enter a valid email address.'); return }
    const auth = client('operator').auth
    const captchaToken = captcha || undefined
    try {
      if (mode === 'forgot') {
        const { error } = await auth.resetPasswordForEmail(fields.email, { redirectTo: locationOrigin(), captchaToken })
        if (error) throw error
        setSent(t('If this account can receive email, a reset link will arrive shortly.'))
      } else if (mode === 'reset') {
        if (fields.password.length < 8) { setError('Use at least 8 characters.'); return }
        const { error } = await auth.updateUser({ password: fields.password })
        if (error) throw error
        await auth.signOut()
        setMode('login')
        setSent(t('Password updated. Sign in with your new password.'))
      } else if (mode === 'signup') {
        if (fields.password.length < 8) { setError('Use at least 8 characters.'); return }
        const { data, error } = await auth.signUp({ email: fields.email, password: fields.password,
          options: { captchaToken, emailRedirectTo: locationOrigin() } })
        if (error) throw error
        if (data.session) await auth.signOut()
        setMode('login')
        setSent(t('Account created. Confirm your email if asked, then give your email to your facility administrator so they can add you as staff. You cannot sign in until they do.'))
      } else {
        if (!fields.password) { setError('Enter your password.'); return }
        const { error } = await auth.signInWithPassword({ ...fields, options: { captchaToken } })
        if (error) throw error
        const access = await rpc('operator', 'queue_access', {})
        if (!access.services.length) { await auth.signOut(); setError('This account has no enabled facility assignment.'); return }
        cache.removeQueries({ queryKey: ['queue', 'operator'] })
        const from = location.state?.from
        navigate(typeof from === 'string' && (from.startsWith('/staff') || from === '/admin') ? from : '/staff', { replace: true })
      }
    } catch {
      setError(mode === 'login' ? 'Sign-in failed. Check your credentials and try again.' : mode === 'signup' ? 'Account could not be created. Check the email and use a password of at least 8 characters.' : 'This password request could not be completed.')
    } finally { setCaptcha(''); setRevision(value => value + 1) }
  }
  return <div className="auth-page"><div className="auth-card">
    <div className="auth-top"><Brand to="/customer" /><Language /></div>
    <div className="metric-icon blue"><ShieldCheck size={24} /></div><h1>{t(mode === 'login' ? 'Sign in to QueueFlow' : mode === 'forgot' ? 'Recover access' : mode === 'signup' ? 'Create staff account' : 'Choose a new password')}</h1>
    <p>{t('Counter staff and facility administrators')}</p>
    <form noValidate onSubmit={handleSubmit(submit)}>
      {mode !== 'reset' && <label>{t('Email')}<input type="email" autoComplete="username" {...register('email')} placeholder="name@facility.org" />{errors.email && <small role="alert">{t('Enter a valid email address.')}</small>}</label>}
      {mode !== 'forgot' && <label>{t('Password')}<span className="password-field"><input type={show ? 'text' : 'password'} autoComplete={mode === 'reset' ? 'new-password' : 'current-password'} {...register('password')} />
        <button type="button" className="icon-button" aria-label={t(show ? 'Hide password' : 'Show password')} onClick={() => setShow(!show)}>{show ? <EyeOff size={18} /> : <Eye size={18} />}</button></span></label>}
      {mode !== 'reset' && <Captcha onToken={setCaptcha} revision={revision} />}
      {error && <Failure message={error} />}{sent && <p className="feedback success" role="status">{sent}</p>}
      <Button type="submit" disabled={!online || isSubmitting || (needsCaptcha && !captcha && mode !== 'reset')}>
        {t(isSubmitting ? 'Loading…' : mode === 'login' ? 'Sign in' : mode === 'forgot' ? 'Send reset link' : mode === 'signup' ? 'Create staff account' : 'Save password')}</Button>
      <button type="button" className="text-button" onClick={() => { setMode(mode === 'login' ? 'forgot' : 'login'); setError(''); setSent('') }}>
        {t(mode === 'login' ? 'Forgot password?' : 'Return to sign in')}</button>
      {mode === 'login' && <button type="button" className="text-button" onClick={() => { setMode('signup'); setError(''); setSent('') }}>
        {t('New staff? Create staff account')}</button>}
    </form>
    <Link className="back-link" to="/customer"><ArrowLeft size={16} />{t('Customer App')}</Link>
  </div></div>
}
function locationOrigin() { return window.location.origin + '/sign-in' }

