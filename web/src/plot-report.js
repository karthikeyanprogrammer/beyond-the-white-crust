import { formatReading, textElement } from './display.js'
import { metricLabels } from './measurements.js'
import { crops, defaultCropId } from './soil-science-config.js'

const cropSelect = document.querySelector('#plot-crop')
const comparisonNote = document.querySelector('#comparison-note')
const metricsList = document.querySelector('#soil-metrics')
const insightsList = document.querySelector('#field-insights')
const nextStep = document.querySelector('#report-action')

for (const [id, crop] of Object.entries(crops)) cropSelect.add(new Option(crop.name, id))

let activePreview

function showPreview(button) {
  if (activePreview === button) return
  activePreview?.setAttribute('aria-expanded', 'false')
  activePreview?.removeAttribute('aria-describedby')
  activePreview?.querySelector('.field-insight-preview').setAttribute('aria-hidden', 'true')
  activePreview = button
  if (!button) return
  const preview = button.querySelector('.field-insight-preview')
  button.setAttribute('aria-expanded', 'true')
  button.setAttribute('aria-describedby', preview.id)
  preview.setAttribute('aria-hidden', 'false')
}

document.addEventListener('pointerdown', (event) => {
  if (activePreview && !activePreview.contains(event.target)) showPreview()
})

document.addEventListener('keydown', (event) => {
  if (activePreview && event.key === 'Escape') showPreview()
})

export function shouldOpenEvidence(button, event) {
  if (!button.matches('.field-insight')) return true
  const touch = event.pointerType === 'touch' || (event.detail > 0 && matchMedia('(hover: none) and (pointer: coarse)').matches)
  if (touch && activePreview !== button) {
    showPreview(button)
    return false
  }
  showPreview()
  return true
}

function trendIndicator(change, unit) {
  const rounded = Number(change.toFixed(6))
  const direction = Math.sign(rounded)
  const amount = formatReading(Math.abs(rounded))
  const shortUnit = unit === 'percentage points' ? ' pp' : ''
  const label = direction === 0 ? '→ Steady' : `${direction > 0 ? '↑ +' : '↓ −'}${amount}${shortUnit}`
  const trend = textElement('span', label, 'metric-change')
  trend.title = direction === 0 ? 'No change from the previous test'
    : `${direction > 0 ? 'Up' : 'Down'} ${amount}${unit ? ` ${unit}` : ''} from the previous test`
  return trend
}

function metricItem({ key, name, unit, icon, changeUnit = unit }, profile) {
  const item = document.createElement('li')
  const button = textElement('button', '', 'metric-card')
  button.type = 'button'
  button.dataset.analysisMetric = key
  const label = textElement('span', '', 'metric-label')
  const mark = textElement('span', '', `metric-icon metric-icon-${icon}`)
  mark.setAttribute('aria-hidden', 'true')
  const arrow = textElement('span', '↗', 'metric-arrow')
  arrow.setAttribute('aria-hidden', 'true')
  const measurementName = key === 'ec' && ['simulated-extract', 'extract-25'].includes(profile.assay) ? 'Extract EC (ECe)' : name
  label.append(mark, measurementName, arrow)
  const reading = textElement('span', formatReading(profile.record[key]), 'metric-reading')
  if (unit) reading.append(' ', textElement('span', unit, 'metric-unit'))
  button.append(label, reading)
  const change = profile.series?.metrics[key].changes.previous
  if (change?.status === 'available') button.append(trendIndicator(change.absoluteChange, changeUnit))
  item.append(button)
  return item
}

function insightButton(insight, index) {
  const button = textElement('button', '', 'field-insight')
  button.type = 'button'
  button.dataset.insight = insight.id
  button.dataset.analysisMetric = insight.metric
  button.dataset.tone = insight.tone
  button.dataset.side = index % 2 === 0 ? 'left' : 'right'
  button.setAttribute('aria-label', insight.category)
  button.setAttribute('aria-expanded', 'false')
  const topic = textElement('span', insight.category, 'field-insight-topic')
  const preview = textElement('span', '', 'field-insight-preview')
  preview.id = `field-preview-${insight.id}`
  preview.setAttribute('aria-hidden', 'true')
  button.setAttribute('aria-controls', preview.id)
  preview.append(textElement('strong', insight.title), textElement('span', insight.summary, 'field-insight-summary'),
    textElement('span', 'Open analysis ↗', 'field-insight-action'))
  button.append(topic, preview)
  button.addEventListener('pointerenter', (event) => {
    if (event.pointerType === 'mouse' || (event.pointerType === 'pen' && event.buttons === 0)) showPreview(button)
  })
  button.addEventListener('pointerleave', (event) => {
    if (event.pointerType !== 'touch' && activePreview === button && !button.matches(':focus-visible')) showPreview()
  })
  button.addEventListener('focus', () => {
    if (button.matches(':focus-visible')) showPreview(button)
  })
  button.addEventListener('blur', () => {
    if (activePreview === button) showPreview()
  })
  return button
}

export function renderReport(profile, cropId) {
  cropSelect.value = Object.hasOwn(crops, cropId) ? cropId : defaultCropId
  showPreview()
  insightsList.replaceChildren(...profile.insights.map(insightButton))
  metricsList.replaceChildren(...metricLabels.map((metric) => metricItem(metric, profile)))
  comparisonNote.hidden = !profile.series || !Object.values(profile.series.metrics).some(({ changes }) => changes.previous.status === 'available')
  nextStep.textContent = (profile.insights.find(({ tone }) => tone === 'caution') ?? profile.insights.find(({ tone }) => tone === 'positive'))?.title ?? 'Readings recorded.'
}
