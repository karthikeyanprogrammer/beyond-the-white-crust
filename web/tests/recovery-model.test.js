import test from 'node:test'
import assert from 'node:assert/strict'
import {canSimulate, recommend, simulateRecovery, recoveryConfig} from '../src/recovery-model.js'

const sample = {ec:3.5, ece:true, moisture:22, ph:7.4, temperature:31}
const assumptions = recoveryConfig.assumptions
const check = (actual, expected) => assert.ok(Math.abs(actual-expected)<1e-10, `${actual} expected ${expected}`)

test('geometric decay, percentage reduction and unchanged readings', () => {
  const first = simulateRecovery(sample, ['leach','drain','irrigate','mulch'], assumptions, 1)
  const second = simulateRecovery(sample, ['leach','drain','irrigate','mulch'], assumptions, 2)
  check(first.ec, 2.96)
  check(second.ec, 2.528)
  check(second.reduction, 100 * (.972/3.5))
  check(second.moisture, 24.56)
  assert.equal(second.ph, 7.4)
  assert.equal(second.temperature, 31)
  assert.deepEqual(second, simulateRecovery(sample, ['mulch','irrigate','leach','drain'], assumptions, 2))
})

test('salinity requires freshwater and adequate drainage and overlapping methods do not stack', () => {
  const poor = {...assumptions, drainageAdequate:false}
  assert.equal(simulateRecovery(sample, ['leach'], poor, 3).ec, 3.5)
  assert.equal(simulateRecovery(sample, ['leach','drain'], {...poor,waterSuitable:false}, 3).ec, 3.5)
  assert.equal(simulateRecovery(sample, ['leach','drain'], poor, 3).ec,simulateRecovery(sample,['leach'],assumptions,3).ec)
  for (const treatment of ['mulch','drain','irrigate']) assert.equal(simulateRecovery(sample,[treatment],assumptions,3).ec,3.5)
})

test('mulch slows evaporation and does not make moisture appear without irrigation', () => {
  check(simulateRecovery(sample, [], assumptions, 1).moisture, 21.12)
  check(simulateRecovery(sample, ['mulch'], assumptions, 1).moisture, 21.67)
  check(simulateRecovery(sample, ['irrigate'], assumptions, 1).moisture, 23.2)
})

test('zero, below residual, missing, invalid and probe-based EC remain safe', () => {
  const run = (baseline) => simulateRecovery(baseline,['leach'],assumptions,20)
  assert.equal(run({ec:0,ece:true}).ec,0)
  assert.equal(run({ec:0,ece:true}).reduction,null)
  assert.equal(run({ec:.4,ece:true}).ec,.4)
  assert.equal(run({ec:-2,ece:true}).ec,null)
  assert.equal(run({ec:3.5,ece:false}).ec,null)
  assert.equal(run({moisture:105}).moisture,null)
  assert.equal(canSimulate({}),false)
  assert.equal(canSimulate({ec:3.5,ece:false,moisture:22}),true)
  assert.equal(canSimulate({ec:3.5,ece:false}),false)
})

test('recommendations depend on disclosed assumptions and available readings', () => {
  assert.deepEqual(recommend(sample,assumptions),['leach','irrigate','mulch'])
  assert.deepEqual(recommend(sample,{...assumptions,drainageAdequate:false},['leach']),['drain','irrigate','mulch'])
  assert.deepEqual(recommend({...sample,ece:false},assumptions),['irrigate','mulch'])
  assert.deepEqual(recommend({},assumptions),[])
})

