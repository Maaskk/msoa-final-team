import http from "node:http";
import {readFileSync} from "node:fs";
import {timingSafeEqual} from "node:crypto";
const key=Buffer.from(readFileSync("/run/discovery/key","utf8").trim());
const names=new Set("auth catalog inventory orders payments shipping analytics".split(" "));
const entries=new Map();
const ttl=15000;
export function registryHandler(req,res){
  const send=(status,data)=>{res.writeHead(status,{"Content-Type":"application/json"});res.end(JSON.stringify(data));};
  if(req.url==="/health") return send(200,{status:"UP"});
  const supplied=Buffer.from(req.headers["x-registry-key"]||"");
  if(key.length!==supplied.length||!timingSafeEqual(key,supplied))return send(403,{message:"Registry credentials required"});
  for(const [id,e] of entries)if(e.expiresAt<=Date.now())entries.delete(id);
  if(req.method==="GET"&&req.url.startsWith("/registry/services/")){
    const name=req.url.split("/").pop();if(!names.has(name))return send(404,{message:"Unknown service"});
    return send(200,{name,instances:[...entries.values()].filter(e=>e.name===name)});
  }
  if(req.method==="POST"&&req.url==="/registry/services"){
    let data="";req.on("data",c=>{data+=c;if(data.length>8192)req.destroy()});
    req.on("end",()=>{try{
      const {name,instanceId,host,port}=JSON.parse(data);
      if(!names.has(name)||typeof instanceId!=="string"||!(/^[a-zA-Z0-9-]{1,80}$/).test(instanceId)||host!==name||port!==9443)return send(400,{message:"Invalid registration"});
      entries.set(name+":"+instanceId,{name,instanceId,host,port,expiresAt:Date.now()+ttl});send(200,{leaseMs:ttl});
    }catch{return send(400,{message:"Invalid JSON"});}});return;
  }
  send(404,{message:"Unknown route"});
}
http.createServer(registryHandler).listen(8079,"0.0.0.0");
