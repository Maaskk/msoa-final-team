import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {setTimeout as sleep} from 'node:timers/promises';
const base='http://127.0.0.1:19090';
let count=0;
async function call(path,status=200,bearer,body,method=body?'POST':'GET'){
  const headers={'Content-Type':'application/json'};
  if(bearer)headers.Authorization='Bearer '+bearer;
  const r=await fetch(base+'/gateway'+path,{method,headers,body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(12000)});
  assert.equal(r.status,status,method+' '+path+' got '+r.status);
  count++;
  console.log(method,path,r.status);
  return r.json();
}
async function grant(id,scope,valid=true){
  const secret=valid?readFileSync('.runtime/auth/'+id+'.secret','utf8'):'unregistered';
  const r=await fetch(base+'/oauth/token',{method:'POST',headers:{
    'Content-Type':'application/x-www-form-urlencoded',
    Authorization:'Basic '+Buffer.from(id+':'+secret).toString('base64')},
    body:new URLSearchParams({grant_type:'client_credentials',scope})});
  assert.equal(r.status,valid?200:401);
  console.log('OAuth',id,scope,r.status);count++;
  const j=await r.json();
  if(valid)assert.equal(j.expires_in,300);
  else assert.equal(j.error,'invalid_client');
  return j.access_token;
}
for(let n=0;n<40;n++){
  try{if((await fetch(base+'/gateway/products/1')).status===200)break;}catch{}
  await sleep(750);
}
const html=await (await fetch(base)).text();
const js=html.match(/src="([^"]+\.js)"/)?.[1];
assert.ok(js);
assert.equal((await fetch(base+js)).status,200);
console.log('Storefront and compiled React bundle available');
const demo=await call('/api/auth/login',200,null,{email:'demo@msoa.shop',password:'demo123'});
await call('/api/auth/me',200,demo.token);
const creds={email:randomUUID()+'@example.test',password:randomUUID(),name:'Team checkout'};
const user=await call('/api/auth/register',200,null,creds);
const {token}=await call('/api/auth/login',200,null,creds);
await call('/api/orders',401);
await call('/api/orders',401,'invalid');
await call('/api/analytics/summary',403,token);
const product=await call('/products/1');
const stock=async()=>(await call('/api/inventory/1',200,token)).stock;
const before=await stock();
const customer={name:'MSOA Test',city:'Rabat',address:'Test address'};
const items=[{productId:1,quantity:1}];
assert.ok((await call('/api/inventory/check',200,token,{items})).available);
const order=await call('/api/orders',200,token,{userId:user.id,items,customer});
assert.equal(order.total,product.price);
assert.equal(await stock(),before-1);
const route='/api/orders/'+order.id;
await call(route,403,demo.token);
const payment=await call('/api/payments',200,token,{orderId:order.id,method:'CARD'});
assert.equal(payment.status,'SUCCESS');
const ship=await call('/api/shipments',200,token,{orderId:order.id,address:customer});
assert.equal(ship.status,'PREPARING');
await call('/api/shipments/'+ship.id+'/status',403,token,{status:'SHIPPED'},'PATCH');
await grant('accounting','payments:read',false);
const account=await grant('accounting','payments:read');
const finance=await call('/api/payments',200,account);
assert.ok(finance.some(p=>p.id===payment.id)&&finance.every(p=>!('userId' in p)));
await call('/api/payments',403,account,{});
const warehouse=await grant('warehouse','stock:read');
await call('/api/inventory/1',200,warehouse);
await call('/api/inventory/1',403,warehouse,{stock:1},'PATCH');
await call('/api/products/1',403,token,{price:1},'PATCH');
assert.equal((await call(route+'/cancel',200,token,{})).status,'CANCELLED');
assert.equal((await call('/api/payments/order/'+order.id,200,token)).status,'REFUNDED');
assert.equal((await call('/api/shipments/order/'+order.id,200,token)).status,'CANCELLED');
assert.equal(await stock(),before);
console.log('PASS | '+count+' gateway checks | Capture, shipping, cancellation, refund and stock restoration verified.');
