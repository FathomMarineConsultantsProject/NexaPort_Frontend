import {Download, ExternalLink, Pencil} from 'lucide-react';
import ConversionEditor from './ConversionEditor.jsx';
import {fieldLabels as labels, warningTarget} from './conversionLabels.js';
import {toModel, toPayload} from '../services/conversionEditing.js';


const present = value => value != null && value !== '';
const display = value => present(value) ? value : 'Blank';

function ItemList({draft}) {
  const quote = draft.target === 'quotation';
  return <section className="cv-card cv-items">
    <h2>{quote ? 'Quotation items' : 'Requested items'}</h2>
    <div className="cv-scroll" role="region" aria-label="Item table" tabIndex={0}>
      <table className={quote ? 'cv-quote' : ''}>
        <thead><tr><th>Item</th><th className="cv-product">Product</th><th className="cv-number">Quantity</th><th>Unit</th>
          {quote && <><th>Quote status</th><th className="cv-number">Unit price</th><th>Currency</th><th className="cv-number">Line total</th></>}
        </tr></thead>
        <tbody>{draft.lines.map((row,index)=><tr key={row.stableLineId || index}>
          <td>{display(row.item)}</td>
          <td><strong>{row.description || 'Missing description'}</strong>
            {[row.impaCode && 'IMPA '+row.impaCode,row.makerReference && 'Maker ref. '+row.makerReference,
              row.buyerReference && 'Buyer part no. '+row.buyerReference,
              row.details,row.acceptableAlternative && 'Acceptable alternative: '+row.acceptableAlternative,row.notes].filter(Boolean)
              .map((value,i)=><small key={i}>{value}</small>)}
            <details><summary>View source</summary><div className="cv-evidence">
              <p>{row.location || (row.sourcePage ? 'Page '+row.sourcePage : 'Source location unavailable')}</p>
              {row.sourceEvidence && <p>{row.sourceEvidence}</p>}
              {row.stableLineId && <small>Line reference · {row.stableLineId}</small>}
              {row.buyerChanges && <p>{row.buyerChanges}</p>}
            </div></details>
          </td>
          <td className="cv-number">{display(row.quantity)}</td><td>{display(row.uom)}{row.packBasis && <small>{row.packBasis}</small>}</td>
          {quote && <><td>{row.quoteStatus || (draft.forSupplier ? 'Supplier to complete' : 'Status blank')}{row.leadTime && <small>{row.leadTime}</small>}</td>
            <td className="cv-number">{display(row.unitPrice)}{present(row.lineDiscount) && <small>Discount {row.lineDiscount}</small>}</td>
            <td>{display(row.currency || draft.fields.currency)}</td><td className="cv-number">{display(row.lineTotal)}</td></>}
        </tr>)}</tbody>
      </table>
    </div>
    {quote && <section className="cv-totals"><h2>Charges and totals</h2><dl className="cv-facts">
      {present(draft.printedTotals?.subtotal) && <div><dt>Printed subtotal</dt><dd>{draft.fields.currency} {draft.printedTotals.subtotal}</dd></div>}
      {draft.charges.map((charge,index)=><div key={index}><dt>{charge.label || charge.kind}</dt>
        <dd>{charge.currency || draft.fields.currency} {display(charge.amount)}</dd></div>)}
      {!draft.charges.length && <div><dt>Order charges</dt><dd>None supplied</dd></div>}
      <div><dt>Printed grand total</dt><dd>{present(draft.printedTotals?.total) ? [draft.fields.currency,draft.printedTotals.total].filter(present).join(' ') : 'Blank'}</dd></div>
    </dl></section>}
  </section>;
}

