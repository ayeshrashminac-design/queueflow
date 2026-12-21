export function secondsLeft(target: string | null, now: number) {
  return target ? Math.max(0, Math.ceil((Date.parse(target) - now) / 1000)) : 0
}
export function anchor(server: string, delivered: number, now: number) {
  return Date.parse(server) + Math.max(0, now - delivered)
}
export function clock(seconds: number) {
  const total = Math.max(0, Math.ceil(seconds))
  return Math.floor(total / 60).toString().padStart(2, '0') + ':' + (total % 60).toString().padStart(2, '0')
}
export function time(value: string | number | null, zone = 'Asia/Colombo', locale = 'en', withSeconds = false) {
  if (value === null) return '—'
  return new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit',
    second: withSeconds ? '2-digit' : undefined, timeZone: zone }).format(new Date(value))
}
export function today(zone = 'Asia/Colombo') {
  return new Intl.DateTimeFormat('en-CA', { timeZone: zone, dateStyle: 'short' }).format(new Date())
}
export function prettyDate(value: string | number, zone = 'Asia/Colombo', locale = 'en') {
  return new Intl.DateTimeFormat(locale, { timeZone: zone, day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(value))
}
export function duration(value: number | null) {
  return value === null ? '—' : Math.floor(value / 60) + 'm ' + Math.floor(value % 60) + 's'
}

