import {useEffect,useId,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Check,ChevronDown} from 'lucide-react';
import {portOptionIndex} from '../components/requests/requestPortState';
import '../components/experts/CustomSelect.css';
import {getComparison,getComparisonRates,getComparisonTestMode,previewComparison,saveComparisonMatches,saveComparisonRevision} from '../api/procurementIntakeApi';
import {analyzeQuotationComparison,assignedItemsForOffer,availableMatchItems,ignoredMatch as ignored,needsMatchReview,reviewMatches,searchMatchItems} from './quotationAnalysis';
import {saveManualOffer} from '../services/quotationOfferEntry';
import {procurementTestMode,saveTestDraft} from './procurementTestDraft';
import CurrencySelect from '../components/CurrencySelect.jsx';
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
    placeholder="Item number, description, IMPA or reference" autoComplete="off" value={query}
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
const unmatchedOffer=match=>match.status==='extra'&&!match.reviewed&&match.method==='review'&&match.reason!=='Supplier identified an unsolicited offer';
const requiresReview=match=>needsMatchReview(match)&&!excludedOffer(match);
const clarificationLabels={actuation:'single- or double-acting configuration',normalState:'normally open or normally closed configuration',ladderType:'ladder type',valveFunction:'valve function'};
const offerClarifications=(match,itemId)=>match.candidates?.find(candidate=>candidate.itemId===itemId)?.diagnostics?.specification?.missingCritical
 ||(itemId===match.suggestedItemId?match.diagnostics?.missingCritical:[])||[];
const fullCoverage=preview=>Boolean(preview?.allocations.length)&&preview.allocations.every(a=>a.status==='covered');
const confirmConflict=(match,itemId)=>match.candidates?.find(c=>c.itemId===itemId)?.conflict
 ||(match.status==='conflict'&&(match.requisitionItemId||match.suggestedItemId)===itemId);

function InlineOfferReview({match,line,original,items,assigned,busy,onReview}){
 const [itemId,setItemId]=useState(original?.id||null);
 const item=items.find(row=>row.id===itemId);
 const alternative=match.status==='alternative'||line?.is_alternative===true;
 const blocked=Boolean(itemId&&(confirmConflict(match,itemId)||(match.purchasingBlocker&&itemId===match.requisitionItemId)));
 const unavailable=Boolean(itemId&&assigned.has(itemId));
 return <details className="comparison-inline-review">
  <summary>{line?.supplier_name} · {excludedOffer(match)?'Excluded from purchasing':match.purchasingBlocker||statusLabel(match)}</summary>
  <small><strong>Quoted</strong> {line?.description} · {line?.quantity} {line?.uom}</small>
  <small><strong>Original</strong> {item?.clientItemNumber} {item?.description||'Choose a requisition item'}</small>
  <small>{match.purchasingBlocker||match.reason}</small>
  <MatchItemSelector line={line} items={availableMatchItems(items,assigned,itemId)} value={itemId} onChange={setItemId} disabled={busy}/>
  {blocked&&<small>Resolve the specification conflict or choose a compatible requisition item.</small>}
  {unavailable&&<small>This item is already assigned in this supplier quotation.</small>}
  <div className="comparison-review-controls">
   <button type="button" disabled={busy||!itemId||blocked||unavailable} onClick={()=>onReview(match,{status:'matched',requisitionItemId:itemId,reason:alternative?'Alternative approved after comparing quoted and required specifications':'Confirmed correct product after source review'})}>{alternative?'Approve alternative for this item':'Confirm correct product'}</button>
   {!excludedOffer(match)&&<button type="button" disabled={busy} onClick={()=>onReview(match,{status:'uncertain',requisitionItemId:original?.id||null,reason:'Excluded from purchasing selection'})}>Exclude offer from purchasing selection</button>}
  </div>
 </details>;
}

const commercialFields=[['description','Quoted product description'],['quantity','Quoted quantity'],['uom','Quoted unit'],['unitPrice','Quoted unit price'],['currency','Quoted currency'],['statedLineTotal','Quoted line total']];
const quotedValues=line=>({description:line?.description||'',quantity:String(line?.quantity??''),uom:line?.uom||'',
 unitPrice:String(line?.unit_price??''),currency:line?.currency||'',statedLineTotal:String(line?.stated_line_total??'')});

