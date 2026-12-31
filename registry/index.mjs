import http from "node:http";
import {readFileSync} from "node:fs";
import {timingSafeEqual} from "node:crypto";
import {isIP} from "node:net";
import {pathToFileURL} from "node:url";
const names=new Set("auth catalog inventory orders payments shipping analytics".split(" "));
const canonical=name=>typeof name==="string"?name.replace(/-service$/,""):"";
function validHost(host,name){
  if(host===name||host===name+"-service"||host==="localhost")return true;
  if(isIP(host)!==4)return false;
  const [a,b]=host.split(".").map(Number);
  return a===10||a===127||a===192&&b===168||a===172&&b>=16&&b<=31;
}
export function createRegistry(secret,{ttl=15000}={}){
 const key=Buffer.from(secret), entries=new Map();
 if(!key.length)throw Error("Registry key required");
 return function registryHandler(req,res){
  const send=(status,data)=>{res.writeHead(status,{"Content-Type":"application/json"});res.end(JSON.stringify(data));};
  if(req.url==="/health")return send(200,{status:"UP"});
  const supplied=Buffer.from(req.headers["x-registry-key"]||"");
  if(key.length!==supplied.length||!timingSafeEqual(key,supplied))return send(403,{message:"Registry credentials required"});
  for(const [id,e] of entries)if(e.expiresAt<=Date.now())entries.delete(id);
  if(req.method==="GET"&&req.url==="/registry/services")return send(200,{services:[...entries.values()]});
  if(req.method==="GET"&&req.url.startsWith("/registry/services/")){
    const name=canonical(req.url.split("/").pop());if(!names.has(name))return send(404,{message:"Unknown service"});
    return send(200,{name,instances:[...entries.values()].filter(e=>e.name===name)});
  }
  if(req.method==="POST"&&["/registry/services","/registry/register"].includes(req.url)){
    let data="";req.on("data",c=>{data+=c;if(data.length>8192)req.destroy()});
    req.on("end",()=>{try{
      const body=JSON.parse(data),name=canonical(body.name);
      let {instanceId,host,port}=body;
      const manual=req.url==="/registry/register";
      if(manual){
        const address=new URL(body.address.includes("://")?body.address:"https://"+body.address);
        if(!["http:","https:"].includes(address.protocol)||address.username||address.password||address.pathname!=="/"||address.search||address.hash)throw Error("Invalid address");
        host=address.hostname;port=Number(address.port||443);instanceId="manual";
      }
      if(!names.has(name)||typeof instanceId!=="string"||!(/^[a-zA-Z0-9-]{1,80}$/).test(instanceId)||!validHost(host,name)||!Number.isInteger(port)||port<1||port>65535)return send(400,{message:"Invalid registration"});
      if(manual)for(const [id,e] of entries)if(e.name===name)entries.delete(id);
      entries.set(name+":"+instanceId,{name,instanceId,host,port,address:"https://"+host+":"+port,expiresAt:Date.now()+ttl});send(200,{name,host,port,leaseMs:ttl});
    }catch{return send(400,{message:"Invalid registration JSON or address"});}});return;
  }
  send(404,{message:"Unknown route"});
 };
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const key=readFileSync(process.env.REGISTRY_KEY_FILE||"/run/discovery/key","utf8").trim();
 http.createServer(createRegistry(key)).listen(8079,"0.0.0.0");
}
