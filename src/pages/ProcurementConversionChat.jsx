import {useEffect,useRef,useState} from 'react';
import {Link,useLocation,useNavigate,useParams} from 'react-router-dom';
import {ArrowLeft,ArrowRight,FileText,FolderOpen,History,Mail,Plus,Upload} from 'lucide-react';
import api from '../api/axiosClient.js';
import {API_BASE_URL} from '../api/apiBaseUrl.js';
import {postConversionTurn} from '../api/procurementConversionUpload.js';
import ConversionResult from './ConversionResult.jsx';
import QuotationFallback from '../components/QuotationFallback.jsx';
import {conversionHelp} from '../services/quotationFallback.js';
import './ProcurementIntake.css';
import './ProcurementConversionChat.css';

const endpoint = '/procurement/conversion-chat';
// The hosted server accepts request bodies up to 4.5 MB, so larger files are refused here with a way forward.
const hosted = /vercel\.app/.test(API_BASE_URL||'');
const sizeLimit = hosted ? 4 : 10;
const page = '/procurement/chat-pilot/convert';
const formats = ['pdf','doc','docx','xls','xlt','xlsx','xlsm','xltx','xltm','csv','eml','txt','png','jpg','jpeg','tif','tiff'];
const errorText = error => error.response?.data?.message || error.message;
const targets = {request:'RFQ list', quotation:'Supplier quotation'};
const tabs = ['upload','email'];

function SourceInput({tab,setTab,file,setFile,email,setEmail,disabled,onError}) {
  const input = useRef(null);
  const [dragging,setDragging] = useState(false);
  function choose(files) {
    if (!files.length || disabled) return;
    if (files.length!==1) return onError('Choose one document per conversion.');
    const next = files[0];
    if (!formats.includes(next.name.split('.').pop().toLowerCase())) return onError(next.name+' · Choose one of the supported formats listed below.');
    if (next.size > sizeLimit*1024*1024) return onError(next.name+' · This file is over '+sizeLimit+' MB. Upload it under Received quotations (up to 25 MB), split it, or use the import template.');
    setFile(next);
    onError('');
  }
  function tabKey(event) {
    const key = event.key;
    if (!['ArrowRight','ArrowLeft','Home','End'].includes(key)) return;
    event.preventDefault();
    const next = key==='Home' ? 0 : key==='End' ? 1 : 1-tabs.indexOf(tab);
    setTab(tabs[next]);
    event.currentTarget.parentElement.querySelectorAll('[role=tab]')[next].focus();
  }
  return <>
    <div className="cv-tabs" role="tablist" aria-label="Document source">{tabs.map((key,i)=>
      <button type="button" key={key} role="tab" id={'cv-tab-'+key} aria-controls={'cv-panel-'+key} aria-selected={tab===key}
        disabled={disabled} tabIndex={tab===key ? 0 : -1} onClick={()=>{setTab(key);onError('');}} onKeyDown={tabKey}>
        {i===0 ? <Upload/> : <Mail/>}{i===0 ? 'Upload file' : 'Paste email'}
      </button>)}</div>
    <div role="tabpanel" hidden={tab!=='upload'} id="cv-panel-upload" aria-labelledby="cv-tab-upload">
      <input ref={input} type="file" hidden accept={formats.map(f=>'.'+f).join(',')} disabled={disabled}
        onChange={e=>{choose(e.target.files);e.target.value='';}}/>
      <div className={'cv-drop'+(dragging ? ' cv-dragging' : '')}
        onDragOver={e=>{e.preventDefault();if(!disabled)setDragging(true);}}
        onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget))setDragging(false);}}
        onDrop={e=>{e.preventDefault();setDragging(false);choose(e.dataTransfer.files);}}>
        {file ? <><FileText aria-hidden="true"/><strong>{file.name}</strong>
          <button type="button" disabled={disabled} onClick={()=>{setFile(null);onError('');}}>Remove</button></>
          : <><Upload aria-hidden="true"/><strong>Drop your document here</strong>
            <button type="button" disabled={disabled} onClick={()=>input.current.click()}>Choose file</button>
            <small>PDF, DOC/DOCX, XLS/XLT/XLSX/XLSM/XLTX/XLTM, CSV, EML, TXT, PNG, JPG/JPEG or TIF/TIFF · Up to {sizeLimit} MB</small></>}
      </div>
    </div>
    <div role="tabpanel" hidden={tab!=='email'} id="cv-panel-email" aria-labelledby="cv-tab-email">
      <label>Email body<textarea rows={9} maxLength={32000} value={email} disabled={disabled}
        onChange={e=>setEmail(e.target.value)}/></label>
    </div>
  </>;
}

