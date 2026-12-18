import { formatDate, formatReading, formatTime, textElement } from './display.js'
import { metricLabels, sourceLabels } from './measurements.js'

export function createHistoryPanel({ findPlot, deleteTest }) {
  const dialog = document.querySelector('#history-panel')
  const plotName = document.querySelector('#history-plot')
  const count = document.querySelector('#history-count')
  const created = document.querySelector('#history-created')
  const lastTested = document.querySelector('#history-last-tested')
  const filter = document.querySelector('#history-source')
  const empty = document.querySelector('#history-empty')
  const table = document.querySelector('#history-table-wrap')
  const rows = document.querySelector('#history-records')
  const status = document.querySelector('#history-status')
  const confirmation = document.querySelector('#test-removal')
  const description = document.querySelector('#test-removal-description')
  let plotId
  let pendingTestId

  function recordRow(record) {
    const date = formatDate(record.testedAt)
    const time = formatTime(record.testedAt)
    const row = document.createElement('tr')
    row.append(textElement('td', date), textElement('td', time))
    for (const { key } of metricLabels) row.append(textElement('td', formatReading(record[key]), 'history-reading'))
    const source = document.createElement('td')
    source.append(textElement('span', sourceLabels[record.source], `history-source history-source-${record.source}`))
    const actions = document.createElement('td')
    const button = textElement('button', 'Delete', 'button button-plain history-delete')
    button.type = 'button'
    button.dataset.testId = record.id
    button.setAttribute('aria-label', `Delete ${sourceLabels[record.source]} test from ${date} at ${time}`)
    actions.append(button)
    row.append(source, actions)
    return row
  }

  function refresh() {
    const plot = findPlot(plotId)
    if (!plot) {
      if (dialog.open) dialog.close()
      return
    }

    const focusedId = document.activeElement?.dataset.testId
    const scrollTop = table.scrollTop
    plotName.textContent = plot.name
    count.textContent = plot.measurements.length
    created.textContent = formatDate(plot.createdAt)
    lastTested.textContent = plot.lastTestedAt ? `${formatDate(plot.lastTestedAt)} · ${formatTime(plot.lastTestedAt)}` : '–'
    const source = filter.value
    const records = plot.measurements.filter((record) => source === 'all' || source === record.source).reverse()
    table.hidden = records.length === 0
    empty.hidden = records.length > 0
    empty.textContent = source === 'all' ? 'No completed tests yet.' : `No ${sourceLabels[source].toLowerCase()} tests yet.`
    const recordRows = records.map(recordRow)
    rows.replaceChildren(...recordRows)
    table.scrollTop = scrollTop
    if (focusedId) {
      const button = recordRows.map((row) => row.querySelector('button')).find((item) => item.dataset.testId === focusedId)
      const focusTarget = button ?? filter
      focusTarget.focus({ preventScroll: true })
    }
  }

  filter.addEventListener('change', () => {
    table.scrollTop = 0
    refresh()
  })

  rows.addEventListener('click', (event) => {
    const testId = event.target.closest('button[data-test-id]')?.dataset.testId
    const record = findPlot(plotId)?.measurements.find(({ id }) => id === testId)
    if (!record) return
    pendingTestId = record.id
    description.textContent = `Delete the ${sourceLabels[record.source].toLowerCase()} test from ${formatDate(record.testedAt)} at ${formatTime(record.testedAt)}?`
    confirmation.returnValue = ''
    confirmation.showModal()
  })

  confirmation.addEventListener('close', () => {
    const recordId = pendingTestId
    pendingTestId = undefined
    if (confirmation.returnValue !== 'delete' || !recordId) return
    const saved = deleteTest(plotId, recordId)
    status.textContent = saved ? 'Test deleted.' : 'The test could not be deleted from browser storage.'
  })

  return {
    open(id) {
      plotId = id
      filter.value = 'all'
      status.textContent = ''
      table.scrollTop = 0
      refresh()
      dialog.showModal()
    },
    refresh() {
      if (dialog.open) refresh()
    },
  }
}
