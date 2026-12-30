import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Activity, ArrowLeft, Download, FlaskConical, Pause, Play, RotateCcw, SkipForward, Upload } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from 'recharts'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import { Brand, Button, Empty, Failure, Language, Panel, Select } from '../../components/ui'
import { csv, download } from '../../lib/export'
import { clock, today } from '../../lib/time'
import { defaults, scenarios, sus, type Config, type Metrics, type Simulation } from './engine'
import { read, save, type SavedRun, type Session } from './storage'

const configSchema = z.object({
  scenario: z.enum(scenarios),
  seed: z.coerce.number().int().min(0).max(4294967295),
  arrivals: z.coerce.number().int().min(1).max(160),
  schedule: z.enum(['regular', 'random', 'clustered']),
  distribution: z.enum(['regular', 'variable', 'very-variable']),
  warmup: z.coerce.number().int().min(0).max(30),
  grace: z.coerce.number().int().min(15).max(900),
  missRate: z.coerce.number().min(0).max(100),
  rejoinRate: z.coerce.number().min(0).max(100),
  cancelRate: z.coerce.number().min(0).max(100),
  repetitions: z.coerce.number().int().min(1).max(20),
})
const stages = ['initial', 'rejoin', 'revised'] as const
const tabs = ['Simulation', 'Results', 'Usability evaluation'] as const
const tasks = ['Join a service queue', 'Find your token and position', 'Identify the active counter', 'Cancel your waiting token', 'Find missed-turn instructions']
const questions = [
  'I would like to use this system often.',
  'I found the system more complex than necessary.',
  'I found the system easy to use.',
  'I would need help from a technical person to use this system.',
  'The parts of the system worked well together.',
  'I found too much inconsistency across the system.',
  'I think most people would learn to use the system quickly.',
  'I found the system awkward to use.',
  'I felt confident using the system.',
  'I needed to learn a lot before I could use this system.',
]
function decimal(value: number | null) { return value === null ? '—' : value.toFixed(1) }

