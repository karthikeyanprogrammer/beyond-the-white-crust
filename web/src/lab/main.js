import { installMeasurementTransfer } from './measurement-transfer.js'
import { mountManagement, unmountManagement, setManagementMode } from './management-lab.js'
import { mountFieldAnalysis, unmountFieldAnalysis, setFieldAnalysisMode } from './field-analysis-lab.js'
import { mountAccumulation, unmountAccumulation, setAccumulationMode } from './accumulation-lab.js'
import { mountSpatialLab, setSpatialMode, unmountSpatialLab } from './spatial-lab.js'
import { mountMeasurementLab, setLaboratoryMode } from './measurement-lab.js'
import { icon } from './icons.js'
import { renderOverview } from './overview.js'
import { renderWorkspace, workspaces } from './workspaces.js'
import './style.css'

const app = document.querySelector('#app')
const demoKey = 'beyond-white-crust:lab:demo'
const navigation = workspaces.slice(1).map(({ id, name, step }, index, stages) => `
  <a href="#${id}" data-workspace="${id}" aria-label="${name}" title="${name}">
    ${icon(id)}<span class="flow-label">${step}</span>
  </a>${index < stages.length - 1 ? '<span class="flow-arrow" aria-hidden="true">' + icon('arrow') + '</span>' : ''}`).join('')

app.innerHTML = `
  <nav class="flow-dock" aria-label="Investigation stages">
    <div class="flow-track">
      ${navigation}
      <button id="nav-toggle" type="button" aria-label="More navigation" aria-controls="workspace-links" aria-expanded="false"><span class="flow-chevron" aria-hidden="true">›</span></button>
      <div class="flow-extra" id="workspace-links" hidden>
        <a href="#overview" data-workspace="overview" aria-label="Overview" title="Overview">${icon('overview')}<span class="flow-label">Overview</span></a>
        <button id="settings-toggle" type="button" aria-label="Settings" title="Settings" aria-controls="workspace-panel" aria-expanded="false">${icon('settings')}<span class="flow-label">Settings</span></button>
      </div>
    </div>
  </nav>
  <div class="utilities" aria-label="Workspace controls">
    <span class="sensor"><span aria-hidden="true"></span>Sensor disconnected</span>
    <div class="mode" role="group" aria-label="Data mode">
      <button id="mode-live" type="button" aria-pressed="true">Live</button>
      <button id="mode-demo" type="button" aria-pressed="false">Demo</button>
    </div>
    <button class="utility-icon" id="fullscreen" type="button" aria-label="Enter fullscreen" title="Enter fullscreen">${icon('fullscreen')}</button>
  </div>
  <main id="workspace"></main>
  <aside class="workspace-panel" id="workspace-panel" aria-labelledby="panel-title" hidden>
    <div><h2 id="panel-title"></h2><button class="utility-icon" id="close-panel" type="button" aria-label="Close panel">${icon('close')}</button></div>
    <p id="panel-description"></p>
    <label class="settings-row" id="settings-row" hidden><input id="settings-wide" type="checkbox"> Keep navigation expanded</label>
    <div id="measurement-transfer" hidden>
      <button type="button" data-export-measurements>Export measurements</button>
      <label>Import measurements <input type="file" accept=".json,application/json" data-import-measurements></label>
      <p role="status" data-transfer-status></p>
    </div>
  </aside>
  <button class="help-button utility-icon" id="help-toggle" type="button" aria-label="Workspace information" aria-controls="workspace-panel" aria-expanded="false" title="Workspace information">${icon('help')}</button>
`

const workspaceRoot = document.querySelector('#workspace')
const dock = document.querySelector('.flow-dock')
const extra = document.querySelector('#workspace-links')
const navToggle = document.querySelector('#nav-toggle')
const settingsToggle = document.querySelector('#settings-toggle')
const helpToggle = document.querySelector('#help-toggle')
const panel = document.querySelector('#workspace-panel')
const settingsRow = document.querySelector('#settings-row')
const settingsWide = document.querySelector('#settings-wide')
const panelTitle = document.querySelector('#panel-title')
const panelDescription = document.querySelector('#panel-description')
const transfer = document.querySelector('#measurement-transfer')
installMeasurementTransfer(transfer)
const closeButton = document.querySelector('#close-panel')
const fullscreenButton = document.querySelector('#fullscreen')
const liveButton = document.querySelector('#mode-live')
const demoButton = document.querySelector('#mode-demo')

let expanded = false
let activeWorkspace
let activePanel
let demo = false
try { demo = localStorage.getItem(demoKey) === 'true' } catch { /* Storage may be unavailable. */ }

function setMode(isDemo) {
  demo = isDemo
  setLaboratoryMode(demo)
  setSpatialMode(demo)
  setAccumulationMode(demo)
  setFieldAnalysisMode(demo)
  setManagementMode(demo)
  liveButton.setAttribute('aria-pressed', String(!demo))
  demoButton.setAttribute('aria-pressed', String(demo))
}

