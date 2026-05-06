import React from 'react';
import { useLocation } from 'react-router-dom';
import { Box, Typography } from '@mui/material';
import ReportingLayout from '../layouts/ReportingLayout';
import NavigationMenu from '../components/navigation/NavigationMenu';

const RadiologistReporting: React.FC = () => {
  const location = useLocation();

  return (
    <ReportingLayout
      leftPane={<NavigationMenu currentPath={location.pathname} />}
    >
      <Box sx={{ padding: 3 }}>
        <Typography variant="h4" gutterBottom>
          Report Creation
        </Typography>
        <Typography variant="body1" color="text.secondary">
          Radiologist report creation interface with PACS viewer
        </Typography>
      </Box>
    </ReportingLayout>
  );
};

export default RadiologistReporting;
