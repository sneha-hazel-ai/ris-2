# Research & Analysis: Frontend Skeleton Implementation (Task 3f)
## Agent: Nandini (Frontend Engineer)
## Created: 2026-05-06

## Context Summary

### Project Overview
Building an **Enterprise Radiology Information System (RIS)** frontend for 5 user journeys:
1. **Referring Physician** - Order entry and tracking
2. **Front Desk Administrator** - Scheduling and check-in
3. **Technologist** - Exam performance and documentation
4. **Radiologist** - Report creation and review
5. **Billing/Admin** - Revenue cycle and analytics

### Technical Stack (from Technical Blueprint lines 22142-22151)
- **Core**: React 18+, TypeScript 5+, Vite 5+
- **Routing**: React Router v6
- **HTTP/WebSocket**: Axios, Native WebSocket (NOT Socket.IO)
- **State Management**: Zustand, @tanstack/react-query
- **UI Framework**: Ant Design
- **Forms**: React Hook Form, Zod, @hookform/resolvers
- **Charts**: Recharts
- **Utilities**: date-fns, react-hot-toast, @dnd-kit/core
- **Dev Tools**: @axe-core/react, @types/*, vite plugins

### Environment Variables (lines 22152-22155)
```
VITE_API_BASE_URL=http://localhost:4100
VITE_WS_URL=ws://localhost:4100/ws/notifications
VITE_WS_TRANSCRIBE_URL=ws://localhost:5005/ws/transcribe
```

## Route Structure (from Technical Blueprint lines 22157-22167)

### 10 Routes Across 5 User Journeys:

**Referring Physician Journey:**
- `/physician/orders` - Order entry
- `/physician/tracker` - Order tracking

**Front Desk Journey:**
- `/frontdesk/scheduling` - Appointment scheduling
- `/frontdesk/checkin` - Patient check-in

**Technologist Journey:**
- `/tech/worklist` - Exam worklist
- `/tech/documentation` - Exam documentation

**Radiologist Journey:**
- `/radiologist/worklist` - Reading worklist
- `/radiologist/reporting` - Report creation

**Billing/Admin Journey:**
- `/billing/coding` - CPT/ICD-10 coding
- `/admin/analytics` - Analytics dashboard

### Route Configuration Requirements:
- **Protected Routes**: All routes require authentication via `ProtectedRoute` wrapper
- **RBAC (Role-Based Access Control)**: 7 roles
  1. REFERRING_PHYSICIAN
  2. FRONT_DESK
  3. TECHNOLOGIST
  4. RADIOLOGIST
  5. BILLING_SPECIALIST
  6. ADMINISTRATOR
  7. SYSTEM_ADMIN
- **Lazy Loading**: Use `React.lazy()` and `Suspense` boundaries
- **Error Pages**: 404 Not Found, 403 Unauthorized

## Authentication Requirements (from Technical Blueprint lines 22186-22196)

### Login Flow:
- **Login Page**: Email/password form at `/login`
- **Token Storage**: 
  - Access token in `sessionStorage`
  - Refresh token in httpOnly cookie
- **Protected Routes**: Redirect unauthenticated users to `/login`
- **Role Authorization**: Check user role against route requirements

### Logout Flow (Comprehensive Cleanup):
1. Clear `sessionStorage`
2. Invalidate refresh token via API call
3. Clear Zustand stores
4. Close WebSocket connection
5. Redirect to `/login`

### Session Management (HIPAA Compliance):
- **Session Timeout**: 15 minutes
- **Inactivity Warning**: 13 minutes
- **Auto-Logout**: 15 minutes

## Axios API Client Configuration (from Technical Blueprint lines 22169-22184)

### Base Configuration:
```typescript
{
  baseURL: 'http://localhost:4100/api/v1',
  timeout: 30000, // 30 seconds
  withCredentials: true, // for httpOnly cookies
  headers: {
    'Content-Type': 'application/json'
  }
}
```

### Request Interceptor:
- Inject JWT from `sessionStorage`: `Authorization: Bearer ${token}`
- Add `X-Correlation-ID` header with `crypto.randomUUID()` for audit trail
- Request logging for debugging

### Response Interceptor:
- **401 Unauthorized Detection**: Automatic token refresh
- **Token Refresh Pattern**: Mutex pattern (prevents concurrent refresh attempts)
- **Request Queue**: Queue requests during token refresh
- **Refresh Failure**: Redirect to `/login?message=session_expired`

### Type Safety:
- Use generated OpenAPI types for type-safe API wrapper functions

## WebSocket Configuration (from Technical Blueprint lines 22206-22217)

### Connection Details:
- **URL**: `ws://localhost:4100/ws/notifications` (development)
- **Authentication**: JWT token sent during connection
- **Heartbeat**: Ping/pong every 30 seconds
- **Auto-Reconnection**: Exponential backoff (5s, 10s, 20s, max 10 attempts)
- **IMPORTANT**: Use **Native WebSocket**, NOT Socket.IO

### Implementation Pattern:
- **WebSocketProvider**: Context component managing connection lifecycle
- **useWebSocket Hook**: Expose connection state and methods
  ```typescript
  {
    isConnected: boolean,
    connectionStatus: 'DISCONNECTED' | 'CONNECTING' | 'CONNECTED' | 'RECONNECTING' | 'ERROR',
    sendMessage(data: any): void,
    subscribe(eventType: string, callback: Function): void,
    unsubscribe(eventType: string, callback: Function): void
  }
  ```

### WebSocket Event Types (10 events to handle):
1. `order.statusChanged` - Order status updates
2. `inventory.lowStock` - Inventory alerts
3. `inventory.outOfStock` - Out of stock alerts
4. `invoice.paymentReceived` - Payment notifications
5. `shipment.trackingUpdate` - Shipment updates
6. `notification.alert` - General alerts
7. `document.uploaded` - Document events
8. `message.received` - Messaging events
9. `task.assigned` - Task assignments
10. `system.maintenance` - System maintenance alerts

## 3-Pane Layout Components (from Technical Blueprint lines 22219-22235)

### 1. ThreePaneLayout (Generic)
```typescript
interface ThreePaneLayoutProps {
  leftWidth?: string;    // default: '300px'
  rightWidth?: string;   // default: '280px'
  leftPane: React.ReactNode;
  centerPane: React.ReactNode;
  rightPane: React.ReactNode;
}
```
- **Implementation**: CSS Grid
- **Use Case**: Generic 3-pane layout for any journey

### 2. SchedulingLayout (Front Desk Specific)
- **Column Widths**: 300px | 1fr | 280px
- **Left Pane**: Patient demographics & insurance
- **Center Pane**: Modality calendar
- **Right Pane**: AI scheduling suggestions

### 3. ReportingLayout (Radiologist Specific)
- **Column Widths**: 320px | 1fr | 400px
- **Left Pane**: Worklist
- **Center Pane**: DICOM viewer placeholder
- **Right Pane**: Report editor

### Responsive Breakpoints:
- **Desktop (≥1280px)**: 3-pane layout
- **Tablet (768px-1279px)**: 2-pane layout (center + collapsible side panes)
- **Mobile (<768px)**: Single pane with drawer navigation

## Startup Script Requirements (from Technical Blueprint lines 22237-22251)

### startup.sh Script:
```bash
#!/bin/bash
set -e
echo "Installing dependencies..."
npm install
echo "Starting frontend dev server on port 4200..."
npm run dev -- --port 4200 --host 0.0.0.0
```

### package.json Scripts:
```json
{
  "dev": "vite --port 4200 --host 0.0.0.0",
  "build": "vite build",
  "preview": "vite preview",
  "test": "vitest"
}
```

### Dev Server Requirements:
- **Port**: 4200 (MANDATORY)
- **Host**: 0.0.0.0 (accessible from outside container)

## Acceptance Criteria (from Technical Blueprint lines 22253-22267)

### Build & Server:
- ✅ `npm run build` passes with 0 errors, 0 warnings
- ✅ Dev server starts without errors on port 4200
- ✅ Accessible at `http://localhost:4200`

### Routing:
- ✅ All 10 journey routes render stub pages
- ✅ Protected routes redirect unauthenticated users to `/login`
- ✅ Role-based authorization blocks wrong roles (redirect to `/unauthorized`)

### Authentication:
- ✅ Login page displays at `/login`
- ✅ Valid credentials authenticate and redirect to role-specific dashboard
- ✅ Logout clears tokens and redirects to `/login`

### API Client:
- ✅ Connects to backend with Authorization header (verify in Browser DevTools Network tab)

### WebSocket:
- ✅ Client connects successfully (verify in Browser Console: "WebSocket Connected")

### Layouts:
- ✅ 3-pane layouts render correctly with correct widths (inspect DOM: verify CSS Grid columns)

## Execution Steps

### Step 1: Initialize Vite Project (Task 3f_2)
**Action**: Create Vite + React + TypeScript project in `impl/frontend/`
**Files**: 
- `impl/frontend/package.json`
- `impl/frontend/vite.config.ts`
- `impl/frontend/tsconfig.json`
- `impl/frontend/.env.example`
**Details**: 
- Use `npm create vite@latest` with React + TypeScript template
- Configure port 4200 in vite.config.ts
- Enable strict mode in tsconfig.json
- Install all dependencies: react-router-dom, axios, zustand, @tanstack/react-query, antd, react-hook-form, zod, recharts, date-fns, react-hot-toast, @dnd-kit/core
- **NO Socket.IO** - use native WebSocket
**Success Criteria**: 
- `npm install` completes without errors
- Project structure created

### Step 2: Set Up Folder Structure (Task 3f_2)
**Action**: Create organized folder structure
**Files**:
- `impl/frontend/src/components/`
- `impl/frontend/src/pages/`
- `impl/frontend/src/services/`
- `impl/frontend/src/types/`
- `impl/frontend/src/layouts/`
- `impl/frontend/src/utils/`
- `impl/frontend/src/context/`
- `impl/frontend/src/routes/`
**Details**: Standard React project organization
**Success Criteria**: All folders created

### Step 3: Implement Routing (Task 3f_3)
**Action**: Create React Router v6 configuration
**Files**: 
- `impl/frontend/src/routes/index.tsx` - Route configuration
- `impl/frontend/src/components/ProtectedRoute.tsx` - Route wrapper with RBAC
- `impl/frontend/src/App.tsx` - Root component with router
**Details**: 
- Configure 10 routes for 5 user journeys
- Implement ProtectedRoute with role checking
- Set up lazy loading with Suspense
- Create 404 and 403 error pages
**Success Criteria**: 
- All routes accessible
- Protected routes redirect correctly

### Step 4: Implement Axios API Client (Task 3f_4)
**Action**: Create type-safe API client
**Files**:
- `impl/frontend/src/services/api.ts` - Axios instance with interceptors
- `impl/frontend/src/types/api.ts` - TypeScript interfaces
**Details**:
- Configure baseURL: `http://localhost:4100/api/v1`
- Add request interceptor for JWT injection and correlation ID
- Add response interceptor for 401 handling and token refresh
- Implement mutex pattern for token refresh
**Success Criteria**: 
- API client configured
- Interceptors working

### Step 5: Implement Authentication System (Task 3f_5, 3f_6)
**Action**: Create complete auth flow
**Files**:
- `impl/frontend/src/context/AuthContext.tsx` - Auth context provider
- `impl/frontend/src/services/auth.ts` - Auth service with token management
- `impl/frontend/src/pages/Login.tsx` - Login page component
**Details**:
- JWT storage in sessionStorage (access) and httpOnly cookie (refresh)
- Session timeout: 15 min, inactivity warning: 13 min
- Comprehensive logout cleanup
- Role-based access control for 7 roles
**Success Criteria**:
- Login flow works
- Protected routes enforce authentication
- Logout clears all state

### Step 6: Create Stub Page Components (Task 3f_7)
**Action**: Implement 10 stub components for all routes
**Files**:
- `impl/frontend/src/pages/physician/PhysicianOrders.tsx`
- `impl/frontend/src/pages/physician/PhysicianTracker.tsx`
- `impl/frontend/src/pages/frontdesk/FrontDeskScheduling.tsx`
- `impl/frontend/src/pages/frontdesk/FrontDeskCheckin.tsx`
- `impl/frontend/src/pages/technologist/TechnologistWorklist.tsx`
- `impl/frontend/src/pages/technologist/TechnologistDocumentation.tsx`
- `impl/frontend/src/pages/radiologist/RadiologistWorklist.tsx`
- `impl/frontend/src/pages/radiologist/RadiologistReporting.tsx`
- `impl/frontend/src/pages/billing/BillingCoding.tsx`
- `impl/frontend/src/pages/admin/AdminAnalytics.tsx`
**Details**: Each component renders basic layout with title and "Coming Soon" message
**Success Criteria**: All routes render stub pages

### Step 7: Implement WebSocket Client (Task 3f_8)
**Action**: Create WebSocket service with React context (NATIVE WebSocket)
**Files**:
- `impl/frontend/src/services/websocket.ts` - WebSocket service
- `impl/frontend/src/context/WebSocketContext.tsx` - Context provider
- `impl/frontend/src/hooks/useWebSocket.ts` - Custom hook
**Details**:
- Connect to `ws://localhost:4100/ws/notifications`
- JWT authentication
- Heartbeat ping/pong (30s interval)
- Auto-reconnect with exponential backoff
- Event subscription system for 10 event types
- **Use Native WebSocket API, NOT Socket.IO**
**Success Criteria**: 
- WebSocket connects successfully
- Auto-reconnect works
- Event subscription functional

### Step 8: Build 3-Pane Layout Components (Task 3f_9)
**Action**: Create responsive layout components
**Files**:
- `impl/frontend/src/layouts/ThreePaneLayout.tsx` - Generic layout
- `impl/frontend/src/layouts/SchedulingLayout.tsx` - Front Desk specific
- `impl/frontend/src/layouts/ReportingLayout.tsx` - Radiologist specific
**Details**:
- Use CSS Grid for 3-column layout
- Responsive breakpoints (desktop/tablet/mobile)
- Configurable column widths
**Success Criteria**: 
- Layouts render correctly
- Responsive behavior works

### Step 9: Create Startup Script (Task 3f_10)
**Action**: Create startup.sh with dev server configuration
**Files**: `impl/frontend/startup.sh`
**Details**:
- Bash script with `set -e`
- npm install
- npm run dev on port 4200
- Make executable with `chmod +x`
**Success Criteria**: 
- Script runs without errors
- Dev server starts on port 4200
- Login page accessible at `http://localhost:4200`

### Step 10: Git Commit (Task 3f_11)
**Action**: Stage and commit all skeleton files
**Files**: All files in `impl/frontend/`
**Details**: Descriptive commit message following convention
**Success Criteria**: All files committed to git

## Testing Strategy

### Manual Testing Checklist:
1. **Build Verification**: `npm run build` - 0 errors
2. **Dev Server**: `npm run dev` - starts on port 4200
3. **Login Page**: Navigate to `http://localhost:4200` - login page renders
4. **Authentication**: Login with test credentials - redirects to dashboard
5. **Protected Routes**: Access routes without login - redirects to `/login`
6. **RBAC**: Login as different roles - correct access permissions
7. **API Client**: Check Network tab - Authorization header present
8. **WebSocket**: Check Console - "WebSocket Connected" message
9. **Layouts**: Inspect DOM - CSS Grid columns correct widths
10. **Logout**: Click logout - clears tokens, redirects to `/login`

### Browser DevTools Verification:
- **Network Tab**: Verify Authorization header in requests
- **Console**: Verify WebSocket connection messages
- **Application Tab**: Verify sessionStorage contains access token
- **Elements Tab**: Verify CSS Grid layout structure

## Key Decisions

1. **Backend Integration Mode**: Traditional REST API (not ADK)
   - Axios for HTTP requests
   - Native WebSocket for real-time notifications (NOT Socket.IO)
   - OpenAPI type generation

2. **State Management**: Zustand for global state, React Context for auth/WebSocket
   - Lighter than Redux for MVP
   - Easy to integrate with React Query

3. **UI Framework**: Ant Design
   - Enterprise-grade components
   - HIPAA-compliant accessibility
   - Professional medical UI aesthetic

4. **Port Configuration**: 4200 (MANDATORY)
   - Specified in technical blueprint
   - Must be configured in vite.config.ts and startup.sh

5. **Authentication Strategy**: JWT with automatic refresh
   - Access token in sessionStorage (short-lived)
   - Refresh token in httpOnly cookie (secure)
   - 15-minute session timeout (HIPAA compliance)

6. **WebSocket Implementation**: Native WebSocket API
   - NO Socket.IO dependency
   - Direct WebSocket connection to backend
   - Custom event handling and reconnection logic

## References

- **Technical Blueprint**: `docs/technical_blueprint.md` (lines 22127-22270)
- **PRD User Journeys**: `docs/prd.md` (Journey 1-5)
- **System Design**: `docs/system_design.md` (Architecture overview)
- **API Specification**: `docs/api_specification.md` (Backend endpoints)

## Human Clarifications

No human clarifications needed - all requirements extracted from technical documentation.


---
---

# Research & Analysis: User Journey UI Requirements Extraction (Task 3e-1)
## Agent: Nandini (Frontend Engineer)
## Created: 2026-05-06
## Project: Enterprise RIS (Radiology Information System)

---

## Section 1: Referring Physician Journey UI Requirements

### 1.1 Order Entry Portal

#### Form Fields

**Patient Selection**
- **Field Name**: `patientSearch`
- **Type**: Autocomplete search input
- **Data Source**: Auto-populated from EMR via HL7 ADT
- **Search By**: MRN, name, DOB, or SSN with fuzzy matching
- **Required**: Yes
- **Display Format**: After selection shows patient demographics (Name, DOB, MRN)

**Exam Type Selection**
- **Field Name**: `examType`
- **Type**: Searchable dropdown/autocomplete
- **Data Source**: Exam catalog with categorization (by body part, modality, specialty)
- **Required**: Yes
- **Example Values**: "MRI Lumbar Spine", "CT Head", "X-Ray Chest"
- **Validation**: Must select from predefined list

**Clinical Indication**
- **Field Name**: `clinicalIndication`
- **Type**: Textarea (free text)
- **Required**: Yes
- **Min Length**: 10 characters
- **Max Length**: Not specified (recommended 500-1000 characters)
- **Placeholder**: "Enter clinical indication (e.g., Low back pain with radiculopathy, duration 8 weeks)"
- **Validation**: Minimum 10 characters required

**Priority Level**
- **Field Name**: `priority`
- **Type**: Dropdown/Radio buttons
- **Required**: Yes
- **Options**: 
  - `STAT` (Immediate)
  - `URGENT` (Same day/next day)
  - `ROUTINE` (Standard scheduling)
- **Default**: `ROUTINE`

**Referring Physician**
- **Field Name**: `referringPhysician`
- **Type**: Auto-filled from logged-in user profile
- **Data**: Physician NPI, name, contact information
- **Editable**: No (system-populated)

**Order Preview/Confirmation**
- **Field Name**: N/A (Display component)
- **Type**: Read-only confirmation screen
- **Display**: All entered order details before submission
- **Required Step**: Yes (REQ-RP-006)

#### Validation Rules

**Form-Level Validation**
- All required fields must be populated before submission
- Clinical indication must be at least 10 characters
- Exam type must be selected from catalog (no free text)
- Patient must be selected (cannot be empty)

**Field Format Validation**
- Patient search: MRN format, name format (First Last), DOB format (MM/DD/YYYY)
- Clinical indication: Text-only, no special character restrictions mentioned

#### AI Appropriateness Feedback Display

**Trigger**: Real-time check triggered on exam type selection (REQ-RP-007)

**Display Format**:
- **Appropriateness Score**: 
  - Scale: 1-9 (ACR Select-style appropriateness scoring)
  - Display: Large numeric score with color-coded badge
  - **Color Coding**:
    - **Green (7-9)**: "Usually Appropriate" 
    - **Yellow (4-6)**: "May Be Appropriate"
    - **Red (1-3)**: "Usually Not Appropriate"
  - Example: "**MRI Lumbar Spine without contrast: 9/9 (Usually Appropriate)**"

- **Recommendation Text**:
  - Primary exam recommendation with score
  - Rationale for appropriateness score with reference to clinical guidelines (REQ-RP-010)
  - Example: "High appropriateness score = likely insurance approval"

- **Alternative Suggestions** (if ordered exam scored <7):
  - Display alternative exam options
  - Show appropriateness score for each alternative
  - Example: "Alternative: MRI with contrast: 6/9 (May Be Appropriate)"

- **Performance Requirements**:
  - Response time: <3 seconds (REQ-RP-012, REQ-RP-008)
  - Display appropriateness score within 3 seconds of exam type selection

- **Override Capability**:
  - Allow physician to override low appropriateness score (<7)
  - Require documented justification for override (REQ-RP-011)
  - Display override option with justification textarea

**API Integration**:
- **Input**: Clinical indication, patient age, prior imaging history
- **API Endpoint**: AI Appropriateness Scoring API
- **Output**: Appropriateness score (1-9), rationale, alternative suggestions

#### Order Submission

**Data Captured on Submission**:
- Patient demographics (from selection)
- Ordering physician NPI (from logged-in user)
- Exam code (from exam type)
- Priority level (STAT/URGENT/ROUTINE)
- Clinical indication (free text)
- Appropriateness score (from AI check)
- Override justification (if applicable)

**HL7 Integration**:
- Generate HL7 ORM^O01 message on order submission
- Required segments: MSH, PID, PV1, ORC, OBR, DG1, IN1 (REQ-RP-019)
- Support HL7 v2.5 or higher (REQ-RP-022)

**Success Criteria**:
- Order placement completed in <2 minutes
- Order appears immediately in "My Orders" dashboard

---

### 1.2 Order Tracker Dashboard

#### Status Stages

**5-Stage Workflow**:
1. **Order Placed** (Initial)
   - Display: ✅ Order Placed
   - Timestamp: Order submission time
   - Color: Gray (ordered)

2. **Scheduled** 
   - Display: ✅ Scheduled for [date/time]
   - Timestamp: When Front Desk schedules appointment
   - Color: Blue (scheduled)
   - Update trigger: Scheduling module updates order status

3. **Patient Arrived** (Check-in complete)
   - Display: ✅ Patient Arrived
   - Timestamp: When Front Desk marks patient as arrived
   - Color: Blue (in-progress transition)
   - Update trigger: Front Desk check-in action

4. **Exam Complete**
   - Display: ✅ Exam Complete
   - Timestamp: When technologist completes exam
   - Color: Yellow (in-progress)
   - Update trigger: Technologist workflow completion

5. **Report Signed** (Final)
   - Display: ✅ Report Signed
   - Timestamp: When radiologist signs report
   - Color: Green (completed) / Purple (signed)
   - Update trigger: Radiologist signature action

**Visual Representation**:
- Timeline/stepper UI component
- Each stage shows checkmark (✅) when complete, clock icon (🕐) when pending
- Progressive disclosure: completed stages collapsed, current stage expanded

#### Real-Time Update Mechanism

**WebSocket Notifications**:
- **Technology**: WebSocket connection to RIS backend (port 4100)
- **Update Frequency**: Real-time (within 30 seconds of state change - REQ-RP-015)
- **Event Types**:
  - `order.scheduled`: Order scheduled with date/time
  - `order.checkin`: Patient arrived/checked in
  - `order.exam_complete`: Exam completed by technologist
  - `order.report_signed`: Report signed by radiologist

**Push Notifications** (when report signed - REQ-RP-016):
- **Email Notification**: Send email with report link
- **SMS Notification** (optional): Text message alert
- **In-App Notification**: Browser/mobile app push notification
- **Content**: "Report available for [Patient Name] - [Exam Type]"

**HL7 Integration**:
- Receive HL7 ORU^R01 message when report is signed (REQ-RP-020)
- Parse ORU message and display report in physician portal (REQ-RP-021)
- Report delivered to EMR within 5 minutes of signature

#### Color Coding

**Status Color Scheme**:
- **Gray**: Order Placed (initial state)
- **Blue**: Scheduled (appointment set)
- **Yellow**: In Progress (patient arrived, exam in progress)
- **Green**: Completed (exam complete)
- **Purple**: Signed (report signed and available)

**Visual Indicators**:
- Color-coded badge/pill for current status
- Timeline with color-coded progress bar
- Icon + color + text label for each stage

#### Dashboard Features

**"My Orders" Dashboard** (REQ-RP-013):
- **Display**: All orders placed by logged-in physician
- **Columns**:
  - Patient Name
  - MRN
  - Exam Type
  - Order Date
  - Current Status (color-coded)
  - Scheduled Date/Time (if scheduled)
  - Actions (View Details, View Report if signed)

**Filtering** (REQ-RP-018):
- Filter by status: All, Pending, Scheduled, In Progress, Completed
- Filter by date range: Last 7 days, Last 30 days, Last 90 days, Custom range
- Filter by patient: Patient name or MRN search
- Filter by exam type: Dropdown with exam categories

**Direct Report Access** (REQ-RP-017):
- Click "View Report" button when status = "Report Signed"
- Opens report in new tab/modal
- Report includes: Radiologist findings, impressions, recommendations

**Performance Requirements**:
- Status updates visible within 30 seconds of state change (REQ-RP-015)
- Dashboard loads in <2 seconds
- Real-time WebSocket connection maintained throughout session

---

## Section 2: Front Desk Journey UI Requirements

### 2.1 3-Pane Scheduling Interface

**Overall Layout**: Three-column responsive layout
- Left Pane: 25% width (Patient Demographics & Insurance)
- Middle Pane: 50% width (Modality Calendar)
- Right Pane: 25% width (AI Scheduling Suggestions)

---

#### 2.1.1 Left Pane: Patient Demographics & Insurance

**Patient Search**
- **Field Name**: `patientSearch`
- **Type**: Autocomplete search input with fuzzy matching
- **Search By**: MRN, name, DOB, phone (REQ-FD-001)
- **Required**: Yes (must select patient before scheduling)

**Patient Demographics Display** (REQ-FD-002):
- **Name**: `patientName` (String, format: Last, First Middle)
- **Date of Birth**: `dob` (Date, format: MM/DD/YYYY)
- **MRN**: `mrn` (String, unique patient identifier)
- **Phone**: `phone` (String, format: (XXX) XXX-XXXX)
- **Email**: `email` (String, email format validation)
- **Address**: `address` (String, full address)

**Edit Patient Demographics** (REQ-FD-004):
- **Editable Fields**: Phone, Email, Address
- **Validation**:
  - Required fields: Name, DOB, MRN (cannot be empty)
  - Format checks: Phone (10 digits), Email (valid email regex), DOB (valid date)
- **Action**: "Edit Demographics" button → modal/inline edit form

**Add New Patient** (REQ-FD-005):
- **Action**: "Add New Patient" button
- **Form Fields**: Name (First, Last, Middle), DOB, MRN (auto-generated or manual), Phone, Email, Address
- **Validation**: All required fields populated, format validation

**Insurance Information Display** (REQ-FD-003):
- **Primary Insurance**:
  - **Payer Name**: `primaryPayerName` (String)
  - **Policy Number**: `policyNumber` (String, alphanumeric)
  - **Group Number**: `groupNumber` (String, alphanumeric)
  - **Authorization Number**: `authorizationNumber` (String, optional, if pre-auth required)
- **Secondary Insurance** (optional):
  - Same fields as primary
  - Display: Collapsible section

**Insurance Eligibility Verification Button**:
- **Button**: "Verify Eligibility" (REQ-FD-021)
- **Action**: Triggers real-time HL7 270 Eligibility Inquiry transaction
- **Loading State**: Show spinner during API call (max 10 seconds - REQ-FD-023)
- **Response Display**: See Section 2.2 for detailed eligibility results format

---

#### 2.1.2 Middle Pane: Modality Calendar

**Calendar Views** (REQ-FD-015):
- **Day View**: Hourly time slots for single day, all modalities
- **Week View**: 7-day grid with time slots
- **Month View**: Monthly calendar with appointment counts per day

**Modality Display** (REQ-FD-006, REQ-FD-007):
- **Modalities**: MRI, CT, X-Ray, Ultrasound, Mammography, Fluoroscopy, Nuclear Medicine
- **Color Coding by Modality**:
  - MRI: Blue
  - CT: Green
  - X-Ray: Gray
  - Ultrasound: Purple
  - Mammography: Pink
  - (Color legend displayed at top of calendar)
- **Filter**: Dropdown to show specific modality or "All Modalities"

**Time Slot Display** (REQ-FD-008):
- **Interval**: 15-minute time slots (default)
- **Available Slots**: White/light gray background
- **Booked Slots**: Color-coded by modality (darker shade)
- **Visual Cues**:
  - Border/outline for prep time requirements (REQ-FD-013)
  - Hash pattern for conflict/double-booking prevention (REQ-FD-012)

**Slot Hover Tooltip** (REQ-FD-009):
- **Display on Hover** (for booked slots):
  - Patient Name
  - MRN
  - Exam Type
  - Technologist Assigned
  - Scheduled Duration
- **Tooltip Position**: Above/below cursor, auto-adjust for screen edges

**Scheduling Interaction Patterns**:

1. **Drag-and-Drop** (REQ-FD-010):
   - **Source**: AI suggestion from Right Pane
   - **Target**: Available time slot on calendar
   - **Visual Feedback**: Highlight target slot on hover, show drop indicator
   - **Validation**: Prevent drop on booked slots, show conflict warning

2. **Click-to-Book** (REQ-FD-011):
   - **Action**: Click available time slot → opens booking confirmation dialog
   - **Dialog Contents**:
     - Patient Name, MRN
     - Exam Type
     - Selected Date/Time
     - Modality/Suite
     - Estimated Duration
     - Prep Instructions (if applicable)
   - **Buttons**: "Confirm Booking", "Cancel"
   - **Auto-fill**: Pre-populate from Left Pane patient selection

**Conflict Detection** (REQ-FD-012):
- **Prevents**: Double-booking same modality at same time
- **Display**: Visual warning (red border/icon) on conflicting slots
- **Validation**: Block submission if conflict detected

**Prep Time Highlighting** (REQ-FD-013):
- **Examples**: Fasting for abdominal CT, bladder fullness for pelvic ultrasound
- **Display**: Orange/amber border on slots with prep requirements
- **Tooltip**: "Prep Required: [prep instructions]"

**Calendar Navigation**:
- **Date Picker**: Calendar icon → date selection modal
- **Next/Previous Buttons**: Navigate days/weeks/months
- **Today Button**: Jump to current date
- **Filter by Location**: Dropdown for multiple facility locations (REQ-FD-014)

---

#### 2.1.3 Right Pane: AI Scheduling Suggestions

**AI Scheduling Optimization Engine** (REQ-FD-016):
- **Input Analysis**:
  - Exam type (from order)
  - Modality availability (from calendar)
  - Historical duration data (average exam time)
  - Prep time requirements
  - Patient preferences (if available in patient record)
  - Current schedule density (avoid back-to-back complex exams)

**Display Format** (REQ-FD-017):
- **Top 3 Recommendations**: Ranked list (1st, 2nd, 3rd)
- **Each Suggestion Contains**:
  - **Date/Time**: "Tuesday 2:00 PM"
  - **Modality/Suite**: "MRI Suite A"
  - **Recommendation Level**:
    - **Optimal** (Best choice - green badge)
    - **Good** (Acceptable - blue badge)
    - **Adequate** (Available but not ideal - gray badge)
  - **Rationale** (REQ-FD-018):
    - "Optimal: No prior exams, full 60-min window available"
    - "Good: Efficient back-to-back scheduling with similar exam"
    - "Adequate: End of day slot, may run overtime"
  - **Visual Elements**:
    - Color-coded badge/pill for recommendation level
    - Calendar icon + clock icon
    - Drag handle icon (for drag-and-drop)

**Real-Time Updates** (REQ-FD-019):
- **Trigger**: Calendar changes (new booking, cancellation, reschedule)
- **Update Frequency**: Immediate (recalculate suggestions)
- **Loading State**: Brief spinner during recalculation (<1 second)

**Manual Time Slot Selection** (REQ-FD-020):
- **Fallback Option**: "Manual Selection" button/link
- **Action**: Disables AI suggestions, allows direct calendar slot selection
- **Use Case**: When AI suggestions don't meet specific patient/facility needs

**Interaction**:
- **Click Suggestion**: Auto-fill booking form with suggested date/time/modality
- **Drag Suggestion**: Drag-and-drop onto calendar (REQ-FD-010)
- **Hover**: Highlight corresponding calendar slot

---

### 2.2 Insurance Eligibility Verification

**Trigger**: "Verify Eligibility" button click in Left Pane (REQ-FD-021)

#### HL7 270 Transaction (REQ-FD-022)

**Outbound Data (270 Eligibility Inquiry)**:
- Patient demographics (Name, DOB, Gender)
- Insurance ID (Policy Number, Group Number)
- Service date (Scheduled appointment date)
- Provider NPI (Facility/rendering provider)
- Service type code (Radiology/imaging services)

**API Integration**:
- **Clearinghouse Support**: Change Healthcare, Waystar, Availity (REQ-FD-028)
- **Protocol**: HL7 v2.x via interface engine
- **Timeout**: 10 seconds (REQ-FD-023)
- **Error Handling**: Display timeout error if no response in 10 seconds

#### 271 Eligibility Response Display (REQ-FD-024)

**Eligibility Results Panel**:
- **Coverage Status** (REQ-FD-025):
  - **Active**: Green badge + "✓ Coverage Active"
  - **Inactive**: Red badge + "✗ Coverage Inactive"
  - **Pending**: Yellow badge + "⚠ Coverage Pending Verification"
  
- **Benefits Summary**:
  - **Coverage Details**: "MRI covered with 80% coinsurance after deductible"
  - **Copay Amount**: "$50.00" (large, bold display)
  - **Deductible Status**: "$500 remaining of $1,500 annual deductible"
  - **Coinsurance**: "80/20 after deductible met"
  - **Out-of-Pocket Max**: "$3,000 remaining of $5,000 annual max"

- **Authorization Requirements** (REQ-FD-027):
  - **Display**: "⚠ Authorization Required" (amber alert banner) if pre-auth needed
  - **Details**: "Prior authorization required for [exam type]. Contact payer before scheduling."
  - **Action**: Block scheduling until authorization obtained

- **Verification Timestamp** (REQ-FD-026):
  - **Display**: "Verified on [MM/DD/YYYY] at [HH:MM AM/PM]"
  - **Storage**: Store verification results in patient record with timestamp

**Color-Coded Status Indicators** (REQ-FD-025):
- **Green**: Active coverage, no issues
- **Yellow**: Pending verification, authorization required
- **Red**: Inactive coverage, coverage lapsed, eligibility check failed

**Error Handling**:
- **Timeout**: "Eligibility check timed out. Please try again or verify manually."
- **Invalid Response**: "Unable to verify eligibility. Contact payer directly at [phone]."
- **Network Error**: "Connection error. Please check internet connection and retry."

---

### 2.3 Digital Check-In

**Context**: Patient arrives at facility on scheduled appointment day

#### Patient Arrival Search (REQ-FD-029)

**Search Methods**:
- **MRN Entry**: Manual MRN input
- **Name Search**: Fuzzy name matching
- **DOB Search**: Date picker for DOB
- **Barcode Scan**: Scan appointment card barcode (1D/2D barcode reader)

**Search Result Display** (REQ-FD-030):
- **Patient Demographics**: Name, DOB, MRN
- **Scheduled Exam Details**:
  - Exam Type
  - Scheduled Date/Time
  - Modality/Suite
  - Referring Physician
  - Order Status (should be "Scheduled")

**Verification Step**:
- **Prompt**: "Confirm this is the correct patient and appointment"
- **Action**: Admin verbally confirms with patient before proceeding

---

#### Insurance Verification Flow (Same as Section 2.2)

**Scan Insurance Card** (optional):
- **Action**: "Scan Insurance Card" button
- **Device**: Insurance card scanner (OCR device)
- **Auto-populate**: Payer name, Policy number, Group number from scanned data
- **Manual Fallback**: If scanner unavailable, manual entry of insurance details

**Verify Eligibility**: Same as Section 2.2 (270/271 transaction)

---

#### Copay Collection (REQ-FD-032)

**Copay Entry Form**:
- **Copay Amount**: `copayAmount` (Currency, decimal, pre-populated from 271 response)
- **Payment Method**: `paymentMethod` (Dropdown)
  - Options: Cash, Credit Card, Debit Card, Check
- **Payment Reference**: `paymentReference` (String, optional, for card/check numbers)
- **Validation**: Amount > 0, Payment method selected

**Receipt Generation** (REQ-FD-033):
- **Action**: "Generate Receipt" button after payment entry
- **Format**: PDF receipt with facility logo, patient name, date, amount, payment method
- **Actions**: Print receipt, Email receipt to patient

---

#### Digital Consent Management

**Tablet Interface** (REQ-FD-035):
- **Device**: iPad/Android tablet handed to patient
- **App**: Web-based consent form (responsive, tablet-optimized)

**Consent Form Display** (REQ-FD-036, REQ-FD-037, REQ-FD-038):

**Pre-populated Fields** (read-only):
- **Patient Name**: Full name from demographics
- **Date of Birth**: MM/DD/YYYY
- **Exam Type**: "MRI Lumbar Spine"
- **Exam Date**: Scheduled appointment date
- **Contrast Usage Disclosure** (if contrast exam):
  - "This exam requires intravenous contrast agent (gadolinium)"
  - Risk disclosure: allergic reactions, kidney function warnings
  - "I acknowledge the contrast risks and consent to contrast administration"

**Consent Text Sections**:
- **Procedure Consent**: "I consent to undergo [exam type] as ordered by [referring physician]"
- **HIPAA Privacy Notice**: Full HIPAA notice with patient rights
- **Financial Responsibility**: "I agree to pay all charges not covered by insurance"
- **Photo ID Verification**: "I confirm my identity matches the patient name above"

**Multi-Language Support** (REQ-FD-043):
- **Language Selector**: Dropdown at top of form
- **Supported Languages**: English, Spanish, Chinese (Simplified/Traditional), Arabic, Vietnamese
- **Action**: Reload form in selected language

**Digital Signature Capture** (REQ-FD-039):
- **Field**: HTML5 Canvas element for signature
- **Interaction**: Stylus or finger drawing
- **Clear Button**: "Clear Signature" button to restart
- **Validation**: Signature required before submission (detect non-empty canvas)
- **Timestamp**: Capture signature timestamp (REQ-FD-039)

**Submission** (REQ-FD-040, REQ-FD-041):
- **Action**: "Submit Consent" button
- **Processing**:
  - Convert canvas to base64 image (PNG format)
  - Generate consent PDF with all text + signature image
  - Attach PDF to patient record in RIS
  - Encrypt transmission via TLS 1.2+ (REQ-FD-041)
- **Confirmation**: "Consent submitted successfully" message

**Audit Logging** (REQ-FD-042):
- **Capture**:
  - User ID (front desk admin who presented consent)
  - Patient ID (MRN)
  - Consent form version
  - Language used
  - Signature timestamp
  - IP address of tablet
  - Facility location
- **Storage**: HIPAA-compliant audit log table

---

#### Arrival Button & Status Update

**"Mark Patient as Arrived" Button** (REQ-FD-031):
- **Location**: Prominent button on check-in screen
- **Action**: Single click after copay collection + consent signature
- **Visual Feedback**: Button disabled after click, show "Processing..." spinner

**Automated Workflows Triggered** (REQ-FD-034, REQ-FD-044):

1. **Update Order Status**:
   - Change order status from "Scheduled" to "Patient Arrived"
   - Update `checkedInAt` timestamp in database
   - Trigger WebSocket notification to Order Tracker Dashboard (visible to referring physician)

2. **Push to DICOM Modality Worklist** (REQ-FD-044, REQ-FD-045):
   - Generate unique Accession Number: format `RIS[YYYYMMDD][sequence]` (e.g., RIS202604290001)
   - Push exam to DICOM MWL Server with required tags (see Section 2.4)
   - MWL data available at modality within 1 minute (REQ-FD-048)

3. **Notify Technologist** (REQ-FD-034):
   - **Method**: WebSocket push notification to Technologist Portal
   - **Message**: "Patient ready in waiting room: [Patient Name] - [Exam Type] - [Modality/Suite]"
   - **Display**: Dashboard update with patient in "Waiting" queue

4. **Update Referring Physician Order Tracker**:
   - Change status from "Scheduled" to "Patient Arrived" (with timestamp)
   - Send real-time WebSocket update (30-second SLA)

**Success Confirmation**:
- **Display**: "✓ Patient checked in successfully. Technologist notified."
- **Next Action**: Return to patient search screen for next patient

---

### 2.4 DICOM Modality Worklist (MWL) Data

**Trigger**: "Mark Patient as Arrived" button click (REQ-FD-044)

**DICOM MWL Required Tags** (REQ-FD-046):

**Patient Identification Module**:
- **(0010,0010)** Patient's Name: `MILLER^SARAH^J` (Last^First^Middle)
- **(0010,0020)** Patient ID (MRN): `123456789`
- **(0010,0030)** Patient's Birth Date: `19840215` (YYYYMMDD format)
- **(0010,0040)** Patient's Sex: `F` (M/F/O)

**Scheduled Procedure Step Module**:
- **(0008,0050)** Accession Number: `RIS202604290001` (unique exam identifier, REQ-FD-045)
- **(0040,0100)** Scheduled Procedure Step Sequence (nested tags):
  - **(0040,0001)** Scheduled Station AE Title: `MRI_SUITE_A` (modality device AE Title)
  - **(0040,0002)** Scheduled Procedure Step Start Date: `20260429` (YYYYMMDD)
  - **(0040,0003)** Scheduled Procedure Step Start Time: `140000` (HHMMSS, 24-hour format)
  - **(0008,0060)** Modality: `MR` (CT, MR, XA, US, DX, etc.)
  - **(0040,0007)** Scheduled Procedure Step Description: `MRI LUMBAR SPINE WITHOUT CONTRAST`

**Referring Physician Module**:
- **(0008,0090)** Referring Physician's Name: `JOHNSON^ROBERT^T`

**DICOM C-FIND Support** (REQ-FD-047):
- **Protocol**: DICOM C-FIND query from modality to RIS MWL Server
- **Query Keys**: Patient ID, Scheduled Procedure Step Start Date, Modality
- **Response**: MWL entries matching query criteria

**Worklist Updates** (REQ-FD-049):
- **Reschedule**: Update Scheduled Procedure Step Start Date/Time
- **Cancel**: Remove entry from MWL or mark status as CANCELLED
- **Update Propagation**: Changes reflected in modality worklist within 1 minute

---

### 2.5 Appointment Reminders (P1 - Priority 1, not P0)

**Automated SMS Reminder** (REQ-FD-050):
- **Timing**: 48 hours before scheduled appointment
- **Content**:
  - Appointment date/time
  - Facility location/address
  - Exam type
  - Prep instructions (if applicable)
  - Contact phone for questions/reschedule
- **Interactive**: Patient can reply to confirm or reschedule (REQ-FD-053)

**Automated Email Reminder** (REQ-FD-051):
- **Timing**: 24 hours before scheduled appointment
- **Content**: Same as SMS + clickable map link + calendar attachment (.ics file)
- **Interactive**: "Confirm Appointment" or "Reschedule" links (REQ-FD-053)

**Delivery Tracking** (REQ-FD-054):
- **Capture**: SMS delivery status, email open/click tracking
- **Display**: In scheduling dashboard: "Reminder Sent ✓", "Patient Confirmed ✓"

---

## Summary of Key Interaction Patterns

### Referring Physician Portal
- **Type to Search**: Patient search, exam type search
- **Click to Select**: Priority dropdown, exam type selection
- **Auto-fill**: Referring physician from logged-in user
- **Real-time API Call**: AI appropriateness check on exam type selection
- **Click to Submit**: Order submission with preview
- **WebSocket Listen**: Real-time order status updates on tracker dashboard

### Front Desk Portal
- **Type to Search**: Patient search by MRN/name/DOB
- **Click to Edit**: Patient demographics inline editing
- **Click to Verify**: Insurance eligibility API call (270/271)
- **Drag-and-Drop**: AI suggestion → calendar slot
- **Click to Book**: Calendar slot → booking confirmation dialog
- **Hover for Tooltip**: Calendar slot hover shows patient details
- **Scan to Capture**: Insurance card scanner, appointment barcode scanner
- **Canvas Drawing**: Digital signature capture on tablet
- **Click to Mark Arrived**: Trigger DICOM MWL push + notifications

---

## Validation Rules Summary

### Referring Physician
- Patient selection: Required
- Exam type: Required, must be from catalog
- Clinical indication: Required, min 10 characters
- Priority: Required, one of STAT/URGENT/ROUTINE
- Order preview/confirmation: Required step before submission

### Front Desk
- Patient search: Required before scheduling
- Demographics editing: Name, DOB, MRN required; Phone/Email format validation
- Insurance fields: Policy number and payer name required for eligibility check
- Scheduling: Cannot book on occupied slot, conflict detection enabled
- Copay amount: Must be numeric, > 0 if copay required
- Digital signature: Required, canvas must be non-empty
- Arrival marking: Can only mark arrived if patient is in "Scheduled" status

---

## Data Types Reference

- **String**: Text fields (names, addresses, clinical indications)
- **Date**: MM/DD/YYYY format (DOB, appointment dates)
- **Time**: HH:MM AM/PM format (appointment times)
- **DateTime**: ISO 8601 or Unix timestamp (audit logs, signature timestamps)
- **Currency**: Decimal (copay amounts, billing)
- **Integer**: Numeric IDs (MRN if numeric), appropriateness scores (1-9)
- **Enum**: Priority (STAT/URGENT/ROUTINE), Status (ORDERED/SCHEDULED/ARRIVED/COMPLETED/SIGNED)
- **Boolean**: Flags (contrast used, authorization required, consent signed)
- **Canvas/Base64**: Digital signature image data

---

## Performance & HIPAA Requirements

### Performance SLAs
- AI appropriateness check: <3 seconds response time
- Order status updates: Visible within 30 seconds of state change
- Insurance eligibility check: <10 seconds response time
- DICOM MWL push: Available at modality within 1 minute of check-in

### HIPAA Compliance
- **Session Timeout**: 15-minute inactivity timeout (all portals)
- **Audit Logging**: All user actions logged (who, what, when, IP address)
- **Encryption**: TLS 1.2+ for all data transmission (consent forms, API calls)
- **Access Control**: Role-based access (Referring Physician role, Front Desk Admin role)
- **PHI Protection**: No PHI in URLs, encrypted at rest, encrypted in transit

---

## API Integration Points

### Referring Physician Journey
- **AI Appropriateness API**: POST /api/ai/appropriateness (Input: clinical indication, patient age; Output: score 1-9, rationale, alternatives)
- **Order Creation API**: POST /api/orders (Input: order details; Output: order ID, HL7 ORM message)
- **Order Tracking API**: GET /api/orders/{orderId} or WebSocket /ws/orders
- **Report Retrieval API**: GET /api/reports/{reportId}

### Front Desk Journey
- **Patient Search API**: GET /api/patients?search={query}
- **Patient Update API**: PUT /api/patients/{patientId}
- **Eligibility Verification API**: POST /api/insurance/verify (270) → Response: 271 data
- **Scheduling API**: POST /api/schedules (Input: patient, exam, date/time/modality)
- **AI Scheduling Suggestions API**: POST /api/ai/scheduling (Input: exam type, date range; Output: top 3 suggestions with rationale)
- **Check-in API**: POST /api/checkin/{scheduleId} (Triggers MWL push + notifications)
- **Consent API**: POST /api/consent (Input: patient ID, consent PDF base64, signature timestamp)
- **DICOM MWL API**: Internal DICOM C-FIND service (not REST)

---

## Component Architecture Recommendations

### Referring Physician Portal Components
- `OrderEntryForm`: Patient search + exam selection + clinical indication + priority
- `AppropriatenessScoreCard`: Display AI score with color-coded badge + alternatives
- `OrderPreviewModal`: Confirmation screen before submission
- `OrderTrackerDashboard`: Table/list view with filters + real-time status updates
- `OrderStatusTimeline`: 5-stage stepper component with WebSocket updates
- `ReportViewer`: PDF/embedded report display

### Front Desk Portal Components
- `ThreePaneScheduler`: Container for left/middle/right panes
- `PatientDemographicsPanel`: Patient search + demographics display + edit form
- `InsurancePanel`: Insurance display + eligibility verification button + results
- `ModalityCalendar`: Calendar view with drag-drop + conflict detection
- `AISchedulingSuggestions`: Ranked list of top 3 suggestions with rationale
- `CheckInWorkflow`: Patient search → insurance verify → copay → consent → arrival
- `DigitalConsentForm`: Tablet-optimized form with signature canvas
- `EligibilityResultsCard`: 271 response display with color-coded status

---

## Testing Scenarios

### Referring Physician
- Order entry with high appropriateness score (7-9): Smooth submission
- Order entry with low appropriateness score (1-3): Override required with justification
- Real-time order status updates: WebSocket notifications within 30 seconds
- Report availability notification: Email/push when report signed

### Front Desk
- Patient search with fuzzy matching: "Miller" finds "Myller", "Sara" finds "Sarah"
- Insurance eligibility check: Active coverage displays green, inactive displays red
- AI scheduling suggestions: Verify top 3 recommendations with rationale
- Drag-and-drop scheduling: Drag suggestion to calendar slot, verify booking
- Conflict detection: Attempt double-booking, verify prevention
- Digital consent: Capture signature on tablet, verify PDF generation
- Check-in workflow: Mark arrived, verify DICOM MWL push + tech notification

---

## End of Task 3e-1 Research Notes


---

## SECTION 3: TECHNOLOGIST JOURNEY UI REQUIREMENTS

**Source**: PRD lines 359-447 (Journey 3 narrative), lines 961-999 (Section 5.3 requirements)

**Overview**: Technologist workflow involves consuming DICOM Worklist at modality console, documenting exam details via Tech Worksheet during scan, and triggering automated hand-off to Radiologist upon exam completion. The UI must support zero manual patient data entry (100% DICOM MWL usage), fast worksheet completion (<2 minutes), and seamless integration with PACS/RIS systems.

---

### 3.1 DICOM WORKLIST COMPONENT

**Component**: `DicomWorklistTable`

**Purpose**: Display patient worklist at modality console, populated via DICOM C-FIND query from RIS MWL server. Technologist selects patient from worklist to auto-populate demographics in modality console, eliminating manual entry errors.

**PRD References**:
- REQ-TECH-001: DICOM Modality Worklist (MWL) server provides patient data to modalities
- REQ-TECH-002: Technologist views worklist at modality console (data pulled via DICOM C-FIND)
- REQ-TECH-003: Patient selection from worklist auto-populates demographics (no manual entry)
- REQ-TECH-004: Worklist displays: Patient Name, MRN, Exam Type, Scheduled Time, Accession Number

#### 3.1.1 Table Columns

| Column Name | Field Name | Data Type | Description | Source | Example Value |
|-------------|-----------|-----------|-------------|--------|---------------|
| **Patient Name** | `patientName` | String | Patient full name in DICOM format LASTNAME^FIRSTNAME^MIDDLEINITIAL | DICOM MWL tag (0010,0010) | "MILLER^SARAH^J" |
| **MRN** | `mrn` | String | Medical Record Number, unique patient identifier | DICOM MWL tag (0010,0020) Patient ID | "123456789" |
| **Exam Type** | `examType` | String | Radiology exam description | DICOM MWL tag Scheduled Procedure Step Description | "MRI LUMBAR SPINE WITHOUT CONTRAST" |
| **Scheduled Time** | `scheduledTime` | DateTime | Appointment date and time | DICOM MWL tags (0040,0002) Start Date + (0040,0003) Start Time | "2026-04-29 14:00:00" |
| **Modality** | `modality` | Enum | Imaging modality type | DICOM MWL tag (0008,0060) Modality | "MR", "CT", "DX", "US", "MG" |
| **Accession Number** | `accessionNumber` | String | Unique exam identifier linking RIS order to images | DICOM MWL tag (0008,0050) Accession Number | "RIS202604290001" |
| **Status** | `status` | Enum | Current exam workflow status | RIS database `exams.status` | "Ready", "In Progress", "Completed" |
| **Priority Badge** | `priority` | Enum | Urgency level for exam | RIS database `orders.priority` | "STAT", "URGENT", "ROUTINE" |

#### 3.1.2 Status Indicators (Color-Coded Badges)

| Status Value | Badge Color | Background | Text Color | Icon | Description |
|--------------|-------------|------------|------------|------|-------------|
| **Ready** | Blue | `bg-blue-100` | `text-blue-800` | Clock icon | Patient checked in, ready for technologist to start exam |
| **In Progress** | Yellow | `bg-yellow-100` | `text-yellow-800` | Spinner icon | Exam currently in progress, images being acquired |
| **Completed** | Green | `bg-green-100` | `text-green-800` | Checkmark icon | Exam finished, images sent to PACS, awaiting radiologist |
| **STAT** | Red | `bg-red-100` | `text-red-800` | Flag icon + blink animation | Critical priority, must be performed immediately |

**Badge Component**: `StatusBadge`
```typescript
interface StatusBadgeProps {
  status: 'Ready' | 'In Progress' | 'Completed' | 'STAT';
  className?: string;
}
```

**CSS Animation for STAT Badge**:
```css
@keyframes blink {
  0%, 50% { opacity: 1; }
  51%, 100% { opacity: 0.3; }
}
.stat-badge {
  animation: blink 1.5s infinite;
}
```

#### 3.1.3 Patient Demographics Display (Expandable Row)

**Component**: `PatientDemographicsPanel`

**Trigger**: Click on worklist row expands demographics panel below the row (accordion-style)

**Fields Displayed**:

| Field Name | Display Label | Data Type | Source | Example Value | Validation |
|-----------|---------------|-----------|--------|---------------|------------|
| `age` | Age | Integer | Calculated from DICOM DOB tag (0010,0030) | "42 years" | Age >= 0 |
| `weight` | Weight | Number | DICOM tag (0010,1030) Patient Weight in kg | "68.5 kg" | Weight > 0, display in kg or lbs based on facility setting |
| `allergies` | Allergies | String (comma-separated) | RIS database `patients.demographics.allergies` or EMR via HL7 ADT | "Penicillin, Shellfish" | Display "No known allergies" if null/empty |
| `priorExamsCount` | Prior Exams | Integer | PACS query via DICOM C-FIND for prior studies | "5 prior studies" | Count >= 0, clickable link to view prior exam list |
| `sex` | Sex | Enum | DICOM tag (0010,0040) Patient Sex | "F" (M/F/O) | Required field |
| `dob` | Date of Birth | Date | DICOM tag (0010,0030) Patient Birth Date | "1984-03-15" | Format YYYY-MM-DD |

**Layout**: 2-column grid layout within expanded row
- Left column: Age, Weight, Allergies
- Right column: Sex, DOB, Prior Exams Count (with link)

#### 3.1.4 Interaction Patterns

| User Action | System Response | API Call | Success Criteria |
|-------------|----------------|----------|------------------|
| **Worklist Page Load** | Query RIS MWL server via DICOM C-FIND, populate table with pending exams for current modality | `GET /api/dicom/mwl?modality={MRI/CT/DX/US/MG}&station={SUITE_ID}` | Worklist displays within 2 seconds, sorted by scheduled time (earliest first) |
| **Click on Patient Row** | Expand demographics panel, highlight selected row with blue border | N/A (client-side state) | Panel animates open smoothly (300ms transition), selected row `bg-blue-50` |
| **Select Patient (Button/Checkbox)** | Auto-populate patient demographics in modality console, mark status "In Progress", open Tech Worksheet in new tab/window | `POST /api/exams` with `{scheduleId, technologistId, startTime: now()}` | Modality console receives patient data via DICOM MWL tags, Tech Worksheet loads within 1 second |
| **Refresh Worklist** | Re-query MWL server, update table with new/changed exams | `GET /api/dicom/mwl?modality={modality}` (WebSocket push preferred) | Table updates without full page reload, new exams highlighted with yellow border for 3 seconds |
| **Filter by Status** | Show only exams matching selected status (Ready/In Progress/Completed) | Client-side filtering | Filtered view displays instantly, filter pills show active state |
| **Sort by Column** | Reorder rows by clicked column (ascending/descending toggle) | Client-side sorting | Arrow icon indicates sort direction, initial sort by scheduled time ascending |
| **View Prior Exams Link** | Open modal with list of prior studies from PACS | `GET /api/pacs/studies?mrn={mrn}` via DICOM C-FIND | Modal displays prior study dates, modalities, descriptions with thumbnails |

#### 3.1.5 Validation Rules

| Rule | Enforcement | Error Message | Prevention |
|------|-------------|---------------|------------|
| **Patient must be selected before starting exam** | Disable "Start Exam" button until row selected | N/A | Button state `disabled={!selectedPatient}` |
| **Cannot start exam if status != "Ready"** | Show warning modal if status is "In Progress" or "Completed" | "This exam is already {status}. Please select a different patient." | Check status before allowing selection |
| **MRN must match modality console** | Verify accession number links to correct patient | "Patient mismatch detected. Please verify MRN." | Cross-check DICOM MWL data with RIS order |
| **Scheduled time tolerance** | Allow exam start within +/- 30 minutes of scheduled time, show warning outside window | "This exam is scheduled for {time}. Proceed anyway?" | Display warning banner, require confirmation to proceed |

#### 3.1.6 Real-Time Updates via WebSocket

**Event**: `worklist_update`

**Trigger**: Front desk checks in patient, exam status changes, new order added to schedule

**Payload**:
```typescript
interface WorklistUpdateEvent {
  event_type: 'worklist_update';
  modality: 'MR' | 'CT' | 'DX' | 'US' | 'MG';
  suite: string; // e.g., "MRI_SUITE_A"
  updated_exams: Array<{
    accession_number: string;
    status: 'Ready' | 'In Progress' | 'Completed';
    scheduled_time: string; // ISO 8601
    priority: 'STAT' | 'URGENT' | 'ROUTINE';
  }>;
}
```

**Client Handling**:
- Subscribe to WebSocket endpoint: `ws://localhost:4100/notifications?modality={modality}&suite={suite}`
- On message received: Update corresponding row(s) in table state, show toast notification "Worklist updated: {count} exam(s) changed"
- Auto-reconnect on disconnect with exponential backoff (1s, 2s, 4s, 8s, max 30s)

#### 3.1.7 Performance SLAs

| Metric | Target | Measurement |
|--------|--------|-------------|
| **Worklist load time** | < 2 seconds | Time from page load to table populated with data |
| **Row selection response** | < 100ms | Time from click to row highlight + demographics expand |
| **Patient data auto-population** | < 1 second | Time from "Start Exam" click to modality console receiving DICOM MWL data |
| **WebSocket update latency** | < 5 seconds | Time from status change in RIS to worklist table update |
| **DICOM C-FIND query** | < 3 seconds | Time for MWL server to respond to C-FIND request |

#### 3.1.8 Accessibility Requirements

- **Keyboard Navigation**: Arrow keys to navigate rows, Enter to expand/collapse demographics, Space to select patient, Tab to move between columns
- **Screen Reader**: Announce row count "25 exams in worklist", status changes "Exam status changed to In Progress", priority "STAT priority exam"
- **ARIA Labels**: `role="table"`, `aria-label="DICOM Worklist"`, `aria-sort="ascending"` on sorted columns, `aria-expanded="true/false"` on expandable rows
- **Focus Indicators**: Blue outline on focused row (3px solid `border-blue-500`), visible keyboard focus for all interactive elements
- **Color Contrast**: All status badge text meets WCAG 2.1 AA contrast ratio ≥ 4.5:1 against background

---

### 3.2 EXAM DOCUMENTATION COMPONENT (TECH WORKSHEET)

**Component**: `TechWorksheetForm`

**Purpose**: Web-based or tablet-based form for technologists to document exam details during image acquisition. Pre-populated with patient/exam data from DICOM MWL, supports rapid completion (<2 minutes), auto-saves every 30 seconds to prevent data loss.

**PRD References**:
- REQ-TECH-005: Web-based or tablet-based Tech Worksheet accessible during exam
- REQ-TECH-006: Worksheet pre-populated with patient name, accession number, exam type
- REQ-TECH-007: Contrast documentation fields
- REQ-TECH-008: Patient condition fields
- REQ-TECH-009: Exam timing
- REQ-TECH-010: Image quality assessment
- REQ-TECH-011: Adverse event documentation
- REQ-TECH-012: Auto-save worksheet every 30 seconds
- REQ-TECH-013: Worksheet completion time <2 minutes

#### 3.2.1 Pre-Populated Fields (Read-Only)

| Field Name | Display Label | Data Type | Source | Example Value |
|-----------|---------------|-----------|--------|---------------|
| `patientName` | Patient Name | String | DICOM MWL tag (0010,0010) | "MILLER, SARAH J" |
| `accessionNumber` | Accession Number | String | DICOM MWL tag (0008,0050) | "RIS202604290001" |
| `examType` | Exam Type | String | DICOM MWL Scheduled Procedure Step Description | "MRI LUMBAR SPINE WITHOUT CONTRAST" |
| `mrn` | MRN | String | DICOM MWL tag (0010,0020) | "123456789" |
| `scheduledTime` | Scheduled Time | DateTime | DICOM MWL tags (0040,0002) + (0040,0003) | "2026-04-29 14:00:00" |
| `modality` | Modality | Enum | DICOM MWL tag (0008,0060) | "MR" |

**Layout**: Display at top of form as card with gray background (`bg-gray-50`), non-editable fields with disabled styling

#### 3.2.2 Contrast Tracking Fields

**Section**: Contrast Usage

**Component**: `ContrastTrackingSection`

| Field Name | Display Label | Input Type | Data Type | Options/Format | Validation | Required | Example Value |
|-----------|---------------|-----------|-----------|----------------|------------|----------|---------------|
| `contrastUsed` | Contrast Used | Radio buttons | Boolean | Yes / No | Required | ✓ | "No" |
| `contrastType` | Contrast Type | Dropdown | Enum | "Iodinated", "Gadolinium", "None" | Required if contrastUsed=Yes | Conditional | "Gadolinium" |
| `contrastVolume` | Volume (mL) | Number input | Number | Min: 0, Max: 500, Step: 0.1 | Required if contrastUsed=Yes, must be > 0 | Conditional | "15.0" |
| `lotNumber` | Lot Number | Text input | String | Alphanumeric, max 50 chars | Required if contrastUsed=Yes | Conditional | "G2026042901" |
| `injectionSite` | Injection Site | Dropdown | Enum | "Right AC", "Left AC", "Right Hand", "Left Hand", "PICC", "Port", "Other" | Required if contrastUsed=Yes | Conditional | "Right AC" |
| `administrationRoute` | Administration Route | Dropdown | Enum | "IV", "Oral", "Rectal", "Intrathecal" | Required if contrastUsed=Yes | Conditional | "IV" |

**Conditional Logic**:
- If `contrastUsed = "No"`: Hide all contrast detail fields, show "No contrast used for this exam" message
- If `contrastUsed = "Yes"`: Show all 5 detail fields (contrastType, contrastVolume, lotNumber, injectionSite, administrationRoute), mark as required with red asterisk

**Validation Rules**:
- Volume must be numeric, positive, ≤ 500 mL (max typical dose)
- Lot number format: alphanumeric with optional hyphens/slashes (e.g., "G2026-04-29-01" or "LOT123456")
- All required fields must be completed before "Complete Exam" button enables

**Example from PRD** (lines 385-387):
```
Contrast Used: No (this exam is without contrast)
(If contrast was used, would document: Agent type, Volume, Lot number, Injection site)
```

#### 3.2.3 Patient Condition Fields

**Section**: Patient Condition

**Component**: `PatientConditionSection`

| Field Name | Display Label | Input Type | Data Type | Options/Format | Validation | Required | Example Value |
|-----------|---------------|-----------|-----------|----------------|------------|----------|---------------|
| `cooperationLevel` | Patient Cooperation | Dropdown | Enum | "Excellent", "Good", "Fair", "Poor" | Required | ✓ | "Good" |
| `motionArtifacts` | Motion Artifacts | Dropdown | Enum | "None", "Minimal", "Moderate", "Severe" | Required | ✓ | "None" |
| `claustrophobia` | Claustrophobia | Dropdown | Enum | "None", "Mild", "Moderate", "Severe - Exam Aborted" | Required | ✓ | "None reported" |
| `anxietyLevel` | Anxiety Level | Dropdown | Enum | "None", "Mild", "Moderate", "Severe" | Optional | ✗ | "Mild" |

**PRD Example** (lines 388-391):
```
Patient Cooperation: Good
Motion Artifacts: None
Claustrophobia: None reported
```

**Rationale**: Patient condition impacts image quality and may require repeat scans. Motion artifacts affect diagnostic value.

#### 3.2.4 Exam Timing Fields

**Section**: Exam Timing

**Component**: `ExamTimingSection`

| Field Name | Display Label | Input Type | Data Type | Format | Validation | Auto-Capture | Example Value |
|-----------|---------------|-----------|-----------|--------|------------|--------------|---------------|
| `startTime` | Exam Start Time | DateTime display | DateTime | "HH:MM AM/PM" | Auto-captured from system clock when patient selected from worklist | ✓ Auto-captured | "2:05 PM" |
| `endTime` | Exam End Time | DateTime display | DateTime | "HH:MM AM/PM" | Auto-captured when "Complete Exam" button clicked, or manual override if needed | ✓ Auto-captured (with manual override) | "2:50 PM" |
| `examDuration` | Total Duration | Calculated field | Integer | "X minutes" | Calculated: endTime - startTime | ✓ Calculated | "45 minutes" |

**PRD Reference** (REQ-TECH-009, lines 392-394):
```
Exam Start Time: 2:05 PM (auto-captured when exam selected from worklist)
Exam End Time: 2:50 PM (Mark clicks "Complete Exam")
```

**Interaction**:
- Start time auto-populates when technologist clicks "Start Exam" from DICOM Worklist
- End time auto-populates when "Complete Exam" button clicked
- Manual override available via "Edit Times" button (use case: clock correction, exam interrupted)
- Duration field updates in real-time as exam progresses (e.g., "Elapsed: 32 minutes")

#### 3.2.5 Image Quality Assessment

**Section**: Image Quality

**Component**: `ImageQualitySection`

| Field Name | Display Label | Input Type | Data Type | Options/Format | Validation | Required | Example Value |
|-----------|---------------|-----------|-----------|----------------|------------|----------|---------------|
| `imageQuality` | Image Quality | Radio buttons | Enum | "Diagnostic", "Non-Diagnostic" | Required | ✓ | "Diagnostic" |
| `technicalNotes` | Technical Notes | Textarea | String | Max 500 chars, placeholder: "Standard protocol, all sequences completed" | Optional, but recommended if Non-Diagnostic selected | Conditional | "Standard lumbar protocol, all sequences completed" |
| `nonDiagnosticReason` | Reason (if Non-Diagnostic) | Dropdown | Enum | "Motion Artifact", "Equipment Malfunction", "Patient Intolerance", "Incorrect Protocol", "Other" | Required if imageQuality = "Non-Diagnostic" | Conditional | N/A |

**PRD Example** (lines 395-397):
```
Image Quality: Diagnostic
Technical Notes: "Standard lumbar protocol, all sequences completed"
```

**Conditional Logic**:
- If `imageQuality = "Non-Diagnostic"`: Show `nonDiagnosticReason` dropdown (required), `technicalNotes` becomes required with red border, show warning banner "Non-diagnostic exam may require repeat. Ensure reason is documented."
- If `imageQuality = "Diagnostic"`: Hide `nonDiagnosticReason`, `technicalNotes` optional

#### 3.2.6 Adverse Event Documentation

**Section**: Adverse Reactions

**Component**: `AdverseEventSection`

| Field Name | Display Label | Input Type | Data Type | Options/Format | Validation | Required | Example Value |
|-----------|---------------|-----------|-----------|----------------|------------|----------|---------------|
| `adverseReaction` | Adverse Reaction Occurred | Checkbox | Boolean | Checked / Unchecked | N/A | ✓ (default unchecked) | false |
| `reactionSeverity` | Severity | Checkboxes (multi-select) | Enum[] | "None", "Mild", "Moderate", "Severe" | Required if adverseReaction=true | Conditional | ["Mild"] |
| `symptoms` | Symptoms | Textarea | String | Max 1000 chars, placeholder: "Describe symptoms (e.g., nausea, hives, itching, dyspnea)" | Required if adverseReaction=true | Conditional | "Patient reported mild nausea 5 minutes post-contrast injection" |
| `interventions` | Interventions Taken | Textarea | String | Max 1000 chars, placeholder: "Actions taken (e.g., stopped exam, administered medication, called physician)" | Required if adverseReaction=true | Conditional | "Paused scan, monitored patient for 10 minutes, symptoms resolved, completed exam" |
| `reactionTimestamp` | Reaction Time | DateTime | DateTime | Auto-captured when adverseReaction checkbox checked | Auto-captured | ✓ Auto | "2026-04-29 14:35:00" |

**PRD References**:
- REQ-TECH-011: Adverse event documentation with severity, description, actions taken
- REQ-TECH-023: Immediate alert to radiologist and referring physician if adverse reaction documented (lines 398-400, 996)

**PRD Example** (lines 398-400):
```
Adverse Reaction: None
(If adverse reaction occurred, would trigger immediate alert to radiologist and physician)
```

**Conditional Logic**:
- If `adverseReaction` checkbox **unchecked**: Hide all detail fields, display "No adverse reactions reported" in green text
- If `adverseReaction` checkbox **checked**: 
  - Show all 4 detail fields (reactionSeverity, symptoms, interventions, reactionTimestamp)
  - Display prominent **red alert banner** at top of form: "⚠️ ADVERSE REACTION DOCUMENTED - Radiologist and referring physician will be notified immediately upon submission"
  - Auto-capture timestamp
  - Mark severity, symptoms, interventions as **required** with red asterisks
  - Disable "Complete Exam" button until all required adverse event fields completed

**Validation Rules**:
- Severity: At least one severity level must be selected (None, Mild, Moderate, Severe)
- Symptoms: Min 10 characters, max 1000 characters
- Interventions: Min 10 characters, max 1000 characters
- If Severity = "Severe": Show additional modal confirmation "Severe adverse reaction documented. Radiologist will be paged immediately. Continue?"

**Automated Alert Workflow** (triggered on form submission with adverseReaction=true):
1. POST `/api/exams/{examId}/adverse-event` with event details
2. Backend sends WebSocket push notification to radiologist dashboard (event_type: "adverse_reaction_alert")
3. Backend sends notification to referring physician via HL7 ADT or email
4. Generate facility incident report for compliance (REQ-TECH-024)

#### 3.2.7 Form Actions

**Component**: `TechWorksheetActions`

| Button | Label | Action | Enabled State | API Call |
|--------|-------|--------|---------------|----------|
| **Save Draft** | "Save Draft" | Save form data to RIS database without completing exam | Always enabled | `PATCH /api/exams/{examId}/worksheet` with partial data |
| **Complete Exam** | "Complete Exam" | Finalize worksheet, trigger automated hand-off workflow (PACS verification, radiologist notification) | Enabled only when all required fields completed | `POST /api/exams/{examId}/complete` |
| **Cancel** | "Cancel" | Discard unsaved changes, return to DICOM Worklist | Always enabled | N/A (client-side navigation) |

**"Complete Exam" Button Validation**:
- All required fields must be completed (patientName, accessionNumber, examType, cooperationLevel, motionArtifacts, claustrophobia, imageQuality)
- If contrastUsed=Yes: All contrast fields required (contrastType, volume, lotNumber, injectionSite, administrationRoute)
- If adverseReaction=true: All adverse event fields required (severity, symptoms, interventions)
- If imageQuality=Non-Diagnostic: nonDiagnosticReason required
- If any validation fails: Show inline error messages in red below each field, disable "Complete Exam" button, show summary error banner at top of form listing missing fields

**"Complete Exam" Workflow** (REQ-TECH-014 to REQ-TECH-022, lines 984-992):
1. **Validate worksheet**: All required fields completed
2. **Save to RIS database**: POST worksheet data to `/api/exams/{examId}/worksheet`
3. **Verify PACS storage**: Query PACS via DICOM Storage Commitment "Are images for accession {accessionNumber} available?" (REQ-TECH-015, REQ-TECH-016)
   - If PACS confirms: Proceed to step 4
   - If PACS not ready: Show loading modal "Waiting for images to arrive in PACS...", retry every 10 seconds for up to 5 minutes
   - If PACS timeout: Show error "Images not yet available in PACS. Please verify modality sent images and try again."
4. **Update exam status**: Change status from "In Progress" → "Ready for Reading" (REQ-TECH-017)
5. **Add to Radiologist Worklist**: POST `/api/radiologist/worklist` with exam details (REQ-TECH-018)
6. **Trigger AI Triage** (if enabled): POST exam to AI analysis API for critical finding detection (REQ-TECH-019)
7. **Send notifications**:
   - WebSocket push to radiologist dashboard if critical finding detected (REQ-TECH-020)
   - Update order status tracker for referring physician: "Exam Complete, Awaiting Radiologist Review" (REQ-TECH-021)
8. **Show success message**: Green toast notification "✓ Exam completed successfully. Radiologist notified. Images archived in PACS."
9. **Navigate back to DICOM Worklist**: Auto-navigate after 2 seconds

**Performance SLA**: All automated steps complete within 2 minutes of "Complete Exam" click (REQ-TECH-022)

#### 3.2.8 Auto-Save Functionality

**Feature**: Auto-save form data every 30 seconds to prevent data loss (REQ-TECH-012)

**Implementation**:
- Use `useEffect` hook with 30-second interval timer
- On interval: `PATCH /api/exams/{examId}/worksheet` with current form state (partial data allowed)
- Show subtle feedback: "Draft saved at {time}" in gray text below form actions
- If auto-save fails (network error): Show warning banner "⚠️ Auto-save failed. Please check your connection and manually save."
- Clear interval timer on component unmount or "Complete Exam" success

**Code Pattern**:
```typescript
useEffect(() => {
  const autoSaveInterval = setInterval(() => {
    if (isDirty) {
      apiClient.patch(`/api/exams/${examId}/worksheet`, formData)
        .then(() => setLastSaved(new Date()))
        .catch(err => setAutoSaveError(true));
    }
  }, 30000); // 30 seconds

  return () => clearInterval(autoSaveInterval);
}, [formData, examId]);
```

#### 3.2.9 Interaction Patterns

| User Action | System Response | Validation | Success State |
|-------------|----------------|------------|---------------|
| **Load Tech Worksheet** | Fetch exam data via `GET /api/exams/{examId}`, pre-populate read-only fields (patient name, accession, exam type), set startTime to current timestamp | Exam must exist and status = "In Progress" | Form loads within 1 second, all pre-populated fields display correctly |
| **Toggle "Contrast Used" radio** | If "No": Hide contrast detail fields, clear any entered contrast data. If "Yes": Show 5 contrast fields, mark as required with red asterisks | N/A | Conditional fields appear/disappear with smooth 200ms transition |
| **Enter contrast volume** | Accept numeric input only, show "mL" unit suffix, validate on blur | Must be > 0 and ≤ 500. If invalid: show red border + error "Volume must be between 0.1 and 500 mL" | Valid value accepted, no error message |
| **Check "Adverse Reaction" checkbox** | Show red alert banner, expand adverse event fields, auto-capture reactionTimestamp, mark severity/symptoms/interventions as required | N/A | Alert banner displays, timestamp captured, required indicators (* ) appear |
| **Select "Severe" reaction severity** | Show confirmation modal "Severe adverse reaction documented. Radiologist will be paged immediately. Continue?" with Yes/Cancel buttons | User must confirm to proceed | Modal dismissed on Yes, severity saved, no modal on Cancel (unchecks Severe) |
| **Click "Save Draft"** | POST current form state to `/api/exams/{examId}/worksheet` (partial data allowed), show success toast "✓ Draft saved" | None - partial data allowed | Green toast notification, lastSaved timestamp updates |
| **Click "Complete Exam" (validation fails)** | Highlight missing fields with red borders, show inline error messages, display summary banner at top listing all missing fields, scroll to first error | All required fields must be completed per conditional logic | Button remains disabled, errors clearly visible |
| **Click "Complete Exam" (validation passes)** | Show loading spinner overlay "Completing exam and notifying radiologist...", execute 8-step workflow (see 3.2.7), show success message, navigate to worklist | All required fields completed, PACS storage confirmed | Success toast, navigation to DICOM Worklist, exam status = "Ready for Reading" |
| **Auto-save triggers (30s interval)** | Silent PATCH request to `/api/exams/{examId}/worksheet`, update "Draft saved at {time}" text | Ignore validation errors (partial save allowed) | Timestamp updates, no user interruption |

#### 3.2.10 Validation Rules Summary

| Rule Category | Rule | Error Message | Prevention |
|---------------|------|---------------|------------|
| **Required Fields** | All base fields required: cooperationLevel, motionArtifacts, claustrophobia, imageQuality | "This field is required" (inline below field) | Disable "Complete Exam" until filled |
| **Conditional Required** | If contrastUsed=Yes: contrastType, volume, lotNumber, injectionSite, administrationRoute required | "Contrast details required when contrast used" | Red asterisk, inline error on blur |
| **Conditional Required** | If adverseReaction=true: reactionSeverity, symptoms, interventions required | "Adverse event details required when reaction documented" | Red asterisk, inline error on blur |
| **Conditional Required** | If imageQuality=Non-Diagnostic: nonDiagnosticReason and technicalNotes required | "Reason required for non-diagnostic exam" | Red asterisk, inline error on blur |
| **Numeric Validation** | Contrast volume must be numeric, > 0, ≤ 500 | "Volume must be between 0.1 and 500 mL" | HTML5 number input with min/max attributes, backend validation |
| **Text Length** | Technical notes max 500 chars, symptoms/interventions max 1000 chars | "Maximum {max} characters allowed" (show char counter) | Character counter displays remaining chars, prevent typing beyond limit |
| **Minimum Length** | Symptoms min 10 chars, interventions min 10 chars (if adverse reaction) | "Please provide at least 10 characters of detail" | Real-time character counter, validation on blur |
| **PACS Availability** | Images must be archived in PACS before exam completion | "Images not yet available in PACS. Please wait..." | Show loading modal, retry DICOM Storage Commitment query every 10 seconds, timeout after 5 minutes |

#### 3.2.11 Performance SLAs

| Metric | Target | Measurement |
|--------|--------|-------------|
| **Form load time** | < 1 second | Time from navigation to Tech Worksheet until form fully rendered with pre-populated fields |
| **Auto-save latency** | < 500ms | Time from auto-save trigger to API response |
| **Complete Exam workflow** | < 2 minutes | Time from "Complete Exam" click to radiologist notification (REQ-TECH-022) |
| **PACS verification** | < 1 minute | Time to confirm images stored in PACS via Storage Commitment (REQ-TECH-016) |
| **Worksheet completion time** | < 2 minutes | Average time for technologist to fill out worksheet (REQ-TECH-013) |

#### 3.2.12 Accessibility Requirements

- **Keyboard Navigation**: Tab to move between fields, Enter to submit, Escape to cancel
- **Screen Reader**: Announce field labels, required status "required", validation errors
- **ARIA Labels**: `role="form"`, `aria-label="Tech Worksheet"`, `aria-required="true"` on required fields, `aria-invalid="true"` on fields with errors, `aria-describedby` linking fields to error messages
- **Focus Management**: Focus first error field on validation failure, focus "Complete Exam" button on successful save
- **Color Contrast**: All text meets WCAG 2.1 AA contrast ratio ≥ 4.5:1, error messages in red `text-red-600` on white background
- **Error Announcements**: Screen reader announces "3 errors found. Please correct the following fields: Contrast Type, Volume, Lot Number"

---

### 3.3 SECTION 3 SUMMARY

**Total Components Documented**: 2 major components (DICOM Worklist, Tech Worksheet)

**Total Fields**: 35+ fields across both components

**Key Takeaways for Implementation**:
1. Zero manual patient data entry - 100% DICOM MWL integration
2. Extensive conditional logic based on user selections (contrast usage, adverse reactions, image quality)
3. Real-time updates via WebSocket for worklist changes
4. Auto-save functionality every 30 seconds to prevent data loss
5. Complex validation rules with inline error messages
6. Automated hand-off workflow triggered on exam completion
7. WCAG 2.1 AA accessibility compliance required throughout

---

## SECTION 4: RADIOLOGIST JOURNEY UI REQUIREMENTS

**Source**: PRD lines 449-624 (Journey 4 narrative), lines 1002-1106 (Section 5.4 requirements)

**Overview**: Radiologist workflow involves reviewing prioritized worklist with AI-powered triage, interpreting images using embedded PACS viewer, and creating structured reports using voice-to-text dictation. The UI must support rapid case review (<5 minutes per routine exam), critical case prioritization (reviewed within 15 minutes), and seamless report delivery to EMR (within 5 minutes of signature).

---

### 4.1 SMART WORKLIST COMPONENT (AI-POWERED TRIAGE)

**Component**: `RadiologistWorklistTable`

**Purpose**: Display prioritized list of pending exams for radiologist review. AI Triage Engine analyzes each exam and assigns priority score (1-5) based on clinical urgency, AI-detected critical findings, exam metadata, and patient context. Worklist automatically sorts by priority (highest first) and updates in real-time as new exams arrive.

**PRD References**:
- REQ-RAD-001: Radiologist worklist displays all pending exams
- REQ-RAD-002: AI Triage Engine analyzes exams and assigns priority score (1-5)
- REQ-RAD-003: Worklist sorted by priority score with color coding
- REQ-RAD-004: AI Triage considers exam metadata, AI-detected findings, order priority, patient context
- REQ-RAD-005: Push notification sent to radiologist for Priority 5 cases
- REQ-RAD-006: Worklist updates in real-time as new exams arrive
- REQ-RAD-007: Filter worklist by priority, modality, body part, date range, ordering physician
- REQ-RAD-008: Subspecialty routing (neuro→neuroradiologist, MSK→MSK radiologist)
- REQ-RAD-009: Load balancing across available radiologists

#### 4.1.1 AI Triage Priority Badges

**Priority Scoring Algorithm** (PRD lines 478-491):

**Input Factors**:
1. Exam metadata: Modality, body part, clinical indication, ordering department, patient class (inpatient/outpatient)
2. AI analysis: Computer vision model detected critical findings (ICH, LVO, PE, pneumothorax) with probability scores
3. Order priority: STAT, URGENT, ROUTINE
4. Patient context: Age, inpatient vs outpatient, prior critical findings

**Scoring Logic**:
- STAT order + AI critical finding = **Priority 5** (Critical)
- STAT order without AI finding OR AI finding on routine order = **Priority 4** (Urgent)
- Inpatient OR approaching TAT SLA = **Priority 3** (Routine+)
- Routine outpatient = **Priority 2** (Routine)
- Teaching cases, research = **Priority 1** (Low Priority)

**Priority Badge Specifications**:

| Priority Level | Label | Badge Color | Background | Text Color | Icon | Description | Example Case |
|----------------|-------|-------------|------------|------------|------|-------------|--------------|
| **Priority 5** | Critical | Red | `bg-red-100` | `text-red-800` | ⚠️ Alert triangle | STAT order + AI detected critical finding (ICH, LVO, PE, pneumothorax) | CT HEAD - Suspected stroke (AI detected large vessel occlusion) |
| **Priority 4** | Urgent | Orange | `bg-orange-100` | `text-orange-800` | 🔥 Flame icon | STAT order from ED, or AI critical finding on routine order | CT CHEST - STAT order from ED (suspected PE) |
| **Priority 3** | Routine+ | Yellow | `bg-yellow-100` | `text-yellow-800` | ⏱️ Clock icon | Inpatient exam or approaching TAT SLA | MRI LUMBAR SPINE - Inpatient, ordered yesterday |
| **Priority 2** | Routine | Green | `bg-green-100` | `text-green-800` | ✓ Checkmark icon | Routine outpatient exam | MRI LUMBAR SPINE - Outpatient (Sarah Miller's exam) |
| **Priority 1** | Low Priority | Gray | `bg-gray-100` | `text-gray-800` | 📚 Book icon | Teaching cases, research studies | Teaching case for resident training |

**Badge Component**:
```typescript
interface PriorityBadgeProps {
  priority: 1 | 2 | 3 | 4 | 5;
  label: 'Low Priority' | 'Routine' | 'Routine+' | 'Urgent' | 'Critical';
  className?: string;
}
```

**PRD Example** (lines 461-471):
```
Priority 5 (Critical):
  CT HEAD - Suspected stroke (AI detected large vessel occlusion)
  Moved to top of worklist, red highlight, push notification sent
Priority 4 (Urgent):
  CT CHEST - STAT order from ED (suspected PE)
  X-RAY CHEST - Portable ICU (rule out pneumothorax)
Priority 3 (Routine+):
  MRI LUMBAR SPINE - Inpatient, ordered yesterday
Priority 2 (Routine):
  MRI LUMBAR SPINE - Outpatient (our patient, Sarah Miller's exam)
```

#### 4.1.2 STAT Indicators

**Component**: `StatIndicator`

**Purpose**: Visual indicator for STAT priority exams requiring immediate attention, separate from AI priority score.

**Specifications**:

| Element | Value | Description |
|---------|-------|-------------|
| **Icon** | 🚨 Red flag icon | SVG icon with `fill="currentColor"` |
| **Color** | Red (`text-red-600`) | High contrast against white/light backgrounds |
| **Animation** | Blink animation | CSS `@keyframes blink` with 1.5s infinite loop |
| **Position** | Left of exam row, before priority badge | Fixed position, always visible |
| **Tooltip** | "STAT Priority - Review Immediately" | Appears on hover |

**CSS Animation**:
```css
@keyframes blink {
  0%, 50% { opacity: 1; }
  51%, 100% { opacity: 0.3; }
}
.stat-indicator {
  animation: blink 1.5s infinite;
  color: #dc2626; /* red-600 */
  font-size: 1.25rem; /* 20px */
}
```

**Display Logic**:
- Show STAT indicator if `order.priority === "STAT"` (regardless of AI priority score)
- STAT indicator appears in addition to priority badge (not a replacement)
- Example: An exam can have both STAT indicator (red flag blinking) AND Priority 5 badge (red "Critical")

**PRD Reference** (line 463):
```
Moved to top of worklist, red highlight, push notification sent
```

#### 4.1.3 Worklist Table Columns

| Column Name | Field Name | Data Type | Description | Source | Example Value |
|-------------|-----------|-----------|-------------|--------|---------------|
| **STAT** | `isStatOrder` | Boolean | STAT priority indicator (red flag icon with blink animation) | `orders.priority === "STAT"` | true/false (icon displayed if true) |
| **Priority** | `aiTriagePriority` | Integer (1-5) | AI-assigned priority score with color-coded badge | `reports.ai_triage_priority` calculated by AI Triage Engine | 5 (Critical, red badge) |
| **Patient Name** | `patientName` | String | Patient full name in DICOM format LASTNAME, FIRSTNAME MIDDLEINITIAL | `patients.demographics.name` | "MILLER, SARAH J" |
| **MRN** | `mrn` | String | Medical Record Number | `patients.mrn` | "123456789" |
| **Exam Type** | `examType` | String | Radiology exam description | `orders.exam_type` | "MRI LUMBAR SPINE WITHOUT CONTRAST" |
| **Modality** | `modality` | Enum | Imaging modality type | `schedules.modality` | "MR", "CT", "DX", "US", "MG" |
| **Body Part** | `bodyPart` | String | Anatomical region being imaged | Extracted from `orders.exam_type` | "Lumbar Spine" |
| **Clinical Indication** | `clinicalIndication` | String (truncated) | Reason for exam, displayed as first 50 chars + "..." if longer | `orders.clinical_indication` | "Low back pain with radiculopathy..." |
| **Ordering Physician** | `orderingPhysician` | String | Referring physician name | `providers.name` via `orders.referring_physician_id` | "Dr. Robert Johnson" |
| **Patient Class** | `patientClass` | Enum | Inpatient vs Outpatient | `orders.patient_class` | "Inpatient", "Outpatient" |
| **Exam Date/Time** | `examDateTime` | DateTime | When exam was completed | `exams.completed_at` | "2026-04-29 14:50:00" |
| **Time in Queue** | `timeInQueue` | Duration (calculated) | How long exam has been waiting for radiologist review | Calculated: `now() - exams.completed_at` | "25 minutes" |
| **Accession Number** | `accessionNumber` | String | Unique exam identifier | `schedules.accession_number` | "RIS202604290001" |

**Row Highlighting**:
- Priority 5 exams: Row background `bg-red-50` (light red tint)
- Priority 4 exams: Row background `bg-orange-50` (light orange tint)
- Priority 3 exams: Row background `bg-yellow-50` (light yellow tint)
- Priority 2 exams: Row background `bg-white` (default)
- Priority 1 exams: Row background `bg-gray-50` (subtle gray tint)

#### 4.1.4 Sorting Options

**Component**: `WorklistSortControls`

**Default Sort**: Priority (descending, highest priority first), then Time in Queue (ascending, oldest first)

**Available Sort Columns**:

| Sort Option | Field | Order | Description |
|-------------|-------|-------|-------------|
| **Priority** | `aiTriagePriority` | Descending (5→1) | Sort by AI-assigned priority score (default) |
| **Time** | `timeInQueue` | Ascending (oldest→newest) | Sort by how long exam has been waiting |
| **Modality** | `modality` | Alphabetical (A→Z) | Group exams by modality type (CT, MR, US, DX, MG) |
| **Body Part** | `bodyPart` | Alphabetical (A→Z) | Group exams by anatomical region |
| **Ordering Physician** | `orderingPhysician` | Alphabetical (A→Z) | Group exams by referring physician |
| **Exam Date/Time** | `examDateTime` | Descending (newest→oldest) | Sort by when exam was completed |

**Interaction**:
- Click column header to toggle sort direction (ascending ↔ descending)
- Active sort column displays arrow icon (↑ ascending, ↓ descending)
- Multi-column sort: Hold Shift + click to add secondary sort (e.g., Priority primary, Time in Queue secondary)
- Sort state persists in URL query params: `?sort=priority:desc,time:asc`

**PRD Reference** (REQ-RAD-007, line 1012):
```
Filter worklist by: Priority, Modality, Body part, Date range, Ordering physician
```

#### 4.1.5 Filter Controls

**Component**: `WorklistFilterPanel`

**Layout**: Horizontal filter bar above worklist table with 5 filter dropdowns + "Clear All" button

**Filter Options**:

| Filter Name | Field | Options | Multi-Select | Default |
|-------------|-------|---------|--------------|---------|
| **Priority** | `aiTriagePriority` | "All", "Critical (5)", "Urgent (4)", "Routine+ (3)", "Routine (2)", "Low (1)" | Yes | "All" |
| **Modality** | `modality` | "All", "CT", "MR", "DX" (X-Ray), "US" (Ultrasound), "MG" (Mammography) | Yes | "All" |
| **Body Part** | `bodyPart` | "All", "Head", "Chest", "Abdomen", "Pelvis", "Spine", "Extremities" | Yes | "All" |
| **Date Range** | `examDateTime` | "Today", "Last 24 Hours", "Last 7 Days", "Custom Range" | No | "Today" |
| **Ordering Physician** | `orderingPhysician` | Dynamic list from `providers` table, searchable dropdown | Yes | "All" |

**Interaction Patterns**:
- Select filter option → Worklist immediately updates (client-side filtering if <500 exams, server-side if >500)
- Active filters display count: "Showing 12 of 87 exams (5 filters active)"
- "Clear All" button removes all filters, resets to default view
- Filter state persists in URL query params: `?priority=5,4&modality=CT,MR&date=today`

**PRD Reference** (REQ-RAD-007, line 1012):
```
Filter worklist by: Priority, Modality, Body part, Date range, Ordering physician
```

#### 4.1.6 Real-Time Updates via WebSocket

**Event**: `worklist_update`

**Trigger**: Technologist completes exam, AI Triage Engine assigns priority, new exam added to worklist

**WebSocket Endpoint**: `ws://localhost:4100/notifications?role=radiologist&userId={radiologistId}`