export default function ConversionResult({record,targetName,busy,options,requisition,setRequisition,onHandoff,onDownload,onChooseNextFile,
  editing,dirty,saveState,onEdit,onSave,onCancel,onDirty,focus}) {
  const {draft} = record;
  const quote = draft.target === 'quotation';
  const count = draft.lines.length;
  const facts = {...draft.requestDetails,...draft.fields};
  const blockers = draft.blockers || [];
  const reason = editing && dirty ? 'Save or cancel your changes first.' :
    blockers.length ? blockers[0].message + (blockers.length>1 ? ' (+'+(blockers.length-1)+' more)' : '') :
    !draft.validation?.importReady ? 'Manual procurement cannot read every row yet. Review the items.' :
    options!==null && !requisition ? 'Choose a destination requisition.' : '';
  const locked = Boolean(busy) || (editing && dirty);
  // Resolving saves straight away; anything that needs a value opens the editor on that field.
  const resolve = warning => warning.acknowledgeable ?
    onSave({...toPayload(toModel(draft)),acknowledged:[...(draft.acknowledged || []),warning.key]}) :
    onEdit({id:warningTarget(warning,draft)});
  return <>
    <section className="cv-card cv-stack" aria-label="Conversion result">
      <div className="cv-heading"><span>{targetName}</span><h1>{record.sourceTitle || record.filename}</h1>
        <p>{count} {quote ? (draft.forSupplier ? 'unpriced' : 'quotation') : 'requested'} {count===1 ? 'item' : 'items'}</p></div>
      {record.sourceTitle && record.filename !== record.sourceTitle && record.filename !== 'Pasted email' && <small>{record.filename}</small>}
      {draft.validation?.recognized ? <p className="cv-recognition">Recognized by manual procurement · {draft.validation.manualRows} rows read</p>
        : <p>Workbook recognition has not been checked for this revision.</p>}
      {draft.forSupplier && <p>Download this form for the supplier to complete before comparing prices.</p>}
      {!editing && draft.warnings?.length > 0 && <details className="cv-warnings" open={draft.warnings.length<=6}><summary>Needs review ({draft.warnings.length})</summary>
        <ul>{draft.warnings.map((warning,i)=><li key={warning.key || i}><span>{warning.message} {warning.location && <small>{warning.location}</small>}</span>
          <button type="button" disabled={Boolean(busy)} onClick={()=>resolve(warning)}>{warning.acknowledgeable ? 'Resolve' : 'Fix field'}</button></li>)}</ul></details>}
      {!editing && saveState.error && <p role="alert" className="cv-error">Not saved. {saveState.error}</p>}
      <div className="cv-actions">
        <button type="button" className={editing ? '' : 'cv-edit'} disabled={Boolean(busy) || editing} onClick={()=>onEdit(null)}><Pencil/>Edit</button>
        <button className={draft.forSupplier || editing ? '' : 'cv-primary'} disabled={locked || blockers.length>0 || !draft.validation?.importReady || (options!==null && !requisition)}
          aria-describedby="cv-action-reason" onClick={onHandoff}><ExternalLink/>{busy==='handoff' ? 'Opening manual procurement…' : 'Use in manual procurement'}</button>
        <button className={draft.forSupplier && !editing ? 'cv-primary' : ''} disabled={locked} onClick={()=>onDownload('workbook')}><Download/>
          {busy==='workbook' ? 'Downloading…' : 'Download XLSX'}</button>
        <button type="button" disabled={locked} onClick={onChooseNextFile}>Choose next file</button>
      </div>
      {reason && <p id="cv-action-reason" className="cv-reason">{editing && dirty ? 'Download and handoff are paused. ' : 'Use in manual procurement is unavailable: '}{reason}</p>}
      {quote && options!==null && (options.length ? <label>Destination requisition
        <select value={requisition} disabled={Boolean(busy)} onChange={e=>setRequisition(e.target.value)}>
          <option value="">Choose a requisition</option>{options.map(opt=><option key={opt.id} value={opt.id}>{opt.label}</option>)}
        </select></label> : <p>Save request items in a manual requisition before adding its quotation.</p>)}
    </section>
    {editing ? <ConversionEditor key={record.revisionId} record={record} busy={busy} saveState={saveState} onSave={onSave} onCancel={onCancel}
      onDirty={onDirty} focus={focus}/> : <>
    {Object.keys(labels).some(key=>present(facts[key])) && <section className="cv-card"><h2>Document details</h2><dl className="cv-facts">
      {Object.entries(labels).filter(([key])=>present(facts[key])).map(([key,label])=><div key={key}><dt>{label}</dt><dd>{facts[key]}</dd></div>)}
    </dl>{draft.fieldCorrections?.map((edit,i)=><p key={i}>{labels[edit.field] || 'Field'} · {display(edit.original)} → {display(edit.value)} (buyer correction)</p>)}</section>}
    <ItemList draft={draft}/>
    </>}
  </>;
}
