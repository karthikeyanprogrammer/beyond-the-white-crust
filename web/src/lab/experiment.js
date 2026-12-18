export const average = values => values.length ? values.reduce((a,b) => a+b, 0)/values.length : null
export function stats(points) {
  const values = points.map(p => p.tds)
  const mean = average(values)
  const sum = values.reduce((total, tds) => total + tds, 0)
  const ss = values.reduce((total, tds) => total + (tds-mean)**2, 0)
  const variance = values.length > 1 ? ss/(values.length-1) : null
  return { mean, sum, ss, variance, sd: variance === null ? null : Math.sqrt(variance),
    range: values.length ? Math.max(...values)-Math.min(...values) : null,
    slope: fit(points.map(p => ({ c:p.t, tds:p.tds })))?.m ?? null }
}

export function fit(points) {
  if (points.length < 2) return null
  const xs = points.map(p => p.c)
  const ys = points.map(p => p.tds)
  const x = average(xs), y = average(ys)
  const xx = xs.reduce((s,v) => s+(v-x)**2,0)
  if (!xx) return null
  const xy = points.reduce((s,p) => s+(p.c-x)*(p.tds-y),0)
  const m = xy/xx, b = y-m*x
  const errors = points.map(p => p.tds-(m*p.c+b))
  const sse = errors.reduce((s,e) => s+e*e,0)
  const sst = ys.reduce((s,e) => s+(e-y)**2,0)
  return { m,b,xx,xy,sse,sst,r2:sst ? 1-sse/sst:null,
    min:Math.min(...xs),max:Math.max(...xs),se:points.length>2?Math.sqrt(sse/(points.length-2)):null }
}

export const defaults = { count:10, sd:8, range:24, drift:4.8, persistence:3 }
export const scenarios = {
  stable:[460,2.1,5], noisy:[620,2.2,48], slow:[540,12,6], disturbed:[380,2.8,6],
}
export function syntheticSource(scenario, sessionId, seed=86703) {
  const [target,tau,noise] = scenarios[scenario]
  return {
    read(index) {
      const t = (index+1)*.5
      const random = Math.sin((index+seed)*27.173)*13943.883
      const bump = scenario==='disturbed' ? 112*Math.exp(-((t-7)**2)/1.3) : 0
      const bias = scenario==='noisy' ? 27*Math.sin(t*5) : 0
      const tds = Math.max(0,target-155*Math.exp(-t/tau)+noise*(2*(random-Math.floor(random))-1)+bump+bias)
      return { t,tds,quantity:"tds",unit:"ppm",source:'synthetic',sessionId,valid:true,timestamp:new Date().toISOString() }
    },
  }
}

export const storage = {
  read() {
    try {
      const data=JSON.parse(localStorage.getItem('bwc.lab.tds-experiments'))
      if (data?.version===1 && Array.isArray(data.samples)) return {...data,samples:data.samples.filter(s=>s.quantity==="tds"&&s.unit==="ppm"&&Number.isFinite(s.tds))}
    } catch { /* An unavailable store can still be used in memory. */ }
    return {version:1,samples:[],nextSample:1}
  },
  write(data) { localStorage.setItem('bwc.lab.tds-experiments',JSON.stringify(data)) },
}
