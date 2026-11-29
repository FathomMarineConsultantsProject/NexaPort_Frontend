import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import process from 'node:process';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';

const backend=process.env.NEXAPORT_TEST_BACKEND;
const executablePath=process.env.NEXAPORT_TEST_CHROMIUM;
assert.ok(backend&&executablePath,'Set the isolated backend worktree and Chromium executable path for this smoke test');
const require=createRequire(pathToFileURL(resolve(backend,'package.json')));
const express=require('express');
const jwt=require('jsonwebtoken');
const {createRequireAuth}=await import(pathToFileURL(resolve(backend,'src/middlewares/authMiddleware.js')).href);
const {requireProcurement}=await import(pathToFileURL(resolve(backend,'src/middlewares/procurementAuthorization.js')).href);
const secret='local-browser-test-secret';
const route='/procurement/intake/synthetic-intake/pasted-text-extraction';
const token=jwt.sign({id:1},secret,{expiresIn:'5m'});
const app=express();
app.use(express.json());
let requests=0;
app.post(route,
 createRequireAuth({verifyToken:value=>jwt.verify(value,secret),queryUser:async id=>({rows:id===1?[{id:1,is_active:true,role_id:5}]:[]})}),
 requireProcurement,
 async(req,res)=>{
  requests++;
  assert.ok(['quotation','requisition'].includes(req.body.kind));
  assert.match(req.body.text,/Valve/);
  await new Promise(resolve=>setTimeout(resolve,150));
  res.json({success:true,data:{extractionMethod:'pasted-text-ai-v1',pageCount:1,warnings:[],currency:'USD',
   statedTotals:{total:'20.00'},totalEvidence:{total:'Grand Total USD 20.00'},charges:[],
   lines:[{lineNumber:1,supplierLineId:'1',description:'Valve',quantity:'2',unit:'EA',unitPrice:'10.00',
    lineTotal:'20.00',sourcePage:1,sourceCells:['T1'],sourceEvidence:'Pasted text T1: 1 Valve 2 EA 10.00 20.00'}]}});
 });
const server=await createServer({
 configFile:false,plugins:[react(),{name:'isolated-paste-recovery',configureServer(vite){
  vite.middlewares.use('/isolated-api',app);
  vite.middlewares.use('/paste-recovery',async(req,res)=>{
   const html=await vite.transformIndexHtml(req.originalUrl||'/paste-recovery',
    '<!doctype html><div id="root"></div><script type="module" src="/test/paste-recovery-harness.jsx"></script>');
   res.setHeader('Content-Type','text/html');
   res.end(html);
  });
 }}],server:{host:'127.0.0.1',port:0},
});
await server.listen();
const origin='http://127.0.0.1:'+server.httpServer.address().port;
let browser;
try{
 const unauthorized=await fetch(origin+'/isolated-api'+route,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
 assert.equal(unauthorized.status,401);
 browser=await chromium.launch({executablePath,headless:true});
 const page=await browser.newPage();
 await page.addInitScript(value=>localStorage.setItem('np_token',value),token);
 await page.goto(origin+'/paste-recovery');
 await page.getByLabel('Document text').fill('1 Valve 2 EA 10.00 20.00');
 await page.getByRole('button',{name:'Extract',exact:true}).click();
 await page.getByText('Extracting pasted text…',{exact:true}).waitFor();
 assert.ok(await page.getByRole('button',{name:'Extract',exact:true}).isDisabled());
 await page.getByRole('button',{name:'Edit draft'}).click();
 await page.getByText('The draft changed.',{exact:false}).waitFor();
 assert.ok(await page.getByRole('button',{name:'Apply Recovered Data'}).isDisabled());
 await page.getByRole('button',{name:'Extract',exact:true}).click();
 await page.getByRole('button',{name:'Apply Recovered Data'}).click();
 await page.getByText('original.pdf · 1 recovered products').waitFor();
 assert.equal(await page.getByRole('heading',{name:'Paste Document Text'}).count(),0);
 await page.goto(origin+'/paste-recovery?kind=requisition');
 await page.getByLabel('Document text').fill('1 Valve 2 EA');
 await page.getByRole('button',{name:'Extract',exact:true}).click();
 await page.getByRole('button',{name:'Apply Recovered Data'}).click();
 await page.getByText('original.pdf · 1 recovered products').waitFor();
 assert.equal(await page.getByRole('heading',{name:'Paste Document Text'}).count(),0);
 assert.equal(requests,3);
 console.log('Authenticated loopback browser smoke test passed with a synthetic provider response.');
}finally{
 await browser?.close();
 await server.close();
}
