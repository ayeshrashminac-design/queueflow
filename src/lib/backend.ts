import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Action, Audience, Endpoints } from './types'

const url = import.meta.env.VITE_SUPABASE_URL?.trim()
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()
export const demoMode = import.meta.env.MODE === 'demo' || !url || !key
const clients: Partial<Record<Audience, SupabaseClient>> = {}

export function client(audience: Audience) {
  if (!url || !key) throw new Error('Supabase configuration is missing.')
  return clients[audience] ??= createClient(url, key, {
    auth: {
      storageKey: 'queueflow-' + new URL(url).hostname + '-' + audience,
      persistSession: audience !== 'public', autoRefreshToken: audience !== 'public',
      detectSessionInUrl: audience === 'operator',
    },
  })
}

let customerSignIn: Promise<void> | undefined
export async function ensureCustomer(captchaToken?: string) {
  if (demoMode) return
  if (!customerSignIn) {
    customerSignIn = (async () => {
      const auth = client('customer').auth
      const current = await auth.getSession()
      if (current.error) throw current.error
      if (!current.data.session) {
        const response = await auth.signInAnonymously({ options: { captchaToken } })
        if (response.error) throw response.error
      }
    })().finally(() => { customerSignIn = undefined })
  }
  return customerSignIn
}

export async function rpc<K extends keyof Endpoints>(audience: Audience, name: K, args: Endpoints[K]['args']): Promise<Endpoints[K]['result']> {
  if (demoMode) return (await import('./demo')).demoRpc(audience, name, args)
  if (name === 'queue_customer') {
    const session = await client('customer').auth.getSession()
    if (session.error) throw session.error
    if (!session.data.session) return [] as Endpoints[K]['result']
  }
  if (name === 'queue_access') {
    const session = await client('operator').auth.getSession()
    if (session.error) throw session.error
    if (!session.data.session) return { name: null, services: [] } as Endpoints[K]['result']
  }
  const response = await client(audience).rpc(name, args)
  if (response.error) throw new Error(response.error.code === 'P0001' ? response.error.message : 'QueueFlow could not complete this request.')
  return response.data as Endpoints[K]['result']
}

export async function operate(audience: Audience, service: string, action: Action, token: string | null,
  data: Record<string, unknown>, request: string) {
  if (!navigator.onLine) throw new Error('You’re offline. Reconnect and try again.')
  return rpc(audience, 'queue_operate', { p_service: service, p_action: action, p_request: request, p_token: token, p_data: data })
}

export function watchProjection(change: () => void, status: (connected: boolean) => void) {
  let stopped = false
  let detach: (() => void) | undefined
  if (demoMode) {
    void import('./demo').then(({ subscribeDemo }) => {
      if (!stopped) { detach = subscribeDemo(change); status(true); change() }
    }).catch(() => status(false))
  } else {
    const source = client('public')
    const channel = source.channel('queueflow-projection')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'public_queue_status' }, change)
      .subscribe((state) => { status(state === 'SUBSCRIBED'); if (state === 'SUBSCRIBED') change() })
    detach = () => { void source.removeChannel(channel) }
  }
  return () => { stopped = true; detach?.() }
}

