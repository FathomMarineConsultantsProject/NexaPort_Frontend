// Builds small synthetic source documents in memory, so the extraction tests need no outside files.
// Every name, number and price here is invented; no customer or supplier content belongs in this folder.
import {Buffer} from 'node:buffer';
import JSZip from 'jszip';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import {pdfLines} from '../../src/workers/pdfTextRows.js';

const pdfText = value => String(value).replace(/[\\()]/g, '\\$&');

// pages: [[row]], row: [[x, text]]. Rows run down the page with enough spacing to stay separate.
export function pdfBytes(pages) {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', null, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  const kids = pages.map(rows => {
    const stream = rows.flatMap((row, index) => row.map(([x, text]) => `BT /F1 5 Tf ${x} ${800 - index * 24} Td (${pdfText(text)}) Tj ET`)).join('\n');
    objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${objects.length} 0 R >>`);
    return `${objects.length} 0 R`;
  });
  objects[1] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${kids.length} >>`;
  let body = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => { const at = body.length; body += `${index + 1} 0 obj\n${object}\nendobj\n`; return at; });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map(at => `${String(at).padStart(10, '0')} 00000 n \n`).join('')}`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, 'latin1');
}

export async function pdfDocument(bytes) {
  const task = pdfjs.getDocument({data: new Uint8Array(bytes), useSystemFonts: true}), pdf = await task.promise, blocks = [];
  for (let page = 1; page <= pdf.numPages; page++) blocks.push(...pdfLines((await (await pdf.getPage(page)).getTextContent()).items, page));
  await task.destroy();
  return {fileType: 'pdf', blocks, metadata: {pageCount: pdf.numPages}, extractionMethod: 'text'};
}

const xmlText = value => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const column = index => String.fromCharCode(65 + index);

// rows: [[cell]], starting at row 1; empty rows keep their row number.
export async function xlsxBytes(rows) {
  const zip = new JSZip();
  const sheet = rows.map((row, r) => `<row r="${r + 1}">${row.map((value, c) => value === '' ? '' : `<c r="${column(c)}${r + 1}" t="inlineStr"><is><t>${xmlText(value)}</t></is></c>`).join('')}</row>`).join('');
  zip.file('xl/workbook.xml', '<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Quotation" sheetId="1" r:id="rId1"/></sheets></workbook>');
  zip.file('xl/_rels/workbook.xml.rels', '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>');
  zip.file('xl/worksheets/sheet1.xml', `<worksheet><sheetData>${sheet}</sheetData></worksheet>`);
  return zip.generateAsync({type: 'nodebuffer'});
}

// 40 invented requisition items. Items 5 and 6 share a code and differ in mesh; item 6's own
// drawing and notes disagree, which the matcher must leave for a buyer to review.
const nouns = ['DECK BRUSH', 'PAINT SCRAPER', 'SAFETY GOGGLES', 'WOVEN WIRE CLOTH', 'WOVEN WIRE CLOTH', 'WOVEN WIRE CLOTH',
  'CHIPPING HAMMER', 'HAND TROWEL', 'GREASE GUN', 'OIL FUNNEL', 'PIPE WRENCH', 'FEELER GAUGE', 'WIRE BRUSH', 'PUTTY KNIFE',
  'CABLE REEL', 'HAND LAMP', 'FIRE BLANKET', 'EYE WASH BOTTLE', 'EAR DEFENDERS', 'DUST MASK', 'RIGGER GLOVES', 'BOILER SUIT',
  'MOORING SHACKLE', 'SNATCH BLOCK', 'CARGO HOOK', 'BUCKET GALVANISED', 'MOP HEAD', 'BROOM HANDLE', 'CHALK LINE',
  'MEASURING TAPE', 'SPIRIT LEVEL', 'BOLT CUTTER', 'TIN SNIPS', 'GLOVE CLIPS', 'BATTERY TORCH', 'PADLOCK BRASS',
  'DOOR WEDGE', 'ROPE LADDER HOOK', 'SOUNDING WEIGHT', 'SIGNAL WHISTLE'];
export const requisitionItems = nouns.map((noun, index) => {
  const number = index + 1;
  const code = number === 5 || number === 6 ? '99 10 01' : number === 34 ? '0000-1234' : `55 ${String(number).padStart(2, '0')} 01`;
  return {number: String(number), quantity: String(number % 9 + 1), uom: number >= 4 && number <= 6 ? 'm' : 'pcs',
    description: number >= 4 && number <= 6 ? `${noun} (STAINLESS STEEL)` : `${noun} TYPE ${number}`,
    reference: number === 4 ? '99 09 01' : code,
    drawing: number === 4 ? '40X40MM' : number === 5 ? '20X20MM' : number === 6 ? '10X10MM' : '',
    notes: number === 6 ? 'MESH SIZE 10 X 10 LINEAR INCH - 900MM BY 5000MM' : ''};
});

export function requisitionPdf() {
  const pages = [];
  for (let start = 0; start < requisitionItems.length; start += 12) {
    const rows = [[[40, 'Item Qty UOM Description Reference Position Price']]];
    for (const item of requisitionItems.slice(start, start + 12)) {
      rows.push([[40, item.number], [72, item.quantity], [92, item.uom], [122, item.description], [250, item.reference],
        ...(item.drawing ? [[335, item.drawing]] : []), [440, '0.00']]);
      if (item.notes) rows.push([[122, `Order Line Notes ${item.notes}`]]);
    }
    pages.push(rows);
  }
  return pdfBytes(pages);
}

export const quotedDescription = item => [item.description, `Ref ${item.reference}`, item.drawing && `Drawing ${item.drawing}`].filter(Boolean).join(' | ');
const cents = value => (value / 100).toFixed(2);

// items: requisition items in the supplier's order; every unit price is a whole number of cents.
export function quotation(items, {supplier, reference, currency, freight = 2500, handling = 1000, price = item => 100 + Number(item.number) * 25}) {
  const lines = items.map(item => ({item, unit: price(item), total: price(item) * Number(item.quantity)}));
  const total = lines.reduce((sum, line) => sum + line.total, freight + handling);
  const head = [`Supplier: ${supplier}`, `Quotation Ref: ${reference}`, 'Date: 2026-11-16', 'Valid until: 2026-12-16', `Currency: ${currency}`];
  const tail = [`Freight ${currency} ${cents(freight)}`, `Handling ${currency} ${cents(handling)}`, `Grand total ${currency} ${cents(total)}`];
  return {lines, total: cents(total), head, tail, currency, freight: cents(freight), handling: cents(handling)};
}

export function quotationPdf(quote) {
  const rows = quote.lines.map(({item, unit, total}) => [[30, `${item.number} ${quotedDescription(item)} ${item.quantity} ${item.uom} ${quote.currency} ${cents(unit)} ${cents(total)}`]]);
  const pages = [];
  for (let start = 0; start < rows.length; start += 15) pages.push(rows.slice(start, start + 15));
  pages[0] = [...quote.head.map(text => [[30, text]]), [[30, 'Client Item Description Qty UOM Currency Unit Price Total']], ...pages[0]];
  pages.push(quote.tail.map(text => [[30, text]]));
  return pdfBytes(pages);
}

// A conventional priced table with one column per field, as a backend reader expects it.
export function quotationTablePdf(quote) {
  const header = [[30, 'Item'], [70, 'Description'], [300, 'Qty'], [340, 'Unit'], [390, `Unit Price (${quote.currency})`], [480, `Line Total (${quote.currency})`]];
  const rows = quote.lines.map(({item, unit, total}) => [[30, item.number], [70, item.description], [300, item.quantity], [340, item.uom], [390, cents(unit)], [480, cents(total)]]);
  const subtotal = cents(quote.lines.reduce((sum, line) => sum + line.total, 0));
  const pages = [];
  for (let start = 0; start < rows.length; start += 20) pages.push([header, ...rows.slice(start, start + 20)]);
  pages[0] = [...quote.head.map(text => [[30, text]]), ...pages[0]];
  pages.at(-1).push(...[`Subtotal ${quote.currency} ${subtotal}`, ...quote.tail].map(text => [[300, text]]));
  return pdfBytes(pages);
}

export function quotationXlsx(quote) {
  const [supplier, reference] = quote.head.map(text => text.split(': ')[1]);
  const rows = [['Supplier', supplier], ['Quotation Ref', reference], ['Date', '2026-11-16'], ['Valid until', '2026-12-16'], ['Currency', quote.currency]];
  while (rows.length < 10) rows.push([]);
  rows.push(['Client Item No', 'Description', 'Qty', 'UOM', 'Currency', 'Unit Price', 'Line Total']);
  for (const {item, unit, total} of quote.lines) rows.push([item.number, quotedDescription(item), item.quantity, item.uom, quote.currency, cents(unit), cents(total)]);
  rows.push([`Freight ${quote.currency} ${quote.freight}`], [`Handling ${quote.currency} ${quote.handling}`], [`Grand total ${quote.currency} ${quote.total}`]);
  return xlsxBytes(rows);
}

export const offersFrom = (result, source = 'quote') => result.lines.map((line, index) => ({id: `${source}-line-${index + 1}`, revision_id: `${source}-revision`,
  client_item_number: line.clientItemNumber, description: line.description, impa_code: line.impaCode, maker_reference: line.makerReference,
  quantity: line.quantity, uom: line.uom, currency: line.currency, unit_price: line.unitPrice}));
