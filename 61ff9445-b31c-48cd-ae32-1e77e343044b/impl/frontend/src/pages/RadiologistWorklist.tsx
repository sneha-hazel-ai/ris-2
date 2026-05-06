import React from 'react';
import { useLocation } from 'react-router-dom';
import { Box, Typography } from '@mui/material';
import ReportingLayout from '../layouts/ReportingLayout';
import NavigationMenu from '../components/navigation/NavigationMenu';

const RadiologistWorklist: React.FC = () => {
  const location = useLocation();

  return (
    <ReportingLayout
      leftPane={<NavigationMenu currentPath={location.pathname} />}
    >
      <Box sx={{ padding: 3 }}>
        <Typography variant="h4" gutterBottom>
          Reading Worklist
        </Typography>
        <Typography variant="body1" color="text.secondary">
          Radiologist reading worklist interface
        </Typography>
      </Box>
    </ReportingLayout>
  );
};

export default RadiologistWorklist;
