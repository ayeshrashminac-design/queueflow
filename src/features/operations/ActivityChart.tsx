import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useTranslation } from 'react-i18next'
import type { Report } from '../../lib/types'

export default function ActivityChart({ report, week = false, compact = false }: { report: Report; week?: boolean; compact?: boolean }) {
  const { t } = useTranslation()
  const first = report.hours.findIndex(hour => hour.total > 0)
  const last = report.hours.reduce((end, hour, index) => hour.total > 0 ? index : end, -1)
  const hours = compact && first >= 0 ? report.hours.slice(Math.max(0, first - 1), last + 2) : report.hours
  const data = week ? report.days.map(day => ({ label: day.day.slice(5), total: day.total })) :
    hours.map(item => ({ ...item, label: String(item.hour).padStart(2, '0') + ':00' }))
  return <div className="activity-chart" role="img" aria-label={t(week ? 'Tokens issued over seven days' : 'Tokens by hour, digital and walk-in')}>
    <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0}>
      <AreaChart data={data} margin={{ left: -21, top: 8, right: 9, bottom: 0 }}>
        <defs><linearGradient id="activity-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#4b78f2" stopOpacity={0.22} /><stop offset="100%" stopColor="#4b78f2" stopOpacity={0.035} /></linearGradient></defs>
        <CartesianGrid vertical={false} stroke="#e9eef6" strokeDasharray="3 4" />
        <XAxis dataKey="label" axisLine={false} tickLine={false} tickMargin={12} minTickGap={22} tick={{ fill: '#72809a', fontSize: 10 }} />
        <YAxis axisLine={false} tickLine={false} tickMargin={7} allowDecimals={false} tick={{ fill: '#72809a', fontSize: 10 }} />
        <Tooltip contentStyle={{ borderRadius: 10, borderColor: '#e2e8f0', boxShadow: '0 6px 18px #10234612' }} />
        <Area type="monotone" dataKey={week ? 'total' : 'digital'} name={t(week ? 'Issued' : 'Digital')} stroke="#3266ec" strokeWidth={2.6} fill="url(#activity-fill)" isAnimationActive={false} />
        {!week && <Area type="monotone" dataKey="walkin" name={t('Walk-in')} stroke="#22a69c" strokeWidth={2} fill="transparent" isAnimationActive={false} />}
      </AreaChart>
    </ResponsiveContainer>
  </div>
}

