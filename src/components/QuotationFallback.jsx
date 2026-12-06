import {useCallback,useEffect,useRef,useState} from 'react';
import {getQuotationFallbackKit} from '../api/procurementIntakeApi';
import {downloadBase64Workbook} from '../services/workbookDownload';


export default function QuotationFallback({sourceName,state,busy,onRetry,onManual,onUpload}){
 const [kit,setKit]=useState(null),[kitError,setKitError]=useState(''),[copied,setCopied]=useState('');
 const wanted=useRef(sourceName);
 const load=useCallback(()=>{
  wanted.current=sourceName;setKit(null);setKitError('');setCopied('');
  getQuotationFallbackKit(sourceName).then(value=>{if(wanted.current===sourceName)setKit(value)})
   .catch(()=>{if(wanted.current===sourceName)setKitError('The template and prompt could not be prepared.')});
 },[sourceName]);
 useEffect(()=>{load()},[load]);
 const copy=async()=>{
  try{await navigator.clipboard.writeText(kit.prompt);setCopied('Prompt copied.')}
  catch{setCopied('Copying was blocked. Open "View the prompt" and copy the text.')}
 };
 const body=<>
  <ul>{state.reasons.map(reason=><li key={reason}>{reason}</li>)}</ul>
  <div className="received-actions">
   <button type="button" className="intake-primary" disabled={busy} onClick={onRetry}>Retry conversion</button>
   <button type="button" disabled={busy} onClick={onManual}>{state.failed?'Enter products manually':'Correct the fields below'}</button>
  </div>
  <h4>Or convert it with an external AI tool</h4>
  <p>Nexaport does not send your file anywhere from this panel. You upload it yourself.</p>
  {kitError&&<p role="alert" className="intake-error">{kitError} <button type="button" onClick={load}>Try again</button></p>}
  {!kit&&!kitError&&<p role="status">Preparing the template and prompt…</p>}
  {kit&&<ol>
   <li><span>Download the blank import template.</span><button type="button" onClick={()=>downloadBase64Workbook(kit.template,kit.templateFilename)}>Download import template</button><small>{kit.templateFilename}</small></li>
   <li><span>Open {kit.tool.name} and sign in.</span><a href={kit.tool.url} target="_blank" rel="noopener noreferrer">Open {kit.tool.name}</a><small>{kit.tool.setup} {kit.tool.limits}</small><small>{kit.tool.privacy}</small></li>
   <li><span>Attach both files: the original quotation <strong>{sourceName}</strong> and <strong>{kit.templateFilename}</strong>.</span></li>
   <li><span>Paste the prompt and send it.</span><button type="button" onClick={copy}>Copy conversion prompt</button>{copied&&<small role="status">{copied}</small>}<details><summary>View the prompt</summary><textarea readOnly rows={10} aria-label="Conversion prompt" value={kit.prompt}/></details></li>
   <li><span>Download the completed file.</span><small>{kit.completedFilename}</small></li>
   <li><label>Upload completed template<input type="file" accept=".xlsx" disabled={busy} onChange={event=>{const selected=event.target.files?.[0];event.target.value='';if(selected)onUpload(selected)}}/></label></li>
   <li><span>Check every flagged field against the original quotation before saving.</span></li>
  </ol>}
 </>;
 return state.failed?
  <section className="quotation-fallback" aria-label="Conversion help"><h3>{state.title}</h3>{body}</section>:
  <details className="quotation-fallback" open={state.attention||undefined}><summary><strong>{state.title}</strong> Retry, correct it here, or use the import template.</summary>{body}</details>;
}
