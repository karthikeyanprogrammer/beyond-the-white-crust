export function zoneIndex(value, bounds) {
  return value <= bounds[0] ? 0 : value <= bounds[1] ? 1 : 2
}

export function zoneAreas(tiles, bounds) {
  const areas=[0,0,0]
  for(const t of tiles) if(Number.isFinite(t.tds)) areas[zoneIndex(t.tds,bounds)]+=t.area
  return areas
}

export function patchGeometry(patch) {
  const edges=new Map()
  let x=0,y=0,index=0,max=-Infinity
  for(const t of patch.tiles){
    x+=t.x*t.area;y+=t.y*t.area;index+=t.tds*t.area;max=Math.max(max,t.tds)
    const sides=[[[t.x0,t.y0],[t.x1,t.y0]],[[t.x0,t.y1],[t.x1,t.y1]],[[t.x0,t.y0],[t.x0,t.y1]],[[t.x1,t.y0],[t.x1,t.y1]]]
    for(const side of sides){
      const key=side.join(';')
      if(edges.has(key))edges.delete(key);else edges.set(key,side)
    }
  }
  const boundary=[...edges.values()]
  const perimeter=boundary.reduce((p,[[x0,y0],[x1,y1]])=>p+Math.hypot(x1-x0,y1-y0),0)
  const area=patch.area
  return {...patch,boundary,perimeter,centroid:{x:x/area,y:y/area},mean:index/area,max,compactness:perimeter?4*Math.PI*area/perimeter**2:null}
}

export function contributionCurve(tiles) {
  const sorted=tiles.filter(t=>Number.isFinite(t.tds)).sort((a,b)=>b.tds-a.tds)
  const totalArea=sorted.reduce((s,t)=>s+t.area,0)
  const totalIndex=sorted.reduce((s,t)=>s+t.area*t.tds,0)
  let area=0,index=0
  const curve=sorted.map(tile=>{
    area+=tile.area;index+=tile.area*tile.tds
    return {area:area/totalArea,index:totalIndex?index/totalIndex:null,tile}
  })
  return {totalArea,totalIndex,curve}
}
