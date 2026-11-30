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
 transform(_source,id){if(id.endsWith('/src/api/apiBaseUrl.js'))return 'export const API_BASE_URL="/browser-api";'},
 configureServer(vite){
  vite.middlewares.use('/quotation-review',async(req,res)=>{
   const html=await vite.transformIndexHtml(req.originalUrl||'/quotation-review',`<!doctype html><div id="root"></div>
<script type="module">
import {createElement} from 'react';
import {createRoot} from 'react-dom/client';
import Comparison from '/src/pages/QuotationComparison.jsx';
import '/src/pages/ProcurementIntake.css';
createRoot(document.getElementById('root')).render(createElement(Comparison,{requisitionId:'browser-fixture'}));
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
   const complete=matches.some(m=>m.quotationLineId==='a2'&&m.status==='matched'&&m.requisitionItemId==='i2');
   const overrides=Object.fromEntries(items.map((item,i)=>[item.id,'a'+(i+1)]));
   data={allocations:items.map(item=>({itemId:item.id,requiredQuantity:'1',options:[],status:!complete&&item.id==='i2'?'missing':'covered'})),
    totals:{currency:'AUD',grandTotal:complete?'120.00':'110.00'},charges:[],limitations:[],
    strategies:{split:{available:false},single:[{quoteId:'a',supplier:'Alpha',available:complete,total:'120.00',reason:'Review nozzle',overrides}]}};
  }else data={items,quotes,lines,matches,matchRevision:'m'+saves,comparison:null};
  await route.fulfill({json:{success:true,data}});
 });
 await page.goto(origin+'/quotation-review');
 const supplier=page.getByLabel('Supplier to review');
 await supplier.selectOption('a');
 await page.getByRole('button',{name:'Review supplier prices'}).click();
 await page.getByText('Alpha cannot cover every item',{exact:false}).waitFor();
 const panel=page.locator('.comparison-exceptions');
 await panel.locator('summary').click();
 assert.equal(await panel.getByText('Other supplier conflict',{exact:false}).count(),0);
 await panel.getByLabel('Show all suppliers').check();
 await panel.getByText('Thread size differs',{exact:false}).waitFor();
 const other=panel.getByRole('button',{name:'Match Other supplier conflict'});
 await other.press('ArrowUp');
 const list=page.getByRole('listbox',{name:'Available original items'});
 await list.waitFor();
 assert.equal(await list.getByRole('option').count(),11);
 assert.ok(await list.evaluate(node=>node.scrollHeight>node.clientHeight));
 await page.waitForFunction(()=>document.querySelector('.comparison-match-menu ul')?.scrollTop>0);
 const search=page.getByRole('combobox',{name:'Search original items'});
 await search.press('Escape');
 await list.waitFor({state:'hidden'});
 assert.ok(await other.evaluate(node=>document.activeElement===node));
 await panel.getByLabel('Show all suppliers').uncheck();

 const nozzle=panel.getByRole('button',{name:'Match Quoted nozzle'});
 await nozzle.click();
 await list.waitFor();
 assert.equal(await list.getByRole('option').count(),1);
 await page.getByRole('heading',{name:'Compare & price'}).click();
 await list.waitFor({state:'hidden'});
 await nozzle.click();
 await search.fill('673901');
 assert.equal(await list.getByRole('option',{name:/Nozzle/}).count(),1);
 await search.fill('NX102');
 await search.press('ArrowDown');
 await search.press('Enter');
 await list.waitFor({state:'hidden'});
 assert.equal(await page.getByText('Alpha cannot cover every item',{exact:false}).count(),0);
 assert.equal(saves,0);
 assert.equal(previews,1);

 const save=panel.getByRole('button',{name:'Save & Continue'});
 await save.evaluate(button=>{button.click();button.click()});
 await page.getByText('Alpha selected. Review the item prices',{exact:false}).waitFor();
 assert.equal(saves,1);
 assert.equal(previews,3);
 assert.equal(await supplier.inputValue(),'a');
 await panel.getByRole('button',{name:'Continue with Alpha'}).waitFor();
 assert.equal(matches.find(m=>m.quotationLineId==='b1').status,'conflict');

 await panel.getByLabel('Show all offers').check();
 await panel.getByRole('button',{name:'Match Alpha product 1',exact:true}).click();
 assert.equal(await list.getByRole('option',{name:'1 · Requested product 1',exact:true}).getAttribute('aria-selected'),'true');
 await list.getByRole('option',{name:'Unassign item'}).click();
 await nozzle.click();
 await list.getByRole('option',{name:'1 · Requested product 1',exact:true}).waitFor();
 assert.equal(await list.getByRole('option',{name:/Nozzle/}).getAttribute('aria-selected'),'true');
 assert.equal(saves,1);
 assert.equal(previews,3);
 assert.deepEqual(runtimeErrors,[]);
 console.log('Isolated browser check passed for preferred-supplier continuation, assignment filtering, search and keyboard controls.');
}finally{
 await browser?.close();
 await server.close();
}
