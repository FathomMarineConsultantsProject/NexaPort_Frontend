import {useEffect,useRef,useState} from 'react';
import {Send} from 'lucide-react';
import {extractPastedProcurementText} from '../api/procurementIntakeApi';

const LIMIT=32000;
const labels={
 supplierName:'Supplier',issuerName:'Issuer',buyerName:'Buyer',quotationReference:'Quotation reference',rfqReference:'RFQ reference',
 requisitionReference:'Requisition reference',title:'Title',quotationDate:'Document date',expiryDate:'Expiry',
 deliveryDate:'Delivery date',deliveryInstructions:'Delivery instructions',vesselName:'Vessel',imoNumber:'IMO',currency:'Currency',commercialTerms:'Commercial terms',
};

export default function PasteDocumentText({intakeId,kind,baseline,onApply}){
 const [text,setText]=useState('');
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [preview,setPreview]=useState(null);
 const running=useRef(null);
 useEffect(()=>()=>running.current?.abort(),[]);

 const extract=async event=>{
  event.preventDefault();
  if(running.current||!text.trim()||text.length>LIMIT)return;
  const controller=new AbortController();
  running.current=controller;
  setBusy(true);
  setError('');
  setPreview(null);
  try{
   const recovered=await extractPastedProcurementText(intakeId,text,kind,controller.signal);
   if(!controller.signal.aborted)setPreview({recovered,baseline});
  }catch(err){
   if(!controller.signal.aborted)setError(err.response?.data?.message||'Could not extract the pasted text. Try a smaller excerpt.');
  }finally{
   if(running.current===controller){
    running.current=null;
    if(!controller.signal.aborted)setBusy(false);
   }
  }
 };

 const recovered=preview?.recovered;
 const totals=Object.entries(recovered?.statedTotals||{}).filter(([,value])=>value!=null);
 const metadata=Object.entries(labels).filter(([key])=>recovered?.[key]);
 const canApply=Boolean(recovered?.lines.length||recovered?.unlinkedOffer||metadata.length||totals.length||recovered?.charges.length);
 const stale=preview&&baseline!==preview.baseline;
 const apply=()=>{
  if(!canApply||stale)return;
  onApply(recovered,preview.baseline);
  setPreview(null);
  setText('');
 };
 return <section className="intake-section intake-paste">
  <h3>Paste Document Text</h3>
  <p>Paste the section that contains the missing products, references or amounts. Review the results before applying them.</p>
  <form onSubmit={extract}>
   <label>Document text<textarea rows={9} maxLength={LIMIT} disabled={busy} value={text}
    onChange={event=>{setText(event.target.value);setPreview(null);setError('')}}/></label>
   <div className="intake-paste-actions">
    <small>{text.length.toLocaleString()} / {LIMIT.toLocaleString()} characters</small>
    <button className="intake-primary" type="submit" disabled={busy||!text.trim()}><Send size={15} aria-hidden="true"/> Extract</button>
   </div>
  </form>
  {busy&&<p role="status">Extracting pasted text…</p>}
  {error&&<p className="intake-error" role="alert">{error}</p>}
  {recovered&&<div className="intake-paste-preview">
   <h4>Recovered data</h4>
   {recovered.lines.length>0&&<ol>{recovered.lines.map((row,index)=><li key={row.sourceCells?.join(',')||index}>
    <strong>{row.description}</strong> {[row.quantity,row.unit,row.unitPrice&&'at '+row.unitPrice].filter(Boolean).join(' ')}
    <details><summary>Source text</summary><p>{row.sourceEvidence}</p></details>
   </li>)}</ol>}
   {recovered.unlinkedOffer&&<p>Offered reference <strong>{recovered.unlinkedOffer.supplierPartNumber}</strong>{recovered.unlinkedOffer.unitPrice&&<> · {recovered.unlinkedOffer.currency} {recovered.unlinkedOffer.unitPrice} per unit</>}. The reply leaves the product description unspecified.</p>}
   {(metadata.length>0||totals.length>0||recovered.charges.length>0)&&<dl>
    {metadata.map(([key,label])=><div key={key}><dt>{label}</dt><dd>{recovered[key]}</dd></div>)}
    {totals.map(([key,amount])=><div key={key}><dt>{key==='includedTax'?'Included tax':key}</dt><dd>{amount}</dd></div>)}
    {recovered.charges.map((charge,index)=><div key={index}><dt>{charge.kind}</dt><dd>{charge.amount}</dd></div>)}
   </dl>}
   {recovered.warnings.map(warning=><p key={warning.code} role="status">{warning.message}</p>)}
   {!canApply&&!recovered.warnings.length&&<p role="status">No source-backed fields were found.</p>}
   {stale&&<p role="status">The draft changed. Extract again before applying these results.</p>}
   {canApply&&<button className="intake-primary" type="button" disabled={stale} onClick={apply}>Apply Recovered Data</button>}
  </div>}
 </section>;
}
