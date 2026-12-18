import './style.css'
import './soil-field.css'
import { transportLabels } from './acquisition-config.js'
import { createAnalysisPanel } from './analysis-panel.js'
import { createAnalyticsPanel } from './analytics-panel.js'
import { addDemoHistory, clearDemoHistory, completeDemoTest, isStarterPlot } from './demo-data.js'
import { appendMeasurement, createMeasurement, removeMeasurement } from './measurements.js'
import { renderReport, shouldOpenEvidence } from './plot-report.js'
import { createPlot, loadPlots, storageKey, suggestPlotName, updateSavedPlots } from './plot-store.js'
import { createScienceView } from './science-view.js'
import { createSensorPanel } from './sensor-panel.js'
import { acquireStableReadings, createSerialAcquisition, createSimulatedSource } from './test-acquisition.js'
import { analyzePlotHistory } from './soil-analysis.js'
import { profileSoil } from './science-profile.js'
import { crops } from './soil-science-config.js'
import { createHistoryPanel } from './test-history.js'

const plotList = document.querySelector('#plot-list')
const plotTitle = document.querySelector('#plot-title')
const profileActions = document.querySelector('#profile-actions')
const emptyPanel = document.querySelector('#empty-panel')
const emptyTitle = document.querySelector('#empty-title')
const emptyDescription = document.querySelector('#empty-description')
const storageStatus = document.querySelector('#storage-status')
const addButton = document.querySelector('#add-plot')
const newTest = document.querySelector('#new-test')
const cancelTest = document.querySelector('#cancel-test')
const testPanel = document.querySelector('#test-panel')
const testStatus = document.querySelector('#test-status')
const testTitle = document.querySelector('#test-title')
const testProgress = document.querySelector('#test-progress-message')
const testNotice = document.querySelector('#test-notice')
const reportPanel = document.querySelector('#soil-report')
const plotMenu = document.querySelector('#plot-menu')
const plotMenuToggle = plotMenu.querySelector('summary')
const loadDemo = document.querySelector('#load-demo')
const clearDemo = document.querySelector('#clear-demo')
const demoRemoval = document.querySelector('#demo-removal')

const editor = document.querySelector('#plot-editor')
const editorTitle = document.querySelector('#editor-title')
const nameInput = document.querySelector('#plot-name')
const saveButton = document.querySelector('#save-plot')
const removal = document.querySelector('#plot-removal')
const removalDescription = document.querySelector('#removal-description')

const initial = loadPlots()
let plots = initial.plots
let plotAnalyses = analyzePlots(plots)
let selectedId = plots[0]?.id
let editingId
let removingId
const runningTests = new Map()
const testNotices = new Map()
const hardware = createSerialAcquisition()
const sensorSettings = createSensorPanel({ forget: hardware.forget })

function findPlot(id) {
  return plots.find((plot) => plot.id === id)
}

function analyzePlots(profiles) {
  const asOfTime = Date.now()
  return new Map(profiles.map(({ id, measurements }) => [id, analyzePlotHistory(measurements, { asOfTime })]))
}

function getProfile(id) {
  const plot = findPlot(id)
  const record = plot?.measurements.at(-1)
  if (!record) return null
  const analysis = plotAnalyses.get(id)
  const series = analysis.series.find(({ key }) => key === analysis.activeSeriesKey)
  return profileSoil(record, plot.cropId, series)
}

const analysis = createAnalysisPanel({ getPlots: () => plots, getAnalysis: (id) => plotAnalyses.get(id), getProfile })
const analytics = createAnalyticsPanel({ getPlots: () => plots, getProfile })
const science = createScienceView({ onModeChange: render, returnFocus: focusSelectedPlot })
const plotProfile = document.querySelector('#plot-profile')
const sidebar = document.querySelector('#app-sidebar')
const sidebarToggle = document.querySelector('#sidebar-toggle')

sidebarToggle.addEventListener('click', () => {
  sidebar.hidden = !sidebar.hidden
  document.body.classList.toggle('sidebar-collapsed', sidebar.hidden)
  sidebarToggle.setAttribute('aria-expanded', String(!sidebar.hidden))
  sidebarToggle.setAttribute('aria-label', sidebar.hidden ? 'Show sidebar' : 'Hide sidebar')
  sidebarToggle.textContent = sidebar.hidden ? '›' : '‹'
})

function navigateTo(hash) {
  window.history.pushState(null, '', hash || window.location.pathname + window.location.search)
  science.sync()
  showPage()
}

