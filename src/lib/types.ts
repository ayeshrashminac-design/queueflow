export type Availability = 'open' | 'paused' | 'draining' | 'closed'
export type TokenStatus = 'waiting' | 'called' | 'in_service' | 'completed' | 'missed' | 'cancelled'
export type Estimate = { reason: 'available'; seconds: number; target: string } |
  { reason: 'history' | 'check_in' | 'paused' | 'closed' }

export interface Projection {
  service_id: string
  version: number
  availability: Availability
  accepting: boolean
  waiting: number
  active_label: string | null
  active_status: TokenStatus | null
  updated_at: string
}

export interface Service extends Projection {
  id: string
  name: string
  name_si: string
  slug: string
  counter: string
  facility: string
  facility_si: string
  facility_slug: string
  timezone: string
  estimate: Estimate
}

export interface Call {
  attempt: number
  called_at: string
  outcome: 'started' | 'missed' | null
}

export interface Token {
  id: string
  service_id: string
  day: string
  number: number
  label: string
  source: 'digital' | 'walk-in'
  status: TokenStatus
  issued_at: string
  first_call_at: string | null
  called_at: string | null
  grace_until: string | null
  started_at: string | null
  completed_at: string | null
  rejoined_at: string | null
  rejoin_count: number
  calls?: Call[]
  mobile_masked?: string | null
  priority?: boolean
}

export interface CustomerToken extends Token {
  ahead: number | null
  estimate: Estimate | null
  server_time: string
  queue: Projection
  status_at: string | null
}

export interface StaffState {
  server_time: string
  day: string
  average: number | null
  completed: number
  missed: number
  active: Token | null
  waiting: Token[]
  recent: Token[]
  settings: { prefix: string; grace_seconds: number; issuing: boolean }
}

export interface Report {
  issued: number
  digital: number
  walkin: number
  completed: number
  cancelled: number
  waiting: number
  missed: number
  unique_missed: number
  repeat_calls: number
  average_wait: number | null
  hours: { hour: number; total: number; digital: number; walkin: number }[]
  days: { day: string; total: number }[]
}

export interface Access { name: string | null; services: { id: string; admin: boolean }[] }
export interface Audit {
  id: number
  occurred_at: string
  label: string | null
  actor_name: string | null
  action: Action
  previous_status: string | null
  resulting_status: string | null
  version: number
}
export interface Assignment { user_id: string; service_id: string; service_name: string; display_name: string; enabled: boolean }
export interface AdminState { staff: Assignment[]; events: Audit[] }
export interface Operation { token: Token | null; service_id?: string | null; version: number; ahead: number | null; estimate: Estimate | null }
export type Action = 'issue_digital' | 'issue_walkin' | 'call_next' | 'start' | 'complete' | 'miss' |
  'rejoin' | 'cancel_customer' | 'cancel_walkin' | 'pause' | 'resume' | 'drain' | 'close' | 'configure' | 'assign_staff' | 'add_staff' | 'create_service' | 'set_priority'
export type Audience = 'public' | 'customer' | 'operator'
export interface Endpoints {
  queue_catalog: { args: Record<string, never>; result: Service[] }
  queue_access: { args: Record<string, never>; result: Access }
  queue_customer: { args: Record<string, never>; result: CustomerToken[] }
  queue_staff: { args: { p_service: string }; result: StaffState }
  queue_report: { args: { p_service: string; p_day: string }; result: Report }
  queue_history: { args: { p_service: string; p_day: string | null; p_status: string | null; p_search: string | null; p_offset: number }; result: Token[] }
  queue_admin: { args: { p_service: string; p_offset: number }; result: AdminState }
  queue_operate: { args: { p_service: string; p_action: Action; p_request: string; p_token: string | null; p_data: Record<string, unknown> }; result: Operation }
}

