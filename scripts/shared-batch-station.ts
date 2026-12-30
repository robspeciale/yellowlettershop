// Run inside one disposable staff container. Each invocation has a new process.
// Keep all dependencies inside this function so the program needs no host files.
function station() {
  const fs=process.getBuiltinModule('node:fs')
  const crypto=process.getBuiltinModule('node:crypto')
  const requestPath='/tmp/yls-batch-request'
  const receiptPath='/tmp/yls-batch-receipt'
  type Fields=Record<string,unknown>

  function check(condition:unknown):asserts condition {
    if(!condition) throw Error('Invalid station state')
  }
  function id(value:unknown):value is string {
    return typeof value==='string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value)
  }
  function fields(value:Fields,keys:string[]) {
    check(Object.keys(value).length===keys.length && keys.every(key=>Object.hasOwn(value,key)))
  }
  function parse(raw:string):Fields {
    check(raw.length<=1024)
    const value=JSON.parse(raw)
    check(value && typeof value==='object' && !Array.isArray(value))
    return value
  }
  function read(path:string) {
    const stat=fs.lstatSync(path,{throwIfNoEntry:false})
    if(!stat) return
    check(stat.isFile() && stat.nlink===1 && stat.size<=1024)
    return parse(fs.readFileSync(path,'utf8'))
  }
  function save(path:string,value:Fields) {
    // A competing write or interrupted file must never replace the original.
    fs.writeFileSync(path,JSON.stringify(value),{mode:0o600,flag:'wx',flush:true})
  }
  const reason=(label:string)=>'Fictional reservation by '+label+' reviewer'

  function run(input:Fields) {
    const request=read(requestPath)
    const receipt=read(receiptPath)
    if(request) {
      fields(request,['action','planId','operationId','reason'])
      check(request.action==='reserve' && id(request.planId) && id(request.operationId))
      check(request.reason===reason('left') || request.reason===reason('right'))
    }
    if(receipt) {
      fields(receipt,['operationId','reservationId'])
      check(request && request.operationId===receipt.operationId && id(receipt.reservationId))
    }
    switch(input.action) {
      case 'status':
        fields(input,['action'])
        return {prepared:!!request,confirmed:!!receipt}
      case 'prepare': {
        fields(input,['action','planId','label'])
        check(id(input.planId) && (input.label==='left' || input.label==='right'))
        if(request) {
          check(request.planId===input.planId && request.reason===reason(input.label))
          return request
        }
        const command={action:'reserve',planId:input.planId,operationId:crypto.randomUUID(),reason:reason(input.label)}
        save(requestPath,command)
        return command
      }
      case 'retry':
        fields(input,['action'])
        check(request)
        return request
      case 'confirm':
        fields(input,['action','operationId','reservationId'])
        check(request && request.operationId===input.operationId && id(input.reservationId))
        if(receipt) check(receipt.reservationId===input.reservationId)
        else save(receiptPath,{operationId:input.operationId,reservationId:input.reservationId})
        return {confirmed:true}
      default:
        throw Error('Unknown station request')
    }
  }
  try {
    const response=run(parse(fs.readFileSync(0,'utf8')))
    process.stdout.write(JSON.stringify(response))
  } catch {
    process.exitCode=1
  }
}

export const stationProgram='('+station.toString()+')()'
