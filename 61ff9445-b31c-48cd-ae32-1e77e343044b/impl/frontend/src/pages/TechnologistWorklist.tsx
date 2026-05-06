import React from 'react';
import { useLocation } from 'react-router-dom';
import { Box, Typography } from '@mui/material';
import ThreePaneLayout from '../layouts/ThreePaneLayout';
import NavigationMenu from '../components/navigation/NavigationMenu';

const TechnologistWorklist: React.FC = () => {
  const location = useLocation();

  return (
    <ThreePaneLayout
      leftPane={<NavigationMenu currentPath={location.pathname} />}
    >
      <Box sx={{ padding: 3 }}>
        <Typography variant="h4" gutterBottom>
          Exam Worklist
        </Typography>
        <Typography variant="body1" color="text.secondary">
          Technologist exam worklist interface
        </Typography>
      </Box>
    </ThreePaneLayout>
  );
};

export default TechnologistWorklist;