**Payload**:
```typescript
interface WorklistUpdateEvent {
  event_type: 'worklist_update';
  exam_id: string;
  accession_number: string;
  priority: 1 | 2 | 3 | 4 | 5;
  patient_name: string;
  exam_type: string;
  modality: 'CT' | 'MR' | 'DX' | 'US' | 'MG';
  body_part: string;
  ordering_physician: string;
  completed_at: string; // ISO 8601
  ai_detected_findings?: string[]; // e.g., ["Large vessel occlusion", "ICH"]
}
```

**Client Handling**:
- On message received: Insert new exam row at appropriate position based on priority sort
- If Priority 5: Show browser notification + play audio alert chime (if permission granted)
- Highlight new exam row with yellow border for 5 seconds, then fade to normal
- Update worklist count badge: "25 pending exams" → "26 pending exams"
- Auto-reconnect on disconnect with exponential backoff (1s, 2s, 4s, 8s, max 30s)

**Push Notification for Critical Cases** (REQ-RAD-005, line 1010):
- Priority 5 cases trigger browser push notification: "🚨 STAT Case: CT HEAD - Suspected stroke (AI detected large vessel occlusion)"
- Notification actions: "Review Now" (opens 3-pane reporting interface), "Dismiss"
- Audio alert: Play chime sound (user preference, default ON)

