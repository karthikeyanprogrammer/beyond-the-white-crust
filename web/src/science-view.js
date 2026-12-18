import { textElement } from './display.js'

const chapters = [
  { id: 'salinity', title: 'The problem of soil salinity', intent: 'Where dissolved salts build up around plant roots.',
    caption: 'Planned soil cross-section', layout: 'layers', labels: ['Soil surface', 'Root zone', 'Below the roots'] },
  { id: 'solution', title: 'Our proposed solution', intent: 'Follow a soil reading from sampling to a plot profile.',
    caption: 'Planned workflow', layout: 'flow', labels: ['Soil sample', 'Four readings', 'Plot profile'] },
  { id: 'hardware', title: 'Hardware and measurement methodology', intent: 'See how sampling and calibration affect a reading.',
    caption: 'Planned instrument diagram', layout: 'stack', labels: ['Probe placement', 'Sampling depth', 'Calibration check'] },
  { id: 'mathematics', title: 'Mathematical principles', intent: 'Explore the equations behind change, salinity and crop yield.',
    caption: 'From measurements to a rate', layout: 'formula', labels: ['Rate of change', 'Change in reading', 'Elapsed time'] },
  { id: 'modelling', title: 'Salt accumulation modelling', intent: 'Explore how a future model might represent salt movement.',
    caption: 'Simulation planned', layout: 'simulation', labels: ['Inputs', 'Model', 'Outputs'] },
  { id: 'limitations', title: 'Scientific limitations', intent: 'Show which conditions make readings easier to compare.',
    caption: 'Planned comparison checklist', layout: 'checks', labels: ['Data source', 'Sampling conditions', 'Number of tests'] },
]

const chapterLink = ({ id }) => `#science/${id}`

function drawPreview(visual, chapter) {
  visual.className = `science-visual science-visual-${chapter.layout}`
  if (chapter.layout === 'formula') {
    const [result, numerator, denominator] = chapter.labels
    const fraction = textElement('span', '', 'science-fraction')
    fraction.append(textElement('span', numerator), textElement('span', denominator))
    visual.replaceChildren(textElement('span', result), textElement('span', '='), fraction)
    return
  }

  const blocks = chapter.labels.map((label) => textElement('div', label, 'science-block'))
  visual.replaceChildren(...blocks)
}

export function createScienceView({ onModeChange, returnFocus }) {
  const entry = document.querySelector('#explore-science')
  const profile = document.querySelector('#plot-profile')
  const view = document.querySelector('#science-view')
  const title = document.querySelector('#science-title')
  const heading = document.querySelector('#chapter-title')
  const chapterList = document.querySelector('#science-chapters')
  const intent = document.querySelector('#chapter-intent')
  const caption = document.querySelector('#chapter-caption')
  const visual = document.querySelector('#chapter-visual')
  const previous = document.querySelector('#science-prev')
  const next = document.querySelector('#science-next')
  const lab = document.querySelector('#open-maths-lab')
  let open = false
  let focusOnChange

  const links = chapters.map((chapter, index) => {
    const item = document.createElement('li')
    const link = textElement('a', '', 'science-chapter')
    link.href = chapterLink(chapter)
    const number = textElement('span', String(index + 1).padStart(2, '0'), 'chapter-number')
    number.setAttribute('aria-hidden', 'true')
    link.append(number, chapter.title)
    item.append(link)
    chapterList.append(item)
    return link
  })

  function leave() {
    if (!open) return false
    window.history.pushState(null, '', window.location.pathname + window.location.search)
    sync()
    return true
  }

  function sync() {
    const [route, slug] = window.location.hash.slice(1).split('/')
    const previousMode = open
    open = route === 'science'
    profile.hidden = open
    view.hidden = !open
    if (open) entry.setAttribute('aria-current', 'page')
    else entry.removeAttribute('aria-current')
    if (open !== previousMode) onModeChange()
    if (!open) {
      focusOnChange = undefined
      return
    }

    const index = Math.max(0, chapters.findIndex(({ id }) => id === slug))
    const chapter = chapters[index]
    entry.href = chapterLink(chapter)
    links.forEach((link, position) => {
      if (index === position) link.setAttribute('aria-current', 'page')
      else link.removeAttribute('aria-current')
    })
    if (chapterList.scrollWidth > chapterList.clientWidth) {
      const strip = chapterList.getBoundingClientRect()
      const active = links[index].getBoundingClientRect()
      chapterList.scrollLeft += active.left < strip.left ? active.left - strip.left : Math.max(0, active.right - strip.right)
    }
    heading.textContent = chapter.title
    intent.textContent = chapter.intent
    caption.textContent = chapter.caption
    drawPreview(visual, chapter)
    lab.hidden = chapter.id !== 'mathematics'
    for (const [link, position] of [[previous, index - 1], [next, index + 1]]) {
      const target = chapters[position]
      link.hidden = !target
      if (target) {
        link.href = chapterLink(target)
        link.setAttribute('aria-label', `${position < index ? 'Previous' : 'Next'} chapter · ${target.title}`)
      }
    }
    focusOnChange?.focus()
    focusOnChange = undefined
  }

  entry.addEventListener('click', () => {
    if (open) title.focus()
    else focusOnChange = title
  })
  view.addEventListener('click', (event) => {
    const link = event.target.closest('a[href]')
    if (!link) return
    if (link.matches('[aria-current="page"]')) heading.focus()
    else focusOnChange = heading
  })
  document.querySelector('#science-return').addEventListener('click', () => {
    leave()
    returnFocus()
  })
  window.addEventListener('hashchange', sync)

  return { isOpen: () => open, leave, sync }
}
