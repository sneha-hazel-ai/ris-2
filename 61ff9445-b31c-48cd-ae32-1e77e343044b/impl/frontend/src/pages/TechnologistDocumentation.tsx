import React from 'react';
import { useLocation } from 'react-router-dom';
import { Box, Typography } from '@mui/material';
import ThreePaneLayout from '../layouts/ThreePaneLayout';
import NavigationMenu from '../components/navigation/NavigationMenu';

const TechnologistDocumentation: React.FC = () => {
  const location = useLocation();

  return (
    <ThreePaneLayout
      leftPane={<NavigationMenu currentPath={location.pathname} />}
      centerPane={
        <Box sx={{ padding: 3 }}>
          <Typography variant="h4" gutterBottom>
            Exam Documentation
          </Typography>
          <Typography variant="body1" color="text.secondary">
            Technologist exam documentation interface
          </Typography>
        </Box>
      }
      rightPane={
        <Box sx={{ padding: 3 }}>
          <Typography variant="h6" gutterBottom>
            Context Panel
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Additional context information will be displayed here
          </Typography>
        </Box>
      }
    />
  );
};

export default TechnologistDocumentation;
