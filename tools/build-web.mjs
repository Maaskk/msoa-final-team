import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
const cwd=resolve('frontend');
execFileSync(process.execPath,[resolve(cwd,'node_modules/vite/bin/vite.js'),'build','--outDir','../gateway/storefront'],{
 cwd,env:{...process.env,VITE_GATEWAY_URL:'/gateway',VITE_DIRECT_SERVICES:'0'},stdio:'inherit'
});
