export const workspaces = [
  { id: 'overview', name: 'Overview', description: 'Follow the investigation from Extract TDS measurements to field management.' },
  { id: 'measurement', name: 'Measurement Laboratory', step: 'Measure', subtitle: 'From electrical signals to reliable measurements.', description: 'Acquire TDS readings, inspect measurement stability, and save representative measurements.', visual: 'TDS signal workspace' },
  { id: 'spatial', name: 'Spatial Modelling', step: 'Map', subtitle: 'Reconstructing a continuous field from discrete observations.', description: 'Sampling locations and the reconstructed field will share this coordinate plane.', visual: 'Field coordinate plane' },
  { id: 'analysis', name: 'Field Analysis', step: 'Analyse', description: 'Use threshold, gradient, transect, distribution and region instruments on the reconstructed field.' },
  { id: 'management', name: 'Field Management', step: 'Manage', description: 'Investigate zones and points, explore treatment mechanisms and plan follow-up measurements.' },
]

function grid(x, y, width, height) {
  return `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="url(#graph-grid)" stroke="none"/>`
}

function label(x, y, value, alignment = 'start') {
  return `<text x="${x}" y="${y}" text-anchor="${alignment}">${value}</text>`
}

function axes(x, y, width, height, horizontal, vertical) {
  const ticks = Array.from({ length: 5 }, (_, index) => {
    const fraction = (index + 1) / 5
    return `M${x + width * fraction} ${y}v5 M${x} ${y - height * fraction}h-5`
  }).join(' ')
  return `${grid(x, y - height, width, height)}
    <path class="axis" d="M${x} ${y - height - 14}V${y}H${x + width + 14} ${ticks}"/>
    ${label(x, y - height - 27, vertical)}${label(x + width, y + 28, horizontal, 'end')}`
}

const diagrams = {
  measurement: () => `<g transform="translate(125 90)" class="diagram-accent">
    <path d="M50 35c0-64 145-34 145 35" stroke-dasharray="5 6"/>
    <rect x="29" y="34" width="42" height="110" rx="11" fill="var(--paper)"/>
    <path d="M34 65h32m-27 69v56m22-56v56M26 190h49"/>
    <rect x="42" y="79" width="16" height="28" rx="4"/></g>
    ${label(175, 319, 'TDS probe', 'middle')}${axes(380, 280, 390, 160, 'Time', 'Extract TDS')}`,
  spatial: () => `${axes(215, 327, 520, 245, 'x', 'y')}
    <rect class="diagram-accent" x="300" y="123" width="342" height="155" rx="2" fill="var(--sage)" fill-opacity=".16"/>
    <path d="M471 123v155m-171-77h342" stroke-dasharray="4 6"/>${label(471, 111, 'Field boundary', 'middle')}`,
  accumulation: () => `<g class="diagram-accent">
    <path d="M105 116h223v165H105z" fill="var(--soil)" fill-opacity=".10"/>
    <path d="M105 160q55 12 111 0t112 0m-223 54q55 12 111 0t112 0"/>
    <path d="M162 84v58m-6-7 6 7 6-7m101-51v58m-6-7 6 7 6-7"/>
    </g>${label(216, 315, 'Soil cross-section', 'middle')}
    ${[385, 547, 709].map((x, i) => `${grid(x, 146, 128, 113)}<path class="axis" d="M${x} 146v113h128"/>${label(x + 64, 285, 'Cycle ' + (i + 1), 'middle')}`).join('')}`,
  evaporation: () => `<g class="diagram-accent">
    <path d="M130 118v139q0 18 19 18h109q19 0 19-18V118M130 118c0-23 147-23 147 0s-147 23-147 0z"/>
    <path d="M132 211q35 13 72 0t71 0v46q0 15-17 15H149q-17 0-17-15z" fill="var(--water)" fill-opacity=".18"/>
    <path d="M176 88c-20-23 21-29 0-53m53 53c-20-23 21-29 0-53" stroke-dasharray="4 5"/>
    </g>${label(204, 310, 'Water volume', 'middle')}${axes(415, 280, 355, 161, 'Water volume', 'Concentration')}`,
  simulation: () => `<g class="diagram-accent">
    <rect x="105" y="95" width="318" height="228" rx="14"/><rect x="477" y="95" width="318" height="228" rx="14"/>
    <path d="M105 137h318m54 0h318m-361 71h32" stroke-dasharray="4 6"/></g>
    ${grid(123, 154, 282, 151)}${grid(495, 154, 282, 151)}
    ${label(127, 122, 'Experiment A')}${label(499, 122, 'Experiment B')}`,
  validation: () => `${axes(210, 306, 550, 190, 'Input', 'Response')}
    <path class="diagram-accent" stroke-dasharray="6 8" opacity=".55" d="M235 273C390 261 469 166 727 134"/>
    <g fill="var(--paper)" stroke-dasharray="2 3"><circle cx="352" cy="241" r="7"/><circle cx="504" cy="180" r="7"/><circle cx="656" cy="151" r="7"/></g>
    ${label(698, 106, 'Prediction guide', 'end')}`,
}

export function renderWorkspace(workspace) {
  return `<section class="scientific page-enter" aria-labelledby="workspace-title">
    <header class="workspace-heading">
      <p class="eyebrow">${workspace.step}</p>
      <h1 id="workspace-title" tabindex="-1">${workspace.name}</h1>
      <p>${workspace.subtitle}</p>
    </header>
    <figure class="workspace-diagram">
      <svg class="blueprint" viewBox="0 0 900 390" role="img" aria-label="${workspace.visual}">
        <defs><pattern id="graph-grid" width="22" height="22" patternUnits="userSpaceOnUse">
          <path d="M22 0H0V22" fill="none" stroke="var(--line)" stroke-width="1"/>
        </pattern></defs>
        ${diagrams[workspace.id]()}
      </svg>
      <figcaption><span></span> Awaiting implementation</figcaption>
    </figure>
  </section>`
}
