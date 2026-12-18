export const defaultSensorSettings = Object.freeze({ baudRate:9600, referenceVolts:5, temperatureC:25, gain:1 })

// Provisional SEN0244-style curve for a 10-bit Arduino ADC and compatible module.
export function convertRawTds(raw, settings=defaultSensorSettings) {
  if(!Number.isInteger(raw)||raw<0||raw>1023)return null
  const volts=raw*settings.referenceVolts/1024
  const compensated=volts/(1+.02*(settings.temperatureC-25))
  const tds=((133.42*compensated-255.86)*compensated+857.39)*compensated*.5*settings.gain
  return Number.isFinite(tds)&&tds>=0?{raw,volts,tds}:null
}

export function rawLineReader(onReading) {
  let line='', discard=false
  return chunk=>{
    for(const char of chunk){
      if(char==='\n'){
        const value=line.trim()
        const match=/^(\d{1,4})(?:,\d+(?:\.\d+)?)?$/.exec(value)
        if(!discard&&match&&Number(match[1])<=1023)onReading(Number(match[1]))
        line='';discard=false
      }else if(!discard){
        if(line.length<48)line+=char
        else {line='';discard=true}
      }
    }
  }
}

export async function openRawSensor(baudRate,onReading,onClose) {
  if(!navigator.serial)throw new Error('Web Serial is unavailable. Open the portal in desktop Chrome or Edge over HTTPS or on localhost.')
  const port=await navigator.serial.requestPort()
  await port.open({baudRate})
  const reader=port.readable?.getReader()
  if(!reader){await port.close();throw new Error('The selected port has no readable stream.')}
  const decoder=new TextDecoder(), parse=rawLineReader(onReading)
  let closing=false
  const done=(async()=>{
    let failure
    try {
      while(!closing){
        const {value,done}=await reader.read()
        if(done)break
        parse(decoder.decode(value,{stream:true}))
      }
    }catch(error){if(!closing)failure=error}
    finally{
      reader.releaseLock()
      try{await port.close()}catch{}
      onClose(failure)
    }
  })()
  return async()=>{closing=true;try{await reader.cancel()}catch{}await done}
}
