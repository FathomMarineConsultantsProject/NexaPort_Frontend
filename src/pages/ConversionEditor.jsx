import {useEffect,useState} from 'react';
import {Plus,RotateCcw,Trash2} from 'lucide-react';
import CurrencySelect from '../components/CurrencySelect.jsx';
import {acknowledge,addCharge,addLine,calculatedTotal,chargeKinds,combineWithPrevious,deleteLine,isDirty,moveToCharge,
  restoreLine,setCurrency,toModel,toPayload} from '../services/conversionEditing.js';
import {fieldLabels,fieldId,warningTarget} from './conversionLabels.js';

const lineFields = {
  request: [['item','Item number'],['description','Description','wide'],['quantity','Quantity'],['uom','Unit'],['makerReference','Maker reference'],
    ['buyerReference','Buyer part number'],['impaCode','IMPA code'],['details','Drawing / details','wide'],
    ['acceptableAlternative','Acceptable alternative'],['notes','Notes','wide']],
  quotation: [['item','Item number'],['description','Description','wide'],['quantity','Quantity'],['uom','Unit'],['packBasis','Pack basis'],
    ['quoteStatus','Quote status'],['unitPrice','Unit price'],['lineDiscount','Line discount'],['lineTotal','Printed line total'],
    ['currency','Currency'],['makerReference','Supplier / maker code'],['buyerReference','Buyer part number'],['impaCode','IMPA code'],
    ['leadTime','Lead time'],['notes','Notes','wide']],
};
const long = new Set(['description','details','notes','deliveryInstructions']);

function Field({id,label,value,onChange,wide,multiline,hint,children}) {
  return <div className={'cv-field'+(wide ? ' cv-wide' : '')}>
    <label htmlFor={id}>{label}</label>
    {children || (multiline ? <textarea id={id} rows={2} value={value} onChange={e=>onChange(e.target.value)}/> :
      <input id={id} value={value} onChange={e=>onChange(e.target.value)}/>)}
    {hint && <small>{hint}</small>}
  </div>;
}

function Line({line,index,model,update,documentCurrency}) {
  const quote = model.target === 'quotation';
  const id = line.stableLineId;
  const name = line.item || index+1;
  const change = (key,value) => update(current=>({...current,lines:current.lines.map(row=>row.stableLineId===id ? {...row,[key]:value} : row)}));
  const calculated = quote ? calculatedTotal(line) : null;
  return <fieldset className="cv-line" aria-label={'Item '+name}>
    <legend>Item {name}{line.added ? ' · added by you' : ''}</legend>
    <div className="cv-line-actions">
      {index>0 && <button type="button" onClick={()=>update(current=>combineWithPrevious(current,id))}>Combine with item above</button>}
      {quote && <button type="button" onClick={()=>update(current=>moveToCharge(current,id))}>Move to order charges</button>}
      <button type="button" onClick={()=>update(current=>deleteLine(current,id))} aria-label={'Delete item '+name}><Trash2/>Delete</button>
    </div>
    <div className="cv-fields">{lineFields[model.target].map(([key,label,size])=>{
      const was = line.printed && Object.hasOwn(line.printed,key) && String(line.printed[key] ?? '') !== String(line[key] ?? '') ?
        'Printed: '+(line.printed[key] || '(blank)')+' · your override' : '';
      const total = key==='lineTotal' && calculated !== null ? 'Calculated: '+calculated : '';
      const field = fieldId(id,key);
      return <Field key={key} id={field} label={label} wide={size==='wide'} multiline={long.has(key)} value={line[key]}
        onChange={value=>change(key,value)} hint={[was,total].filter(Boolean).join(' · ')}>
        {key==='currency' ? <CurrencySelect id={field} label={'Currency for item '+name} value={line.currency}
          blankLabel={documentCurrency ? 'Default ('+documentCurrency+')' : 'Select currency'} onChange={value=>change(key,value)}/> :
          key==='quoteStatus' ? <select id={field} value={line.quoteStatus} onChange={e=>change(key,e.target.value)}>
            {['Quoted','Alternative','Unquoted','No Bid'].map(status=><option key={status}>{status}</option>)}</select> : null}
      </Field>;
    })}</div>
    <details><summary>Source evidence</summary><div className="cv-evidence">
      <p>{line.location || (line.sourcePage ? 'Page '+line.sourcePage : 'Added by you')}</p>
      {line.sourceEvidence && <p>{line.sourceEvidence}</p>}
      {line.buyerChanges && <p>{line.buyerChanges}</p>}
    </div></details>
  </fieldset>;
}

