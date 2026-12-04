// Cross-repository checks. Run with NEXAPORT_BACKEND_DIR pointing at a NexaPort_Backend checkout that has
// its npm and Python dependencies installed: npm run test:contract
import test from 'node:test';
import assert from 'node:assert/strict';
import process from 'node:process';
import {spawnSync} from 'node:child_process';
import {existsSync,readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {normalizeLocalQuotation} from '../src/services/localQuotationExtraction.js';
import {structuredQuotationPayload} from '../src/services/structuredQuotationPayload.js';
import {quotationTablePdf} from '../test/fixtures/documents.js';
import {supplierQuotations} from '../test/fixtures/supplierQuotations.js';

assert.ok(process.env.NEXAPORT_BACKEND_DIR,'Set NEXAPORT_BACKEND_DIR to a NexaPort_Backend checkout');
const backend=resolve(process.env.NEXAPORT_BACKEND_DIR);
assert.ok(existsSync(join(backend,'src/services/procurementItemMatching.js')),`No backend found at ${backend}`);
const load=path=>import(pathToFileURL(join(backend,path)).href);
const text=path=>readFileSync(path,'utf8').replace(/\r\n/g,'\n');

test('the matcher copy used by the frontend tests is the backend matcher',()=>{
 for(const name of ['procurementItemMatching.js','procurementProductNormalization.js','procurementSpecificationMatching.js'])
  assert.equal(text(new URL(`../test/fixtures/backend-matcher/${name}`,import.meta.url)),text(join(backend,'src/services',name)),`${name} differs: copy it from the backend and rerun npm test`);
});

test('quotation PDFs read by the backend map into the editor and finalize once their rows are confirmed',async()=>{
 const {validateStructuredQuotation,reconcileStructuredQuotation}=await load('src/services/procurementStructuredQuotationService.js');
 for(const expected of supplierQuotations()){
  const bytes=quotationTablePdf(expected);
  const python=spawnSync(process.env.PYTHON_EXECUTABLE||'python',['-m','quotation_python.runner'],{cwd:backend,input:bytes,encoding:'utf8',maxBuffer:4*1024*1024,env:{...process.env,PYTHONDONTWRITEBYTECODE:'1'}});
  assert.equal(python.status,0,python.stderr);
  const quote=normalizeLocalQuotation(JSON.parse(python.stdout));
  assert.equal(quote.lines.length,expected.lines.length);
  assert.equal(quote.defaultCurrency,expected.currency);
  assert.equal(Number(quote.statedTotals[expected.currency]),Number(expected.total));
  assert.deepEqual(quote.lines.map(row=>row.supplierLineNumber),expected.lines.map(({item})=>item.number));
  assert.deepEqual(quote.lines.map(row=>Number(row.statedLineTotal)),expected.lines.map(({total})=>total/100));
  assert.equal(quote.charges.length,2);
  // Build the save body exactly as the editor does.
  const body=structuredQuotationPayload({...quote,filename:'synthetic.pdf',mimeType:'application/pdf',byteSize:bytes.length,sha256:'a'.repeat(64)},{requestKey:'11111111-1111-4111-8111-111111111111',supplierName:quote.supplierName,finalize:true});
  const reconcile=payload=>reconcileStructuredQuotation(validateStructuredQuotation(payload));
  // Nothing but the buyer's row confirmation may be outstanding, and without it the quotation stays blocked.
  const unconfirmed=reconcile(body);
  assert.deepEqual([...new Set(unconfirmed.issues.map(issue=>issue.code))].filter(code=>code!=='SOURCE_REVIEW'),[],JSON.stringify(unconfirmed.issues));
  assert.equal(unconfirmed.canFinalize,unconfirmed.issues.length===0);
  const confirmed=reconcile({...body,lines:body.lines.map(line=>({...line,reviewStatus:'corrected',reviewConfirmed:true}))});
  assert.equal(confirmed.canFinalize,true,JSON.stringify(confirmed.issues));
 }
});