**PRD Reference** (REQ-RAD-006, lines 1011, 422-423):
```
Worklist updates in real-time as new exams arrive
If critical finding detected: Push notification sent to radiologist ("STAT case: Suspected disc herniation with nerve compression")
```

#### 4.1.7 Subspecialty Routing

**Feature**: Automatically assign exams to subspecialty-trained radiologists based on exam type and body part

**Routing Rules** (REQ-RAD-008, line 1013):

| Exam Type Pattern | Subspecialty | Assigned To |
|-------------------|--------------|-------------|
| `exam_type LIKE '%HEAD%' OR '%BRAIN%' OR '%NEURO%'` | Neuroradiology | Radiologists with `subspecialty = 'NEURO'` |
| `exam_type LIKE '%SPINE%' OR '%JOINT%' OR '%BONE%'` | Musculoskeletal (MSK) | Radiologists with `subspecialty = 'MSK'` |
| `exam_type LIKE '%CHEST%' OR '%CARDIAC%' OR '%THORACIC%'` | Cardiothoracic | Radiologists with `subspecialty = 'CARDIOTHORACIC'` |
| `exam_type LIKE '%ABDOMEN%' OR '%PELVIS%' OR '%GI%'` | Abdominal Imaging | Radiologists with `subspecialty = 'ABDOMINAL'` |
| `exam_type LIKE '%BREAST%' OR '%MAMMO%'` | Breast Imaging | Radiologists with `subspecialty = 'BREAST'` |
| No match | General Radiology | Radiologists with `subspecialty = 'GENERAL'` or `NULL` |

