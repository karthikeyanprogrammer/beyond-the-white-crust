import { Chart, LineController, LineElement, LinearScale, PointElement, Tooltip } from 'chart.js'
import { formatDate, formatReading, formatTime } from './display.js'

Chart.register(LineController, LineElement, LinearScale, PointElement, Tooltip)

const shortDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' })
const clockTime = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: 'numeric', second: 'numeric' })

export function createMeasurementChart(canvas) {
  let chart

  function clear() {
    chart?.destroy()
    chart = undefined
  }

  function draw(timeline, unit) {
    if (timeline.length < 2) {
      clear()
      return
    }

    const start = timeline[0].time
    const end = timeline.at(-1).time
    const formatTick = end - start < 3_600_000 ? clockTime : end - start < 86_400_000 ? null : shortDate
    const data = timeline.map(({ time, value }) => ({ x: time, y: value }))
    const x = {
      type: 'linear',
      min: start, max: end,
      grid: { display: false },
      ticks: { maxTicksLimit: 4, maxRotation: 0, callback: (value) => formatTick?.format(value) ?? formatTime(value) },
    }
    if (chart) {
      chart.data.datasets[0].data = data
      chart.data.datasets[0].unit = unit
      chart.options.scales.x = x
      chart.update('none')
      return
    }

    chart = new Chart(canvas, {
      type: 'line',
      data: { datasets: [{
        data, unit, borderColor: '#28735c', borderWidth: 2, pointBackgroundColor: '#28735c',
        pointBorderColor: '#fcfdf9', pointBorderWidth: 1, pointRadius: 3, pointHoverRadius: 5,
      }] },
      options: {
        responsive: true, maintainAspectRatio: false, animation: false, parsing: false, normalized: true,
        interaction: { mode: 'nearest', intersect: false },
        layout: { padding: { top: 5, right: 8, left: 2 } },
        scales: { x, y: { grid: { color: '#dfe8e0' }, border: { display: false }, ticks: { maxTicksLimit: 5 } } },
        plugins: { tooltip: { callbacks: {
          title: ([point]) => `${formatDate(point.parsed.x)} · ${clockTime.format(point.parsed.x)}`,
          label: ({ parsed, dataset }) => `${formatReading(parsed.y)}${dataset.unit ? ` ${dataset.unit}` : ''}`,
        } } },
      },
    })
  }

  return { clear, draw }
}
