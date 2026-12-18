import './virtual-field.css'
import {virtualField, createVirtualTest} from './virtual-field-model.js'

export const beds = Object.freeze({x:65,y:54,width:795,height:432})
const ns='http://www.w3.org/2000/svg'
export function aerialField(id, overlay='') {
  const rows=Array.from({length:9},(_,r)=>{
    const y=77+r*48
    return `<path d="M78 ${y}H845" stroke="#68492e" stroke-width="23" opacity=".55"/><path d="M78 ${y-2}H845" stroke="#b08550" stroke-width="16"/>
    ${Array.from({length:20},(_,i)=>`<g transform="translate(${92+i*39} ${y+(i%3-1)*2})"><g class="virtual-crop" style="--wind:${-(i*.24+r*.61)}s"><use href="#${id}-plant"/></g></g>`).join('')}`
  }).join('')
  const grass=Array.from({length:26},(_,i)=>`<path class="virtual-grass" style="--wind:${-i*.42}s" transform="translate(${29+i*35} ${i%2?25:516})" d="M0 7Q-7 0 -3 -7M0 7Q1 -2 5 -8M0 7l8-4"/>`).join('')
  return `<svg class="virtual-aerial" viewBox="0 0 960 540" aria-label="Top-down virtual agricultural field">
  <defs>
    <pattern id="${id}-grain" width="48" height="36" patternUnits="userSpaceOnUse"><path d="m8 8 4-1m24 12 3 1m-19 11 3-2" stroke="#cfad7b" stroke-width="2" opacity=".58"/><circle cx="32" cy="6" r="1.4" fill="#634831"/></pattern>
    <g id="${id}-plant"><ellipse cx="2" cy="3" rx="14" ry="7" fill="#423d26" opacity=".26"/><path d="M0 0Q-17 1-16-8Q-4-12 0 0M0 0Q9-14 15-7Q13 0 0 0M0 0Q11 3 8 10Q2 11 0 0M0 0Q-11 10-15 6Q-13 0 0 0" fill="#668e4a"/><path d="M0 0Q0-12 6-13Q11-6 0 0" fill="#90aa5a"/><circle r="2" fill="#c1c278"/></g>
  </defs>
  <rect width="960" height="540" fill="#bec29a"/>
  <path fill="#a2ae7e" d="M0 0h227L180 38 0 74zm960 487v53H724l66-34z"/>
  <g stroke="#7b925b" fill="none" stroke-width="2.5" stroke-linecap="round">${grass}</g>
  <rect x="49" y="38" width="829" height="464" rx="9" fill="#937454"/>
  <rect x="${beds.x}" y="${beds.y}" width="${beds.width}" height="${beds.height}" fill="#8f6841"/>
  ${rows}
  <rect x="${beds.x}" y="${beds.y}" width="${beds.width}" height="${beds.height}" fill="url(#${id}-grain)"/>
  <g transform="translate(928 0) scale(-1 1)"><path d="M896 33v458q0 18 17 18h41" fill="none" stroke="#7f7859" stroke-width="37"/>
  <path d="M896 33v458q0 18 17 18h41" fill="none" stroke="#709da0" stroke-width="24"/>
  <path class="virtual-water" d="M896 35v454q0 20 19 20h40" fill="none" stroke="#a7ccbf" stroke-width="3" stroke-dasharray="18 23"/>
  <path d="M897 64h-29l-13 9" fill="none" stroke="#455951" stroke-width="12" stroke-linecap="round"/>
  <path d="M895 64h-27l-10 8" fill="none" stroke="#a1ccbe" stroke-width="4" stroke-linecap="round"/></g>
  ${overlay}</svg>`
}

