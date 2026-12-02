import { Profiler, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {Download,History,Paperclip,Send,X} from 'lucide-react';
import api from '../api/axiosClient.js';
import PilotQuoteComparison from './PilotQuoteComparison.jsx';
import PilotRfqPdfPreview from './PilotRfqPdfPreview.jsx';
import './ProcurementChatPilot.css';
import {procurementChatPilotEnabled} from '../config/procurementChatPilot';

const endpoint = '/procurement/chat-pilot';
const page = '/procurement/chat-pilot';
function documentAnswerOrigin(question) {
  if (!question) return null;
  const lastProvider = question.providers?.at(-1)?.provider;
  const provider = { groq:'Groq', gemini:'Gemini' }[lastProvider] || 'Provider';
  const labels = {
    local: question.grounded ? 'Verified local lookup' : 'Local lookup · no verified figures',
    groq: 'Groq answer · source verified',
    gemini: 'Gemini layout answer · source verified',
    local_after_failure: 'Local lookup · ' + provider + ' call failed',
    local_after_rejection: 'Local lookup · ' + provider + ' response did not resolve the missing figures',
    provider_unverified: provider + ' response received · no verified answer',
    provider_failed: provider + ' call failed',
    provider_unavailable: 'Provider unavailable · no call made',
    no_lookup: 'No provider call',
  };
  if (question.attribution) return labels[question.attribution] || null;
  const completed = question.providers?.filter(attempt => attempt.outcome === 'ok').at(-1);
  if (completed?.provider === 'groq' && question.grounded) return labels.groq;
  if (completed?.provider === 'gemini' && question.grounded) return labels.gemini;
  if (completed) return labels.provider_unverified;
  return 'Answer origin unavailable';
}

const attachmentRole = purpose => purpose === 'quotation' ? 'Supplier quotation' : 'RFQ';
const attachmentStatus = { saved:'Saved', read:'Read', partially_read:'Partially read', failed:'Failed' };

const errorText = error => error.response?.data?.message || error.message || 'Request failed';

function comparisonDiagnosticsEnabled() {
  try {
    return import.meta.env.DEV && sessionStorage.getItem('pilotComparisonDiagnostics') === '1';
  } catch {
    return false;
  }
}

function comparisonDiagnostic(step, metadata) {
  if (!comparisonDiagnosticsEnabled()) return;
  performance.mark('pilot-comparison:' + step);
  console.debug('[procurement pilot comparison]', step, metadata ?? {});
}

function profileComparison(_id, phase, actualDuration) {
  comparisonDiagnostic('comparison-commit', { phase, renderMs: Math.round(actualDuration) });
}

function FileLink({ path, filename, onError, compact=false }) {
  async function follow(event) {
    event.preventDefault();
    try {
      const { data } = await api.get(path, { responseType: 'blob' });
      const href = URL.createObjectURL(data);
      const link = document.createElement('a');
      link.href = href;
      link.download = filename;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(href), 60_000);
    } catch (error) {
      onError(errorText(error));
    }
  }
  return <a href={api.getUri({ url: path })} onClick={follow}
    aria-label={compact ? `Download ${filename}` : undefined} title={compact ? `Download ${filename}` : undefined}>
    {compact&&<Download size={15} aria-hidden="true"/>}{compact ? null : 'Download'}
  </a>;
}

