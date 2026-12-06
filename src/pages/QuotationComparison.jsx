import {useEffect,useId,useLayoutEffect,useRef,useState} from 'react';
import {changedMessage,clearProgress,readProgress,reviewChoices,writeProgress} from './comparisonProgress';
import {createPortal} from 'react-dom';
import {Check,ChevronDown} from 'lucide-react';
import {portOptionIndex} from '../components/requests/requestPortState';
import '../components/experts/CustomSelect.css';
import {getComparison,getComparisonRates,getComparisonTestMode,previewComparison,previewComparisonRate,saveComparisonMatches,saveComparisonRate,saveComparisonRevision} from '../api/procurementIntakeApi';
import {analyzeQuotationComparison,assignedItemsForOffer,availableMatchItems,ignoredMatch as ignored,needsMatchReview,searchMatchItems} from './quotationAnalysis';
import SupplierReview,{PriceTable,ReviewPanel} from './SupplierReview';
import {columnsFor,formatCents,recommendation,selectionSummary} from './comparisonSummary';
import {saveManualOffer} from '../services/quotationOfferEntry';
import {procurementTestMode,saveTestDraft} from './procurementTestDraft';
import CurrencySelect from '../components/CurrencySelect.jsx';
import ExchangeRates from './ExchangeRates';
import {rateLock,repriceNote,withRate} from './pricingDisplay';
const err=e=>e.response?.data?.message||e.message||'Comparison unavailable';
const statusLabel=m=>ignored(m)?'Ignored for draft':m.status==='matched'?(m.method==='automatic'?'Automatically matched':'Matched after review'):m.status==='extra'?'Confirmed extra':m.status==='alternative'?'Alternative':'Needs review';
const analysisApi={getComparison,getComparisonRates,previewComparison,saveComparisonMatches};
function MatchItemSelector({line,items,value,onChange,disabled}) {
 const id=useId(),trigger=useRef(null),menu=useRef(null),search=useRef(null),activeOption=useRef(null);
 const [open,setOpen]=useState(false),[query,setQuery]=useState(''),[active,setActive]=useState(-1),[position,setPosition]=useState(null);
 const found=searchMatchItems(items,query);
 const options=value&&!query.trim()?[{id:'',description:'Unassign item'},...found]:found;
 const selected=items.find(item=>item.id===value);
 const itemLabel=item=>item.clientItemNumber?item.clientItemNumber+' · '+item.description:item.description;
 const contains=target=>Boolean(target&&(trigger.current?.contains(target)||menu.current?.contains(target)));
 const close=(restoreFocus=false)=>{setOpen(false);setPosition(null);if(restoreFocus)trigger.current?.focus()};
 const openMenu=key=>{
  setQuery('');setActive(key?portOptionIndex(-1,key,items.length+(value?1:0)):-1);setOpen(true);
 };
 const choose=item=>{onChange(item.id||null);close(true)};
 useLayoutEffect(()=>{
  if(!open)return;
  const place=event=>{
   if(event?.type==='scroll'&&event.target instanceof Node&&menu.current?.contains(event.target))return;
   const rect=trigger.current?.getBoundingClientRect();
   if(!rect)return;
   const viewport=document.documentElement.clientWidth;
   const width=Math.min(viewport-16,Math.max(rect.width,320),460);
   const below=window.innerHeight-rect.bottom-8,above=rect.top-8;
   const opensAbove=below<220&&above>below;
   setPosition({
    left:Math.max(8,Math.min(rect.left,viewport-width-8)),width,
    ...(opensAbove?{top:'auto',bottom:window.innerHeight-rect.top+4}:{top:rect.bottom+4}),
    maxHeight:Math.min(300,Math.max(80,(opensAbove?above:below)-4)),
   });
  };
  const dismiss=event=>{if(!trigger.current?.contains(event.target)&&!menu.current?.contains(event.target)){setOpen(false);setPosition(null)}};
  place();
  document.addEventListener('pointerdown',dismiss);
  window.addEventListener('resize',place);
  window.addEventListener('scroll',place,true);
  return ()=>{
   document.removeEventListener('pointerdown',dismiss);
   window.removeEventListener('resize',place);
   window.removeEventListener('scroll',place,true);
  };
 },[open]);
 const ready=open&&Boolean(position);
 useLayoutEffect(()=>{if(ready)search.current?.focus()},[ready]);
 useEffect(()=>{activeOption.current?.scrollIntoView({block:'nearest'})},[active,ready]);
 const keyDown=event=>{
  if(event.key==='Escape'&&open){event.preventDefault();event.stopPropagation();close(true)}
  else if(['ArrowDown','ArrowUp'].includes(event.key)){
   event.preventDefault();
   if(open)setActive(index=>portOptionIndex(index,event.key,options.length));
   else openMenu(event.key);
  }else if(open&&event.key==='Enter'&&event.target===search.current&&options.length){
   event.preventDefault();choose(options[Math.min(Math.max(active,0),options.length-1)]);
  }
 };
 return <div className="custom-select comparison-match-select" onKeyDown={keyDown}
  onBlur={event=>{if(event.relatedTarget&&!contains(event.relatedTarget))close()}}>
  <button type="button" ref={trigger} className="select-trigger" aria-label={'Match '+line?.description} aria-haspopup="listbox"
   aria-expanded={open} aria-controls={ready?id+'-items':undefined} disabled={disabled} onClick={()=>open?close():openMenu()}>
   <span>{selected?itemLabel(selected):'Select original item'}</span><ChevronDown size={16}/>
  </button>
  {ready&&createPortal(<div className="select-menu comparison-match-menu" ref={menu} style={position}>
   <input ref={search} type="search" role="combobox" aria-label="Search original items" aria-autocomplete="list"
    aria-expanded="true" aria-controls={id+'-items'} aria-activedescendant={options[active]?id+'-item-'+active:undefined}
    placeholder="Item number, description, IMPA, model or part number" autoComplete="off" value={query}
    onChange={event=>{setQuery(event.target.value);setActive(-1)}}/>
   <ul role="listbox" aria-label="Available original items" id={id+'-items'}>
    {options.map((item,index)=><li key={item.id} id={id+'-item-'+index} role="option" aria-selected={Boolean(value&&value===item.id)}
     ref={active===index?activeOption:null} className={'select-option'+(active===index?' active':'')}
     onMouseDown={event=>event.preventDefault()} onClick={()=>choose(item)}>
     <span>{itemLabel(item)}</span>{value&&value===item.id&&<Check size={16}/>}
    </li>)}
   </ul>
   {!options.length&&<p role="status">{query.trim()?'No items match the search.':'No unassigned items in this quotation.'}</p>}
  </div>,document.body)}
 </div>;
}
const excludedOffer=match=>match.reviewed&&match.status==='uncertain'&&match.reason==='Excluded from purchasing selection';
const requiresReview=match=>needsMatchReview(match)&&!excludedOffer(match);
const commercialFields=[['description','Quoted product description'],['quantity','Quoted quantity'],['uom','Quoted unit'],['unitPrice','Quoted unit price'],['currency','Quoted currency'],['statedLineTotal','Quoted line total']];
const quotedValues=line=>({description:line?.description||'',quantity:String(line?.quantity??''),uom:line?.uom||'',
 unitPrice:String(line?.unit_price??''),currency:line?.currency||'',statedLineTotal:String(line?.stated_line_total??'')});

