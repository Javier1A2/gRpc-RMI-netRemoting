const express = require('express');
const bodyParser = require('body-parser');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const {VM} = require('vm2');
const grpc = require('@grpc/grpc-js');
const protoLoader = require('@grpc/proto-loader');

const PROCS_FILE = path.join(__dirname, 'procs.json');
const GENERATED_PROTO = path.join(__dirname, 'service.proto');
const GRPC_PORT = '0.0.0.0:50051';

function loadProcs(){
  try{
    const raw = fs.readFileSync(PROCS_FILE,'utf8');
    return JSON.parse(raw).procs || [];
  }catch(e){
    return [];
  }
}

function saveProcs(list){
  fs.writeFileSync(PROCS_FILE, JSON.stringify({procs:list},null,2),'utf8');
}

function mapTypeProto(t){
  if(!t) return 'string'
  const s = t.toLowerCase()
  if(s.includes('int')||s.includes('long')||s.includes('short')) return 'int64'
  if(s.includes('float')||s.includes('double')) return 'double'
  if(s.includes('bool')||s.includes('boolean')) return 'bool'
  return 'string'
}

function capitalize(s){ return s[0].toUpperCase()+s.slice(1) }

function generateProto(list){
  const lines = ['syntax = "proto3";','package pd;','\nservice PDService {']
  list.forEach((p, i)=>{
    const reqName = capitalize(p.name) + 'Request'
    const resName = capitalize(p.name) + 'Response'
    lines.push(`  rpc ${capitalize(p.name)}(${reqName}) returns (${resName});`)
  })
  lines.push('}\n')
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

// GRPC server holder
let grpcServer = null;

function startGrpcServer(procs){
  if(grpcServer){
    try{ grpcServer.forceShutdown(); }catch(e){}
  }
  const protoContent = generateProto(procs);
  fs.writeFileSync(GENERATED_PROTO, protoContent,'utf8');

  const packageDefinition = protoLoader.loadSync(GENERATED_PROTO, {keepCase:true, longs:String, enums:String, defaults:true, oneofs:true});
  const proto = grpc.loadPackageDefinition(packageDefinition).pd;

  const handlers = {};
  procs.forEach(p=>{
    const fn = (call, callback)=>{
      // execute in VM2 sandbox
      try{
        const vm = new VM({timeout:1000});
        const args = (p.params||[]).map(pr=> call.request[pr.name]);
        const wrapper = `(function(${(p.params||[]).map(x=>x.name).join(',')}){\n${p.body}\n})`;
        const f = vm.run(wrapper);
        const res = f(...args);
        if(p.type==='function'){
          callback(null, {result: res});
        }else{
          callback(null, {});
        }
      }catch(err){
        callback({code: grpc.status.UNKNOWN, message: String(err)});
      }
    };
    handlers[capitalize(p.name)] = fn;
  })

  grpcServer = new grpc.Server();
  grpcServer.addService(proto.PDService.service, handlers);
  grpcServer.bindAsync(GRPC_PORT, grpc.ServerCredentials.createInsecure(), (err, port)=>{
    if(err) return console.error('gRPC bind error', err);
    grpcServer.start();
    console.log('gRPC server listening on', GRPC_PORT);
  })
}

// Express app
const app = express();
app.use(cors());
app.use(bodyParser.json());

app.get('/procs', (req,res)=>{
  res.json({procs: loadProcs()});
});

app.post('/procs', (req,res)=>{
  const procs = req.body.procs || [];
  saveProcs(procs);
  try{ startGrpcServer(procs); }catch(e){console.error(e)}
  res.json({ok:true});
});

app.post('/invoke', async (req,res)=>{
  const {name, protocol, args} = req.body;
  const procs = loadProcs();
  const p = procs.find(x=> x.name===name && x.protocol===protocol);
  if(!p) return res.status(404).json({error:'Procedure not found'});

  if(protocol === 'grpc'){
    // call via gRPC client to ensure end-to-end
    const packageDefinition = protoLoader.loadSync(GENERATED_PROTO, {keepCase:true, longs:String, enums:String, defaults:true, oneofs:true});
    const proto = grpc.loadPackageDefinition(packageDefinition).pd;
    const client = new proto.PDService('localhost:50051', grpc.credentials.createInsecure());
    const methodName = capitalize(name);
    const request = {};
    (p.params||[]).forEach((pr, idx)=>{ request[pr.name] = (args && args[idx]!==undefined)? args[idx] : null });
    client[methodName](request, (err, response)=>{
      if(err) return res.status(500).json({error:err.message});
      return res.json({result: response});
    })
    return;
  }

  // For other protocols use server-side execution in VM2
  try{
    const vm = new VM({timeout:1000});
    const wrapper = `(function(${(p.params||[]).map(x=>x.name).join(',')}){\n${p.body}\n})`;
    const f = vm.run(wrapper);
    const values = (p.params||[]).map((pr, idx)=> (args && args[idx] !== undefined) ? args[idx] : sampleValueForType(pr.type));
    const out = f(...values);
    res.json({result: out});
  }catch(err){
    res.status(500).json({error: String(err)});
  }
});

function sampleValueForType(t){
  if(!t) return null
  const low = t.toLowerCase()
  if(low.includes('int')||low.includes('long')||low.includes('short')||low.includes('number')) return 42
  if(low.includes('float')||low.includes('double')) return 3.14
  if(low.includes('bool')||low.includes('boolean')) return true
  if(low.includes('string')||low.includes('char')) return 'hola'
  return {sample:true}
}

const PORT = process.env.PORT || 3000;
app.listen(PORT, ()=>{
  console.log('REST bridge listening on', PORT);
  // start gRPC server with existing procs
  try{ startGrpcServer(loadProcs()); }catch(e){console.error(e)}
});