function selectMode(isDemo) {
  setMode(isDemo)
  try { localStorage.setItem(demoKey, String(demo)) } catch { /* Keep the current session usable. */ }
}

function setExpanded(value) {
  expanded = value
  extra.hidden = !value
  dock.classList.toggle('expanded', value)
  navToggle.setAttribute('aria-expanded', String(value))
  navToggle.setAttribute('aria-label', value ? 'Hide overview and settings' : 'More navigation')
  settingsWide.checked = value
}

function setPanel(name, returnFocus = false) {
  const previousPanel = activePanel
  activePanel = name
  panel.hidden = !name
  panel.dataset.panel = name || ''
  helpToggle.setAttribute('aria-expanded', String(name === 'help'))
  settingsToggle.setAttribute('aria-expanded', String(name === 'settings'))
  settingsRow.hidden = name !== 'settings'
  transfer.hidden = name !== 'settings'
  if (name === 'settings') {
    panelTitle.textContent = 'Workspace settings'
    panelDescription.textContent = ''
  } else if (name === 'help') {
    panelTitle.textContent = activeWorkspace.name
    panelDescription.textContent = activeWorkspace.description
  }
  if (name) closeButton.focus()
  if (!name && returnFocus) (previousPanel === 'settings' ? settingsToggle : helpToggle).focus()
}

function route(focus = false) {
  unmountSpatialLab()
  unmountAccumulation()
  unmountFieldAnalysis()
  unmountManagement()
  const hash = location.hash.slice(1)
  const accumulation = hash === 'spatial/accumulation' || hash === 'accumulation'
  const id = accumulation ? 'spatial' : hash === 'validation' ? 'management' : hash === 'measurement/follow-up' ? 'measurement' : hash
  const index = Math.max(0, workspaces.findIndex((workspace) => workspace.id === id))
  activeWorkspace = workspaces[index]
  for (const link of dock.querySelectorAll('[data-workspace]')) {
    if (link.dataset.workspace === activeWorkspace.id) link.setAttribute('aria-current', 'page')
    else link.removeAttribute('aria-current')
  }
  if (activeWorkspace.id === 'measurement') {
    workspaceRoot.innerHTML = '<section class="measurement-workspace page-enter" aria-labelledby="workspace-title"></section>'
    mountMeasurementLab(workspaceRoot.firstElementChild, demo, hash === 'measurement/follow-up')
  } else if (activeWorkspace.id === 'spatial' && !accumulation) {
    workspaceRoot.innerHTML = '<section class="sp-workspace page-enter" aria-labelledby="workspace-title"></section>'
    mountSpatialLab(workspaceRoot.firstElementChild, demo)
  } else if (accumulation) {
    workspaceRoot.innerHTML = '<section class="ac-workspace page-enter" aria-labelledby="workspace-title"></section>'
    mountAccumulation(workspaceRoot.firstElementChild, demo)
  } else if (id === 'analysis') {
    workspaceRoot.innerHTML = '<section class="fa-workspace page-enter" aria-labelledby="workspace-title"></section>'
    mountFieldAnalysis(workspaceRoot.firstElementChild, demo)
  } else if (id === 'management') {
    workspaceRoot.innerHTML = '<section class="fa-workspace page-enter" aria-labelledby="workspace-title"></section>'
    mountManagement(workspaceRoot.firstElementChild, demo)
  } else {
    workspaceRoot.innerHTML = index ? renderWorkspace(activeWorkspace) : renderOverview()
  }
  document.title = index ? `${activeWorkspace.name} | Beyond the White Crust` : 'Beyond the White Crust'
  setPanel(null)
  if (focus) document.querySelector('#workspace-title').focus({ preventScroll: true })
}

navToggle.addEventListener('click', () => setExpanded(!expanded))
settingsWide.addEventListener('change', () => setExpanded(settingsWide.checked))
settingsToggle.addEventListener('click', () => setPanel(activePanel === 'settings' ? null : 'settings'))
helpToggle.addEventListener('click', () => setPanel(activePanel === 'help' ? null : 'help'))
closeButton.addEventListener('click', () => setPanel(null, true))
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return
  if (activePanel) setPanel(null, true)
  else if (expanded) setExpanded(false)
})
liveButton.addEventListener('click', () => selectMode(false))
demoButton.addEventListener('click', () => selectMode(true))
fullscreenButton.disabled = !document.fullscreenEnabled
fullscreenButton.addEventListener('click', async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch {
    fullscreenButton.title = 'Fullscreen unavailable'
  }
})
document.addEventListener('fullscreenchange', () => {
  const fullscreen = Boolean(document.fullscreenElement)
  const label = fullscreen ? 'Exit fullscreen' : 'Enter fullscreen'
  fullscreenButton.innerHTML = icon(fullscreen ? 'restore' : 'fullscreen')
  fullscreenButton.setAttribute('aria-label', label)
  fullscreenButton.title = label
})

window.addEventListener('hashchange', () => route(true))
setMode(demo)
route()

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register(new URL('sw.js', document.baseURI)).catch((error) => {
    console.warn('Offline cache could not be installed.', error)
  })
}
