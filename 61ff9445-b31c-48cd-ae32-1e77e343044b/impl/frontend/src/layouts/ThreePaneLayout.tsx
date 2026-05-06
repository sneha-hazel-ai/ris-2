import React, { useState, useEffect } from 'react';
import {
  Box,
  Drawer,
  IconButton,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import MenuIcon from '@mui/icons-material/Menu';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';

/**
 * Props interface for ThreePaneLayout component
 */
interface ThreePaneLayoutProps {
  /** Content for the left navigation pane */
  leftPane: React.ReactNode;
  /** Content for the center main area */
  centerPane: React.ReactNode;
  /** Content for the right context panel */
  rightPane: React.ReactNode;
  /** Optional flag to control right pane visibility (default: true) */
  showRightPane?: boolean;
}

/**
 * ThreePaneLayout - A responsive three-pane layout component for Enterprise RIS
 * 
 * Features:
 * - Left navigation pane: 280px fixed width
 * - Center content pane: flex-1 (takes remaining space)
 * - Right context panel: 380px fixed width, collapsible
 * - Responsive behavior:
 *   - Screens < 1280px: collapse right context panel automatically
 *   - Screens < 768px: show hamburger menu for left navigation, collapse left pane by default
 * - Smooth transitions for panel open/close
 * - Full height layout (100vh)
 * 
 * @param props - Component props
 * @returns ThreePaneLayout component
 */
const ThreePaneLayout: React.FC<ThreePaneLayoutProps> = ({
  leftPane,
  centerPane,
  rightPane,
  showRightPane = true,
}) => {
  const theme = useTheme();
  
  // Responsive breakpoints
  const isMobile = useMediaQuery(theme.breakpoints.down('md')); // < 768px
  const isTablet = useMediaQuery(theme.breakpoints.down('lg')); // < 1280px
  
  // State management for pane visibility
  const [leftPaneOpen, setLeftPaneOpen] = useState(true);
  const [rightPaneOpen, setRightPaneOpen] = useState(true);

  // Responsive behavior for left pane
  useEffect(() => {
    if (isMobile) {
      // On mobile (< 768px), collapse left pane by default
      setLeftPaneOpen(false);
    } else {
      // On larger screens, open left pane
      setLeftPaneOpen(true);
    }
  }, [isMobile]);

  // Responsive behavior for right pane
  useEffect(() => {
    if (isTablet) {
      // On screens < 1280px, collapse right pane automatically
      setRightPaneOpen(false);
    } else {
      // On larger screens, respect showRightPane prop
      setRightPaneOpen(showRightPane);
    }
  }, [isTablet, showRightPane]);

  /**
   * Toggle left navigation pane
   */
  const handleLeftPaneToggle = () => {
    setLeftPaneOpen((prev) => !prev);
  };

  /**
   * Toggle right context panel
   */
  const handleRightPaneToggle = () => {
    setRightPaneOpen((prev) => !prev);
  };

  // Constants for layout dimensions
  const LEFT_PANE_WIDTH = 280;
  const RIGHT_PANE_WIDTH = 380;

  return (
    <Box
      sx={{
        display: 'flex',
        height: '100vh',
        overflow: 'hidden',
        position: 'relative',
      }}
    >
      {/* Hamburger Menu Button (visible < 768px only) */}
      {isMobile && (
        <IconButton
          onClick={handleLeftPaneToggle}
          sx={{
            position: 'fixed',
            top: 8,
            left: 8,
            zIndex: theme.zIndex.drawer + 2,
            backgroundColor: 'background.paper',
            boxShadow: 1,
            '&:hover': {
              backgroundColor: 'action.hover',
            },
          }}
          aria-label="toggle navigation menu"
        >
          <MenuIcon />
        </IconButton>
      )}

      {/* Left Navigation Pane */}
      {isMobile ? (
        // Mobile: Use temporary drawer (overlay)
        <Drawer
          variant="temporary"
          open={leftPaneOpen}
          onClose={handleLeftPaneToggle}
          sx={{
            width: LEFT_PANE_WIDTH,
            flexShrink: 0,
            zIndex: theme.zIndex.drawer + 1,
            '& .MuiDrawer-paper': {
              width: LEFT_PANE_WIDTH,
              boxSizing: 'border-box',
              transition: theme.transitions.create('width', {
                easing: theme.transitions.easing.sharp,
                duration: theme.transitions.duration.enteringScreen,
              }),
            },
          }}
          ModalProps={{
            keepMounted: true, // Better mobile performance
          }}
        >
          {leftPane}
        </Drawer>
      ) : (
        // Desktop: Use permanent drawer
        <Drawer
          variant="permanent"
          open={leftPaneOpen}
          sx={{
            width: leftPaneOpen ? LEFT_PANE_WIDTH : 0,
            flexShrink: 0,
            transition: theme.transitions.create('width', {
              easing: theme.transitions.easing.sharp,
              duration: theme.transitions.duration.enteringScreen,
            }),
            '& .MuiDrawer-paper': {
              width: LEFT_PANE_WIDTH,
              boxSizing: 'border-box',
              transition: theme.transitions.create('width', {
                easing: theme.transitions.easing.sharp,
                duration: theme.transitions.duration.enteringScreen,
              }),
              overflowX: 'hidden',
            },
          }}
        >
          {leftPane}
        </Drawer>
      )}

      {/* Center Content Pane */}
      <Box
        component="main"
        sx={{
          flexGrow: 1,
          display: 'flex',
          flexDirection: 'column',
          height: '100vh',
          overflow: 'auto',
          position: 'relative',
          transition: theme.transitions.create(['margin'], {
            easing: theme.transitions.easing.sharp,
            duration: theme.transitions.duration.enteringScreen,
          }),
        }}
      >
        {/* Right Pane Toggle Button */}
        {showRightPane && (
          <IconButton
            onClick={handleRightPaneToggle}
            sx={{
              position: 'fixed',
              top: 8,
              right: rightPaneOpen ? RIGHT_PANE_WIDTH + 8 : 8,
              zIndex: theme.zIndex.drawer + 2,
              backgroundColor: 'background.paper',
              boxShadow: 1,
              transition: theme.transitions.create('right', {
                easing: theme.transitions.easing.sharp,
                duration: theme.transitions.duration.enteringScreen,
              }),
              '&:hover': {
                backgroundColor: 'action.hover',
              },
            }}
            aria-label="toggle context panel"
          >
            {rightPaneOpen ? <ChevronRightIcon /> : <ChevronLeftIcon />}
          </IconButton>
        )}

        {/* Main Content */}
        <Box
          sx={{
            flexGrow: 1,
            p: 3,
            pt: isMobile ? 7 : 3, // Add top padding on mobile to account for hamburger button
          }}
        >
          {centerPane}
        </Box>
      </Box>

      {/* Right Context Panel */}
      {showRightPane && (
        <Drawer
          variant="persistent"
          anchor="right"
          open={rightPaneOpen}
          sx={{
            width: rightPaneOpen ? RIGHT_PANE_WIDTH : 0,
            flexShrink: 0,
            '& .MuiDrawer-paper': {
              width: RIGHT_PANE_WIDTH,
              boxSizing: 'border-box',
              transition: theme.transitions.create('width', {
                easing: theme.transitions.easing.sharp,
                duration: theme.transitions.duration.enteringScreen,
              }),
            },
          }}
        >
          <Box sx={{ pt: 7 }}> {/* Add padding to account for toggle button */}
            {rightPane}
          </Box>
        </Drawer>
      )}
    </Box>
  );
};

export default ThreePaneLayout;
