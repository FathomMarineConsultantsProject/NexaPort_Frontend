import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import api from '../api/axiosClient.js';
import PilotRfqPdfPreview from './PilotRfqPdfPreview.jsx';
import './ProcurementChatPilot.css';

const endpoint = '/procurement/chat-pilot';
const page = '/procurement/chat-pilot';
const errorText = error => error.response?.data?.message || error.message || 'Request failed';

function FileLink({ path, filename, onError }) {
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
  return <a href={api.getUri({ url: path })} onClick={follow}>Download</a>;
}

function ExtractionDetails({ record, casePath, onError, onRecord }) {
  const [busy, setBusy] = useState(false);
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
  return <details>
    <summary>Extraction details</summary>
    {record.sources.map(source => <p key={source.id}>
      {source.filename}{' '}
      <button type="button" disabled={busy} onClick={() => submit(source.id, 'extract')}>Extract lines</button>{' '}
      <button type="button" disabled={busy} onClick={() => submit(source.id, 'check')}>Check for missing rows</button>
    </p>)}
    {record.jobs.map(job => <p key={job.id}>{job.action}: {job.status}
      {job.error_message && ' · ' + job.error_message}
      {job.result_json?.missing && ' · Missing rows: ' +
        (job.result_json.missing.map(row => row.sourceReference).join(', ') || 'none')}
    </p>)}
    <ul>{record.lines.map(line => {
      const current = { ...line.source_json, ...line.corrections_json };
      return <li key={line.id}><form onSubmit={event => correct(event, line)}>
        {current.sourceReference} · {current.description} · {current.unit}{' '}
        <input name="quantity" aria-label={'Quantity for ' + current.sourceReference}
          type="number" min="0" step="any" required defaultValue={current.quantity} />{' '}
        <button type="submit">Save quantity</button>
      </form></li>;
    })}</ul>
  </details>;
}