export function createVirtualSampling(root,{cancel,complete}) {
  let samples=[],field,svg,markers,surface,target,preview,observer,submitting=false, suggested=[]
  let keyboard={x:.5,y:.5}
  const $=q=>root.querySelector(q)
  const position=p=>[beds.x+p.x*beds.width,beds.y+p.y*beds.height]
  const label=i=>'ABCDE'[i]
  const motion=()=>!matchMedia('(prefers-reduced-motion: reduce)').matches
  const announce=text=>{$('#virtual-message').textContent=text}
  function previewAt(location) {
    const [x,y]=position(location)
    preview.setAttribute('transform',`translate(${x} ${y}) scale(${1/scale()})`)
    preview.style.visibility='visible'
  }
  const scale=()=>Math.abs(svg.getScreenCTM()?.a)||1
  function alignMarkers() {
    for(const marker of markers.children) {
      const point=samples.find(p=>p.id===marker.dataset.marker)
      if (point) marker.setAttribute('transform',`translate(${position(point).join(' ')}) scale(${1/scale()})`)
    }
    preview.style.visibility='hidden'
  }
  function update() {
    for (const [i,point] of samples.entries()) {
      const marker=markers.querySelector('[data-marker="'+point.id+'"]')
      marker.querySelector('text').textContent=label(i)
      marker.querySelector('title').textContent='Remove sample '+label(i)
      marker.setAttribute('aria-label','Remove sample '+label(i))
    }
    alignMarkers()
    root.querySelectorAll('[data-slot]').forEach((button,i)=>{
      button.disabled=!samples[i]
      button.classList.toggle('filled',!!samples[i])
    })
    $('#virtual-count').textContent=samples.length+' / '+virtualField.maxSamples+' selected'
    $('#virtual-clear').disabled=!samples.length
    $('#virtual-confirm').disabled=!samples.length||submitting
    svg.classList.toggle('at-limit',samples.length>=virtualField.maxSamples)
  }
  function add(p) {
    if (samples.length>=virtualField.maxSamples) {announce('Maximum 5 samples selected.');return}
    if (samples.some(q=>Math.hypot((p.x-q.x)*beds.width,(p.y-q.y)*beds.height)*scale()<39)) {
      announce('Choose a spot a little farther away.')
      target.getAnimations().forEach(a=>a.cancel())
      if(motion()) target.animate([{stroke:'#fffbdb'},{stroke:'#edac67',strokeWidth:4},{stroke:'#fffbdb'}],270)
      return
    }
    const point={...p,id:crypto.randomUUID()}
    samples.push(point)
    const node=document.createElementNS(ns,'g')
    node.dataset.marker=point.id;node.setAttribute('role','button');node.setAttribute('tabindex','0')
    node.innerHTML='<title></title><g class="virtual-pin-pop"><circle class="virtual-pin-ripple" r="17"/><circle class="virtual-pin-body" r="16"/><circle class="virtual-pin-target" r="4" cy="15"/><text y="1"></text></g>'
    markers.append(node)
    announce(samples.length===virtualField.maxSamples?'Maximum 5 samples selected.':'')
    update()
  }
  function remove(node) {
    if (!node||!samples.some(p=>p.id===node.dataset.marker)) return
    samples=samples.filter(p=>p.id!==node.dataset.marker)
    node.removeAttribute('tabindex');node.classList.add('is-removing')
    if(motion()) node.firstElementChild.nextElementSibling.animate([{opacity:1,scale:1},{opacity:0,scale:.65}],150).finished.then(()=>node.remove(),()=>node.remove())
    else node.remove()
    announce('');update()
  }
  function fromEvent(e) {
    const matrix=svg.getScreenCTM()
    if (!matrix) return null
    const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse())
    const point={x:(p.x-beds.x)/beds.width,y:(p.y-beds.y)/beds.height}
    return point.x>=0&&point.x<=1&&point.y>=0&&point.y<=1?point:null
  }
  root.addEventListener('pointermove',e=>{
    if(e.target!==surface) return
    const p=fromEvent(e)
    if(p) previewAt(p)
  })
  root.addEventListener('pointerout',e=>{if(e.target===surface)preview.style.visibility='hidden'})
  root.addEventListener('click',e=>{
    const hint=e.target.closest('[data-suggestion]')
    if(hint){add(suggested[Number(hint.dataset.suggestion)]);return}
    const marker=e.target.closest('[data-marker]')
    if (marker) {remove(marker);return}
    const slot=e.target.closest('[data-slot]')
    if(slot){
      const node=markers.children.namedItem?.(samples[Number(slot.dataset.slot)]?.id)
        ?? markers.querySelector('[data-marker="'+samples[Number(slot.dataset.slot)]?.id+'"]')
      node?.focus()
      return
    }
    if(e.target===surface){const p=fromEvent(e);if(p){keyboard=p;add(p);previewAt(p)}}
    if(e.target.closest('#virtual-back')) cancel()
    if(e.target.closest('#virtual-clear')) {samples=[];markers.replaceChildren();announce('');update()}
    if(e.target.closest('#virtual-confirm')&&!submitting&&samples.length) {
      submitting=true;update()
      try {complete(createVirtualTest(field,samples,()=>crypto.randomUUID(),undefined,{
        cycle:(field.environment?.cycle??0)+$('#virtual-advance').valueAsNumber,
        scenario:$('#virtual-scenario').value,
      }))}
      catch {submitting=false;update();announce('Could not save this test. Please try again.')}
    }
  })
  root.addEventListener('mouseover',e=>{
    const slot=e.target.closest('[data-slot]')
    if(slot&&samples[Number(slot.dataset.slot)]) markers.querySelector('[data-marker="'+samples[Number(slot.dataset.slot)].id+'"]')?.classList.add('is-emphasised')
  })
  root.addEventListener('mouseout',e=>{
    if(e.target.closest('[data-slot]')) markers.querySelectorAll('.is-emphasised').forEach(n=>n.classList.remove('is-emphasised'))
  })
  root.addEventListener('keydown',e=>{
    if(e.key==='Escape'){cancel();return}
    if(e.target.closest('[data-marker]')&&['Enter',' '].includes(e.key)){e.preventDefault();remove(e.target.closest('[data-marker]'));surface.focus();return}
    if(e.target!==surface)return
    const directions={ArrowLeft:[-.025,0],ArrowRight:[.025,0],ArrowUp:[0,-.025],ArrowDown:[0,.025]}
    if(directions[e.key]){
      e.preventDefault()
      const [dx,dy]=directions[e.key], clamp=n=>Math.min(1,Math.max(0,n))
      keyboard={x:clamp(keyboard.x+dx),y:clamp(keyboard.y+dy)};previewAt(keyboard)
    }
    if(['Enter',' '].includes(e.key)){e.preventDefault();add(keyboard);previewAt(keyboard)}
  })
  return {
    open(selected,suggestions=[]) {
      suggested=suggestions
      field=selected;samples=[];submitting=false;keyboard={x:.5,y:.5}
      root.innerHTML=`<header class="virtual-header"><button id="virtual-back" aria-label="Cancel soil test">← <span></span></button>
      <h1 id="virtual-test-title" tabindex="-1">New soil test</h1><span class="chip">Simulation mode</span></header>
      <div class="virtual-workspace"><div class="virtual-intro"><h2>Select sampling locations</h2><p>Choose up to 5 points anywhere in the field.</p></div>
      ${aerialField('sampling',`<rect id="virtual-surface" x="${beds.x}" y="${beds.y}" width="${beds.width}" height="${beds.height}" tabindex="0" role="button" aria-label="Sampling area. Arrow keys move the target. Enter places a sample."/><g id="virtual-preview" visibility="hidden" pointer-events="none"><circle r="13"/><circle r="3"/><path d="M-18 0h6m24 0h6M0-18v6m0 24v6"/></g><g id="virtual-markers"></g>`)}
      <div class="virtual-controls"><div><div class="virtual-progress">${Array.from({length:virtualField.maxSamples},(_,i)=>`<button data-slot="${i}" aria-label="Highlight sample ${label(i)}">${label(i)}</button>`).join('')}<span id="virtual-count"></span></div><p id="virtual-message" role="status"></p></div><div class="virtual-actions"><button id="virtual-clear">↺ Clear points</button><button class="primary" id="virtual-confirm">Confirm &amp; analyse →</button></div></div></div>`
      $('#virtual-back span').textContent=field.name
      const settings=document.createElement('details')
      settings.className='virtual-settings'
      settings.innerHTML='<summary>Virtual conditions</summary><label>Scenario <select id="virtual-scenario"><option value="stable">Stable conditions</option><option value="dry">Dry period</option><option value="managed">Improved water management</option></select></label><label>Additional virtual cycles <input id="virtual-advance" type="number" min="0" max="100" step="1" value="0"></label>'
      $('.virtual-intro').append(settings)
      $('#virtual-scenario').value=field.environment?.scenario??'stable'
      if(suggested.length){
        const toggle=document.createElement('button')
        toggle.type='button';toggle.textContent='Suggested locations';toggle.setAttribute('aria-pressed','false')
        $('.virtual-intro').append(toggle)
        toggle.onclick=()=>{
          const old=$('#virtual-suggestions')
          if(old){old.remove();toggle.setAttribute('aria-pressed','false');return}
          const layer=document.createElementNS(ns,'g')
          layer.id='virtual-suggestions'
          layer.innerHTML=suggested.map((p,i)=>`<g data-suggestion="${i}" transform="translate(${position(p).join(' ')})"><title>${p.reason}</title><circle r="15"/><path d="M-5 0H5M0-5V5"/></g>`).join('')
          markers.before(layer);toggle.setAttribute('aria-pressed','true')
        }
      }
      svg=$('svg');surface=$('#virtual-surface');markers=$('#virtual-markers');preview=$('#virtual-preview');target=preview.querySelector('circle')
      observer=new ResizeObserver(alignMarkers);observer.observe(svg)
      update()
    },
    close(){observer?.disconnect();root.replaceChildren()},
  }
}

