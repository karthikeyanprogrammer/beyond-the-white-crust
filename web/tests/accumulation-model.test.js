import test from 'node:test'
import assert from 'node:assert/strict'
import { defaults, equilibrium, trajectory, saltMass } from '../src/lab/accumulation-model.js'

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) <= 1e-9 * Math.max(1, Math.abs(expected)), `${actual} ≈ ${expected}`)

test('default curve converges towards 400 mg', () => {
  trajectory(defaults).slice(0,5).forEach((row,i) => near(row.mass, [100,160,208,246.4,277.12][i]))
  near(equilibrium(defaults),400)
})

test('zero drainage produces linear growth or a constant mass', () => {
  const params = { ...defaults, removal:0 }
  assert.equal(trajectory(params)[10].mass,1100)
  assert.equal(equilibrium(params),null)
  assert.equal(saltMass({...params,input:0},1e6),100)
})

test('complete removal, zero input, and starts above, below and at equilibrium', () => {
  assert.equal(trajectory({...defaults,removal:1})[1].mass,0)
  assert.equal(equilibrium({...defaults,removal:1}),0)
  near(trajectory({...defaults,input:0})[10].mass,100*.8**10)
  near(trajectory({...defaults,initial:800})[1].mass,720)
  near(trajectory({...defaults,initial:800})[2].mass,656)
  near(trajectory({...defaults,initial:400})[20].mass,400)
  near(trajectory({...defaults,initial:0})[1].mass,80)
})

test('recurrence conserves mass and agrees with the closed form', () => {
  for (const initial of [0,100,800]) for (const input of [0,12,100]) for (const removal of [0,1e-16,1e-8,.2,.75,1]) {
    const params = { initial,input,removal,cycles:1000 }
    for (const r of trajectory(params)) {
      near(r.previous+r.input,r.removed+r.mass)
      near(r.mass,saltMass(params,r.cycle))
      assert.ok(r.mass >= 0)
    }
  }
  near(saltMass({...defaults,removal:1e-15},1e8),9999999599.99999)
})

test('invalid parameters and invalid cycle counts are rejected', () => {
  for (const p of [{initial:-1},{input:Infinity},{removal:-1},{removal:1.01},{cycles:1.5}]) {
    assert.throws(()=>trajectory({...defaults,...p}),RangeError)
  }
  assert.throws(()=>saltMass(defaults,-1),RangeError)
})