**Implementation**:
- Backend logic in `/api/radiologist/worklist` endpoint filters exams by subspecialty
- Radiologist profile contains `subspecialty` field (enum: NEURO, MSK, CARDIOTHORACIC, ABDOMINAL, BREAST, GENERAL)
- On login, radiologist sees only exams matching their subspecialty (or all exams if GENERAL)
- Override: Practice manager can manually reassign exam to different radiologist via admin portal

#### 4.1.8 Load Balancing

**Feature**: Distribute exams evenly across available radiologists to prevent bottlenecks (REQ-RAD-009, line 1014)

**Algorithm**:
1. Query all radiologists with `status = 'AVAILABLE'` and matching subspecialty
2. Calculate current workload for each: `COUNT(*) FROM reports WHERE radiologist_id = ? AND status = 'DRAFT'`
3. Assign new exam to radiologist with **lowest current workload**
4. If tie, assign to radiologist who **hasn't read any exams in last 30 minutes** (prioritize idle radiologists)
5. If all radiologists have equal workload, assign round-robin

**Workload Display** (for radiologist self-awareness):
- Show badge at top of worklist: "Your Queue: 12 pending exams"
- Color-coded: Green (<10), Yellow (10-20), Red (>20)

#### 4.1.9 Interaction Patterns

