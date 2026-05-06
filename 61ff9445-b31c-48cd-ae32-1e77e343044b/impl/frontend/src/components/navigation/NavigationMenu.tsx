import React from 'react';
import { Link } from 'react-router-dom';
import {
  List,
  ListItem,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Divider,
  Typography,
  Box,
} from '@mui/material';
import LocalHospitalIcon from '@mui/icons-material/LocalHospital';
import EventAvailableIcon from '@mui/icons-material/EventAvailable';
import AssignmentIcon from '@mui/icons-material/Assignment';
import DescriptionIcon from '@mui/icons-material/Description';
import AttachMoneyIcon from '@mui/icons-material/AttachMoney';
import BarChartIcon from '@mui/icons-material/BarChart';

/**
 * Props for NavigationMenu component
 */
interface NavigationMenuProps {
  /**
   * Current path to highlight active route
   */
  currentPath?: string;
}

/**
 * Navigation item structure
 */
interface NavItem {
  path: string;
  label: string;
}

/**
 * Navigation group structure
 */
interface NavGroup {
  title: string;
  icon: React.ComponentType;
  items: NavItem[];
}

/**
 * NavigationMenu Component
 * 
 * A navigation menu component for the left pane with links to all 10 user journey routes.
 * Groups navigation links by user role and highlights the current active route.
 * 
 * @component
 * @param {NavigationMenuProps} props - Component props
 * @returns {JSX.Element} Navigation menu component
 * 
 * @example
 * ```tsx
 * <NavigationMenu currentPath="/physician/orders" />
 * ```
 */
const NavigationMenu: React.FC<NavigationMenuProps> = ({ currentPath }) => {
  /**
   * Navigation groups organized by user role
   */
  const navigationGroups: NavGroup[] = [
    {
      title: 'Physician Journey',
      icon: LocalHospitalIcon,
      items: [
        { path: '/physician/orders', label: 'Order Entry' },
        { path: '/physician/tracker', label: 'Order Tracking' },
      ],
    },
    {
      title: 'Front Desk Journey',
      icon: EventAvailableIcon,
      items: [
        { path: '/frontdesk/scheduling', label: 'Appointment Scheduling' },
        { path: '/frontdesk/checkin', label: 'Patient Check-In' },
      ],
    },
    {
      title: 'Technologist Journey',
      icon: AssignmentIcon,
      items: [
        { path: '/technologist/worklist', label: 'Exam Worklist' },
        { path: '/technologist/documentation', label: 'Exam Documentation' },
      ],
    },
    {
      title: 'Radiologist Journey',
      icon: DescriptionIcon,
      items: [
        { path: '/radiologist/worklist', label: 'Reading Worklist' },
        { path: '/radiologist/reporting', label: 'Report Creation' },
      ],
    },
    {
      title: 'Billing Journey',
      icon: AttachMoneyIcon,
      items: [
        { path: '/billing/coding', label: 'Billing Code Entry' },
      ],
    },
    {
      title: 'Admin Journey',
      icon: BarChartIcon,
      items: [
        { path: '/admin/analytics', label: 'System Analytics Dashboard' },
      ],
    },
  ];

  return (
    <Box
      sx={{
        width: '100%',
        bgcolor: 'background.paper',
        overflow: 'auto',
      }}
    >
      {navigationGroups.map((group, groupIndex) => {
        const IconComponent = group.icon;
        const isLastGroup = groupIndex === navigationGroups.length - 1;

        return (
          <React.Fragment key={group.title}>
            {/* Group Header */}
            <Box sx={{ px: 2, pt: groupIndex === 0 ? 2 : 3, pb: 1 }}>
              <Typography
                variant="subtitle2"
                color="text.secondary"
                sx={{
                  fontWeight: 600,
                  textTransform: 'uppercase',
                  fontSize: '0.75rem',
                  letterSpacing: '0.5px',
                }}
              >
                {group.title}
              </Typography>
            </Box>

            {/* Navigation Items */}
            <List sx={{ py: 0 }}>
              {group.items.map((item) => (
                <ListItem key={item.path} disablePadding>
                  <ListItemButton
                    component={Link}
                    to={item.path}
                    selected={currentPath === item.path}
                    sx={{
                      py: 1.5,
                      px: 2,
                      '&:hover': {
                        backgroundColor: 'action.hover',
                      },
                      '&.Mui-selected': {
                        backgroundColor: 'primary.light',
                        color: 'primary.main',
                        '&:hover': {
                          backgroundColor: 'primary.light',
                        },
                        '& .MuiListItemIcon-root': {
                          color: 'primary.main',
                        },
                      },
                    }}
                  >
                    <ListItemIcon
                      sx={{
                        minWidth: 40,
                        color: currentPath === item.path ? 'primary.main' : 'text.secondary',
                      }}
                    >
                      <IconComponent />
                    </ListItemIcon>
                    <ListItemText
                      primary={item.label}
                      primaryTypographyProps={{
                        fontSize: '0.875rem',
                        fontWeight: currentPath === item.path ? 600 : 400,
                      }}
                    />
                  </ListItemButton>
                </ListItem>
              ))}
            </List>

            {/* Divider between groups (except last) */}
            {!isLastGroup && (
              <Divider sx={{ my: 1 }} />
            )}
          </React.Fragment>
        );
      })}
    </Box>
  );
};

export default NavigationMenu;
