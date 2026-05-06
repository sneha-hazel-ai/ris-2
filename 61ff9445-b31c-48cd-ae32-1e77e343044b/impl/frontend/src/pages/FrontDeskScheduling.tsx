import React from 'react';
import { useLocation } from 'react-router-dom';
import { Box, Typography } from '@mui/material';
import SchedulingLayout from '../layouts/SchedulingLayout';
import NavigationMenu from '../components/navigation/NavigationMenu';

const FrontDeskScheduling: React.FC = () => {
  const location = useLocation();

  return (
    <SchedulingLayout
      leftPane={<NavigationMenu currentPath={location.pathname} />}
    >
      <Box sx={{ padding: 3 }}>
        <Typography variant="h4" gutterBottom>
          Appointment Scheduling
        </Typography>
        <Typography variant="body1" color="text.secondary">
          Front Desk appointment scheduling interface
        </Typography>
      </Box>
    </SchedulingLayout>
  );
};

export default FrontDeskScheduling;
