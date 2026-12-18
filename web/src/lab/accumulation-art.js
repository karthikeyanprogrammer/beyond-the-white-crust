import { fieldIllustration } from './overview.js'

export function soilArt() {
  return fieldIllustration({
    viewBox: '132 58 459 394',
    particles: '<g data-ac-particles></g>',
    overlay: `
      <g fill="none" stroke="#ddbd87" stroke-width="1.4" opacity=".8" clip-path="url(#soil-faces)">
        <path d="M213 229q-12 18-10 42m10-42q9 21 4 48m-4-48q2 20 16 31M280 258q-11 21-7 40m7-40q12 17 14 46M340 287q-10 18-7 38m7-38q12 18 11 42M465 268q-5 16-4 44m4-44q13 13 12 33"/>
      </g>
      <path d="M394 413l48 12 46-26v-13" fill="none" stroke="#43685e" stroke-width="8" stroke-linejoin="round"/>
      <path d="M394 413l48 12 46-26v-13" fill="none" stroke="#6fb4ae" stroke-width="2.5"/>
      <path d="M325 83h-18v-5h-32" fill="none" stroke="#488199" stroke-width="3" stroke-linecap="round"/>
      <path d="M325 89q-6 7 0 10q6-3 0-10" fill="#218ac5"/>
      <g data-ac-stream></g>
      <g class="ac-hotspots">
        <path tabindex="0" role="button" data-hot="input" aria-label="Edit irrigation salt input" d="M268 65h106v49H268Z"/>
        <path tabindex="0" role="button" data-hot="roots" aria-label="Inspect root zone" d="M149 204 394 309 566 209v27L394 341 149 231Z"/>
        <path tabindex="0" role="button" data-hot="mass" aria-label="Inspect existing salt" d="M149 231 394 341 566 236v33L394 373 149 263Z"/>
        <path tabindex="0" role="button" data-hot="result" aria-label="Inspect retained salt" d="M149 263 394 373 566 269v58L394 424 149 322Z"/>
        <path tabindex="0" role="button" data-hot="drain" aria-label="Edit drainage removal" d="M386 420l54 18 62-34v-23l-19-1-4 15-38 21-47-12Z"/>
      </g>`
  })
}

export const particles = Array.from({ length: 88 }, (_, i) => {
  const x = 156 + ((i * 149) % 397)
  const surface = x <= 394 ? 204 + (x - 148.64) * .428 : 309 - (x - 394) * .581
  return { x, y: surface + 25 + ((i * 43) % 86), r: 1.4 + (i % 4) * .42 }
})

export function waterArt(progress, removal, input) {
  if (progress <= 0 || progress >= .86) return ''
  const draining = progress >= .49
  const p = draining ? (progress - .49) / .37 : progress / .49
  const count = draining && !removal ? 0 : 18
  return Array.from({ length: count }, (_, i) => {
    const t = (p * 1.8 + i * .113) % 1
    const x = draining ? 488 + (i % 5 - 2) * t * 5 : 324 + (i % 9 - 4) * t * 18
    const y = draining ? 399 + t * 52 : 91 + t * (progress < .21 ? 130 : 242)
    const salt = i % 3 === 0 && (draining ? removal : input)
    return `<circle cx="${x}" cy="${y}" r="${salt ? 3 : 2.5}" fill="${salt ? '#ffdc86' : draining ? '#278f89' : '#188ed0'}" opacity="${.95 - t * .48}"/>`
  }).join('')
}