function AttachmentReceipt({ receipt }) {
  if (!receipt) return null;
  const units = receipt.units || [];
  const read = units.filter(unit => unit.read === unit.planned).length;
  const label = receipt.status === 'read by Groq' ? 'Read by Groq' :
    receipt.status === 'partially read' ? 'Partially read' : 'Local extraction only';
  return <details>
    <summary>{label}{receipt.reused && ' · reused'}</summary>
    <p>{receipt.successful} of {receipt.attempted} Groq calls completed
      {receipt.models?.length > 0 && ' · ' + receipt.models.join(', ')}.</p>
    {units.length > 0 && <p>{read} of {units.length} source sections read
      {receipt.evidenceTypes?.length > 0 && ' · ' + receipt.evidenceTypes.map(type => type.replaceAll('_', ' ')).join(', ')}.</p>}
    {receipt.providerStatus && <p>Groq request status {receipt.providerStatus}.</p>}
    {receipt.providerFailures?.map((failure, index) => <p key={index}>
      Groq failure · HTTP {failure.httpStatus ?? 'unknown'} · code {failure.code ?? 'unknown'} · type {failure.type ?? 'unknown'}
      {failure.requestId && ' · request ' + failure.requestId}
      {failure.retryAfter != null && ' · retry after ' + failure.retryAfter + (typeof failure.retryAfter === 'number' ? ' seconds' : '')}.
    </p>)}
    <p>Source validation {receipt.validation}.</p>
    {receipt.stages && <p>
      Source candidates {receipt.stages.sourceRowCandidates} · proposed {receipt.stages.modelProposedRows} ·
      decoded {receipt.stages.decodedRows} · validated {receipt.stages.validatedRows} ·
      saved offers {receipt.stages.savedOffers}
      {receipt.stages.savedLayoutOffers > 0 && ' (' + receipt.stages.savedLayoutOffers + ' from positioned layout)'}.
      {receipt.stages.layoutRecoveredRows > 0 && ' Layout recovery supplied or corrected ' +
        receipt.stages.layoutRecoveredRows + ' row(s).'}
    </p>}
    {!!Object.keys(receipt.stages?.finishReasons || {}).length && <p>
      Provider finish {Object.entries(receipt.stages.finishReasons).map(([label, count]) =>
        label.replaceAll('_', ' ') + ' (' + count + ')').join(', ')}.
    </p>}
    {!!Object.keys(receipt.stages?.rejections || {}).length && <p>
      Rejected citations {Object.entries(receipt.stages.rejections).map(([label, count]) =>
        label.replaceAll('_', ' ') + ' (' + count + ')').join(', ')}.
    </p>}
    {receipt.localExtraction && <p>Local reader {receipt.localExtraction.replaceAll('_', ' ')}.</p>}
    {!!receipt.reasonMessages?.length && <ul>{receipt.reasonMessages.map(reason => <li key={reason}>{reason}</li>)}</ul>}
    {units.filter(unit => unit.unresolvedRows?.length).map(unit => <p key={unit.number}>
      {unit.kind} {unit.number}, rows needing review {unit.unresolvedRows.join(', ')}.
    </p>)}
    {units.some(unit => unit.read < unit.planned) && <p>Incomplete sections{' '}
      {units.filter(unit => unit.read < unit.planned).map(unit => unit.kind + ' ' + unit.number).join(', ')}.</p>}
  </details>;
}

function RequestTable({ lines, onCorrect }) {
  if (!lines.length) return null;
  return <details className="pilot-request-table" open={lines.length <= 8}>
    <summary>{lines.length} requested {lines.length === 1 ? 'line' : 'lines'}</summary>
    <div className="intake-table-wrap pilot-comparison-scroll"><table>
      <thead><tr><th>Item and source</th><th>Description / specification</th><th>Identifier</th><th>Quantity</th><th>Unit</th></tr></thead>
      <tbody>{lines.map((line, index) => {
        const original = line.source_json;
        const corrected = line.corrections_json;
        const item = { ...original, ...corrected };
        return <tr key={line.id}>
          <td>{item.sourceNumber || index + 1}<br /><small>{item.sourceReference}</small></td>
          <td>{item.description}{item.details && <div>{item.details}</div>}</td>
          <td>{[item.impaCode, item.makerReference].filter(Boolean).join(' · ') || '—'}</td>
          <td><form onSubmit={event => {
            event.preventDefault();
            onCorrect(line.id, new FormData(event.currentTarget).get('quantity'));
          }}>
            <input key={item.quantity} name="quantity" aria-label={'Quantity for ' + item.sourceReference}
              type="number" min="0.001" step="any" required defaultValue={item.quantity} />
            <button type="submit">Save</button>
          </form>
            {corrected.quantity != null && <small>Source quantity {original.quantity}</small>}</td>
          <td>{item.unit || 'Not supplied'}{corrected.unit && <small>Buyer supplied{original.unit ? ' · source ' + original.unit : ''}</small>}</td>
        </tr>;
      })}</tbody>
    </table></div>
  </details>;
}

