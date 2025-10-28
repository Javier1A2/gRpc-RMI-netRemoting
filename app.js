(() => {
  // Simple client-side app to manage procedures for gRPC and RMI
  const state = {
    protocol: 'grpc',
    procs: []
  }

  // elements
  const btnGrpc = document.getElementById('btn-grpc')
  const btnRmi = document.getElementById('btn-rmi')
  const btnNet = document.getElementById('btn-net')
  const procForm = document.getElementById('proc-form')
  const procList = document.getElementById('proc-list')
  const output = document.getElementById('output-area')
  const saveBtn = document.getElementById('save-proc')
  const runBtn = document.getElementById('run-proc')
  const exportBtn = document.getElementById('export-artifact')
  const deployLocalBtn = document.getElementById('deploy-local')
  const deployStatus = document.getElementById('deploy-status')
  const execMode = document.getElementById('exec-mode')
  const backendUrlInput = document.getElementById('backend-url')
  const deployBackendBtn = document.getElementById('deploy-backend')

  function log(...args){
    const s = args.map(a=>typeof a==='object'?JSON.stringify(a,null,2):String(a)).join(' ')
    output.textContent = s + '\n\n' + output.textContent
  }

  // load from localStorage
  function load(){
    try{const raw = localStorage.getItem('pd_procs'); if(raw) state.procs = JSON.parse(raw)}catch(e){console.error(e)}
  }
  function save(){localStorage.setItem('pd_procs', JSON.stringify(state.procs))}

  // runtime state for local simulated servers
  state.deployed = false
  state.registry = {}
  state.mode = 'local' // 'local' or 'backend'

  function renderProtocol(){
    btnGrpc.classList.toggle('active', state.protocol==='grpc')
    btnRmi.classList.toggle('active', state.protocol==='rmi')
    btnNet && btnNet.classList.toggle('active', state.protocol==='net')
  }

  function renderList(){
    procList.innerHTML = ''
    state.procs.forEach((p, idx)=>{
      const li = document.createElement('li')
      const meta = document.createElement('div')
      meta.innerHTML = `<strong>${p.name}</strong> <div class=\"proc-meta\">${p.protocol.toUpperCase()} • ${p.type} • params: ${p.params.length}</div>`
      const actions = document.createElement('div')
      const btnEdit = document.createElement('button')
      btnEdit.textContent='Editar'
      btnEdit.onclick = ()=> loadIntoForm(p)
      const btnDelete = document.createElement('button')
      btnDelete.textContent='Eliminar'
      btnDelete.onclick = ()=>{ if(confirm('Eliminar '+p.name+'?')){ state.procs.splice(idx,1); save(); renderList(); log('Eliminado',p.name)} }
      const btnRun = document.createElement('button')
      btnRun.textContent='Ejecutar'
      btnRun.onclick = ()=> runProcedure(p)
      [btnEdit, btnRun, btnDelete].forEach(b=>{b.style.marginLeft='6px'})
      actions.appendChild(btnEdit); actions.appendChild(btnRun); actions.appendChild(btnDelete)
      li.appendChild(meta); li.appendChild(actions)
      procList.appendChild(li)
    })
  }

  function loadIntoForm(p){
    document.getElementById('proc-name').value = p.name
    document.getElementById('proc-type').value = p.type
    document.getElementById('proc-params').value = JSON.stringify(p.params)
    document.getElementById('proc-return').value = p.returnType||''
    document.getElementById('proc-body').value = p.body||''
    state.protocol = p.protocol
    renderProtocol()
  }

  function runProcedure(p){
    log(`Ejecutando ${p.name} por ${p.protocol}...`)
    // decide based on mode
    if(state.mode === 'backend'){
      runRemoteProcedure(p)
      return
    }
    // local UI mode
    if(state.deployed){
      invokeLocal(p).then(r=>{
        if(p.type==='function') log('Resultado remoto (simulado):', r)
        else log('Ejecución remota simulada completada')
      }).catch(e=> log('Error remoto (simulado):', e.message))
      return
    }
    // inline quick-run
    try{
      const params = p.params || []
      const fn = new Function(...(params.map(x=>x.name)), p.body)
      const values = params.map(pr=> sampleValueForType(pr.type))
      const res = fn(...values)
      log('Resultado (inline):', res)
    }catch(e){ log('Error al ejecutar:', e.message) }
  }

  // simulate remote invocation locally with latency and sandboxed Function
  function invokeLocal(p, args){
    return new Promise((resolve, reject)=>{
      const latency = 120 + Math.floor(Math.random()*400)
      setTimeout(()=>{
        try{
          const params = p.params || []
          const fn = new Function(...(params.map(x=>x.name)), p.body)
          const values = (args && args.length)? args : params.map(pr=> sampleValueForType(pr.type))
          const out = fn(...values)
          resolve(out)
        }catch(err){ reject(err) }
      }, latency)
    })
  }

  // invoke via backend /invoke (real gRPC bridge handled by server)
  async function runRemoteProcedure(p){
    if(!backendUrlInput) return log('No backend URL configurado')
    const base = backendUrlInput.value.trim() || 'http://localhost:3000'
    try{
      const resp = await fetch(base.replace(/\/$/,'') + '/invoke', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ name: p.name, protocol: p.protocol, args: [] })
      })
      const data = await resp.json()
      if(resp.ok) log('Remoto resultado:', data.result || data)
      else log('Error remoto:', data.error || JSON.stringify(data))
    }catch(err){ log('Error conexión backend:', err.message) }
  }

  function sampleValueForType(t){
    if(!t) return null
    const low = t.toLowerCase()
    if(low.includes('int')||low.includes('long')||low.includes('short')||low.includes('number')) return 42
    if(low.includes('float')||low.includes('double')) return 3.14
    if(low.includes('bool')||low.includes('boolean')) return true
    if(low.includes('string')||low.includes('char')) return 'hola'
    // fallback object
    return {sample:true}
  }

  function createOrUpdateFromForm(e){
    e && e.preventDefault()
    const name = document.getElementById('proc-name').value.trim()
    const type = document.getElementById('proc-type').value
    let params = []
    try{ params = JSON.parse(document.getElementById('proc-params').value || '[]') }catch(e){ alert('Parámetros JSON inválidos'); return }
    const returnType = document.getElementById('proc-return').value.trim()
    const body = document.getElementById('proc-body').value
    if(!name){ alert('Nombre requerido'); return }
    // see if exists -> update
    const existing = state.procs.find(p=>p.name===name && p.protocol===state.protocol)
    const entry = {name, type, params, returnType, body, protocol: state.protocol}
    if(existing){
      Object.assign(existing, entry)
      log('Actualizado', name)
    }else{
      state.procs.push(entry)
      log('Creado', name)
    }
    save(); renderList()
  }

  function exportArtifact(){
    // produce .proto for gRPC, Java interface for RMI and C# interface for .NET
    const procsForProto = state.procs.filter(p=>p.protocol==='grpc')
    const procsForRmi = state.procs.filter(p=>p.protocol==='rmi')
    const procsForNet = state.procs.filter(p=>p.protocol==='net')
    const artifacts = {}
    if(procsForProto.length){
      artifacts['service.proto'] = generateProto(procsForProto)
    }
    if(procsForRmi.length){
      artifacts['RemoteInterface.java'] = generateRmiInterface(procsForRmi)
    }
    if(procsForNet.length){
      artifacts['IRemoteService.cs'] = generateNetInterface(procsForNet)
    }
    // create zip-ish by listing and prompt download for each file
    Object.entries(artifacts).forEach(([name,content])=>{
      downloadFile(name, content)
      log('Exportado', name)
    })
  }

  // Deploy procs into the local UI-managed registry (simulated servers)
  function deployLocally(){
    state.registry = {}
    (state.procs || []).forEach(p=>{
      state.registry[`${p.protocol}:${p.name}`] = p
    })
    state.deployed = true
    state.mode = 'local'
    if(deployStatus) deployStatus.textContent = 'Desplegado localmente (UI)'
    log('Desplegado localmente', state.procs.length, 'procedimientos')
  }

  // send procs to backend server (real gRPC bridge)
  async function deployToBackend(){
    const base = (backendUrlInput && backendUrlInput.value.trim()) || 'http://localhost:3000'
    try{
      const resp = await fetch(base.replace(/\/$/,'') + '/procs', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ procs: state.procs })
      })
      const data = await resp.json()
      if(resp.ok){
        state.mode = 'backend'
        state.deployed = true
        if(deployStatus) deployStatus.textContent = 'Desplegado en backend'
        log('Deploy en backend OK', JSON.stringify(data))
      }else{
        log('Deploy error', JSON.stringify(data))
      }
    }catch(err){ log('Error al conectar backend', err.message) }
  }

  function generateProto(list){
    // minimal proto3 generator
    const lines = ['syntax = "proto3";','package pd;','\nservice PDService {']
    list.forEach((p, i)=>{
      const reqName = capitalize(p.name) + 'Request'
      const resName = capitalize(p.name) + 'Response'
      lines.push(`  rpc ${capitalize(p.name)}(${reqName}) returns (${resName});`)
    })
    lines.push('}\n')
    // messages
    list.forEach((p)=>{
      const reqName = capitalize(p.name) + 'Request'
      const resName = capitalize(p.name) + 'Response'
      lines.push(`message ${reqName} {`)
      (p.params||[]).forEach((pr, idx)=>{
        lines.push(`  ${mapTypeProto(pr.type)} ${pr.name} = ${idx+1};`)
      })
      lines.push('}\n')
      lines.push(`message ${resName} {`)
      if(p.type==='function'){
        lines.push(`  ${mapTypeProto(p.returnType||'string')} result = 1;`)
      }
      lines.push('}\n')
    })
    return lines.join('\n')
  }

  function generateRmiInterface(list){
    const lines = ['import java.rmi.Remote;','import java.rmi.RemoteException;','\npublic interface RemoteService extends Remote {']
    list.forEach(p=>{
      const javaRet = mapTypeJava(p.returnType || 'void')
      const params = (p.params||[]).map(pr=>`${mapTypeJava(pr.type)} ${pr.name}`).join(', ')
      lines.push(`  ${javaRet} ${p.name}(${params}) throws RemoteException;`)
    })
    lines.push('}')
    return lines.join('\n')
  }

  function generateNetInterface(list){
    const lines = ['using System;','using System.Runtime.Remoting;','\npublic interface IRemoteService']
    lines.push('{')
    list.forEach(p=>{
      const csRet = mapTypeCSharp(p.returnType || 'void')
      const params = (p.params||[]).map(pr=>`${mapTypeCSharp(pr.type)} ${pr.name}`).join(', ')
      lines.push(`    ${csRet} ${p.name}(${params});`)
    })
    lines.push('}')
    return lines.join('\n')
  }

  function mapTypeCSharp(t){
    if(!t) return 'void'
    const s = t.toLowerCase()
    if(s.includes('int')&&!s.includes('long')) return 'int'
    if(s.includes('long')) return 'long'
    if(s.includes('float')) return 'float'
    if(s.includes('double')) return 'double'
    if(s.includes('bool')||s.includes('boolean')) return 'bool'
    if(s.includes('string')||s.includes('char')) return 'string'
    return 'object'
  }

  function mapTypeProto(t){
    if(!t) return 'string'
    const s = t.toLowerCase()
    if(s.includes('int')||s.includes('long')||s.includes('short')) return 'int64'
    if(s.includes('float')||s.includes('double')) return 'double'
    if(s.includes('bool')||s.includes('boolean')) return 'bool'
    return 'string'
  }
  function mapTypeJava(t){
    if(!t) return 'void'
    const s = t.toLowerCase()
    if(s.includes('int')&&!s.includes('long')) return 'int'
    if(s.includes('long')) return 'long'
    if(s.includes('float')) return 'float'
    if(s.includes('double')) return 'double'
    if(s.includes('bool')||s.includes('boolean')) return 'boolean'
    if(s.includes('string')||s.includes('char')) return 'String'
    return 'Object'
  }

  function capitalize(s){ return s[0].toUpperCase()+s.slice(1) }

  function downloadFile(name, content){
    const blob = new Blob([content], {type:'text/plain;charset=utf-8'})
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url)
  }

  function findLocalProc(name, protocol){
    if(!state.deployed) return null
    return state.registry && state.registry[`${protocol}:${name}`]
  }

  // wire events
  btnGrpc.onclick = ()=>{ state.protocol='grpc'; renderProtocol() }
  btnRmi.onclick = ()=>{ state.protocol='rmi'; renderProtocol() }
  btnNet && (btnNet.onclick = ()=>{ state.protocol='net'; renderProtocol() })
  procForm.addEventListener('submit', createOrUpdateFromForm)
  saveBtn.addEventListener('click', createOrUpdateFromForm)
  runBtn.addEventListener('click', ()=>{
    // try to run current form as inline procedure
    const temp = {
      name: document.getElementById('proc-name').value.trim()||'inline',
      type: document.getElementById('proc-type').value,
      params: JSON.parse(document.getElementById('proc-params').value || '[]'),
      returnType: document.getElementById('proc-return').value,
      body: document.getElementById('proc-body').value,
      protocol: state.protocol
    }
    runProcedure(temp)
  })
  exportBtn.addEventListener('click', exportArtifact)
  deployLocalBtn && deployLocalBtn.addEventListener('click', deployLocally)
  deployBackendBtn && deployBackendBtn.addEventListener('click', deployToBackend)
  execMode && execMode.addEventListener('change', (e)=>{ state.mode = e.target.value; log('Modo cambiado a', state.mode) })

  // init
  load(); renderProtocol(); renderList(); log('App inicializado')
})();
