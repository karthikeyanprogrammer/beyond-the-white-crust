const point = (x, y) => [320 + x * 2.46 - y * 2.04, 104 + x * 1.05 + y * 1.19]
const line = (a, b) => `M${a}L${b}`

function surfaceRows() {
  return Array.from({ length: 7 }, (_, index) => {
    const depth = 10 + index * 10.7
    const start = point(0, depth)
    const middle = point(46, depth)
    const end = point(100, depth)
    return `<path d="M${start} Q${middle[0]} ${middle[1] + 7} ${end}"/>`
  }).join('')
}

function plants() {
  const positions = [[25, 18, .82], [48, 18, 1], [72, 18, .86], [29, 38, 1.1],
    [52, 38, 1.14], [77, 38, 1], [20, 59, .89], [43, 59, 1.2], [67, 59, 1.03], [89, 59, .78]]
  return positions.sort((a, b) => point(a[0], a[1])[1] - point(b[0], b[1])[1]).map(([x, y, scale], index) =>
    `<g transform="translate(${point(x, y)}) scale(${scale})">
      <ellipse rx="9" ry="3" fill="#32462d" opacity=".22"/>
      <g class="plant" style="--delay:${index * -.62}s"><use href="#plant-shape"/></g>
    </g>`).join('')
}

function saltParticles() {
  return Array.from({ length: 44 }, (_, index) => {
    const left = index < 19
    const ratio = ((index * 47 + 13) % 101) / 101
    const x = left ? 156 + ratio * 161 : 324 + ratio * 238
    const edge = left ? 200 + ratio * 81 : 293 - ratio * 83
    const y = edge + 24 + (index * 31 % 74)
    const size = 1.4 + index % 4 * .48
    return `<g transform="translate(${x},${y})"><path class="salt-particle" style="--delay:${index * -.47}s" d="M0 -${size}L${size} 0 0 ${size} -${size} 0Z" opacity="${.46 + index % 4 * .13}"/></g>`
  }).join('')
}