| User Action | System Response | API Call | Success Criteria |
|-------------|----------------|----------|------------------|
| **Worklist Page Load** | Fetch pending exams for current radiologist, apply default sort (Priority desc, Time asc), render table | `GET /api/radiologist/worklist?radiologistId={id}&subspecialty={subspecialty}` | Worklist displays within 2 seconds, sorted by priority |
| **Click on Exam Row** | Open 3-pane Reporting Interface in new tab/window, pass examId and accessionNumber via URL params | Navigate to `/reporting?examId={examId}` | 3-pane interface loads within 2 seconds, PACS viewer displays images |
| **Apply Priority Filter** | Filter table to show only selected priority levels, update count badge | Client-side filtering (if <500 exams), server-side `GET /api/radiologist/worklist?priority=5,4` (if >500 exams) | Filtered worklist displays instantly, count updates |
| **Apply Date Range Filter** | Filter table to show exams completed within selected date range | Client-side or server-side filtering based on worklist size | Filtered worklist displays, oldest exams within range shown first |
| **Sort by Column** | Reorder rows by clicked column, toggle sort direction (asc/desc) | Client-side sorting | Rows reorder instantly, arrow icon indicates sort direction |
| **Receive WebSocket Update (Priority 5)** | Insert new exam row at top of table, show browser push notification "🚨 STAT Case: {exam_type}", play audio alert, highlight row with yellow border for 5 seconds | WebSocket message received on `ws://localhost:4100/notifications` | New row appears at top, notification displays, audio plays (if enabled) |
| **Receive WebSocket Update (Priority <5)** | Insert new exam row at appropriate position based on priority sort, highlight row with yellow border for 3 seconds | WebSocket message | New row appears in correct position, subtle highlight |
| **Clear All Filters** | Remove all active filters, reset to default view (all exams, sorted by priority) | Clear client-side filter state | Full worklist displays, count badge updates to total |

