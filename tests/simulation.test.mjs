import test from 'node:test'
import assert from 'node:assert/strict'
import { defaults, forecast, runSeed, scenarios, score, simulate, sus } from '../src/features/research/engine.ts'
import { anchor, clock, secondsLeft } from '../src/lib/time.ts'
import { csv } from '../src/lib/export.ts'
import { customerMessage } from '../src/features/customer/status.ts'

test('every scenario is reproducible, keeps event order, and produces no negative actual waits', () => {
  for (const scenario of scenarios) {
    const config = { ...defaults(scenario), repetitions: 2 }
    const first = simulate(config)
    assert.deepEqual(first, simulate(config))
    assert.equal(first.groups.initial.mean.eligible + first.cancelled + first.uncalled, config.arrivals * 2)
    for (const run of first.runs) {
      assert.ok(run.frames.every((frame, i) => !i || frame.at >= run.frames[i - 1].at))
      assert.ok(run.observations.every(item => item.actual >= 0))
    }
  }
})
test('rolling mean and minimum take the same last ten durations and live service delay', () => {
  const history = [1000, 30, 60, 30, 60, 30, 60, 30, 60, 30, 60]
  assert.deepEqual(forecast(history, 3, 'serving', 20, 400), { at: 400, mean: 160, minimum: 100 })
  assert.equal(forecast(history, 3, 'called', 0, 5).mean, null)
  assert.equal(forecast([20, 30], 1, null, 0, 0).minimum, null)
})
test('rejoins retain the token and go behind up to two waiting customers', () => {
  const config = { ...defaults('Missed and Rejoined'), schedule: 'clustered', rejoinRate: 100, missRate: 75 }
  const run = runSeed(config, 1526)
  const rejoins = run.frames.filter(f => f.kind === 'rejoin')
  assert.ok(rejoins.length > 0)
  for (const event of rejoins) assert.equal(event.waiting.indexOf(event.token), Math.min(2, event.waiting.length - 1))
  assert.equal(new Set(rejoins.map(event => event.token)).size, rejoins.length)
  assert.ok(run.observations.some(item => item.stage === 'rejoin'))
})
test('cold start gates estimates and both methods score the same observations', () => {
  const result = simulate({ ...defaults('Cold Start'), repetitions: 1 })
  assert.equal(result.observations.find(obs => obs.token === 1 && obs.stage === 'initial').mean, null)
  assert.ok(result.groups.initial.mean.missing >= 3)
  assert.equal(result.groups.initial.mean.scored, result.groups.initial.minimum.scored)
})
test('matched observations determine MAE, underestimation, bias and coverage', () => {
  const base = { seed: 0, token: 1, at: 0, stage: 'initial' }
  const result = score([
    { ...base, mean: 50, minimum: 30, actual: 60 },
    { ...base, mean: 70, minimum: 50, actual: 50 },
    { ...base, mean: null, minimum: null, actual: 10 },
  ], 'mean')
  assert.equal(result.mae, 15)
  assert.equal(result.under, 50)
  assert.equal(result.bias, 5)
  assert.ok(Math.abs(result.coverage - 200 / 3) < 1e-10)
})
test('SUS reverse-scoring and validation', () => {
  assert.equal(sus([5,1,5,1,5,1,5,1,5,1]), 100)
  assert.equal(sus(Array(10).fill(3)), 50)
  assert.equal(sus([1,5,1,5,1,5,1,5,1,5]), 0)
  assert.throws(() => sus([5, 1]))
})
test('time anchor, countdown floor and spreadsheet-safe exports', () => {
  const instant = '2026-12-08T10:00:00Z'
  assert.equal(anchor(instant, 2000, 2800), Date.parse(instant) + 800)
  assert.equal(secondsLeft(instant, Date.parse(instant) + 2000), 0)
  assert.equal(clock(0), '00:00')
  assert.equal(csv([['=1+1', 'A-001', 'quoted "label"', -2]]), "\"'=1+1\",\"A-001\",\"quoted \"\"label\"\"\",\"-2\"")
})

test('an expired estimate reports a delay and only a staff call can mark your turn', () => {
  const waiting = { status: 'waiting', ahead: 1, queue: { availability: 'open' }, estimate: { reason: 'available' } }
  assert.equal(customerMessage(waiting, true, 20), 'Your turn is approaching. Please get ready.')
  assert.equal(customerMessage(waiting, true, 0), 'Taking longer than estimated.')
  assert.equal(customerMessage({ ...waiting, ahead: 0 }, true, 0), "You're next.")
  assert.equal(customerMessage({ ...waiting, status: 'called' }, true, 200), 'Your turn is now! Please proceed to {{counter}}.')
  assert.equal(customerMessage(waiting, false, 0), 'Reconnecting')
})