function RequisitionChat({ caseId, onActivity }) {
  const [record, setRecord] = useState(null);
  const [text, setText] = useState('');
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState(null);
  const previewTrigger = useRef(null);
  const previewScrollTop = useRef(0);
  const input = useRef(null);
  const history = useRef(null);
  const requestId = useRef(null);
  const casePath = endpoint + '/' + caseId;

  useEffect(() => {
    const controller = new AbortController();
    api.get(casePath, { signal: controller.signal }).then(response => {
      setRecord(response.data.data);
    }).catch(error => {
      if (!controller.signal.aborted) setError(errorText(error));
    });
    return () => controller.abort();
  }, [casePath]);

  useEffect(() => {
    if (history.current) history.current.scrollTop = history.current.scrollHeight;
  }, [record?.messages.length]);

  useEffect(() => {
    if (preview || !previewTrigger.current) return;
    if (history.current) history.current.scrollTop = previewScrollTop.current;
    previewTrigger.current.focus({ preventScroll: true });
    previewTrigger.current = null;
  }, [preview]);

  async function send(event) {
    event.preventDefault();
    if (busy || (!text.trim() && !file)) return;
    setBusy(true);
    setError('');
    requestId.current ||= crypto.randomUUID();
    const form = new FormData();
    form.append('requestId', requestId.current);
    form.append('text', text);
    if (file) form.append('file', file);
    try {
      await api.post(casePath + '/messages', form, { headers: { 'Content-Type': undefined } });
      const { data } = await api.get(casePath);
      setRecord(data.data);
      setText('');
      setFile(null);
      requestId.current = null;
      if (input.current) input.current.value = '';
      onActivity();
    } catch (error) {
      setError(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  const sourcePath = id => casePath + '/sources/' + id + '/download';
  return <section className="pilot-rfq-chat" aria-label="Requisition conversation">
    <header><h2>{record?.title || 'Requisition'}</h2></header>
    <div className="pilot-rfq-history" ref={history} hidden={Boolean(preview)}>
      {error && <p role="alert">{error}</p>}
      {!record && !error && <p role="status">Loading requisition…</p>}
      {record && !record.messages.length && <p>Attach a digital PDF or Excel spreadsheet and ask for an RFQ.</p>}
      <ol className="pilot-rfq-messages">
        {record?.messages.map(message => {
          const attached = record.sources.find(source => source.id === message.id);
          return <li key={message.id} className={message.kind === 'user' ? 'pilot-rfq-buyer' : ''}>
            <strong>{message.kind === 'user' ? 'Buyer' : 'Procurement assistant'}</strong>
            <p>{message.body}</p>
            {attached && <small>{attached.filename}</small>}
          </li>;
        })}
      </ol>
      {!!record?.sources.length && <section aria-label="Attachments">
        <h3>Attachments</h3>
        <ul>{record.sources.map(source => <li key={source.id}>
          {source.filename} <FileLink path={sourcePath(source.id)} filename={source.filename} onError={setError} />
        </li>)}</ul>
      </section>}
      {!!record?.pdfs.length && <section aria-label="Generated PDFs">
        <h3>Generated PDFs</h3>
        <ul>{record.pdfs.map(pdf => {
          const path = casePath + '/pdfs/' + pdf.id;
          return <li key={pdf.id}>
            <strong>RFQ for {pdf.supplier_name}</strong>{' '}
            <button type="button" onClick={event => {
              previewTrigger.current = event.currentTarget;
              previewScrollTop.current = history.current?.scrollTop || 0;
              setPreview({ path, filename: pdf.filename });
            }}>Open</button>{' · '}
            <FileLink path={path} filename={pdf.filename} onError={setError} />
          </li>;
        })}</ul>
      </section>}
      {!!record?.sources.length && <ExtractionDetails record={record} casePath={casePath}
        onError={setError} onRecord={setRecord} />}
    </div>
    {preview && <PilotRfqPdfPreview key={preview.path} {...preview} onClose={() => setPreview(null)} />}
    <form className="pilot-rfq-composer" onSubmit={send} hidden={Boolean(preview)}>
      <textarea aria-label="Message" placeholder="Generate an RFQ from this file"
        rows={3} maxLength={8000} disabled={busy || !record} value={text}
        onChange={event => { requestId.current = null; setText(event.target.value); }} />
      <div className="pilot-rfq-actions">
        <input type="file" ref={input} hidden accept=".pdf,.xlsx" onChange={event => {
          requestId.current = null;
          setFile(event.target.files[0] || null);
        }} />
        <button type="button" onClick={() => input.current?.click()} disabled={busy || !record}>Attach file</button>
        {file && <span>{file.name} <button type="button" disabled={busy} onClick={() => {
          if (input.current) input.current.value = '';
          requestId.current = null;
          setFile(null);
        }}>Remove</button></span>}
        <button type="submit" disabled={busy || !record || (!text.trim() && !file)}>{busy ? 'Working…' : 'Send'}</button>
      </div>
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
      navigate(page + '/' + data.data.id);
    } catch (error) {
      setError(errorText(error));
    } finally {
      setCreating(false);
    }
  }

  return <main className="pilot-rfq">
    <aside className="pilot-rfq-sidebar" aria-label="Your requisitions">
      <Link to="/procurement/requisitions">← Procurement</Link>
      <h1>Requisitions</h1>
      <button type="button" onClick={create} disabled={creating}>New requisition</button>
      {error && <p role="alert">{error}</p>}
      <nav aria-label="Requisitions">
        {cases.map(item => <Link key={item.id} to={page + '/' + item.id}
          aria-current={item.id === caseId ? 'page' : undefined}>
          {item.title || 'Requisition ' + item.id.slice(0, 8)}
        </Link>)}
      </nav>
    </aside>
    {caseId ? <RequisitionChat key={caseId} caseId={caseId} onActivity={refreshList} /> :
      <section className="pilot-rfq-chat"><p>Select a requisition or start a new one.</p></section>}
  </main>;
}