#### 4.1.10 Performance SLAs

| Metric | Target | Measurement |
|--------|--------|-------------|
| **Worklist load time** | < 2 seconds | Time from page load to table fully rendered with all exam rows |
| **WebSocket update latency** | < 5 seconds | Time from exam completion in RIS to worklist table update on radiologist screen |
| **Push notification delivery** | < 10 seconds | Time from AI Triage assigns Priority 5 to browser notification displayed (REQ-RAD-005) |
| **Critical case review SLA** | < 15 minutes | Time from exam completion to radiologist begins review (Priority 5 cases, lines 617-618) |
| **Filter/sort response** | < 100ms | Time from user action (filter select, column sort) to table update |
| **Row click navigation** | < 2 seconds | Time from row click to 3-pane Reporting Interface fully loaded |

#### 4.1.11 Accessibility Requirements

- **Keyboard Navigation**: Arrow keys to navigate rows, Enter to open selected exam, Tab to move between filters/sort controls
- **Screen Reader**: Announce worklist count "87 pending exams", priority changes "Priority 5 Critical exam added to worklist", exam details on row focus
- **ARIA Labels**: `role="table"`, `aria-label="Radiologist Worklist"`, `aria-sort="descending"` on sorted columns, `aria-live="polite"` on count badge for filter updates, `aria-live="assertive"` for critical case notifications
- **Focus Management**: Focus first exam row on page load, focus newly added Priority 5 row on WebSocket update (if not actively reading another exam)
- **Color Contrast**: All priority badge text meets WCAG 2.1 AA contrast ratio ≥ 4.5:1 against background, STAT indicator red meets contrast requirements

---

### 4.2 3-PANE REPORTING INTERFACE

**Component**: `ReportingInterface`

**Purpose**: Single integrated workspace for radiologist to review clinical context, interpret DICOM images, and create structured reports with voice-to-text dictation. Layout consists of 3 vertical panes (left: clinical context, center: PACS viewer, right: structured reporting form) enabling radiologists to work without context switching between systems.

**PRD References**:
- REQ-RAD-010 to REQ-RAD-017: Left Pane - Clinical Context
- REQ-RAD-018 to REQ-RAD-026: Middle Pane - PACS Viewer
- REQ-RAD-027 to REQ-RAD-034: Right Pane - Structured Reporting
- REQ-RAD-035 to REQ-RAD-044: Voice-to-Text Integration
- REQ-RAD-045 to REQ-RAD-051: Digital Signature and Report Finalization

**Layout**: 3-column grid with fixed widths
- Left Pane: 25% width (300px min-width)
- Center Pane: 50% width (600px min-width) - PACS viewer needs most screen real estate
- Right Pane: 25% width (300px min-width)
- All panes have vertical scroll, center pane has pan/zoom controls for images

---

#### 4.2.1 LEFT PANE: CLINICAL CONTEXT

**Component**: `ClinicalContextPanel`

**Purpose**: Display patient demographics, clinical indication, ordering physician details, patient history from EMR, and prior imaging studies to provide radiologist with complete clinical context for interpretation.

**PRD References**: REQ-RAD-010 to REQ-RAD-017 (lines 1018-1027)

##### 4.2.1.1 Patient Demographics Section

**Component**: `PatientDemographicsCard`

| Field Name | Display Label | Data Type | Source | Example Value | Format |
|-----------|---------------|-----------|--------|---------------|--------|
| `patientName` | Patient Name | String | `patients.demographics.name` | "Sarah Miller" | FIRSTNAME LASTNAME (display format, not DICOM format) |
| `age` | Age | Integer | Calculated from `patients.demographics.dob` | "42 years" | "{age} years" |
| `sex` | Sex | Enum | `patients.demographics.sex` | "Female" | "Male" / "Female" / "Other" |
| `mrn` | MRN | String | `patients.mrn` | "123456789" | Display as-is |

**Layout**: Card with light gray background (`bg-gray-50`), fields displayed in 2x2 grid
- Row 1: Patient Name (full width, bold font)
- Row 2: Age (left), Sex (right)
- Row 3: MRN (full width, monospace font)

**PRD Example** (lines 499):
```
Patient Demographics: Sarah Miller, 42F, MRN 123456789
```

##### 4.2.1.2 Clinical Indication Section

**Component**: `ClinicalIndicationCard`

| Field Name | Display Label | Data Type | Source | Example Value |
|-----------|---------------|-----------|--------|---------------|
| `clinicalIndication` | Clinical Indication | String (textarea) | `orders.clinical_indication` | "Low back pain with radiculopathy, duration 8 weeks" |
| `orderingPhysician` | Ordering Physician | String | `providers.name` via `orders.referring_physician_id` | "Dr. Robert Johnson, Primary Care" |

**Layout**: Card below demographics, full-width textarea for clinical indication (non-editable, display-only), ordering physician below with icon

**PRD Example** (lines 500-501):
```
Clinical Indication: "Low back pain with radiculopathy, duration 8 weeks"
Ordering Physician: Dr. Robert Johnson, Primary Care
```

##### 4.2.1.3 Relevant Patient History Section

**Component**: `PatientHistoryCard`

**Purpose**: Display relevant patient history pulled from EMR via HL7 ADT or FHIR API (REQ-RAD-013, line 1023)

| Field Name | Display Label | Data Type | Source | Example Value |
|-----------|---------------|-----------|--------|---------------|
| `chiefComplaint` | Chief Complaint | String | EMR via HL7 ADT or FHIR `/Patient/{id}/Condition` | "Lower back pain radiating to left leg" |
| `physicalExam` | Physical Exam | String | EMR via FHIR `/Observation` | "Positive straight leg raise on left" |
| `medications` | Medications | String (comma-separated) | EMR via FHIR `/MedicationRequest` | "Ibuprofen 800mg TID" |
| `allergies` | Allergies | String (comma-separated) | EMR via FHIR `/AllergyIntolerance` | "No known drug allergies" |
| `labResults` | Lab Results (optional) | String | EMR via FHIR `/Observation` (lab category) | "ESR 15 (normal)" |

**Layout**: Expandable accordion sections (collapsed by default to save space)
- Click section header to expand/collapse
- Each section displays list of items with dates
- If EMR integration not available, show message "EMR data not available"

**PRD Example** (lines 502-511):
```
Relevant History: (pulled from EMR via HL7 ADT or FHIR API)
  Chief Complaint: Lower back pain radiating to left leg
  Physical Exam: Positive straight leg raise on left
  Medications: Ibuprofen 800mg TID
  Allergies: No known drug allergies
Lab Results: (optional, if integrated)
  Recent labs: ESR 15 (normal)
```

**API Integration**:
- `GET /api/emr/patient/{mrn}/history` returns consolidated patient history
- Backend calls EMR FHIR endpoints: `/Patient/{id}/Condition`, `/Observation`, `/MedicationRequest`, `/AllergyIntolerance`
- Fallback: If EMR integration not configured, fetch from RIS `patients.demographics` (limited data)

##### 4.2.1.4 Prior Imaging Studies Section

**Component**: `PriorStudiesCard`

**Purpose**: Query PACS for prior imaging studies via DICOM C-FIND and display list for comparison (REQ-RAD-014 to REQ-RAD-017, lines 1024-1027)

| Field Name | Display Label | Data Type | Source | Example Value |
|-----------|---------------|-----------|--------|---------------|
| `priorStudies` | Prior Studies | Array of objects | PACS via DICOM C-FIND query on MRN | See table below |

**Prior Study Object Structure**:
```typescript
interface PriorStudy {
  studyDate: string; // Date in YYYY-MM-DD format
  modality: string; // CT, MR, DX, US, MG
  examDescription: string; // e.g., "X-RAY LUMBAR SPINE"
  studyInstanceUid: string; // DICOM Study Instance UID
  reportText?: string; // Report text if available (from RIS reports table)
  radiologistName?: string; // Radiologist who read the prior study
}
```