function showPage() {
  analysis.close()
  analytics.close()
  const [page, id, metric, insight] = location.hash.slice(1).split('/').map((part) => {
    try { return decodeURIComponent(part) } catch { return '' }
  })
  const plot = findPlot(id)
  if (page === 'maths') {
    analytics.open(undefined, 'math')
  } else if (plot?.measurements.length && (page === 'analysis' || page === 'analytics')) {
    selectedId = plot.id
    render()
    if (page === 'analysis') {
      analysis.open(plot.id, { metric: ['ec', 'moisture', 'ph', 'temperature'].includes(metric) ? metric : 'ec', insight })
    } else {
      analytics.open(plot.id)
    }
  }
  const results = document.querySelector('.results-page:not([hidden])')
  plotProfile.hidden = science.isOpen() || Boolean(results)
  if (results) {
    window.scrollTo(0, 0)
    const heading = results.querySelector('h2')
    heading.tabIndex = -1
    heading.focus({ preventScroll: true })
  }
}

window.addEventListener('hashchange', showPage)
document.querySelector('#analysis-back').addEventListener('click', () => { navigateTo(''); focusSelectedPlot() })
document.querySelector('#analytics-back').addEventListener('click', () => {
  const maths = location.hash === '#maths'
  navigateTo(maths ? '#science/mathematics' : '')
  if (maths) document.querySelector('#open-maths-lab').focus()
  else focusSelectedPlot()
})

const history = createHistoryPanel({
  findPlot,
  deleteTest(plotId, recordId) {
    const saved = commit((current) => current.map((plot) => plot.id === plotId ? removeMeasurement(plot, recordId) : plot))
    if (saved) refreshProfile()
    return saved
  },
})

function renderProfile(activePlot) {
  const test = runningTests.get(activePlot?.id)
  const isTesting = Boolean(test)
  const hasReadings = Boolean(activePlot?.measurements.length)
  plotTitle.textContent = activePlot?.name ?? 'My Plots'
  plotTitle.title = activePlot?.name ?? ''
  profileActions.hidden = !activePlot
  newTest.setAttribute('aria-disabled', String(isTesting))
  emptyPanel.hidden = isTesting || hasReadings
  testPanel.hidden = !isTesting
  reportPanel.hidden = isTesting || !hasReadings
  const notice = isTesting ? null : testNotices.get(activePlot?.id)
  testNotice.hidden = !notice
  testNotice.textContent = notice?.message ?? ''
  testNotice.dataset.kind = notice?.kind ?? ''
  if (test) renderTestProgress(test)

  if (!reportPanel.hidden) renderReport(getProfile(activePlot.id), activePlot.cropId)
  if (!emptyPanel.hidden) {
    emptyTitle.textContent = activePlot ? 'No tests yet' : 'No plots yet'
    emptyDescription.textContent = activePlot
      ? 'Run New Test to record the first reading.'
      : 'Choose Add new plot to create a soil condition profile.'
  }
}

function renderTestProgress({ transport, progress }) {
  const { phase, count, required, invalid } = progress
  testTitle.textContent = phase === 'connecting' ? 'Connecting to the sensor…'
    : transport === 'simulated' ? 'Running a simulated test…' : 'Reading the soil sensor…'
  const messages = {
    connecting: `Select the ${transportLabels[transport]} port if prompted.`,
    waiting: 'Waiting for readings.',
    invalid: 'Invalid reading ignored. Waiting for a new stable set.',
    stabilising: `${count}/${required} valid readings · checking stability${invalid ? ` · ${invalid} invalid ignored` : ''}`,
  }
  testProgress.textContent = messages[phase]
}

function setStorageStatus(available, message = 'Browser storage is unavailable. Changes could not be saved.') {
  storageStatus.hidden = available
  storageStatus.textContent = available ? '' : message
}

function commit(update, errorMessage) {
  const saved = updateSavedPlots(plots, update)
  setStorageStatus(saved !== null, errorMessage)
  if (!saved) return false
  plots = saved
  plotAnalyses = analyzePlots(plots)
  return true
}

function refreshProfile() {
  renderProfile(findPlot(selectedId))
  history.refresh()
  analysis.refresh()
  analytics.refresh()
  loadDemo.disabled = !plots.some(isStarterPlot)
  clearDemo.disabled = !plots.some((plot) => plot.measurements.some(({ source }) => source === 'demo'))
}

function render() {
  const items = plots.map((plot) => {
    const item = document.createElement('li')
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'plot-button'
    button.dataset.plotId = plot.id
    button.textContent = plot.name
    button.title = plot.name
    if (plot.id === selectedId && !science.isOpen()) button.setAttribute('aria-current', 'true')
    item.append(button)
    return item
  })
  plotList.replaceChildren(...items)

  refreshProfile()
}

