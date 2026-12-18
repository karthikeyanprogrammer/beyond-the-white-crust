import { estimateAt } from './spatial-model.js'
function connectedRegions(grid, eligible){
 const unvisited=new Set(grid.cells.filter(eligible).map(c=>c.j*grid.columns+c.i))
 const groups=[]
 while(unvisited.size){
  const first=unvisited.values().next().value
  unvisited.delete(first)
  const group=[grid.cells[first]]
  for(let i=0;i<group.length;i++){
   const {i:x,j:y}=group[i]
   for(const [dx,dy] of [[-1,0],[1,0],[0,-1],[0,1]]){
    if(x+dx<0||x+dx>=grid.columns||y+dy<0||y+dy>=grid.rows)continue
    const index=(y+dy)*grid.columns+x+dx
    if(unvisited.delete(index))group.push(grid.cells[index])
   }
  }
  groups.push(group)
 }
 return groups.sort((a,b)=>b.length-a.length).map(best=>{
 if(!best.length)return null
 const mean=key=>best.reduce((total,c)=>total+c[key],0)/best.length
 const x=mean('x'),y=mean('y')
 const anchor=best.reduce((a,b)=>Math.hypot(a.x-x,a.y-y)<=Math.hypot(b.x-x,b.y-y)?a:b)
 return {anchor,average:mean('tds'),area:best.length*grid.dx*grid.dy,cells:best,min:Math.min(...best.map(c=>c.tds)),max:Math.max(...best.map(c=>c.tds))}
 })
}

export function fieldFindings(grid){
 const sorted=(grid.supported??grid.cells).map(c=>c.tds).sort((a,b)=>a-b)
 const q=p=>sorted[Math.floor((sorted.length-1)*p)]
 const low=q(.1),high=q(.9)
 const coverage=(grid.insideCells??grid.cells).reduce((a,b)=>a.coverage>=b.coverage?a:b)
 const limitedVariation=!sorted.length||high-low<Math.max(10,(high+low)*.0175)
 const lowRegions=limitedVariation?[]:connectedRegions(grid,c=>c.tds!==null&&c.tds<=low)
 const highRegions=limitedVariation?[]:connectedRegions(grid,c=>c.tds!==null&&c.tds>=high)
 return {coverage,limitedVariation,low:lowRegions[0]??null,high:highRegions[0]??null,lowRegions,highRegions}
}

export function localVariation(field,grid,point) {
 if(field.method!=='idw')return null
 const x1=Math.max(0,point.x-grid.dx/2),x2=Math.min(field.width,point.x+grid.dx/2)
 const y1=Math.max(0,point.y-grid.dy/2),y2=Math.min(field.height,point.y+grid.dy/2)
 const at=(x,y)=>estimateAt(grid.sites,x,y,field.method,field.power).tds
 return Math.hypot((at(x2,point.y)-at(x1,point.y))/(x2-x1),(at(point.x,y2)-at(point.x,y1))/(y2-y1))
}
