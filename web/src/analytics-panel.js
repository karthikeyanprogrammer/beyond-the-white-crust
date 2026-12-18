import { BarController, BarElement, CategoryScale, Chart, LineController, LineElement, LinearScale, PointElement, Tooltip } from 'chart.js'
import { formatDate, formatReading, formatTime, textElement } from './display.js'
import { createMeasurementChart } from './measurement-chart.js'
import { metricLabels, sourceLabels } from './measurements.js'
import { estimateOsmoticPotential, estimateRelativeYield } from './science-profile.js'
import { measurementSeriesKey } from './soil-analysis.js'
import { crops, defaultCropId, getCrop, labConfig, osmoticCoefficient, references } from './soil-science-config.js'

Chart.register(BarController, BarElement, CategoryScale, LineController, LineElement, LinearScale, PointElement, Tooltip)

const views = { history: 'History', samples: 'Sample comparison', yield: 'Crop yield', osmotic: 'Osmotic potential', suitability: 'Suitability' }
const fmt = (value) => formatReading(Number(value.toFixed(3)))
const sourceName = (profile) => profile.simulated ? 'Simulated readings' : sourceLabels[profile.record.source]
const colors = { forest: '#27644e', muted: '#73988b', sand: '#a36c3a', grid: '#e3e9df' }
const supportsExtract = (profile) => profile && profile.salinity.deviation.status === 'available'
const dateLabel = (date) => `${formatDate(date)} · ${formatTime(date)}`

const lineSeries = (label, data, options = {}) => ({
  label, data, borderColor: colors.forest, backgroundColor: colors.forest, borderWidth: 2, pointRadius: 0, ...options,
})

function chartOptions(scales, tooltip) {
  return {
    responsive: true, maintainAspectRatio: false, animation: false,
    interaction: { mode: 'nearest', intersect: false },
    layout: { padding: { top: 8, right: 12, bottom: 4 } },
    plugins: { tooltip: { callbacks: { label: tooltip } } }, scales,
  }
}

function axis(title, options = {}) {
  return { grid: { color: colors.grid }, title: { display: Boolean(title), text: title }, ticks: { maxTicksLimit: 6 }, ...options }
}