function focusSelectedPlot() {
  const button = plotList.querySelector('[aria-current="true"]') ?? addButton
  button.focus()
}

function updatePlots(update, nextSelectedId) {
  if (!commit(update)) return false
  selectedId = findPlot(nextSelectedId)?.id ?? plots[0]?.id
  if (location.hash) navigateTo('')
  render()
  focusSelectedPlot()
  return true
}

function openEditor(plot) {
  editingId = plot?.id
  editorTitle.textContent = plot ? 'Rename plot' : 'Add new plot'
  saveButton.textContent = plot ? 'Save name' : 'Add plot'
  nameInput.value = plot?.name ?? suggestPlotName(plots)
  nameInput.setCustomValidity('')
  editor.showModal()
  nameInput.select()
}

plotList.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-plot-id]')
  if (!button || (button.dataset.plotId === selectedId && !location.hash)) return
  selectedId = button.dataset.plotId
  if (location.hash) navigateTo('')
  render()
  focusSelectedPlot()
})

addButton.addEventListener('click', () => openEditor())
document.querySelector('#test-history').addEventListener('click', () => {
  if (findPlot(selectedId)) history.open(selectedId)
})

newTest.addEventListener('click', async () => {
  const plot = findPlot(selectedId)
  if (!plot || runningTests.has(plot.id)) return
  const { transport, mode, values, rates } = sensorSettings()
  const controller = new AbortController()
  const test = { controller, transport, progress: { phase: transport === 'simulated' ? 'waiting' : 'connecting' } }
  runningTests.set(plot.id, test)
  testNotices.delete(plot.id)
  renderProfile(plot)
  testStatus.textContent = `Starting ${transportLabels[transport]} test for ${plot.name}.`
  cancelTest.focus()

  try {
    const starter = transport === 'simulated' && mode === 'cycle' ? completeDemoTest(plot) : null
    const source = transport === 'simulated'
      ? createSimulatedSource({ readings: starter ?? values })
      : hardware.source(transport, rates[transport])
    const result = await acquireStableReadings({
      source, signal: controller.signal,
      onProgress(progress) {
        test.progress = progress
        if (selectedId === plot.id && runningTests.get(plot.id) === test) renderTestProgress(test)
      },
    })
    controller.signal.throwIfAborted()
    const { simulated, ecMethod, comparisonGroup } = result.provenance
    const measurement = createMeasurement(result.readings, {
      source: simulated ? 'demo' : 'sensor', ecMethod, comparisonGroup, demoScenario: starter?.demoScenario,
    })
    measurement.acquisition = { transport, samples: result.count, spanMs: Math.round(result.spanMs) }
    let appended = false
    const saved = commit((current) => current.map((entry) => {
      if (entry.id !== plot.id) return entry
      const updated = appendMeasurement(entry, measurement)
      appended = updated !== entry
      return updated
    }), 'The test could not be saved. Try running it again.')
    if (saved && appended) {
      const message = simulated ? 'Simulated test saved.' : 'Sensor test saved.'
      testStatus.textContent = `${message} ${plot.name}.`
    }
  } catch (error) {
    if (!controller.signal.aborted) {
      const message = error instanceof Error ? error.message : 'The test could not be completed. Try again.'
      testNotices.set(plot.id, { kind: 'error', message })
      testStatus.textContent = message
    }
  } finally {
    if (runningTests.get(plot.id) === test) {
      const returnFocus = selectedId === plot.id && document.activeElement === cancelTest
      runningTests.delete(plot.id)
      refreshProfile()
      if (returnFocus) newTest.focus()
    }
  }
})

function cancelRunningTest(id) {
  runningTests.get(id)?.controller.abort()
  runningTests.delete(id)
}

cancelTest.addEventListener('click', () => {
  if (!runningTests.has(selectedId)) return
  cancelRunningTest(selectedId)
  testNotices.set(selectedId, { kind: 'neutral', message: 'Test cancelled. No readings were saved.' })
  refreshProfile()
  testStatus.textContent = 'Test cancelled.'
  newTest.focus()
})

loadDemo.addEventListener('click', () => {
  if (!commit((current) => current.map(addDemoHistory))) return
  science.leave()
  const activePlot = findPlot(selectedId)
  if (activePlot && isStarterPlot(activePlot)) {
    refreshProfile()
  } else {
    selectedId = plots.find(isStarterPlot)?.id ?? selectedId
    render()
    focusSelectedPlot()
  }
  testStatus.textContent = 'Demo history is ready for the starter plots.'
})

