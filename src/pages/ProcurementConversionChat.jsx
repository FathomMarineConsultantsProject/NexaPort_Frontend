import {useEffect,useRef,useState} from 'react';
import {Link,useNavigate,useParams} from 'react-router-dom';
import api from '../api/axiosClient.js';
import {postConversionTurn} from '../api/procurementConversionUpload.js';
import './ProcurementChatPilot.css';

const endpoint = '/procurement/conversion-chat';
const page = '/procurement/chat-pilot/convert';
const errorText = error => error.response?.data?.message || error.message;
const targets = {request:'RFQ list',quotation:'Supplier quotation'};

function DraftPreview({draft}) {
  return <section aria-label="Conversion preview">
    <h3>{draft.forSupplier ? 'Supplier quotation form' : targets[draft.target]} · {draft.lines.length} lines</h3>
    {draft.validation?.recognized && <p>Template recognized by the manual importer · {draft.validation.manualRows} rows read.
      {draft.validation.importReady ? ' Ready to open as a manual draft.' : ' Review the outstanding fields before importing.'}</p>}
    <p>{draft.forSupplier ? 'Send this unpriced form to the supplier to complete.' :
      'Check the extracted data against the original source before finalizing.'}</p>
    <dl>{Object.entries(draft.fields).filter(([,value])=>value).map(([field,value])=><div key={field}>
      <dt>{field.replace(/([A-Z])/g,' $1')}</dt><dd>{value}</dd>
    </div>)}</dl>
    {draft.fieldCorrections?.length > 0 && <ul aria-label="Buyer corrections">{draft.fieldCorrections.map((edit,index)=>
      <li key={index}>{edit.field}: {edit.original || 'blank'} → {edit.value || 'blank'} (buyer correction)</li>)}</ul>}
    {draft.warnings.length > 0 && <details open><summary>Fields and source sections to review ({draft.warnings.length})</summary>
      <ul>{draft.warnings.map(({location,message},index)=><li key={index}>{location && location+' · '}{message}</li>)}</ul>
    </details>}
    <details open><summary>Items and source evidence</summary>
      <div className="pilot-comparison-scroll"><table>
        <thead><tr><th>Item</th><th>Product</th><th>Quantity / unit</th>{draft.target==='quotation' && <th>Offer</th>}<th>Source</th></tr></thead>
        <tbody>{draft.lines.map((row,index)=><tr key={row.stableLineId+':'+index}>
          <td>{row.item || '—'}<br/><small>{row.stableLineId}</small></td>
          <td>{row.description}<div>{[row.impaCode && 'IMPA '+row.impaCode,row.makerReference].filter(Boolean).join(' · ')}</div></td>
          <td>{row.quantity ?? '—'} {row.uom}</td>
          {draft.target==='quotation' && <td>{row.quoteStatus || (draft.forSupplier ? 'Supplier to complete' : 'Status blank')}<br/>{row.unitPrice == null ? 'Price blank' : (row.currency || draft.fields.currency || '')+' '+row.unitPrice}
            {row.packBasis && <div>{row.packBasis}</div>}{row.lineDiscount != null && <div>Discount {row.lineDiscount}</div>}
            {row.lineTotal != null && <div>Printed line total {row.lineTotal}</div>}</td>}
          <td>{row.location}{row.sourceEvidence && <details><summary>Original evidence</summary>{row.sourceEvidence}</details>}
            {row.buyerChanges && <div style={{whiteSpace:'pre-line'}}>{row.buyerChanges}</div>}</td>
        </tr>)}</tbody>
      </table></div>
    </details>
    {draft.target==='quotation' && <details><summary>Order charges and printed totals</summary>
      {draft.forSupplier && <p>Freight and totals are blank for the supplier to fill in.</p>}
      <ul>{draft.charges.map((charge,index)=><li key={index}>{charge.label || charge.kind} · {charge.currency} {charge.amount ?? 'Blank'} {charge.location}</li>)}
        {Object.entries(draft.printedTotals).map(([label,amount])=><li key={label}>Printed {label==='total' ? 'grand total' : label} · {draft.fields.currency} {amount ?? 'Blank'}</li>)}</ul>
    </details>}
  </section>;
}

