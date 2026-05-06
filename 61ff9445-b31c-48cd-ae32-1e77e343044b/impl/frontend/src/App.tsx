import React from 'react';
import { BrowserRouter, Routes, Route, Link } from 'react-router-dom';
import PhysicianOrders from './pages/PhysicianOrders';
import PhysicianTracker from './pages/PhysicianTracker';
import FrontDeskScheduling from './pages/FrontDeskScheduling';
import FrontDeskCheckIn from './pages/FrontDeskCheckIn';
import TechnologistWorklist from './pages/TechnologistWorklist';
import TechnologistDocumentation from './pages/TechnologistDocumentation';
import RadiologistWorklist from './pages/RadiologistWorklist';
import RadiologistReporting from './pages/RadiologistReporting';
import BillingCoding from './pages/BillingCoding';
import AdminAnalytics from './pages/AdminAnalytics';

const Home: React.FC = () => {
  return (
    <div style={{ padding: '2rem', maxWidth: '1200px', margin: '0 auto' }}>
      <h1>Enterprise Radiology Information System (RIS)</h1>
      <p>Welcome to the Enterprise RIS application. Select a journey below to get started.</p>
      
      <div style={{ marginTop: '2rem' }}>
        <h2>Physician Journey</h2>
        <ul>
          <li><Link to="/physician/orders">Order Entry</Link></li>
          <li><Link to="/physician/tracker">Order Tracking</Link></li>
        </ul>

        <h2>Front Desk Journey</h2>
        <ul>
          <li><Link to="/frontdesk/scheduling">Appointment Scheduling</Link></li>
          <li><Link to="/frontdesk/checkin">Patient Check-In</Link></li>
        </ul>

        <h2>Technologist Journey</h2>
        <ul>
          <li><Link to="/technologist/worklist">Exam Worklist</Link></li>
          <li><Link to="/technologist/documentation">Exam Documentation</Link></li>
        </ul>

        <h2>Radiologist Journey</h2>
        <ul>
          <li><Link to="/radiologist/worklist">Reading Worklist</Link></li>
          <li><Link to="/radiologist/reporting">Report Creation</Link></li>
        </ul>

        <h2>Billing Journey</h2>
        <ul>
          <li><Link to="/billing/coding">Billing Code Entry</Link></li>
        </ul>

        <h2>Admin Journey</h2>
        <ul>
          <li><Link to="/admin/analytics">System Analytics Dashboard</Link></li>
        </ul>
      </div>
    </div>
  );
};

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/physician/orders" element={<PhysicianOrders />} />
        <Route path="/physician/tracker" element={<PhysicianTracker />} />
        <Route path="/frontdesk/scheduling" element={<FrontDeskScheduling />} />
        <Route path="/frontdesk/checkin" element={<FrontDeskCheckIn />} />
        <Route path="/technologist/worklist" element={<TechnologistWorklist />} />
        <Route path="/technologist/documentation" element={<TechnologistDocumentation />} />
        <Route path="/radiologist/worklist" element={<RadiologistWorklist />} />
        <Route path="/radiologist/reporting" element={<RadiologistReporting />} />
        <Route path="/billing/coding" element={<BillingCoding />} />
        <Route path="/admin/analytics" element={<AdminAnalytics />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
