const key=(x,y)=>x+','+y

export function boundaryOf(cells) {
  if(!cells.size)throw Error('Draw the field by selecting grid squares.')
  const edges=new Map()
  for(const cell of cells){
    const [x,y]=cell.split(',').map(Number)
    const corners=[[x,y],[x+1,y],[x+1,y+1],[x,y+1]]
    corners.forEach((a,i)=>{
      const b=corners[(i+1)%4],forward=key(...a)+'>'+key(...b),reverse=key(...b)+'>'+key(...a)
      if(!edges.delete(reverse))edges.set(forward,[a,b])
    })
  }
  const next=new Map()
  for(const [a,b] of edges.values()){
    if(next.has(key(...a)))throw Error('Join squares edge-to-edge and avoid corner-only connections.')
    next.set(key(...a),b)
  }
  const [first]=edges.values().next().value
  const loop=[]
  let p=first
  do {
    loop.push(p)
    p=next.get(key(...p))
    if(!p||loop.length>edges.size)throw Error('Draw one connected outline.')
  }while(key(...p)!==key(...first))
  if(loop.length!==edges.size)throw Error('Draw one connected field and fill any holes.')
  const corners=loop.filter((p,i)=>{
    const a=loop[(i+loop.length-1)%loop.length],b=loop[(i+1)%loop.length]
    return (p[0]===a[0])!==(p[0]===b[0])
  })
  return corners.map((a,i)=>({a,b:corners[(i+1)%corners.length]}))
}

function axisCoordinates(edges,lengths,axis) {
  const graph=new Map()
  for(const [i,{a,b}] of edges.entries()){
    const from=a[axis],to=b[axis]
    if(from===to)continue
    const distance=Math.sign(to-from)*lengths[i]
    if(!graph.has(from))graph.set(from,[])
    if(!graph.has(to))graph.set(to,[])
    graph.get(from).push([to,distance])
    graph.get(to).push([from,-distance])
  }
  const keys=[...graph.keys()].sort((a,b)=>a-b)
  const positions=new Map([[keys[0],0]]), pending=[keys[0]]
  for(const node of pending){
    for(const [neighbor,delta] of graph.get(node)){
      const proposed=positions.get(node)+delta
      if(!positions.has(neighbor)){positions.set(neighbor,proposed);pending.push(neighbor)}
      else if(Math.abs(positions.get(neighbor)-proposed)>.0001)throw Error('Side lengths do not close. Check opposing totals and lengths that share a grid line.')
    }
  }
  if(keys.some((k,i)=>i&&positions.get(k)-positions.get(keys[i-1])<.0001))throw Error('These lengths cross or collapse part of the outline.')
  return positions
}

export function dimensionField(edges,lengths) {
  if(edges.length!==lengths.length||lengths.some(v=>!Number.isFinite(v)||v<=0))throw Error('Enter a positive length for every side.')
  const x=axisCoordinates(edges,lengths,0),y=axisCoordinates(edges,lengths,1)
  const boundary=edges.map(({a})=>({x:x.get(a[0]),y:y.get(a[1])}))
  const area=Math.abs(boundary.reduce((sum,a,i)=>{
    const b=boundary[(i+1)%boundary.length]
    return sum+a.x*b.y-b.x*a.y
  },0))/2
  return {boundary,area,width:Math.max(...x.values()),height:Math.max(...y.values())}
}

export function withinField(field,x,y) {
  if(x<0||y<0||x>field.width||y>field.height)return false
  const vertices=field.boundary
  if(!vertices?.length)return true
  let inside=false
  for(const [i,a] of vertices.entries()){
    const b=vertices[(i+1)%vertices.length]
    if(a.x===b.x&&Math.abs(x-a.x)<1e-8&&y>=Math.min(a.y,b.y)&&y<=Math.max(a.y,b.y))return true
    if(a.y===b.y&&Math.abs(y-a.y)<1e-8&&x>=Math.min(a.x,b.x)&&x<=Math.max(a.x,b.x))return true
    if((a.y>y)!==(b.y>y)&&x<a.x+(b.x-a.x)*(y-a.y)/(b.y-a.y))inside=!inside
  }
  return inside
}

export function inferSideLengths(edges, input) {
  return edges.map(({a,b}, index)=>{
    if(Number.isFinite(input[index])) return input[index]
    const axis=a[0]===b[0]?1:0
    const positions=new Map([[a[axis],0]]), queue=[a[axis]]
    for(const from of queue){
      for(const [i,edge] of edges.entries()){
        if(!Number.isFinite(input[i]))continue
        const start=edge.a[axis],end=edge.b[axis]
        if(start===end||from!==start&&from!==end)continue
        const to=from===start?end:start
        const target=positions.get(from)+Math.sign(to-from)*input[i]
        if(!positions.has(to)){positions.set(to,target);queue.push(to)}
        else if(Math.abs(positions.get(to)-target)>.0001)return null
      }
    }
    const distance=positions.get(b[axis])
    return distance!==undefined&&Math.sign(distance)===Math.sign(b[axis]-a[axis])?Math.abs(distance):null
  })
}
