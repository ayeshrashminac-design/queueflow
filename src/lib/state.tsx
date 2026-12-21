import { useEffect, useState, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { operate, rpc, watchProjection } from './backend'
import type { Action, Audience, Endpoints } from './types'

type Notice = { id: string; text: string; kind: 'success' | 'error' }
type Settings = { service: string; setService: (id: string) => void; sound: boolean; setSound: (enable: boolean) => void }
export const useSettings = create<Settings>()(persist(set => ({
  service: '', setService: service => set({ service }), sound: false, setSound: sound => set({ sound }),
}), { name: 'queueflow-settings' }))

export const useLive = create<{ realtime: boolean; online: boolean; reconnectedAt: number; notices: Notice[] }>(() => ({
  realtime: false, online: typeof navigator !== 'undefined' && navigator.onLine, reconnectedAt: 0, notices: [],
}))
export function notify(text: string, kind: Notice['kind'] = 'success') {
  const id = crypto.randomUUID()
  useLive.setState(state => ({ notices: [...state.notices.slice(-2), { id, text, kind }] }))
  setTimeout(() => useLive.setState(state => ({ notices: state.notices.filter(item => item.id !== id) })), 4800)
}

export function Connectivity({ children }: { children: ReactNode }) {
  const cache = useQueryClient()
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const change = () => {
      clearTimeout(timer)
      timer = setTimeout(() => { void cache.invalidateQueries({ queryKey: ['queue'] }) }, 100)
    }
    const network = () => {
      const online = navigator.onLine
      useLive.setState(online ? { online, reconnectedAt: Date.now() } : { online })
      if (online) change()
    }
    const stop = watchProjection(change, realtime => useLive.setState({ realtime }))
    window.addEventListener('online', network)
    window.addEventListener('offline', network)
    return () => {
      stop(); clearTimeout(timer)
      window.removeEventListener('online', network); window.removeEventListener('offline', network)
    }
  }, [cache])
  return children
}
export function useQueue<K extends keyof Endpoints>(audience: Audience, name: K, args: Endpoints[K]['args'], enabled = true) {
  const realtime = useLive(state => state.realtime)
  return useQuery({
    queryKey: ['queue', audience, name, args], queryFn: () => rpc(audience, name, args), enabled,
    staleTime: 7_500, refetchInterval: ['queue_catalog', 'queue_customer', 'queue_staff'].includes(name) ? realtime ? 30_000 : 8_000 : false,
  })
}
export function useOperation(audience: Audience) {
  const cache = useQueryClient()
  return useMutation({
    mutationFn: ({ service, action, token = null, data = {}, request }: {
      service: string; action: Action; token?: string | null; data?: Record<string, unknown>; request: string
    }) => operate(audience, service, action, token, data, request),
    onSuccess: () => cache.invalidateQueries({ queryKey: ['queue'] }),
  })
}
export function useNow(interval = 1000) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), interval)
    return () => clearInterval(timer)
  }, [interval])
  return now
}