export function createAnalyticsPanel({ getPlots, getProfile }) {
  const query = (suffix) => document.querySelector(`#analytics-${suffix}`)
  const dialog = query('panel')
  const nav = query('views')
  const canvas = query('chart')
  const historyChart = createMeasurementChart(canvas)
  const metricSelect = query('metric')
  const firstSelect = query('first')
  const secondSelect = query('second')
  const cropSelect = query('crop')
  const input = query('input')
  let mode = 'analytics'
  let view = 'history'
  let plotId
  let chart

  for (const metric of metricLabels) metricSelect.add(new Option(metric.name, metric.key))
  for (const [id, crop] of Object.entries(crops)) cropSelect.add(new Option(crop.name, id))
  Object.assign(input, { min: labConfig.minEc, max: labConfig.maxEc, step: labConfig.stepEc, value: labConfig.initialEc })

  const buttons = Object.entries(views).map(([id, label]) => {
    const button = textElement('button', label, 'analytics-view')
    button.type = 'button'
    button.dataset.view = id
    button.addEventListener('click', () => {
      view = id
      query('scroll').scrollTop = 0
      render()
    })
    nav.append(button)
    return button
  })

  function clearChart() {
    historyChart.clear()
    chart?.destroy()
    chart = undefined
  }

  function showChart(config) {
    clearChart()
    query('chart-wrap').hidden = false
    chart = new Chart(canvas, config)
  }

  function showEmpty(message) {
    clearChart()
    query('chart-wrap').hidden = true
    query('empty').hidden = false
    query('empty').textContent = message
  }

  function result(label, value, formula, substitution) {
    query('result').hidden = false
    query('result').replaceChildren(textElement('p', label, 'analysis-note'), textElement('strong', value),
      textElement('p', formula, 'analytics-formula'), textElement('p', substitution, 'analytics-substitution'))
  }

  function reference([name, url]) {
    const link = textElement('a', name)
    link.href = url
    link.target = '_blank'
    link.rel = 'noopener noreferrer'
    query('reference').replaceChildren(link)
  }

  function sampleOptions(profile) {
    const seriesKey = measurementSeriesKey(profile.record)
    return getPlots().flatMap((plot) => {
      const protocol = typeof profile.record.comparisonGroup === 'string' && profile.record.comparisonGroup.trim()
      if (plot.id !== plotId && !profile.simulated && !protocol) return []
      return plot.measurements.filter((record) => measurementSeriesKey(record) === seriesKey).map((record) => ({
        key: JSON.stringify([plot.id, record.id]), label: `${plot.name} · ${dateLabel(record.testedAt)}`, record,
      }))
    }).sort((a, b) => Date.parse(b.record.testedAt) - Date.parse(a.record.testedAt))
  }

  function fillSamples(candidates) {
    const [a, b] = [firstSelect.value, secondSelect.value]
    for (const [select, value, fallback] of [[firstSelect, a, 0], [secondSelect, b, 1]]) {
      const usable = candidates.some(({ key }) => key === value)
      if (select.options.length !== candidates.length || candidates.some(({ key, label }, index) =>
        select.options[index]?.value !== key || select.options[index]?.text !== label)) {
        select.replaceChildren(...candidates.map(({ key, label }) => new Option(label, key)))
      }
      select.value = usable ? value : candidates[fallback]?.key ?? ''
    }
    return [firstSelect, secondSelect].map((select) => candidates.find(({ key }) => key === select.value))
  }

  function renderSamples(profile, metric) {
    const options = sampleOptions(profile)
    const [a, b] = fillSamples(options)
    query('chart-note').textContent = 'Samples share a source and EC assay. Across-plot comparisons also require a recorded protocol for real samples.'
    if (!a || !b || a.key === b.key) return showEmpty('Choose two distinct, compatible saved samples.')
    showChart({
      type: 'bar',
      data: { labels: ['Sample A', 'Sample B'], datasets: [{ data: [a.record[metric.key], b.record[metric.key]],
        backgroundColor: [colors.forest, colors.sand], borderRadius: 4, maxBarThickness: 86 }] },
      options: chartOptions({ x: axis('', { grid: { display: false } }), y: axis(metric.unit || metric.name, { beginAtZero: true }) },
        ({ parsed }) => `${formatReading(parsed.y)} ${metric.unit}`.trim()),
    })
  }

  function renderSuitability(profile, metric) {
    const range = { ec: profile.salinity.deviation, ph: profile.ph, moisture: profile.moisture, temperature: profile.temperature }[metric.key]
    if (range.status !== 'available') return showEmpty(range.reason)
    const unit = metric.unit
    const minimum = Math.min(range.min, range.value)
    const maximum = Math.max(range.max, range.value)
    const pad = (maximum - minimum) * 0.12 || 0.1
    showChart({
      type: 'line',
      data: { datasets: [
        lineSeries('Reference band', [{ x: range.min, y: 0 }, { x: range.max, y: 0 }], { borderWidth: 13, borderColor: '#9ab8a4' }),
        lineSeries('Latest reading', [{ x: range.value, y: 0 }], { pointRadius: 8, pointHoverRadius: 10, pointBorderColor: '#fff', pointBorderWidth: 2,
          pointBackgroundColor: range.position === 'within' ? colors.forest : colors.sand }),
      ] },
      options: chartOptions({ x: axis(unit || metric.name, { type: 'linear', min: Math.max(metric.key === 'temperature' ? -273.15 : 0, minimum - pad), max: maximum + pad }),
        y: { min: -0.24, max: 0.24, display: false } }, ({ dataset, parsed }) => `${dataset.label} · ${fmt(parsed.x)} ${unit}`.trim()),
    })
    query('chart-note').textContent = `Band ${fmt(range.min)}–${fmt(range.max)} ${unit} · Latest ${fmt(range.value)} ${unit}`.trim()
    if (metric.key === 'temperature') reference(references.temperature)
    if (metric.key === 'ph') reference(profile.crop.phReference)
    if (metric.key === 'moisture') reference(references.water)
    if (metric.key === 'ec') reference(references.yield)
  }

  function renderModel(profile, crop) {
    const ec = Number(input.value)
    const yieldView = view === 'yield'
    const equation = yieldView ? (value) => estimateRelativeYield(value, crop) : estimateOsmoticPotential
    const validPlotEc = supportsExtract(profile)
    const sampleEc = validPlotEc ? profile.record.ec : null
    const maxEc = Math.max(labConfig.maxEc, sampleEc ?? 0)
    const breakpoints = yieldView ? [crop.threshold, crop.threshold + 100 / crop.slope] : []
    const curve = [...new Set([0, maxEc, ...breakpoints.filter((value) => value < maxEc)])]
      .sort((a, b) => a - b).map((value) => ({ x: value, y: equation(value) }))
    const datasets = [lineSeries('Model curve', curve), lineSeries('Adjustable model input', [{ x: ec, y: equation(ec) }], {
      pointRadius: 7, pointHoverRadius: 9, pointBackgroundColor: colors.sand, pointBorderColor: '#fff', pointBorderWidth: 2,
    })]
    if (sampleEc !== null) datasets.push(lineSeries(profile.simulated ? 'Simulated plot sample' : 'Plot extract sample',
      [{ x: sampleEc, y: equation(sampleEc) }], { pointRadius: 7, pointStyle: 'rectRot', pointBackgroundColor: 'transparent', pointBorderColor: colors.forest, pointBorderWidth: 2 }))

    showChart({
      type: 'line', data: { datasets },
      options: chartOptions({ x: axis('Saturated-paste extract EC (dS/m)', { type: 'linear', min: 0, max: maxEc }),
        y: axis(yieldView ? 'Modelled relative yield (%)' : 'Osmotic potential (MPa)', yieldView ? { min: 0, max: 100, ticks: { stepSize: 25 } } : { max: 0 }) },
      ({ dataset, parsed }) => `${dataset.label} · ${fmt(parsed.x)} dS/m → ${fmt(parsed.y)}${yieldView ? '%' : ' MPa'}`),
    })
    query('input-value').textContent = `${fmt(ec)} dS/m`
    if (yieldView) {
      result(`${crop.name} · conditional relative yield`, `${fmt(equation(ec))}%`, 'Yᵣ = clamp(100 − b × max(0, ECe − t), 0, 100)',
        `100 − ${fmt(crop.slope)} × max(0, ${fmt(ec)} − ${fmt(crop.threshold)}) → ${fmt(equation(ec))}%`)
      reference(references.yield)
    } else {
      result('Estimated osmotic potential of the extract', `${fmt(equation(ec))} MPa`, `Ψₛ ≈ −${osmoticCoefficient.toFixed(6)} × ECe`,
        `−${osmoticCoefficient.toFixed(6)} × ${fmt(ec)} ≈ ${fmt(equation(ec))} MPa`)
      reference(references.osmotic)
    }
    query('chart-note').textContent = profile && !validPlotEc ? 'Plot ECe unavailable.' : ''
  }

  function render() {
    const plot = getPlots().find(({ id }) => id === plotId)
    const profile = mode === 'analytics' ? getProfile(plotId) : null
    const metric = metricLabels.find(({ key }) => key === metricSelect.value)
    const crop = mode === 'math' ? getCrop(cropSelect.value) : profile?.crop ?? getCrop(defaultCropId)
    const modelling = view === 'yield' || view === 'osmotic'
    query('title').textContent = mode === 'math' ? 'Maths lab' : 'Analytics'
    query('context').textContent = mode === 'math' ? '' : plot?.name ?? ''
    query('chart-title').textContent = modelling ? (view === 'yield' ? 'Yield response to salinity' : 'Osmotic potential against EC')
      : view === 'samples' ? `${metric.name} across samples` : view === 'suitability' ? `${metric.name} against the reference` : `${metric.name} over time`
    canvas.setAttribute('aria-label', query('chart-title').textContent)
    query('series-label').textContent = modelling ? 'Model curve' : profile ? sourceName(profile) : ''
    query('metric-control').hidden = modelling
    query('first-control').hidden = view !== 'samples'
    query('second-control').hidden = view !== 'samples'
    query('crop-control').hidden = view !== 'yield' || mode !== 'math'
    query('input-control').hidden = !modelling
    query('result').hidden = true
    query('empty').hidden = true
    query('chart-note').textContent = ''
    query('reference').replaceChildren()
    for (const button of buttons) {
      const id = button.dataset.view
      button.hidden = mode === 'math' && !['yield', 'osmotic'].includes(id)
      button.setAttribute('aria-pressed', String(id === view))
    }
    if (modelling) return renderModel(profile, crop)
    if (!profile) return showEmpty('No valid readings have been saved.')
    if (view === 'samples') return renderSamples(profile, metric)
    if (view === 'suitability') return renderSuitability(profile, metric)
    const timeline = profile.series?.metrics[metric.key].timeline ?? []
    if (timeline.length < 2) return showEmpty('A history chart needs at least two saved readings in this series.')
    clearChart()
    query('chart-wrap').hidden = false
    historyChart.draw(timeline, metric.unit)
    query('chart-note').textContent = `${timeline.length} recorded tests · ${formatDate(timeline[0].time)} to ${formatDate(timeline.at(-1).time)}`
  }

  for (const select of [metricSelect, firstSelect, secondSelect, cropSelect]) select.addEventListener('change', render)
  input.addEventListener('input', render)


  return {
    close() { dialog.hidden = true; clearChart() },
    open(id, nextMode = 'analytics') {
      mode = nextMode
      plotId = id
      view = mode === 'math' ? 'yield' : 'history'
      metricSelect.value = 'ec'
      firstSelect.replaceChildren()
      secondSelect.replaceChildren()
      cropSelect.value = mode === 'math' ? defaultCropId : (getPlots().find(({ id }) => id === plotId)?.cropId ?? defaultCropId)
      const profile = mode === 'analytics' ? getProfile(id) : null
      input.value = supportsExtract(profile) ? Math.min(labConfig.maxEc, profile.record.ec) : labConfig.initialEc
      query('scroll').scrollTop = 0
      dialog.hidden = false
      render()
    },
    refresh() {
      if (!dialog.hidden && mode === 'analytics') render()
    },
  }
}