**Display Format**:
- List of prior studies, sorted by date (most recent first)
- Each list item shows: `{studyDate} - {modality} - {examDescription}`
- Click on study to view images in PACS viewer (REQ-RAD-016)
- Hover to see report preview tooltip (first 100 chars of report text)

**Example List Item**:
```
📅 2025-10-15 - DX - X-RAY LUMBAR SPINE
   Finding: "Mild degenerative changes"
   Read by: Dr. Singh
   [View Images] [View Report]
```

**Interaction Patterns**:
- **Load Prior Studies**: On 3-pane interface load, query PACS via `GET /api/pacs/studies?mrn={mrn}` (backend calls DICOM C-FIND)
- **View Prior Study Images**: Click "View Images" button → Load prior study images in center pane PACS viewer (REQ-RAD-016)
- **Side-by-Side Comparison**: Click "Compare" button → Split center pane into 2 viewers (current study left, prior study right) with synchronized scrolling (REQ-RAD-017, REQ-RAD-025)
- **View Prior Report**: Click "View Report" button → Open modal with full report text, date, and radiologist signature

**PRD Example** (lines 507-509):
```
Prior Imaging: (query to PACS via DICOM C-FIND)
  X-RAY LUMBAR SPINE - 6 months ago: "Mild degenerative changes"
  Link to prior study (click to view comparison images)
```

**Performance**: Prior studies query should complete within 3 seconds (DICOM C-FIND can be slow for large PACS archives)

##### 4.2.1.5 Comparison Selector

**Component**: `ComparisonSelector`

**Purpose**: Dropdown to select which prior study to compare with current study (REQ-RAD-017)

| Field Name | Display Label | Input Type | Data Type | Options |
|-----------|---------------|-----------|-----------|---------|
| `selectedPriorStudy` | Compare With | Dropdown | String (Study Instance UID) | List of prior studies (same format as Prior Studies list) |

**Interaction**:
- Dropdown populated with prior studies from PACS query
- On selection: Load selected prior study in side-by-side viewer
- "None" option to return to single viewer mode

**PRD Reference** (line 527):
```
Prior Comparison: Side-by-side view: Current study vs. 6-month-old X-ray
```

---

#### 4.2.2 CENTER PANE: PACS VIEWER

**Component**: `PacsViewerEmbed`

**Purpose**: Embedded PACS viewer displaying DICOM images for current exam with standard radiology viewing tools (window/level, zoom, measurements, annotations)

**PRD References**: REQ-RAD-018 to REQ-RAD-026 (lines 1029-1039)

##### 4.2.2.1 Embed Integration

**Integration Method**: Embedded PACS viewer via DICOM Web WADO-RS or iFrame (REQ-RAD-018, line 1031)

**Option 1: DICOM Web WADO-RS (Preferred)**
- Modern standard for web-based DICOM viewing
- Use DICOM Web client library (e.g., Cornerstone.js, OHIF Viewer)
- URL pattern: `https://pacs.example.com/dicomweb/studies/{studyInstanceUid}/series/{seriesInstanceUid}/instances/{sopInstanceUid}/frames/1`
- Fetch images via WADO-RS, render in HTML5 canvas using Cornerstone.js

**Option 2: iFrame Embed (Alternative)**
- Legacy PACS systems may provide web viewer via iFrame
- URL pattern: `https://pacs.example.com/viewer?studyUid={studyInstanceUid}&accession={accessionNumber}`
- Embed dimensions: Full height of center pane, width 100%
- Allow fullscreen: `<iframe allow="fullscreen">`

**PRD Reference** (lines 515, 1031):
```
Embedded PACS Viewer (via DICOM Web WADO-RS or iFrame integration)
```

##### 4.2.2.2 PACS Viewer Specifications

| Specification | Value | Description |
|---------------|-------|-------------|
| **URL Pattern** | `https://pacs.example.com/dicomweb/studies/{studyInstanceUid}` or `https://pacs.example.com/viewer?studyUid={studyInstanceUid}` | PACS viewer URL with study UID parameter |
| **Embed Dimensions** | Width: 100% of center pane, Height: 100vh - header height | Full vertical height, responsive width |
| **Allow Fullscreen** | Yes | `<iframe allow="fullscreen">` attribute |
| **Sandbox Attributes** | `allow-same-origin allow-scripts allow-forms` | Security: Allow scripts for viewer controls, same-origin for API calls |
| **Loading State** | Show spinner overlay "Loading PACS images..." | Display while PACS viewer initializes |
| **Error Handling** | Show error message "Unable to load PACS viewer. Please contact IT support." | If PACS unavailable or study not found |

**Example iFrame Component**:
```typescript
interface PacsViewerProps {
  studyInstanceUid: string;
  accessionNumber: string;
  pacsBaseUrl: string; // e.g., "https://pacs.example.com"
}

const PacsViewer: React.FC<PacsViewerProps> = ({ studyInstanceUid, accessionNumber, pacsBaseUrl }) => {
  const viewerUrl = `${pacsBaseUrl}/viewer?studyUid=${studyInstanceUid}&accession=${accessionNumber}`;
  
  return (
    <iframe
      src={viewerUrl}
      width="100%"
      height="100%"
      allow="fullscreen"
      sandbox="allow-same-origin allow-scripts allow-forms"
      title="PACS Viewer"
    />
  );
};
```

##### 4.2.2.3 DICOM Viewer Controls

**Available Tools** (REQ-RAD-020 to REQ-RAD-026, lines 1033-1039):

| Tool Category | Tools | Keyboard Shortcut | Description |
|---------------|-------|-------------------|-------------|
| **Window/Level** | Adjust brightness/contrast | W (window), L (level) | Optimize image contrast for different tissue types (bone, soft tissue, lung) |
| **Navigation** | Zoom, Pan, Rotate, Flip | Z (zoom), P (pan), R (rotate), F (flip) | Navigate large images, correct orientation |
| **Measurements** | Linear distance, Angle, Area, Volume | M (measure) | Quantify lesion size, angles, volumes (REQ-RAD-021) |
| **Annotations** | Arrow, Circle, Text label | A (annotate) | Mark findings, add notes to images (REQ-RAD-022) |
| **Advanced** | Multi-planar reconstruction (MPR), Cine mode | MPR (for CT/MRI), C (cine) | MPR for CT/MRI cross-sections (REQ-RAD-023), Cine for multi-phase studies (REQ-RAD-024) |
| **Comparison** | Side-by-side viewer, Synchronized scrolling | S (side-by-side) | Compare current with prior study (REQ-RAD-017, REQ-RAD-025) |
| **Export** | Key image capture, Export to clipboard | K (key image) | Capture important images for report (REQ-RAD-026) |

**PRD Example** (lines 519-527):
```
Viewer Tools:
  Window/Level adjustment
  Zoom, pan, rotate
  Measurements (measure disc herniation size)
  Annotations (arrow pointing to herniation)
  Multi-planar reconstruction (MPR)
Prior Comparison:
  Side-by-side view: Current study vs. 6-month-old X-ray
  Synchronized scrolling
```

**Toolbar Layout**: Horizontal toolbar at top of PACS viewer with icon buttons for each tool
- Group related tools: Navigation (zoom/pan/rotate/flip), Measurements (distance/angle/area/volume), Annotations (arrow/circle/text)
- Active tool highlighted with blue border
- Tooltips on hover showing tool name and keyboard shortcut

##### 4.2.2.4 Image Display

**Component**: `DicomImageCanvas`

**Image Loading** (REQ-RAD-019, line 1032):
- Display all series and instances for current exam
- Load images progressively: Show thumbnails first, load full-resolution on click
- Series selector: Dropdown or thumbnail strip showing all series (e.g., "Sagittal T1", "Sagittal T2", "Axial T2")
- Instance navigation: Scroll through slices using mouse wheel or slider

**PRD Example** (lines 516-518):
```
Displays MRI Lumbar Spine images:
  Sagittal T1, T2, STIR sequences
  Axial T2 sequences through disc levels
```

**Performance**:
- Initial image load: <3 seconds for first series
- Series switching: <1 second
- Smooth scrolling through slices (60 FPS)

---

#### 4.2.3 RIGHT PANE: STRUCTURED REPORTING WITH VOICE-TO-TEXT

**Component**: `StructuredReportingPanel`

**Purpose**: Structured report editor with pre-populated template sections, voice-to-text dictation, and manual text entry for creating radiology reports

**PRD References**:
- REQ-RAD-027 to REQ-RAD-034: Structured Reporting (lines 1041-1050)
- REQ-RAD-035 to REQ-RAD-044: Voice-to-Text Integration (lines 1052-1063)
- REQ-RAD-045 to REQ-RAD-051: Digital Signature (lines 1065-1073)

##### 4.2.3.1 Report Template Selection

**Component**: `ReportTemplateSelector`

| Field Name | Display Label | Input Type | Data Type | Options |
|-----------|---------------|-----------|-----------|---------|
| `templateId` | Report Template | Dropdown | String (UUID) | List of 100+ templates organized by body part and modality (REQ-RAD-028) |

**Template Library** (REQ-RAD-028, line 1044):
- 100+ radiology report templates
- Organized by body part (Head, Chest, Abdomen, Pelvis, Spine, Extremities) and modality (CT, MR, DX, US, MG)
- Auto-selected based on exam type (REQ-RAD-027, line 1043)
- Example templates: "MRI Lumbar Spine", "CT Head Without Contrast", "Chest X-Ray PA/Lateral", "Mammography Screening"

**Auto-Selection Logic**:
- Match `orders.exam_type` to template name using fuzzy matching
- Example: `orders.exam_type = "MRI LUMBAR SPINE WITHOUT CONTRAST"` → Select template `"MRI Lumbar Spine"`
- If no match found, default to "Generic Radiology Report" template

**PRD Example** (line 531):
```
Report Template: "MRI Lumbar Spine" selected automatically
```

##### 4.2.3.2 Pre-Populated Report Sections

**Component**: `ReportSectionsForm`

**Standard Report Structure** (REQ-RAD-029, line 1045):

| Section Name | Field Name | Input Type | Data Type | Pre-Populated Content | Editable | Required |
|--------------|-----------|-----------|-----------|----------------------|----------|----------|
| **HISTORY** | `history` | Textarea | String | Clinical indication from order | ✓ Yes | ✓ Required |
| **TECHNIQUE** | `technique` | Textarea | String | Exam type + modality + contrast usage from order/exam data | ✓ Yes | ✓ Required |
| **COMPARISON** | `comparison` | Textarea | String | Auto-populated from prior report (REQ-RAD-032) | ✓ Yes | ✗ Optional |
| **FINDINGS** | `findings` | Textarea | String | Empty (radiologist dictates/types) | ✓ Yes | ✓ Required |
| **IMPRESSION** | `impression` | Textarea | String | Empty (radiologist dictates/types) | ✓ Yes | ✓ Required |

**Pre-Population Examples**:

**HISTORY Section** (line 536):
- Pre-populated from `orders.clinical_indication`
- Example: "Forty-two-year-old female with low back pain and left lower extremity radiculopathy."

**TECHNIQUE Section** (line 538):
- Pre-populated from `orders.exam_type` + `exams.contrast_used`
- Example: "MRI lumbar spine without contrast. Sagittal T1, T2, and STIR, and axial T2 sequences."

**COMPARISON Section** (REQ-RAD-032, line 1048):
- Query prior report from RIS: `GET /api/reports?mrn={mrn}&modality={modality}&limit=1&sort=signedAt:desc`
- Extract prior findings and auto-populate comparison
- Example: "Comparison is made to X-RAY LUMBAR SPINE from 6 months ago which showed mild degenerative changes."

**PRD Example** (lines 532, 536-548):
```
Pre-populated sections: HISTORY, TECHNIQUE, COMPARISON, FINDINGS, IMPRESSION

Voice Input: "History: Forty-two-year-old female with low back pain and left lower extremity radiculopathy.

Technique: MRI lumbar spine without contrast. Sagittal T1, T2, and STIR, and axial T2 sequences.

Findings: The vertebral bodies are normal in height and alignment. There is normal bone marrow signal.

At L4-L5, there is a large left paracentral disc herniation measuring 8 millimeters, causing moderate left lateral recess stenosis and impingement of the left L5 nerve root.

Impression: Large left paracentral disc herniation at L4-L5 with left L5 nerve root impingement, correlates with clinical symptoms."
```

##### 4.2.3.3 Voice-to-Text Integration

**Component**: `VoiceDictationControls`

**Purpose**: Real-time speech-to-text transcription for hands-free report dictation (REQ-RAD-035 to REQ-RAD-044, lines 1052-1063)

**Voice Recognition Service** (REQ-RAD-035, line 1054):
- **Options**: AWS Transcribe Medical, Azure Speech, or Nuance Dragon Medical
- **Recommendation**: AWS Transcribe Medical for cloud deployment (99%+ medical terminology accuracy, <500ms latency)
- **Alternative**: Azure Speech Service with medical vocabulary model
- **Legacy**: Nuance Dragon Medical (desktop application, requires local installation)

**Activation Methods** (REQ-RAD-036, line 1055):

| Method | Input Device | User Action | Use Case |
|--------|-------------|-------------|----------|
| **Foot Pedal** | USB foot pedal | Press pedal to activate, release to pause | Hands-free dictation while viewing images |
| **Microphone Button** | UI button (toggle) | Click to activate, click again to pause | Desktop dictation without foot pedal |
| **Voice Command** | Always-listening mode | Say "Start dictation" to activate, "Stop dictation" to pause | Fully hands-free (requires voice activation permission) |

**Microphone Button Component**:

| Element | Value | Description |
|---------|-------|-------------|
| **Button Icon** | 🎤 Microphone icon | Red when recording, gray when idle |
| **Button Label** | "Start Dictation" (idle) / "Recording..." (active) | Toggle label based on state |
| **Button Color** | Red background when active (`bg-red-600`), gray when idle (`bg-gray-300`) | Visual feedback |
| **Animation** | Pulsing red circle when recording | CSS animation to indicate active recording |
| **Keyboard Shortcut** | Ctrl+D (Windows/Linux), Cmd+D (Mac) | Quick toggle without mouse |

**CSS Animation**:
```css
@keyframes pulse {
  0%, 100% { opacity: 1; transform: scale(1); }
  50% { opacity: 0.7; transform: scale(1.05); }
}
.recording-active {
  animation: pulse 1.5s ease-in-out infinite;
}
```

**Real-Time Transcription Display** (REQ-RAD-037, line 1056):
- Text appears in report section as radiologist speaks
- Streaming transcription: Words appear incrementally (not after sentence completion)
- Latency target: <500ms from speech to text display (REQ-RAD-044, line 1063)

**Medical Terminology Accuracy** (REQ-RAD-038, line 1057):
- Target: >99% accuracy for medical terms
- Custom vocabulary: Anatomical terms (L4-L5, paracentral, vertebral), procedure names (MRI, CT, X-ray), measurements (millimeters, centimeters)
- If accuracy <99%, allow manual correction mode (REQ-RAD-046, line 1068)

**Section Detection** (REQ-RAD-039, line 1058):
- Voice command triggers section creation
- "History:" → Creates **HISTORY** section header
- "Technique:" → Creates **TECHNIQUE** section header
- "Findings:" → Creates **FINDINGS** section header
- "Impression:" → Creates **IMPRESSION** section header
- Implementation: Regex pattern matching on transcribed text to detect section keywords

**PRD Example** (lines 558-562):
```
Section Detection:
  "History:" → Creates HISTORY section
  "Technique:" → Creates TECHNIQUE section
  "Findings:" → Creates FINDINGS section
  "Impression:" → Creates IMPRESSION section
```

**Auto-Formatting** (REQ-RAD-040, line 1059):
- Number formatting: "five point two centimeters" → "5.2 cm"
- Anatomical levels preserved: "L4-L5" → "L4-L5" (not "L 4 dash L 5")
- Measurements: "eight millimeters" → "8 mm"

**PRD Example** (lines 554-557):
```
Medical terminology accurately captured:
  "forty-two-year-old" → "42-year-old"
  "eight millimeters" → "8 mm"
  "L4-L5" → "L4-L5" (anatomical level preserved)
```

**Voice Commands** (REQ-RAD-041, line 1060):

| Voice Command | Action | Example Usage |
|---------------|--------|---------------|
| "New paragraph" | Insert line break | Separate findings into distinct paragraphs |
| "Delete last sentence" | Remove previous sentence | Correct mistakes immediately |
| "Insert normal \[exam type\] template" | Insert macro text | "Insert normal chest X-ray" → "Normal chest X-ray. No acute cardiopulmonary abnormality." |
| "Insert measurement" | Pull value from PACS measurement tool | "Disc herniation measures [insert measurement]" → "Disc herniation measures 8 mm" (from PACS tool) |

**Measurement Insertion** (REQ-RAD-042, line 1061):
- Radiologist performs measurement in PACS viewer (center pane)
- Measurement value saved in PACS viewer state (e.g., `measurementValue = "8.2 mm"`)
- Voice command "Insert measurement" inserts value at cursor position in report
- Implementation: WebSocket message from PACS viewer to report editor with measurement data

**Speaker Adaptation** (REQ-RAD-043, line 1062):
- Voice recognition engine learns individual radiologist's voice over time
- Improves accuracy for accents, speech patterns, frequently used phrases
- Store voice profile per radiologist: `users.voice_profile_id` links to voice recognition service profile

##### 4.2.3.4 Manual Override Textarea

**Component**: `ManualReportEditor`

**Purpose**: Allow radiologist to manually type or edit transcribed text (REQ-RAD-030, REQ-RAD-046, lines 1046, 1068)

**Interaction**:
- Click anywhere in report section to place cursor and type
- Standard text editing: Copy/paste, undo/redo, find/replace
- Keyboard shortcuts: Ctrl+Z (undo), Ctrl+Y (redo), Ctrl+F (find)
- Auto-save draft every 30 seconds to prevent data loss

