import { PGliteWorker } from '@electric-sql/pglite/worker'
import type { Audience, Endpoints } from './types'

const db = PGliteWorker.create(new Worker(new URL('./demo.worker.ts', import.meta.url), { type: 'module' }), {
  dataDir: 'idb://queueflow-demo-v2',
})
const channel = new BroadcastChannel('queueflow-demo-changes')
const staffId = '90000000-0000-4000-8000-000000000001'
function customerId() {
  const previous = localStorage.getItem('queueflow-demo-customer')
  if (previous) return previous
  const id = crypto.randomUUID()
  localStorage.setItem('queueflow-demo-customer', id)
  return id
}

const casts: Record<keyof Endpoints, string[]> = {
  queue_catalog: [], queue_access: [], queue_customer: [], queue_staff: ['uuid'],
  queue_report: ['uuid', 'date'], queue_history: ['uuid', 'date', 'text', 'text', 'int'],
  queue_admin: ['uuid', 'int'], queue_operate: ['uuid', 'text', 'uuid', 'uuid', 'jsonb'],
}
export async function demoRpc<K extends keyof Endpoints>(audience: Audience, name: K, args: Endpoints[K]['args']) {
  const pg = await db
  const id = audience === 'operator' ? staffId : audience === 'customer' ? customerId() : null
  const params = casts[name].map((type, index) => '$' + (index + 1) + '::' + type).join(',')
  if (audience === 'customer') await pg.query('insert into auth.users values($1) on conflict do nothing', [id])
  const result = await pg.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify({ sub: id, is_anonymous: audience === 'customer' })])
    await tx.exec(id ? 'set local role authenticated' : 'set local role anon')
    const values = Object.values(args).map((value, i) => casts[name][i] === 'jsonb' ? JSON.stringify(value) : value)
    const response = await tx.query<{ response: Endpoints[K]['result'] }>('select public.' + name + '(' + params + ') as response', values)
    return response.rows[0].response
  })
  if (name === 'queue_operate') channel.postMessage('changed')
  return result
}

export function subscribeDemo(handle: () => void) {
  channel.addEventListener('message', handle)
  return () => channel.removeEventListener('message', handle)
}