const fullCoverage=preview=>Boolean(preview?.allocations.length)&&preview.allocations.every(a=>a.status==='covered');
const confirmConflict=(match,itemId)=>match.candidates?.find(c=>c.itemId===itemId)?.conflict
 ||(match.status==='conflict'&&(match.requisitionItemId||match.suggestedItemId)===itemId);

function ManualOfferEditor({match,line,original,workspace,matches,busy,onReview}){
 const [expanded,setExpanded]=useState(false),[itemId,setItemId]=useState(original?.id||null);
 const [quoteId,setQuoteId]=useState(line?.quote_id||''),[fields,setFields]=useState(()=>quotedValues(line)),[quotationTotal,setQuotationTotal]=useState('');
 const item=workspace.items.find(row=>row.id===itemId),quote=workspace.quotes.find(q=>q.quote_id===quoteId);
 const assigned=assignedItemsForOffer(matches,match||{quotationRevisionId:quote?.revision_id},workspace.lines);
 const alternative=match?.status==='alternative'||line?.is_alternative===true;
 const conflict=match&&(confirmConflict(match,itemId)||(match.purchasingBlocker&&itemId===match.requisitionItemId));
 const changed=!line||quotationTotal!==''||Object.entries(quotedValues(line)).some(([field,value])=>fields[field]!==value);
 const complete=Boolean(quote&&item&&!assigned.has(item.id)&&!conflict&&fields.description.trim()&&fields.quantity.trim()&&fields.uom.trim()&&fields.unitPrice.trim()&&/^[A-Z]{3}$/.test(fields.currency));
 const confirm=()=>{
  const change={status:'matched',requisitionItemId:item.id,reason:alternative?'Alternative approved after comparing quoted and required specifications':'Manually confirmed against the supplier quotation'};
  const commercial=changed?{quoteId,fields:{...fields,statedLineTotal:fields.statedLineTotal||null},quotationTotal,totalCurrency:fields.currency}:null;
  onReview(match,change,commercial);
 };
 return <div className="comparison-inline-review">
  {match&&!match.purchasingBlocker&&match.status!=='conflict'&&!alternative&&<p>Could not match product automatically.</p>}
  {match&&(match.status==='conflict'||match.purchasingBlocker||alternative)&&<p className="intake-warning">{match.purchasingBlocker||match.reason||'Supplier marked an alternative.'}</p>}
  {line&&<small><strong>Quoted</strong> {line.supplier_name} · {line.description}</small>}
  {!expanded?<button type="button" disabled={busy} onClick={()=>setExpanded(true)}>Add manually</button>:<>
   {!line&&<label>Supplier quotation<select value={quoteId} disabled={busy} onChange={e=>setQuoteId(e.target.value)}><option value="">Choose supplier</option>{workspace.quotes.map(q=><option key={q.quote_id} value={q.quote_id}>{q.supplier_name}</option>)}</select></label>}
   <small><strong>Original</strong> {item?.clientItemNumber} {item?.description||'Choose an original requisition product'}</small>
   <MatchItemSelector line={line||{description:'new quoted product'}} items={availableMatchItems(workspace.items,assigned,itemId)} value={itemId} onChange={setItemId} disabled={busy}/>
   <div className="received-fields">{commercialFields.map(([key,label])=><label key={key}>{label}{key==='currency'?<CurrencySelect label={label} disabled={busy} value={fields[key]} onChange={code=>setFields(old=>({...old,currency:code}))}/>:<input disabled={busy} value={fields[key]}
    onChange={e=>setFields(old=>({...old,[key]:e.target.value}))}/>}</label>)}
   {changed&&<label>Revised quoted grand total (if printed)<input disabled={busy} value={quotationTotal} onChange={e=>setQuotationTotal(e.target.value)}/></label>}</div>
   {conflict&&<small className="intake-warning">Choose a compatible product before confirming.</small>}
   {item&&assigned.has(item.id)&&<small>This item is already assigned for this quotation.</small>}
   <div className="comparison-review-controls"><button type="button" className="intake-primary" disabled={busy||!complete} onClick={confirm}>{alternative?'Approve alternative and continue':'Confirm & Continue'}</button><button type="button" disabled={busy} onClick={()=>setExpanded(false)}>Cancel</button></div>
  </>}
 </div>;
}

