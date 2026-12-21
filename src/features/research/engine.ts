export const scenarios = ['Normal Traffic', 'Rush Period', 'Variable Service', 'Missed and Rejoined', 'Cold Start'] as const
export type Scenario = typeof scenarios[number]
type Schedule = 'regular' | 'random' | 'clustered'
type Distribution = 'regular' | 'variable' | 'very-variable'
export interface Config {
  scenario: Scenario
  seed: number
  arrivals: number
  schedule: Schedule
  distribution: Distribution
  warmup: number
  grace: number
  missRate: number
  rejoinRate: number
  cancelRate: number
  repetitions: number
}
const base: Config = { scenario: 'Normal Traffic', seed: 1526, arrivals: 60, schedule: 'random', distribution: 'regular',
  warmup: 10, grace: 120, missRate: 0, rejoinRate: 0, cancelRate: 0, repetitions: 10 }
export function defaults(scenario: Scenario): Config {
  const options: Record<Scenario, Partial<Config>> = {
    'Normal Traffic': {},
    'Rush Period': { schedule: 'clustered', cancelRate: 3 },
    'Variable Service': { distribution: 'very-variable' },
    'Missed and Rejoined': { missRate: 25, rejoinRate: 85 },
    'Cold Start': { warmup: 0 },
  }
  return { ...base, ...options[scenario], scenario }
}
type Stage = 'initial' | 'rejoin' | 'revised'
type Prediction = { at: number; mean: number | null; minimum: number | null }
interface Person {
  id: number; source: 'digital' | 'walk-in'; duration: number; misses: boolean; returns: boolean
  firstCall?: number; repeatCall?: number; episode: 'initial' | 'rejoin'
  status: 'new' | 'waiting' | 'active' | 'missed' | 'completed' | 'cancelled'
  forecasts: { stage: Stage; episode: 'initial' | 'rejoin'; prediction: Prediction }[]
}
export interface Observation extends Prediction { seed: number; token: number; stage: Stage; actual: number }
export interface Metrics { mae: number | null; under: number | null; coverage: number | null; scored: number; missing: number; eligible: number; bias: number | null }
export interface Comparison { mean: Metrics; minimum: Metrics }
type EventKind = 'arrival' | 'call' | 'check-in' | 'finish' | 'miss' | 'rejoin' | 'pause' | 'resume' | 'cancel'
export interface Frame {
  at: number; kind: EventKind; token: number | null; source: 'digital' | 'walk-in' | null; waiting: number[];
  active: number | null; activeStage: 'called' | 'serving' | null; completed: number; missed: number; rejoined: number; paused: boolean
}
interface Run { seed: number; frames: Frame[]; observations: Observation[]; cancelled: number; uncalled: number }
export interface Simulation {
  config: Config; runs: Run[]; groups: Record<Stage, Comparison>; observations: Observation[];
  cancelled: number; uncalled: number
}

function random(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let z = Math.imul(state ^ (state >>> 15), 1 | state)
    z ^= z + Math.imul(z ^ (z >>> 7), 61 | z)
    return ((z ^ (z >>> 14)) >>> 0) / 4294967296
  }
}
export function forecast(history: number[], ahead: number, active: 'called' | 'serving' | null, elapsed: number, at: number): Prediction {
  const recent = history.slice(-10)
  if (recent.length < 3 || active === 'called') return { at, mean: null, minimum: null }
  const estimate = (typical: number) => Math.max(0, active === 'serving' ? typical - elapsed : 0) + ahead * typical
  return { at, mean: estimate(recent.reduce((sum, x) => sum + x, 0) / recent.length), minimum: estimate(Math.min(...recent)) }
}
type Scheduled = { at: number; kind: Exclude<EventKind, 'call' | 'check-in'>; token: Person | null; number: number }

