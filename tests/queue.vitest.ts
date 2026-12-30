import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { CustomerToken, Operation, Service, StaffState } from '../src/lib/types'

const pg = new PGlite()
const hospital = '20000000-0000-4000-8000-000000000001'
const bank = '20000000-0000-4000-8000-000000000002'
const government = '20000000-0000-4000-8000-000000000003'
const facility = '10000000-0000-4000-8000-000000000001'
const staff = randomUUID()
const admin = randomUUID()
const a = randomUUID()
const b = randomUUID()
const guest = randomUUID()
const newStaff = randomUUID()
const customers = new Set<string>([a, b, guest])

function run<T>(role: 'anon' | 'authenticated', userId: string | null, anonymous: boolean, sql: string, params: unknown[] = []) {
  return pg.transaction(async tx => {
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: userId, is_anonymous: anonymous })])
    await tx.exec('set local role ' + role)
    const res = await tx.query<{ result: T }>(sql, params)
    return res.rows[0]?.result
  })
}
const identities: Record<string, { nic: string; mobile: string }> = {
  [a]: { nic: '200012345678', mobile: '0771234567' },
  [b]: { nic: '200012345679', mobile: '0771234568' },
  [guest]: { nic: '200012345680', mobile: '0771234569' },
}
function op(who: string, action: string, token: string | null = null, service = hospital, request = randomUUID(),
  data: Record<string, unknown> = action === 'issue_digital' ? identities[who] ?? {} : {}) {
  return run<Operation>('authenticated', who, customers.has(who),
    'select public.queue_operate($1,$2,$3,$4,$5) result', [service,action,request,token,JSON.stringify(data)])
}
function getStaff(service = hospital) {
  return run<StaffState>('authenticated', staff, false, 'select public.queue_staff($1) result', [service])
}
function getCustomer(who: string) {
  return run<CustomerToken[]>('authenticated', who, true, 'select public.queue_customer() result')
}
beforeAll(async () => {
  for (const file of ['supabase/demo-auth.sql','supabase/migrations/202612080001_queue.sql','supabase/seed.sql']) {
    await pg.exec(await readFile(file, 'utf8'))
  }
  await pg.query('insert into auth.users values($1),($2),($3),($4),($5)', [staff,admin,a,b,guest])
  await pg.query("insert into public.profiles values($1,'Counter Staff'),($2,'Admin')", [staff,admin])
  await pg.query('insert into public.staff_assignments values($1,$2,true)', [staff,hospital])
  await pg.query('insert into public.facility_admins values($1,$2,true)', [admin,facility])
})
afterAll(() => pg.close())

