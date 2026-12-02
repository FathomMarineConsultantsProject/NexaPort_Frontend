import {createRoot} from 'react-dom/client';
import {MemoryRouter,Route,Routes} from 'react-router-dom';
import ProcurementChatPilot from '../src/pages/ProcurementChatPilot.jsx';
import ProcurementConversionChat from '../src/pages/ProcurementConversionChat.jsx';
import {ProcurementDashboard,IntakeList,IntakeWorkspace} from '../src/pages/ProcurementIntake.jsx';
import ReceivedQuotations from '../src/pages/ReceivedQuotations.jsx';
import '../src/styles/global.css';
import '../src/pages/ProcurementIntake.css';

const id='11111111-1111-4111-8111-111111111111';
const mode=new URLSearchParams(location.search).get('mode')||'dashboard';
const route={dashboard:'/procurement',list:'/procurement/requisitions',workspace:'/procurement/requisitions/'+id,chat:'/procurement/chat-pilot/'+id,quotation:'/quotation'}[mode];
createRoot(document.getElementById('root')).render(<MemoryRouter initialEntries={[route]}><Routes>
  <Route path="/procurement" element={<ProcurementDashboard/>}/>
  <Route path="/procurement/requisitions" element={<IntakeList/>}/>
  <Route path="/procurement/requisitions/:id" element={<IntakeWorkspace/>}/>
  <Route path="/procurement/chat-pilot/:caseId" element={<ProcurementChatPilot/>}/>
  <Route path="/procurement/chat-pilot/convert" element={<ProcurementConversionChat/>}/>
  <Route path="/quotation" element={<main className="intake-page"><ReceivedQuotations requisitionId={id}/></main>}/>
</Routes></MemoryRouter>);
