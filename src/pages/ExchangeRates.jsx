import {useEffect,useRef,useState} from 'react';
import {difference,foreignRates,rateRow,validRate} from './pricingDisplay';

const message=error=>error.response?.data?.message||error.message||'The rate could not be checked';

// onPreview(record, change) resolves the effect of a rate; onSave(record, change, effect) applies it.
function RateRow({record,canEdit,onPreview,onSave,saveLabel,savedLabel}){
 const row=rateRow(record);
 const [editing,setEditing]=useState(false),[value,setValue]=useState(''),[reset,setReset]=useState(false);
 const [answer,setAnswer]=useState(null),[busy,setBusy]=useState(false),[saveError,setSaveError]=useState(''),[saved,setSaved]=useState(''),[kept,setKept]=useState('');
 const preview=useRef(onPreview);useEffect(()=>{preview.current=onPreview});
 const change=reset?{reset:true}:editing&&validRate(value)?{rate:value}:null,changeKey=change?JSON.stringify(change):'';
 const requestKey=changeKey&&record.base+record.quote+record.effectiveDate+(record.pair?.effectiveRate??record.rate)+changeKey;
 useEffect(()=>{
  if(!requestKey)return;
  let live=true;
  const timer=setTimeout(()=>{preview.current(record,JSON.parse(changeKey))
   .then(effect=>{if(live)setAnswer({key:requestKey,effect})}).catch(failure=>{if(live)setAnswer({key:requestKey,error:message(failure)})})},350);
  return()=>{live=false;clearTimeout(timer)};
 },[requestKey]); // eslint-disable-line react-hooks/exhaustive-deps
 const answered=requestKey&&answer?.key===requestKey?answer:null,current=answered?.effect||null,checking=Boolean(requestKey&&!answered);
 const keep=Boolean(requestKey)&&kept===requestKey,error=saveError||answered?.error||'';
 const close=()=>{setEditing(false);setReset(false);setValue('');setSaveError('');setAnswer(null);setKept('')};
 const save=async()=>{
  if(!current||busy)return;setBusy(true);setSaveError('');
  try{await onSave(record,change,{...current,keepSuppliers:keep});close();setSaved(savedLabel)}
  catch(failure){setSaveError(message(failure))}finally{setBusy(false)}
 };
 const typed=editing&&value!==''&&!validRate(value);
 return <div className="fx-rate" data-currency={row.to==='AUD'?row.from:row.to}>
  <div className="fx-rate-head">
   {editing?<label className="fx-rate-inline"><span>1 {row.from} =</span><input aria-label={row.editLabel} inputMode="decimal" autoFocus value={value} disabled={busy} onChange={event=>{setValue(event.target.value.trim());setSaveError('')}}/><span>{row.to}</span></label>
    :<strong className="fx-rate-used">{row.used}</strong>}
   {canEdit&&!editing&&!reset&&<button type="button" className="fx-rate-edit" aria-label={`Edit rate for ${row.from} to ${row.to}`} onClick={()=>{setEditing(true);setValue(row.value);setSaved('')}}>Edit rate</button>}
   {canEdit&&!editing&&!reset&&record.override&&<button type="button" onClick={()=>{setReset(true);setSaved('')}}>Reset to automatic</button>}
   {saved&&!editing&&!reset&&<small role="status">{saved}</small>}
  </div>
  <dl>
   <div><dt>Published rate</dt><dd>{row.published}</dd></div>
   <div><dt>Automatic deduction</dt><dd>{row.deduction}</dd></div>
   <div><dt>Example</dt><dd>{row.example}</dd></div>
   <div><dt>Source</dt><dd>{row.status} · {row.date?'published '+row.date:'no published date'}{row.stale?' (out of date)':''}</dd></div>
  </dl>
  {row.blocked&&<p className="intake-warning" role="status">Automatic conversion is blocked. {canEdit?'Enter a positive rate.':'An administrator must enter a rate.'}</p>}
  {canEdit&&(editing||reset)&&<div className="fx-rate-editor">
   {reset&&<p>Reset to the automatic rate: the latest published figure less the default deduction.</p>}
   {typed&&<p className="intake-error" role="alert">Enter a number greater than zero.</p>}
   {checking&&<p role="status">Checking the effect…</p>}
   {current&&<div className="fx-rate-effect" role="status">
    {current.newRate&&<p>New rate: <strong>{rateRow(current.newRate).used}</strong> · {rateRow(current.newRate).example}</p>}
    <p>Comparison total: {current.target} {current.beforeTotal??'not calculated'} → <strong>{current.target} {current.afterTotal}</strong>{current.difference!=null&&' ('+difference(current.difference)+')'}</p>
    {current.client&&<p>Client quotation total: {current.target} {current.client.before} → <strong>{current.target} {current.client.after}</strong></p>}
    {current.cheaper&&<p>{current.cheaper.suppliers.join(' + ')} would now be cheaper at {current.target} {current.cheaper.total}.</p>}
    {current.blocker&&<p className="intake-warning">{current.blocker}</p>}
    {current.rankingChanged&&<label className="supplier-review-check"><input type="checkbox" checked={keep} disabled={busy} onChange={event=>setKept(event.target.checked?requestKey:'')}/> This rate changes the supplier ranking. Keep my selected suppliers.</label>}
   </div>}
   {error&&<p className="intake-error" role="alert">{error}</p>}
   <div className="fx-rate-actions"><button type="button" className="intake-primary" disabled={busy||!current||Boolean(current.blocker)||current.rankingChanged&&!keep} onClick={save}>{busy?'Saving…':saveLabel}</button>
    {editing&&record.override&&<button type="button" disabled={busy} onClick={()=>{setEditing(false);setValue('');setReset(true)}}>Reset to automatic</button>}
    <button type="button" disabled={busy} onClick={close}>Cancel</button></div>
  </div>}
 </div>;
}

export default function ExchangeRates({rates,canEdit,lockReason,onPreview,onSave,saveLabel='Save rate',savedLabel='Saved',note}){
 const shown=foreignRates(rates);
 if(!shown.length)return null;
 return <section className="fx-rates" aria-label="Exchange rates"><h3>Exchange rates</h3>{note&&<p>{note}</p>}{!canEdit&&lockReason&&<p className="fx-rates-lock" role="note">{lockReason}</p>}
  {shown.map(record=><RateRow key={record.base+record.quote} record={record} canEdit={canEdit} onPreview={onPreview} onSave={onSave} saveLabel={saveLabel} savedLabel={savedLabel}/>)}
 </section>;
}
