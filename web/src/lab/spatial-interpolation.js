const algorithms=(function algorithms(){
const cross=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x)
function triangle(a,b,c){
 const det=2*cross(a,b,c)
 if(Math.abs(det)<1e-10)return null
 const bx=b.x-a.x,by=b.y-a.y,cx=c.x-a.x,cy=c.y-a.y
 const bb=bx*bx+by*by,cc=cx*cx+cy*cy
 const ux=(bb*cy-cc*by)/det,uy=(bx*cc-cx*bb)/det
 return {vertices:[a,b,c],x:a.x+ux,y:a.y+uy,rr:ux*ux+uy*uy}
}
const meshes=new WeakMap()
function triangulate(sites){
 if(meshes.has(sites))return meshes.get(sites)
 if(sites.length<3)return []
 const xs=sites.map(p=>p.x),ys=sites.map(p=>p.y)
 const x=Math.min(...xs),y=Math.min(...ys),d=Math.max(Math.max(...xs)-x,Math.max(...ys)-y,1)
 const outer=[{x:x-20*d,y:y-20*d},{x:x+40*d,y:y-20*d},{x:x-20*d,y:y+40*d}]
 let mesh=[triangle(...outer)]
 const ids=new Map([...outer,...sites].map((p,i)=>[p,i]))
 for(const p of sites){
  const edges=new Map()
  const kept=[]
  for(const t of mesh){
   if((p.x-t.x)**2+(p.y-t.y)**2>t.rr+Math.max(1,t.rr)*1e-10){kept.push(t);continue}
   t.vertices.forEach((a,i)=>{
    const b=t.vertices[(i+1)%3],key=[ids.get(a),ids.get(b)].sort((j,k)=>j-k).join(',')
    if(edges.has(key))edges.delete(key);else edges.set(key,[a,b])
   })
  }
  mesh=[...kept,...[...edges.values()].map(([a,b])=>triangle(a,b,p)).filter(Boolean)]
 }
 const result=mesh.filter(t=>t.vertices.every(p=>!outer.includes(p))).map(t=>t.vertices)
 meshes.set(sites,result)
 return result
}
function triangleWeights(sites,x,y){
 const p={x,y}
 for(const vs of triangulate(sites)){
  const [a,b,c]=vs,area=cross(a,b,c)
  const weights=[cross(p,b,c)/area,cross(a,p,c)/area,cross(a,b,p)/area]
  if(weights.some(w=>w< -1e-9))continue
  return new Map(vs.map((v,i)=>[v,Math.max(0,weights[i])]))
 }
 return null
}
return {triangulate,triangleWeights}
})();
export const {triangulate,triangleWeights}=algorithms;
