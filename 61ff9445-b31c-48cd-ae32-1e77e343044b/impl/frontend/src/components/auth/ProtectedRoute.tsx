import React from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { authService } from '../../services/api/auth';
import { Box, Typography, Button, Container, Paper } from '@mui/material';

/**
 * Props for ProtectedRoute component
 */
interface ProtectedRouteProps {
  allowedRoles?: string[]; // Roles allowed to access this route
  children?: React.ReactNode;
}

/**
 * JWT Payload interface
 */
interface JWTPayload {
  sub: string;
  role: string;
  exp?: number;
  iat?: number;
  [key: string]: unknown;
}

/**
 * Decode JWT token to extract payload
 * Returns null if token is invalid or expired
 */
const decodeJWT = (token: string): JWTPayload | null => {
  try {
    // JWT format: header.payload.signature
    const parts = token.split('.');
    if (parts.length !== 3) {
      return null;
    }
    
    // Decode base64 payload
    const payload = parts[1];
    const decoded = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    const parsed = JSON.parse(decoded);
    
    // Check if token is expired
    if (parsed.exp && Date.now() >= parsed.exp * 1000) {
      return null;
    }
    
    return parsed;
  } catch (error) {
    console.error('Error decoding JWT:', error);
    return null;
  }
};

/**
 * Get user role from JWT token
 */
const getUserRoleFromToken = (): string | null => {
  const token = authService.getAccessToken();
  if (!token) {
    return null;
  }
  
  const decoded = decodeJWT(token);
  if (!decoded) {
    return null;
  }
  
  // Extract role from JWT payload (common claim names)
  return decoded.role || decoded.roles?.[0] || decoded.authorities?.[0] || null;
};

/**
 * 403 Forbidden Page Component
 */
const ForbiddenPage: React.FC<{ userRole: string; requiredRoles: string[] }> = ({ 
  userRole, 
  requiredRoles 
}) => {
  const handleLogout = async () => {
    await authService.logout();
  };

  return (
    <Container maxWidth="sm">
      <Box
        sx={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: '100vh',
        }}
      >
        <Paper
          elevation={3}
          sx={{
            padding: 4,
            width: '100%',
            textAlign: 'center',
          }}
        >
          <Typography variant="h3" component="h1" gutterBottom color="error">
            403
          </Typography>
          <Typography variant="h5" component="h2" gutterBottom>
            Access Forbidden
          </Typography>
          <Typography variant="body1" color="text.secondary" paragraph>
            You do not have permission to access this resource.
          </Typography>
          <Typography variant="body2" color="text.secondary" paragraph>
            Your role: <strong>{userRole}</strong>
          </Typography>
          <Typography variant="body2" color="text.secondary" paragraph>
            Required roles: <strong>{requiredRoles.join(', ')}</strong>
          </Typography>
          <Box sx={{ mt: 3 }}>
            <Button
              variant="contained"
              color="primary"
              onClick={() => window.history.back()}
              sx={{ mr: 2 }}
            >
              Go Back
            </Button>
            <Button
              variant="outlined"
              color="secondary"
              onClick={handleLogout}
            >
              Logout
            </Button>
          </Box>
        </Paper>
      </Box>
    </Container>
  );
};

/**
 * ProtectedRoute Component
 * Wrapper component for routes requiring authentication and role-based access control
 * 
 * Supported Roles:
 * - Admin
 * - Radiologist
 * - Technologist
 * - Scheduler
 * - Physician
 * - Billing
 * - FrontDesk
 */
const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ 
  allowedRoles = [], 
  children 
}) => {
  // Check if user is authenticated
  const isAuthenticated = authService.isAuthenticated();
  
  if (!isAuthenticated) {
    // Redirect to login if not authenticated
    return <Navigate to="/login" replace />;
  }
  
  // If no specific roles required, allow all authenticated users
  if (!allowedRoles || allowedRoles.length === 0) {
    return children ? <>{children}</> : <Outlet />;
  }
  
  // Get user role from JWT token
  const userRole = getUserRoleFromToken();
  
  if (!userRole) {
    // Invalid token or role not found - redirect to login
    sessionStorage.clear();
    return <Navigate to="/login" replace />;
  }
  
  // Check if user's role is in the allowed roles list
  // Support case-insensitive role matching
  const normalizedUserRole = userRole.toUpperCase();
  const normalizedAllowedRoles = allowedRoles.map(role => role.toUpperCase());
  
  const hasAccess = normalizedAllowedRoles.includes(normalizedUserRole);
  
  if (!hasAccess) {
    // Show 403 Forbidden page if role doesn't match
    return <ForbiddenPage userRole={userRole} requiredRoles={allowedRoles} />;
  }
  
  // User is authenticated and has correct role - render children or outlet
  return children ? <>{children}</> : <Outlet />;
};

export default ProtectedRoute;
