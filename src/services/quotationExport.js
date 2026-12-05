import {extractedDetailsForSave} from './quotationDocumentDetails.js';
import {structuredQuotationPayload} from './structuredQuotationPayload.js';

// Everything on the review screen, including gaps: the workbook carries them back as review notes.
export function reviewedExportPayload(draft,supplierName){
 return {...structuredQuotationPayload(draft,{supplierName:supplierName||'',finalize:false}),
  filename:draft.filename||null,
  sourceRfqReference:draft.rfqReference||null,
  extractedDetails:extractedDetailsForSave(draft)};
}
