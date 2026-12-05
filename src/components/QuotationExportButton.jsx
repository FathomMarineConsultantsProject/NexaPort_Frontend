import {useState} from 'react';
import {exportReviewedQuotation} from '../api/procurementIntakeApi';
import {reviewedExportPayload} from '../services/quotationExport';
import {downloadBase64Workbook} from '../services/workbookDownload';

export default function QuotationExportButton({requisitionId,draft,supplierName,disabled}){
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const download=async()=>{
  setBusy(true);setMessage('');
  try{
   const file=await exportReviewedQuotation(requisitionId,reviewedExportPayload(draft,supplierName));
   downloadBase64Workbook(file.workbook,file.filename);
   setMessage('Downloaded '+file.filename);
  }catch(error){setMessage(error?.response?.data?.message||'The workbook could not be created. Try again.')}
  finally{setBusy(false)}
 };
 return <><button type="button" disabled={disabled||busy||!draft.lines.length} onClick={download}>{busy?'Preparing workbook…':'Download as Nexaport Excel'}</button>{message&&<small role="status">{message}</small>}</>;
}
