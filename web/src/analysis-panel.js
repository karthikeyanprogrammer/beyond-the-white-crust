import { formatDate, formatReading, formatTime, textElement } from './display.js'
import { metricLabels, sourceLabels } from './measurements.js'
import { createMeasurementChart } from './measurement-chart.js'
import { comparePlotHistories } from './soil-analysis.js'

const number = new Intl.NumberFormat(undefined, { maximumSignificantDigits: 4 })
const computed = (value) => Number.isFinite(value) ? number.format(value) : '—'
const signed = (value) => (value > 0 ? '+' : '') + computed(value)
const withUnit = (value, unit) => unit ? `${value} ${unit}` : value
const sourceName = (source) => source === 'demo' ? 'Simulated' : sourceLabels[source]
const directionMark = { rising: '↑', falling: '↓', flat: '→' }
const explanations = {
  ec: 'Electrical conductivity indicates how easily current passes through the soil. It can indicate salinity, and it also varies with moisture and temperature.',
  moisture: 'Moisture describes how much water is present in the soil sample.',
  temperature: 'Temperature records how warm the soil was at the time of the test.',
  ph: 'pH describes acidity on a logarithmic scale. A change of one pH unit corresponds to a tenfold change in hydrogen-ion activity.',
}

const reasonLabels = {
  'protocol-unspecified': 'Sampling protocol unavailable',
  'missing-conditions': 'Moisture or temperature missing',
  'conditions-differ': 'Measurement conditions differ',
  'too-few-distinct-times': 'Fewer than 5 comparable times',
  'too-few-paired-readings': 'Fewer than 10 comparable pairs',
  'unsupported-horizon': 'Projection too far from the last test',
  'latest-conditions-unmatched': 'Latest conditions were outside the fit',
  'weak-or-constant-fit': 'Weak or constant fit',
  'outside-metric-range': 'Fit projects outside the reading range',
  'constant-series': 'A reading does not vary',
  'zero-median-deviation': 'Too little variation for this screen',
  'no-shared-timespan': 'No shared timespan',
  'too-few-comparable-per-plot': 'Fewer than 3 comparable readings per plot',
  'numeric-range': 'Value outside the calculation range',
}

function fields(target, entries) {
  target.replaceChildren(...entries.map(([label, value, note]) => {
    const item = document.createElement('div')
    const detail = textElement('dd', value)
    if (note) detail.append(textElement('span', note, 'analysis-note'))
    item.append(textElement('dt', label), detail)
    return item
  }))
}

function describeChange(label, change, unit) {
  if (change.status !== 'available') return [[label, '—'], [`${label} rate`, '—']]
  const relative = 'hydrogenActivityRatio' in change
    ? `H⁺ activity ×${computed(change.hydrogenActivityRatio)}`
    : Number.isFinite(change.percentageChange)
      ? `${signed(change.percentageChange)}%${change.percentageBasis === 'kelvin' ? ' (K basis)' : ''}`
      : 'Percent unavailable'
  const context = change.comparable ? '' : ` · ${reasonLabels[change.comparability.reason] ?? 'Conditions unmatched'}`
  return [
    [label, withUnit(signed(change.absoluteChange), unit), relative + context],
    [`${label} rate`, withUnit(signed(change.ratePerDay), unit ? `${unit}/day` : '/day')],
  ]
}

function renderFormula(target, model, key, unit) {
  const { previous } = model.changes
  if (previous.status !== 'available') {
    target.replaceChildren(textElement('p', 'Two valid readings are needed for a worked calculation.', 'analysis-note'))
    return
  }

  const [before, after] = model.timeline.slice(-2)
  const difference = signed(previous.absoluteChange)
  const changeUnit = key === 'moisture' ? 'pp' : unit
  const list = document.createElement('dl')
  const expressions = [
    ['Difference', `Δ = ${formatReading(after.value)} − ${formatReading(before.value)} = ${withUnit(difference, changeUnit)}`],
    ['Rate of change', `${difference} ÷ ${computed(previous.elapsedDays)} d = ${withUnit(signed(previous.ratePerDay), changeUnit ? `${changeUnit}/day` : '/day')}`],
  ]
  if (key === 'ph') {
    expressions.push(['Hydrogen-ion activity ratio', `10^(${formatReading(before.value)} − ${formatReading(after.value)}) = ${computed(previous.hydrogenActivityRatio)}×`])
  }
  fields(list, expressions)
  target.replaceChildren(list)
}