export default function Research() {
  const { t } = useTranslation()
  const [tab, setTab] = useState<typeof tabs[number]>('Simulation')
  const [config, setConfig] = useState<Config>(defaults(scenarios[0]))
  const [saved, setSaved] = useState<SavedRun[]>([])
  const [selected, setSelected] = useState<string>()
  const [run, setRun] = useState<Simulation>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [frameIndex, setFrame] = useState(0)
  const [rep, setRep] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [stage, setStage] = useState<typeof stages[number]>('initial')
  const worker = useRef<Worker | null>(null)
  const frames = run?.runs[rep]?.frames ?? []
  const frame = frames[frameIndex]
  useEffect(() => {
    let active = true
    void read('runs').then(items => { if (active) setSaved(items.sort((a, b) => b.at.localeCompare(a.at))) })
      .catch(() => { if (active) setError('Browser research storage is unavailable.') })
    return () => { active = false; worker.current?.terminate() }
  }, [])
  useEffect(() => {
    if (!playing || frameIndex >= frames.length - 1) return
    const handle = setTimeout(() => setFrame(index => index + 1), 700 / speed)
    return () => clearTimeout(handle)
  }, [playing, speed, frameIndex, frames.length])
  function load(item: SavedRun) {
    setSelected(item.id); setRun(item.result); setRep(0); setFrame(0); setPlaying(false)
  }
  function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    const parsed = configSchema.safeParse(Object.fromEntries(new FormData(event.currentTarget)))
    if (!parsed.success) { setError('Check the simulation settings and their permitted ranges.'); return }
    setBusy(true); setPlaying(false)
    const task = new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' })
    worker.current = task
    task.onerror = () => { setError('Could not run the simulation.'); setBusy(false); task.terminate() }
    task.onmessage = ({ data }: MessageEvent<{ result?: Simulation; error?: string }>) => {
      setBusy(false); task.terminate(); worker.current = null
      if (!data.result) { setError(data.error || 'Could not run the simulation.'); return }
      const item = { at: new Date().toISOString(), id: crypto.randomUUID(), result: data.result }
      load(item); setPlaying(true); setSaved(previous => [item, ...previous])
      void save('runs', item).catch(() => setError('The run is available now. Browser storage could not save it.'))
    }
    task.postMessage(parsed.data)
  }
  const chart = run?.observations.filter(item => item.stage === stage && item.mean !== null && item.minimum !== null) ?? []
  const stride = Math.max(1, Math.ceil(chart.length / 400))
  const points = chart.filter((_, index) => index % stride === 0).map(item => ({
    actual: item.actual / 60, mean: item.mean! / 60, minimum: item.minimum! / 60,
  }))
  const errors = [-20, -10, -5, -2, 0, 2, 5, 10, 20, Infinity].map((upper, index, stops) => {
    const lower = stops[index - 1] ?? -Infinity
    const count = (method: 'mean' | 'minimum') => chart.filter(item => {
      const error = (item[method]! - item.actual) / 60
      return error >= lower && error < upper
    }).length
    return { label: lower === -Infinity ? '<−20' : upper === Infinity ? '20+' : lower + ' to ' + upper,
      mean: count('mean'), minimum: count('minimum') }
  })
  return <div className="research-page"><header className="customer-header"><div><Brand /><Language /></div></header>
    <main className="research-content">
      <Link className="back-link" to="/"><ArrowLeft size={17} />{t('Back to QueueFlow')}</Link>
      <div className="page-heading"><div><h1><FlaskConical size={28} />{t('Research Lab')}</h1><p>{t('Compare queue wait estimators using reproducible scenarios.')}</p></div></div>
      <div className="tab-bar">{tabs.map(item => <button className={tab === item ? 'selected' : ''} type="button" aria-pressed={tab === item}
        key={item} onClick={() => setTab(item)}>{t(item)}</button>)}</div>
      {error && <Failure message={error} />}
      {tab === 'Simulation' && <div className="research-grid"><Panel title={t('Simulation settings')}>
        <form className="admin-form" onSubmit={start} key={config.scenario}>
          <label>{t('Scenario')}<Select name="scenario" value={config.scenario} onChange={event => setConfig(defaults(event.target.value as Config['scenario']))}>
            {scenarios.map(item => <option key={item} value={item}>{t(item)}</option>)}</Select></label>
          <div className="form-grid">
            <NumberField name="seed" label="Random seed" value={config.seed} max={4294967295} min={0} />
            <NumberField name="arrivals" label="Scored arrival target" value={config.arrivals} min={1} max={160} />
            <label>{t('Arrival schedule')}<Select name="schedule" defaultValue={config.schedule}>{['regular','random','clustered'].map(value => <option key={value} value={value}>{t(value)}</option>)}</Select></label>
            <label>{t('Service duration distribution')}<Select name="distribution" defaultValue={config.distribution}>{['regular','variable','very-variable'].map(value => <option key={value} value={value}>{t(value)}</option>)}</Select></label>
            <NumberField name="warmup" label="Warm-up history" value={config.warmup} min={0} max={30} />
            <NumberField name="grace" label="Grace period (seconds)" value={config.grace} min={15} max={900} />
            <NumberField name="missRate" label="Missed turn (%)" value={config.missRate} min={0} max={100} />
            <NumberField name="rejoinRate" label="Rejoin after miss (%)" value={config.rejoinRate} min={0} max={100} />
            <NumberField name="cancelRate" label="Cancellation attempts (%)" value={config.cancelRate} min={0} max={100} />
            <NumberField name="repetitions" label="Repetitions" value={config.repetitions} min={1} max={20} />
          </div>
          <Button type="submit" disabled={busy}><Play size={17} />{t(busy ? 'Running…' : 'Run Simulation')}</Button>
        </form>
      </Panel><Panel title={t('Event playback')} subtitle={run ? t(run.config.scenario) + ' · ' + t('Seed') + ' ' + run.runs[rep]?.seed : undefined}>
        {frame ? <>
          <div className="playback-clock"><Activity size={21} /><span>{t('Simulation clock')}</span><strong>{clock(frame.at)}</strong></div>
          <dl className="report-grid">
            <div><dt>{t('Arriving customer')}</dt><dd>{frame.kind === 'arrival' ? '#' + frame.token : '—'}</dd></div>
            <div><dt>{t('Active counter')}</dt><dd>{frame.paused ? t('Paused') : frame.active ? '#' + frame.active : '—'}</dd></div>
            <div><dt>{t('Waiting')}</dt><dd>{frame.waiting.length}</dd></div><div><dt>{t('Completed')}</dt><dd>{frame.completed}</dd></div>
            <div><dt>{t('Missed')}</dt><dd>{frame.missed}</dd></div><div><dt>{t('Rejoined')}</dt><dd>{frame.rejoined}</dd></div>
          </dl>
          <div className="playback-controls"><Button variant="secondary" disabled={frameIndex >= frames.length - 1} onClick={() => setPlaying(!playing)}>
            {playing && frameIndex < frames.length - 1 ? <Pause size={17} /> : <Play size={17} />}{t(playing && frameIndex < frames.length - 1 ? 'Pause' : 'Resume')}</Button>
            <Button variant="secondary" disabled={frameIndex >= frames.length - 1} onClick={() => { setPlaying(false); setFrame(frameIndex + 1) }}><SkipForward size={17} />{t('Step Forward')}</Button>
            <Button variant="secondary" onClick={() => { setPlaying(false); setFrame(0) }}><RotateCcw size={17} />{t('Reset')}</Button>
            <Select aria-label={t('Playback speed')} value={speed} onChange={event => setSpeed(Number(event.target.value))}>{[0.5,1,2,4,8].map(rate => <option key={rate} value={rate}>{rate}×</option>)}</Select></div>
          <label className="lab-seed">{t('Repetition')}<Select value={rep} onChange={event => { setRep(Number(event.target.value)); setPlaying(false); setFrame(0) }}>
            {run?.runs.map((item, index) => <option value={index} key={item.seed}>{t('Seed')} {item.seed}</option>)}</Select></label>
          <p className="muted">{t('Waiting order')}: {frame.waiting.length ? frame.waiting.map(id => '#' + id).join(' · ') : '—'}</p>
          <ol className="timeline">{frames.slice(Math.max(0, frameIndex - 5), frameIndex + 1).reverse().map((item, index) =>
            <li key={frameIndex - index}><time>{clock(item.at)}</time><span>{t(item.kind)}{item.token !== null ? ' · #' + item.token : ''}</span></li>)}</ol>
          <Button onClick={() => setTab('Results')}>{t('View results')}</Button>
        </> : <Empty title={t('Ready to simulate')} body={t('Run a scenario to see its events here.')} />}
      </Panel></div>}
      {tab === 'Results' && <div className="stack"><Panel title={t('Saved runs')}>
        {saved.length ? <div className="filters"><label>{t('Select a run')}<Select value={selected ?? ''} onChange={event => {
          const item = saved.find(item => item.id === event.target.value); if (item) load(item)
        }}><option value="" disabled>{t('Choose a run')}</option>{saved.map(item =>
          <option key={item.id} value={item.id}>{t(item.result.config.scenario)} · {item.result.config.seed} · {new Date(item.at).toLocaleString()}</option>)}</Select></label>
        <Button disabled={!run} variant="secondary" onClick={() => {
          if (run) download('queueflow-simulation.json', JSON.stringify(run), 'application/json')
        }}><Download size={16} />{t('Export JSON')}</Button>
        <Button disabled={!run} variant="secondary" onClick={() => {
          if (run) download('queueflow-observations.csv', csv([
            ['Scenario','Seed','Token','Stage','Estimate time (s)','Actual wait (s)','Rolling mean (s)','Rolling minimum (s)'],
            ...run.observations.map(item => [run.config.scenario,item.seed,item.token,item.stage,item.at,item.actual,item.mean,item.minimum]),
          ]), 'text/csv')
        }}><Download size={16} />{t('Export CSV')}</Button></div> : <Empty title={t('No simulation results yet')} />}
      </Panel>{run && <><Panel title={t('Estimator comparison')} subtitle={t('Both estimators use the same events and scored observations.')}>
        <p className="muted">{t('Cancelled')}: {run.cancelled} · {t('Uncalled')}: {run.uncalled} · {t('Repetitions')}: {run.runs.length}</p>
        <div className="table-scroll" tabIndex={0}><table><thead><tr>{['Episode','Estimator','MAE (s)','Underestimated (%)','Coverage (%)','Scored','Missing','Mean error (s)'].map(label => <th key={label}>{t(label)}</th>)}</tr></thead>
          <tbody>{stages.flatMap(episode => (['mean','minimum'] as const).map(method =>
            <MetricsRow key={episode + method} episode={episode} method={method} metrics={run.groups[episode][method]} />))}</tbody></table></div>
      </Panel><div className="research-grid"><Panel title={t('Estimated vs. actual wait')} aside={<Select aria-label={t('Episode')} value={stage}
        onChange={event => setStage(event.target.value as typeof stage)}>{stages.map(item => <option key={item} value={item}>{t(item)}</option>)}</Select>}>
        {points.length ? <div className="activity-chart"><ResponsiveContainer width="100%" height="100%" minWidth={0}><ScatterChart>
          <CartesianGrid stroke="#e9eef6" /><XAxis type="number" dataKey="actual" name={t('Actual wait')} unit="m" /><YAxis type="number" dataKey="estimate" name={t('Estimated wait')} unit="m" />
          <Tooltip /><Legend /><Scatter name={t('Rolling mean')} fill="#3266ec" data={points.map(p => ({ actual: p.actual, estimate: p.mean }))} isAnimationActive={false} />
          <Scatter name={t('Rolling minimum')} fill="#22a69c" data={points.map(p => ({ actual: p.actual, estimate: p.minimum }))} isAnimationActive={false} />
        </ScatterChart></ResponsiveContainer></div> : <Empty title={t('No scored observations for this episode')} />}
      </Panel><Panel title={t('Estimation error distribution')} subtitle={t('Estimated minus actual wait in minutes')}>
        {points.length ? <MetricChart data={errors} keys={['mean','minimum']} labels={['Rolling mean','Rolling minimum']} /> : <Empty title={t('No scored observations for this episode')} />}
      </Panel></div><div className="research-grid">{(['mae','under','coverage'] as const).map((metric, index) =>
        <Panel title={t(['MAE (s)', 'Underestimated (%)', 'Coverage (%)'][index])} key={metric}>
          <MetricChart data={stages.map(item => ({ label: t(item), mean: run.groups[item].mean[metric], minimum: run.groups[item].minimum[metric] }))}
            keys={['mean','minimum']} labels={['Rolling mean','Rolling minimum']} />
        </Panel>)}</div></>}
      {saved.length > 0 && <Panel title={t('Scenario comparison')} subtitle={t('Initial waiting episodes across saved runs')}>
        <div className="table-scroll" tabIndex={0}><table><thead><tr>{['Scenario','Seed','Repetitions','Scored','Mean MAE (s)','Minimum MAE (s)','Coverage (%)'].map(label => <th key={label}>{t(label)}</th>)}</tr></thead>
          <tbody>{saved.map(item => <tr key={item.id}><td>{t(item.result.config.scenario)}</td><td>{item.result.config.seed}</td>
            <td>{item.result.config.repetitions}</td><td>{item.result.groups.initial.mean.scored}</td><td>{decimal(item.result.groups.initial.mean.mae)}</td>
            <td>{decimal(item.result.groups.initial.minimum.mae)}</td><td>{decimal(item.result.groups.initial.mean.coverage)}</td></tr>)}</tbody></table></div></Panel>}
      </div>}
      {tab === 'Usability evaluation' && <Usability />}
    </main>
  </div>
}
function NumberField({ name, label, value, min, max }: { name: string; label: string; value: number; min: number; max: number }) {
  const { t } = useTranslation()
  return <label>{t(label)}<input name={name} type="number" required min={min} max={max} defaultValue={value} /></label>
}
function MetricsRow({ episode, method, metrics }: { episode: string; method: 'mean' | 'minimum'; metrics: Metrics }) {
  const { t } = useTranslation()
  return <tr><td>{t(episode)}</td><td>{t(method === 'mean' ? 'Rolling mean' : 'Rolling minimum')}</td>
    <td>{decimal(metrics.mae)}</td><td>{decimal(metrics.under)}</td><td>{decimal(metrics.coverage)}</td>
    <td>{metrics.scored}</td><td>{metrics.missing}</td><td>{decimal(metrics.bias)}</td></tr>
}
function MetricChart({ data, keys, labels }: {
  data: Record<string, string | number | null>[]; keys: [string,string]; labels: [string,string]
}) {
  const { t } = useTranslation()
  return <div className="activity-chart"><ResponsiveContainer width="100%" height="100%" minWidth={0}>
    <BarChart data={data} margin={{ left: -16 }}><CartesianGrid vertical={false} stroke="#e9eef6" />
      <XAxis dataKey="label" tick={{ fontSize: 10 }} /><YAxis tick={{ fontSize: 10 }} /><Tooltip /><Legend />
      <Bar dataKey={keys[0]} name={t(labels[0])} fill="#3266ec" isAnimationActive={false} radius={[3,3,0,0]} />
      <Bar dataKey={keys[1]} name={t(labels[1])} fill="#22a69c" isAnimationActive={false} radius={[3,3,0,0]} />
    </BarChart></ResponsiveContainer></div>
}
function Usability() {
  const { t } = useTranslation()
  const [sessions, setSessions] = useState<Session[]>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [imported, setImported] = useState('')
  useEffect(() => { void read('sessions').then(setSessions).catch(() => setError('Browser research storage is unavailable.')) }, [])
  const count = sessions?.length ?? 0
  const completion = count ? sessions!.reduce((sum, item) => sum + item.tasks.filter(Boolean).length, 0) / (count * tasks.length) * 100 : null
  const average = count ? sessions!.reduce((sum, item) => sum + item.sus, 0) / count : null
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!sessions) return
    const formEl = event.currentTarget
    const data = new FormData(formEl)
    const id = String(data.get('id')).trim()
    const answers = questions.map((_, index) => Number(data.get('q' + index)))
    setError('')
    if (!/^[\w-]{1,40}$/.test(id) || sessions.some(session => session.id === id)) { setError('Enter a unique participant ID using letters, numbers, hyphens or underscores.'); return }
    setBusy(true)
    try {
      const entry = { id, date: String(data.get('date')), tasks: tasks.map((_, i) => data.get('task' + i) === 'complete'),
        feedback: String(data.get('feedback')).trim(), answers, sus: sus(answers) }
      await save('sessions', entry)
      setSessions(previous => [...(previous ?? []), entry])
      formEl.reset()
    } catch { setError('The evaluation could not be saved.') } finally { setBusy(false) }
  }
  async function importFile(file: File) {
    setError(''); setImported('')
    try {
      const parsed: unknown = JSON.parse(await file.text())
      const list = Array.isArray(parsed) ? parsed
        : (parsed as { sessions?: unknown })?.sessions
      if (!Array.isArray(list)) throw new Error('invalid')
      const valid = list.filter((item): item is Session => {
        const s = item as Session
        return !!s && typeof s.id === 'string' && /^[\w-]{1,40}$/.test(s.id)
          && typeof s.date === 'string' && Array.isArray(s.tasks) && s.tasks.length === tasks.length
          && s.tasks.every(v => typeof v === 'boolean')
          && Array.isArray(s.answers) && s.answers.length === questions.length
          && s.answers.every(v => Number.isInteger(v) && v >= 1 && v <= 5)
      }).map(s => ({ ...s, feedback: typeof s.feedback === 'string' ? s.feedback.slice(0, 1000) : '', sus: sus(s.answers) }))
      const existing = new Set((sessions ?? []).map(s => s.id))
      const fresh = valid.filter(s => !existing.has(s.id))
      for (const entry of fresh) await save('sessions', entry)
      setSessions(previous => [...(previous ?? []), ...fresh])
      setImported(t('Imported {{count}} evaluation(s). Duplicates and invalid records were skipped.', { count: fresh.length }))
    } catch { setError('That file is not a QueueFlow usability export.') }
  }
  return <div className="stack"><Panel title={t('Evaluation summary')} subtitle={t('Targets: 10 participants, 80% task completion and a mean SUS of 70/100.')}>
    {count ? <><dl className="report-grid"><div><dt>{t('Participants')}</dt><dd>{count}</dd></div><div><dt>{t('Task completion')}</dt><dd>{decimal(completion)}%</dd></div>
      <div><dt>{t('Average SUS')}</dt><dd>{decimal(average)} / 100</dd></div></dl>
      <Button variant="secondary" onClick={() => download('queueflow-usability.csv', csv([
        ['Participant ID','Evaluation date',...tasks,...questions,'SUS','Feedback'], ...sessions!.map(s => [s.id,s.date,...s.tasks,...s.answers,s.sus,s.feedback]),
      ]), 'text/csv')}><Download size={16} />{t('Export evaluations')}</Button></> : <p>{t('Evaluation pending.')}</p>}
    <div className="filters">
      <Button variant="secondary" disabled={!count} onClick={() => download('queueflow-usability.json',
        JSON.stringify({ app: 'QueueFlow', kind: 'usability-sessions', exported_at: new Date().toISOString(), sessions }, null, 2),
        'application/json')}><Download size={16} />{t('Export JSON')}</Button>
      <label className="button secondary"><Upload size={16} />{t('Import JSON')}
        <input type="file" accept="application/json,.json" hidden onChange={event => {
          const file = event.target.files?.[0]
          if (file) void importFile(file)
          event.target.value = ''
        }} /></label>
    </div>
    <p className="muted">{t('Evaluation data is stored in this browser. Export it as JSON to move it to another device, then import it there.')}</p>
    {imported && <p className="feedback success" role="status">{imported}</p>}
    </Panel><Panel title={t('Record usability evaluation')} subtitle={t('Use a participant code and enter the observed task outcomes.')}>
    <form className="admin-form" onSubmit={submit}><div className="form-grid">
      <label>{t('Participant ID')}<input name="id" required maxLength={40} /></label>
      <label>{t('Evaluation date')}<input type="date" name="date" required defaultValue={today()} /></label></div>
      <fieldset><legend>{t('Tasks')}</legend>{tasks.map((task, i) => <label className="survey-row" key={task}>{t(task)}
        <Select name={'task' + i} required defaultValue=""><option value="" disabled>{t('Select outcome')}</option><option value="complete">{t('Completed')}</option><option value="incomplete">{t('Incomplete')}</option></Select></label>)}</fieldset>
      <fieldset><legend>{t('System Usability Scale')}</legend><p className="muted">{t('Rate each statement from 1 (strongly disagree) to 5 (strongly agree).')}</p>
        {questions.map((question, i) => <label className="survey-row" key={question}><span>{i + 1}. {t(question)}</span>
          <Select name={'q' + i} required defaultValue=""><option value="" disabled>—</option>
            {[1,2,3,4,5].map(value => <option key={value}>{value}</option>)}</Select></label>)}</fieldset>
      <label>{t('Optional feedback')}<textarea name="feedback" maxLength={1000} rows={4} /></label>
      {error && <Failure message={error} />}<Button type="submit" disabled={!sessions || busy}>{t('Save evaluation')}</Button>
    </form>
  </Panel></div>
}