export default function ConversionEditor({record,busy,saveState,onSave,onCancel,onDirty,focus}) {
  const [model,setModel] = useState(()=>toModel(record.draft));
  const dirty = isDirty(model,record.draft);
  const quote = model.target === 'quotation';
  const documentCurrency = quote ? model.fields.currency : model.requestDetails.currency;
  useEffect(()=>{onDirty(dirty);},[dirty,onDirty]);
  useEffect(()=>{
    if (!dirty) return undefined;
    const warn = event => {event.preventDefault();event.returnValue='';};
    window.addEventListener('beforeunload',warn);
    return ()=>window.removeEventListener('beforeunload',warn);
  },[dirty]);
  useEffect(()=>{if(focus)requestAnimationFrame(()=>document.getElementById(focus.id)?.focus());},[focus]);
  const update = change => setModel(change);
  const field = (group,key) => value => update(current=>({...current,[group]:{...current[group],[key]:value}}));
  const charge = (id,key,value) => update(current=>({...current,charges:current.charges.map(row=>row.id===id ? {...row,[key]:value} : row)}));
  const open = (record.draft.warnings || []).filter(warning=>!model.acknowledged.includes(warning.key) &&
    !(warning.stableLineId && !model.lines.some(line=>line.stableLineId===warning.stableLineId)));
  const status = saveState.saving ? 'Saving…' : saveState.error ? 'Not saved. '+saveState.error : dirty ? 'Unsaved changes' :
    saveState.saved ? 'Saved' : 'No changes yet';

  return <form className="cv-editor" aria-label="Edit draft" onSubmit={event=>{event.preventDefault();onSave(toPayload(model));}}>
    <div className="cv-savebar">
      <span role="status" className={saveState.error ? 'cv-save-error' : ''}>{status}</span>
      <button type="submit" className="cv-primary" disabled={!dirty || Boolean(busy)}>Save changes</button>
      <button type="button" disabled={Boolean(busy)} onClick={onCancel}>{dirty ? 'Cancel' : 'Close editor'}</button>
      {saveState.stale && <button type="button" onClick={saveState.reload}>Reload saved draft</button>}
    </div>
    {open.length>0 && <section className="cv-warnings" aria-label="Needs review"><h2>Needs review ({open.length})</h2>
      <p>Checks run again when you save.</p>
      <ul>{open.map(warning=><li key={warning.key}><span>{warning.message} {warning.location && <small>{warning.location}</small>}</span>
        <button type="button" onClick={()=>document.getElementById(warningTarget(warning,record.draft))?.focus()}>Show field</button>
        {warning.acknowledgeable && <button type="button" onClick={()=>update(current=>acknowledge(current,warning.key))}>Resolve</button>}
      </li>)}</ul></section>}

    <section className="cv-card"><h2>Document details</h2><div className="cv-fields">
      {Object.keys(model.fields).map(key=><Field key={key} id={fieldId('doc',key)} label={fieldLabels[key] || key}
        wide={key==='deliveryInstructions'} multiline={long.has(key)} value={model.fields[key]} onChange={field('fields',key)}>
        {key==='currency' ? <CurrencySelect id={fieldId('doc',key)} label="Document currency" value={model.fields.currency}
          onChange={value=>update(current=>setCurrency(current,value))}/> : null}
      </Field>)}
      {!quote && <Field id={fieldId('doc','currency')} label="Currency">
        <CurrencySelect id={fieldId('doc','currency')} label="Document currency" value={model.requestDetails.currency}
          onChange={value=>update(current=>setCurrency(current,value))}/></Field>}
      <Field id={fieldId('doc','instructions')} label="Instructions" wide multiline value={model.requestDetails.instructions}
        onChange={field('requestDetails','instructions')}/>
      {quote ? <Field id={fieldId('doc','terms')} label="Commercial terms" wide multiline value={model.commercialTerms}
        onChange={value=>update(current=>({...current,commercialTerms:value}))}/> :
        <Field id={fieldId('doc','terms')} label="Terms" wide multiline value={model.requestDetails.terms} onChange={field('requestDetails','terms')}/>}
    </div></section>

    <section className="cv-card cv-stack"><h2>{quote ? 'Quotation items' : 'Requested items'}</h2>
      {!model.lines.length && <p>No items yet. Add them from the saved source.</p>}
      {model.lines.map((line,index)=><Line key={line.stableLineId} line={line} index={index} model={model} update={update}
        documentCurrency={documentCurrency}/>)}
      <div><button type="button" id={fieldId('doc','items')} onClick={()=>update(addLine)}><Plus/>Add item</button></div>
      {model.removed.length>0 && <details className="cv-removed" open><summary>Removed items ({model.removed.length})</summary>
        <ul>{model.removed.map(entry=><li key={entry.line.stableLineId}>
          <span>{entry.line.description || 'Item '+(entry.line.item || '')+' (no description)'}{entry.reason ? ' · '+entry.reason : ''}</span>
          <button type="button" onClick={()=>update(current=>restoreLine(current,entry.line.stableLineId))}><RotateCcw/>Restore</button>
        </li>)}</ul></details>}
    </section>

    {quote && <section className="cv-card cv-stack"><h2>Charges and totals</h2>
      {model.charges.map((row,index)=><div className="cv-charge" key={row.id}>
        <Field id={'cv-charge-label-'+index} label="Supplier label" value={row.label} onChange={value=>charge(row.id,'label',value)}/>
        <Field id={'cv-charge-kind-'+index} label="Type">
          <select id={'cv-charge-kind-'+index} value={row.kind} onChange={e=>charge(row.id,'kind',e.target.value)}>
            {chargeKinds.map(kind=><option key={kind}>{kind}</option>)}</select></Field>
        <Field id={'cv-charge-amount-'+index} label="Amount" value={row.amount} onChange={value=>charge(row.id,'amount',value)}/>
        <Field id={'cv-charge-currency-'+index} label="Currency">
          <CurrencySelect id={'cv-charge-currency-'+index} label={'Currency for charge '+(index+1)} value={row.currency}
            blankLabel={documentCurrency ? 'Default ('+documentCurrency+')' : 'Select currency'} onChange={value=>charge(row.id,'currency',value)}/></Field>
        <button type="button" onClick={()=>update(current=>({...current,charges:current.charges.filter(item=>item.id!==row.id)}))}>Remove</button>
        {row.location && <small className="cv-wide">{row.location}</small>}
      </div>)}
      <div><button type="button" onClick={()=>update(addCharge)}><Plus/>Add charge</button></div>
      <div className="cv-fields">
        {[['subtotal','Stated subtotal'],['total','Stated grand total']].map(([key,label])=>
          <Field key={key} id={fieldId('totals',key)} label={label} value={model.printedTotals[key]} onChange={field('printedTotals',key)}
            hint={record.draft.originalTotals && String(record.draft.originalTotals[key] ?? '') !== String(model.printedTotals[key]) ?
              'Printed: '+(record.draft.originalTotals[key] || '(blank)')+' · your override' : ''}/>)}
      </div>
    </section>}
  </form>;
}
