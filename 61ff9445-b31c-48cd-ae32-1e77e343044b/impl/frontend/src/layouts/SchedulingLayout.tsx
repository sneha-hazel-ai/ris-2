import React from 'react';
import { Box, Typography, Paper } from '@mui/material';
import ThreePaneLayout from './ThreePaneLayout';

/**
 * Props for the SchedulingLayout component
 */
interface SchedulingLayoutProps {
  /** Main scheduling content to display in the center pane */
  children: React.ReactNode;
  /** Navigation content for the left pane */
  leftPane: React.ReactNode;
  /** Whether to show the appointment calendar in the right pane (default: true) */
  showAppointmentCalendar?: boolean;
}

/**
 * SchedulingLayout Component
 * 
 * Specialized layout for Front Desk scheduling workflows in the Enterprise RIS.
 * Extends ThreePaneLayout with scheduling-specific functionality:
 * - Left pane: Navigation for scheduling tasks (appointments, patient check-in, etc.)
 * - Center pane: Main scheduling interface (appointment lists, booking forms, etc.)
 * - Right pane: Appointment calendar view showing upcoming appointments
 * 
 * This layout is optimized for Front Desk staff to efficiently manage patient
 * scheduling, view appointment calendars, and handle check-in workflows.
 * 
 * @example
 * ```tsx
 * <SchedulingLayout
 *   leftPane={<SchedulingNavigation />}
 *   showAppointmentCalendar={true}
 * >
 *   <AppointmentBookingForm />
 * </SchedulingLayout>
 * ```
 */
const SchedulingLayout: React.FC<SchedulingLayoutProps> = ({
  children,
  leftPane,
  showAppointmentCalendar = true,
}) => {
  /**
   * Right context panel content - Appointment Calendar
   * Displays a calendar view of upcoming appointments for quick reference
   * during scheduling operations.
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
        Appointment Calendar
      </Typography>
      
      {showAppointmentCalendar ? (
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
            Calendar View - Upcoming Appointments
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
            Calendar Hidden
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

export default SchedulingLayout;
