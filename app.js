'use strict'
const $ = id => document.getElementById(id)
const presets = {
  Snap: [500, 33, 1],
  Bounce: [270, 12, 1],
  Glide: [100, 20, 1],
  Wobble: [440, 8, 1.2]
}
const fields = [
  ['Stiffness', 50, 600, 1],
  ['Damping', 6, 60, 1],
  ['Mass', 0.5, 2, 0.05]
]
const chart = $('chart')
const scrub = $('scrub')
const disc = $('disc')
const handle = $('peak')
let pinned, settings, comparison, drag
const speed = $('speed')
let model, position, layout, frame, lastTime, language = 'CSS', noticeTimer, initial = true

const makeSpring = ([stiffness, damping, mass]) => spring({ stiffness, damping, mass })
function curve(response, end, x, y, steps) {
  let d = ''
  for (let i = 0; i <= steps; i++) {
    const t = end * i / steps
    d += (i ? 'L' : 'M') + x(t).toFixed(2) + ',' + y(response.state(t).x).toFixed(2)
  }
  return d
}
function drawGraph() {
  const width = chart.clientWidth
  const height = chart.clientHeight
  const right = width - 9, left = 34, bottom = height - 33, top = 14
  const end = drag?.end ?? comparison.ms / 1000
  const maxY = drag?.maxY ?? Math.max(1.5, Math.ceil((.04 + comparison.extent) * 4) / 4)
  const x = t => left + (right - left) * t / end
  const y = v => bottom - (bottom - top) * v / maxY
  layout = { x, y, top, bottom, left, right, end, maxY }
  handle.hidden = !Number.isFinite(model.peak) || model.peak > end || model.overshoot < .001
  if (!handle.hidden) {
    handle.style.left = x(model.peak) + 'px'
    handle.style.top = y(1 + model.overshoot) + 'px'
    handle.setAttribute('aria-label', 'Peak at ' + Math.round(model.peak * 1000) + ' milliseconds, ' +
      (100 * model.overshoot).toFixed(1) + '% overshoot. Move with arrows. Enter to replay.')
  }
  $('hint').textContent = handle.hidden ? 'Choose Bounce to drag a peak' : 'Drag the first peak to reshape the curve' 
  scrub.style.left = left + 'px'
  scrub.style.width = right - left + 'px'

  const line = curve(model, end, x, y, Math.ceil(width * 1.5))
  const reference = pinned ? curve(pinned.model, end, x, y, Math.ceil(width * 1.5)) : ''
  const grid = []
  const step = [0.05, 0.1, 0.2, 0.25, 0.5, 1, 2, 5].find(s => x(s) - left > 84)
  for (let i = 0; i <= end + 1e-8; i += step || 10) {
    grid.push(`<path d="M${x(i)} ${top}V${bottom}" stroke="#dbdbd1"/>
      <text class="tick" x="${Math.min(x(i), width - 18)}" y="${bottom + 23}" text-anchor="middle">${+i.toFixed(2)}s</text>`)
  }
  for (let i = 0; i <= maxY; i += 0.5) {
    grid.push(`<path d="M${left} ${y(i)}H${right}" stroke="${i === 1 ? '#45463e' : '#c9c9bf'}" stroke-dasharray="${i === 1 ? '5 5' : 'none'}"/>
      <text x="${left - 10}" y="${y(i) + 4}" text-anchor="end">${i.toFixed(1)}</text>`)
  }
  chart.innerHTML = `
    <defs>
      <pattern id="stripe" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(32)">
        <path d="M0 0V7" stroke="var(--red)" stroke-width="2.1" opacity=".47"/>
      </pattern>
    </defs>
    ${grid.join('')}
    <path d="${line}V${bottom}H${left}Z" fill="url(#stripe)"/>
    <path d="${line}" stroke="var(--red)" stroke-width="4" fill="none" stroke-linecap="round"/>
    ${pinned ? `<path d="${reference}" stroke="var(--blue)" stroke-width="2.5" stroke-dasharray="6 5" fill="none"/>
      <circle id="aPoint" r="5" stroke="var(--blue)" stroke-width="2.5" fill="var(--paper)"/>` : ''}
    <path id="cursor" stroke="var(--ink)" stroke-width="1.3"/>
    <circle id="point" r="6.5" stroke="var(--paper)" stroke-width="2.5" fill="var(--ink)"/>
    <g id="timestamp">
      <rect x="-32" y="-13" width="64" height="25" rx="4" fill="var(--ink)"/>
      <text id="clock" y="4" text-anchor="middle" style="fill:var(--paper)"></text>
    </g>`
  seek(position)
}

