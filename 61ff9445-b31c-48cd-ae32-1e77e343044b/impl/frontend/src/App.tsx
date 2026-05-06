import React from 'react';
import { BrowserRouter, Routes, Route, Link, Navigate } from 'react-router-dom';
import { Chip } from '@mui/material';
import CircleIcon from '@mui/icons-material/Circle';
import ProtectedRoute from './components/auth/ProtectedRoute';
import Login from './pages/auth/Login';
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
import { authService } from './services/api/auth';
import { WebSocketProvider, useWebSocketContext } from './providers/WebSocketProvider';

const ConnectionStatusBadge: React.FC = () => {
  const { isConnected } = useWebSocketContext();

  return (
    <Chip
      label={isConnected ? 'Connected' : 'Disconnected'}
      color={isConnected ? 'success' : 'error'}
      size="small"
      icon={<CircleIcon sx={{ fontSize: '0.75rem' }} />}
      sx={{ marginLeft: '1rem' }}
    />
  );
};

const Home: React.FC = () => {
  const handleLogout = async () => {
    await authService.logout();
  };

  return (
    <div style={{ padding: '2rem', maxWidth: '1200px', margin: '0 auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem' }}>
        <h1>Enterprise Radiology Information System (RIS)</h1>
        <div style={{ display: 'flex', alignItems: 'center' }}>
          <ConnectionStatusBadge />
          <button 
            onClick={handleLogout}
            style={{
              padding: '0.5rem 1rem',
              backgroundColor: '#f44336',
              color: 'white',
              border: 'none',
              borderRadius: '4px',
              cursor: 'pointer',
              marginLeft: '1rem',
            }}
          >
            Logout
          </button>
        </div>
      </div>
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
    <WebSocketProvider>
      <BrowserRouter>
        <Routes>
          {/* Public Routes */}
          <Route path="/login" element={<Login />} />
          
          {/* Protected Routes - Home/Dashboard */}
          <Route 
            path="/" 
            element={
              <ProtectedRoute>
                <Home />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/dashboard" 
            element={
              <ProtectedRoute>
                <Home />
              </ProtectedRoute>
            } 
          />
          
          {/* Physician Journey - Requires 'Physician' role */}
          <Route 
            path="/physician/orders" 
            element={
              <ProtectedRoute allowedRoles={['Physician', 'Admin']}>
                <PhysicianOrders />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/physician/tracker" 
            element={
              <ProtectedRoute allowedRoles={['Physician', 'Admin']}>
                <PhysicianTracker />
              </ProtectedRoute>
            } 
          />
          
          {/* Front Desk Journey - Requires 'FrontDesk' role */}
          <Route 
            path="/frontdesk/scheduling" 
            element={
              <ProtectedRoute allowedRoles={['FrontDesk', 'Admin']}>
                <FrontDeskScheduling />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/frontdesk/checkin" 
            element={
              <ProtectedRoute allowedRoles={['FrontDesk', 'Admin']}>
                <FrontDeskCheckIn />
              </ProtectedRoute>
            } 
          />
          
          {/* Technologist Journey - Requires 'Technologist' role */}
          <Route 
            path="/technologist/worklist" 
            element={
              <ProtectedRoute allowedRoles={['Technologist', 'Admin']}>
                <TechnologistWorklist />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/technologist/documentation" 
            element={
              <ProtectedRoute allowedRoles={['Technologist', 'Admin']}>
                <TechnologistDocumentation />
              </ProtectedRoute>
            } 
          />
          
          {/* Radiologist Journey - Requires 'Radiologist' role */}
          <Route 
            path="/radiologist/worklist" 
            element={
              <ProtectedRoute allowedRoles={['Radiologist', 'Admin']}>
                <RadiologistWorklist />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/radiologist/reporting" 
            element={
              <ProtectedRoute allowedRoles={['Radiologist', 'Admin']}>
                <RadiologistReporting />
              </ProtectedRoute>
            } 
          />
          
          {/* Billing Journey - Requires 'Billing' role */}
          <Route 
            path="/billing/coding" 
            element={
              <ProtectedRoute allowedRoles={['Billing', 'Admin']}>
                <BillingCoding />
              </ProtectedRoute>
            } 
          />
          
          {/* Admin Journey - Requires 'Admin' role */}
          <Route 
            path="/admin/analytics" 
            element={
              <ProtectedRoute allowedRoles={['Admin']}>
                <AdminAnalytics />
              </ProtectedRoute>
            } 
          />
          
          {/* Catch-all redirect to login */}
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </BrowserRouter>
    </WebSocketProvider>
  );
}

export default App;