function ManualOfferEditor({match,line,original,workspace,matches,busy,onReview}){
 const [expanded,setExpanded]=useState(false),[itemId,setItemId]=useState(original?.id||null);
 const [quoteId,setQuoteId]=useState(line?.quote_id||''),[fields,setFields]=useState(()=>quotedValues(line)),[quotationTotal,setQuotationTotal]=useState('');
 const item=workspace.items.find(row=>row.id===itemId),quote=workspace.quotes.find(q=>q.quote_id===quoteId);
 const assigned=assignedItemsForOffer(matches,match||{quotationRevisionId:quote?.revision_id});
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

export default function QuotationComparison({requisitionId,itemsRevision,itemCount=0,quotationRevision=0,onSaved,supportsDirectQuotationEntry=false}){
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[progress,setProgress]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState(''),[data,setData]=useState(null),[matches,setMatches]=useState([]),[currency,setCurrency]=useState('AUD'),[rates,setRates]=useState([]),[preview,setPreview]=useState(null),[overrides,setOverrides]=useState({}),[unresolvedOnly,setUnresolvedOnly]=useState(true),[strategy,setStrategy]=useState(''),[selectedChoice,setSelectedChoice]=useState(null),[selectedSupplierId,setSelectedSupplierId]=useState(''),[saveError,setSaveError]=useState(''),[dirtyIds,setDirtyIds]=useState([]);
 const [showAllSuppliers,setShowAllSuppliers]=useState(false),[preferredScope,setPreferredScope]=useState(false);
 const automationAttempts=useRef(new Set());
 const requestKeyRef=useRef(null),saveKeyRef=useRef(null),busyRef=useRef(false);
 useEffect(()=>{if(!itemCount){setError('');setData(null);return}let active=true;setError('');getComparison(requisitionId).then(value=>{if(!active)return;setError(value.hasSavedComparison&&!value.comparison?'Saved comparison is stale because the requisition, matches, or supplier quotation changed. Review and save a new comparison.':'');setData(value);setMatches(current=>{const fresh=value.matches||[];return fresh.map(row=>dirtyIds.includes(row.quotationLineId)&&current.find(old=>old.quotationLineId===row.quotationLineId)?.quotationRevisionId===row.quotationRevisionId?current.find(old=>old.quotationLineId===row.quotationLineId):row)});setDirtyIds(current=>current.filter(id=>value.matches?.some(row=>row.quotationLineId===id)));setOverrides(current=>Object.fromEntries(Object.entries(current).filter(([item,line])=>value.items?.some(row=>row.id===item)&&value.lines?.some(row=>row.id===line))));setPreview(null);setSelectedChoice(null);if(value.comparison){setCurrency(value.comparison.target_currency);setRates(value.comparison.fx_snapshot_json||[]);setOverrides(Object.fromEntries((value.comparison.allocation_json||[]).filter(row=>row.selectedLineId).map(row=>[row.itemId,row.selectedLineId])))}setOpen(true)}).catch(e=>{if(active)setError(err(e))});return()=>{active=false}},[requisitionId,itemsRevision,itemCount,quotationRevision]);
 const refreshComparison=async (inlineEdit,acceptSuggestions=false,mode=null)=>{
  if(busyRef.current)return;
  busyRef.current=true;setBusy(true);setError('');setSaveError('');setNotice('');
  let stage='Analysis';
  const reviewOnly=inlineEdit&&!inlineEdit.commercial;
  const batch=acceptSuggestions?bulkSuggestions:new Map();
  const nextMatches=matches.map(match=>{
   const suggested=batch.get(match.quotationLineId);
   const change=reviewOnly&&match.quotationLineId===inlineEdit.lineId?inlineEdit.change:
    suggested?{requisitionItemId:suggested,status:'matched',reason:'Confirmed suggested item in batch review'}:null;
   return change?{...match,...change,method:'manual',reviewed:true}:match;
  });
  const nextDirty=[...new Set([...dirtyIds,...batch.keys(),...(reviewOnly?[inlineEdit.lineId]:[])])];
  if(reviewOnly){setMatches(nextMatches);setDirtyIds(nextDirty)}
  try{
   let previous=data?{data,matches:nextMatches}:null,reviewDirty=nextDirty,savedOverrides=overrides;
   if(inlineEdit?.commercial){
    if(dirtyIds.length)throw Error('Save the other pending corrections first.');
    stage='Saving quoted product';setProgress(stage);
    const lineMap=await saveManualOffer(requisitionId,{...data,matches},inlineEdit.match,inlineEdit.change,inlineEdit.commercial);
    setPreview(null);
    savedOverrides=Object.fromEntries(Object.entries(overrides).map(([item,line])=>[item,lineMap.get(line)]).filter(([,line])=>line));
    previous=null;reviewDirty=[];
   }
   const keepStrategy=Boolean(mode===null&&(inlineEdit||nextDirty.length)&&strategy);
   const onlySupplier=mode==='supplier'||mode===null&&preferredScope;
   const supplierId=onlySupplier?selectedSupplierId:keepStrategy&&strategy==='single'?selectedChoice?.quoteId:null;
   const selection=keepStrategy&&strategy==='split'&&!onlySupplier?{strategy:'split'}:supplierId?{strategy:'single',quoteId:supplierId,onlySupplier}:null;
   const result=await analyzeQuotationComparison({requisitionId,currency,previous,dirtyIds:reviewDirty,overrides:mode==="supplier"?{}:savedOverrides,selection,cachedRates:rates,
     automationAttempts:mode?automationAttempts.current:null,requestKeyFor:fingerprint=>{
    if(requestKeyRef.current?.fingerprint!==fingerprint)requestKeyRef.current={fingerprint,key:crypto.randomUUID()};
    return requestKeyRef.current.key;
   },onProgress:value=>{stage=value;setProgress(value)}},analysisApi);
   setPreferredScope(onlySupplier);setData(result.workspace);setMatches(result.matches);setRates(result.rates);setPreview(result.preview);setOverrides(result.overrides);setDirtyIds([]);setAssignmentDrafts({});setOpen(true);
   const choice=keepStrategy&&strategy==='split'?result.preview.strategies?.split:
    supplierId?result.preview.strategies?.single?.find(row=>row.quoteId===supplierId):null;
   setStrategy(keepStrategy?strategy:'');setSelectedChoice(null);
   if(choice?.available){
    const sameAllocation=Object.entries(choice.overrides).every(([item,line])=>result.preview.allocations.some(a=>a.itemId===item&&a.selectedLineId===line));
    const chosen=sameAllocation?result.preview:await previewComparison(requisitionId,{targetCurrency:currency,rates:result.rates,overrides:choice.overrides});
    if(!fullCoverage(chosen)||chosen.totals.grandTotal!==choice.total)throw Error('The selected strategy changed. Choose an eligible allocation again.');
    setPreview(chosen);setOverrides(choice.overrides);setStrategy(keepStrategy?strategy:'single');setSelectedChoice(choice);
    if(!inlineEdit)setTimeout(()=>document.querySelector('#item-assignments')?.scrollIntoView({behavior:'smooth',block:'start'}),0);
   }else if(keepStrategy&&strategy==='manual'&&fullCoverage(result.preview)){
    setSelectedChoice({available:true,total:result.preview.totals.grandTotal,overrides:result.overrides,suppliers:[]});
   }
   if(inlineEdit)setNotice('Offer review saved and comparison refreshed.');
   else if(choice)setNotice(choice.available?choice.supplier+' selected. Review the item prices and finalize the comparison before preparing a client quotation.':choice.supplier+' cannot cover every item: '+choice.reason);
   else{
    const refreshedLines=new Map(result.workspace.lines.map(line=>[line.id,line]));
    const pending=reviewMatches(result.matches,refreshedLines,onlySupplier?selectedSupplierId:null,showAllSuppliers).filter(requiresReview);
    setNotice(result.matches.filter(m=>m.status==='matched').length+' offers matched; '+pending.length+' need review.');
   }
  }catch(e){if(e.quotationSaved){setPreview(null);setSelectedChoice(null)}setError(stage+': '+err(e))}
  finally{setProgress('');setBusy(false);busyRef.current=false}
 };
 const analyze=()=>{setShowAllSuppliers(false);return refreshComparison(null,false,'all')};
 const chooseSupplier=()=>{setShowAllSuppliers(false);return refreshComparison(null,false,'supplier')};
 const reviewOffer=(match,change,commercial=null)=>refreshComparison({lineId:match?.quotationLineId,match,change,commercial});
 const editMatch=(lineId,change)=>{if(busyRef.current)return;setNotice('');setSaveError('');setMatches(old=>old.map(m=>m.quotationLineId===lineId?{...m,...change,reviewed:true,method:'manual'}:m));setDirtyIds(old=>old.includes(lineId)?old:[...old,lineId]);setPreview(null)};
 const [assignmentDrafts,setAssignmentDrafts]=useState({});
 const choose=(match,itemId,clarified=false)=>{
  setAssignmentDrafts(current=>({...current,[match.quotationLineId]:itemId||null}));
  if(itemId===match.requisitionItemId&&['matched','alternative'].includes(match.status))return;
  if(itemId&&(confirmConflict(match,itemId)||(match.purchasingBlocker&&itemId===match.requisitionItemId)))return;
  if(itemId&&assignedItemsForOffer(matches,match).has(itemId))return;
  const missing=itemId?offerClarifications(match,itemId):[];
  if(missing.includes('commercial unit or pack conversion')||missing.length&&!clarified)return;
  const alternative=match.status==='alternative'||lineBy.get(match.quotationLineId)?.is_alternative===true;
  editMatch(match.quotationLineId,{requisitionItemId:itemId||null,status:alternative?'alternative':itemId?'matched':'uncertain',
   reason:itemId?(missing.length?'Confirmed '+missing.join(', '):'Manual item correction'):'Manual match cleared'});
 };
 const continueTest=async()=>{if(!procurementTestMode||!data||!preview)return;setBusy(true);setError('');try{if(!(await getComparisonTestMode(requisitionId)).enabled)throw Error('Local test mode requires NEXAPORT_PROCUREMENT_TEST_MODE=1 and local PostgreSQL on the backend.');saveTestDraft(requisitionId,{data,matches,preview,currency});setNotice('TEST / INCOMPLETE draft saved locally. Continue to the test preview below.');onSaved?.();setTimeout(()=>document.querySelector('#test-mode-preview')?.scrollIntoView({behavior:'smooth'}),0);}catch(e){setError(err(e))}finally{setBusy(false)}};
 const calculate=async next=>{setBusy(true);setError('');setSaveError('');try{const value=await previewComparison(requisitionId,{targetCurrency:currency,rates,overrides:next});setPreview(value);return value}catch(e){setSaveError(err(e));return null}finally{setBusy(false)}};
 const select=async(name,choice)=>{if(!choice?.available||busyRef.current)return;busyRef.current=true;setBusy(true);setSaveError('');try{const value=await previewComparison(requisitionId,{targetCurrency:currency,rates,overrides:choice.overrides});if(value.allocations.some(a=>a.status!=='covered')||value.totals.grandTotal!==choice.total)throw Error('Selected strategy and calculated total differ. Analyze again before finalizing.');setPreview(value);setOverrides(choice.overrides);setStrategy(name);setSelectedChoice(choice);saveKeyRef.current=null}catch(e){setSaveError(err(e));setSelectedChoice(null);setStrategy('')}finally{setBusy(false);busyRef.current=false}};
 const allocate=async()=>{
  if(busyRef.current||finalizationReason)return;
  busyRef.current=true;setBusy(true);setSaveError('');
  const allocation=Object.fromEntries(preview.allocations.map(row=>[row.itemId,row.selectedLineId]));
  const fingerprint=JSON.stringify({matchRevision:data.matchRevision,currency,rates,allocation,strategy});
  if(saveKeyRef.current?.fingerprint!==fingerprint)saveKeyRef.current={fingerprint,key:crypto.randomUUID()};
  try{
   const value=await saveComparisonRevision(requisitionId,{requestKey:saveKeyRef.current.key,matchRevisionId:data.matchRevision,targetCurrency:currency,rates,overrides:allocation,strategy});
   const loaded=await getComparison(requisitionId);
   if(loaded.comparison?.id!==value.id)throw Error('The comparison was saved but its revision could not be verified. Reload the page before retrying.');
   setData(loaded);setMatches(loaded.matches);setRates(loaded.comparison.fx_snapshot_json||[]);
   setNotice('Comparison revision '+value.revision_number+' finalized · '+value.target_currency+' '+value.totals_json?.grandTotal);
   saveKeyRef.current=null;onSaved?.();setTimeout(()=>document.querySelector('#client-quotation')?.scrollIntoView({behavior:'smooth',block:'start'}),0);
  }catch(e){setSaveError(err(e))}
  finally{setBusy(false);busyRef.current=false}
 };
 const lineBy=new Map(data?.lines.map(l=>[l.id,l])||[]),itemBy=new Map(data?.items.map(i=>[i.id,i])||[]),unresolved=matches.filter(requiresReview).length;
 const preferredSupplier=data?.quotes.find(quote=>quote.quote_id===selectedSupplierId);
 const needsManualEntry=match=>requiresReview(match)||unmatchedOffer(match)||ignored(match);
 const scopedMatches=reviewMatches(matches,lineBy,preferredScope?selectedSupplierId:null,showAllSuppliers);
 const suggestionCounts=new Map();
 const eligibleSuggestions=scopedMatches.filter(match=>{
  const id=match.suggestedItemId,line=lineBy.get(match.quotationLineId);
  const candidate=match.candidates?.find(value=>value.itemId===id);
  const identifier=candidate?.diagnostics?.identifier;
  const runner=match.candidates?.find(value=>value.itemId!==id&&!value.conflict);
  const competing=runner&&candidate?.rawScore-runner.rawScore<(candidate?.diagnostics?.tokenSimilarity===undefined?18:12);
  if(!requiresReview(match)||!id||Object.hasOwn(assignmentDrafts,match.quotationLineId)||dirtyIds.includes(match.quotationLineId)||
     match.purchasingBlocker||match.status==='conflict'||line?.is_alternative||confirmConflict(match,id)||competing||
     /multiple plausible|multiple supplier lines/i.test(match.reason||'')||candidate?.corroborated===false||
     offerClarifications(match,id).length||assignedItemsForOffer(matches,match).has(id)||
     !(identifier?.maker||identifier?.impa||identifier?.model||identifier?.number))return false;
  const key=match.quotationRevisionId+':'+id;
  suggestionCounts.set(key,(suggestionCounts.get(key)||0)+1);
  return true;
 });
 const bulkSuggestions=new Map(eligibleSuggestions
  .filter(match=>suggestionCounts.get(match.quotationRevisionId+':'+match.suggestedItemId)===1)
  .map(match=>[match.quotationLineId,match.suggestedItemId]));
 const reviewCount=scopedMatches.filter(needsManualEntry).length;
 const preferredComplete=preview?.strategies?.single?.some(row=>row.quoteId===selectedSupplierId&&row.available);
 const savedAllocation=data?.comparison?.allocation_json||[],savedSupplierNames=[...new Set(savedAllocation.map(a=>lineBy.get(a.selectedLineId)?.supplier_name).filter(Boolean))];
 const coveredItems=new Set(scopedMatches.filter(m=>m.status==='matched').map(m=>m.requisitionItemId));
 const missingBySupplier=(data?.quotes||[]).map(q=>{const owned=matches.filter(m=>lineBy.get(m.quotationLineId)?.quote_id===q.quote_id),covered=new Set(owned.filter(m=>['matched','alternative'].includes(m.status)).map(m=>m.requisitionItemId));return {name:q.supplier_name,covered:covered.size,missing:data.items.filter(i=>!covered.has(i.id)),pending:owned.filter(m=>!['matched','extra','alternative'].includes(m.status)).length}});
 const comparisonStrategies=preview?.strategies||{single:[],split:{available:false,reason:'Comparison strategies require the updated backend.'},limitation:'Review every allocation before saving.'};const bestSingle=comparisonStrategies.single.find(s=>s.available),split=comparisonStrategies.split;
 const supplierQuotes=data?.quotes||[];
 const pendingByQuote=new Map(supplierQuotes.map(q=>[q.quote_id,matches.filter(m=>lineBy.get(m.quotationLineId)?.quote_id===q.quote_id&&!['matched','alternative','extra'].includes(m.status)).length]));
 const hasPendingOffers=matches.some(m=>(needsMatchReview(m)||m.purchasingBlocker)&&!excludedOffer(m));
 const pendingOffers=scopedMatches.filter(m=>supportsDirectQuotationEntry&&(unmatchedOffer(m)||ignored(m))||m.purchasingBlocker||!['matched','extra'].includes(m.status)&&!ignored(m));
 const uncovered=preview?.allocations.filter(row=>row.status!=='covered')||[];
 const finalizationReason=dirtyIds.length?'Save your offer corrections before finalizing.':
  !data?.matchRevision?'Save the current match review before finalizing.':
  preview?.finalizationBlock||(uncovered.length?'Select a full-quantity eligible offer for item '+(itemBy.get(uncovered[0].itemId)?.clientItemNumber||uncovered[0].itemId)+'.':
  !selectedChoice?'Select a complete single supplier, a feasible split, or a manual allocation.':'');
 const offerEditor=(match,item)=>supportsDirectQuotationEntry
  ?<ManualOfferEditor key={match?.quotationLineId||'new-'+item.id} match={match} line={lineBy.get(match?.quotationLineId)} original={item} workspace={data} matches={matches} busy={busy} onReview={reviewOffer}/>
  :<InlineOfferReview key={match.quotationLineId} match={match} line={lineBy.get(match.quotationLineId)} original={item}
    items={data.items} assigned={assignedItemsForOffer(matches,match)} busy={busy} onReview={reviewOffer}/>;
 const priceRows=preview?.allocations.map(allocation=>{
  const item=itemBy.get(allocation.itemId);
  const feasible=allocation.options.filter(option=>Number(option.availableQuantity)>=Number(allocation.requiredQuantity));
  const best=feasible.reduce((winner,option)=>!winner||Number(option.convertedCost)<Number(winner.convertedCost)?option:winner,null);
  return {allocation,item,best};
 })||[];
 return <section id="quote-comparison" className="intake-section quote-comparison"><div className="intake-table-head"><div><h2>Compare &amp; price</h2><p>Match finalized supplier quotations and compare feasible purchasing choices.</p></div><div className="comparison-analyze-controls"><label className="received-comparison-currency">Comparison currency<CurrencySelect label="Comparison currency" value={currency} disabled={busy} onChange={code=>{if(!code)return;setCurrency(code);setRates([]);setPreview(null)}}/></label><button type="button" className="intake-primary" disabled={busy} onClick={analyze}>{busy?progress||'Analyzing…':'Analyze & Compare Quotations'}</button></div></div>
 <div id="manual-compare" className="comparison-manual-start"><div><h3>Choose a supplier</h3><p>Review one supplier’s prices against every requested item. Confirm the allocation before preparing a client quotation.</p></div><label>Supplier<select aria-label="Supplier to review" value={selectedSupplierId} disabled={busy||!data?.quotes?.length} onChange={e=>{setSelectedSupplierId(e.target.value);setShowAllSuppliers(false);setPreferredScope(false);setPreview(null);setSelectedChoice(null);setStrategy('')}}><option value="">Select supplier</option>{(data?.quotes||[]).map(q=><option key={q.quote_id} value={q.quote_id}>{q.supplier_name}</option>)}</select></label><button type="button" className="intake-primary" disabled={busy||!selectedSupplierId} onClick={chooseSupplier}>{busy?progress||'Reviewing…':preferredComplete?'Continue with '+preferredSupplier.supplier_name:'Review supplier prices'}</button>{data&&!data.quotes.length&&<p className="comparison-manual-empty">Finalize a supplier quotation to compare its items.</p>}</div>
  {error&&<p className="intake-error" role="alert">{error}</p>}{notice&&<p className="intake-notice" role="status">{notice}</p>}
 {open&&data&&<><div className="received-summary"><strong>{data.items.length} original items</strong><span>{preferredScope&&!showAllSuppliers?preferredSupplier?.supplier_name:data.quotes.length+' suppliers'}</span><span>{coveredItems.size}/{data.items.length} items covered</span><span>{preferredScope&&!showAllSuppliers?reviewCount:unresolved} offers need review</span></div>
 <div className="comparison-coverage"><strong>Confirmed coverage by supplier</strong>{missingBySupplier.filter(q=>!preferredScope||showAllSuppliers||q.name===preferredSupplier?.supplier_name).map(q=><details key={q.name}><summary>{q.name}: {q.covered}/{data.items.length} confirmed · {q.missing.length} not yet confirmed{q.pending?` · ${q.pending} offers awaiting review`:''}</summary><p>{q.missing.length?`Original item numbers without a confirmed offer: ${q.missing.map(i=>i.clientItemNumber).join(', ')}${q.pending?`. Review ${q.pending} supplier offers before treating these as unquoted.`:''}`:'All original items have a confirmed offer.'}</p></details>)}</div>
 <details className="comparison-exceptions">
  <summary>Unmatched products · {reviewCount}{dirtyIds.length?' · '+dirtyIds.length+' unsaved corrections':''}</summary>
  {saveError&&<p role="alert" className="intake-error">{saveError}</p>}
  <div className="comparison-review-controls">
   {preferredScope&&preferredSupplier&&<label><input type="checkbox" checked={showAllSuppliers} onChange={e=>setShowAllSuppliers(e.target.checked)}/> Show all suppliers</label>}
   <label><input type="checkbox" checked={!unresolvedOnly} onChange={e=>setUnresolvedOnly(!e.target.checked)}/> Show all offers</label>
   {(dirtyIds.length>0||bulkSuggestions.size>0)&&<button type="button" className="intake-primary" disabled={busy} onClick={()=>refreshComparison(null,true)}>Confirm all valid assignments and continue</button>}
   {!dirtyIds.length&&preferredSupplier&&(preferredComplete||!reviewCount)&&<button type="button" className="intake-primary" disabled={busy} onClick={chooseSupplier}>Continue with {preferredSupplier.supplier_name}</button>}
  </div>
  {unresolvedOnly&&!reviewCount&&!dirtyIds.length?<p>{preferredScope&&preferredSupplier&&!showAllSuppliers?'No offers need review for '+preferredSupplier.supplier_name+'.':'All offers are matched, alternatives, or confirmed extras.'}</p>:
   <div className="intake-table-wrap"><table><thead><tr><th>Supplier offer</th><th>State</th><th>Original item</th><th>Evidence and suggestions</th></tr></thead>
    <tbody>{scopedMatches.filter(m=>!unresolvedOnly||needsManualEntry(m)||dirtyIds.includes(m.quotationLineId)).map(m=>{
     const l=lineBy.get(m.quotationLineId),assigned=assignedItemsForOffer(matches,m);
     const selected=Object.hasOwn(assignmentDrafts,m.quotationLineId)?assignmentDrafts[m.quotationLineId]:m.requisitionItemId||bulkSuggestions.get(m.quotationLineId);
     const suggestion=itemBy.get(m.suggestedItemId);
     const identifier=m.candidates?.find(candidate=>candidate.itemId===m.suggestedItemId)?.diagnostics?.identifier;
     const suggestedAvailable=Boolean(suggestion&&!assigned.has(suggestion.id)&&(identifier?.maker||identifier?.impa||identifier?.number||identifier?.model));
     const target=selected||m.suggestedItemId;
     const missing=target?offerClarifications(m,target):[];
     const unitDifference=missing.includes('commercial unit or pack conversion');
     const conflicting=target&&(confirmConflict(m,target)||(m.purchasingBlocker&&target===m.requisitionItemId));
     const available=availableMatchItems(data.items,assigned,selected);
     return <tr key={m.quotationLineId}>
      <td>{l?.supplier_name}: {l?.description}<small>{l?.quantity} {l?.uom}</small></td>
      <td>{dirtyIds.includes(m.quotationLineId)?'Ready to save':bulkSuggestions.has(m.quotationLineId)?'Suggested · confirm in batch':statusLabel(m)}</td>
      <td><MatchItemSelector line={l} items={available} value={selected} disabled={busy} onChange={value=>choose(m,value)}/>
       {selected&&<button type="button" disabled={busy} onClick={()=>choose(m,null)}>Clear assignment</button>}
      </td>
      <td>{suggestion&&<small>Suggested: {suggestion.clientItemNumber} · {suggestion.description}</small>}
       {suggestedAvailable&&!selected&&!missing.length&&!conflicting&&<button type="button" onClick={()=>choose(m,suggestion.id)} disabled={busy}>Use suggested item</button>}
       {conflicting?<small>Check technical specifications. Choose a compatible product or correct the supplier quotation.</small>:
        unitDifference?<small>Confirm the supplier’s unit or pack size. Quote: {l?.uom||'missing'}. RFQ: {itemBy.get(target)?.uom||'missing'}. Correct the quotation before purchasing.</small>:
        missing.length>0?<label><input type="checkbox" disabled={busy||!selected&&!suggestedAvailable} checked={Boolean(selected&&m.requisitionItemId===selected&&m.reviewed)} onChange={event=>choose(m,event.target.checked?target:null,event.target.checked)}/> I verified {missing.map(key=>clarificationLabels[key]||key).join(', ')}</label>:
        !suggestion&&<small>Could not match product automatically. Select the original product.</small>}
      </td>
     </tr>;
    })}</tbody>
   </table></div>}
 </details>
 <details><summary>Quotation line → original item mappings</summary>{matches.map(m=>{const line=lineBy.get(m.quotationLineId),item=itemBy.get(m.requisitionItemId);return <p key={m.quotationLineId}>{line?.supplier_name} line {line?.source_order}: {line?.description} → {item?`item ${item.clientItemNumber} · ${item.description}`:'No original item'} ({statusLabel(m)})</p>})}</details>
 {rates.length>0&&<p className="rfq-guidance">{rates.map(r=>`${r.base}→${r.quote} ${r.rate} · ${r.provider} ${r.effectiveDate}${r.stale?' (stale)':''}`).join(' | ')}</p>}{rates.length>0&&<details><summary>Administrator FX override</summary>{rates.map((r,index)=><div key={r.base}><label>{r.base} to {r.quote} rate<input value={r.rate} onChange={e=>{setRates(old=>old.map((x,i)=>i===index?{...x,rate:e.target.value,override:true}:x));setPreview(null)}}/></label><label>Reason<input value={r.reason||''} onChange={e=>{setRates(old=>old.map((x,i)=>i===index?{...x,reason:e.target.value,override:true}:x));setPreview(null)}}/></label></div>)}</details>}
 {data.comparison&&<div className="received-summary" role="status"><strong>Finalized comparison · revision {data.comparison.revision_number}</strong><span>{savedSupplierNames.length===1?'Complete single supplier':'Supplier split'} · {savedSupplierNames.join(', ')}</span><span>Items: {savedAllocation.filter(a=>a.status==='covered').length}/{data.items.length}</span><span>Total estimated landed cost: {data.comparison.target_currency} {data.comparison.totals_json?.grandTotal}</span></div>}
 {data.comparison&&<div className="comparison-price-sheet"><h3>{data.comparison.totals_json?.strategy==='split'?'Saved feasible split':data.comparison.totals_json?.strategy==='single'?'Saved single supplier':'Saved allocation'}</h3><div className="intake-table-wrap"><table><thead><tr><th>Original item</th><th>Supplier</th><th>Quantity</th><th>Unit price</th><th>Converted total</th></tr></thead><tbody>{savedAllocation.map(a=>{const item=itemBy.get(a.itemId),line=lineBy.get(a.selectedLineId);return <tr key={a.itemId}><td>{item?.clientItemNumber} · {item?.description}</td><td>{line?.supplier_name||'Unavailable'}</td><td>{a.requiredQuantity} {item?.uom}</td><td>{a.selectedPrice?.originalCurrency||line?.currency} {a.selectedPrice?.originalUnitPrice||line?.unit_price}</td><td>{data.comparison.target_currency} {a.selectedPrice?.convertedCost||'—'}</td></tr>})}</tbody></table></div>{(data.comparison.totals_json?.charges||[]).map((c,i)=><p key={i}>{c.label||c.kind} ({c.kind}): {data.comparison.target_currency} {c.amount}</p>)}</div>}
 {preview&&<><div className="comparison-strategies"><article><h3>Cheapest complete single supplier</h3>{bestSingle?<><strong>{bestSingle.supplier} · {currency} {bestSingle.total}</strong><p>All {data.items.length} items and quantities, including that supplier’s charges.</p><button type="button" className={strategy==='single'?'intake-primary':''} disabled={busy} onClick={()=>select('single',bestSingle)}>Select complete supplier</button></>:<p>Unavailable: {comparisonStrategies.single.map(s=>`${s.supplier}: ${s.missingItems?.join(', ')||s.reason}`).join(' · ')||'No supplier covers every required item and quantity.'}</p>}<details><summary>Supplier ranking and charges</summary>{comparisonStrategies.single.map(s=><p key={s.quoteId}>{s.supplier}: {s.available?`${currency} ${s.total} total, including charges`:s.reason}</p>)}</details></article><article><h3>Estimated feasible split</h3>{split?.available?<><strong>{currency} {split.total}</strong><p>{split.suppliers.length} suppliers · {split.estimatedSavings===null?'No complete single-supplier comparison':`${split.estimatedSavings.startsWith("-")?"Additional cost":"Estimated savings"} ${currency} ${split.estimatedSavings.replace(/^-/,"")}`}</p><button type="button" className={strategy==='split'?'intake-primary':''} disabled={busy} onClick={()=>select('split',split)}>Select estimated split</button><details><summary>Supplier allocations and charges</summary>{split.suppliers.map(s=><p key={s.quoteId}>{s.supplier}: {s.itemCount} items ({s.itemNumbers.join(', ')}) · items {currency} {s.items} + charges {currency} {s.charges} = {currency} {s.total}</p>)}</details></>:<p>{split?.reason||'No complete feasible combination.'}</p>}</article></div><p className="rfq-guidance">Estimated recommendation. {comparisonStrategies.limitation} {split?.method||''}</p>{hasPendingOffers&&<p className="rfq-guidance">Recommendations use currently eligible offers. Reviewing other offers may change the lowest cost.</p>}
 <p><a href="#item-assignments">Compare items yourself</a>{selectedChoice&&<> · <a href="#comparison-finalization">Review finalization</a></>}</p>
 <div className="comparison-price-sheet"><div className="comparison-price-head"><h3>Product prices</h3><p>Original supplier prices and converted prices use the FX snapshots above. Totals include the required quantity where offered in full; supplier charges appear in the strategy totals.</p></div><div className="intake-table-wrap"><table><thead><tr><th>Original item</th>{supplierQuotes.map(q=><th key={q.quote_id}>{q.supplier_name}</th>)}<th>Lowest valid item offer</th></tr></thead><tbody>{priceRows.map(({allocation,item,best})=><tr key={allocation.itemId}><td><strong>{item?.clientItemNumber} · {item?.description}</strong><small>Required {allocation.requiredQuantity} {item?.uom}</small></td>{supplierQuotes.map(q=>{const options=allocation.options.filter(option=>option.quoteId===q.quote_id).sort((a,b)=>Number(a.convertedCost)-Number(b.convertedCost));const option=options.find(candidate=>Number(candidate.availableQuantity)>=Number(allocation.requiredQuantity))||options[0];const quoted=matches.filter(m=>m.requisitionItemId===allocation.itemId&&lineBy.get(m.quotationLineId)?.quote_id===q.quote_id);const unpriced=quoted.some(m=>{const line=lineBy.get(m.quotationLineId);return !line?.unit_price||!line?.currency});return <td key={q.quote_id} className={best?.lineId===option?.lineId?'comparison-best-price':''}>{option?<><strong>{option.originalCurrency} {option.originalUnitPrice} / unit</strong><small>{currency} {option.convertedUnitPrice} / unit</small><small>{Number(option.availableQuantity)>=Number(allocation.requiredQuantity)?`Required total ${currency} ${option.convertedCost}`:`Partial: ${option.availableQuantity} quoted; ${allocation.requiredQuantity} required`}</small>{option.leadTime&&<small>Lead time: {option.leadTime}</small>}{options.length>1&&<small>{options.length} matching offers</small>}</>:<span className="comparison-price-state">{unpriced?'Missing price or currency':pendingByQuote.get(q.quote_id)?`Not confirmed · ${pendingByQuote.get(q.quote_id)} offers need review`:'Not quoted'}</span>}</td>})}<td>{best?<><strong>{best.supplier}</strong><small>{currency} {best.convertedCost} for required quantity</small></>:<span className="comparison-price-state">Not included in draft total — no confirmed full-quantity priced offer</span>}</td></tr>)}</tbody></table></div></div>
 <div className="received-summary"><strong>{preview.allocations.some(a=>a.status!=='covered')?'Incomplete allocation':(strategy?'Selected allocation':'Suggested allocation')+' · '+preview.totals.currency+' '+preview.totals.grandTotal}</strong><span>{preview.allocations.filter(a=>a.status!=='covered').length} items lack coverage</span><span>{preview.charges.length} supplier charges counted once each</span></div>{preview.charges.map((charge,index)=><p key={`${charge.quoteId}-${index}`} className="rfq-guidance">{charge.supplier} · {charge.label||charge.kind} ({charge.kind}): {currency} {charge.amount}</p>)}{preview.allocations.filter(a=>a.status!=='covered').map(a=>{const item=itemBy.get(a.itemId);return <p className="intake-warning" key={a.itemId}>Item {item?.clientItemNumber} · {item?.description} · {a.requiredQuantity} {item?.uom} — Not included in draft total.</p>})}<section id="item-assignments" className="comparison-assignments comparison-manual-items"><h3>Compare items yourself</h3>
 <p>Choose from full-quantity eligible offers. Recalculate the estimated landed cost as you change each selection.</p>
 {strategy==='manual'&&<div className="received-summary" role="status">
  <strong>Manual allocation · {currency} {preview.totals.grandTotal}</strong>
  <span>{preview.allocationSummary?.covered??preview.allocations.filter(a=>a.status==='covered').length}/{data.items.length} items covered</span>
  {split?.available&&<span>Estimated feasible split · {currency} {split.total}</span>}
  {preview.allocationSummary?.difference!=null&&<span>Manual minus automatic · {currency} {preview.allocationSummary.difference}</span>}
 </div>}
 <div className="intake-table-wrap"><table><thead><tr><th>Original item</th><th>Eligible supplier offers and review</th><th>Selected</th><th>Status</th></tr></thead><tbody>
 {preview.allocations.map(a=>{
  const item=itemBy.get(a.itemId);
  const eligible=a.options.filter(o=>Number(o.availableQuantity)>=Number(a.requiredQuantity));
  const pending=pendingOffers.filter(m=>(m.requisitionItemId||m.suggestedItemId)===a.itemId);
  return <tr key={a.itemId}>
   <td>{item?.clientItemNumber} · {item?.description}<small>Needed {a.requiredQuantity} {item?.uom}</small></td>
   <td>{eligible.length?eligible.map(o=>{
    const quoted=lineBy.get(o.lineId),match=matches.find(m=>m.quotationLineId===o.lineId);
    return <div key={o.lineId}><strong>{o.supplier}</strong><small>{quoted?.description}</small>
     <small>{o.originalCurrency} {o.originalUnitPrice} → {currency} {o.convertedUnitPrice} per unit · {currency} {o.convertedCost} for required quantity</small>
     <small>Quoted {o.availableQuantity} {quoted?.uom} · {match?.reason||'Confirmed match'}</small>{match?.reviewConflict?.length>0&&<small className="intake-warning">Reviewed conflict · {match.reviewConflict.map(x=>x.attribute).join(', ')}</small>}</div>
   }):'No eligible full-quantity offer'}
   {pending.map(m=>offerEditor(m,item))}
   {supportsDirectQuotationEntry&&!eligible.length&&!pending.length&&offerEditor(null,item)}

   </td>
   <td><select aria-label={'Supplier for '+item?.clientItemNumber} disabled={busy||!eligible.length} value={a.selectedLineId||''} onChange={async e=>{
    const next={...overrides},lineId=e.target.value;
    if(lineId)next[a.itemId]=lineId;else delete next[a.itemId];
    const value=await calculate(next);
    if(!value)return;
    setStrategy('manual');setOverrides(next);setSelectedChoice(value.allocations.every(row=>row.status==='covered')?{available:true,total:value.totals.grandTotal,overrides:next,suppliers:[]}:null);
   }}><option value="">Use automatic selection</option>{eligible.map(o=><option key={o.lineId} value={o.lineId}>{o.supplier}</option>)}</select>
   {a.status!=='covered'&&<small>Outside the draft total</small>}</td>
   <td className="comparison-allocation-status">{a.status}</td>
  </tr>;
 })}
 </tbody></table></div>
 {pendingOffers.filter(m=>!(m.requisitionItemId||m.suggestedItemId)).map(m=>offerEditor(m))}
 </section><p className="rfq-guidance">{preview.limitations.join(' · ')}</p>{selectedChoice&&<div className="received-summary" role="status"><strong>Selected strategy: {strategy==='single'?'Complete single supplier':strategy==='manual'?'Manual item allocation':'Feasible supplier split'}</strong><span>{selectedChoice.suppliers?.map(s=>s.supplier).join(', ')||selectedChoice.supplier||[...new Set(preview.allocations.map(a=>lineBy.get(a.selectedLineId)?.supplier_name).filter(Boolean))].join(', ')}</span><span>Items: {preview.allocations.filter(a=>a.status==='covered').length}/{data.items.length}</span><span>Total estimated landed cost: {currency} {selectedChoice.total}</span></div>}<div id="comparison-finalization" className="received-actions"><button type="button" className="intake-primary" disabled={busy||Boolean(finalizationReason)} onClick={allocate}>Finalize Comparison</button>{finalizationReason&&<p className="rfq-guidance" role="status">{finalizationReason}</p>}{saveError&&<p role="alert" className="intake-error">{saveError}</p>}{procurementTestMode&&(preview.allocations.some(a=>a.status!=='covered')||matches.some(ignored))&&<button type="button" disabled={busy||dirtyIds.length>0||unresolved>0} onClick={continueTest}>Save Draft / Continue in Test Mode</button>}</div></>}
 </>}</section>;
}
