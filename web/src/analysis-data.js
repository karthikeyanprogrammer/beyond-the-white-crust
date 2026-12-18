import {comparablePoints, previousSurveyChange} from './survey-model.js'
import {virtualTransect,validLocation} from './virtual-field-model.js'
import {demoTimeline,soilIntelligence} from './soil-intelligence.js'

export const exhibitionHistory=demoTimeline()
export const exhibitionSample=exhibitionHistory.at(-1).aggregate

export const scales = {
  ec:{name:'Salinity', unit:'dS/m', icon:'ϟ', bounds:[0,2,4,8,16,20], labels:['Low','Elevated','Moderately saline','Highly saline','Very highly saline'], colors:['#518354','#d2aa39','#dc8b3e','#bf6044','#963e3b'], note:'General ECe classes. Crop tolerance depends on the crop and its growing conditions.'},
  moisture:{name:'Soil moisture', unit:'%', icon:'◈', bounds:[0,15,24,32,45,100], labels:['Very dry','Dry','Reference band','Wet','Very wet'], colors:['#a46b42','#bb9359','#63916e','#488aa3','#2c658f'], note:'Illustrative volumetric moisture bands for an assumed loam. Field interpretation requires soil type and calibration.'},
  ph:{name:'Soil pH', unit:'', icon:'⚗', bounds:[0,4,6,6.5,7.5,9,14], labels:['Strongly acidic','Acidic','Slightly acidic','Near neutral','Alkaline','Strongly alkaline'], colors:['#c66e36','#dc9f38','#c4aa46','#6b985e','#5f87af','#76629d'], note:'A pH of 7 is neutral. Preferred pH varies by crop.'},
  temperature:{name:'Temperature', unit:'°C', icon:'♨', bounds:[0,12,20,28,36,50], labels:['Cool','Mild','Moderate','Warm','Hot'], colors:['#517da8','#639ca9','#6d9860','#d3a352','#b85540'], note:'Descriptive temperature bands. Suitable temperatures depend on crop and growth stage.'},
}
const valid = (key,n)=>Number.isFinite(n) && (key==='temperature'?n>=-273.15:n>=0 && (key!=='ph'||n<=14) && (key!=='moisture'||n<=100))
export const sampledValue = (point,key)=>valid(key,point[key])?point[key]:null
const classifications = {
  ec:['Relatively little dissolved salt.','Salt-sensitive crops may respond to this range.','Dissolved salt may make water uptake harder.','Salt concentration can limit many crops.','Dissolved salt is very high on the ECe scale.'],
  moisture:['Very little water is present in the assumed loam.','The assumed loam is below its reference band.','Within the illustrative moisture band for loam.','The assumed loam contains more water than its reference band.','High water content leaves less pore space for air.'],
  ph:['Strongly acidic on the pH scale.','Acidic conditions can affect nutrient availability.','Mildly acidic on the pH scale.','Near the neutral pH of 7.','Alkaline conditions can affect nutrient availability.','Strongly alkaline on the pH scale.'],
  temperature:['The soil reading is cool.','The soil reading is mild.','The soil reading is in the middle of the reference scale.','The soil reading is warm.','The soil reading is in the hottest reference band.'],
}
export const bandDescription=(key,index)=>classifications[key][index]
export const classIndex = (key,value)=>scales[key].bounds.slice(1,-1).filter(n=>key==='ec'&&n===16?value>n:value>=n).length
export function populationStats(values) {
  const v=values.filter(Number.isFinite), n=v.length
  if (!n) return null
  const sum=v.reduce((a,b)=>a+b,0), mean=sum/n, min=Math.min(...v), max=Math.max(...v)
  const squares=v.reduce((a,b)=>a+(b-mean)**2,0)
  return {n,sum,mean,min,max,range:max-min,squares,sd:Math.sqrt(squares/n)}
}
export function interpolation(segment,x) {
  if (!segment || !Number.isFinite(x) || x<segment.start.distance || x>segment.end.distance) return null
  return segment.start.ec+segment.slope*(x-segment.start.distance)
}
export function analysisData(survey,history,demo) {
  if(demo){history=exhibitionHistory;survey=history.at(-1)}
  const intelligence=soilIntelligence(survey,history)
  const virtual=survey?.source==='virtual'
  const raw=survey?.points??[]
  const points=(virtual?virtualTransect(raw)??raw:raw).map((p,i)=>({...p,label:p.label||String.fromCharCode(65+i%26)+(i>=26?Math.floor(i/26):''),index:i}))
  const ecPoints=points.filter(p=>sampledValue(p,'ec')!==null)
  const ece=ecPoints.length>0 && ecPoints.every(p=>p.method==='saturated-paste-extract')
  const groups=new Set(ecPoints.map(p=>p.method||'unspecified'))
  const homogeneous=groups.size<=1
  const spatial=ecPoints.length>1 && ecPoints.every(p=>Number.isFinite(p.distance)&&p.distance>=0) && new Set(ecPoints.map(p=>p.distance)).size===ecPoints.length
  const transect=spatial?[...ecPoints].sort((a,b)=>a.distance-b.distance):ecPoints
  const segments=spatial?transect.slice(1).flatMap((end,i)=>{
    const start=transect[i], slope=(end.ec-start.ec)/(end.distance-start.distance)
    return (virtual||comparablePoints(start,end))&&Number.isFinite(slope)?[{start,end,slope}]:[]
  }):[]
  const statistics=homogeneous?populationStats(ecPoints.map(p=>p.ec)):null
  const readings=Object.fromEntries(Object.keys(scales).map(key=>[key,key==='ec'?statistics?.mean??null:populationStats(points.map(p=>sampledValue(p,key)))?.mean??null]))
  const earlier=virtual?history.filter(s=>s.source==='virtual'&&s.modelVersion===survey.modelVersion&&s.configurationId===survey.configurationId&&s.fieldId===survey.fieldId&&s.created<survey.created).sort((a,b)=>b.created.localeCompare(a.created))[0]:null
  const prior=virtual?{matched:ecPoints.flatMap(point=>{
    const old=validLocation(point)&&earlier?.points.find(p=>p.x===point.x&&p.y===point.y&&valid('ec',p.ec))
    return old?[{point,delta:point.ec-old.ec}]:[]
  })}:!demo&&survey?previousSurveyChange(survey,history.filter(s=>s.source!=='virtual')):null
  const matched=homogeneous?(prior?.matched??[]).filter(({point,delta})=>sampledValue(point,'ec')!==null && valid('ec',point.ec-delta)):[]
  const original=virtual?intelligence.series.ec.rows.at(-2)?.value:populationStats(matched.map(p=>p.point.ec-p.delta))?.mean
  const latest=virtual?intelligence.series.ec.rows.at(-1)?.value:populationStats(matched.map(p=>p.point.ec))?.mean
  const percentage=original>0?(latest-original)/original*100:null
  return {points,ecPoints,transect,spatial,ece,virtual,segments,statistics,readings,matched,original,latest,change:virtual?intelligence.series.ec.percent:Number.isFinite(percentage)?percentage:null,intelligence}
}

