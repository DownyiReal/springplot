/**
 * Unit-step response of m x'' + c x' + k (x - 1) = 0.
 * Times are seconds. No DOM, timers or third-party code.
 */
function spring({ stiffness: k, damping: c, mass: m }) {
  if (![k, c, m].every(value => Number.isFinite(value) && value > 0)) {
    throw new RangeError('Spring coefficients must be finite and positive')
  }
  const omega = Math.sqrt(k / m)
  const decay = c / (2 * m)
  const zeta = decay / omega
  const w = Math.sqrt(Math.abs(omega * omega - decay * decay))
  const critical = Math.abs(zeta - 1) < 1e-8
  const oscillates = !critical && zeta < 1

  // Stable real roots for the overdamped case, including slow springs.
  const slow = -(omega * omega) / (decay + w)
  const fast = -decay - w
  function state(t) {
    if (t <= 0) return { x: 0, v: 0 }
    const e = Math.exp(-decay * t)
    if (critical) {
      return { x: 1 - e * (1 + decay * t), v: e * decay * decay * t }
    }
    if (oscillates) {
      const sin = Math.sin(w * t) / w
      return { x: 1 - e * (Math.cos(w * t) + decay * sin), v: e * omega * omega * sin }
    }
    const a = Math.exp(slow * t)
    const b = Math.exp(fast * t)
    return { x: 1 + (fast * a - slow * b) / (2 * w), v: omega * omega * (a - b) / (2 * w) }
  }
  // Square root of normalized energy. Its square decreases at a rate
  // proportional to -v², so crossing the threshold guarantees future rest.
  function residual(t) {
    const { x, v } = state(t)
    return Math.hypot(x - 1, v / omega)
  }
  let lo = 0, hi = 1 / omega
  while (residual(hi) > 0.001) hi *= 2
  for (let i = 0; i < 48; i++) {
    const mid = (lo + hi) / 2
    if (residual(mid) > 0.001) lo = mid
    else hi = mid
  }
  const ms = Math.ceil(hi * 1000)
  const duration = ms / 1000
  const peak = oscillates ? Math.PI / w : Infinity
  const overshoot = Math.exp(-decay * peak)
  const type = critical ? 'Critical' : oscillates ? 'Underdamped' : 'Overdamped'

  // Linear interpolation error ≤ max|x''| h² / 8. Bound |x''| on each
  // interval via Cauchy-Schwarz and decreasing energy. Pin the final stop.
  const samples = []
  const factor = omega * Math.sqrt(omega * omega + 4 * decay * decay)
  function accelerationLimit(t) {
    const energyBound = factor * residual(t)
    if (critical || oscillates) return energyBound
    // The absolute exponentials give a tighter bound for high damping.
    const realBound = k / m * (-slow * Math.exp(slow * t) - fast * Math.exp(fast * t)) / (2 * w)
    return Math.min(realBound, energyBound)
  }
  for (let t = 0; t < duration;) {
    samples.push([t / duration, state(t).x])
    t += Math.sqrt(8 * 0.001 / accelerationLimit(t))
  }
  samples.push([1, 1])

  function css() {
    const stops = samples.map(([u, x]) => +x.toFixed(5) + ' ' + +(100 * u).toFixed(4) + '%')
    return 'transition: transform ' + ms + 'ms linear(\n  ' + stops.join(',\n  ') + '\n);'
  }
  function js() {
    const points = samples.map(([u, x]) => '[' + +u.toFixed(6) + ', ' + +x.toFixed(5) + ']')
    return `// Set distance in px. Returns a Web Animation.
function springSlide(element, distance = 100) {
  const stops = [
    ${points.join(',\n    ')}
  ]
  return element.animate(
    stops.map(([offset, x]) => ({ offset, transform: 'translateX(' + x * distance + 'px)' })),
    { duration: ${ms}, easing: 'linear', fill: 'forwards' }
  )
}`
  }
  return { state, residual, ms, peak, overshoot, type, samples, css, js }
}
if (typeof module !== 'undefined') module.exports = spring

// A first peak at time p with displacement 1 + h constrains both the damped
// frequency (π / p) and exponential decay (−ln h / p). Solve at fixed mass,
// then quantize to the editor's slider steps and keep the result underdamped.
spring.fromPeak = function fromPeak(p, h, mass) {
  if (![p, h, mass].every(Number.isFinite) || p <= 0 || h <= 0 || h >= 1 || mass < .5 || mass > 2) {
    throw new RangeError('Expected positive time, overshoot between 0 and 1, and editor mass.')
  }
  const log = -Math.log(h)
  const stiffness = Math.round(Math.max(50, Math.min(600, mass * (Math.PI ** 2 + log ** 2) / p ** 2)))
  const dampingRatio = log / Math.hypot(Math.PI, log)
  const critical = 2 * Math.sqrt(mass * stiffness)
  const damping = Math.max(6, Math.min(60, Math.round(critical * dampingRatio), Math.floor(critical * .98)))
  return { stiffness, damping, mass }
}

// A fixed time and displacement scale makes real-time comparisons meaningful.
spring.compare = function compare(live, pinned) {
  const ms = Math.max(live.ms, pinned?.ms ?? 0)
  const extent = 1 + Math.max(live.overshoot, pinned?.overshoot ?? 0)
  const at = (response, t) => t >= response.ms ? 1 : response.state(Math.max(t, 0) / 1000).x
  return { ms, extent, at }
}