function Conversion({id,onActivity}) {
  const navigate = useNavigate();
  const input = useRef(null);
  const [record,setRecord] = useState(null);
  const [file,setFile] = useState(null);
  const [target,setTarget] = useState('');
  const [instruction,setInstruction] = useState('');
  const [email,setEmail] = useState('');
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [options,setOptions] = useState(null);
  const [requisition,setRequisition] = useState('');
  const lastSubmission = useRef(null);
  const path = endpoint+'/'+id;

  useEffect(()=>{
    const controller = new AbortController();
    api.get(path,{signal:controller.signal}).then(response=>{
      setRecord(response.data.data);
      setTarget(response.data.data.target || '');
    })
      .catch(error=>{if(!controller.signal.aborted)setError(errorText(error))});
    return ()=>controller.abort();
  },[path]);
  const last = record?.turns.at(-1);
  async function send(local=false) {
    const body = local && !instruction.trim() ? last?.instruction || '' : instruction.trim();
    const previous = lastSubmission.current;
    const requestId = previous && previous.body===body && previous.file===file && previous.email===email && previous.local===local && previous.target===target ?
      previous.requestId : crypto.randomUUID();
    lastSubmission.current = {body,file,email,local,target,requestId};
    setBusy(true);
    setError('');
    try {
      const response = await postConversionTurn(api,path,{requestId,instruction:body,target,local,file,email:email.trim()});
      const updated = response.data.data;
      setRecord(updated);
      setTarget(updated.target || target);
      lastSubmission.current = null;
      if (updated.turns.at(-1)?.status === 'converted') setInstruction('');
      if (updated.filename) {
        setEmail('');setFile(null);
        if (input.current) input.current.value='';
      }
      onActivity();
    } catch (error) {
      const source = file?.name || (email.trim() ? 'Pasted email' : record?.filename);
      setError([source,errorText(error)].filter(Boolean).join(' · '));
    }
    finally {setBusy(false);}
  }

  async function download(resource) {
    setError('');
    try {
      const response = await api.get(path+'/download/'+resource,{responseType:'blob'});
      const url = URL.createObjectURL(response.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = resource==='source' ? (record.filename==='Pasted email' ? 'Pasted email.txt' : record.filename) :
        record.draft.target==='request' ? 'NexaPort_RFQ_Request.xlsx' : 'NexaPort_Supplier_Quotation.xlsx';
      link.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    } catch (error) {setError(errorText(error));}
  }

  async function handoff() {
    setError('');
    setBusy(true);
    try {
      if (record.draft.target==='quotation' && options===null) {
        const response = await api.get(path+'/destinations');
        setOptions(response.data.data);
        return;
      }
      const {data:{data:destination}} = await api.post(path+'/handoff',{revisionId:record.revisionId,requisitionId:requisition || undefined});
      navigate('/procurement/requisitions/'+destination.requisitionId+
        (destination.quoteId ? '?draftQuote='+destination.quoteId+'#received-quotations' : ''));
    } catch (error) {setError(errorText(error));}
    finally {setBusy(false);}
  }

  return <section className="pilot-rfq-chat" aria-label="Document conversion">
    <header><h2>Convert a document</h2></header>
    <div className="pilot-rfq-history">
      {error && <p role="alert">{error}</p>}
      {record?.filename && <p>Source: {record.filename} <button type="button" onClick={()=>download('source')}>Download original</button></p>}
      <ol className="pilot-rfq-messages">{record?.turns.map(turn=><li key={turn.id}>
        <strong>Buyer</strong><p>{turn.instruction}</p><strong>Conversion assistant</strong><p>{turn.reply}</p>
        <small>Provider: {turn.provider.state==='completed' ? 'Groq completed' : turn.provider.state==='local' ?
          'Local reader selected' : turn.provider.attempted ? 'Groq request failed' : 'Groq unavailable'}</small>
        {turn.status && <div>Conversion: {turn.status==='converted' ? 'Workbook prepared' :
          turn.status==='needs_target' ? 'Choose a target' : 'Workbook could not be prepared for this turn'}</div>}
      </li>)}</ol>
      {record?.draft && <>
        <DraftPreview draft={record.draft}/>
        <div className="pilot-rfq-actions">
          <button type="button" disabled={busy} onClick={()=>download('workbook')}>Download XLSX</button>
          {record.draft.target==='quotation' && options!==null && <label>Manual requisition
            <select value={requisition} onChange={event=>setRequisition(event.target.value)}>
              <option value="">Choose a requisition</option>
              {options.map(option=><option key={option.id} value={option.id}>{option.label}</option>)}
            </select>
          </label>}
          {!record.draft.forSupplier && <button type="button" disabled={busy || !record.draft.validation?.importReady ||
            record.draft.target==='quotation' && options!==null && !requisition} onClick={handoff}>Use in manual procurement</button>}
        </div>
        {record.draft.target==='quotation' && options?.length===0 && <p>Save the request items in a manual requisition before adding its quotation.</p>}
      </>}
    </div>
    <form className="pilot-rfq-composer" onSubmit={event=>{event.preventDefault();void send();}}
      onDragOver={event=>event.preventDefault()} onDrop={event=>{event.preventDefault();if(!busy && !record?.filename && !email.trim())setFile(event.dataTransfer.files[0] || null);}}>
      {!record?.filename && !file && <label>Paste an email<textarea value={email} maxLength={32000} rows={2} disabled={busy}
        onChange={event=>setEmail(event.target.value)}/></label>}
      <div className="pilot-rfq-actions">
        {!record?.filename && <label>Attach document<input ref={input} type="file" disabled={busy || Boolean(email.trim())}
          accept=".pdf,.docx,.xls,.xlsx,.csv,.doc,.eml,.txt,.png,.jpg,.jpeg,.tif,.tiff"
          onChange={event=>setFile(event.target.files[0] || null)}/></label>}
        <label>Convert to <select value={target} disabled={busy} onChange={event=>{setTarget(event.target.value);setOptions(null);setRequisition('');}}>
          <option value="">Choose a template</option>
          <option value="request">RFQ list</option>
          <option value="quotation">Supplier quotation</option>
        </select></label>
      </div>
      {file && <p>{file.name} <button type="button" disabled={busy} onClick={()=>{setFile(null);input.current.value='';}}>Remove</button></p>}
      <label>Instruction (optional)<textarea value={instruction} maxLength={4000} rows={2} disabled={busy}
        placeholder='Convert this to our RFQ template' onChange={event=>setInstruction(event.target.value)}/></label>
      <div className="pilot-rfq-actions">
        <button type="submit" className="intake-primary" disabled={busy || !record || !(record.filename || file || email.trim()) ||
          !(target || instruction.trim())}>{busy ? 'Working…' : record?.draft?.target===target && instruction.trim() ? 'Send' : 'Convert'}</button>
        {last?.provider.state==='unavailable' && <button type="button" disabled={busy || !record.filename} onClick={()=>send(true)}>Convert locally</button>}
      </div>
    </form>
  </section>;
}

export default function ProcurementConversionChat() {
  const {conversionId} = useParams();
  const navigate = useNavigate();
  const [records,setRecords] = useState([]);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [revision,setRevision] = useState(0);
  const refresh = ()=>setRevision(value=>value+1);
  useEffect(()=>{
    const controller = new AbortController();
    api.get(endpoint,{signal:controller.signal}).then(response=>setRecords(response.data.data))
      .catch(error=>{if(!controller.signal.aborted)setError(errorText(error))});
    return ()=>controller.abort();
  },[revision]);
  async function create() {
    setBusy(true);
    setError('');
    try {
      const response = await api.post(endpoint,{});
      refresh();
      navigate(page+'/'+response.data.data.id);
    } catch (error) {setError(errorText(error));}
    finally {setBusy(false);}
  }
  return <main className="pilot-rfq">
    <aside className="pilot-rfq-sidebar">
      <Link to="/procurement/chat-pilot">← Procurement chat</Link>
      <h1>Conversions</h1>
      <button type="button" disabled={busy} onClick={create}>New conversion</button>
      {error && <p role="alert">{error}</p>}
      <nav aria-label="Conversions">{records.map(record=><Link key={record.id} to={page+'/'+record.id}
        aria-current={record.id===conversionId ? 'page' : undefined}>{record.filename || 'New conversion'}</Link>)}</nav>
    </aside>
    {conversionId ? <Conversion key={conversionId} id={conversionId} onActivity={refresh}/> :
      <section className="pilot-rfq-chat"><p>Start a conversion or reopen one from the list.</p></section>}
  </main>;
}