function ProcessingDetails({record,download,busy}) {
  return <details className="cv-card cv-processing"><summary>Processing details</summary>
    <ol>{record.turns.map(turn=><li key={turn.id}>
      <strong>{turn.instruction}</strong><p>{turn.reply}</p>
      <small>{turn.provider?.routes?.length ? turn.provider.routes.join(' → ') :
        turn.provider?.state==='local' ? 'Local' : turn.provider?.state==='skipped' ? 'No provider call' :
        turn.provider?.attempted || turn.provider?.state==='completed' ? 'Groq · route not recorded' : 'No provider call'}
        {turn.provider?.reason ? ' · '+turn.provider.reason : ''}
        {turn.workbookProduced===true ? ' · Workbook produced' : turn.workbookProduced===false ? ' · No workbook produced' : ''}
        {turn.manualImporterRecognized===true ? ' · Recognized by manual importer' :
          turn.workbookProduced===true && turn.manualImporterRecognized===false ? ' · Manual importer did not recognize workbook' : ''}</small>
    </li>)}</ol>
    {record.filename && <button disabled={Boolean(busy)} onClick={()=>download('source')}>{busy==='source' ? 'Downloading…' : 'Download original'}</button>}
  </details>;
}

function Conversion({id,onActivity}) {
  const navigate = useNavigate();
  const nextFileInput = useRef(null);
  const location = useLocation();
  const incoming = location.state;
  const returnRequisitionId = incoming?.returnRequisitionId || new URLSearchParams(location.search).get('returnRequisitionId');
  const [record,setRecord] = useState(null);
  const [file,setFile] = useState(incoming?.sourceFile || null);
  const [tab,setTab] = useState(incoming?.sourceEmail ? 'email' : 'upload');
  const [target,setTarget] = useState(incoming?.target === 'quotation' ? 'quotation' : 'request');
  const [editing,setEditing] = useState(false);
  const [dirty,setDirty] = useState(false);
  const [saveState,setSaveState] = useState({});
  const [focus,setFocus] = useState(null);
  const [email,setEmail] = useState(incoming?.sourceEmail || '');
  const [error,setError] = useState('');
  const [busy,setBusy] = useState('');
  const [options,setOptions] = useState(null);
  const [requisition,setRequisition] = useState(returnRequisitionId || '');
  const lastSubmission = useRef(null);
  const activeId = useRef(id);
  const mounted = useRef(false);
  const sending = useRef(false);
  const [now,setNow] = useState(()=>Date.now());
  const path = endpoint+'/'+id;
  useEffect(()=>{
    mounted.current=true;
    const controller = new AbortController();
    if(id) api.get(path,{signal:controller.signal}).then(({data})=>{
      setRecord(data.data);
      setTarget(data.data.target || 'request');
    }).catch(error=>{if(!controller.signal.aborted)setError(errorText(error));});
    return ()=>{mounted.current=false;controller.abort();};
  },[id,path]);
  const last = record?.turns.at(-1);
  useEffect(()=>{if(!last?.provider?.retryAt)return;const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer)},[last?.provider?.retryAt]);
  const retryAt=last?.provider?.retryAt && Date.parse(last.provider.retryAt);
  const retryCooling=Number.isFinite(retryAt) && retryAt>now;
  const chooseNextFile=()=>nextFileInput.current?.click();
  const onNextFile=event=>{
    const next=event.target.files?.[0];event.target.value='';
    if(!next)return;
    if(!formats.includes(next.name.split('.').pop().toLowerCase())){setError(next.name+' · Choose a supported document format.');return;}
    navigate(page,{state:{sourceFile:next,target:record?.draft?.target || target,returnRequisitionId}});
  };
  async function send(local=false) {
    if (sending.current) return;
    sending.current=true;
    setBusy('convert');
    setError('');
    const body = record?.draft && local ? last?.instruction || '' : '';
    const sourceFile = !record?.filename && tab==='upload' ? file : null;
    const sourceEmail = !record?.filename && tab==='email' ? email : '';
    const prior = lastSubmission.current;
    const requestId = prior && prior.body===body && prior.file===sourceFile && prior.email===sourceEmail && prior.local===local && prior.target===target ?
      prior.requestId : crypto.randomUUID();
    lastSubmission.current = {body,file:sourceFile,email:sourceEmail,local,target,requestId};
    try {
      // The landing form creates its history entry only when the buyer converts.
      if (!activeId.current) activeId.current=(await api.post(endpoint,{})).data.data.id;
      const {data:{data:updated}} = await postConversionTurn(api,endpoint+'/'+activeId.current,
        {requestId,instruction:body,target,local,file:sourceFile,email:sourceEmail});
      onActivity();
      if (!mounted.current) return;
      setRecord(updated);
      lastSubmission.current=null;
      if (updated.turns.at(-1)?.status==='converted') {
        setEditing(false);setDirty(false);setOptions(null);setRequisition(returnRequisitionId || '');
      }
      if (updated.filename) {setFile(null);setEmail('');}
      if (!id) navigate(page+'/'+updated.id,{replace:true,state:incoming});
    } catch (cause) {setError([sourceFile?.name || (sourceEmail ? 'Pasted email' : record?.filename),errorText(cause)].filter(Boolean).join(' · '));}
    finally {sending.current=false;setBusy('');}
  }

  function edit(target) {
    setEditing(true);setSaveState({});setError('');setFocus(target);
  }
  function closeEditor() {
    if (dirty && !window.confirm('Discard your unsaved changes?')) return;
    setEditing(false);setDirty(false);setSaveState({});setFocus(null);
  }
  async function reload() {
    try {
      setRecord((await api.get(path)).data.data);
      setEditing(false);setDirty(false);setSaveState({});setOptions(null);
    } catch (cause) {setSaveState({error:errorText(cause)});}
  }
  // Saving never calls a model. A failed save leaves the editor and its values untouched.
  async function saveDraft(draft) {
    if (sending.current) return;
    sending.current=true;setBusy('save');setSaveState({saving:true});setError('');
    try {
      const {data:{data:updated}}=await api.put(path+'/draft',{revisionId:record.revisionId,draft});
      if (!mounted.current) return;
      setRecord(updated);setDirty(false);setSaveState({saved:true});setOptions(null);setFocus(null);
      onActivity();
    } catch (cause) {
      const stale=cause.response?.data?.code==='STALE_CONVERSION';
      setSaveState({error:errorText(cause),stale,reload});
    } finally {sending.current=false;setBusy('');}
  }
  async function manualDraft() {
    setBusy('manual');setError('');
    try {
      const {data:{data:updated}}=await api.post(path+'/manual-draft',{target,requestId:crypto.randomUUID()});
      setRecord(updated);setEditing(true);setSaveState({});onActivity();
    } catch (cause) {setError(errorText(cause));}
    finally {setBusy('');}
  }

  async function download(resource) {
    setBusy(resource);setError('');
    try {
      const response=await api.get(path+'/download/'+resource,{responseType:'blob',
        params:resource==='workbook' ? {revision:record.revisionId} : undefined});
      const url=URL.createObjectURL(response.data);
      const link=document.createElement('a');
      link.href=url;
      link.download=resource==='source' ? (record.filename==='Pasted email' ? 'Pasted email.txt' : record.filename) :
        record.draft.target==='request' ? 'NexaPort_RFQ_Request.xlsx' : 'NexaPort_Supplier_Quotation.xlsx';
      link.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    } catch (cause) {
      // Blob requests deliver the server's explanation as a blob.
      const detail=cause.response?.data instanceof Blob ? await cause.response.data.text().then(JSON.parse).catch(()=>null) : null;
      setError(detail?.message || errorText(cause));
    }
    finally {setBusy('');}
  }
  async function handoff() {
    setBusy('handoff');setError('');
    try {
      if (record.draft.target==='quotation' && options===null) {
        setOptions((await api.get(path+'/destinations')).data.data);
        return;
      }
      const payload={revisionId:record.revisionId,requisitionId:record.draft.target==='request' ? returnRequisitionId || undefined : requisition || undefined};
      let destination;
      const confirmations={
        REQUISITION_ITEMS_EXIST:['This requisition already has items. Replace its current items with the converted draft?',{confirmReplaceItems:true}],
        DRAFT_EDITED:['The manual draft opened earlier was edited separately. Keep it and create a separate copy from this conversion?',{createCopy:true}],
      };
      let request=payload;
      while (!destination) {
        try {({data:{data:destination}}=await api.post(path+'/handoff',request));}
        catch (cause) {
          const [question,answer]=confirmations[cause.response?.data?.code] || [];
          if (!question || Object.keys(answer).some(key=>request[key]) || !window.confirm(question)) throw cause;
          request={...request,...answer};
        }
      }
      if (mounted.current) navigate('/procurement/requisitions/'+destination.requisitionId+
        (destination.quoteId ? '?draftQuote='+destination.quoteId+'#received-quotations' : ''));
    } catch (cause) {setError(errorText(cause));}
    finally {setBusy('');}
  }

  const locked=Boolean(busy);
  const help=conversionHelp(record,target);
  const importCompleted=completed=>{
    if(!completed.name.toLowerCase().endsWith('.xlsx')){setError('Upload the completed .xlsx import template.');return;}
    if(dirty && !window.confirm('Discard your unsaved changes?'))return;
    navigate(page,{state:{sourceFile:completed,target:'quotation',returnRequisitionId}});
  };
  const persisted=Boolean(record?.filename);
  const canConvert=persisted || (tab==='upload' ? Boolean(file) : Boolean(email.trim()));
  return <section className="cv-main" aria-label="Document conversion">
    <input ref={nextFileInput} type="file" hidden accept={formats.map(f=>'.'+f).join(',')} onChange={onNextFile}/>
    {!record?.draft && <h1>Convert a document</h1>}
    {error && <p role="alert" className="cv-error">{error}</p>}
    {last && last.status!=='converted' && <div className="cv-warnings" role="status"><p>{last.reply}</p>
      {last.provider?.state==='unavailable' && <div className="cv-recovery-actions"><button disabled={locked} onClick={()=>send(true)}>Convert locally</button>
        <button disabled={locked||retryCooling} onClick={()=>send(false)}>Retry with Groq</button>
        <button disabled={locked} onClick={chooseNextFile}>Choose next file</button>
        {retryCooling && <small>Next Groq retry: {new Date(retryAt).toLocaleString()}</small>}</div>}
    </div>}
    {id && !record ? !error && <p role="status">Loading conversion…</p> :
      record?.draft ? <ConversionResult record={record} targetName={targets[record.draft.target]} busy={busy} options={options} requisition={requisition}
        setRequisition={setRequisition} onHandoff={handoff} onDownload={download} onChooseNextFile={chooseNextFile}
        editing={editing || !record.draft.lines.length} dirty={dirty} saveState={saveState} onEdit={edit} onSave={saveDraft}
        onCancel={closeEditor} onDirty={setDirty} focus={focus}/> :
      <form className="cv-card cv-stack" aria-busy={busy==='convert'} onSubmit={e=>{e.preventDefault();void send();}}>
        {persisted ? <div className="cv-heading"><span>Saved source</span><h2>{record.sourceTitle || record.filename}</h2></div> :
          <SourceInput tab={tab} setTab={setTab} file={file} setFile={setFile} email={email} setEmail={setEmail} disabled={locked} onError={setError}/>}
        <div className="cv-target"><label>Convert to<select value={target} disabled={locked} onChange={e=>setTarget(e.target.value)}>
          {Object.entries(targets).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
          <button className="cv-primary" type="submit" disabled={locked || !canConvert}>{busy==='convert' ? 'Preparing workbook…' : 'Convert'}<ArrowRight/></button>
        </div>
        {persisted && <div className="cv-recovery-actions"><button type="button" disabled={locked} onClick={manualDraft}>Start an editable draft</button>
          <small>Enter the items yourself beside the saved source. No model is called.</small></div>}
      </form>}
    {record?.draft?.aiPending && record.supportsQuotationRecovery && <div className="cv-recovery-actions">
      <button type="button" disabled={locked||editing||retryCooling} onClick={()=>send(false)}>Retry AI analysis</button></div>}
    {help && <QuotationFallback key={record.id+help.title} sourceName={record.filename} state={help} busy={locked}
      onRetry={()=>send(false)} onManual={record.draft ? ()=>edit(null) : manualDraft} onUpload={importCompleted}/>}
    {record?.turns.length>0 && <ProcessingDetails record={record} busy={busy} download={download}/>}
  </section>;
}

