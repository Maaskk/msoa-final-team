import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
const registry=process.env.REGISTRY_URL;
const key=()=>readFileSync(process.env.REGISTRY_KEY_FILE || "/run/discovery/key","utf8").trim();
async function request(path,method="GET",body){
  const res=await fetch(registry+path,{method,headers:{"Content-Type":"application/json","X-Registry-Key":key()},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(1500)});
  if(!res.ok) throw Error("Registry HTTP "+res.status);
  return res.json();
}
export function register(name,port){
  if(!registry)return;
  const instanceId=randomUUID();
  const host=process.env.ADVERTISE_HOST || name;
  const refresh=()=>request("/registry/services","POST",{name,instanceId,host,port}).catch(e=>console.warn("Registry:",e.message));
  void refresh(); const timer=setInterval(refresh,5000); timer.unref();
}
export async function discover(name,port){
  if(registry)try{
    const {instances}=await request("/registry/services/"+encodeURIComponent(name));
    if(instances.length){const x=instances[Math.floor(Math.random()*instances.length)];return {hostname:x.host,port:x.port};}
  }catch(e){throw Object.assign(Error("Service discovery unavailable: "+name),{status:503});}
  if(registry)throw Object.assign(Error("Service not registered: "+name),{status:503});
  return {hostname:process.env.CONTAINER_MODE?name:"127.0.0.1",port};
}
