import React from 'react';
import {createRoot} from 'react-dom/client';
import {MemoryRouter,Route,Routes} from 'react-router-dom';
import ProcurementConversionChat from '../src/pages/ProcurementConversionChat.jsx';
import ReceivedQuotations from '../src/pages/ReceivedQuotations.jsx';
import '../src/styles/global.css';
import '../src/pages/ProcurementIntake.css';

const quote=new URLSearchParams(location.search).get('mode')==='quotation';
createRoot(document.getElementById('root')).render(<MemoryRouter initialEntries={['/procurement/chat-pilot/convert/11111111-1111-4111-8111-111111111111']}>
  {quote?<main className="intake-page"><ReceivedQuotations requisitionId="11111111-1111-4111-8111-111111111111"/></main>:
    <Routes><Route path="/procurement/chat-pilot/convert" element={<ProcurementConversionChat/>}/>
      <Route path="/procurement/chat-pilot/convert/:conversionId" element={<ProcurementConversionChat/>}/></Routes>}
</MemoryRouter>);
