const test = require('node:test')
const assert = require('node:assert/strict')
const spring = require('./spring.js')

test('step starts at rest, reaches analytical peak and settles', () => {
  const model = spring({ stiffness: 270, damping: 12, mass: 1 })
  assert.deepEqual(model.state(0), { x: 0, v: 0 })
  assert.ok(Math.abs(model.state(model.peak).x - 1 - model.overshoot) < 1e-10)
  assert.ok(Math.abs(model.state(model.peak).v) < 1e-10)
  assert.ok(model.residual(model.ms / 1000) <= 0.001)
  assert.ok(model.residual((model.ms - 1) / 1000) > 0.001)
})

test('critical and overdamped responses increase monotonically', () => {
  for (const damping of [20, 20.0001, 60]) {
    const model = spring({ stiffness: 100, damping, mass: 1 })
    assert.equal(model.overshoot, 0)
    for (let i = 1; i <= model.ms; i++) {
      const t = i / 1000
      assert.ok(model.state(t).v >= 0)
      assert.ok(model.state(t).x >= model.state(t - 0.001).x)
    }
  }
})

test('exported CSS stays within 0.21 percentage points of the exact displacement', () => {
  for (const stiffness of [50, 100, 270, 600]) {
    for (const damping of [6, 12, 20, 45, 60]) {
      for (const mass of [0.5, 1, 2]) {
        const model = spring({ stiffness, damping, mass })
        const stops = [...model.css().matchAll(/([\d.]+) ([\d.]+)%/g)].map(([, y, x]) => [+x / 100, +y])
        assert.deepEqual(stops[0], [0, 0])
        assert.deepEqual(stops.at(-1), [1, 1])
        for (let i = 1; i < stops.length; i++) {
          const [a, u] = stops[i - 1], [b, v] = stops[i]
          assert.ok(a < b)
          for (let j = 0; j <= 10; j++) {
            const t = (a + (b - a) * j / 10) * model.ms / 1000
            assert.ok(Math.abs(model.state(t).x - (u + (v - u) * j / 10)) < 0.0021)
          }
        }
      }
    }
  }
})

test('generated JS passes valid keyframes and options to the Web Animations API', () => {
  const model = spring({ stiffness: 200, damping: 13, mass: 1.5 })
  const slide = new Function(model.js() + '\nreturn springSlide')()
  const animation = slide({ animate: (frames, options) => ({ frames, options }) }, -52)
  assert.deepEqual(animation.frames[0], { offset: 0, transform: 'translateX(0px)' })
  assert.deepEqual(animation.frames.at(-1), { offset: 1, transform: 'translateX(-52px)' })
  assert.equal(animation.options.duration, model.ms)
  assert.equal(animation.options.easing, 'linear')
})

test('rejects invalid coefficients', () => {
  for (const mass of [0, -1, NaN, Infinity]) {
    assert.throws(() => spring({ stiffness: 200, damping: 12, mass }), RangeError)
  }
})

test('dragging a peak inverts the spring while keeping mass fixed', () => {
  for (const [stiffness, damping, mass] of [[270, 12, 1], [500, 33, 1], [440, 8, 1.2], [600, 6, 2]]) {
    const original = spring({ stiffness, damping, mass })
    assert.deepEqual(spring.fromPeak(original.peak, original.overshoot, mass), { stiffness, damping, mass })
  }
  assert.throws(() => spring.fromPeak(0, .1, 1))
  assert.throws(() => spring.fromPeak(.1, 2, 1))
  for (const t of [.001, .2, 7]) for (const h of [.001, .1, .9]) {
    const input = spring.fromPeak(t, h, .5)
    assert.ok(input.stiffness >= 50 && input.stiffness <= 600)
    assert.ok(input.damping >= 6 && input.damping <= 60)
    assert.equal(spring(input).type, 'Underdamped')
  }
})

test('comparison pins a shared clock and holds the shorter spring at rest', () => {
  const a = spring({ stiffness: 440, damping: 8, mass: 1.2 })
  const b = spring({ stiffness: 500, damping: 33, mass: 1 })
  const pair = spring.compare(b, a)
  assert.equal(pair.ms, a.ms)
  assert.equal(pair.extent, 1 + a.overshoot)
  assert.equal(pair.at(b, b.ms + 17), 1)
  assert.equal(pair.at(a, b.ms + 17), a.state((b.ms + 17) / 1000).x)
  assert.equal(spring.compare(b).ms, b.ms)
})
