import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {normalizeLocalQuotation,validateBackendExtractionResponse} from '../src/services/localQuotationExtraction.js';
import {xlsxDocument} from '../src/workers/xlsxSource.js';
import {extractSupplierQuotation} from '../src/workers/quotationNormalize.js';
import {quotationXlsx} from './fixtures/documents.js';
import {supplierQuotations} from './fixtures/supplierQuotations.js';

const fixture=new URL('./fixtures/extractorResponse.json',import.meta.url);
test('uniform source-backed prices populate the header currency without changing mixed currency',()=>{
 const source={pageCount:1,currency:null,supplierName:'Fixture Supplier',lines:[{lineNumber:1,sourcePage:1,sourceEvidence:'USD 12.00',description:'Valve',quantity:'1',unit:'EA',currency:'USD',unitPrice:'12.00',lineTotal:'12.00'}],warnings:[],statedTotals:{total:'12.00'},charges:[],valid:true};
 assert.equal(normalizeLocalQuotation(source).defaultCurrency,'USD');
 assert.equal(normalizeLocalQuotation({...source,lines:[...source.lines,{...source.lines[0],lineNumber:2,currency:'EUR'}]}).defaultCurrency,'');
});
test('an extractor response maps to quotation editor and revision fields',()=>{
 const source=JSON.parse(readFileSync(fixture));
 const quote=normalizeLocalQuotation({...source,supplierName:'Synthetic Industrial Supplies',quotationDate:'2026-11-17',expiryDate:'2026-12-17'});
 assert.equal(quote.lines.length,26);
 assert.deepEqual([quote.supplierName,quote.supplierQuotationReference,quote.defaultCurrency],['Synthetic Industrial Supplies','SYNQ000000001','AUD']);
 assert.deepEqual([quote.lines[7].quantity,quote.lines[7].uom,quote.lines[7].unitPrice,quote.lines[7].statedLineTotal],['24.00','EACH','52.00','1248.00']);
 assert.match(quote.lines[7].description,/1 ROW$/);
 assert.equal(quote.lines[7].sourcePage,1);
 assert.equal(quote.lines[7].supplierLineNumber,'8');
 assert.deepEqual(quote.charges.map(c=>[c.kind,c.amount]),[['freight','18.00'],['tax','299.10']]);
 assert.deepEqual(quote.statedTotals,{AUD:'3290.10'});
 assert.deepEqual(quote.warnings,[]);
});

test('unexpected successful backend payload cannot enter the quotation editor',()=>{
 assert.throws(()=>validateBackendExtractionResponse({success:true,data:{lines:[]}}),/incomplete response/);
 assert.equal(validateBackendExtractionResponse({lines:[],warnings:[],pageCount:3,statedTotals:{}}).lines.length,0);
});

test('a synthetic Excel quotation retains its browser extraction path',async()=>{
 const quote=supplierQuotations()[2];
 const result=extractSupplierQuotation(await xlsxDocument(await quotationXlsx({...quote,currency:'EUR'})));
 assert.equal(result.lines.length,40);
 assert.equal(result.defaultCurrency,'EUR');
 assert.equal(result.statedTotals.EUR,quote.total);
});
