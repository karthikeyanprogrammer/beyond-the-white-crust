const topics = {
  leaves: ['Leaves', 'Capture light for photosynthesis.'],
  stem: ['Stem', 'Supports the plant and carries water.'],
  roots: ['Roots', 'Absorb water and nutrients.'],
  salt: ['Salt particles', 'Represent dissolved salts left behind as water evaporates.'],
  crust: ['Soil surface', 'Water can evaporate from this layer.'],
  soil: ['Soil', 'Holds water around the roots.'],
  drainage: ['Deeper soil', 'Draining water can carry dissolved salts deeper.'],
  sun: ['Sun', 'Warms the soil surface.'],
}

export function diagramTips(readings, flags, hasSampleECe, display) {
  const tips = Object.fromEntries(Object.entries(topics).map(([key, [title, detail]]) => [key, {title, detail}]))
  if (readings.moisture != null) tips.soil = {title:'Soil moisture', icon:'💧', value:display('moisture','%'), status:flags.moisture}
  if (readings.temperature != null) tips.sun = {title:'Soil temperature', icon:'☀', value:display('temperature','°C')}
  if (readings.ec != null) {
    tips.salt = {title:'Salinity', value:display('ec','dS/m')}
    tips.drainage = {title:'Leaching zone', detail:'Draining water can carry dissolved salts deeper.'}
  }
  if (hasSampleECe) {
    const elevated = flags.ec === 'Elevated'
    const stress = readings.ec >= 4 ? 'High' : elevated ? 'Moderate' : 'Low'
    tips.leaves = {title:'Potential plant stress', icon:'🌿', value:stress, assumed:true}
    tips.stem = {title:'Growth', icon:'🌱', detail:elevated ? 'Salinity may slow growth.' : 'Little impact from salinity expected.', assumed:true}
    tips.roots = {title:'Water absorption', detail:elevated ? 'Salinity may restrict water uptake.' : 'Little restriction from salinity expected.', assumed:true}
    tips.crust = {title:'Salt accumulation', detail:elevated ? 'Potential surface buildup as water evaporates.' : 'Less surface buildup expected.', assumed:true}
  }
  return tips
}

const assumption = 'Under the assumed demonstration soil conditions.'

export function bindDiagramTooltip(svg, tip) {
  const events = new AbortController()
  const options = {signal:events.signal}
  const elements = [...svg.querySelectorAll('[data-diagram]')]
  let topicsByShape, active, timer, frame, pointer

  function hide() {
    clearTimeout(timer)
    cancelAnimationFrame(frame)
    frame = 0
    active?.classList.remove('diagram-highlight')
    active = pointer = null
    tip.hidden = true
  }

  function position() {
    frame = 0
    const bounds = active.getBoundingClientRect()
    const {x, y} = pointer ?? {x:bounds.right, y:bounds.top + bounds.height / 2}
    const {offsetWidth:width, offsetHeight:height} = tip
    const place = (point, size, edge) => {
      const offset = 14
      const start = point + offset + size <= edge - 8 ? point + offset : point - offset - size
      return Math.max(8, Math.min(start, edge - size - 8))
    }
    tip.style.transform = `translate3d(${place(x, width, document.documentElement.clientWidth)}px, ${place(y, height, document.documentElement.clientHeight)}px, 0)`
  }

  function reveal() {
      const {title, icon, value, status, detail, assumed} = topicsByShape[active.dataset.diagram]
      const part = (className, text) => Object.assign(document.createElement('span'), {className, textContent:text})
      tip.replaceChildren(part('diagram-title', icon ? icon + ' ' + title : title))
      if (value) tip.append(part('diagram-value', value))
      if (status) tip.append(part('diagram-status', status + '*'))
      if (detail) tip.append(part('diagram-detail', detail))
      if (status || assumed) tip.append(part('diagram-note', (status ? '* ' : '') + assumption))
      tip.hidden = false
      position()
  }

  function show(target, event) {
    hide()
    active = target
    pointer = event
    active.classList.add('diagram-highlight')
    if (event) timer = setTimeout(reveal, 150)
    else reveal()
  }

  const shape = (target) => target instanceof Element ? target.closest('[data-diagram]') : null
  svg.addEventListener('pointerover', event => {
    const target = shape(event.target)
    if (target && event.pointerType !== 'touch') show(target, event)
  }, options)
  svg.addEventListener('pointerout', event => {
    if (shape(event.target) === active && pointer) hide()
  }, options)
  svg.addEventListener('pointermove', event => {
    if (shape(event.target) !== active || !pointer) return
    pointer = event
    if (!tip.hidden && !frame) frame = requestAnimationFrame(position)
  }, options)
  svg.addEventListener('focusin', event => {
    const target = shape(event.target)
    if (target) show(target, null)
  }, options)
  svg.addEventListener('focusout', event => {
    if (shape(event.target) === active && !pointer) hide()
  }, options)
  svg.addEventListener('keydown', event => {
    if (event.key === 'Escape') hide()
  }, options)
  window.addEventListener('scroll', hide, {...options, passive:true})
  window.addEventListener('resize', hide, options)

  const update = (tips, {preserve=false}={}) => {
    if (!preserve) hide()
    topicsByShape = tips
    if (active && !tip.hidden) reveal()
    const focusable = new Set()
    for (const element of elements) {
      const topic = element.dataset.diagram
      if (element.hasAttribute('data-hover-only')) continue
      const {title, value, status, detail, assumed} = tips[topic] ?? {}
      if (focusable.has(topic)) continue
      focusable.add(topic)
      element.setAttribute('tabindex', '0')
      if (!element.hasAttribute('role')) element.setAttribute('role', 'img')
      element.setAttribute('aria-label', title)
      element.setAttribute('aria-description', [value, status, detail, (status || assumed) && assumption].filter(Boolean).join('. '))
    }
  }
  update.destroy = () => { hide(); events.abort() }
  return update
}