function seek(t) {
  position = Math.min(t, comparison.ms, drag ? 1000 * drag.end : Infinity)
  scrub.value = Math.round(position)
  const v = comparison.at(model, position)
  scrub.setAttribute('aria-valuetext', Math.round(position) + ' milliseconds, ' + (v * 100).toFixed(1) + '% displacement')
  const { x, y, top, bottom, right } = layout
  const px = x(position / 1000)
  $('cursor').setAttribute('d', `M${px} ${top}V${bottom}`)
  $('point').setAttribute('cx', px)
  $('point').setAttribute('cy', y(v))
  const tx = Math.min(px, right - 24)
  $('timestamp').setAttribute('transform', `translate(${tx},${bottom + 19})`)
  for (const tick of chart.querySelectorAll('.tick')) {
    tick.style.visibility = Math.abs(+tick.getAttribute('x') - tx) < 52 ? 'hidden' : 'visible'
  }
  $('clock').textContent = Math.round(position) + 'ms'
  if (pinned) {
    const a = comparison.at(pinned.model, position)
    $('aPoint').setAttribute('cx', px)
    $('aPoint').setAttribute('cy', y(a))
    $('ghost').style.left = 100 * a / comparison.extent + '%'
  }
  $('target').style.left = 100 / comparison.extent + '%'
  const ratio = v / comparison.extent
  disc.style.left = 100 * ratio + '%'
  disc.style.transform = 'rotate(' + 225 * ratio + 'deg)'
}
function pause() {
  cancelAnimationFrame(frame)
  frame = null
  $('symbol').setAttribute('d', 'M6 3l15 9-15 9z')
  $('play').setAttribute('aria-label', position >= comparison.ms ? 'Replay' : 'Play')
}
function tick(now) {
  seek(position + Math.max(0, now - lastTime) * Number(speed.value))
  lastTime = now
  if (position === comparison.ms) pause()
  else frame = requestAnimationFrame(tick)
}
function start() {
  if (initial || position >= comparison.ms) seek(0)
  initial = false
  lastTime = performance.now()
  $('symbol').setAttribute('d', 'M5 3h5v18H5zM14 3h5v18h-5z')
  $('play').setAttribute('aria-label', 'Pause')
  frame = requestAnimationFrame(tick)
}
$('play').onclick = () => frame ? pause() : start()
scrub.oninput = () => { initial = false; seek(+scrub.value); pause() }
scrub.onpointerdown = pause

function update(values, animate = true) {
  model = makeSpring(values)
  settings = values.slice()
  comparison = spring.compare(model, pinned?.model)
  scrub.max = comparison.ms
  position = animate ? 0 : Math.min(model.peak * 1000, model.ms)
  $('pin').querySelector('span').textContent = pinned ? 'Unpin' : 'Pin reference'
  $('pair').hidden = !pinned
  $('hint').hidden = Boolean(pinned)
  $('ghost').hidden = !pinned
  disc.parentElement.classList.toggle('paired', Boolean(pinned))
  if (pinned) {
    $('reference').textContent = pinned.model.ms + 'ms · ' + (pinned.model.overshoot * 100).toFixed(1) + '%'
  }
  initial = !animate
  pause()
  fields.forEach(([label, min, max], i) => {
    const range = $(label)
    range.value = values[i]
    range.style.setProperty('--progress', (values[i] - min) / (max - min) * 100 + '%')
    $(label + 'Value').value = values[i]
  })
  for (const [name, params] of Object.entries(presets)) {
    $(name).setAttribute('aria-pressed', String(params.every((v, i) => v === values[i])))
  }
  const [k, c, m] = values
  $('duration').textContent = model.ms + 'ms'
  $('overshoot').textContent = (100 * model.overshoot).toFixed(1) + '%'
  $('regime').innerHTML = `<span>${model.type}</span><span>ζ = ${(c / (2 * Math.sqrt(m * k))).toFixed(3)}</span>`
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    position = Math.min(model.peak * 1000, model.ms)
    animate = false
    initial = true
  }
  drawGraph()
  if (animate) start()
}