describe.sequential('secured PostgreSQL queue engine', () => {
  let own: string
  let walkIn: string
  let second: string
  it('issues digital and walk-in tokens in the same order, deduplicates and retries', async () => {
    const request = randomUUID()
    const initial = await op(a, 'issue_digital', null, hospital, request)
    own = initial.token!.id
    expect(initial.token?.label).toBe('A-001')
    expect(initial.estimate?.reason).toBe('history')
    expect(await op(a, 'issue_digital', null, hospital, request)).toEqual(initial)
    expect((await op(a, 'issue_digital')).token?.id).toBe(own)
    expect(initial.token?.mobile_masked).toBe('+94 7* *** **67')
    await expect(op(guest, 'issue_digital', null, hospital, randomUUID(),
      { nic: identities[a].nic, mobile: '0779999999' })).rejects.toThrow(/already exists/)
    await expect(op(guest, 'issue_digital', null, hospital, randomUUID(),
      { nic: '123', mobile: '0779999999' })).rejects.toThrow(/valid NIC/)
    // Old-format NIC (9 digits + V/X) works, and is the same person as the
    // equivalent 12-digit NIC, so the second form cannot take another token.
    const oldNic = await op(guest, 'issue_digital', null, bank, randomUUID(),
      { nic: '741922757V', mobile: '0779999999' })
    expect(oldNic.token?.label).toBeTruthy()
    await expect(op(b, 'issue_digital', null, bank, randomUUID(),
      { nic: '197419202757', mobile: '0778888888' })).rejects.toThrow(/already exists/)
    await expect(op(b, 'issue_digital', null, bank, randomUUID(),
      { nic: '741922757X', mobile: '0778888888' })).rejects.toThrow(/already exists/)
    const issued = await Promise.all([op(staff,'issue_walkin'), op(b,'issue_digital')])
    walkIn = issued[0].token!.id
    second = issued[1].token!.id
    const state = await getStaff()
    expect(state.waiting.map(item => item.id)).toEqual([own,walkIn,second])
    expect(state.waiting.map(item => item.label)).toEqual(['A-001','A-002','A-003'])
    expect((await getCustomer(b))[0].ahead).toBe(2)
    const zoneDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo', dateStyle: 'short' }).format(new Date())
    expect(state.waiting[0].day).toBe(zoneDate)
  })
  it('enforces ownership and scopes operators and administrators', async () => {
    await expect(op(b, 'cancel_customer', own)).rejects.toThrow(/Access denied/)
    await expect(op(a,'call_next')).rejects.toThrow(/Access denied/)
    await expect(getStaff(bank)).rejects.toThrow(/Access denied/)
    await expect(run('authenticated', admin, false, 'select public.queue_admin($1) result', [bank])).rejects.toThrow(/Access denied/)
    expect((await getCustomer(a)).map(t => t.id)).toEqual([own])
    await expect(run('anon',null,false,'select customer_id result from public.tokens')).rejects.toThrow(/permission denied/)
    await expect(run('anon',null,false,'select public.queue_customer() result')).rejects.toThrow(/permission denied/)
  })
  it('enforces one active call, rejects invalid transitions, and respects the grace period', async () => {
    const calls = await Promise.allSettled([op(staff,'call_next'), op(staff,'call_next')])
    expect(calls.filter(call => call.status === 'fulfilled')).toHaveLength(1)
    expect((await getStaff()).active?.id).toBe(own)
    await expect(op(staff,'complete',own)).rejects.toThrow(/not started/)
    await expect(op(staff,'miss',own)).rejects.toThrow(/grace period/)
    await expect(op(a,'cancel_customer',own)).rejects.toThrow(/cannot be cancelled/)
    expect((await getCustomer(b))[0].estimate?.reason).toBe('check_in')
  })
  it('rejoins behind two, then behind one and behind zero without replacing labels', async () => {
    await pg.query("update public.tokens set grace_until=clock_timestamp()-interval '1 second' where id=$1", [own])
    await op(staff,'miss',own)
    expect((await op(staff,'rejoin',own)).token?.label).toBe('A-001')
    expect((await getStaff()).waiting.map(token => token.id)).toEqual([walkIn,second,own])
    await op(staff,'call_next')
    await pg.query("update public.tokens set grace_until=clock_timestamp()-interval '1 second' where id=$1", [walkIn])
    await op(staff,'miss',walkIn)
    await op(b,'cancel_customer',second)
    await op(staff,'rejoin',walkIn)
    expect((await getStaff()).waiting.map(token => token.id)).toEqual([own,walkIn])
    await op(staff,'call_next')
    await pg.query("update public.tokens set grace_until=clock_timestamp()-interval '1 second' where id=$1", [own])
    await op(staff,'miss',own)
    await expect(op(staff,'rejoin',own)).rejects.toThrow(/not eligible/)
    await op(staff,'cancel_walkin',walkIn)
    const single = (await op(guest,'issue_digital')).token!.id
    await op(staff,'call_next')
    await pg.query("update public.tokens set grace_until=clock_timestamp()-interval '1 second' where id=$1", [single])
    await op(staff,'miss',single)
    expect((await op(staff,'rejoin',single)).ahead).toBe(0)
  })
  it('pauses, resumes, drains, serves existing tokens and closes in order', async () => {
    await op(staff,'pause')
    await expect(op(staff,'call_next')).rejects.toThrow(/cannot call/)
    await expect(op(staff,'issue_walkin')).rejects.toThrow(/issuance is stopped/)
    await op(staff,'resume')
    await op(staff,'drain')
    await expect(op(staff,'close')).rejects.toThrow(/Resolve the waiting queue/)
    const active = (await op(staff,'call_next')).token!
    await op(staff,'start',active.id)
    await op(staff,'complete',active.id)
    await op(staff,'close')
    const rows = await run<Service[]>('anon',null,false,'select public.queue_catalog() result')
    const publicQueue = rows.find(s => s.id === hospital)!
    expect(publicQueue.availability).toBe('closed')
    expect(publicQueue.accepting).toBe(false)
    expect(Object.keys(publicQueue)).not.toContain('customer_id')
    expect(publicQueue.active_label).toBeNull()
  })
  it('keeps immutable service-day labels and estimates from completed durations across days', async () => {
    await pg.query('insert into public.staff_assignments values($1,$2,true)', [staff,government])
    await pg.query(`
      insert into public.tokens(service_id,day,number,label,source,status,order_key,issued_at,started_at,completed_at)
      select $1,(timezone('Asia/Colombo',clock_timestamp())::date-1),n,'G-00'||n,'walk-in','completed',n,
        clock_timestamp()-interval '1 day' - make_interval(mins=>n+10),
        clock_timestamp()-interval '1 day' - make_interval(mins=>n+2),
        clock_timestamp()-interval '1 day' - interval '2 minutes'
      from generate_series(1,3) n
    `, [government])
    const first = (await op(staff,'issue_walkin',null,government)).token!
    const second = (await op(a,'issue_digital',null,government)).token!
    expect(first.label).toBe('G-001')
    expect(second.label).toBe('G-002')
    const pending = (await getCustomer(a)).find(item => item.id === second.id)!
    expect(pending.ahead).toBe(1)
    expect(pending.estimate?.reason).toBe('available')
    if (pending.estimate?.reason === 'available') expect(pending.estimate.seconds).toBeCloseTo(120, 0)
    expect((await getCustomer(a)).find(item => item.id === second.id)?.estimate).toEqual(pending.estimate)
    await op(staff,'call_next',null,government)
    expect((await getCustomer(a)).find(item => item.id === second.id)?.estimate?.reason).toBe('check_in')
    const report = await run<{ issued: number; walkin: number; digital: number }>('authenticated', staff, false,
      'select public.queue_report($1,$2) result', [government, second.day])
    expect(report).toMatchObject({ issued: 2, walkin: 1, digital: 1 })
  })
  it('lets the facility admin add staff by email after they sign up', async () => {
    await expect(op(admin,'add_staff',null,hospital,randomUUID(),
      { email: 'nobody@example.com', name: 'Nobody' })).rejects.toThrow(/No account found/)
    await expect(op(staff,'add_staff',null,hospital,randomUUID(),
      { email: 'new@example.com', name: 'New Staff' })).rejects.toThrow(/Access denied/)
    await pg.query('insert into auth.users(id,email) values($1,$2)', [newStaff,'New@Example.com'])
    await op(admin,'add_staff',null,hospital,randomUUID(), { email: 'new@example.com', name: 'New Staff' })
    const access = await run<{ name: string; services: { id: string }[] }>('authenticated', newStaff, false,
      'select public.queue_access() result')
    expect(access.name).toBe('New Staff')
    expect(access.services.map(s => s.id)).toEqual([hospital])
  })
  it('lets the facility admin create a new closed service', async () => {
    await expect(op(staff,'create_service',null,hospital,randomUUID(),
      { name: 'Pharmacy', name_si: 'ඖෂධාගාරය', counter: 'Counter 04', prefix: 'P' })).rejects.toThrow(/Access denied/)
    const created = await op(admin,'create_service',null,hospital,randomUUID(),
      { name: 'Pharmacy', name_si: 'ඖෂධාගාරය', counter: 'Counter 04', prefix: 'P' })
    expect(created.service_id).toBeTruthy()
    const rows = await run<Service[]>('anon',null,false,'select public.queue_catalog() result')
    const pharmacy = rows.find(s => s.id === created.service_id)!
    expect(pharmacy.name).toBe('Pharmacy')
    expect(pharmacy.availability).toBe('closed')
    expect(pharmacy.accepting).toBe(false)
  })
  it('calls priority tokens before earlier normal tokens', async () => {
    await pg.query("update public.tokens set status='cancelled' where service_id=$1 and status='waiting'", [bank])
    await pg.query('insert into public.staff_assignments values($1,$2,true) on conflict do nothing', [staff,bank])
    const normal = (await op(staff,'issue_walkin',null,bank)).token!
    const urgent = (await op(staff,'issue_walkin',null,bank,randomUUID(),{ priority: true })).token!
    expect(urgent.priority).toBe(true)
    const state = await getStaff(bank)
    expect(state.waiting.map(token => token.id)).toEqual([urgent.id,normal.id])
    await op(staff,'set_priority',normal.id,bank,randomUUID(),{ priority: true })
    expect((await getStaff(bank)).waiting.map(token => token.id)).toEqual([normal.id,urgent.id])
    await op(staff,'set_priority',normal.id,bank,randomUUID(),{ priority: false })
    const called = (await op(staff,'call_next',null,bank)).token!
    expect(called.id).toBe(urgent.id)
  })
})