clearDemo.addEventListener('click', () => {
  demoRemoval.returnValue = ''
  demoRemoval.showModal()
})

demoRemoval.addEventListener('close', () => {
  if (demoRemoval.returnValue !== 'clear') return
  if (!commit((current) => current.map(clearDemoHistory))) return
  for (const [id, test] of runningTests) {
    if (test.transport === 'simulated') cancelRunningTest(id)
  }
  refreshProfile()
  testStatus.textContent = 'Demo tests cleared.'
  const focusTarget = loadDemo.disabled ? addButton : loadDemo
  focusTarget.focus()
})

reportPanel.addEventListener('click', (event) => {
  const trigger = event.target.closest('button[data-analysis-metric]')
  if (!trigger || !shouldOpenEvidence(trigger, event)) return
  const plot = findPlot(selectedId)
  if (!plot) return
  plotAnalyses.set(plot.id, analyzePlotHistory(plot.measurements, { asOfTime: Date.now() }))
  navigateTo('#analysis/' + [plot.id, trigger.dataset.analysisMetric, trigger.dataset.insight ?? ''].map(encodeURIComponent).join('/'))
})

document.querySelector('#open-analytics').addEventListener('click', () => navigateTo('#analytics/' + encodeURIComponent(selectedId)))
document.querySelector('#open-maths-lab').addEventListener('click', () => navigateTo('#maths'))
document.querySelector('#plot-crop').addEventListener('change', (event) => {
  const id = selectedId
  const cropId = event.target.value
  if (!findPlot(id) || !Object.hasOwn(crops, cropId)) return
  commit((current) => current.map((plot) => plot.id === id ? { ...plot, cropId } : plot))
  refreshProfile()
})

document.addEventListener('pointerdown', (event) => {
  if (plotMenu.open && !plotMenu.contains(event.target)) plotMenu.open = false
})

function closePlotMenu() {
  plotMenu.open = false
  plotMenuToggle.focus()
}

plotMenu.addEventListener('keydown', (event) => {
  if (plotMenu.open && event.key === 'Escape') {
    event.preventDefault()
    closePlotMenu()
  }
})

document.querySelector('#rename-plot').addEventListener('click', () => {
  closePlotMenu()
  openEditor(findPlot(selectedId))
})
document.querySelector('#cancel-edit').addEventListener('click', () => editor.close())

nameInput.addEventListener('input', () => nameInput.setCustomValidity(''))
document.querySelector('#plot-form').addEventListener('submit', (event) => {
  event.preventDefault()
  const name = nameInput.value.trim()
  if (!name) {
    nameInput.setCustomValidity('Enter a plot name.')
    nameInput.reportValidity()
    return
  }

  editor.close()
  if (editingId) {
    const id = editingId
    updatePlots((current) => current.map((plot) => plot.id === id ? { ...plot, name } : plot), id)
  } else {
    const plot = createPlot(name)
    updatePlots((current) => [...current, plot], plot.id)
  }
})

document.querySelector('#delete-plot').addEventListener('click', () => {
  closePlotMenu()
  const plot = findPlot(selectedId)
  if (!plot) return
  removingId = plot.id
  removalDescription.textContent = `“${plot.name}” and its test history will be deleted.`
  removal.showModal()
})
document.querySelector('#cancel-removal').addEventListener('click', () => removal.close())

document.querySelector('#removal-form').addEventListener('submit', (event) => {
  event.preventDefault()
  const id = removingId
  const index = plots.findIndex((plot) => plot.id === id)
  const nextSelectedId = selectedId === id ? (plots[index + 1] ?? plots[index - 1])?.id : selectedId
  removal.close()
  if (updatePlots((current) => current.filter((plot) => plot.id !== id), nextSelectedId)) {
    cancelRunningTest(id)
    testNotices.delete(id)
  }
})

window.addEventListener('storage', (event) => {
  if (event.key !== storageKey || event.newValue === null) return
  const current = loadPlots()
  setStorageStatus(current.available)
  if (!current.available) return
  plots = current.plots
  plotAnalyses = analyzePlots(plots)
  for (const id of runningTests.keys()) {
    if (!findPlot(id)) cancelRunningTest(id)
  }
  selectedId = findPlot(selectedId)?.id ?? plots[0]?.id
  render()
})

window.addEventListener('pagehide', () => {
  if (runningTests.size === 0) return
  for (const id of runningTests.keys()) cancelRunningTest(id)
  refreshProfile()
})

setStorageStatus(initial.available)
science.sync()
render()
showPage()

if (import.meta.env.PROD && window.isSecureContext && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {
    // Local analysis remains available on the open page even if installation is denied.
  })
}
