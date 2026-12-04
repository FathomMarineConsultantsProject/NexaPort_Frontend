import test from 'node:test';
import assert from 'node:assert/strict';
import {extractSupplierQuotation} from '../src/workers/quotationNormalize.js';
import {xlsxDocument} from '../src/workers/xlsxSource.js';
import {proposeMatches} from './fixtures/backend-matcher/procurementItemMatching.js';
import {offersFrom,pdfDocument,quotationPdf,quotationXlsx,requisitionItems} from './fixtures/documents.js';
import {supplierQuotations} from './fixtures/supplierQuotations.js';

test('synthetic PDF and XLSX quotations extract their rows and charges, then match their own items',async()=>{
 const [a,b,c]=supplierQuotations();
 const results=[
  extractSupplierQuotation(await pdfDocument(quotationPdf(a))),
  extractSupplierQuotation(await xlsxDocument(await quotationXlsx(b))),
  extractSupplierQuotation(await pdfDocument(quotationPdf(c))),
 ];
 assert.deepEqual(results.map(r=>r.lines.length),[38,25,40]);
 assert.deepEqual(results.map(r=>r.defaultCurrency),['USD','EUR','JPY']);
 assert.deepEqual(results.map(r=>r.charges.map(charge=>charge.kind)),[['freight','handling'],['freight','handling'],['freight','handling']]);
 assert.equal(results[1].lines.filter(line=>line.unitPrice&&line.clientItemNumber).length,25);
 assert.deepEqual(results[1].lines[0].sourceCells.slice(0,2),['A12','B12']);
 assert.deepEqual(results.map(r=>r.statedTotals[r.defaultCurrency]),[a.total,b.total,c.total]);
 assert.deepEqual(results[1].lines.map(line=>line.statedLineTotal),b.lines.map(line=>(line.total/100).toFixed(2)));
 assert.deepEqual([results[1].quotationDate,results[1].expiryDate,results[1].supplierName],['2026-11-16','2026-12-16','Synthetic Supplier B (DEMO)']);
 assert.equal(new Set(results[2].lines.map(line=>line.clientItemNumber)).size,40);
 // Items without a source conflict, so every quoted line has exactly one safe answer.
 const originals=requisitionItems.map(item=>({id:`item-${item.number}`,client_item_number:item.number,raw_json:{clientItemNumber:item.number,description:item.description,impaCode:item.reference.replace(/\D/g,'').match(/^\d{6}$/)?.[0]||'',makerReference:item.reference,drawingPosition:item.drawing,quantity:item.quantity,uom:item.uom},corrections_json:{}}));
 const offers=results.flatMap((result,s)=>offersFrom(result,`supplier-${s}`));
 const matches=proposeMatches(originals,offers);
 assert.equal(matches.length,103);
 assert.equal(matches.filter(match=>match.status==='matched').length,103);
 assert.ok(matches.every(match=>match.requisitionItemId===`item-${offers.find(offer=>offer.id===match.quotationLineId).client_item_number}`));
});
