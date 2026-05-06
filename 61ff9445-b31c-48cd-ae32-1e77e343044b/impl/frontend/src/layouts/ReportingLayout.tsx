import React from 'react';
import { Box, Typography, Paper } from '@mui/material';
import ThreePaneLayout from './ThreePaneLayout';

/**
 * Props for the ReportingLayout component
 */
interface ReportingLayoutProps {
  /** Main reporting content to display in the center pane */
  children: React.ReactNode;
  /** Navigation content for the left pane */
  leftPane: React.ReactNode;
  /** Whether to show exam images in the right pane (default: true) */
  showExamImages?: boolean;
}

/**
 * ReportingLayout Component
 * 
 * Specialized layout for Radiologist reporting workflows in the Enterprise RIS.
 * Extends ThreePaneLayout with reporting-specific functionality:
 * - Left pane: Navigation for reporting tasks (worklists, report templates, etc.)
 * - Center pane: Main reporting interface (report editor, findings, impressions, etc.)
 * - Right pane: PACS viewer integration showing exam images and priors
 * 
 * This layout is optimized for Radiologists to efficiently review images,
 * dictate reports, and access relevant clinical information during the
 * diagnostic interpretation workflow.
 * 
 * @example
 * ```tsx
 * <ReportingLayout
 *   leftPane={<ReportingNavigation />}
 *   showExamImages={true}
 * >
 *   <ReportEditor examId="123" />
 * </ReportingLayout>
 * ```
 */
const ReportingLayout: React.FC<ReportingLayoutProps> = ({
  children,
  leftPane,
  showExamImages = true,
}) => {
  /**
   * Right context panel content - Exam Images
   * Displays PACS viewer integration for viewing exam images and prior studies
   * during report creation and review.
   */
  const rightContextPanel = (
    <Box sx={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Typography
        variant="h6"
        sx={{
          mb: 2,
          fontWeight: 600,
          color: 'primary.main',
        }}
      >
        Exam Images
      </Typography>
      
      {showExamImages ? (
        <Paper
          elevation={1}
          sx={{
            flex: 1,
            p: 2,
            border: '1px solid',
            borderColor: 'divider',
            borderRadius: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: 'background.paper',
          }}
        >
          <Typography
            variant="body1"
            sx={{
              color: 'text.secondary',
              textAlign: 'center',
            }}
          >
            PACS Viewer - Exam Images & Priors
          </Typography>
        </Paper>
      ) : (
        <Paper
          elevation={1}
          sx={{
            flex: 1,
            p: 2,
            border: '1px solid',
            borderColor: 'divider',
            borderRadius: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: 'grey.50',
          }}
        >
          <Typography
            variant="body2"
            sx={{
              color: 'text.disabled',
              textAlign: 'center',
            }}
          >
            Images Hidden
          </Typography>
        </Paper>
      )}
    </Box>
  );

  return (
    <ThreePaneLayout
      leftPane={leftPane}
      centerPane={children}
      rightPane={rightContextPanel}
    />
  );
};

export default ReportingLayout;
