import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import {createRegistry} from "./index.mjs";
test("registry registration, listing, relocation and authentication",async()=>{
 const server=http.createServer(createRegistry("test-key"));
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 const base="http://127.0.0.1:"+server.address().port;
 const call=(path,body,key="test-key")=>fetch(base+path,{method:body?"POST":"GET",headers:{"Content-Type":"application/json","X-Registry-Key":key},body:body?JSON.stringify(body):undefined});
 try{
  assert.equal((await call("/registry/services",undefined,"wrong")).status,403);
  assert.equal((await call("/registry/services",{name:"catalog",instanceId:"a",host:"catalog",port:9443})).status,200);
  const current=async()=>(await (await call("/registry/services/catalog")).json()).instances;
  assert.equal((await current())[0].port,9443);
  assert.equal((await call("/registry/register",{name:"catalog-service",address:"https://catalog:9192"})).status,200);
  assert.deepEqual((await current()).map(x=>x.port),[9192]);
  assert.equal((await (await call("/registry/services")).json()).services.length,1);
  assert.equal((await call("/registry/register",{name:"catalog",address:"https://example.com:9192"})).status,400);
 }finally{await new Promise(resolve=>server.close(resolve));}
});
