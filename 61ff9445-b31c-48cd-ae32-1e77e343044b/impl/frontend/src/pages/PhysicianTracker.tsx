import React from 'react';
import { useLocation } from 'react-router-dom';
import { Box, Typography } from '@mui/material';
import ThreePaneLayout from '../layouts/ThreePaneLayout';
import NavigationMenu from '../components/navigation/NavigationMenu';

const PhysicianTracker: React.FC = () => {
  const location = useLocation();

  return (
    <ThreePaneLayout
      leftPane={<NavigationMenu currentPath={location.pathname} />}
    >
      <Box sx={{ padding: 3 }}>
        <Typography variant="h4" gutterBottom>
          Order Tracking
        </Typography>
        <Typography variant="body1" color="text.secondary">
          Physician order tracking interface
        </Typography>
      </Box>
    </ThreePaneLayout>
  );
};

export default PhysicianTracker;
