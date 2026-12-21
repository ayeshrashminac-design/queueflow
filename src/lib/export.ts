export function download(filename: string, payload: string, mime: string) {
  const url = URL.createObjectURL(new Blob([payload], { type: mime }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
export function csv(rows: (string | number | boolean | null | undefined)[][]) {
  return rows.map(row => row.map(value => {
    const raw = String(value ?? '')
    const safe = typeof value === 'string' && /^[=+\-@\t\r]/.test(raw) ? "'" + raw : raw
    return '"' + safe.replaceAll('"', '""') + '"'
  }).join(',')).join('\r\n')
}