function ExtractionDetails({ record, casePath, onError, onRecord }) {
  const [busy, setBusy] = useState(false);
  const lineNumber = new Map();
  const requestNames = new Map(record.sources.map(source => [source.id, source.filename]));
  async function submit(sourceId, action) {
    setBusy(true);
    try {
      const { data } = await api.post(casePath + '/sources/' + sourceId + '/jobs', { action });
      for (let attempt = 0; attempt < 20; attempt++) {
        const job = (await api.get(casePath + '/jobs/' + data.data.id)).data.data;
        if (['complete', 'failed'].includes(job.status)) break;
        await new Promise(resolve => window.setTimeout(resolve, 700));
      }
      onRecord((await api.get(casePath)).data.data);
    } catch (error) {
      onError(errorText(error));
    } finally {
      setBusy(false);
    }
  }
  async function correct(event, line) {
    event.preventDefault();
    const quantity = new FormData(event.currentTarget).get('quantity');
    try {
      await api.patch(casePath + '/lines/' + line.id, { changes: { quantity } });
      onRecord((await api.get(casePath)).data.data);
    } catch (error) {
      onError(errorText(error));
    }
  }
  return <details open={record.lines.length > 0 && record.lines.length <= 10}>
    <summary>Requested items ({record.lines.length})</summary>
    {record.sources.filter(source => source.purpose !== 'quotation').map(source => <p key={source.id}>
      {source.filename}{' '}
      <button type="button" disabled={busy} onClick={() => submit(source.id, 'extract')}>Extract lines</button>{' '}
      <button type="button" disabled={busy} onClick={() => submit(source.id, 'check')}>Check for missing rows</button>
    </p>)}
    {record.jobs.map(job => <p key={job.id}>{job.action}: {job.status}
      {job.error_message && ' · ' + job.error_message}
      {job.result_json?.missing && ' · Missing rows: ' +
        (job.result_json.missing.map(row => row.sourceReference).join(', ') || 'none')}
    </p>)}
    <div className="intake-table-wrap pilot-comparison-scroll"><table>
      <thead><tr><th>Item</th><th>Description / specification</th><th>Identifier</th><th>Quantity</th><th>Unit</th><th>Source</th></tr></thead>
      <tbody>{record.lines.map(line => {
        const current = { ...line.source_json, ...line.corrections_json };
        const index = (lineNumber.get(line.source_id) || 0) + 1;
        lineNumber.set(line.source_id, index);
        const identifier = [current.impaCode, current.makerReference].filter(Boolean).join(' · ') || '—';
        return <tr key={line.id}>
          <td>#{current.sourceNumber || index}</td>
          <td>{current.description}{current.details && <details><summary>Details</summary>{current.details}</details>}</td>
          <td>{identifier}</td>
          <td><form onSubmit={event => correct(event, line)}>
            <input name="quantity" aria-label={'Quantity for ' + current.sourceReference}
              type="number" min="0" step="any" required defaultValue={current.quantity} style={{ width: '5rem' }} />{' '}
            <button type="submit">Save</button>
            {line.corrections_json?.quantity && <small> (source: {line.source_json.quantity})</small>}
          </form></td>
          <td>{current.unit || '—'}</td>
          <td><small>{requestNames.get(line.source_id)} · {current.sourceReference}{current.sourceMethod === 'ocr' ? ' (OCR)' : ''}</small></td>
        </tr>;
      })}</tbody>
    </table></div>
  </details>;
}