export function runSeed(config: Config, seed: number): Run {
  const rng = random(seed)
  const sample = () => {
    if (config.distribution === 'very-variable') return rng() < 0.22 ? 360 + Math.floor(rng() * 410) : 35 + Math.floor(rng() * 170)
    if (config.distribution === 'variable') return 60 + Math.floor(rng() * 300)
    return 130 + Math.floor(rng() * 110)
  }
  const completions = Array.from({ length: config.warmup }, sample).slice(-10)
  const people: Person[] = []
  const queue: Person[] = []
  const events: Scheduled[] = []
  const frames: Frame[] = []
  let active: Person | null = null
  let stage: 'called' | 'serving' | null = null
  let started = 0
  let paused = false
  let pauseDepth = 0
  let completed = 0
  let missed = 0
  let rejoined = 0
  let order = 0
  let now = 0
  function isActive(person: Person) { return active === person }
  function schedule(at: number, kind: Scheduled['kind'], token: Person | null = null) {
    events.push({ at, kind, token, number: order++ })
  }
  function frame(kind: EventKind, person: Person | null = null) {
    frames.push({ at: now, kind, token: person?.id ?? null, source: person?.source ?? null,
      waiting: queue.map(item => item.id), active: active?.id ?? null, activeStage: stage,
      completed, missed, rejoined, paused })
  }
  function estimate(person: Person, index: number, type: Stage) {
    const prediction = paused ? { at: now, mean: null, minimum: null }
      : forecast(completions, index, stage, now - started, now)
    const previous = person.forecasts.at(-1)
    if (type === 'revised' && previous?.episode === person.episode && previous.prediction.at === now
      && previous.prediction.mean === prediction.mean && previous.prediction.minimum === prediction.minimum) return
    person.forecasts.push({ stage: type, episode: person.episode, prediction })
  }
  let at = 0
  for (let id = 1; id <= config.arrivals; id++) {
    if (id > 1) at += config.schedule === 'regular' ? 210 : config.schedule === 'clustered'
      ? (id % 12 === 0 ? 160 : 12 + Math.floor(rng() * 42))
      : 80 + Math.floor(rng() * 285)
    const person: Person = { id, source: rng() < 0.62 ? 'digital' : 'walk-in', duration: sample(),
      misses: rng() * 100 < config.missRate, returns: rng() * 100 < config.rejoinRate,
      episode: 'initial', status: 'new', forecasts: [] }
    people.push(person)
    schedule(at, 'arrival', person)
    if (rng() * 100 < config.cancelRate) schedule(at + 30 + Math.floor(rng() * 190), 'cancel', person)
  }
  if (config.scenario === 'Variable Service') {
    schedule(Math.floor(at / 3), 'pause')
    schedule(Math.floor(at / 3) + 240, 'resume')
    schedule(Math.floor(at * 0.7), 'pause')
    schedule(Math.floor(at * 0.7) + 190, 'resume')
  }

  function call() {
    if (paused || active || !queue.length) return
    const person = queue.shift()!
    person.status = 'active'
    active = person
    stage = 'called'
    if (person.episode === 'initial') person.firstCall = now
    else person.repeatCall = now
    frame('call', person)
    queue.forEach((waiting, index) => estimate(waiting, index, 'revised'))
    if (person.misses && person.episode === 'initial') schedule(now + config.grace, 'miss', person)
    else {
      stage = 'serving'; started = now
      frame('check-in', person)
      schedule(now + person.duration, 'finish', person)
    }
  }
  while (events.length) {
    events.sort((a, b) => a.at - b.at || a.number - b.number)
    const event = events.shift()!
    now = event.at
    const person = event.token
    switch (event.kind) {
      case 'arrival':
        if (!person) continue
        person.status = 'waiting'; queue.push(person)
        estimate(person, queue.length - 1, 'initial')
        break
      case 'pause': pauseDepth++; paused = true; break
      case 'resume': pauseDepth--; paused = pauseDepth > 0; break
      case 'finish':
        if (!person || !isActive(person)) continue
        person.status = 'completed'; active = null; stage = null; completed++
        completions.push(person.duration)
        if (completions.length > 10) completions.shift()
        break
      case 'miss':
        if (!person || !isActive(person)) continue
        person.status = 'missed'; active = null; stage = null; missed++
        if (person.returns) schedule(now + 20 + Math.floor(rng() * 270), 'rejoin', person)
        break
      case 'rejoin': {
        if (!person || person.status !== 'missed') continue
        person.status = 'waiting'; person.episode = 'rejoin'; rejoined++
        const index = Math.min(2, queue.length)
        queue.splice(index, 0, person)
        estimate(person, index, 'rejoin')
        break
      }
      case 'cancel':
        if (!person || person.status !== 'waiting') continue
        queue.splice(queue.indexOf(person), 1); person.status = 'cancelled'
        break
    }
    frame(event.kind, person)
    call()
    queue.forEach((waiting, index) => estimate(waiting, index, 'revised'))
  }
  const observations = people.flatMap(person => person.forecasts.flatMap(({ stage, episode, prediction }) => {
    const call = episode === 'initial' ? person.firstCall : person.repeatCall
    return call === undefined ? [] : [{ ...prediction, seed, token: person.id, stage, actual: call - prediction.at }]
  }))
  return { seed, frames, observations, cancelled: people.filter(p => p.status === 'cancelled').length,
    uncalled: people.filter(p => p.firstCall === undefined && p.status !== 'cancelled').length }
}
export function score(observations: Observation[], method: 'mean' | 'minimum'): Metrics {
  const matched = observations.filter(item => item.mean !== null && item.minimum !== null)
  const count = matched.length
  const errors = matched.map(item => item[method]! - item.actual)
  return {
    mae: count ? errors.reduce((sum, value) => sum + Math.abs(value), 0) / count : null,
    under: count ? errors.filter(value => value < 0).length / count * 100 : null,
    bias: count ? errors.reduce((sum, value) => sum + value, 0) / count : null,
    coverage: observations.length ? count / observations.length * 100 : null,
    scored: count, missing: observations.length - count, eligible: observations.length,
  }
}
export function simulate(config: Config): Simulation {
  const runs = Array.from({ length: config.repetitions }, (_, index) => runSeed(config, (config.seed + index) >>> 0))
  const observations = runs.flatMap(run => run.observations)
  const group = (stage: Stage): Comparison => {
    const selected = observations.filter(item => item.stage === stage)
    return { mean: score(selected, 'mean'), minimum: score(selected, 'minimum') }
  }
  return { config, runs, observations, groups: { initial: group('initial'), rejoin: group('rejoin'), revised: group('revised') },
    cancelled: runs.reduce((sum, run) => sum + run.cancelled, 0), uncalled: runs.reduce((sum, run) => sum + run.uncalled, 0) }
}
export function sus(answers: number[]) {
  if (answers.length !== 10 || answers.some(value => !Number.isInteger(value) || value < 1 || value > 5)) throw new Error('Ten responses from 1 to 5 are required.')
  return answers.reduce((total, value, index) => total + (index % 2 ? 5 - value : value - 1), 0) * 2.5
}