export default function QuotationComparison({requisitionId,itemsRevision,itemCount=0,quotationRevision=0,onSaved,supportsDirectQuotationEntry=false,quoteRevisions,onComparisonChanged}){
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[progress,setProgress]=useState(''),[openReview,setOpenReview]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState(''),[data,setData]=useState(null),[matches,setMatches]=useState([]),[currency,setCurrency]=useState('AUD'),[rates,setRates]=useState([]),[preview,setPreview]=useState(null),[overrides,setOverrides]=useState({}),[strategy,setStrategy]=useState(''),[selectedChoice,setSelectedChoice]=useState(null),[selectedSupplierId,setSelectedSupplierId]=useState(''),[saveError,setSaveError]=useState(''),[dirtyIds,setDirtyIds]=useState([]);
 const [chargesAck,setChargesAck]=useState(false);
 const [preferredScope,setPreferredScope]=useState(false),[choiceNotice,setChoiceNotice]=useState(''),[progressSaved,setProgressSaved]=useState(false);
 const automationAttempts=useRef(new Set());
 const requestKeyRef=useRef(null),saveKeyRef=useRef(null),busyRef=useRef(false);
 useEffect(()=>{if(!itemCount){setError('');setData(null);return}let active=true;setError('');getComparison(requisitionId).then(value=>{if(!active)return;setError(value.hasSavedComparison&&!value.comparison?'Saved comparison is stale because the requisition, matches, or supplier quotation changed. Review and save a new comparison.':'');setData(value);setMatches(current=>{const fresh=value.matches||[];return fresh.map(row=>dirtyIds.includes(row.quotationLineId)&&current.find(old=>old.quotationLineId===row.quotationLineId)?.quotationRevisionId===row.quotationRevisionId?current.find(old=>old.quotationLineId===row.quotationLineId):row)});setDirtyIds(current=>current.filter(id=>value.matches?.some(row=>row.quotationLineId===id)));setOverrides(current=>Object.fromEntries(Object.entries(current).filter(([item,line])=>value.items?.some(row=>row.id===item)&&value.lines?.some(row=>row.id===line))));setPreview(null);setSelectedChoice(null);if(value.comparison){setCurrency(value.comparison.target_currency);setRates(value.comparison.fx_snapshot_json||[]);setOverrides(Object.fromEntries((value.comparison.allocation_json||[]).filter(row=>row.selectedLineId).map(row=>[row.itemId,row.selectedLineId])))}setOpen(true);if(!value.matchRevision||!value.quotes?.length)return;
  const target=value.comparison?.target_currency||'AUD',chosen=Object.fromEntries((value.comparison?.allocation_json||[]).filter(row=>row.selectedLineId).map(row=>[row.itemId,row.selectedLineId]));
  const saved=readProgress(requisitionId),resumed=saved&&saved.comparisonId===(value.comparison?.id||null)?reviewChoices(saved.choices,value):null;if(resumed){Object.assign(chosen,resumed.kept);for(const row of resumed.changed)delete chosen[row.itemId]}
  return Promise.resolve(value.comparison?.fx_snapshot_json||getComparisonRates(requisitionId,target)).then(async loadedRates=>{const restored=await previewComparison(requisitionId,{targetCurrency:target,rates:loadedRates,overrides:chosen});if(active){setRates(loadedRates);setPreview(restored);setOverrides(chosen);setChoiceNotice(changedMessage(resumed?.changed||[]));setProgressSaved(Boolean(resumed&&Object.keys(resumed.kept).length))}})}).catch(e=>{if(active)setError(err(e))});return()=>{active=false}},[requisitionId,itemsRevision,itemCount,quotationRevision]);
 const refreshComparison=async (inlineEdit,mode=null)=>{
  if(busyRef.current)return false;
  busyRef.current=true;setBusy(true);setError('');setSaveError('');setNotice('');
  let stage='Analysis',persisted=false;
  const reviewOnly=inlineEdit&&!inlineEdit.commercial;
  const nextMatches=matches.map(match=>reviewOnly&&match.quotationLineId===inlineEdit.lineId?{...match,...inlineEdit.change,method:'manual',reviewed:true}:match);
  const nextDirty=reviewOnly?[inlineEdit.lineId]:[];
  try{
   let previous=data?{data,matches:nextMatches}:null,savedOverrides=overrides;
   if(inlineEdit?.commercial){
    stage='Saving quoted product';setProgress(stage);
    const lineMap=await saveManualOffer(requisitionId,{...data,matches},inlineEdit.match,inlineEdit.change,inlineEdit.commercial);
    setPreview(null);persisted=true;
    savedOverrides=Object.fromEntries(Object.entries(overrides).map(([item,line])=>[item,lineMap.get(line)]).filter(([,line])=>line));
    previous=null;
   }
   const keepStrategy=Boolean(mode===null&&inlineEdit&&strategy);
   const onlySupplier=mode==='supplier'||mode===null&&preferredScope;
   const supplierId=onlySupplier?selectedSupplierId:keepStrategy&&strategy==='single'?selectedChoice?.quoteId:null;
   const selection=keepStrategy&&strategy==='split'&&!onlySupplier?{strategy:'split'}:supplierId?{strategy:'single',quoteId:supplierId,onlySupplier}:null;
   const result=await analyzeQuotationComparison({requisitionId,currency,previous,dirtyIds:nextDirty,overrides:mode==="supplier"?{}:savedOverrides,selection,cachedRates:rates,
     automationAttempts:mode?automationAttempts.current:null,requestKeyFor:fingerprint=>{
    if(requestKeyRef.current?.fingerprint!==fingerprint)requestKeyRef.current={fingerprint,key:crypto.randomUUID()};
    return requestKeyRef.current.key;
   },onPersisted:workspace=>{persisted=true;setData(workspace);setMatches(workspace.matches);setPreview(null);setSelectedChoice(null)},
   onProgress:value=>{stage=value;setProgress(value)}},analysisApi);
   if(mode!=='supplier'){const saved=readProgress(requisitionId);setChoiceNotice(changedMessage(saved?reviewChoices(saved.choices,result.workspace).changed:[]))}
   setPreferredScope(onlySupplier);setData(result.workspace);setMatches(result.matches);setRates(result.rates);setPreview(result.preview);setOverrides(result.overrides);setDirtyIds([]);setOpen(true);
   let choice=keepStrategy&&strategy==='split'?result.preview.strategies?.split:
    supplierId?result.preview.strategies?.single?.find(row=>row.quoteId===supplierId):null;
   // With nothing chosen yet, start from a verified complete supplier rather than a per-item mix that may cost more.
   if(!choice&&!onlySupplier&&!Object.keys(savedOverrides||{}).length){
    const recommended=recommendation(columnsFor({workspace:result.workspace,preview:result.preview,currency,rates:result.rates}),currency,
     column=>result.preview.strategies?.single?.some(row=>row.quoteId===column.quoteId&&row.available));
    if(recommended.kind==='supplier')choice=result.preview.strategies.single.find(row=>row.quoteId===recommended.quoteId&&row.available);
   }
   setStrategy('');setSelectedChoice(null);setChargesAck(false);
   if(choice?.available){
    const sameAllocation=Object.entries(choice.overrides).every(([item,line])=>result.preview.allocations.some(a=>a.itemId===item&&a.selectedLineId===line));
    const chosen=sameAllocation?result.preview:await previewComparison(requisitionId,{targetCurrency:currency,rates:result.rates,overrides:choice.overrides});
    if(!fullCoverage(chosen)||chosen.totals.grandTotal!==choice.total)throw Error('The selected strategy changed. Choose an eligible allocation again.');
    setPreview(chosen);setOverrides(choice.overrides);setStrategy(keepStrategy?strategy:'single');setSelectedChoice(choice);
   }
   if(inlineEdit)setNotice('Saved. Supplier review and prices are up to date.');
   return true;
  }catch(e){if(e.quotationSaved){setPreview(null);setSelectedChoice(null)}setError((persisted?'Saved, but prices could not be refreshed. ':'')+stage+': '+err(e));return persisted}
  finally{setProgress('');setBusy(false);busyRef.current=false}
 };
 // Before finalization a rate belongs to the working comparison and is saved with it.
 const draftRates=async(record,change)=>{
  const next=change.reset?(await getComparisonRates(requisitionId,currency)).find(row=>row.base===record.base):withRate(record,change.rate);
  if(!next)throw Error('The published rate is unavailable');
  return rates.map(row=>row.base===record.base?next:row);
 };
 // A finalized comparison saves a rate straight away; before that it is saved when the comparison is finalized.
 const savedRates=Boolean(data?.comparison)&&currency===data.comparison.target_currency&&JSON.stringify(rates)===JSON.stringify(data.comparison.fx_snapshot_json);
 const ratesLocked=rateLock({canOverride:Boolean(data?.canOverrideFx),revisions:quoteRevisions,comparisonId:savedRates?data.comparison.id:null,testMode:procurementTestMode});
 const savedChange=(record,change)=>({comparisonRevisionId:data.comparison.id,currency:record.base,...change});
 const previewSavedRate=(record,change)=>previewComparisonRate(requisitionId,savedChange(record,change));
 const saveSavedRate=async(record,change,effect)=>{await saveComparisonRate(requisitionId,{...savedChange(record,change),requestKey:crypto.randomUUID(),expectedTotal:effect.afterTotal,keepSuppliers:effect.keepSuppliers});onComparisonChanged?.()};
 const selectedLines=()=>Object.fromEntries((preview?.allocations||[]).filter(row=>row.selectedLineId).map(row=>[row.itemId,row.selectedLineId]));
 const previewRate=async(record,change)=>{
  const next=await draftRates(record,change),value=await previewComparison(requisitionId,{targetCurrency:currency,rates:next,overrides:selectedLines()});
  return {target:currency,next,preview:value,newRate:next.find(row=>row.base===record.base),beforeTotal:preview?.totals.grandTotal,afterTotal:value.totals.grandTotal,rankingChanged:false};
 };
 const applyDraftRate=async(_record,_change,effect)=>{setRates(effect.next);setPreview(effect.preview);setStrategy(strategy&&'manual');setSelectedChoice(null);setOverrides(selectedLines());saveKeyRef.current=null};
 const analyze=()=>refreshComparison(null,'all');
 const chooseSupplier=()=>refreshComparison(null,'supplier');
 const reviewOffer=(match,change,commercial=null)=>refreshComparison({lineId:match?.quotationLineId,match,change,commercial});
 const continueTest=async()=>{if(!procurementTestMode||!data||!preview)return;setBusy(true);setError('');try{if(!(await getComparisonTestMode(requisitionId)).enabled)throw Error('Local test mode requires NEXAPORT_PROCUREMENT_TEST_MODE=1 and local PostgreSQL on the backend.');saveTestDraft(requisitionId,{data,matches,preview,currency});setNotice('TEST / INCOMPLETE draft saved locally. Continue to the test preview below.');onSaved?.();setTimeout(()=>document.querySelector('#test-mode-preview')?.scrollIntoView({behavior:'smooth'}),0);}catch(e){setError(err(e))}finally{setBusy(false)}};
 const calculate=async next=>{setBusy(true);setError('');setSaveError('');try{const value=await previewComparison(requisitionId,{targetCurrency:currency,rates,overrides:next});setPreview(value);return value}catch(e){setSaveError(err(e));return null}finally{setBusy(false)}};
 const keepChoices=next=>{setChoiceNotice('');setProgressSaved(writeProgress(requisitionId,data.comparison?.id,data,next))};
 const chooseOffer=async(itemId,lineId)=>{const next={...Object.fromEntries(preview.allocations.filter(row=>row.selectedLineId).map(row=>[row.itemId,row.selectedLineId])),[itemId]:lineId};const value=await calculate(next);if(!value)return;setStrategy('manual');setOverrides(next);keepChoices(next);setSelectedChoice(null);saveKeyRef.current=null};
 const select=async(name,choice)=>{if(!choice?.available||busyRef.current)return;busyRef.current=true;setBusy(true);setSaveError('');try{const value=await previewComparison(requisitionId,{targetCurrency:currency,rates,overrides:choice.overrides});if(value.allocations.some(a=>a.status!=='covered')||value.totals.grandTotal!==choice.total)throw Error('Selected strategy and calculated total differ. Analyze again before finalizing.');setPreview(value);setOverrides(choice.overrides);keepChoices(choice.overrides);setStrategy(name);setSelectedChoice(choice);saveKeyRef.current=null}catch(e){setSaveError(err(e));setSelectedChoice(null);setStrategy('')}finally{setBusy(false);busyRef.current=false}};
 const allocate=async()=>{
  if(busyRef.current||finalizationReason)return;
  busyRef.current=true;setBusy(true);setSaveError('');
  const allocation=Object.fromEntries(preview.allocations.map(row=>[row.itemId,row.selectedLineId]));
  const fingerprint=JSON.stringify({matchRevision:data.matchRevision,currency,rates,allocation,strategy:chosenStrategy,chargesAck});
  if(saveKeyRef.current?.fingerprint!==fingerprint)saveKeyRef.current={fingerprint,key:crypto.randomUUID()};
  try{
   const value=await saveComparisonRevision(requisitionId,{requestKey:saveKeyRef.current.key,matchRevisionId:data.matchRevision,targetCurrency:currency,rates,overrides:allocation,strategy:chosenStrategy,chargesAcknowledged:chargesAck});
   const loaded=await getComparison(requisitionId);
   if(loaded.comparison?.id!==value.id)throw Error('The comparison was saved but its revision could not be verified. Reload the page before retrying.');
   clearProgress(requisitionId);setProgressSaved(false);setChoiceNotice('');
   setData(loaded);setMatches(loaded.matches);setRates(loaded.comparison.fx_snapshot_json||[]);
   setNotice('Comparison revision '+value.revision_number+' finalized · '+value.target_currency+' '+value.totals_json?.grandTotal);
   saveKeyRef.current=null;onSaved?.();setTimeout(()=>document.querySelector('#client-quotation')?.scrollIntoView({behavior:'smooth',block:'start'}),0);
  }catch(e){setSaveError(err(e))}
  finally{setBusy(false);busyRef.current=false}
 };
 const lineBy=new Map(data?.lines.map(l=>[l.id,l])||[]),itemBy=new Map(data?.items.map(i=>[i.id,i])||[]),unresolved=matches.filter(requiresReview).length;
 const supplierQuotes=data?.quotes||[],single=supplierQuotes.length===1;
 const preferredSupplier=supplierQuotes.find(quote=>quote.quote_id===selectedSupplierId);
 const review=(data?.review||[]).filter(row=>!preferredScope||row.quoteId===selectedSupplierId);
 const shown=data&&preferredScope&&preferredSupplier?{...data,quotes:[preferredSupplier]}:data;
 const oneSupplier=shown?.quotes.length===1;
 const strategies=preview?.strategies||{single:[],split:{available:false}},bestSingle=strategies.single.find(row=>row.available),split=strategies.split;
 const savedAllocation=data?.comparison?.allocation_json||[],savedSupplierNames=[...new Set(savedAllocation.map(a=>lineBy.get(a.selectedLineId)?.supplier_name).filter(Boolean))];
 const uncovered=preview?.allocations.filter(row=>row.status!=='covered')||[];
 const selectedSuppliers=[...new Set((preview?.allocations||[]).map(row=>lineBy.get(row.selectedLineId)?.supplier_name).filter(Boolean))];
 const chosenStrategy=strategy||(selectedSuppliers.length===1?'single':'split');
 const columns=preview&&shown?columnsFor({workspace:shown,preview,currency,rates}):[];
 const recommended=preview&&!oneSupplier?recommendation(columns,currency,column=>!strategies.single.length||strategies.single.some(row=>row.quoteId===column.quoteId&&row.available)):null;
 const chosenLines=new Set((preview?.allocations||[]).map(row=>row.selectedLineId).filter(Boolean));
 const selectedColumns=preview&&uncovered.length===0?columnsFor({workspace:shown,preview,currency,rates,chosen:chosenLines,onlyChosen:true}):[];
 const costs=selectionSummary(selectedColumns,currency);
 const splitColumns=split?.available?columnsFor({workspace:shown,preview,currency,rates,chosen:new Set(Object.values(split.overrides||{})),onlyChosen:true}):[];
 const splitCosts=selectionSummary(splitColumns,currency);
 const needsAck=selectedColumns.length>0&&!costs.confirmed;
 const finalizationReason=!preview?'Analyze the quotations to see prices.':
  !data?.matchRevision?'Analyze the quotations to save the product matches.':
  uncovered.length?'Choose an offer for '+(uncovered.length===1?'item ':'items ')+uncovered.map(row=>itemBy.get(row.itemId)?.clientItemNumber||'').join(', ')+'.':
  needsAck&&!chargesAck?'Confirm that you will check the charges listed above with the supplier.':
  strategy?'':preview.finalizationBlock||'';
 const offerEditor=supportsDirectQuotationEntry
  ?(match,item)=><ManualOfferEditor key={match?.quotationLineId||'new-'+item?.id} match={match} line={lineBy.get(match?.quotationLineId)} original={item} workspace={data} matches={matches} busy={busy} onReview={reviewOffer}/>
  :null;
 const panel=entry=><ReviewPanel key={(entry.lineId||entry.itemId)+':'+entry.state} entry={entry} workspace={data} matches={matches} busy={busy} Picker={MatchItemSelector} renderEditor={offerEditor}
  onSave={(match,change)=>reviewOffer(match,change)}/>;
 const openFor=(quoteId,lineId)=>{setOpenReview(quoteId+':'+lineId);setTimeout(()=>document.querySelector('.supplier-review-panel')?.scrollIntoView({behavior:'smooth',block:'center'}),0)};
 // An offer reached from the table, such as an alternative beside a ready genuine offer, needs its own entry.
 const reviewRows=review.map(row=>{
  const prefix=row.quoteId+':',lineId=openReview.startsWith(prefix)?openReview.slice(prefix.length):'';
  if(!lineId||row.entries.some(entry=>entry.lineId===lineId))return row;
  const offer=preview?.allocations.flatMap(allocation=>allocation.offers||[]).find(value=>value.lineId===lineId);
  if(!offer||offer.state==='ready')return row;
  const item=itemBy.get(offer.itemId);
  return {...row,entries:[...row.entries,{itemId:offer.itemId,itemNumber:item?.clientItemNumber,description:item?.description,lineId,state:offer.state,message:offer.message,detail:offer.detail,matched:offer.matched,explanation:offer.explanation}]};
 });
 return <section id="quote-comparison" className="intake-section quote-comparison"><div className="intake-table-head"><div><h2>Compare &amp; price</h2><p>Check what each supplier offers, choose what to buy, then prepare the client quotation.</p></div><div className="comparison-analyze-controls"><label className="received-comparison-currency">Comparison currency<CurrencySelect label="Comparison currency" value={currency} disabled={busy} onChange={code=>{if(!code)return;setCurrency(code);setRates([]);setPreview(null)}}/></label><button type="button" className="intake-primary" disabled={busy} onClick={analyze}>{busy?progress||'Analyzing…':'Analyze & Compare Quotations'}</button></div></div>
 {supplierQuotes.length>0&&<div id="manual-compare" className="comparison-manual-start"><div><h3>{single?supplierQuotes[0].supplier_name:'Review one supplier'}</h3><p>{single?'One supplier quotation received.':'Optional: look at a single supplier on its own.'}</p></div>{!single&&<label>Supplier<select aria-label="Supplier to review" value={selectedSupplierId} disabled={busy} onChange={e=>{setSelectedSupplierId(e.target.value);setPreferredScope(false);setSelectedChoice(null);setStrategy('')}}><option value="">Select supplier</option>{supplierQuotes.map(q=><option key={q.quote_id} value={q.quote_id}>{q.supplier_name}</option>)}</select></label>}<button type="button" disabled={busy||!single&&!selectedSupplierId} onClick={()=>single?analyze():chooseSupplier()}>Review supplier prices</button>{preferredScope&&<button type="button" disabled={busy} onClick={()=>{setSelectedSupplierId('');analyze()}}>Show all suppliers</button>}</div>}
 {data&&!supplierQuotes.length&&<p className="comparison-manual-empty">Finalize a supplier quotation to compare its items.</p>}
 {error&&<p className="intake-error" role="alert">{error}</p>}{choiceNotice&&<p className="intake-error" role="alert">{choiceNotice}</p>}{notice&&<p className="intake-notice" role="status">{notice}</p>}
 {open&&data&&supplierQuotes.length>0&&<>
 {data.comparison&&<div className="received-summary" role="status"><strong>Finalized comparison · revision {data.comparison.revision_number}</strong><span>{savedSupplierNames.length===1?'Complete single supplier':'Supplier split'} · {savedSupplierNames.join(', ')}</span><span>Items: {savedAllocation.filter(a=>a.status==='covered').length}/{data.items.length}</span><span>Total estimated landed cost: {data.comparison.target_currency} {data.comparison.totals_json?.grandTotal}</span></div>}
 {(preview||data.comparison)&&<ExchangeRates rates={rates} canEdit={!ratesLocked} lockReason={ratesLocked} onPreview={savedRates?previewSavedRate:previewRate} onSave={savedRates?saveSavedRate:applyDraftRate}
   saveNote={savedRates?repriceNote(quoteRevisions,data.comparison.id):''} saveLabel={savedRates?'Save rate':'Use this rate'} savedLabel={savedRates?'Saved':'Applied. It is saved when you finalize the comparison.'}/>}
 <SupplierReview review={reviewRows} single={oneSupplier} openKey={openReview} onToggle={setOpenReview} panel={panel}/>
 {preview&&<>
  <PriceTable workspace={shown} preview={preview} currency={currency} single={oneSupplier} busy={busy} onChoose={chooseOffer} onReview={openFor} rates={rates} recommendedId={recommended?.kind==='supplier'?recommended.quoteId:''}/>
  {!oneSupplier&&recommended&&<div className="comparison-strategies">
   <article className={'comparison-recommendation '+recommended.kind}><h3>{recommended.kind==='supplier'?'Recommended supplier':'No reliable recommendation yet'}</h3>
    {recommended.kind==='supplier'?<><strong>{recommended.supplier} · {formatCents(currency,recommended.total)}</strong><p>{recommended.reason}</p></>
     :<ul>{recommended.blockers.map(text=><li key={text}>{text}</li>)}</ul>}
    {recommended.notes.length>0&&<ul className="comparison-notes">{recommended.notes.map(text=><li key={text}>{text}</li>)}</ul>}
    {recommended.kind==='unconfirmed'&&recommended.best&&<p>The lowest <b>confirmed</b> total is {recommended.best.supplier}: {formatCents(currency,recommended.best.total)}.</p>}
    {(recommended.kind==='supplier'||recommended.kind==='unconfirmed'&&recommended.best)&&<button type="button" className={strategy==='single'&&selectedChoice?.quoteId===(recommended.quoteId||recommended.best.quoteId)?'intake-primary':''} disabled={busy||!strategies.single.some(row=>row.quoteId===(recommended.quoteId||recommended.best.quoteId)&&row.available)} onClick={()=>select('single',strategies.single.find(row=>row.quoteId===(recommended.quoteId||recommended.best.quoteId)))}>Use {recommended.supplier||recommended.best.supplier}{recommended.kind==='unconfirmed'?' (lowest confirmed total)':''}</button>}
   </article>
   {split?.available&&<article><h3>Mix suppliers (estimate)</h3><strong>{formatCents(currency,splitCosts.total)}{splitCosts.confirmed?'':' · not final'}</strong>
    <p>{split.suppliers.map(entry=>`${entry.supplier}: items ${entry.itemNumbers.join(', ')}`).join(' · ')}</p>
    {splitCosts.confirmed?<p>All charges are as quoted.</p>:<>
     {splitCosts.held.length>0&&<p><b>Not included until confirmed:</b> {splitCosts.held.join('; ')}. These were quoted for a whole order, not for part of it.</p>}
     {splitCosts.assumed.length>0&&<p><b>Included as quoted, to confirm:</b> {splitCosts.assumed.join('; ')}.</p>}
     <p>This cannot be compared with a complete supplier until the supplier confirms these charges.</p></>}
    <button type="button" className={strategy==='split'?'intake-primary':''} disabled={busy} onClick={()=>select('split',split)}>Use this mix</button></article>}
  </div>}
  <div className="comparison-next">
   <div className="comparison-selection" role="status"><strong>{uncovered.length?`${preview.allocations.length-uncovered.length} of ${preview.allocations.length} items selected`:'Your selection · '+selectedSuppliers.join(', ')}</strong>
    {uncovered.length>0&&<span>Choose an offer for every product to see the total.</span>}
    {selectedColumns.map(column=><dl key={column.quoteId} className="comparison-selection-supplier"><dt>{column.supplier}</dt>
     <dd>Items {formatCents(currency,column.goods)}</dd>
     {column.verified?<>{column.discount>0&&<dd>Discount − {formatCents(currency,column.discount)}</dd>}{column.freight>0&&<dd>Freight {formatCents(currency,column.freight)}</dd>}{column.tax>0&&<dd>GST / tax {formatCents(currency,column.tax)}</dd>}<dd><b>Total {formatCents(currency,column.total)}</b></dd></>
      :<>{column.wholeOffer?<dd>{column.unknownText.join('; ')}: confirm with the supplier.</dd>:<dd>Part of this supplier's offer: its discount and GST are not applied until confirmed.</dd>}{column.freight>0&&<dd>Freight {formatCents(currency,column.freight)} (as quoted, to confirm)</dd>}</>}</dl>)}
    {selectedColumns.length>0&&<span className="comparison-selection-total">{costs.confirmed?'Total cost':'Estimated cost, not final'}: <b>{formatCents(currency,costs.total)}</b>{!costs.confirmed&&costs.held.length>0&&<> · Not included: {costs.held.join('; ')}</>}</span>}
    {needsAck&&<label className="comparison-ack"><input type="checkbox" checked={chargesAck} onChange={event=>setChargesAck(event.target.checked)}/> I will confirm these charges with the supplier before this becomes a final cost.</label>}
   </div>
   <div id="comparison-finalization" className="received-actions"><button type="button" className="intake-primary" disabled={busy||Boolean(finalizationReason)} onClick={allocate}>Confirm and continue to client quotation</button>{finalizationReason&&<p className="rfq-guidance" role="status">{finalizationReason}</p>}{progressSaved&&<p className="rfq-guidance" role="status">Progress saved: your offer choices are kept in this browser until you finalize.</p>}{saveError&&<p role="alert" className="intake-error">{saveError}</p>}{procurementTestMode&&(uncovered.length>0||matches.some(ignored))&&<button type="button" disabled={busy||dirtyIds.length>0||unresolved>0} onClick={continueTest}>Save Draft / Continue in Test Mode</button>}</div>
  </div>
 </>}
 <details className="comparison-details"><summary>Details</summary>
  <h4>Quotation line → original item</h4>{matches.map(m=>{const line=lineBy.get(m.quotationLineId),item=itemBy.get(m.requisitionItemId);return <p key={m.quotationLineId}>{line?.supplier_name} line {line?.source_order}: {line?.description} → {item?`item ${item.clientItemNumber} · ${item.description}`:'No original item'} ({statusLabel(m)}) {m.reason}</p>})}
  {preview&&!oneSupplier&&<><h4>Supplier totals</h4>{strategies.single.map(s=><p key={s.quoteId}>{s.supplier}: {s.available?`${currency} ${s.total} including charges`:s.reason}</p>)}<p>{strategies.limitation} {split?.method}</p></>}
  {preview?.limitations?.length>0&&<p>{preview.limitations.join(' · ')}</p>}
  {data.comparison&&<><h4>Saved allocation</h4>{savedAllocation.map(a=>{const item=itemBy.get(a.itemId),line=lineBy.get(a.selectedLineId);return <p key={a.itemId}>{item?.clientItemNumber} · {item?.description}: {line?.supplier_name||'Unavailable'} · {a.selectedPrice?.originalCurrency||line?.currency} {a.selectedPrice?.originalUnitPrice||line?.unit_price}</p>})}</>}
 </details>
 </>}</section>;
}