$('pin').onclick = () => {
  pinned = pinned ? null : { model, settings }
  update(settings, false)
}
$('swap').onclick = () => {
  const other = pinned
  pinned = { model, settings }
  update(other.settings)
}

function movePeak(t, h) {
  const input = spring.fromPeak(Math.max(.01, t), Math.max(.002, Math.min(.95, h)), settings[2])
  update([input.stiffness, input.damping, settings[2]], false)
}
handle.onpointerdown = event => {
  if (event.button !== 0 || drag) return
  pause()
  handle.setPointerCapture(event.pointerId)
  drag = { ...layout, id: event.pointerId, x0: event.clientX, y0: event.clientY,
    peak: model.peak, height: model.overshoot }
}
handle.onpointermove = event => {
  if (!drag || drag.id !== event.pointerId) return
  const dx = (event.clientX - drag.x0) * drag.end / (drag.right - drag.left)
  const dy = (event.clientY - drag.y0) * drag.maxY / (drag.bottom - drag.top)
  movePeak(drag.peak + dx, Math.min(drag.maxY - .02, drag.height - dy))
}
handle.onlostpointercapture = () => {
  drag = null
  update(settings, false)
}
handle.onkeydown = event => {
  const dir = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[event.key]
  if (!dir) return
  event.preventDefault()
  movePeak(model.peak + dir[0] * .012, model.overshoot + dir[1] * .025)
}
handle.onclick = event => {
  if (event.detail === 0) { pause(); initial = true; start() }
}
for (const [name, params] of Object.entries(presets)) {
  const btn = document.createElement('button')
  btn.id = name
  const d = curve(makeSpring(params), 0.95, t => 100 * t, v => 29 - 17.5 * v, 180)
  btn.innerHTML = `<svg aria-hidden="true" viewBox="0 0 96 31" preserveAspectRatio="none">
    <path d="${d}" stroke-width="1.8" vector-effect="non-scaling-stroke"/></svg>${name}`
  btn.onclick = () => update(params)
  $('presets').append(btn)
}
for (const [label, min, max, step] of fields) {
  const group = document.createElement('div')
  group.className = 'parameter'
  const bounds = `min="${min}" max="${max}" step="${step}"`
  group.innerHTML = `<div class="row"><label for="${label}">${label}</label>
    <input type="number" aria-label="${label} value" id="${label}Value" ${bounds}></div>
    <input id="${label}" type="range" ${bounds}>`
  $('sliders').append(group)
  const number = $(label + 'Value')
  const range = $(label)
  range.oninput = () => update(fields.map(([name]) => Number($(name).value)))
  number.onchange = () => {
    if (number.value !== '') range.value = number.value
    range.oninput()
  }
  number.onkeydown = e => { if (e.key === 'Enter') number.blur() }
}
$('reset').onclick = () => { speed.value = '1'; update(presets.Bounce) }
disc.querySelector('path').setAttribute('d', Array.from({ length: 32 }, (_, i) => {
  const r = i % 2 ? 31 : 50, a = Math.PI * i / 16
  return (i ? 'L' : 'M') + Math.cos(a) * r + ',' + Math.sin(a) * r
}).join('') + 'Z')

for (const key of ['css', 'js']) {
  $(key).onclick = () => {
    language = key.toUpperCase()
    for (const id of ['css', 'js']) $(id).setAttribute('aria-pressed', String(id === key))
    $('copy').querySelector('span').textContent = 'Copy ' + language
  }
}
$('copy').onclick = async () => {
  const selected = language
  const source = selected === 'CSS' ? model.css() : model.js()
  try {
    await navigator.clipboard.writeText(source)
    $('notice').textContent = selected + ' copied'
    clearTimeout(noticeTimer)
    noticeTimer = setTimeout(() => { $('notice').textContent = '' }, 1700)
  } catch {
    const output = document.querySelector('textarea')
    output.value = source
    document.querySelector('dialog').showModal()
    output.select()
  }
}
update(presets.Bounce, false)
new ResizeObserver(drawGraph).observe(chart)
