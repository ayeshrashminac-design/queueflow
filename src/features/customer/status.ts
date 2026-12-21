import type { CustomerToken } from '../../lib/types'

export function customerMessage(token: CustomerToken, fresh: boolean, remaining: number) {
  if (!fresh && ['waiting', 'called', 'in_service'].includes(token.status)) return 'Reconnecting'
  if (token.status === 'called') return 'Your turn is now! Please proceed to {{counter}}.'
  if (token.status === 'missed') return 'Your turn was missed. Please contact counter staff to rejoin the queue.'
  if (token.status === 'completed') return 'Service completed'
  if (token.status === 'cancelled') return 'Cancelled'
  if (token.status === 'in_service') return 'In service'
  if (token.queue.availability === 'paused') return 'Queue paused'
  if (token.queue.availability === 'closed') return 'Queue closed'
  if (token.ahead === 0) return "You're next."
  if (token.estimate?.reason === 'available' && remaining <= 0) return 'Taking longer than estimated.'
  if (token.ahead === 1) return 'Your turn is approaching. Please get ready.'
  if (token.estimate?.reason === 'check_in') return 'Waiting for customer check-in.'
  return token.rejoin_count ? 'Rejoined' : 'Waiting'
}

