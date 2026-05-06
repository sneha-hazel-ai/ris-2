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