function RequisitionChat({ caseId, onActivity }) {
  const [record, setRecord] = useState(null);
  const [text, setText] = useState('');
  const [attachments, setAttachments] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState(null);
  const previewTrigger = useRef(null);
  const previewScrollTop = useRef(0);
  const rfqInput = useRef(null);
  const quotationsInput = useRef(null);
  const history = useRef(null);
  const shouldStickToBottom = useRef(true);
  const requestId = useRef(null);
  const casePath = endpoint + '/' + caseId;
  const updateComparison = useCallback(comparison => {
    setRecord(current => ({ ...current, comparison }));
  }, []);
  const renderSourceDownload = useCallback((id, filename) => id && (
    <FileLink path={casePath + '/sources/' + id + '/download'} filename={filename} onError={setError} />
  ), [casePath]);

  useEffect(() => {
    const controller = new AbortController();
    comparisonDiagnostic('open-case-get-start');
    api.get(casePath, { signal: controller.signal }).then(response => {
      comparisonDiagnostic('open-case-get-done', { hasComparison: Boolean(response.data.data.comparison) });
      setRecord(response.data.data);
    }).catch(error => {
      if (!controller.signal.aborted) setError(errorText(error));
    });
    return () => controller.abort();
  }, [casePath]);

  useEffect(() => {
    if (!history.current) return;
    comparisonDiagnostic('history-scroll-start');
    if (shouldStickToBottom.current) history.current.scrollTop = history.current.scrollHeight;
    comparisonDiagnostic('history-scroll-done');
  }, [record?.messages.length]);

  useEffect(() => {
    if (preview || !previewTrigger.current) return;
    if (history.current) history.current.scrollTop = previewScrollTop.current;
    previewTrigger.current.focus({ preventScroll: true });
    previewTrigger.current = null;
  }, [preview]);

  function selectFiles(event, purpose) {
    const files = Array.from(event.target.files);
    event.target.value = '';
    if (!files.length) return;
    const quoteCount = attachments.filter(item => item.purpose === 'quotation').length;
    if (purpose === 'quotation' && quoteCount + files.length > 5) {
      setError('Attach up to five supplier quotations per message.');
      return;
    }
    if (files.some(file => file.size > 10 * 1024 * 1024 || !/\.(pdf|xls|xlsx|doc|docx|csv)$/i.test(file.name))) {
      setError('Choose PDF, Excel, Word, or CSV attachments up to 10 MB each.');
      return;
    }
    requestId.current = null;
    setError('');
    setAttachments(current => [...current.filter(item => purpose !== 'request' || item.purpose !== 'request'),
      ...files.map(file => ({ id:crypto.randomUUID(), file, purpose }))]);
  }

  async function send(event) {
    event.preventDefault();
    if (busy || (!text.trim() && !attachments.length)) return;
    setBusy(true);
    setError('');
    requestId.current ||= crypto.randomUUID();
    const form = new FormData();
    form.append('requestId', requestId.current);
    form.append('text', text);
    for (const {file,purpose} of attachments) form.append(purpose === 'request' ? 'rfq' : 'quotations', file);
    let failureStage = 'send-post';
    try {
      comparisonDiagnostic('send-post-start');
      await api.post(casePath + '/messages', form, { headers: { 'Content-Type': undefined } });
      comparisonDiagnostic('send-post-done');
      failureStage = 'send-case-get';
      comparisonDiagnostic('send-case-get-start');
      const { data } = await api.get(casePath);
      comparisonDiagnostic('send-case-get-done', { hasComparison: Boolean(data.data.comparison) });
      setRecord(data.data);
      setText('');
      setAttachments([]);
      requestId.current = null;
      comparisonDiagnostic('sidebar-refresh-requested');
      onActivity();
    } catch (error) {
      comparisonDiagnostic('send-failed', { stage: failureStage, status: error.response?.status ?? null });
      setError(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function correctQuantity(lineId, quantity) {
    try {
      await api.patch(casePath + '/lines/' + lineId, { changes: { quantity } });
      setRecord((await api.get(casePath)).data.data);
    } catch (error) {
      setError(errorText(error));
    }
  }
  function pdfLinks(pdf) {
    const path = casePath + '/pdfs/' + pdf.id;
    return <div className="pilot-pdf-card">
      <strong>RFQ for {pdf.supplier_name}</strong>{pdf.item_count > 0 && ' · ' + pdf.item_count + ' lines'}{' '}
      <button type="button" onClick={event => {
        previewTrigger.current = event.currentTarget;
        previewScrollTop.current = history.current?.scrollTop || 0;
        setPreview({ path, filename: pdf.filename });
      }}>Open</button>
      <FileLink path={path} filename={pdf.filename} onError={setError} />
    </div>;
  }
  const sourcePath = id => casePath + '/sources/' + id + '/download';
  const comparison = record?.comparison && (
    <PilotQuoteComparison comparison={record.comparison} casePath={casePath}
      onComparison={updateComparison} renderDownload={renderSourceDownload} />
  );
  return <section className="pilot-rfq-chat" aria-label="Requisition conversation">
    <header><h2>{record?.title || 'Requisition'}</h2></header>
    <div className="pilot-rfq-history" ref={history} hidden={Boolean(preview)}
      onScroll={event=>{const pane=event.currentTarget;shouldStickToBottom.current=pane.scrollHeight-pane.scrollTop-pane.clientHeight<80}}>
      {error && <p role="alert">{error}</p>}
      {!record && !error && <p role="status">Loading requisition…</p>}
      {record && !record.messages.length && <p>Attach a PDF, Excel, Word, or CSV request and ask to extract items, find suppliers, or generate an RFQ.</p>}
      <ol className="pilot-rfq-messages">
        {record?.messages.map(message => {
          const details = message.details_json || {};
          const legacySource = !details.attachments && record.sources.find(source => source.id === message.id);
          const attached = details.attachments || (legacySource ? [{...legacySource,sourceId:legacySource.id}] : []);
          const answerOrigin = documentAnswerOrigin(details.documentQuestion);
          return <li key={message.id} className={message.kind === 'user' ? 'pilot-rfq-buyer' :
            details.requestSourceId ? 'pilot-rfq-request' : ''}>
            <strong>{message.kind === 'user' ? 'Buyer' : 'Procurement assistant'}</strong>
            <p>{message.body}</p>
            {answerOrigin && <small>{answerOrigin}</small>}
            {details.documentQuestion?.citations?.length > 0 && <ul className="pilot-citations" aria-label="Answer sources">
              {details.documentQuestion.citations.map(ref => <li key={[ref.sourceId, ref.unit, ref.row, ...ref.cells].join(':')}>
                {ref.filename} · {ref.location}{' '}
                {ref.sourceId&&<FileLink path={sourcePath(ref.sourceId)} filename={ref.filename} onError={setError} compact/>}
              </li>)}
            </ul>}
            {attached.length > 0 && <ul aria-label="Files in this message">{attached.map(source => <li key={source.sourceId}>
              {attachmentRole(source.purpose)} · {source.filename}{source.supplier && ' · ' + source.supplier}{' '}
              {renderSourceDownload(source.sourceId, source.filename)}
            </li>)}</ul>}
            {details.attachmentOutcomes?.length > 0 && <ul aria-label="Attachment results">{details.attachmentOutcomes.map((item,index) => <li key={item.sourceId || index}>
              <strong>{attachmentStatus[item.status]}</strong> · {item.filename}
              {item.supplier && ' · ' + item.supplier}{item.reused && ' · Existing file'}
              {item.message && <div>{item.message}</div>}
              {item.reading && <small>{item.reading}</small>}
            </li>)}</ul>}
            {details.requestSourceId && <RequestTable lines={record.lines.filter(line => line.source_id === details.requestSourceId)}
              onCorrect={correctQuantity} />}
            {details.pdfIds?.map(id => {
              const pdf = record.pdfs.find(item => item.id === id);
              return pdf && <div key={id}>{pdfLinks(pdf)}</div>;
            })}
          </li>;
        })}
      </ol>
      {!!record?.sources.length && <section aria-label="Attachments">
        <h3>Attachments</h3>
        <ul>{record.sources.map(source => <li key={source.id}>
          <strong>{attachmentRole(source.purpose)}:</strong>{' '}
          {source.filename}{source.supplier && ' · ' + source.supplier}{' '}<FileLink path={sourcePath(source.id)} filename={source.filename} onError={setError} />
          <AttachmentReceipt receipt={source.understanding_receipt} />
        </li>)}</ul>
      </section>}
      {!!record?.pdfs.length && <section aria-label="Generated PDFs">
        <h3>Generated PDFs</h3>
        <ul>{record.pdfs.map(pdf => <li key={pdf.id}>{pdfLinks(pdf)}</li>)}</ul>
      </section>}
      {!!record?.sources.length && <ExtractionDetails record={record} casePath={casePath}
        onError={setError} onRecord={setRecord} />}
      {comparison && (comparisonDiagnosticsEnabled() ?
        <Profiler id="pilot-comparison" onRender={profileComparison}>{comparison}</Profiler> : comparison)}
    </div>
    {preview && <PilotRfqPdfPreview key={preview.path} {...preview} onClose={() => setPreview(null)} />}
    <form className="pilot-rfq-composer" onSubmit={send} hidden={Boolean(preview)}>
      <textarea aria-label="Message" placeholder="Extract items, generate an RFQ, or compare these quotes"
        rows={3} maxLength={8000} disabled={busy || !record} value={text}
        onKeyDown={event=>{if(event.key==='Enter'&&!event.shiftKey&&!event.nativeEvent.isComposing){event.preventDefault();event.currentTarget.form?.requestSubmit()}}}
        onChange={event => { requestId.current = null; setText(event.target.value); }} />
      <div className="pilot-rfq-actions">
        <input type="file" ref={rfqInput} hidden accept=".pdf,.xls,.xlsx,.doc,.docx,.csv"
          onChange={event => selectFiles(event, 'request')} />
        <input type="file" ref={quotationsInput} hidden multiple accept=".pdf,.xls,.xlsx,.doc,.docx,.csv"
          onChange={event => selectFiles(event, 'quotation')} />
        <button type="button" onClick={() => rfqInput.current?.click()} disabled={busy || !record}><Paperclip aria-hidden="true"/>Attach RFQ</button>
        <button type="button" onClick={() => quotationsInput.current?.click()} disabled={busy || !record}><Paperclip aria-hidden="true"/>Attach supplier quotations</button>
        <button className="cv-primary" type="submit" disabled={busy || !record || (!text.trim() && !attachments.length)}>{busy ? 'Working…' : 'Send'}<Send aria-hidden="true"/></button>
      </div>
      {attachments.length > 0 && <ul aria-label="Selected attachments">
        {attachments.map(({id,file,purpose}) => <li key={id}>
          {attachmentRole(purpose)} · {file.name}{' '}
          <button type="button" aria-label={'Remove ' + file.name + ' (' + attachmentRole(purpose) + ')'}
            disabled={busy} onClick={() => {
              requestId.current = null;
              setAttachments(current => current.filter(item => item.id !== id));
            }}><X size={14} aria-hidden="true"/>Remove</button>
        </li>)}
      </ul>}
    </form>
  </section>;
}

export default function ProcurementChatPilot() {
  const { caseId } = useParams();
  const navigate = useNavigate();
  const [cases, setCases] = useState([]);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [historyOpen,setHistoryOpen] = useState(false);
  const refreshList = () => setRevision(value => value + 1);

  useEffect(() => {
    const controller = new AbortController();
    api.get(endpoint, { signal: controller.signal }).then(response => {
      setCases(response.data.data);
    }).catch(error => {
      if (!controller.signal.aborted) setError(errorText(error));
    });
    return () => controller.abort();
  }, [revision]);

  async function create() {
    setCreating(true);
    setError('');
    try {
      const { data } = await api.post(endpoint, {});
      refreshList();
      setHistoryOpen(false);
      navigate(page + '/' + data.data.id);
    } catch (error) {
      setError(errorText(error));
    } finally {
      setCreating(false);
    }
  }

  return <main className="pilot-rfq">
    <button type="button" className="pilot-history-toggle" aria-controls="pilot-history-sidebar"
      aria-expanded={historyOpen} onClick={()=>setHistoryOpen(open=>!open)}><History aria-hidden="true"/>Requisitions</button>
    <aside id="pilot-history-sidebar" className={'pilot-rfq-sidebar'+(historyOpen?' pilot-open':'')} aria-label="Your requisitions">
      <Link to="/procurement/requisitions">← Procurement</Link>
      <h1>Requisitions</h1>
      <button type="button" className="pilot-new" onClick={create} disabled={creating}>+ New requisition</button>
      {procurementChatPilotEnabled && <Link className="pilot-convert" to={page + '/convert'}>Convert a document</Link>}
      {error && <p role="alert">{error}</p>}
      <nav aria-label="Requisitions">
        {cases.map(item => <Link key={item.id} to={page + '/' + item.id} onClick={()=>setHistoryOpen(false)}
          aria-current={item.id === caseId ? 'page' : undefined}>
          {item.title || 'Requisition ' + item.id.slice(0, 8)}
        </Link>)}
      </nav>
    </aside>
    {caseId ? <RequisitionChat key={caseId} caseId={caseId} onActivity={refreshList} /> :
      <section className="pilot-rfq-chat"><p>Select a requisition or start a new one.</p></section>}
  </main>;
}
