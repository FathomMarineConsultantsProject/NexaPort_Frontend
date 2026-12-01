import {useEffect,useState} from 'react';
import {Link,useNavigate,useParams} from 'react-router-dom';
import api from '../api/axiosClient.js';

const endpoint='/procurement/chat-pilot';
const errorText=error=>error.response?.data?.message||error.message||'Request failed';
export default function ProcurementChatPilot(){
  const {caseId}=useParams(),navigate=useNavigate();
  const [cases,setCases]=useState([]),[record,setRecord]=useState(null),[paste,setPaste]=useState(''),[html,setHtml]=useState(''),[file,setFile]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const refresh=async()=>{try{if(caseId)setRecord((await api.get(`${endpoint}/${caseId}`)).data.data);else setCases((await api.get(endpoint)).data.data);setError('');}catch(e){setError(errorText(e))}};
  useEffect(()=>{refresh();const timer=setInterval(refresh,1500);return()=>clearInterval(timer)},[caseId]);
  const run=async fn=>{setBusy(true);setError('');try{await fn();await refresh()}catch(e){setError(errorText(e))}finally{setBusy(false)}};
  const newChat=()=>run(async()=>{const created=(await api.post(endpoint,{})).data.data;navigate(`/procurement/chat-pilot/${created.id}`)});
  const submit=()=>run(async()=>{
    const submissionId=crypto.randomUUID();
    if(file){const form=new FormData();form.append('file',file);form.append('submissionId',submissionId);await api.post(`${endpoint}/${caseId}/upload`,form,{headers:{'Content-Type':undefined}});setFile(null)}
    else {await api.post(`${endpoint}/${caseId}/paste`,{submissionId,html,text:paste});setPaste('');setHtml('')}
  });
  const job=(sourceId,action)=>run(()=>api.post(`${endpoint}/${caseId}/sources/${sourceId}/jobs`,{action}));
  const correct=(line,quantity)=>run(()=>api.patch(`${endpoint}/${caseId}/lines/${line.id}`,{changes:{quantity}}));
  return <main style={{maxWidth:1150,margin:'2rem auto',padding:'1.5rem',color:'#1c2d42'}}>
    <p><Link to="/procurement/requisitions">← Procurement</Link></p><h1>Procurement Chat Pilot</h1>
    <p>Local pilot. Sources and drafts stay in this case.</p>
    {error&&<p role="alert" style={{color:'#9b2226'}}>{error}</p>}
    {!caseId?<><button disabled={busy} onClick={newChat}>New procurement chat</button><h2>Chats</h2><ul>{cases.map(c=><li key={c.id}><Link to={`/procurement/chat-pilot/${c.id}`}>{c.title||`Chat ${c.id.slice(0,8)}`}</Link> · {new Date(c.updated_at).toLocaleString()}</li>)}</ul></>:
    <><p>Case URL: <code>{location.href}</code></p><p><Link to="/procurement/chat-pilot">All chats</Link></p>
      <section style={{border:'1px solid #cbd5e1',padding:16,borderRadius:8}}><h2>Add a source</h2>
        <label>XLSX file <input type="file" accept=".xlsx" onChange={e=>setFile(e.target.files[0]||null)}/></label>
        <p>Or paste an Excel table:</p>
        <textarea aria-label="Paste Excel table" rows={6} value={paste} onChange={e=>{setPaste(e.target.value);setHtml('')}} onPaste={e=>{const table=e.clipboardData.getData('text/html');if(table&&/<table\b/i.test(table)){e.preventDefault();setHtml(table);setPaste(e.clipboardData.getData('text/plain'))}}} style={{width:'100%'}}/>
        <p><button disabled={busy||(!file&&!paste&&!html)} onClick={submit}>Add to chat</button></p>
      </section>
      <h2>Sources</h2>{!record?.sources?.length&&<p>No source yet.</p>}
      {record?.sources?.map(source=><section key={source.id} style={{borderBottom:'1px solid #ddd',padding:12}}>
        <strong>{source.filename}</strong> · <a href="#" onClick={async e=>{e.preventDefault();try{const response=await api.get(`${endpoint}/${caseId}/sources/${source.id}/download`,{responseType:'blob'});const url=URL.createObjectURL(response.data);const link=document.createElement('a');link.href=url;link.download=source.filename;link.click();URL.revokeObjectURL(url)}catch(err){setError(errorText(err))}}}>Download source</a>
        <p><button disabled={busy} onClick={()=>job(source.id,'extract')}>Extract the lines</button> <button disabled={busy} onClick={()=>job(source.id,'check')}>Check for missing rows</button></p>
      </section>)}
      <h2>Processing</h2><ul>{record?.jobs?.map(job=><li key={job.id}>{job.action}: {job.status}{job.error_message&&` — ${job.error_message}`}{job.result_json&&<pre style={{whiteSpace:'pre-wrap'}}>{JSON.stringify(job.result_json,null,2)}</pre>}</li>)}</ul>
      <h2>Draft lines</h2><div style={{overflowX:'auto'}}><table><thead><tr><th>Source</th><th>Product</th><th>Quantity</th><th>Unit</th><th>Unit price</th><th>Currency</th><th>Correction</th></tr></thead><tbody>{record?.lines?.map(line=>{const s=line.source_json,c=line.corrections_json||{};return <tr key={line.id}><td>{s.sourceReference}</td><td>{c.description||s.description}</td><td>{c.quantity||s.quantity}{c.quantity&&<small> (source {s.quantity})</small>}</td><td>{c.unit||s.unit}</td><td>{c.unitPrice||s.unitPrice}</td><td>{c.currency||s.currency}</td><td><form onSubmit={e=>{e.preventDefault();correct(line,e.currentTarget.elements.quantity.value)}}><input name="quantity" aria-label={`Correct quantity for ${s.sourceReference}`} type="number" min="0" step="any" defaultValue={c.quantity||s.quantity} style={{width:65}}/><button type="submit">Save</button></form></td></tr>})}</tbody></table></div>
      <h2>Chat history</h2><ul>{record?.messages?.map(message=><li key={message.id}><strong>{message.kind}:</strong> {message.body}</li>)}</ul>
    </>}
  </main>;
}
