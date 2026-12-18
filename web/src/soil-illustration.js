const leafShapes = [
  [.23, 'M0 0 Q20 -38 67 -32 Q56 -2 0 0Z', 'M0 0 Q22 -13 51 -26'],
  [.37, 'M0 0 Q-46 1 -65 -36 Q-24 -45 0 0Z', 'M0 0 Q-25 -12 -50 -31'],
  [.66, 'M0 0 Q24 -39 54 -27 Q48 -7 0 0Z', 'M0 0 Q20 -14 43 -24'],
  [1, 'M0 0 Q-17 -16 -5 -29 Q8 -23 0 0Z', 'M0 0 Q-3 -11 -5 -22'],
]

function plant(x, y, index) {
  const widths = [1, -.91, 1.09, -.97]
  const heights = [.96, 1.1, 1.04, .99]
  // Evaluate the stem's quadratic Bézier at each leaf attachment point.
  const leaves = leafShapes.map(([t, outline, vein]) => {
    const u = 1 - t
    const stemX = 19 * t * t
    const stemY = u * u - 118 * u * t - 96 * t * t
    return `<g transform="translate(${stemX} ${stemY})"><g class="leaf"><path data-diagram="leaves" d="${outline}"/><path class="veins" d="${vein}"/></g></g>`
  }).join('')
  return `<g transform="translate(${x} ${y}) scale(${widths[index]} ${heights[index]})">
    <path class="roots" data-diagram="roots" d="M0 0 Q-7 52 4 96 M-1 22 Q-17 40 -43 57 M-15 39 L-37 43 M-20 44 L-27 62 M1 37 Q20 54 43 64 M18 53 L34 50 M2 62 Q11 71 23 84 M1 69 Q-12 78 -15 91"/>
    <g class="plant-crown plant-${index}" style="--delay:-${index * 1.73}s">
      <path class="stem" data-diagram="stem" d="M0 1 Q0 -59 19 -96"/>
      <g class="leaves">${leaves}</g>
    </g></g>`
}
const salt = Array.from({length:46}, (_,i)=>`<path class="salt" data-diagram="salt" style="--delay:-${i%11/2}s" transform="translate(${17+(i*79)%1149} ${208+(i*43)%111})" d="m0 -3 3 3 -3 3 -3 -3z"/>`).join('')
export const soilIllustration = (id, equipment = '') => `<svg viewBox="0 0 1180 338" preserveAspectRatio="xMidYMid slice" aria-label="Four plants in a soil cross-section">
 <defs><linearGradient id="${id}-sky" x2="0" y2="1"><stop stop-color="#b9dcda"/><stop offset="1" stop-color="#eff0ce"/></linearGradient><pattern id="${id}-grains" width="61" height="43" patternUnits="userSpaceOnUse"><circle cx="11" cy="8" r="2" fill="#edc9a2" opacity=".22"/><circle cx="43" cy="26" r="3" fill="#4c2f21" opacity=".18"/><circle cx="25" cy="35" r="1.6" fill="#eed1ac" opacity=".3"/></pattern></defs>
 <path fill="url(#${id}-sky)" d="M0 0h1180v224H0z"/><circle class="sun" data-diagram="sun" cx="1000" cy="54" r="30"/>
 <g class="clouds" fill="#fbfdf1" opacity=".64"><path d="M307 67q4-18 19-8q10-29 28-8q17-3 22 16z"/><path d="M504 48q7-22 20-9q12-26 28 1q18-2 21 8z"/><path d="M1073 87q6-22 22-11q14-28 29 0q16-7 23 11z"/></g>
 <path fill="#92b080" d="M0 169Q80 120 182 159T377 152T573 153T786 150T979 154T1180 144V220H0Z"/>
 <path class="soil-deep" data-diagram="drainage" d="M0 286Q376 259 553 279Q730 299 880 285Q1030 271 1180 282V338H0Z"/><path class="soil-mid" data-diagram="soil" d="M0 185Q110 197 220 184T442 186T664 183T886 187T1180 184V282Q1030 271 880 285T553 279T0 286Z"/>
 <path fill="#d9ac82" data-diagram="crust" d="M0 184Q110 196 220 183T442 185T664 182T886 186T1180 183V197Q1040 201 886 199T664 196T442 199T220 197T0 198Z"/>
 <path fill="url(#${id}-grains)" pointer-events="none" d="M0 197H1180V338H0Z"/><g class="salt-layer">${salt}<path class="crust-mark" data-diagram="crust" d="m252 190 15-4 17 3 13-5 19 3m31 3 9-4 17 3m516-1 11-4 21 3"/></g>
 <g class="wind" pointer-events="none" fill="none" stroke="#fffef3" stroke-width="3" stroke-linecap="round"><path d="M249 92q32 0 54-13m-44 23q43 6 75-11M800 94q35 0 67-15m-47 27q45 1 72-13"/></g>
 ${[176,451,719,1015].map((x,i)=>plant(x,[189,190,187,190][i],i)).join('')}
 ${equipment}
 </svg>`