export function fieldIllustration({ viewBox = '14 56 652 393', particles = null, overlay = '' } = {}) {
  return `<svg class="field-art" viewBox="${viewBox}" role="group" aria-labelledby="field-art-title field-art-desc">
    <title id="field-art-title">Isometric agricultural soil cutaway</title>
    <desc id="field-art-desc">Plants on a cultivated surface above several soil layers with illustrative salt crystals and coordinate guides.</desc>
    <defs>
      <pattern id="soil-specks" width="31" height="28" patternUnits="userSpaceOnUse">
        <path d="M2 10h3m13 5h2m6 10h3M12 23h1" stroke="#f0cba3" stroke-width=".9" opacity=".27"/>
        <circle cx="10" cy="7" r=".9" fill="#422c25" opacity=".45"/><circle cx="26" cy="12" r="1" fill="#422c25" opacity=".27"/>
      </pattern>
      <clipPath id="soil-faces"><path d="M148.64 203.96 394 308.96 566 209 566 335 394 435 148.64 330Z"/></clipPath>
      <g id="plant-shape">
        <path d="M0 1q2-16-3-39" fill="none" stroke="#29452e" stroke-width="1.5"/>
        <path d="M-2-18q-12 0-19-14 15 0 19 14zM0-23q7-12 20-12Q14-22 0-23zM-3-32q-10-4-11-16 10 3 11 16zM-3-36q1-11 10-17Q9-40-3-36z" fill="#416342" stroke="#365438" stroke-width=".55"/>
        <path d="M0-12q5-7 13-7-4 7-13 7z" fill="#698652"/>
      </g>
    </defs>
    <g class="coordinate-grid" fill="none" stroke="#a9b5a3" stroke-width=".9">
      ${Array.from({ length: 9 }, (_, i) => {
        const offset = i * 18
        return `<path d="${line(point(-23 + offset, -17), point(-23 + offset, 111))} ${line(point(-23, -17 + offset), point(128, -17 + offset))}"/>`
      }).join('')}
      <path d="M93 188 316 452 619 279M93 188v-107m-4 9 4-9 4 9" stroke="#7b9078" stroke-dasharray="3 5"/>
    </g>
    <g class="field-labels"><text x="79" y="77">z</text><text x="639" y="234">x</text><text x="46" y="257">y</text></g>
    <path d="M148.64 204 394 309 566 209v126L394 435 148.64 330Z" fill="#71513e"/>
    <g clip-path="url(#soil-faces)">
      <path d="M145 231Q248 259 394 346L566 237V200H145Z" fill="#a47d59"/>
      <path d="M145 278Q246 302 394 388L566 283V232L394 343Q246 262 145 231Z" fill="#926a4d"/>
      <path d="M145 311Q250 349 394 413L566 314v-32L394 388Q255 304 145 278Z" fill="#805c46"/>
      <path d="M394 306 566 205v137L394 444Z" fill="#312715" opacity=".18"/>
      <rect x="143" y="202" width="426" height="234" fill="url(#soil-specks)"/>
      <path d="M148 231Q246 262 394 343L566 237M148 278Q250 306 394 388L566 283M148 311Q255 350 394 413L566 314" fill="none" stroke="#edc6a4" opacity=".23"/>
      <g fill="#f6e2b3">${particles ?? saltParticles()}</g>
      <g class="soil-layer-targets">
        <path class="soil-layer" tabindex="0" aria-label="Topsoil" d="M148.64 204 394 309 566 209V237L394 343Q246 262 148.64 231Z"/>
        <path class="soil-layer" tabindex="0" aria-label="Subsoil" d="M148.64 231Q246 262 394 343L566 237V283L394 388Q250 306 148.64 278Z"/>
        <path class="soil-layer" tabindex="0" aria-label="Lower soil layer" d="M148.64 278Q250 306 394 388L566 283V314L394 413Q255 350 148.64 311Z"/>
        <path class="soil-layer" tabindex="0" aria-label="Deep soil layer" d="M148.64 311Q255 350 394 413L566 314V335L394 435 148.64 330Z"/>
      </g>
    </g>
    <path d="M320 104 566 209 394.64 308.96 148.64 203.96Z" fill="#95a175" stroke="#677451" stroke-width="1.3"/>
    <path d="M320 104 566 209 394.64 308.96 148.64 203.96Z" fill="url(#soil-specks)" opacity=".65"/>
    <g class="furrows" fill="none" stroke="#536444" stroke-width="2.4" opacity=".53">${surfaceRows()}</g>
    <path d="M148.64 204 394 309 566 209M394 309v126" fill="none" stroke="#5e5439" stroke-width="1.3"/>
    ${plants()}
    ${overlay}
    <g class="field-leaders" fill="none" stroke="#798779" stroke-width="1">
      <path d="M119 348h-34l-27 24H21M511 331h40l35 25h65"/>
      <circle cx="119" cy="348" r="3"/><circle cx="511" cy="331" r="3"/>
    </g>
    <g class="field-labels"><text x="21" y="393">SOIL PROFILE</text><text x="651" y="379" text-anchor="end">SALT CRYSTALS</text></g>
    <path d="M119 348l28-19" fill="none" stroke="#798779" stroke-dasharray="2 4"/>
  </svg>`
}

export function renderOverview() {
  return `<section class="overview page-enter" aria-labelledby="workspace-title">

    <div class="overview-body">
      <div class="overview-copy">
        <p class="eyebrow overview-id">Overview</p>
        <h1 id="workspace-title" tabindex="-1">Beyond the<br><em>White Crust</em></h1>
        <p>Unveiling the Mathematics Behind<br class="desktop-break"> Salt Accumulation in Soil</p>
        <p class="overview-quantity">Soil-water extract TDS · parts per million</p>
      </div>
      <figure class="field-figure">
        ${fieldIllustration()}
      </figure>
    </div>
  </section>`
}