export default function ProcurementConversionChat() {
  const {conversionId} = useParams();
  const navigate = useNavigate();
  const [records,setRecords] = useState([]);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [revision,setRevision] = useState(0);
  const [open,setOpen] = useState(false);
  const refresh=()=>setRevision(value=>value+1);
  useEffect(()=>{
    const controller=new AbortController();
    api.get(endpoint,{signal:controller.signal}).then(response=>setRecords(response.data.data))
      .catch(error=>{if(!controller.signal.aborted)setError(errorText(error));});
    return ()=>controller.abort();
  },[revision]);
  async function create() {
    setBusy(true);setError('');
    try {
      const response=await api.post(endpoint,{});
      refresh();setOpen(false);navigate(page+'/'+response.data.data.id);
    } catch (cause) {setError(errorText(cause));}
    finally {setBusy(false);}
  }
  return <div className="conversion-workspace">
    <button className="cv-history-toggle" aria-controls="conversion-sidebar" aria-expanded={open} onClick={()=>setOpen(!open)}><History/>Conversions</button>
    <aside id="conversion-sidebar" className={'cv-sidebar'+(open ? ' cv-open' : '')}>
      <Link className="cv-back" to="/procurement/chat-pilot"><ArrowLeft/>Back to procurement chat</Link>
      <h2>Conversions</h2>
      <button className="cv-new" onClick={create} disabled={busy}><Plus/>{busy ? 'Creating…' : 'New conversion'}</button>
      <nav aria-label="Recent conversions">{records.map(record=>{
        const name=record.sourceTitle || record.filename || 'New conversion';
        return <Link key={record.id} to={page+'/'+record.id} title={name} onClick={()=>setOpen(false)}
          aria-current={record.id===conversionId ? 'page' : undefined}><FolderOpen/><span>{name}</span></Link>;
      })}</nav>
    </aside>
    <div className="cv-content">{error && <p role="alert" className="cv-error">{error}</p>}
      <Conversion key={conversionId || 'new'} id={conversionId} onActivity={refresh}/>
    </div>
  </div>;
}