export function createAnalysisPanel({ getPlots, getAnalysis, getProfile }) {
  const query = (id) => document.querySelector(`#analysis-${id}`)
  const dialog = query('panel')
  const plotHeading = query('plot')
  const seriesSelect = query('series')
  const metricSelect = query('metric')
  const peerSelect = query('peer')
  const anomalyList = query('anomaly-list')
  const scroll = dialog.querySelector('.analysis-scroll')
  const tabs = [...dialog.querySelectorAll('[role="tab"]')]
  const evidence = dialog.querySelector('#evidence-view')
  const mathematics = dialog.querySelector('#math-view')
  const chart = createMeasurementChart(query('chart'))
  let plotId
  let insightId

  for (const { key, name } of metricLabels) metricSelect.add(new Option(name, key))

  function renderComparison(plot, series, key) {
    const peer = getPlots().find(({ id }) => id === peerSelect.value)
    query('comparison').hidden = !peer
    if (!peer) return
    const result = comparePlotHistories(plot.measurements, peer.measurements).comparisons.find(({ key }) => key === series.key)?.metrics[key]
    const first = result?.first
    const second = result?.second
    fields(query('comparison'), [
      ['Mean difference', result?.status === 'available' ? signed(result.meanDifference) : '—',
        result?.status === 'available' ? `${first.count} vs. ${second.count} matched readings` : reasonLabels[result?.reason] ?? 'No shared source and protocol'],
      ['This plot mean', computed(first?.mean)],
      ['Selected plot mean', computed(second?.mean)],
      ['Median difference', result?.status === 'available' ? signed(result.medianDifference) : '—'],
    ])
  }

  function renderEvidence(series, metric, model) {
    const { key, name, unit } = metric
    const { latest, timeline, comparability } = model
    const before = timeline.at(-2)
    const readingDate = (time) => `${formatDate(time)} · ${formatTime(time)}`
    query('measured-heading').textContent = 'Latest reading'
    query('current').textContent = latest ? withUnit(formatReading(latest.value), unit) : '—'
    query('current-note').textContent = latest ? `${readingDate(latest.time)} · ${sourceName(series.source)}` : 'No valid reading'
    query('previous').textContent = before ? withUnit(formatReading(before.value), unit) : '—'
    query('previous-note').textContent = before ? readingDate(before.time) : 'No earlier valid reading'
    query('interpretation').textContent = explanations[key]
    query('limitation').textContent = comparability.reason === 'protocol-unspecified'
      ? 'The sampling protocol is needed to assess comparability.'
      : `${comparability.comparableCount} of ${comparability.eligibleCount} readings meet the conditions for a fit.`

    const canGraph = timeline.length >= 2
    query('chart-wrap').hidden = !canGraph
    query('chart-count').textContent = `${timeline.length} ${timeline.length === 1 ? 'reading' : 'readings'}`
    query('chart').setAttribute('aria-label', `${name} across tests`)
    query('chart-description').textContent = canGraph
      ? `${formatDate(timeline[0].time)} to ${formatDate(latest.time)} · ${sourceName(series.source)}`
      : 'At least two valid readings are needed to draw a history chart.'
    query('measurements').hidden = timeline.length === 0
    query('measurement-heading').textContent = withUnit(name, unit)
    if (!evidence.hidden) {
      query('measurement-rows').replaceChildren(...[...timeline].reverse().map(({ time, value }) => {
        const row = document.createElement('tr')
        row.append(textElement('td', readingDate(time)), textElement('td', formatReading(value)))
        return row
      }))
      if (!dialog.hidden) chart.draw(timeline, unit)
    }
  }

  function renderInsight(series, metric, result) {
    const profile = insightId ? getProfile(plotId) : null
    const insight = series.key === result.activeSeriesKey ? profile?.insights.find(({ id }) => id === insightId) : null
    const showInsight = insight?.metric === metric.key
    query('insight').hidden = !showInsight
    query('reading-pair').hidden = !showInsight ? false : Boolean(insight.facts?.length)
    query('science-formulas').hidden = !showInsight || !insight.equations?.length
    query('insight-workings').hidden = query('science-formulas').hidden
    if (!showInsight) return
    const { title, explanation, facts = [], equations = [], references = [] } = insight
    query('insight-source').textContent = `${profile.crop.name} reference`
    query('insight-title').textContent = title
    query('insight-explanation').textContent = explanation
    fields(query('insight-facts'), facts)
    query('insight-equations').replaceChildren(...equations.map(([label, formula, substitution]) => {
      const group = document.createElement('div')
      group.append(textElement('dt', label), textElement('dd', formula), textElement('dd', substitution, 'science-substitution'))
      return group
    }))
    query('insight-references').replaceChildren(...references.map(([label, href]) => {
      const item = document.createElement('li')
      const link = textElement('a', label)
      link.href = href
      link.target = '_blank'
      link.rel = 'noopener noreferrer'
      item.append(link)
      return item
    }))
  }

  function render() {
    const plot = getPlots().find(({ id }) => id === plotId)
    const result = getAnalysis(plotId)
    if (!plot || !result || result.series.length === 0) {
      if (!dialog.hidden) dialog.hidden = true
      return false
    }
    plotHeading.textContent = plot.name
    const selectedSeries = seriesSelect.value
    seriesSelect.replaceChildren(...result.series.map(({ source, comparisonGroup, assay, key }) => {
      const method = { 'extract-25': 'ECe 25 °C', 'simulated-extract': 'assumed ECe', 'extract-unverified-temperature': 'unverified extract' }[assay]
      return new Option([sourceName(source), method, comparisonGroup].filter(Boolean).join(' · '), key)
    }))
    const series = result.series.find(({ key }) => key === selectedSeries) ?? result.series.find(({ key }) => key === result.activeSeriesKey)
    seriesSelect.value = series.key
    query('series-control').hidden = result.series.length < 2
    const selectedPeer = peerSelect.value
    const peers = getPlots().filter(({ id }) => id !== plotId)
    peerSelect.replaceChildren(new Option('None', ''), ...peers.map(({ name, id }) => new Option(name, id)))
    peerSelect.value = peers.some(({ id }) => id === selectedPeer) ? selectedPeer : ''
    query('comparison-section').hidden = peers.length === 0

    const metric = metricLabels.find(({ key }) => key === metricSelect.value)
    const { key, unit, changeUnit } = metric
    const changeDisplayUnit = changeUnit ? 'pp' : unit
    const model = series.metrics[key]
    const { statistics, changes, movingAverage, regression, projection, anomalies, comparability } = model
    renderEvidence(series, metric, model)
    renderInsight(series, metric, result)
    renderFormula(query('formula'), model, key, unit)
    query('projection').textContent = projection.status === 'available' ? withUnit(computed(projection.value), unit) : '—'
    query('projection-note').textContent = projection.status === 'available'
      ? `${formatDate(projection.time)} · ${formatTime(projection.time)} · If conditions hold`
      : reasonLabels[projection.reason] ?? 'Not enough comparable readings'
    query('count').textContent = `${statistics.count} valid${statistics.required ? ` · need ${statistics.required}` : ''}`
    fields(query('statistics'), [
      ['Mean', computed(statistics.mean)], ['Median', computed(statistics.median)],
      ['Min / Max', Number.isFinite(statistics.min) ? `${computed(statistics.min)} / ${computed(statistics.max)}` : '—'],
      ['Std. deviation', computed(statistics.standardDeviation)], ['3-test average', computed(movingAverage.latest?.value)],
    ])
    fields(query('changes'), [
      ...describeChange('Since previous', changes.previous, changeDisplayUnit),
      ...describeChange('Since first', changes.first, changeDisplayUnit),
    ])
    query('comparability').textContent = `${comparability.comparableCount}/${comparability.eligibleCount} matched`
    const anomaliesAvailable = anomalies.status === 'available'
    fields(query('fit'), [
      ['Slope / day', regression.status === 'available' ? `${directionMark[regression.direction]} ${signed(regression.slopePerDay)}` : '—', reasonLabels[regression.reason]],
      ['Intercept', computed(regression.intercept), regression.status === 'available' ? formatDate(regression.originTime) : ''],
      ['R²', computed(regression.rSquared), regression.rSquared === null ? 'Constant series' : ''],
      ['Potential anomalies', anomaliesAvailable ? String(anomalies.flagged.length) : '—', anomaliesAvailable ? `${anomalies.count} screened` : reasonLabels[anomalies.reason]],
    ])
    anomalyList.hidden = !anomaliesAvailable || anomalies.flagged.length === 0
    anomalyList.querySelector('ul').replaceChildren(...(anomalies.flagged ?? []).map(({ time, value }) =>
      textElement('li', `${formatDate(time)} · ${formatTime(time)} · ${withUnit(formatReading(value), unit)}`)))
    fields(query('relationships'), [['moisture', 'Moisture'], ['temperature', 'Temperature'], ['ph', 'pH']].map(([metric, label]) => {
      const relationship = series.relationships[metric]
      return [label, computed(relationship.r), relationship.status === 'available' ? `${relationship.count} pairs` : reasonLabels[relationship.reason]]
    }))
    renderComparison(plot, series, key)
    return true
  }

  function showView(view) {
    const showMath = view === 'math'
    evidence.hidden = showMath
    mathematics.hidden = !showMath
    if (showMath) chart.clear()
    for (const tab of tabs) {
      const selected = (tab.id === 'math-tab') === showMath
      tab.setAttribute('aria-selected', String(selected))
      tab.tabIndex = selected ? 0 : -1
    }
    scroll.scrollTop = 0
  }

  for (const tab of tabs) {
    const activate = () => {
      showView(tab.id === 'math-tab' ? 'math' : 'evidence')
      render()
    }
    tab.addEventListener('click', activate)
    tab.addEventListener('keydown', (event) => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
      event.preventDefault()
      const next = event.key === 'Home' ? tabs[0] : event.key === 'End' ? tabs.at(-1) : tabs.find((item) => item !== tab)
      next.focus()
      next.click()
    })
  }
  for (const select of [metricSelect, seriesSelect, peerSelect]) select.addEventListener('change', render)
  query('insight-workings').addEventListener('click', () => {
    tabs.at(-1).click()
    tabs.at(-1).focus()
  })


  return {
    close() { dialog.hidden = true; chart.clear() },
    open(id, { metric = 'ec', view = 'evidence', insight } = {}) {
      plotId = id
      insightId = insight
      metricSelect.value = metric
      seriesSelect.value = ''
      peerSelect.value = ''
      showView(view)
      query('measurements').open = false
      if (!getAnalysis(id)?.series.length) return
      dialog.hidden = false
      render()
    },
    refresh() {
      if (!dialog.hidden) render()
    },
  }
}