**Macros for Common Phrases** (REQ-RAD-031, line 1047):
- Dropdown menu or keyboard shortcut inserts pre-defined phrases
- Examples:
  - "Normal chest X-ray" → "Normal chest X-ray. No acute cardiopulmonary abnormality. Heart size is normal. Lungs are clear. No pleural effusion or pneumothorax."
  - "No acute intracranial abnormality" → "No acute intracranial abnormality. No hemorrhage, mass effect, or midline shift. Ventricles and sulci are normal in size and configuration."
- Customizable per radiologist: Store in `users.report_macros` JSON field

**Spelling and Grammar Check** (REQ-RAD-033, line 1049):
- Integrate Grammarly API or custom spell checker with medical terminology dictionary
- Underline misspelled words in red, grammar suggestions in blue
- Medical dictionary includes anatomical terms, procedure names, drug names (avoid false positives on medical jargon)

##### 4.2.3.5 Findings Section

**Component**: `FindingsTextarea`

| Field Name | Display Label | Input Type | Data Type | Placeholder | Validation | Required |
|-----------|---------------|-----------|-----------|-------------|------------|----------|
| `findings` | FINDINGS | Textarea | String | "Describe anatomical findings, abnormalities, measurements..." | Min 10 characters | ✓ Required |

**PRD Example** (lines 540-546):
```
Findings: The vertebral bodies are normal in height and alignment. There is normal bone marrow signal.

At L4-L5, there is a large left paracentral disc herniation measuring 8 millimeters, causing moderate left lateral recess stenosis and impingement of the left L5 nerve root.

At L5-S1, there is a small central disc bulge without significant stenosis.

No other significant disc abnormalities. The conus medullaris terminates normally at L1.
```

##### 4.2.3.6 Impression Section

**Component**: `ImpressionTextarea`

| Field Name | Display Label | Input Type | Data Type | Placeholder | Validation | Required |
|-----------|---------------|-----------|-----------|-------------|------------|----------|
| `impression` | IMPRESSION | Textarea | String | "Summarize key findings and clinical correlation..." | Min 10 characters | ✓ Required |

**PRD Example** (line 548):
```
Impression: Large left paracentral disc herniation at L4-L5 with left L5 nerve root impingement, correlates with clinical symptoms. Recommend clinical correlation and consideration of neurosurgical evaluation.
```

##### 4.2.3.7 CPT/ICD-10 Code Suggestions

**Component**: `CodingSuggestionsPanel`

**Purpose**: AI-powered NLP engine suggests CPT (procedure) and ICD-10 (diagnosis) codes based on report text (mentioned in assignment, similar to billing workflow but displayed in reporting interface for radiologist reference)

**Display**: Collapsible panel at bottom of right pane (below Impression section)

| Field Name | Display Label | Data Type | Description |
|-----------|---------------|-----------|-------------|
| `suggestedCptCodes` | CPT Codes | Array of objects | Suggested procedure codes with confidence scores |
| `suggestedIcd10Codes` | ICD-10 Codes | Array of objects | Suggested diagnosis codes with confidence scores |

**Code Suggestion Object**:
```typescript
interface CodeSuggestion {
  code: string; // e.g., "72148" (CPT) or "M51.26" (ICD-10)
  description: string; // e.g., "MRI lumbar spine without contrast"
  confidence: 'High' | 'Medium' | 'Low'; // >90% = High, 70-90% = Medium, <70% = Low
  rationale: string; // Highlighted text from report supporting this code
}
```

**Example Display**:
```
CPT Codes (Suggested):
  ✓ 72148 - MRI Lumbar Spine Without Contrast (High confidence)
    Rationale: "MRI lumbar spine without contrast"
  
ICD-10 Codes (Suggested):
  ✓ M51.26 - Lumbar disc herniation (High confidence)
    Rationale: "large left paracentral disc herniation at L4-L5"
  ✓ M54.16 - Radiculopathy, lumbar region (High confidence)
    Rationale: "nerve root impingement", "radiculopathy"
```

**Interaction**:
- Codes displayed for radiologist reference (informational only)
- Actual code assignment happens in billing workflow (REQ-BILL-002 to REQ-BILL-015)
- Radiologist can review suggestions but does not modify codes (billing specialist's responsibility)

##### 4.2.3.8 Report Preview

**Component**: `ReportPreviewModal`

**Purpose**: Preview formatted report before signing (REQ-RAD-034, line 1050)

**Trigger**: Click "Preview Report" button at bottom of right pane

**Preview Display**:
- Modal overlay showing formatted report
- Professional layout: Facility letterhead, patient demographics, report sections in order (HISTORY, TECHNIQUE, COMPARISON, FINDINGS, IMPRESSION)
- Signature placeholder: "To be signed by: {radiologistName}, MD"
- Print-ready format (PDF preview)

**Actions**:
- "Edit Report" button returns to editor
- "Sign Report" button proceeds to digital signature workflow

---

#### 4.2.4 DIGITAL SIGNATURE AND REPORT FINALIZATION

**Component**: `DigitalSignatureModal`

**Purpose**: Secure report signing with two-factor authentication, timestamp, and radiologist credentials (REQ-RAD-045 to REQ-RAD-051, lines 1065-1073)

**PRD References**: REQ-RAD-045 to REQ-RAD-051

##### 4.2.4.1 Pre-Signature Review

**Step 1**: Radiologist reviews report text before signing (REQ-RAD-045, line 1067)
- Display full report in preview modal
- "Edit Report" button returns to editor if changes needed (REQ-RAD-046, line 1068)
- Cannot proceed to signature until all required sections completed (HISTORY, TECHNIQUE, FINDINGS, IMPRESSION)

##### 4.2.4.2 Two-Factor Authentication

**Step 2**: "Sign Report" button triggers 2FA modal (REQ-RAD-047, line 1069)

**Authentication Methods**:
- **Password + Security Token**: Radiologist enters password + 6-digit code from authenticator app (Google Authenticator, Authy)
- **Password + Biometric**: Radiologist enters password + fingerprint or face recognition (if device supports WebAuthn)

**2FA Modal Fields**:

| Field Name | Display Label | Input Type | Data Type | Validation |
|-----------|---------------|-----------|-----------|------------|
| `password` | Password | Password input | String | Required, bcrypt hash comparison |
| `mfaCode` | Security Code | Text input (6 digits) | String | Required, TOTP verification (30-second window) |

**PRD Example** (line 572):
```
Two-factor authentication: Password + security token (or biometric)
```

**Error Handling**:
- Invalid password: "Incorrect password. Please try again."
- Invalid MFA code: "Invalid security code. Please enter the current 6-digit code from your authenticator app."
- 3 failed attempts: Lock account for 15 minutes, send notification to admin

##### 4.2.4.3 Digital Signature Application

**Step 3**: Apply digital signature to report (REQ-RAD-048, line 1070)

**Signature Data**:
```typescript
interface DigitalSignature {
  radiologistId: string; // UUID from users.user_id
  radiologistName: string; // Full name from users table
  radiologistNpi: string; // National Provider Identifier
  signedAt: string; // ISO 8601 timestamp (UTC)
  signatureHash: string; // SHA-256 hash of report text + timestamp + NPI (integrity verification)
  authenticationMethod: '2FA_PASSWORD_TOKEN' | '2FA_PASSWORD_BIOMETRIC'; // How radiologist authenticated
}
```

**PRD Example** (line 573):
```
Digital signature applied with timestamp: "Signed by Rajesh Singh, MD on 2026-04-29 at 15:30:00"
```

**Signature Display** (on signed report):
```
__________________________________________
Electronically signed by:
Dr. Rajesh Singh, MD
NPI: 1234567890
Date: April 29, 2026 at 3:30 PM UTC
Authentication: Two-Factor (Password + Token)
```

##### 4.2.4.4 Report Status Change

**Step 4**: Update report status from "Draft" to "Final" (REQ-RAD-049, line 1071)

**Database Update**:
```sql
UPDATE reports 
SET status = 'Final', 
    signed_at = NOW(), 
    radiologist_id = ?, 
    digital_signature = ?
WHERE report_id = ?
```

**Status Enum**: "Draft" → "Final" (irreversible, except via addendum workflow)

##### 4.2.4.5 Report PDF Generation

**Step 5**: Generate PDF with letterhead and signature (REQ-RAD-050, line 1072)

**PDF Contents**:
- Facility letterhead (logo, address, phone, NPI)
- Patient demographics (name, DOB, MRN)
- Exam details (exam type, accession number, exam date)
- Report sections (HISTORY, TECHNIQUE, COMPARISON, FINDINGS, IMPRESSION)
- Digital signature block (radiologist name, NPI, timestamp, authentication method)
- Disclaimer: "This report has been electronically signed in compliance with 21 CFR Part 11"

**PDF Library**: Use jsPDF or PDFKit for server-side PDF generation

**Storage**: Save PDF to S3/Azure Blob Storage: `s3://ris-reports/{reportId}.pdf`

##### 4.2.4.6 Report Lock

**Step 6**: Prevent editing of signed report (REQ-RAD-051, line 1073)

**Enforcement**:
- "Edit Report" button disabled for signed reports
- API endpoint `PUT /api/reports/{reportId}` returns 403 Forbidden if report status = "Final"
- UI displays "Report Signed - Cannot Edit" banner with red background

**Addendum Workflow**: If correction needed, radiologist must create addendum (separate feature, REQ-RAD-064 to REQ-RAD-067)

##### 4.2.4.7 Success Notification

**Step 7**: Show success message and navigate

**Success Modal**:
```
✓ Report Signed Successfully

Report for MRI LUMBAR SPINE (Accession: RIS202604290001) has been signed and finalized.

Next steps:
- HL7 ORU message will be sent to EMR (REQ-RAD-052)
- Report added to billing queue for coding (REQ-BILL-001)
- Referring physician will be notified

[Return to Worklist] [Sign Next Report]
```

**Navigation Options**:
- "Return to Worklist" → Navigate back to radiologist worklist
- "Sign Next Report" → Auto-load next pending exam from worklist (sorted by priority)

---

#### 4.2.5 Interaction Patterns (Full 3-Pane Workflow)

| User Action | System Response | API Call | Success Criteria |
|-------------|----------------|----------|------------------|
| **Click exam row in worklist** | Load 3-pane interface with selected exam data, query PACS for images, load report template | `GET /api/exams/{examId}`, `GET /api/pacs/studies/{studyUid}`, `GET /api/reports/template?examType={type}` | 3-pane interface loads within 2 seconds, all 3 panes populated |
| **Load left pane** | Fetch patient demographics, clinical indication, ordering physician, patient history from EMR, prior studies from PACS | `GET /api/patients/{mrn}`, `GET /api/emr/patient/{mrn}/history`, `GET /api/pacs/studies?mrn={mrn}` | Demographics display, history sections populated or show "EMR data not available", prior studies list displayed |
| **Load center pane** | Embed PACS viewer with study UID, fetch DICOM images via WADO-RS | `GET https://pacs.example.com/dicomweb/studies/{studyUid}` | PACS viewer loads within 3 seconds, images display correctly |
| **Load right pane** | Pre-populate report template (HISTORY from clinical indication, TECHNIQUE from exam type, COMPARISON from prior report) | `GET /api/reports?mrn={mrn}&modality={modality}&limit=1` (for prior report) | Report sections pre-populated, template auto-selected |
| **Click "View Prior Study"** | Load prior study images in center pane PACS viewer | `GET /api/pacs/studies/{priorStudyUid}` | Prior study images load in PACS viewer |
| **Click "Compare"** | Split center pane into side-by-side viewers (current left, prior right), enable synchronized scrolling | Client-side layout change, PACS viewer API for sync scrolling | Side-by-side viewers display, scrolling one scrolls both |
| **Click microphone button** | Activate voice recognition, start transcribing speech to text in report editor | WebSocket to voice recognition service (AWS Transcribe Medical / Azure Speech) | Microphone button turns red, transcription appears in real-time (<500ms latency) |
| **Speak report dictation** | Transcribe speech to text with medical terminology accuracy >99%, detect sections ("History:", "Findings:", "Impression:"), auto-format numbers and anatomical terms | Voice recognition API processes audio stream, returns text | Text appears incrementally in correct section, formatting applied correctly |
| **Say "Insert measurement"** | Insert measurement value from PACS viewer into report at cursor position | PACS viewer sends measurement data via WebSocket to report editor | Measurement value (e.g., "8 mm") inserted at cursor |
| **Manual text editing** | Allow typing, copy/paste, undo/redo, find/replace in report sections | Client-side text editor state management | Text edits applied immediately, auto-save draft every 30 seconds |
| **Click "Preview Report"** | Open modal showing formatted report preview with letterhead, sections in order, signature placeholder | Client-side modal rendering | Preview modal displays, report formatted correctly |
| **Click "Sign Report"** | Open 2FA modal, prompt for password + security token or biometric | N/A (client-side modal) | 2FA modal displays with password and MFA code fields |
| **Submit 2FA credentials** | Verify password (bcrypt hash) + MFA code (TOTP 30-second window), if valid apply digital signature, change status to Final, generate PDF, lock report | `POST /api/reports/{reportId}/sign` with `{password, mfaCode}` | Signature applied, report status = Final, PDF generated, success modal displays |
| **Auto-generated HL7 ORU** | Backend generates HL7 ORU^R01 message with report text, sends to Interface Engine, Interface Engine routes to EMR | Backend process triggered on report sign | ORU message sent within 1 minute (REQ-RAD-054), EMR receives report within 5 minutes |
| **Click "Return to Worklist"** | Navigate back to radiologist worklist, signed report removed from pending list | Navigate to `/radiologist/worklist` | Worklist loads, signed exam no longer appears in pending list |

---

#### 4.2.6 Performance SLAs

| Metric | Target | Measurement |
|--------|--------|-------------|
| **3-pane interface load time** | < 2 seconds | Time from worklist row click to all 3 panes fully populated |
| **PACS viewer image load** | < 3 seconds | Time to display first series of images in center pane |
| **Voice-to-text latency** | < 500ms | Time from speech to text appearing in editor (REQ-RAD-044) |
| **Medical terminology accuracy** | > 99% | Percentage of medical terms transcribed correctly (REQ-RAD-038) |
| **Report preview load** | < 500ms | Time from "Preview Report" click to modal display |
| **Digital signature processing** | < 2 seconds | Time from 2FA submission to signature applied and success modal |
| **HL7 ORU delivery** | < 1 minute | Time from report signing to ORU message sent to Interface Engine (REQ-RAD-054) |
| **Report delivery to EMR** | < 5 minutes | Time from report signing to report appearing in patient chart (line 590) |
| **Average reporting time** | < 5 minutes per routine exam | Time from 3-pane load to report signed (target, lines 622) |

---

#### 4.2.7 Validation Rules

| Rule Category | Rule | Error Message | Prevention |
|---------------|------|---------------|------------|
| **Required Sections** | HISTORY, TECHNIQUE, FINDINGS, IMPRESSION must be completed | "Required section '{section}' is empty. Please complete before signing." | Disable "Sign Report" button until all required sections have min 10 characters |
| **Report Length** | FINDINGS min 10 characters, IMPRESSION min 10 characters | "Findings/Impression must contain at least 10 characters" | Show character counter, inline error on blur |
| **2FA Validation** | Password must match bcrypt hash, MFA code must match TOTP (30-second window) | "Invalid password or security code" | Backend verification on sign attempt, max 3 failed attempts |
| **Report Lock** | Signed reports cannot be edited (status = Final) | "This report has been signed and cannot be edited. Please create an addendum if corrections are needed." | Disable edit UI, API returns 403 Forbidden |
| **PACS Availability** | DICOM images must be available in PACS before reporting | "Images not available in PACS. Please wait for images to archive." | Show loading message in center pane if PACS query fails |

---

#### 4.2.8 Accessibility Requirements

- **Keyboard Navigation**: Tab to move between panes, Ctrl+1/2/3 to focus left/center/right pane, Ctrl+D to toggle voice dictation, Ctrl+S to save draft, Ctrl+Enter to sign report
- **Screen Reader**: Announce report sections, transcription status "Recording..." / "Transcription complete", signature confirmation "Report signed successfully"
- **ARIA Labels**: `role="region"` for each pane with `aria-label="Clinical Context Panel"` / `"PACS Viewer"` / `"Report Editor"`, `aria-live="polite"` for transcription display (announces new text), `aria-required="true"` on required report sections
- **Focus Management**: Focus first editable field (HISTORY section) on 3-pane load, focus "Sign Report" button after preview, focus success modal after signature
- **Color Contrast**: All text meets WCAG 2.1 AA contrast ratio ≥ 4.5:1, microphone button color-blind safe (red recording state + "Recording..." label text, not color-only indication)

---

### 4.3 SECTION 4 SUMMARY

**Total Components Documented**: 2 major components (Smart Worklist, 3-Pane Reporting Interface)

**Total Fields**: 50+ fields across both components

**Key Takeaways for Implementation**:
1. AI-powered priority triage with 5-level color-coded system for worklist optimization
2. Real-time WebSocket updates for critical case notifications with browser push + audio alerts
3. Subspecialty routing and load balancing for efficient radiologist assignment
4. Integrated 3-pane layout eliminating context switching between systems
5. Voice-to-text dictation with >99% medical terminology accuracy and <500ms latency
6. Digital signature with 2FA, timestamp, and NPI for HIPAA compliance
7. Auto-population of report templates from order/exam data and prior reports
8. PACS viewer integration via DICOM Web WADO-RS or iFrame with full measurement/annotation tools
9. CPT/ICD-10 code suggestions powered by NLP for billing workflow support
10. Performance SLA: <2s 3-pane load, <3s PACS images, <5min average reporting time

---

