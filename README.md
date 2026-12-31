# Springplot

Tune a spring by eye, then copy its motion into a CSS transition or a small JavaScript function. No dependencies, network requests or build step.

[**Try Springplot online**](https://downyireal.github.io/DownyiReal/tools/springplot.html) · [Download ZIP](https://github.com/DownyiReal/springplot/archive/refs/heads/main.zip) · [MIT license](LICENSE) · Works offline

<picture>
  <source media="(prefers-reduced-motion: no-preference)" srcset="demo.webp">
  <img src="preview.png" alt="Springplot showing an underdamped curve and interactive spring controls" width="100%">
</picture>

Open `index.html` in a browser. Choose a preset, change the stiffness, damping or mass, and drag the graph to examine the movement. Focus the graph and use the arrow keys for fine adjustments. Playback speed only changes the preview. Users who prefer reduced motion can play the preview manually.

## Design the bounce directly

**Drag the ring at the first peak.** Moving right delays the bounce. Moving up adds overshoot. The editor solves for stiffness and damping while keeping mass fixed. Focus the ring and use the arrows for small steps, then press Enter to replay. Values are rounded and constrained to the slider ranges. The ring disappears when there is no visible overshoot.

**Pin reference** freezes the current motion as a blue dashed trace. Try another preset or drag the orange curve's peak. Both springs share one clock, a target marker and a displacement scale. The blue ring and orange wheel move together in the preview. The shorter motion holds at the target after settling. **Swap** exchanges the live and pinned versions. Both code exports always use the live spring. **Unpin** removes the comparison.

To target a first peak from code, call `spring.fromPeak(0.2, 0.3, 1)` for a 200 ms peak with 30% overshoot and unit mass. The solver uses a damped angular frequency of π divided by time to peak, and a decay rate of minus the natural logarithm of overshoot divided by the same time. It returns an object suitable for `spring()`.

## Use the output

**CSS** copies a complete `transition: transform …` declaration. Paste it inside a rule such as `.card { … }`, then change the transform on hover or focus. The timing function requires CSS `linear()` with multiple stops. For older browsers put a fallback such as `transition: transform .3s ease;` first.

**JS** copies a standalone `springSlide` function using the Web Animations API. Paste the function into your script, then call `springSlide(document.querySelector('.card'), 80)` to move the card 80 pixels right. It replaces the transform for the duration of the animation and holds the last frame. Both exports start from rest. Interrupted transitions do not preserve spring velocity.

## Use the solver directly

Load `spring.js` in a classic script tag, or in Node with CommonJS.

```js
const spring = require('./spring.js')
const response = spring({ stiffness: 270, damping: 12, mass: 1 })

console.log(response.ms)           // 1153
console.log(response.state(0.2))   // { x, v } at 200 ms
console.log(response.overshoot)    // 0.29164… ≈ 29.16%
console.log(response.css())        // CSS transition declaration
```

Position goes from 0 to 1, velocity is in position units per second and the solver takes seconds. The solver uses the closed-form solution of `m·x″ + c·x′ + k·(x − 1) = 0` for underdamped, critically damped and overdamped systems. Use positive coefficients in the editor's range (stiffness 50 to 600, damping 6 to 60, mass 0.5 to 2).

Duration ends when normalized energy drops below one millionth of its initial value. All later positions are then within 0.1% of the target. Exports adapt the sampling interval to a bound on acceleration, round stops, and pin the last value to 1. The live preview evaluates the continuous solution, so there can be small interpolation differences.

## Check the math

Run `node --test` with Node.js 20 or newer. Tests cover the analytical peak, settling time, all three damping regimes, generated JavaScript and CSS interpolation accuracy across 60 coefficient combinations.
