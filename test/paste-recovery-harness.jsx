import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import axiosClient from '../src/api/axiosClient.js';
import PasteDocumentText from '../src/components/PasteDocumentText.jsx';
import {mergePastedQuotation,mergePastedRequisition,quotationNeedsPaste,requisitionNeedsPaste} from '../src/services/pastedProcurementRecovery.js';
import '../src/pages/ProcurementIntake.css';

axiosClient.defaults.baseURL='/isolated-api';

export function Harness(){
 const requestKind=new URLSearchParams(location.search).get('kind')==='requisition'?'requisition':'quotation';
 const requisition=requestKind==='requisition';
 const [draft,setDraft]=useState({filename:'original.pdf',lines:[],items:[],details:{},warnings:[],defaultCurrency:'',
  statedTotals:{},charges:[],printedTotals:{}});
 const visible=requisition?requisitionNeedsPaste(draft):quotationNeedsPaste(draft);
 const merge=requisition?mergePastedRequisition:mergePastedQuotation;
 return <>
  <output>{draft.filename} · {(requisition?draft.items:draft.lines).length} recovered products</output>
  <button type="button" onClick={()=>setDraft(value=>({...value,commercialTerms:'Edited manually'}))}>Edit draft</button>
  {visible&&<PasteDocumentText intakeId="synthetic-intake" kind={requestKind}
   baseline={draft} onApply={(response,baseline)=>setDraft(value=>value===baseline?merge(value,response):value)}/>}
 </>;
}

createRoot(document.getElementById('root')).render(<Harness/>);
