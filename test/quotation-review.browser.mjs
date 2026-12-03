import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';

const executablePath=process.env.NEXAPORT_TEST_CHROMIUM;
assert.ok(executablePath,'Set NEXAPORT_TEST_CHROMIUM to run the isolated browser check');

const items=Array.from({length:12},(_,i)=>({
 id:'i'+(i+1),clientItemNumber:String(i+1),description:i===1?'Nozzle with extended marine corrosion-resistant manufacturer specifications '.repeat(4):'Requested product '+(i+1),
 quantity:'1',uom:'EA',...(i===1?{impaCode:'67 39 01',makerReference:'NX-102'}:{}),
}));
const quotes=[{quote_id:'a',revision_id:'ra',supplier_name:'Alpha'},{quote_id:'b',revision_id:'rb',supplier_name:'Beta'}];
const lines=[...items.map((_,i)=>({id:'a'+(i+1),quote_id:'a',supplier_name:'Alpha',revision_id:'ra',description:i===1?'Quoted nozzle':'Alpha product '+(i+1),quantity:'1',uom:'EA'})),
 {id:'b1',quote_id:'b',supplier_name:'Beta',revision_id:'rb',description:'Other supplier conflict',quantity:'1',uom:'EA'},
 {id:'b2',quote_id:'b',supplier_name:'Beta',revision_id:'rb',description:'Beta nozzle',quantity:'1',uom:'EA'}];
let matches=lines.map(line=>({
 quotationLineId:line.id,quotationRevisionId:line.revision_id,
 requisitionItemId:['a2','b1'].includes(line.id)?null:'i'+line.id.slice(1),
 status:line.id==='a2'?'uncertain':line.id==='b1'?'conflict':'matched',
 method:line.id==='a2'||line.id==='b1'?'review':'automatic',reason:line.id==='b1'?'Thread size differs':'Item evidence',score:80,
}));
let saves=0,previews=0;
const server=await createServer({configFile:false,server:{host:'127.0.0.1',port:0},plugins:[react(),{
 name:'isolated-quotation-review',
 transform(_source,id){if(id.endsWith('/src/api/apiBaseUrl.js'))return 'export const API_BASE_URL="/browser-api";export const PILOT_CONFIGURATION_ERROR=null;export function requirePilotLoopbackApi(config){return config}';},
 configureServer(vite){
  vite.middlewares.use('/quotation-review',async(req,res)=>{
   const html=await vite.transformIndexHtml(req.originalUrl||'/quotation-review',`<!doctype html><div id="root"></div>
<script type="module">
import {createElement} from 'react';
import {createRoot} from 'react-dom/client';
import Comparison from '/src/pages/QuotationComparison.jsx';
import '/src/pages/ProcurementIntake.css';
createRoot(document.getElementById('root')).render(createElement(Comparison,{requisitionId:'browser-fixture',itemCount:12}));
</script>`);
   res.setHeader('Content-Type','text/html');
   res.end(html);
  });
 },
}]});
await server.listen();
const origin='http://127.0.0.1:'+server.httpServer.address().port;
let browser;
try{
 browser=await chromium.launch({executablePath,headless:true});
 const page=await browser.newPage({viewport:{width:1120,height:760}});
 const runtimeErrors=[];
 page.on('pageerror',error=>runtimeErrors.push(error.message));
 await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
 await page.route('**/browser-api/procurement/intake/browser-fixture/comparison**',async route=>{
  const path=new URL(route.request().url()).pathname;
  let data;
  if(path.endsWith('/matches')){
   saves++;
   const body=route.request().postDataJSON();
   matches=body.decisions.map(decision=>({...matches.find(m=>m.quotationLineId===decision.quotationLineId),...decision,method:decision.reviewed?'manual':matches.find(m=>m.quotationLineId===decision.quotationLineId).method}));
   data={id:'m'+saves};
  }else if(path.endsWith('/rates'))data=[{base:'AUD',quote:'AUD',rate:'1',provider:'identity'}];
  else if(path.endsWith('/preview')){
   previews++;
   data={allocations:items.map(item=>({itemId:item.id,requiredQuantity:'1',options:[],offers:[],status:'missing',selectedLineId:null})),
    totals:{currency:'AUD',grandTotal:'0.00'},charges:[],limitations:[],strategies:{split:{available:false},single:[]}};
  }else{
   const linked=matches.find(m=>m.quotationLineId==='a2').status==='matched';
   const entry=(lineId,itemId,state,message)=>({lineId,itemId,itemNumber:itemId?.slice(1),description:itemId?items.find(i=>i.id===itemId).description:lineId,state,message,detail:'Check the product',matched:false});
   data={items,quotes,lines,matches,matchRevision:'m'+saves,comparison:null,review:[
    {quoteId:'a',supplier:'Alpha',totalItems:12,matched:linked?12:11,entries:linked?[]:[entry('a2','i2','check_match','Check possible match')]},
    {quoteId:'b',supplier:'Beta',totalItems:12,matched:0,entries:[entry('b1','i1','conflict','Check possible match')]}]};
  }
  await route.fulfill({json:{success:true,data}});
 });
 await page.goto(origin+'/quotation-review');
 await page.getByText('11 of 12 items matched',{exact:false}).waitFor();
 const alpha=page.locator('.supplier-review-supplier').filter({hasText:'Alpha'});
 await alpha.getByRole('button',{name:'Review'}).click();
 const nozzle=alpha.getByRole('button',{name:'Match Quoted nozzle'});
 await nozzle.press('ArrowUp');
 const list=page.getByRole('listbox',{name:'Available original items'});
 await list.waitFor();
 // Items already offered by this supplier are not offered twice; the unassigned nozzle item remains.
 assert.equal(await list.getByRole('option',{name:/Nozzle/}).count(),1);
 const search=page.getByRole('combobox',{name:'Search original items'});
 await search.press('Escape');
 await list.waitFor({state:'hidden'});
 assert.ok(await nozzle.evaluate(node=>document.activeElement===node));
 await nozzle.click();
 await search.fill('NX102');
 await search.press('ArrowDown');
 await search.press('Enter');
 await list.waitFor({state:'hidden'});
 assert.equal(saves,0);
 assert.equal(await page.getByText('Saved',{exact:false}).count(),0);
 const save=alpha.getByRole('button',{name:'Save selection'});
 await save.evaluate(button=>{button.click();button.click()});
 await page.getByText('Saved. Supplier review and prices are up to date.').waitFor();
 await page.getByText('All 12 items ready',{exact:false}).waitFor();
 assert.equal(saves,1);
 assert.equal(matches.find(m=>m.quotationLineId==='a2').requisitionItemId,'i2');
 assert.equal(matches.find(m=>m.quotationLineId==='b1').status,'conflict');
 const beta=page.locator('.supplier-review-supplier').filter({hasText:'Beta'});
 await beta.getByRole('button',{name:'Review'}).click();
 assert.ok(await beta.getByRole('button',{name:'Save selection'}).isDisabled());
 await beta.getByLabel('I checked the difference',{exact:false}).check();
 assert.ok(await beta.getByRole('button',{name:'Save selection'}).isEnabled());
 assert.equal(saves,1);
 await page.reload();
 await page.getByText('All 12 items ready',{exact:false}).waitFor();
 assert.equal(saves,1);
 assert.deepEqual(runtimeErrors,[]);
 console.log('Isolated browser check passed for supplier review search, keyboard controls, saved selection and reload.');
}finally{
 await browser?.close();
 await server.close();
}
