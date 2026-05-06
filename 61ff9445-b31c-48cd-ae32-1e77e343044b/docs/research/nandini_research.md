# Research & Analysis: Frontend Requirements Extraction for Enterprise RIS
## Agent: Nandini (Frontend Engineer)
## Created: 2026-05-05

## Context Summary

**Project**: Enterprise Radiology Information System (RIS)
**Backend**: Spring Boot on port 4100 with REST API and WebSocket notifications
**Frontend**: React 18+ with TypeScript on port 4200
**Database**: PostgreSQL on port 4532 (12 tables via Liquibase)
**Real-time**: WebSocket for notifications, Redis pub/sub for worklist updates

**5 User Journeys**:
- (A) Referring Physician - Order entry + real-time order tracker
- (B) Front Desk - 3-pane scheduling interface + digital check-in
- (C) Technologist - DICOM worklist + exam documentation
- (D) Radiologist - Smart worklist with AI triage + 3-pane reporting with voice-to-text
- (E) Billing/Admin - CPT/ICD-10 coding panel + analytics dashboard

**Key Requirements**: HIPAA compliance (15-min session timeout, audit logging), real-time notifications via WebSocket, 3-pane layouts, AI integration (appropriateness scoring, triage, coding suggestions)

## Key Decisions

### Decision 1: Backend Integration Mode
**Decision**: Traditional REST API backend (not ADK)
**Rationale**: docs/skeleton_validation_report.md confirms "Backend Type: Traditional REST API (Spring Boot)" on port 4100
**Implementation**: Use OpenAPI types + REST API calls, generate TypeScript types from /openapi.json

### Decision 2: State Management
**Decision**: Zustand for global state management
**Rationale**: docs/system_design.md specifies "Zustand for state management"
**Implementation**: Zustand stores for user session, notifications, worklist updates

### Decision 3: Real-time Communication
**Decision**: WebSocket for real-time notifications and voice dictation
**Rationale**: docs/system_design.md specifies FastAPI + WebSocket on port 5005 for reporting service, Redis pub/sub for worklist broadcasts
**Implementation**: WebSocket client for voice-to-text streaming and worklist updates, <500ms latency target

### Decision 4: Session Timeout Strategy
**Decision**: 15-minute inactivity timeout with 13-minute warning modal
**Rationale**: HIPAA requirement for unattended workstations (REQ-SEC-046 in PRD)
**Implementation**: useIdleTimer hook, countdown modal at 13 minutes, auto-logout at 15 minutes, 8-hour max session

### Decision 5: Audit Logging Approach
**Decision**: Client-side tracking for PHI views, backend AuditInterceptor for API calls
**Rationale**: HIPAA requires logging ALL PHI access (REQ-SEC-022), backend already implements AuditInterceptor
**Implementation**: trackPhiAccess() function for page views/prints/exports, backend logs all API calls automatically

## Human Clarifications
(None required for research phase - all specifications extracted from existing documentation)

## Execution Steps

### Step 1: Project Setup & Dependencies
**Action**: Initialize React 18+ TypeScript project with required dependencies
**Files**: 
- `impl/frontend/package.json`
- `impl/frontend/tsconfig.json`
- `impl/frontend/vite.config.ts` (or equivalent for chosen bundler)
**Details**:
```json
{
  "dependencies": {
    "react": "^18.2.0",
    "react-dom": "^18.2.0",
    "react-router-dom": "^6.20.0",
    "zustand": "^4.4.0",
    "@tanstack/react-query": "^5.0.0",
    "axios": "^1.6.0"
  },
  "devDependencies": {
    "typescript": "^5.4.0",
    "@types/react": "^18.2.0",
    "@types/react-dom": "^18.2.0",
    "vite": "^5.0.0",
    "@vitejs/plugin-react": "^4.2.0",
    "openapi-typescript": "^6.7.0"
  }
}
```
**Success Criteria**: `npm install` completes without peer dependency errors, dev server starts on port 4200

### Step 2: Generate TypeScript Types from OpenAPI
**Action**: Generate type-safe API client from backend OpenAPI specification
**Files**:
- `impl/frontend/src/types/api.ts` (generated)
- `impl/frontend/openapi.json` (downloaded from backend)
**Details**:
```bash
# Download OpenAPI spec from running backend
curl -f http://localhost:4100/openapi.json -o openapi.json

# Generate TypeScript types
npx openapi-typescript openapi.json -o src/types/api.ts
```
**Success Criteria**: `src/types/api.ts` contains type definitions for all 46 endpoint sections (58 HTTP endpoints)

### Step 3: Implement Authentication & Session Management
**Action**: Create authentication context, session timeout logic, JWT token handling
**Files**:
- `impl/frontend/src/contexts/AuthContext.tsx`
- `impl/frontend/src/hooks/useAuth.ts`
- `impl/frontend/src/hooks/useIdleTimer.ts`
- `impl/frontend/src/components/SessionTimeoutModal.tsx`
**Details**:
- JWT tokens (RS256, 1-hour expiry) stored in HttpOnly cookies or sessionStorage
- 15-minute idle timeout with 13-minute warning modal
- 8-hour maximum session duration
- MFA flow (TOTP setup/verification)
- Role-based access control (6 roles: REFERRING_PHYSICIAN, FRONT_DESK, TECHNOLOGIST, RADIOLOGIST, BILLING_SPECIALIST, ADMIN)
**Success Criteria**: Login flow works, session expires after 15 minutes idle, warning modal appears at 13 minutes

### Step 4: Implement Journey A - Referring Physician Portal
**Action**: Create order entry form, AI appropriateness scoring display, order tracker dashboard
**Files**:
- `impl/frontend/src/pages/ReferringPhysician/OrderEntry.tsx`
- `impl/frontend/src/pages/ReferringPhysician/OrderTracker.tsx`
- `impl/frontend/src/components/ReferringPhysician/AIAppropriatenessScore.tsx`
**Details**:
**Order Entry Form Fields**:
- Patient search (MRN, name, DOB, SSN)
- Demographics: Name, DOB, Gender, Phone, Email, Address
- Exam type selection (dropdown with 50+ exam types)
- Clinical indication (textarea, min 10 characters)
- Priority (STAT/URGENT/ROUTINE radio buttons)

**AI Appropriateness Scoring**:
- 1-9 scale with color coding (green 7-9, yellow 4-6, red 1-3)
- Rationale display (why this score)
- Alternative exam suggestions (if score <7)
- <3 second response time requirement
- API: External AI service at http://localhost:4535/api/v1/appropriateness

**Order Tracker Dashboard**:
- 5-stage status visualization: Order Placed → Scheduled → Patient Arrived → Exam Complete → Report Signed
- Filter by: status, date range, patient name/MRN, exam type
- Real-time updates via WebSocket
- Push/email/SMS notification preferences
**Success Criteria**: Order submission works, AI score displays in <3s, tracker updates in real-time

### Step 5: Implement Journey B - Front Desk Portal
**Action**: Create 3-pane scheduling interface, digital check-in flow, insurance verification
**Files**:
- `impl/frontend/src/pages/FrontDesk/Scheduling.tsx`
- `impl/frontend/src/pages/FrontDesk/CheckIn.tsx`
- `impl/frontend/src/components/FrontDesk/ThreePaneScheduler.tsx`
- `impl/frontend/src/components/FrontDesk/DigitalConsentCapture.tsx`
**Details**:
**3-Pane Scheduling Interface**:
- **Left Pane** (Demographics & Insurance):
  - Patient demographics: Name, DOB, MRN, Phone, Address, Email
  - Insurance: Provider, Policy #, Group #, Auth #
  - "Verify Eligibility" button (HL7 270/271 transaction)
- **Center Pane** (Visual Calendar):
  - Color-coded by modality (CT=blue, MRI=green, X-ray=yellow, US=purple)
  - White=available, Gray=booked
  - Hover tooltips (patient name, exam type)
  - Drag-and-drop appointment scheduling
  - Conflict detection (same patient, same time, overbooking)
  - Week/day/month views
- **Right Pane** (AI Slot Recommendations):
  - Top 3 optimal time slots with rationale
  - Example: "Optimal: No conflicts, 30-min buffer before next exam"
  - Real-time updates as calendar changes

**Digital Check-In**:
- Patient search (MRN/name/DOB/barcode scanner)
- HL7 270/271 eligibility verification (3-5 second response)
  - Color-coded status: Green=Active, Red=Inactive, Yellow=Pending
  - Display: Coverage details, Copay amount, Deductible remaining, Auth required
- Digital consent on tablet
  - Pre-populated form (patient name, DOB, exam type)
  - Signature capture (touchscreen/stylus)
  - Multi-language support (English, Spanish, Chinese)
  - TLS encrypted transmission
  - PDF generation with timestamp
- "Mark Patient as Arrived" button
**Success Criteria**: Appointment scheduling works with drag-and-drop, AI suggests optimal slots, check-in flow completes with signature capture

### Step 6: Implement Journey C - Technologist Portal
**Action**: Create DICOM worklist, exam documentation form
**Files**:
- `impl/frontend/src/pages/Technologist/Worklist.tsx`
- `impl/frontend/src/pages/Technologist/ExamDocumentation.tsx`
**Details**:
**DICOM Worklist Table Columns**:
- Patient Name
- MRN (Medical Record Number)
- Exam Type (e.g., "CT Chest with Contrast")
- Scheduled Time
- Accession Number
- Single-click row selection → auto-populate demographics (zero manual entry)

**Tech Worksheet (Exam Documentation)**:
- Pre-populated: Patient name, Accession #, Exam type
- **Contrast Administration**:
  - Agent type (dropdown: Iodinated, Gadolinium, Barium, None)
  - Volume (mL, numeric input)
  - Lot # (text input)
  - Injection site (dropdown: Right antecubital, Left antecubital, Right hand, Left hand)
  - Route (radio: IV, Oral)
- **Patient Condition**:
  - Cooperation (dropdown: Excellent, Good, Fair, Poor)
  - Motion artifacts (checkbox: Yes/No)
  - Claustrophobia (checkbox: Yes/No)
  - Anxiety level (dropdown: None, Mild, Moderate, Severe)
- **Timing**:
  - Start time (auto-captured on "Begin Exam" click)
  - End time (manual entry or auto-captured on "Complete Exam" click)
- **Image Quality**:
  - Diagnostic quality (radio: Diagnostic, Non-diagnostic)
  - Technical notes (textarea, optional)
- **Adverse Events**:
  - Checkbox: "Adverse event occurred"
  - If checked: Severity (dropdown: Mild, Moderate, Severe), Description (textarea), Actions taken (textarea)
- Auto-save every 30 seconds
- "Complete Exam" button → triggers notification to radiologist
**Success Criteria**: Worklist loads from DICOM MWL, exam documentation saves with all fields, auto-save works

### Step 7: Implement Journey D - Radiologist Portal
**Action**: Create smart worklist with AI triage, 3-pane reporting interface with voice-to-text
**Files**:
- `impl/frontend/src/pages/Radiologist/Worklist.tsx`
- `impl/frontend/src/pages/Radiologist/ReportingInterface.tsx`
- `impl/frontend/src/components/Radiologist/VoiceToText.tsx`
- `impl/frontend/src/components/Radiologist/PACSViewer.tsx`
**Details**:
**Smart Worklist with AI Triage**:
- **AI Priority Badges** (1-5 scale):
  - Priority 5 (red): Critical findings (e.g., pneumothorax, acute stroke)
  - Priority 4 (orange): Urgent findings
  - Priority 3 (yellow): Routine with complexity
  - Priority 2 (green): Routine
  - Priority 1 (gray): Low priority
- **Table Columns**:
  - Priority badge (colored circle with number)
  - Patient Name
  - MRN
  - Exam Type
  - Modality (CT, MRI, X-ray, US)
  - Time (how long waiting for read)
  - Clinical indication (truncated, hover for full text)
  - Ordering physician
  - Status (Pending, In Progress, Completed)
- **Filters**: Priority, Modality, Body part, Date range, Ordering physician
- **Subspecialty Routing**: Auto-route neuro exams to neuro radiologists
- **Real-time Updates**: WebSocket updates as new exams arrive

**3-Pane Reporting Interface**:
- **Left Pane** (Patient History):
  - Demographics: Name, Age, Sex, MRN
  - Clinical indication (from order)
  - Ordering physician
  - EMR history via HL7/FHIR:
    - Chief complaint
    - Physical exam findings
    - Medications
    - Allergies
    - Recent labs (Creatinine for contrast studies)
  - Prior imaging via DICOM C-FIND (with clickable links)
- **Center Pane** (Embedded PACS Viewer):
  - WADO-RS or iFrame integration
  - Tools: Window/Level, Zoom, Pan, Rotate, Scroll
  - Measurements: Linear (cm), Angle (degrees), Area (cm²), Volume (cm³)
  - Annotations: Arrow, Circle, Text
  - MPR (Multi-planar Reconstruction)
  - Cine mode for dynamic studies
  - Synchronized scrolling for comparison studies
- **Right Pane** (Dictation with Voice-to-Text):
  - **Template Selection**: Auto-selected from 100+ library based on exam type
  - **Pre-populated Sections**: HISTORY, TECHNIQUE, COMPARISON, FINDINGS, IMPRESSION
  - **Voice-to-Text**:
    - Activation: Foot pedal, Microphone button, Voice activation ("Start dictation")
    - Real-time transcription (<500ms latency)
    - Medical terminology accuracy (>99%)
    - Section detection (auto-navigate to correct section based on context)
    - Auto-formatting: "five point two centimeters" → "5.2 cm"
    - Voice commands: "New paragraph", "Delete last sentence", "Go to impression"
  - **Macros**: Insert common phrases (e.g., "no acute findings", "correlate clinically")
  - **Spelling/Grammar Check**: Medical dictionary
  - WebSocket connection to AWS Transcribe Medical at port 5005

**Digital Signature Flow**:
- "Sign Report" button
- Two-factor authentication (password + token/biometric)
- Timestamp with radiologist name and NPI
- Status change: Draft → Final (immutable)
- PDF generation
- HL7 ORU^R01 message auto-generation (MSH, PID, ORC, OBR, OBX segments)
- Delivery within 5 minutes to referring physician

**Critical Result Workflow**:
- Critical findings checkbox
- Document communication (who contacted, time, method)
- 30-minute reminder if not documented
- 1-hour escalation to clinical leader
- Audit log entry (REQ-RAD-063)
**Success Criteria**: Worklist sorts by AI priority, PACS viewer loads images, voice-to-text transcribes in real-time (<500ms), report signs and generates HL7 message

### Step 8: Implement Journey E - Billing/Admin Portal
**Action**: Create CPT/ICD-10 coding panel, analytics dashboard
**Files**:
- `impl/frontend/src/pages/Billing/CodingPanel.tsx`
- `impl/frontend/src/pages/Billing/AnalyticsDashboard.tsx`
**Details**:
**CPT/ICD-10 Coding Panel**:
- **Billing Queue Table**: Reports awaiting coding
- **NLP Analysis Display**:
  - Extracted body part (e.g., "Chest")
  - Modality (e.g., "CT")
  - Contrast used (Yes/No)
  - Key findings (e.g., "pneumonia")
  - Clinical indication (e.g., "cough, fever")
- **AI Suggested Codes**:
  - CPT codes with confidence scores
    - High confidence: >90% (green badge)
    - Medium confidence: 70-90% (yellow badge)
    - Low confidence: <70% (red badge, requires review)
  - Rationale: "Body part: Chest, Modality: CT, Contrast: Yes → CPT 71260"
  - Highlighted report text showing evidence
  - Expected reimbursement (Medicare rate)
- **Validation**:
  - CPT-ICD-10 compatibility check
  - Payer-specific rules (e.g., Medicare LCD/NCD)
  - Modifier suggestions (-26 Professional component, -TC Technical component, -59 Distinct procedural service)
- **Manual Code Search**:
  - Search 900+ CPT codes by keyword/code
  - Search 70,000+ ICD-10 codes by keyword/code
- **"Accept All" Button**: Accept all high-confidence AI suggestions
- **Target**: <1 minute coding time per exam

**Analytics Dashboard**:
- **Date Range Selector**: 7 days, 30 days, 90 days, Custom
- **Facility Filter**: Multi-location support
- **Export**: PDF, Excel, CSV

- **6 KPI Cards** (top row):
  1. **Exam Volume**: 1,245 exams, ▲ 8% vs prior period
  2. **TAT (Turnaround Time)**:
     - Routine: 9.5 hours (target <12h) ✅
     - STAT: 28 minutes (target <30min) ✅
  3. **Modality Utilization**: CT 82%, MRI 78%, X-ray 65%, US 70%
  4. **No-show Rate**: 12% (target <10%) ⚠️
  5. **Clean Claims Rate**: 96% (target >95%) ✅
  6. **Revenue/A/R**: $125K revenue, 28 days in A/R

- **5 Detailed Sections** (charts/tables):
  1. **No-show Analysis**:
     - Bar graph: No-show rate by modality
     - Heatmap: No-show rate by day/time
     - Table: No-show rate by reminder method (SMS, Email, Call, None)
     - AI Recommendations: "Send SMS reminders 24h before → reduce no-shows by 3%"
  2. **TAT Breakdown**:
     - Line graph: TAT by workflow stage (Order→Schedule, Schedule→Arrive, Arrive→Exam, Exam→Report, Report→Sign)
     - Bottleneck highlighting: "Exam→Report stage: 6.2 hours (slowest)"
  3. **Referral Patterns**:
     - Table: Top 10 referring physicians (name, specialty, exam volume, preferred modality)
     - Heatmap: Referrals by specialty and exam type
  4. **Radiologist Productivity**:
     - Table: Radiologist name, Exams/day, Avg TAT, Clean claim rate
  5. **Financial Summary**:
     - Bar chart: Revenue by modality (CT $45K, MRI $38K, X-ray $22K, US $20K)
     - Pie chart: Collections by payer (Medicare 40%, Commercial 35%, Medicaid 15%, Self-pay 10%)

- **Drill-down Capability**: Click any chart element to see detailed data
- **Real-time Refresh**: Every 5 minutes
- **Load Time**: <3 seconds
**Success Criteria**: AI suggests CPT/ICD-10 codes with >90% accuracy, analytics dashboard loads in <3s, all KPIs display correctly

### Step 9: Implement Real-time Notifications
**Action**: Create WebSocket client, notification center, toast notifications
**Files**:
- `impl/frontend/src/services/websocket.ts`
- `impl/frontend/src/components/NotificationCenter.tsx`
- `impl/frontend/src/components/ToastNotification.tsx`
- `impl/frontend/src/hooks/useWebSocket.ts`
**Details**:
**WebSocket Connection**:
- URL: `wss://localhost:4100/ws` (or port 5005 for reporting service)
- Authentication: JWT token in connection headers
- Heartbeat: Ping every 30 seconds
- Reconnection strategy: Exponential backoff (1s, 2s, 4s, 8s, max 30s), max 10 retries

**Event Types** (from system design):
- `order_placed`: New order created → notify scheduling team
- `order_scheduled`: Appointment booked → notify technologist, patient
- `patient_arrived`: Check-in completed → notify technologist
- `exam_ready`: Images uploaded → notify radiologist
- `report_completed`: Report dictated → notify referring physician
- `report_signed`: Report finalized → notify billing, referring physician
- `critical_result`: Critical finding → immediate notification to radiologist + clinical leader

**Notification Display**:
- **Toast Notifications** (bottom-right corner):
  - Auto-dismiss after 5 seconds (8 seconds for critical)
  - Dismiss on click
  - Priority levels: Info (blue), Success (green), Warning (yellow), Error/Critical (red)
  - Sound alert for critical findings
- **Notification Center** (bell icon in header):
  - Badge with unread count
  - Notification history (last 50 notifications)
  - Mark as read/unread
  - Filter by type (Orders, Exams, Reports, Billing)
  - Clear all button
- **Real-time Status Updates**:
  - Order tracker status badges update automatically
  - Worklist refresh without page reload
  - Appointment calendar updates with new bookings
**Success Criteria**: WebSocket connects successfully, notifications appear in real-time, notification center tracks history

### Step 10: Implement HIPAA Compliance Features
**Action**: Implement session timeout, audit logging, encryption, RBAC
**Files**:
- `impl/frontend/src/hooks/useIdleTimer.ts`
- `impl/frontend/src/services/auditLogger.ts`
- `impl/frontend/src/components/SessionTimeoutModal.tsx`
- `impl/frontend/src/guards/RouteGuard.tsx`
**Details**:
**Session Timeout**:
```typescript
const SESSION_CONFIG = {
  idleTimeout: 15 * 60 * 1000,        // 15 minutes
  warningTime: 13 * 60 * 1000,        // 13 minutes - show warning
  maxSessionDuration: 8 * 60 * 60 * 1000,  // 8 hours
  checkInterval: 30 * 1000            // Check every 30 seconds
};

// Warning modal at 13 minutes:
<SessionTimeoutModal
  remainingTime={remainingSeconds}
  onStayLoggedIn={extendSession}
  onLogoutNow={logout}
/>
```

**Audit Logging**:
```typescript
// Track PHI access
const trackPhiAccess = (action: string, resourceType: string, resourceId: string) => {
  fetch('/api/v1/audit/log', {
    method: 'POST',
    body: JSON.stringify({
      action,           // VIEWED, CREATED, UPDATED, DELETED, EXPORTED, PRINTED
      resourceType,     // patient, order, report, exam
      resourceId,       // UUID of resource
      timestamp: new Date().toISOString(),
      userAgent: navigator.userAgent
    })
  });
};

// Usage:
trackPhiAccess('VIEWED', 'patient', patientId);
trackPhiAccess('PRINTED', 'report', reportId);
```

**Encryption**:
- All API calls: HTTPS only
- WebSocket: WSS only
- JWT tokens: HttpOnly cookies or sessionStorage (NOT localStorage)
- Enforce HTTPS in production:
```typescript
if (import.meta.env.PROD && window.location.protocol !== 'https:') {
  window.location.protocol = 'https:';
}
```

**RBAC (Role-Based Access Control)**:
```typescript
const RouteGuard = ({ allowedRoles, children }) => {
  const { user } = useAuth();
  if (!allowedRoles.includes(user.role)) {
    return <AccessDenied />;
  }
  return children;
};

// Usage:
<RouteGuard allowedRoles={['RADIOLOGIST', 'ADMIN']}>
  <ReportingInterface />
</RouteGuard>
```

**Security Headers** (verify in browser):
- `Strict-Transport-Security: max-age=31536000; includeSubDomains`
- `X-Frame-Options: DENY`
- `X-Content-Type-Options: nosniff`
- `Content-Security-Policy: default-src 'self'; ...`
**Success Criteria**: Session times out after 15 minutes, warning appears at 13 minutes, all PHI access logged, RBAC enforced on all routes

### Step 11: Create startup.sh Script
**Action**: Create frontend startup script for development
**Files**: `impl/frontend/startup.sh`
**Details**:
```bash
#!/bin/bash
set -e

echo "Installing dependencies..."
if [ ! -d "node_modules" ]; then
  npm install
fi

echo "Generating TypeScript types from backend OpenAPI spec..."
curl -f http://localhost:4100/openapi.json -o openapi.json || {
  echo "Backend must be running on port 4100 to provide OpenAPI spec"
  exit 1
}
npx openapi-typescript openapi.json -o src/types/api.ts

echo "Starting frontend dev server on port 4200..."
npm run dev -- --port 4200 --host 0.0.0.0
```
**Success Criteria**: Script runs without errors, dev server starts on port 4200

### Step 12: Write Component Tests
**Action**: Create component tests for all P0 scenarios
**Files**: `impl/frontend/src/**/*.test.tsx`
**Details**:
- Test each user journey's main components
- Mock API calls with MSW (Mock Service Worker)
- Test user interactions (form submission, button clicks)
- Test real-time updates (WebSocket events)
- Target: 100% P0 scenario coverage
**Success Criteria**: `npm test` runs all tests, 100% pass rate

## Testing Strategy

### Unit Tests (React Testing Library + Vitest)
- Component rendering tests
- User interaction tests (form submission, button clicks)
- State management tests (Zustand stores)
- Custom hook tests (useAuth, useIdleTimer, useWebSocket)

### Integration Tests (Playwright + HAR Replay)
- Full user journey flows
- API integration with mocked responses (HAR files)
- WebSocket event handling
- Session timeout flows

### E2E Tests (Playwright - handled by QA Engineer)
- End-to-end user journeys with real backend
- Cross-browser testing (Chrome, Firefox, Safari)
- Performance testing (load time, real-time latency)

### HIPAA Compliance Testing
- Session timeout verification (15-minute idle, 13-minute warning)
- Audit logging verification (all PHI access logged)
- RBAC verification (unauthorized access blocked)
- Encryption verification (HTTPS/WSS enforced)

## References

### Documentation Files
- `docs/prd.md` - Product Requirements (1,895 lines)
- `docs/api_specification.md` - API Contracts (10,742 lines)
- `docs/system_design.md` - System Architecture (2,203 lines)
- `docs/skeleton_validation_report.md` - Backend Validation (464 lines)

### Extracted Research Files (Temporary)
- `/tmp/prd_ui_extract.md` - UI requirements (1,488 lines)
- `/tmp/api_extract.md` - API endpoints (7,759 lines)
- `/tmp/websocket_extract.md` - WebSocket specs (531 lines)
- `/tmp/backend_validation_extract.md` - Backend status (204 lines)
- `/tmp/hipaa_extract.md` - HIPAA requirements (404 lines)

---

# APPENDIX: Complete Extracted Specifications

## A. USER JOURNEY UI REQUIREMENTS (from /tmp/prd_ui_extract.md)

# UI Requirements Extract from PRD - Enterprise Radiology Information System (RIS)

**Document Version:** 1.0  
**Extraction Date:** 2026-05-05  
**Source:** docs/prd.md

---

## Journey 1: Referring Physician - "The Order"

### Step 1: Order Entry Form

**Interface:** Web-based order entry interface accessible via browser or embedded in EMR

**Form Fields:**
- Patient Search: MRN, name, DOB, or SSN with fuzzy matching
- Patient Demographics: Auto-populated from EMR via HL7 ADT
- Exam Type Selection: "MRI Lumbar Spine" (search and categorization by body part, modality, specialty)
- Clinical Indication: Free text field - "Low back pain with radiculopathy, duration 8 weeks" (minimum 10 characters required)
- Priority Level: STAT, URGENT, ROUTINE
- Ordering Physician NPI: Auto-captured
- Exam Code: Auto-populated based on exam type

**Captured Data:**
- Patient demographics
- Ordering physician NPI
- Exam code
- Priority level

**Validation Rules:**
- Clinical indication minimum 10 characters required
- Patient search with fuzzy matching
- Required fields: Patient, Exam type, Clinical indication, Priority

**Workflow:**
- Order preview and confirmation screen before submission
- Order placement completed in <2 minutes

### Step 2: AI Appropriateness Scoring Display

**Display Format:**
- **Score Range:** 1-9 scale with color coding
  - Green (7-9): "Usually Appropriate"
  - Yellow (4-6): "May Be Appropriate"
  - Red (1-3): Low appropriateness
  
**Example Display:**
- **MRI Lumbar Spine without contrast: 9/9 (Usually Appropriate)**
- Alternative: MRI with contrast: 6/9 (May Be Appropriate)

**UI Elements:**
- Real-time appropriateness check triggered on exam type selection
- Response time: <3 seconds
- Rationale displayed with reference to clinical guidelines
- Alternative exam suggestions if ordered exam scored <7
- Override option with documented justification for low scores

**Input Data:**
- Clinical indication
- Patient age
- Prior imaging history

**Output:**
- Appropriateness score with confidence rating
- Alternative recommendations
- Clinical guideline references

### Step 3: Order Tracker Dashboard

**Dashboard Layout: "My Orders"**

**Status Tracker Display (5 Stages):**
1. ✅ Order Placed (timestamp)
2. 🕐 Scheduling Pending → ✅ Scheduled for [date/time]
3. 🕐 Patient Check-in → ✅ Patient Arrived
4. 🕐 Exam in Progress → ✅ Exam Complete
5. 🕐 Reading in Progress → ✅ Report Signed

**Status Badges:**
- Checkmark (✅) for completed stages
- Clock icon (🕐) for pending stages
- Real-time updates visible within 30 seconds of state change

**Filtering/Search Capabilities:**
- Filter by: Status, Date range, Patient, Exam type
- Search orders by patient name or MRN
- Direct link to view signed report from tracker

**Notification Options:**
- Push notification (if using mobile app)
- HL7 ORU^R01 message to EMR (report appears in patient chart)
- Email notification with report link

**Success Criteria:**
- Real-time status updates visible within 30 seconds of state change
- Report delivered to EMR within 5 minutes of radiologist signature

---

## Journey 2: Front Desk - "The Gatekeeper"

### Step 1: Intelligent Scheduling - 3-Pane Interface

#### Left Pane: Patient Demographics & Insurance

**Patient Search:**
- Search by: MRN, name, DOB, phone with fuzzy matching
- Add new patient button

**Demographics Display Fields:**
- Name
- DOB (Date of Birth)
- MRN (Medical Record Number)
- Phone
- Address
- Email

**Insurance Information Fields:**
- Primary Insurance: [Provider Name]
- Policy Number: [Number]
- Group Number: [Number]
- Authorization Number: [If required]
- Secondary Insurance (optional)

**Action Buttons:**
- "Verify Eligibility" button (triggers real-time 270 transaction)
- Edit patient demographics
- Add new patient

**Validation:**
- Required fields enforcement
- Format checks (DOB, phone number, etc.)

#### Middle Pane: Modality Calendar

**Calendar View Options:**
- Week view
- Day view
- Month view

**Visual Elements:**
- Color-coded by modality type with legend
  - MRI (color)
  - CT (color)
  - X-Ray (color)
  - Ultrasound (color)
- Available slots: White background
- Booked slots: Gray/colored background

**Hover Tooltip Display:**
- Patient name
- Exam type
- Technologist assigned

**Interaction Features:**
- Drag-and-drop scheduling from right pane suggestions to calendar slot
- Click-to-book scheduling with confirmation dialog
- Conflict detection: Prevents double-booking, highlights prep time requirements
- Filter by: Modality type, Date range, Location

**Calendar Details:**
- Shows all modalities simultaneously
- Displays prep time requirements (e.g., fasting for abdominal CT)
- Time slot granularity for scheduling

#### Right Pane: AI Scheduling Suggestions

**AI Analysis Inputs:**
- Exam duration (historical data: lumbar MRI averages 45 minutes)
- Prep time (no prep for lumbar MRI)
- Modality availability (MRI Suite A, MRI Suite B)
- Patient preferences (if available)

**Suggestion Display (Top 3 Recommendations):**

1. **Tuesday 2:00 PM - MRI Suite A** (Optimal: No prior exams, full 60-min window)
2. Wednesday 10:00 AM - MRI Suite B (Good: Back-to-back with similar exam)
3. Thursday 4:00 PM - MRI Suite A (Adequate: End of day)

**Rationale Display:**
- "Optimal: No conflicts, full time window"
- "Good: Efficient back-to-back scheduling"
- "Adequate: End of day"
- Rationale displayed for each suggestion

**Features:**
- Real-time updates as calendar changes
- Manual time slot selection option if AI suggestions not suitable

**Scheduling Action Workflow:**
- Admin selects recommended slot (drag-and-drop or click)
- System updates modality calendar
- System adds exam to DICOM Modality Worklist (MWL) for selected suite
- Confirmation SMS/email sent to patient with date/time and prep instructions

### Step 2: Digital Check-In

#### Patient Arrival Workflow

**Patient Search on Arrival:**
- Search by: MRN, Name, DOB, or scan barcode on appointment card
- Scheduled exam details displayed for verification

#### Insurance Verification Display

**"Verify Eligibility" Button Action:**
- Triggers HL7 270 Eligibility Inquiry to clearinghouse
- Response time: 3-5 seconds (within 10 seconds max)

**HL7 271 Eligibility Response Display:**

**Coverage Status with Color Coding:**
- Green = Active
- Red = Inactive
- Yellow = Pending

**Benefits Display:**
- Coverage Status: **Active**
- Benefits: MRI covered with 80% coinsurance after deductible
- Copay: $50
- Deductible Status: $500 remaining
- Authorization Required: No (for this exam type)

**Action Items:**
- Collect copay field with payment entry (amount, method: cash/card/check)
- Receipt generation and printing for patient

#### Digital Consent Management UI

**Tablet Interface Elements:**

**Pre-populated Consent Form Fields:**
- Patient name
- DOB
- Exam type
- Contrast usage disclosure (if contrast exam)
- Privacy notice (HIPAA)
- Date

**Signature Capture:**
- Digital signature capture area (stylus or finger input)
- Timestamp auto-captured
- Signature stored with timestamp

**Multi-language Support:**
- Language selector (English, Spanish, Chinese, etc.)

**Security Features:**
- Encrypted transmission (TLS 1.2+) from tablet to RIS
- Audit log: Who presented consent, when patient signed, IP address of tablet

**Output:**
- Consent PDF generated and attached to patient record
- HIPAA-compliant storage

#### Status Update Button

**"Mark Patient as Arrived" Button:**

**Triggered Automated Workflows:**
- Push patient data to DICOM Modality Worklist (MWL)
- Notify technologist via dashboard update: "Patient ready in waiting room"
- Update order status tracker (visible to referring physician)

### Step 3: DICOM Modality Worklist Push

**DICOM MWL Data Tags Sent:**
- **(0010,0010)** Patient's Name: MILLER^SARAH^J
- **(0010,0020)** Patient ID (MRN): 123456789
- **(0010,0030)** Patient's Birth Date: 19840215
- **(0010,0040)** Patient's Sex: F
- **(0008,0050)** Accession Number: RIS202604290001 (unique exam ID)
- **(0040,0100)** Scheduled Procedure Step Sequence:
  - **(0040,0001)** Scheduled Station AE Title: MRI_SUITE_A
  - **(0040,0002)** Scheduled Procedure Step Start Date: 20260429
  - **(0040,0003)** Scheduled Procedure Step Start Time: 140000 (2:00 PM)
  - **(0008,0060)** Modality: MR
  - **(0040,0007)** Scheduled Procedure Step Description: MRI LUMBAR SPINE WITHOUT CONTRAST
- **(0008,0090)** Referring Physician's Name: JOHNSON^ROBERT^T

**Accession Number Format:** RIS[YYYYMMDD][sequence]

**Success Criteria:**
- Scheduling completed in <3 minutes per exam
- Eligibility verification response within 5 seconds
- Digital consent capture 100% (no paper forms)
- DICOM MWL data available at modality within 1 minute of "Arrived" status

---

## Journey 3: Technologist - "The Image Capture"

### Step 1: Worklist Consumption - DICOM Worklist Display

**Technologist Worklist Interface:**

**Table Columns Displayed:**
- Patient Name: MILLER, SARAH J
- MRN (Patient ID): 123456789
- Exam Type: MRI LUMBAR SPINE WITHOUT CONTRAST
- Scheduled Time: 2:00 PM
- Accession Number: RIS202604290001

**Workflow:**
- MRI scanner console displays DICOM Worklist (pulled from RIS MWL server)
- Single click to select patient from worklist
- Patient demographics auto-populate in modality console from DICOM MWL
- **No manual typing required → Zero risk of typo/wrong-patient error**

**Auto-populated Fields:**
- Name
- DOB
- MRN
- Sex

### Step 2: Exam Documentation - Tech Worksheet

**Tech Worksheet Interface:**
- Web-based or tablet-based interface
- Accessible during exam

**Pre-populated Fields:**
- Patient name
- Accession number
- Exam type
- Standard fields for specific protocol (e.g., lumbar MRI protocol)

#### Form Fields for Documentation:

**Contrast Usage Section:**
- Contrast Used: Yes/No dropdown
- If Yes:
  - Agent Type: [dropdown/text]
  - Volume: [number] mL
  - Lot Number: [text]
  - Injection Site: [text]
  - Administration Route: IV, Oral (dropdown)

**Patient Condition Section:**
- Patient Cooperation: [dropdown] Good, Fair, Poor
- Motion Artifacts: None, Minimal, Moderate, Severe
- Claustrophobia: None reported, Mild, Moderate, Severe
- Anxiety: [dropdown/text]

**Exam Timing Section:**
- Exam Start Time: 2:05 PM (auto-captured when exam selected from worklist)
- Exam End Time: 2:50 PM (entered when clicking "Complete Exam")

**Image Quality Section:**
- Image Quality: Diagnostic / Non-diagnostic (radio buttons)
- Technical Notes: [free text field] "Standard lumbar protocol, all sequences completed"

**Adverse Events Section:**
- Adverse Reaction: None / Yes (checkbox)
- If Yes:
  - Severity: Mild / Moderate / Severe (dropdown)
  - Description: [text area]
  - Actions Taken: [text area]

**Auto-save Feature:**
- Worksheet auto-saves every 30 seconds to prevent data loss

**Completion Button:**
- "Complete Exam" button triggers automated hand-off workflow

**Tech Worksheet Storage:**
- Stored in RIS database, linked to accession number

### Step 3: Automated Hand-Off to Radiologist

**"Complete Exam" Button Triggers:**

1. **DICOM Image Storage Verification:**
   - MRI modality sends DICOM images to PACS via C-STORE
   - PACS confirms receipt via Storage Commitment
   - RIS queries PACS: "Are images for accession RIS202604290001 available?"
   - PACS responds: "Yes, 240 images stored successfully"

2. **Radiologist Notification:**
   - RIS updates exam status: "Ready for Reading"
   - Exam added to Radiologist Worklist
   - If AI Triage enabled: AI analyzes images for critical findings
   - If critical finding detected: Push notification sent to radiologist ("STAT case: Suspected disc herniation with nerve compression")
   - If routine: Exam appears in chronological worklist

3. **Status Update Display:**
   - Order status tracker updated: "Exam Complete, Awaiting Radiologist Review"
   - Referring physician can see updated status in Order Tracker

**Success Criteria:**
- Zero manual patient data entry at modality (100% DICOM MWL usage)
- Tech Worksheet completion time <2 minutes
- Images available in PACS within 5 minutes of exam completion
- Radiologist notification within 1 minute of image availability
- All automated steps complete within 2 minutes of "Complete Exam" click

---

## Journey 4: Radiologist - "The Interpretation"

### Step 1: Smart Worklist with AI Triage

**Radiologist Worklist Interface:**

**Worklist Table Columns:**
- Priority Badge (color-coded)
- Patient Name
- MRN
- Exam Type
- Modality
- Scheduled Time / Exam Complete Time
- Clinical Indication
- Ordering Physician
- Status

**AI Priority Scoring System (1-5):**

**Priority 5 (Critical):**
- Display: Red highlight, top of worklist
- Icon: Red badge
- Example: CT HEAD - Suspected stroke (AI detected large vessel occlusion)
- Push notification sent to radiologist

**Priority 4 (Urgent):**
- Display: Orange highlight
- Example: CT CHEST - STAT order from ED (suspected PE)
- Example: X-RAY CHEST - Portable ICU (rule out pneumothorax)

**Priority 3 (Routine+):**
- Display: Yellow highlight
- Example: MRI LUMBAR SPINE - Inpatient, ordered yesterday

**Priority 2 (Routine):**
- Display: Green highlight
- Example: MRI LUMBAR SPINE - Outpatient (routine outpatient exams)

**Priority 1 (Low):**
- Display: Gray
- Example: Teaching cases, research

**AI Triage Algorithm Inputs:**
- Exam metadata: Modality, body part, clinical indication, ordering department, patient class
- AI analysis: Computer vision model detected ICH/LVO/PE/pneumothorax (probability scores)
- Order priority: STAT, URGENT, ROUTINE
- Patient context: Age, inpatient vs outpatient, prior critical findings

**Scoring Logic:**
- STAT order + AI critical finding = Priority 5
- STAT order without AI finding OR AI finding on routine order = Priority 4
- Inpatient OR approaching TAT SLA = Priority 3
- Routine outpatient = Priority 2
- Teaching cases, research = Priority 1

**Worklist Features:**
- Sorted by priority score (highest first) with color coding
- Real-time updates as new exams arrive
- Filter by: Priority, Modality, Body part, Date range, Ordering physician
- Subspecialty routing: Neuro exams → neuroradiologist, MSK → MSK radiologist
- Load balancing: Distribute exams across available radiologists

### Step 2: 3-Pane Reporting Interface

#### Left Pane: Clinical Context

**Patient Demographics Display:**
- Patient Name: Sarah Miller
- Age/Sex: 42F
- MRN: 123456789

**Order Information:**
- Clinical Indication: "Low back pain with radiculopathy, duration 8 weeks"
- Ordering Physician: Dr. Robert Johnson, Primary Care
- Contact info for physician

**Relevant History (Pulled from EMR via HL7 ADT or FHIR API):**
- Chief Complaint: Lower back pain radiating to left leg
- Physical Exam: Positive straight leg raise on left
- Medications: Ibuprofen 800mg TID
- Allergies: No known drug allergies

**Prior Imaging (Query to PACS via DICOM C-FIND):**
- X-RAY LUMBAR SPINE - 6 months ago: "Mild degenerative changes"
- Link to prior study (click to view comparison images)
- Display list of prior studies with date and modality

**Lab Results (Optional, if integrated):**
- Recent labs: ESR 15 (normal)

**Features:**
- Side-by-side comparison: Current study vs. prior study
- Click to view prior study images in PACS viewer

#### Middle Pane: PACS Viewer

**Integration:**
- Embedded PACS Viewer via DICOM Web WADO-RS or iFrame integration

**Image Display:**
- Displays MRI Lumbar Spine images:
  - Sagittal T1, T2, STIR sequences
  - Axial T2 sequences through disc levels
- All series and instances for current exam

**Viewer Tools:**
- Window/Level adjustment
- Zoom, Pan, Rotate, Flip
- Measurements: Linear distance, Angle, Area, Volume (measure disc herniation size)
- Annotations: Arrow (pointing to herniation), Circle, Text label
- Multi-planar reconstruction (MPR)
- Cine mode for multi-phase or dynamic studies
- Key image capture and export

**Prior Comparison Features:**
- Side-by-side view: Current study vs. 6-month-old X-ray
- Synchronized scrolling between current and prior

#### Right Pane: Structured Reporting with Voice-to-Text

**Report Template Selection:**
- "MRI Lumbar Spine" selected automatically based on exam type
- Template library with 100+ radiology report templates (organized by body part and modality)

**Pre-populated Sections:**
- HISTORY
- TECHNIQUE
- COMPARISON
- FINDINGS
- IMPRESSION

**Voice Dictation Features:**

**Activation Methods:**
- Foot pedal
- Microphone button
- Voice command

**Voice Input Example:**
"History: Forty-two-year-old female with low back pain and left lower extremity radiculopathy.

Technique: MRI lumbar spine without contrast. Sagittal T1, T2, and STIR, and axial T2 sequences.

Findings: The vertebral bodies are normal in height and alignment. There is normal bone marrow signal.

At L4-L5, there is a large left paracentral disc herniation measuring 8 millimeters, causing moderate left lateral recess stenosis and impingement of the left L5 nerve root.

At L5-S1, there is a small central disc bulge without significant stenosis.

No other significant disc abnormalities. The conus medullaris terminates normally at L1.

Impression: Large left paracentral disc herniation at L4-L5 with left L5 nerve root impingement, correlates with clinical symptoms. Recommend clinical correlation and consideration of neurosurgical evaluation."

**Voice-to-Text Processing:**

**Real-time Transcription:**
- Speech transmitted to voice recognition engine (AWS Transcribe Medical, Azure Speech, or Nuance Dragon Medical)
- Real-time transcription appears in report editor
- Latency <500ms

**Medical Terminology Accuracy >99%:**
- "forty-two-year-old" → "42-year-old"
- "eight millimeters" → "8 mm"
- "L4-L5" → "L4-L5" (anatomical level preserved)

**Section Detection:**
- "History:" → Creates **HISTORY** section
- "Technique:" → Creates **TECHNIQUE** section
- "Findings:" → Creates **FINDINGS** section
- "Impression:" → Creates **IMPRESSION** section
- Auto-formatting applied

**Voice Commands:**
- "New paragraph"
- "Delete last sentence"
- "Insert normal [exam type] template"
- "Insert measurement" (pulls value from PACS measurement tool)

**Additional Features:**
- Free-text entry for manual typing
- Macros for common phrases: "Normal chest X-ray", "No acute intracranial abnormality"
- Auto-population from prior report (comparison section)
- Spelling and grammar check with medical terminology dictionary
- Report preview before signing
- Speaker adaptation: Learn individual radiologist's voice over time

### Step 3: Digital Signature and Result Transmission

#### Digital Signature Workflow

**Review and Sign:**
- Radiologist reviews transcribed text
- Makes minor edits (corrections, additions)
- Clicks "Sign Report" button

**Two-Factor Authentication:**
- Password + security token (or biometric)

**Digital Signature Applied:**
- "Signed by Rajesh Singh, MD on 2026-04-29 at 15:30:00"
- Timestamp with radiologist name/NPI
- Report status changes from "Draft" to "Final"
- Generate report PDF with letterhead and signature
- Prevent editing of signed report (addendum workflow for corrections)

#### Automated HL7 ORU Message Generation

**HL7 ORU^R01 (Observation Result) Message Segments:**

- **MSH Segment:** Message header (sender: RIS, receiver: EMR, message type: ORU^R01)
- **PID Segment:** Patient demographics (MRN, name, DOB, sex)
- **ORC Segment:** Order control (status: Completed)
- **OBR Segment:** Observation request (accession number, exam type, exam date, result status: Final, radiologist NPI)
- **OBX Segments:** Observation results (report text in multiple OBX segments)
  - OBX|1|FT|REPORT^HISTORY||History: 42-year-old female with low back pain and left lower extremity radiculopathy.
  - OBX|2|FT|REPORT^TECHNIQUE||Technique: MRI lumbar spine without contrast...
  - OBX|3|FT|REPORT^FINDINGS||Findings: The vertebral bodies are normal in height...
  - OBX|4|FT|REPORT^IMPRESSION||Impression: Large left paracentral disc herniation at L4-L5...

**Message Delivery:**
- HL7 message sent to Interface Engine within 1 minute of signing
- Interface Engine routes message to EMR
- EMR receives message, report appears in patient chart within 5 minutes
- Retry failed ORU delivery with exponential backoff (3 attempts)
- Alert admin if ORU delivery fails after 3 attempts

#### Billing Queue Update

**Automatic Update:**
- RIS updates billing queue: Exam status = "Signed, Ready for Coding"
- Notification sent to billing specialist

#### Critical Result Notification Workflow

**If Report Contains Critical Findings:**

**Checkbox:** Radiologist marks report as "Critical Finding"

**Communication Workflow:**
- System prompts radiologist to document communication attempt with referring physician
- Phone call requirement documented
- Document: Date/time and outcome (reached physician, left voicemail, spoke with covering physician)
- Example tracking: "Dr. Singh attempted to contact Dr. Johnson on 2026-04-29 at 15:35, left voicemail"

**Escalation:**
- If no acknowledgment within 30 minutes: Send reminder to radiologist
- If no contact after 1 hour: Alert department chief or compliance officer
- Audit log of all critical result communications

**Success Criteria:**
- Critical cases reviewed within 15 minutes of image availability
- Single 3-pane interface (no context switching between systems)
- Voice dictation accuracy >99% for medical terminology
- Report delivery to EMR within 5 minutes of signature
- Average reporting time <5 minutes per routine exam

#### Addendum Workflow

**"Create Addendum" Button:**
- Available for signed reports
- Original report preserved
- Addendum added as new section with timestamp
- Addendum requires digital signature
- New HL7 ORU message sent to EMR with addendum (status: Corrected)

---

## Journey 5: Billing/Admin - "The Revenue Cycle"

### Step 1: AI-Powered Coding Assistance - CPT/ICD-10 Coding Panel

#### Billing Queue Display

**Queue Interface:**
- Table showing all signed reports awaiting coding
- Columns: Patient Name, MRN, Exam Type, Report Date, Status

**Workflow:**
- Billing specialist clicks on report to view NLP coding suggestions

#### NLP Coding Engine Analysis Display

**Input Analyzed:**
- Full report text (History, Technique, Findings, Impression)

**NLP Processing Display:**
- Extract body part: "lumbar spine"
- Extract modality: "MRI"
- Extract contrast: "without contrast"
- Extract findings: "disc herniation", "nerve root impingement"
- Extract clinical indication: "low back pain", "radiculopathy"

#### AI Suggested Codes Display Panel

**CPT Codes (Procedure Codes) Section:**

**Display Format:**
- **72148** - MRI LUMBAR SPINE WITHOUT CONTRAST
  - Confidence: **High (95%)** (color-coded: High >90%, Medium 70-90%, Low <70%)
  - Rationale: Report states "MRI lumbar spine without contrast"
  - Expected Reimbursement: $450 (Medicare rate)

**ICD-10 Codes (Diagnosis Codes) Section:**

**Display Format:**
- **M51.16** - Intervertebral disc disorders with radiculopathy, lumbar region
  - Confidence: **High (92%)**
  - Rationale: Report impression states "disc herniation" and indication states "radiculopathy"
  
- **M54.5** - Low back pain
  - Confidence: **Medium (78%)**
  - Rationale: Clinical indication mentions "low back pain"

#### Code Validation Display

**Validation Results:**
- CPT-ICD-10 compatibility: ✅ Compatible (ICD-10 codes support medical necessity for MRI)
- Payer-specific rules: ✅ No pre-authorization required for this payer
- Modifier suggestions: None needed for this exam (display modifiers like -26 professional, -TC technical, -59 distinct service when applicable)

#### Billing Specialist Review Interface

**Action Buttons:**
- "Accept All" button
- Individual code selection/deselection
- Manual code search and selection if AI suggestions incorrect
- "Submit for Billing" button

**Additional Fields:**
- Notes field: "Large disc herniation, may require surgery"

**Search Interface for Manual Code Entry:**
- Search 900+ CPT codes
- Filter by body part, modality, specialty
- Code description display

#### Time Metrics Display

**Time Savings Indicator:**
- **Before AI Coding:** 5 minutes per report
- **With AI Coding:** 1 minute per report (30 seconds review + 30 seconds accept)
- **Daily Savings:** 45 reports × 4 minutes = 180 minutes (3 hours) saved per day

**Coding Time Target:** <1 minute per report with AI assistance

#### Claim Generation Display

**Claim Summary Before Submission:**
- Patient demographics and insurance info
- CPT code: 72148
- ICD-10 codes: M51.16 (primary), M54.5 (secondary)
- Radiologist NPI and facility information
- Exam date and report date
- Expected reimbursement: $450

**Submission:**
- Claim submitted electronically to clearinghouse (HIPAA 837 transaction)
- Receive 997 acknowledgment (claim received)
- Receive 277 status update (claim accepted/denied)

#### Claim Status Tracking

**Status Display:**
- Submitted
- Accepted
- Denied
- Paid
- Appealed

**Denial Management Workflow:**
- Identify denial reason
- Assign to billing specialist
- Track appeal process

**Target Metrics:**
- Clean claims rate: >95% on first submission
- Track coding accuracy rate (AI suggestions accepted vs. modified)

### Step 2: Analytics Dashboard - Practice Manager View

#### Dashboard Overview Controls

**Top Controls:**
- **Date Range Selector:** Last 7 days, 30 days, 90 days, custom range (default: Last 30 Days)
- **Facility Filter:** All Sites, or specific location selector
- **Export Button:** PDF, Excel, CSV
- **Schedule automated dashboard email delivery:** Daily, Weekly, Monthly

**Refresh Settings:**
- Real-time data refresh (updates every 5 minutes)
- Dashboard load time <3 seconds

#### Key Performance Indicators (Top Cards Display)

**KPI Card 1: Exam Volume**
- **Total Exams:** 2,450
- **Trend:** ▲ 8% vs. prior month (with arrow indicator)
- **Breakdown by Modality:**
  - MRI (35%)
  - CT (30%)
  - X-Ray (25%)
  - Ultrasound (10%)

**KPI Card 2: Report Turnaround Time (TAT)**
- **Average TAT (Routine):** 9.5 hours
  - Target: <12 hours
  - Status: ✅ Meeting target
- **STAT TAT:** 28 minutes (average)
  - Target: <1 hour
  - Status: ✅ Meeting target

**KPI Card 3: Modality Utilization**
- **MRI:** 82% capacity
- **CT:** 75% capacity
- **X-Ray:** 68% capacity
- **Ultrasound:** 71% capacity
- **Overall:** 76% (Target: >80%)

**KPI Card 4: No-Show Rate**
- **Overall:** 12%
- **Breakdown:**
  - MRI: 15% (highest)
  - CT: 10%
  - X-Ray: 8%
  - Ultrasound: 9%
- **Target:** <10%
- **Status:** ⚠️ Needs improvement

**KPI Card 5: Clean Claims Rate**
- **First Pass Acceptance:** 96%
- **Target:** >95%
- **Status:** ✅ Meeting target
- **Claim Denials:** 4%
  - Coding errors: 2%
  - Eligibility issues: 1%
  - Other: 1%

**KPI Card 6: Revenue Metrics**
- **Total Collections:** $1,125,000
- **Days in A/R:** 28 days
- **Target:** <30 days
- **Status:** ✅ Meeting target

#### Detailed Analytics Sections

**Section 1: No-Show Analysis**

**Chart Type:** Bar graph showing no-show rate by modality

**Insights Display:**
- MRI has highest no-show rate (15%)
- Afternoon appointments have higher no-show rate than morning
- Patients with phone reminders: 8% no-show
- Without reminders: 22% no-show

**Recommendation Display:**
- "Implement automated SMS/email reminders 48 hours and 24 hours before appointment"

**Additional Metrics:**
- No-show rate by time of day
- No-show rate with/without reminders
- Patient demographics correlation

**Section 2: Turnaround Time Breakdown**

**Chart Type:** Line graph showing average TAT over last 30 days

**Breakdown by Stage Display:**
- Exam Complete → Images in PACS: 8 minutes (average)
- Images in PACS → Radiologist Starts Reading: 4.2 hours
- Radiologist Starts → Report Signed: 12 minutes
- Report Signed → Result Delivered to EMR: 3 minutes

**Bottleneck Identification:**
- Visual highlighting of slowest stage
- **Bottleneck:** Images waiting in worklist for 4.2 hours (radiologist availability constraint)

**Recommendation Display:**
- "Hire additional radiologist or implement teleradiology for overflow"

**Section 3: Referral Pattern Analysis**

**Table Display:** Top 10 referring physicians by exam volume
- Dr. Robert Johnson (Primary Care): 145 exams (6% of total)
- Dr. Emily Williams (Orthopedics): 128 exams (5% of total)
- Dr. Michael Chen (Neurology): 112 exams (5% of total)

**Chart Type:** Heatmap showing which specialties order which modalities
- Orthopedics: Heavily MRI (joint imaging)
- Primary Care: Balanced across all modalities
- Neurology: MRI and CT (brain/spine imaging)

**Insights Display:**
- Top 20 referring physicians generate 40% of exam volume
- Relationship management focus areas identified

**Additional Metrics:**
- Exam types ordered by specialty
- Referral trend over time
- Physician engagement score

**Section 4: Radiologist Productivity**

**Table Display:** Radiologist performance metrics

| Radiologist | Exams/Day | Avg TAT | Clean Claim Rate | Voice-to-Text Usage |
|------------|-----------|---------|------------------|---------------------|
| Dr. Rajesh Singh | 95 | 10.2 min | 98% | High |
| Dr. Lisa Nguyen | 88 | 11.5 min | 96% | High |
| Dr. James Patterson | 82 | 13.8 min | 94% | Medium |

**Insight Display:**
- Dr. Singh is most productive
- Dr. Patterson may need additional training or voice-to-text optimization

**Section 5: Financial Performance**

**Chart Type:** Revenue by modality over time (bar/line chart)
- MRI: $395,000 (35% of revenue)
- CT: $338,000 (30% of revenue)
- X-Ray: $225,000 (20% of revenue)
- Ultrasound: $168,000 (15% of revenue)

**Chart Type:** Collections rate by payer (bar chart)
- Medicare: 97% collection rate
- Commercial Insurance: 96% collection rate
- Medicaid: 89% collection rate (lower due to eligibility issues)
- Self-Pay: 62% collection rate

**Additional Metrics:**
- Payer mix analysis
- Denied claim value tracking

#### Dashboard Interaction Features

**Drill-down Capability:**
- Click on chart to see underlying data
- Filter and explore specific data points

**Export and Sharing:**
- "Export Dashboard" button → PDF generated
- Share with executive team functionality
- Automated email delivery scheduling

**Success Criteria:**
- Analytics dashboard accessible 24/7 with <3 second load time
- Custom reports exportable in multiple formats (PDF, Excel, CSV)
- Operational insights drive continuous improvement

---

## Section 5: Functional Requirements - Detailed UI Specifications (P0 Features)

### 5.1 Referring Physician Portal

#### 5.1.1 Order Entry (P0)

**REQ-RP-001:** Web-based order entry interface accessible via browser or embedded in EMR

**REQ-RP-002:** Patient search by MRN, name, DOB, or SSN with fuzzy matching

**REQ-RP-003:** Exam type selection with search and categorization (by body part, modality, specialty)

**REQ-RP-004:** Clinical indication entry (free text, min 10 characters required)

**REQ-RP-005:** Priority selection (STAT, URGENT, ROUTINE)

**REQ-RP-006:** Order preview and confirmation screen before submission

#### 5.1.2 AI Appropriateness Scoring (P0)

**REQ-RP-007:** Real-time appropriateness check triggered on exam type selection

**REQ-RP-008:** Display appropriateness score (1-9 scale) with color coding (green 7-9, yellow 4-6, red 1-3)

**REQ-RP-009:** Show alternative exam suggestions if ordered exam scored <7

**REQ-RP-010:** Display rationale for appropriateness score with reference to clinical guidelines

**REQ-RP-011:** Allow physician to override low appropriateness score with documented justification

**REQ-RP-012:** Appropriateness check response time <3 seconds

#### 5.1.3 Real-Time Order Tracking (P0)

**REQ-RP-013:** "My Orders" dashboard showing all orders placed by physician

**REQ-RP-014:** Status tracker with 5 stages: Order Placed, Scheduled, Patient Arrived, Exam Complete, Report Signed

**REQ-RP-015:** Real-time status updates visible within 30 seconds of state change

**REQ-RP-016:** Push notifications for report availability (email, SMS, in-app)

**REQ-RP-017:** Direct link to view signed report from order tracker

**REQ-RP-018:** Filter orders by status, date range, patient, exam type

### 5.2 Front Desk Portal

#### 5.2.1 Intelligent Scheduling - 3-Pane Interface (P0)

**Left Pane: Patient Demographics & Insurance**

**REQ-FD-001:** Patient search by MRN, name, DOB, phone with fuzzy matching

**REQ-FD-002:** Display patient demographics: Name, DOB, MRN, Address, Phone, Email

**REQ-FD-003:** Display insurance information: Primary/Secondary payer, Policy/Group numbers, Authorization number

**REQ-FD-004:** Edit patient demographics with validation (required fields, format checks)

**REQ-FD-005:** Add new patient with demographics entry form

**Middle Pane: Modality Calendar**

**REQ-FD-006:** Visual calendar showing all modalities (MRI, CT, X-Ray, Ultrasound, etc.)

**REQ-FD-007:** Color-coded by modality type with legend

**REQ-FD-008:** Available slots displayed as white, booked slots as gray/colored

**REQ-FD-009:** Hover tooltip showing slot details: Patient name, exam type, tech assigned

**REQ-FD-010:** Drag-and-drop scheduling from right pane suggestions to calendar slot

**REQ-FD-011:** Click-to-book scheduling with confirmation dialog

**REQ-FD-012:** Conflict detection prevents double-booking same modality

**REQ-FD-013:** Prep time requirements highlighted (e.g., fasting for abdominal CT)

**REQ-FD-014:** Filter calendar by modality type, date range, location

**REQ-FD-015:** Week view, day view, and month view options

**Right Pane: AI Scheduling Suggestions**

**REQ-FD-016:** AI engine analyzes exam type, modality availability, historical duration data

**REQ-FD-017:** Display top 3 recommended time slots with rationale

**REQ-FD-018:** Show recommendation reason: "Optimal: No conflicts, full time window", "Good: Efficient back-to-back scheduling"

**REQ-FD-019:** AI suggestions update in real-time as calendar changes

**REQ-FD-020:** Allow manual time slot selection if AI suggestions not suitable

#### 5.2.2 Insurance Eligibility Verification (P0)

**REQ-FD-021:** "Verify Eligibility" button triggers real-time HL7 270 transaction

**REQ-FD-022:** Send 270 Eligibility Inquiry to clearinghouse with patient demographics, insurance ID, service date, provider NPI

**REQ-FD-023:** Receive 271 Eligibility Response within 10 seconds

**REQ-FD-024:** Display eligibility results: Coverage Status (Active/Inactive/Pending), Benefits summary, Copay amount, Deductible status, Authorization requirements

**REQ-FD-025:** Color-coded status: Green for Active coverage, Red for Inactive, Yellow for Pending

**REQ-FD-026:** Store eligibility verification results in patient record with timestamp

**REQ-FD-027:** Alert if authorization required for exam type

**REQ-FD-028:** Support multiple clearinghouses (Change Healthcare, Waystar, Availity)

#### 5.2.3 Digital Check-In (P0)

**REQ-FD-029:** Patient search on arrival by MRN, name, DOB, or appointment barcode scan

**REQ-FD-030:** Display scheduled exam details for verification

**REQ-FD-031:** "Mark Patient as Arrived" button updates status

**REQ-FD-032:** Copay collection with payment entry (amount, method: cash/card/check)

**REQ-FD-033:** Receipt generation and printing for patient

**REQ-FD-034:** Automated notification to technologist when patient marked as arrived

#### 5.2.4 Digital Consent Management (P0)

**REQ-FD-035:** Tablet interface for patient consent form display

**REQ-FD-036:** Consent form pre-populated with patient name, DOB, exam type, date

**REQ-FD-037:** Contrast usage disclosure if contrast exam

**REQ-FD-038:** HIPAA privacy notice display with acknowledgment

**REQ-FD-039:** Digital signature capture (stylus or finger) with timestamp

**REQ-FD-040:** Generate consent PDF and attach to patient record

**REQ-FD-041:** Encrypted transmission (TLS 1.2+) from tablet to RIS

**REQ-FD-042:** Audit log: Who presented consent, when patient signed, IP address of tablet

**REQ-FD-043:** Multi-language consent forms (English, Spanish, Chinese, etc.)

#### 5.2.5 DICOM Modality Worklist (P0)

**REQ-FD-044:** Automatically push exam to DICOM Modality Worklist when patient marked as "Arrived"

**REQ-FD-045:** Generate unique Accession Number for each exam (format: RIS[YYYYMMDD][sequence])

**REQ-FD-046:** DICOM MWL includes required tags: Patient Name, Patient ID, DOB, Sex, Accession Number, Scheduled Procedure Step (Station AE Title, Start Date/Time, Modality, Description), Referring Physician Name

**REQ-FD-047:** Support DICOM C-FIND query from modalities

**REQ-FD-048:** MWL data available at modality within 1 minute of "Arrived" status

**REQ-FD-049:** Update MWL if schedule changes (reschedule, cancel)

### 5.3 Technologist Portal

#### 5.3.1 Worklist Consumption (P0)

**REQ-TECH-001:** DICOM Modality Worklist (MWL) server provides patient data to modalities

**REQ-TECH-002:** Technologist views worklist at modality console (data pulled via DICOM C-FIND)

**REQ-TECH-003:** Patient selection from worklist auto-populates demographics (no manual entry)

**REQ-TECH-004:** Worklist displays: Patient Name, MRN, Exam Type, Scheduled Time, Accession Number

#### 5.3.2 Tech Worksheet (P0)

**REQ-TECH-005:** Web-based or tablet-based Tech Worksheet accessible during exam

**REQ-TECH-006:** Worksheet pre-populated with patient name, accession number, exam type

**REQ-TECH-007:** Contrast documentation fields: Agent type, Volume (mL), Lot number, Injection site, Administration route (IV, oral)

**REQ-TECH-008:** Patient condition fields: Cooperation level, Motion artifacts, Claustrophobia, Anxiety

**REQ-TECH-009:** Exam timing: Start time (auto-captured), End time (manual or auto on "Complete Exam")

**REQ-TECH-010:** Image quality assessment: Diagnostic/Non-diagnostic with technical notes field

**REQ-TECH-011:** Adverse event documentation: Adverse reaction checkbox, Severity (mild/moderate/severe), Description, Actions taken

**REQ-TECH-012:** Auto-save worksheet every 30 seconds to prevent data loss

**REQ-TECH-013:** Worksheet completion time <2 minutes

#### 5.3.3 Automated Hand-Off (P0)

**REQ-TECH-014:** "Complete Exam" button triggers automated hand-off workflow

**REQ-TECH-015:** Verify DICOM images stored in PACS via Storage Commitment

**REQ-TECH-016:** Query PACS: "Are images for accession [number] available?" with retry if not ready

**REQ-TECH-017:** Update exam status to "Ready for Reading" when images confirmed in PACS

**REQ-TECH-018:** Add exam to Radiologist Worklist automatically

**REQ-TECH-019:** If AI Triage enabled, send images to AI analysis API

**REQ-TECH-020:** Send push notification to radiologist if critical finding detected by AI

**REQ-TECH-021:** Update order status tracker: "Exam Complete, Awaiting Radiologist Review"

**REQ-TECH-022:** All automated steps complete within 2 minutes of "Complete Exam" click

### 5.4 Radiologist Portal

#### 5.4.1 AI-Powered Worklist (P0)

**REQ-RAD-001:** Radiologist worklist displays all pending exams

**REQ-RAD-002:** AI Triage Engine analyzes exams and assigns priority score (1-5)

**REQ-RAD-003:** Worklist sorted by priority score (highest first) with color coding (Priority 5 red, 4 orange, 3 yellow, 2 green, 1 gray)

**REQ-RAD-004:** AI Triage considers: Exam metadata (modality, body part, clinical indication), AI-detected findings (ICH, PE, pneumothorax, fracture), Order priority (STAT, URGENT, ROUTINE), Patient context (age, inpatient vs outpatient)

**REQ-RAD-005:** Push notification sent to radiologist for Priority 5 cases

**REQ-RAD-006:** Worklist updates in real-time as new exams arrive

**REQ-RAD-007:** Filter worklist by: Priority, Modality, Body part, Date range, Ordering physician

**REQ-RAD-008:** Subspecialty routing: Neuro exams routed to neuroradiologist, MSK to MSK radiologist

**REQ-RAD-009:** Load balancing: Distribute exams across available radiologists

#### 5.4.2 3-Pane Reporting Interface (P0)

**Left Pane: Clinical Context**

**REQ-RAD-010:** Display patient demographics: Name, Age, Sex, MRN

**REQ-RAD-011:** Display clinical indication from order

**REQ-RAD-012:** Display ordering physician name and contact info

**REQ-RAD-013:** Pull relevant patient history from EMR via HL7 ADT or FHIR API: Chief complaint, Physical exam findings, Medications, Allergies, Lab results

**REQ-RAD-014:** Query PACS for prior imaging studies via DICOM C-FIND

**REQ-RAD-015:** Display list of prior studies with date and modality

**REQ-RAD-016:** Click to view prior study images in PACS viewer

**REQ-RAD-017:** Side-by-side comparison: Current study vs. prior study

**Middle Pane: PACS Viewer**

**REQ-RAD-018:** Embedded PACS viewer via DICOM Web WADO-RS or iFrame integration

**REQ-RAD-019:** Display images for current exam (all series and instances)

**REQ-RAD-020:** Viewer tools: Window/Level, Zoom, Pan, Rotate, Flip

**REQ-RAD-021:** Measurement tools: Linear distance, Angle, Area, Volume

**REQ-RAD-022:** Annotation tools: Arrow, Circle, Text label

**REQ-RAD-023:** Multi-planar reconstruction (MPR) for CT/MRI

**REQ-RAD-024:** Cine mode for multi-phase or dynamic studies

**REQ-RAD-025:** Synchronized scrolling for side-by-side comparison

**REQ-RAD-026:** Key image capture and export

**Right Pane: Structured Reporting**

**REQ-RAD-027:** Report template selection based on exam type (auto-selected)

**REQ-RAD-028:** Template library with 100+ radiology report templates (organized by body part and modality)

**REQ-RAD-029:** Pre-populated sections: HISTORY, TECHNIQUE, COMPARISON, FINDINGS, IMPRESSION

**REQ-RAD-030:** Free-text entry for report content

**REQ-RAD-031:** Macros for common phrases: "Normal chest X-ray", "No acute intracranial abnormality"

**REQ-RAD-032:** Auto-population from prior report (comparison section)

**REQ-RAD-033:** Spelling and grammar check with medical terminology dictionary

**REQ-RAD-034:** Report preview before signing

#### 5.4.3 Voice-to-Text Integration (P0)

**REQ-RAD-035:** Voice recognition integration (AWS Transcribe Medical, Azure Speech, or Nuance Dragon Medical)

**REQ-RAD-036:** Activation via foot pedal, microphone button, or voice command

**REQ-RAD-037:** Real-time transcription with text appearing as radiologist speaks

**REQ-RAD-038:** Medical terminology accuracy >99%

**REQ-RAD-039:** Section detection: "History" creates HISTORY section, "Technique" creates TECHNIQUE section, etc.

**REQ-RAD-040:** Auto-formatting: "five point two centimeters" → "5.2 cm", "L4-L5" preserved

**REQ-RAD-041:** Voice commands: "New paragraph", "Delete last sentence", "Insert normal [exam type] template"

**REQ-RAD-042:** Measurement insertion: "Insert measurement" pulls value from PACS measurement tool

**REQ-RAD-043:** Speaker adaptation: Learn individual radiologist's voice over time

**REQ-RAD-044:** Latency <500ms (real-time transcription)

#### 5.4.4 Digital Signature and Report Finalization (P0)

**REQ-RAD-045:** Review report text before signing

**REQ-RAD-046:** Edit report after voice dictation (corrections, additions)

**REQ-RAD-047:** "Sign Report" button with two-factor authentication (password + token/biometric)

**REQ-RAD-048:** Digital signature applied with timestamp and radiologist name/NPI

**REQ-RAD-049:** Report status changes from "Draft" to "Final" on signing

**REQ-RAD-050:** Generate report PDF with letterhead and signature

**REQ-RAD-051:** Prevent editing of signed report (addendum workflow for corrections)

#### 5.4.6 Critical Result Notification (P0)

**REQ-RAD-058:** Radiologist marks report as "Critical Finding" via checkbox

**REQ-RAD-059:** System prompts radiologist to document communication attempt with referring physician

**REQ-RAD-060:** Critical result workflow: Phone call to physician, Document date/time and outcome (reached physician, left voicemail, spoke with covering physician)

**REQ-RAD-061:** If no acknowledgment within 30 minutes, send reminder to radiologist

**REQ-RAD-062:** Escalation workflow: If no contact after 1 hour, alert department chief or compliance officer

**REQ-RAD-063:** Audit log of all critical result communications

### 5.5 Billing/Admin Portal

#### 5.5.1 AI-Powered Medical Coding (P0)

**REQ-BILL-001:** Billing queue displays all signed reports awaiting coding

**REQ-BILL-002:** Click on report to view NLP coding suggestions

**REQ-BILL-003:** NLP engine analyzes report text and extracts: Body part, Modality, Contrast usage, Findings, Clinical indication

**REQ-BILL-004:** AI suggests CPT codes with confidence scores (High >90%, Medium 70-90%, Low <70%)

**REQ-BILL-005:** Display rationale for each CPT code suggestion (highlighted report text supporting code)

**REQ-BILL-006:** Expected reimbursement shown for each CPT code (Medicare rate)

**REQ-BILL-007:** AI suggests ICD-10 diagnosis codes with confidence scores

**REQ-BILL-008:** Display rationale for ICD-10 codes (findings and indication text)

**REQ-BILL-009:** CPT-ICD-10 compatibility validation (ensure diagnosis supports medical necessity)

**REQ-BILL-010:** Payer-specific rule checking (authorization requirements, coverage limitations)

**REQ-BILL-011:** Modifier code suggestions (-26 professional, -TC technical, -59 distinct service)

**REQ-BILL-012:** Billing specialist can accept, modify, or reject AI suggestions

**REQ-BILL-013:** Manual code search and selection if AI suggestions incorrect

**REQ-BILL-014:** Coding time target: <1 minute per report with AI assistance

**REQ-BILL-015:** Track coding accuracy rate (AI suggestions accepted vs. modified)

#### 5.5.3 Analytics Dashboard (P0)

**Key Performance Indicators**

**REQ-BILL-022:** Exam volume: Total exams, Breakdown by modality, Trend vs. prior period

**REQ-BILL-023:** Report turnaround time (TAT): Average TAT for routine and STAT exams, TAT by radiologist, TAT trend over time

**REQ-BILL-024:** Modality utilization: % capacity used per modality, Utilization trend, Target vs. actual

**REQ-BILL-025:** No-show rate: Overall and by modality, No-show trend, Comparison with/without reminders

**REQ-BILL-026:** Clean claims rate: First pass acceptance %, Denial reasons breakdown, Denial rate by payer

**REQ-BILL-027:** Revenue metrics: Total collections, Days in A/R, Revenue by modality, Collections rate by payer

**Detailed Analytics**

**REQ-BILL-028:** No-show analysis: No-show rate by time of day, No-show rate with/without reminders, Patient demographics correlation

**REQ-BILL-029:** TAT breakdown by stage: Exam complete → Images in PACS, Images in PACS → Reading started, Reading started → Report signed, Report signed → Result delivered

**REQ-BILL-030:** Bottleneck identification: Visual highlighting of slowest stage

**REQ-BILL-031:** Referral pattern analysis: Top referring physicians by volume, Exam types ordered by specialty, Referral trend over time, Physician engagement score

**REQ-BILL-032:** Radiologist productivity: Exams per day by radiologist, Average TAT by radiologist, Clean claim rate by radiologist (coding accuracy), Voice-to-text usage rate

**REQ-BILL-033:** Financial performance: Revenue by modality over time, Collections rate by payer, Payer mix analysis, Denied claim value tracking

**Dashboard Features**

**REQ-BILL-034:** Date range selector (last 7 days, 30 days, 90 days, custom range)

**REQ-BILL-035:** Facility/location filter for multi-site organizations

**REQ-BILL-036:** Export dashboard to PDF, Excel, CSV

**REQ-BILL-037:** Schedule automated dashboard email delivery (daily, weekly, monthly)

**REQ-BILL-038:** Drill-down capability: Click on chart to see underlying data

**REQ-BILL-039:** Dashboard load time <3 seconds

**REQ-BILL-040:** Real-time data refresh (updates every 5 minutes)

---

## Additional UI Specifications from Functional Requirements

### Notification Designs

**Push Notifications (P0):**
- Critical findings: "STAT case: Suspected disc herniation with nerve compression"
- Report availability: Push notification (if using mobile app)
- Patient arrival: "Patient ready in waiting room"
- Critical case alert: Push notification for Priority 5 cases

**Email Notifications (P0):**
- Report signed notification with report link
- Automated email reminder 24 hours before appointment

**SMS Notifications (P1):**
- Appointment reminder 48 hours before appointment
- Patient can confirm or reschedule via text reply

### Modal/Dialog Structures

**Confirmation Dialogs:**
- Order preview and confirmation screen before submission
- Click-to-book scheduling with confirmation dialog
- Schedule changes confirmation (reschedule, cancel)

**Authentication Modals:**
- Two-factor authentication for digital signature: Password + security token (or biometric)
- Login/logout with session timeout (15 minutes of inactivity)
- Re-authentication required after timeout

### Button Labels (P0 Features)

**Referring Physician Portal:**
- "Submit Order"
- "Order Preview"
- "View Report"

**Front Desk Portal:**
- "Verify Eligibility"
- "Mark Patient as Arrived"
- "Add New Patient"
- "Edit Demographics"

**Technologist Portal:**
- "Complete Exam"
- "Auto-save" (automatic every 30 seconds)

**Radiologist Portal:**
- "Sign Report"
- "Create Addendum"
- "Mark as Critical Finding"

**Billing Portal:**
- "Accept All" (AI suggested codes)
- "Submit for Billing"
- "Export Dashboard"

### Color Coding Standards

**Appropriateness Scores:**
- Green (7-9): Usually Appropriate
- Yellow (4-6): May Be Appropriate
- Red (1-3): Low appropriateness

**Insurance Eligibility Status:**
- Green: Active coverage
- Red: Inactive
- Yellow: Pending

**AI Priority Triage:**
- Priority 5: Red highlight
- Priority 4: Orange highlight
- Priority 3: Yellow highlight
- Priority 2: Green highlight
- Priority 1: Gray

**Status Indicators:**
- ✅ Checkmark: Completed stages
- 🕐 Clock: Pending stages
- ⚠️ Warning: Needs attention

### Form Validation Rules

**Order Entry:**
- Clinical indication: Minimum 10 characters required
- Required fields: Patient, Exam type, Clinical indication, Priority

**Patient Demographics:**
- Required fields enforcement
- Format checks: DOB (date format), Phone number (phone format), MRN (unique)

**Password Policy:**
- Minimum 8 characters (12+ recommended)
- Complexity: Uppercase, lowercase, number, special character
- Expiration every 90 days
- No password reuse (last 5)
- Account lockout after 5 failed attempts

### Session Management

**Timeout Settings:**
- Automatic session timeout after 15 minutes of inactivity
- Re-authentication required after timeout

**Emergency Access:**
- Break-the-glass access with justification required
- Automatically logged and flagged for review

---

**END OF EXTRACTION**
# API Contract Extraction: Enterprise Radiology Information System (RIS)

**Extracted from:** docs/api_specification.md (10,742 lines)
**Date:** 2026-05-05  
**Total Endpoints Extracted:** 46

---

## Table of Contents

1. [Authentication & User Management](#authentication--user-management) - 11 endpoints
2. [Patient Management](#patient-management) - 5 endpoints
3. [Order Management](#order-management) - 5 endpoints
4. [Scheduling & Appointments](#scheduling--appointments) - 5 endpoints
5. [Technologist/Exam](#technologistexam) - 4 endpoints
6. [Radiologist/Reporting](#radiologistreporting) - 6 endpoints
7. [Billing & Analytics](#billing--analytics) - 8 endpoints
8. [Health & System](#health--system) - 2 endpoints

---

## Authentication & User Management

**Total Endpoints:** 11

### 2.1 Login

**Endpoint:** `POST /api/v1/auth/login`

**Description:** Authenticates user with email/password, optionally validates MFA code, generates JWT access token and refresh token, creates session in Redis.

**Authentication:** None (public endpoint)

**Request Headers:**
```http
Content-Type: application/json
```

**Request Body Schema:**

| Field | Type | Required | Validation | Description |
|-------|------|----------|------------|-------------|
| email | String | Yes | Valid email format, max 255 characters | User email address |
| password | String | Yes | Min 1 character | User password |
| mfa_code | String | No | 6 digits | TOTP code (required for privileged roles) |

**Business Rules:**
1. Validates email exists and user is active (`is_active = TRUE`)
2. Verifies password using bcrypt hash comparison
3. For privileged roles (RADIOLOGIST, PRACTICE_MANAGER, SYSTEM_ADMINISTRATOR), MFA code is required if MFA enabled
4. Validates TOTP code with 30-second time window
5. Generates JWT access token with RS256 signature (60-minute expiration)
6. Generates refresh token UUID (7-day expiration)
7. Creates session record in Redis with 15-minute inactivity timeout
8. Updates `last_login` timestamp
9. Creates audit log entry for login event
10. Rate limiting: 5 failed attempts per 5 minutes per IP address

**Password Hashing:**
```python
import bcrypt
# Hash password
password_hash = bcrypt.hashpw(password.encode('utf-8'), bcrypt.gensalt())
# Verify password
is_valid = bcrypt.checkpw(password.encode('utf-8'), password_hash)
```

**JWT Token Structure:**
```json
{
  "header": {
    "alg": "RS256",
    "typ": "JWT"
  },
  "payload": {
    "sub": "550e8400-e29b-41d4-a716-446655440000",
    "email": "radiologist@example.com",
    "role": "RADIOLOGIST",
    "permissions": [
      "patients:read",
      "orders:read",
      "exams:read",
      "reports:read",
      "reports:create",
      "reports:update",
      "reports:sign",
      "reports:amend"
    ],
    "jti": "unique-token-id",
    "iat": 1714468800,
    "exp": 1714472400,
    "iss": "ris-auth-service",
    "aud": "ris-api"
  }
}
```

**Request Example:**
```json
{
  "email": "radiologist@example.com",
  "password": "SecurePassword123!",
  "mfa_code": "123456"
}
```

**Success Response (200 OK):**

**Response Body Schema:**

| Field | Type | Description |
|-------|------|-------------|
| access_token | String | JWT access token (RS256 signed) |
| refresh_token | String | UUID refresh token for token renewal |
| token_type | String | Always "Bearer" |
| expires_in | Integer | Access token expiration in seconds (3600) |
| user | Object | Authenticated user details |
| user.user_id | UUID | Unique user identifier |
| user.email | String | User email address |
| user.first_name | String | User first name |
| user.last_name | String | User last name |
| user.role | String | User RBAC role |
| user.permissions | Array[String] | Array of permission strings |
| user.mfa_enabled | Boolean | MFA enabled status |

**Response Example:**
```json
{
  "access_token": "eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiI1NTBlODQwMC1lMjliLTQxZDQtYTcxNi00NDY2NTU0NDAwMDAiLCJlbWFpbCI6InJhZGlvbG9naXN0QGV4YW1wbGUuY29tIiwicm9sZSI6IlJBRElPTE9HSVNUIiwicGVybWlzc2lvbnMiOlsicGF0aWVudHM6cmVhZCIsIm9yZGVyczpyZWFkIiwiZXhhbXM6cmVhZCIsInJlcG9ydHM6cmVhZCIsInJlcG9ydHM6Y3JlYXRlIiwicmVwb3J0czp1cGRhdGUiLCJyZXBvcnRzOnNpZ24iLCJyZXBvcnRzOmFtZW5kIl0sImp0aSI6ImFiYzEyMy14eXo3ODkiLCJpYXQiOjE3MTQ0Njg4MDAsImV4cCI6MTcxNDQ3MjQwMCwiaXNzIjoicmlzLWF1dGgtc2VydmljZSIsImF1ZCI6InJpcy1hcGkifQ.signature",
  "refresh_token": "b5c6d7e8-f9a0-1b2c-3d4e-5f6a7b8c9d0e",
  "token_type": "Bearer",
  "expires_in": 3600,
  "user": {
    "user_id": "550e8400-e29b-41d4-a716-446655440000",
    "email": "radiologist@example.com",
    "first_name": "Jane",
    "last_name": "Doe",
    "role": "RADIOLOGIST",
    "permissions": [
      "patients:read",
      "orders:read",
      "exams:read",
      "reports:read",
      "reports:create",
      "reports:update",
      "reports:sign",
      "reports:amend"
    ],
    "mfa_enabled": true
  }
}
```

**Error Responses:**

**400 Bad Request** - Invalid request data
```json
{
  "error": "ValidationError",
  "message": "Invalid email format",
  "details": {
    "field": "email",
    "value": "invalid-email"
  }
}
```

**401 Unauthorized** - Invalid credentials
```json
{
  "error": "Unauthorized",
  "message": "Invalid email or password"
}
```

**401 Unauthorized** - MFA code required
```json
{
  "error": "MFARequired",
  "message": "Multi-factor authentication code required for this role",
  "details": {
    "role": "RADIOLOGIST",
    "mfa_enabled": true
  }
}
```

**401 Unauthorized** - Invalid MFA code
```json
{
  "error": "Unauthorized",
  "message": "Invalid MFA code",
  "details": {
    "attempts_remaining": 4,
    "lockout_in_seconds": 0
  }
}
```

**403 Forbidden** - Account inactive
```json
{
  "error": "Forbidden",
  "message": "User account is inactive",
  "details": {
    "user_id": "550e8400-e29b-41d4-a716-446655440000",
    "is_active": false
  }
}
```

**429 Too Many Requests** - Rate limit exceeded
```json
{
  "error": "TooManyRequests",
  "message": "Too many failed login attempts",
  "details": {
    "retry_after_seconds": 300,
    "attempts": 5,
    "lockout_until": "2026-04-30T14:35:00Z"
  }
}
```

**500 Internal Server Error** - Server error
```json
{
  "error": "InternalServerError",
  "message": "Authentication service unavailable",
  "request_id": "req_hij234klm"
}
```

---

---

### 2.2 Logout

**Endpoint:** `POST /api/v1/auth/logout`

**Description:** Invalidates user session and adds tokens to Redis blacklist. Optionally revokes all user sessions.

**Authentication:** JWT Bearer token (required)

**Request Headers:**
```http
Authorization: Bearer {access_token}
Content-Type: application/json
```

**Request Body Schema:**

| Field | Type | Required | Default | Description |
|-------|------|----------|---------|-------------|
| session_id | UUID | No | Current session | Specific session to revoke |
| revoke_all_sessions | Boolean | No | false | Revoke all user sessions |

**Business Rules:**
1. Extracts user_id from JWT token
2. Adds current JWT token to Redis blacklist with TTL = remaining token lifetime
3. Deletes session record(s) from Redis
4. If `revoke_all_sessions = true`, deletes all sessions for user
5. Creates audit log entry for logout event
6. Returns count of logged out sessions

**Request Example:**
```json
{
  "revoke_all_sessions": false
}
```

**Success Response (200 OK):**

**Response Body Schema:**

| Field | Type | Description |
|-------|------|-------------|
| message | String | Success message |
| logged_out_sessions_count | Integer | Number of sessions terminated |

**Response Example:**
```json
{
  "message": "Successfully logged out",
  "logged_out_sessions_count": 1
}
```

**Response Example (Revoke All):**
```json
{
  "message": "Successfully logged out from all sessions",
  "logged_out_sessions_count": 3
}
```

**Error Responses:**

**401 Unauthorized** - Invalid or expired token
```json
{
  "error": "Unauthorized",
  "message": "Invalid or expired access token"
}
```

**500 Internal Server Error** - Server error
```json
{
  "error": "InternalServerError",
  "message": "Failed to logout",
  "request_id": "req_nop567qrs"
}
```

---

---

### 2.3 Refresh Token

**Endpoint:** `POST /api/v1/auth/refresh`

**Description:** Exchanges refresh token for new access token and refresh token. Implements token rotation for security.

**Authentication:** None (uses refresh token in body)

**Request Headers:**
```http
Content-Type: application/json
```

**Request Body Schema:**

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| refresh_token | UUID | Yes | Refresh token from login response |

**Business Rules:**
1. Validates refresh token exists in Redis
2. Checks token has not expired (7-day TTL)
3. Generates new JWT access token (60-minute expiration)
4. Generates new refresh token UUID (token rotation)
5. Blacklists old refresh token in Redis
6. Stores new refresh token in Redis
7. Updates session `last_activity` timestamp
8. Creates audit log entry

**Request Example:**
```json
{
  "refresh_token": "b5c6d7e8-f9a0-1b2c-3d4e-5f6a7b8c9d0e"
}
```

**Success Response (200 OK):**

**Response Body Schema:**

| Field | Type | Description |
|-------|------|-------------|
| access_token | String | New JWT access token |
| refresh_token | String | New refresh token UUID |
| token_type | String | Always "Bearer" |
| expires_in | Integer | Access token expiration in seconds (3600) |

**Response Example:**
```json
{
  "access_token": "eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiI1NTBlODQwMC1lMjliLTQxZDQtYTcxNi00NDY2NTU0NDAwMDAiLCJlbWFpbCI6InJhZGlvbG9naXN0QGV4YW1wbGUuY29tIiwicm9sZSI6IlJBRElPTE9HSVNUIiwicGVybWlzc2lvbnMiOlsicGF0aWVudHM6cmVhZCIsIm9yZGVyczpyZWFkIiwiZXhhbXM6cmVhZCIsInJlcG9ydHM6cmVhZCIsInJlcG9ydHM6Y3JlYXRlIiwicmVwb3J0czp1cGRhdGUiLCJyZXBvcnRzOnNpZ24iLCJyZXBvcnRzOmFtZW5kIl0sImp0aSI6ImRlZjQ1Ni1hYmMxMjMiLCJpYXQiOjE3MTQ0NzI0MDAsImV4cCI6MTcxNDQ3NjAwMCwiaXNzIjoicmlzLWF1dGgtc2VydmljZSIsImF1ZCI6InJpcy1hcGkifQ.new_signature",
  "refresh_token": "c6d7e8f9-a0b1-2c3d-4e5f-6a7b8c9d0e1f",
  "token_type": "Bearer",
  "expires_in": 3600
}
```

**Error Responses:**

**400 Bad Request** - Invalid request data
```json
{
  "error": "ValidationError",
  "message": "Invalid refresh token format",
  "details": {
    "field": "refresh_token",
    "expected": "UUID format"
  }
}
```

**401 Unauthorized** - Invalid or expired refresh token
```json
{
  "error": "Unauthorized",
  "message": "Invalid or expired refresh token"
}
```

**500 Internal Server Error** - Server error
```json
{
  "error": "InternalServerError",
  "message": "Failed to refresh token",
  "request_id": "req_tuv890wxy"
}
```

---

---

### 2.4 MFA Setup

**Endpoint:** `POST /api/v1/auth/mfa/setup`

**Description:** Generates TOTP secret, creates QR code for authenticator app enrollment, and provides backup codes for account recovery.

**Authentication:** JWT Bearer token (required)

**Request Headers:**
```http
Authorization: Bearer {access_token}
Content-Type: application/json
```

**Request Body Schema:**

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| user_id | UUID | Yes | User ID for MFA setup |
| current_password | String | Yes | Current password for verification |

**Business Rules:**
1. Verifies JWT token matches user_id in request
2. Validates current password using bcrypt
3. Generates 32-character Base32 TOTP secret
4. Creates QR code as base64-encoded PNG image (otpauth:// URL)
5. Generates 10 single-use backup codes (8 characters each)
6. Encrypts TOTP secret with Fernet (AES-256) before storing
7. Encrypts backup codes before storing
8. Sets `mfa_enabled = FALSE` (enabled after verification)
9. Creates audit log entry

**TOTP Configuration:**
- Algorithm: SHA1
- Digits: 6
- Time step: 30 seconds
- Issuer: "RIS" (Radiology Information System)

**Request Example:**
```json
{
  "user_id": "550e8400-e29b-41d4-a716-446655440000",
  "current_password": "SecurePassword123!"
}
```

**Success Response (200 OK):**

**Response Body Schema:**

| Field | Type | Description |
|-------|------|-------------|
| secret | String | Base32 TOTP secret (display to user) |
| qr_code | String | Base64-encoded PNG QR code image |
| backup_codes | Array[String] | Array of 10 backup codes |
| issuer | String | Issuer name for authenticator app |
| account_name | String | User email for authenticator app |

**Response Example:**
```json
{
  "secret": "JBSWY3DPEHPK3PXP",
  "qr_code": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "backup_codes": [
    "A1B2C3D4",
    "E5F6G7H8",
    "I9J0K1L2",
    "M3N4O5P6",
    "Q7R8S9T0",
    "U1V2W3X4",
    "Y5Z6A7B8",
    "C9D0E1F2",
    "G3H4I5J6",
    "K7L8M9N0"
  ],
  "issuer": "RIS",
  "account_name": "radiologist@example.com"
}
```

**Error Responses:**

**400 Bad Request** - Invalid request data
```json
{
  "error": "ValidationError",
  "message": "User ID mismatch",
  "details": {
    "jwt_user_id": "550e8400-e29b-41d4-a716-446655440000",
    "request_user_id": "660e8400-e29b-41d4-a716-446655440001"
  }
}
```

**401 Unauthorized** - Invalid password
```json
{
  "error": "Unauthorized",
  "message": "Current password is incorrect"
}
```

**401 Unauthorized** - Invalid or expired JWT token
```json
{
  "error": "Unauthorized",
  "message": "Invalid or expired access token"
}
```

**500 Internal Server Error** - Server error
```json
{
  "error": "InternalServerError",
  "message": "Failed to setup MFA",
  "request_id": "req_zab123cde"
}
```

---

---

### 2.5 MFA Verify

**Endpoint:** `POST /api/v1/auth/mfa/verify`

**Description:** Verifies TOTP code or backup code to complete MFA enrollment or validate during login.

**Authentication:** JWT Bearer token (required)

**Request Headers:**
```http
Authorization: Bearer {access_token}
Content-Type: application/json
```

**Request Body Schema:**

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| user_id | UUID | Yes | User ID for MFA verification |
| mfa_code | String | No | 6-digit TOTP code |
| backup_code | String | No | 8-character backup code |

**Business Rules:**
1. Requires either `mfa_code` OR `backup_code` (not both)
2. TOTP validation: 30-second time window, allows ±1 time step for clock skew
3. Backup code validation: single-use, marks as used after successful verification
4. Rate limiting: 5 attempts per minute per user
5. On successful verification during setup, sets `mfa_enabled = TRUE`
6. Creates audit log entry
7. Invalid attempts are logged for security monitoring

**Request Example (TOTP Code):**
```json
{
  "user_id": "550e8400-e29b-41d4-a716-446655440000",
  "mfa_code": "123456"
}
```

**Request Example (Backup Code):**
```json
{
  "user_id": "550e8400-e29b-41d4-a716-446655440000",
  "backup_code": "A1B2C3D4"
}
```

**Success Response (200 OK):**

**Response Body Schema:**

| Field | Type | Description |
|-------|------|-------------|
| verified | Boolean | Verification status (always true on success) |
| message | String | Success message |
| mfa_enabled | Boolean | MFA enabled status after verification |

**Response Example:**
```json
{
  "verified": true,
  "message": "MFA enabled successfully",
  "mfa_enabled": true
}
```

**Error Responses:**

**400 Bad Request** - Invalid request data
```json
{
  "error": "ValidationError",
  "message": "Either mfa_code or backup_code must be provided",
  "details": {
    "mfa_code": null,
    "backup_code": null
  }
}
```

**401 Unauthorized** - Invalid MFA code
```json
{
  "error": "Unauthorized",
  "message": "Invalid MFA code",
  "details": {
    "attempts_remaining": 4
  }
}
```

**401 Unauthorized** - Invalid backup code
```json
{
  "error": "Unauthorized",
  "message": "Invalid or already used backup code"
}
```

**429 Too Many Requests** - Rate limit exceeded
```json
{
  "error": "TooManyRequests",
  "message": "Too many MFA verification attempts",
  "details": {
    "retry_after_seconds": 60,
    "attempts": 5
  }
}
```

**500 Internal Server Error** - Server error
```json
{
  "error": "InternalServerError",
  "message": "Failed to verify MFA",
  "request_id": "req_fgh456ijk"
}
```

---

---

### 2.6 List Users

**Endpoint:** `GET /api/v1/users`

**Description:** Retrieves paginated list of users with filtering by role, active status, and search query.

**Authentication:** JWT Bearer token (required)

**Authorization:** Requires `users:read` permission (PRACTICE_MANAGER, SYSTEM_ADMINISTRATOR)

**Request Headers:**
```http
Authorization: Bearer {access_token}
```

**Query Parameters:**

| Parameter | Type | Required | Default | Validation | Description |
|-----------|------|----------|---------|------------|-------------|
| role | String | No | - | One of 7 RBAC roles | Filter by user role |
| is_active | Boolean | No | - | true/false | Filter by active status |
| search | String | No | - | Min 2 characters | Search email, first name, or last name |
| page | Integer | No | 1 | >= 1 | Page number |
| limit | Integer | No | 20 | 1-100 | Results per page |

**Business Rules:**
1. Results ordered by `last_name, first_name` ascending
2. Search performs case-insensitive partial match on email, first_name, last_name
3. Pagination: offset = (page - 1) * limit
4. Excludes password_hash and encrypted fields from response
5. Returns total count for pagination UI

**Request Example:**
```http
GET /api/v1/users?role=RADIOLOGIST&is_active=true&page=1&limit=20
Authorization: Bearer eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9...
```

**Success Response (200 OK):**

**Response Body Schema:**

| Field | Type | Description |
|-------|------|-------------|
| total_count | Integer | Total number of matching users |
| page | Integer | Current page number |
| limit | Integer | Results per page |
| total_pages | Integer | Total number of pages |
| items | Array[Object] | Array of user objects |
| items[].user_id | UUID | Unique user identifier |
| items[].email | String | User email address |
| items[].first_name | String | User first name |
| items[].last_name | String | User last name |
| items[].role | String | User RBAC role |
| items[].phone | String | Phone number (optional) |
| items[].license_number | String | Medical license number (optional) |
| items[].npi_number | String | National Provider Identifier (optional) |
| items[].mfa_enabled | Boolean | MFA enabled status |
| items[].is_active | Boolean | Active status |
| items[].last_login | String (ISO 8601) | Last login timestamp |
| items[].created_at | String (ISO 8601) | Account creation timestamp |

**Response Example:**
```json
{
  "total_count": 45,
  "page": 1,
  "limit": 20,
  "total_pages": 3,
  "items": [
    {
      "user_id": "550e8400-e29b-41d4-a716-446655440000",
      "email": "radiologist@example.com",
      "first_name": "Jane",
      "last_name": "Doe",
      "role": "RADIOLOGIST",
      "phone": "+1-555-0100",
      "license_number": "MD12345",
      "npi_number": "1234567890",
      "mfa_enabled": true,
      "is_active": true,
      "last_login": "2026-04-30T14:30:00Z",
      "created_at": "2025-01-15T10:00:00Z"
    },
    {
      "user_id": "551e8400-e29b-41d4-a716-446655440001",
      "email": "radiologist2@example.com",
      "first_name": "John",
      "last_name": "Smith",
      "role": "RADIOLOGIST",
      "phone": "+1-555-0101",
      "license_number": "MD67890",
      "npi_number": "0987654321",
      "mfa_enabled": true,
      "is_active": true,
      "last_login": "2026-04-30T13:45:00Z",
      "created_at": "2025-02-20T11:30:00Z"
    },
    {
      "user_id": "552e8400-e29b-41d4-a716-446655440002",
      "email": "radiologist3@example.com",
      "first_name": "Emily",
      "last_name": "Johnson",
      "role": "RADIOLOGIST",
      "phone": "+1-555-0102",
      "license_number": "MD11223",
      "npi_number": "1122334455",
      "mfa_enabled": true,
      "is_active": true,
      "last_login": "2026-04-29T16:20:00Z",
      "created_at": "2025-03-10T09:15:00Z"
    }
  ]
}
```

**Error Responses:**

**400 Bad Request** - Invalid query parameters
```json
{
  "error": "ValidationError",
  "message": "Invalid role value",
  "details": {
    "field": "role",
    "value": "INVALID_ROLE",
    "allowed_values": [
      "REFERRING_PHYSICIAN",
      "FRONT_DESK_ADMIN",
      "TECHNOLOGIST",
      "RADIOLOGIST",
      "BILLING_SPECIALIST",
      "PRACTICE_MANAGER",
      "SYSTEM_ADMINISTRATOR"
    ]
  }
}
```

**401 Unauthorized** - Invalid or expired JWT token
```json
{
  "error": "Unauthorized",
  "message": "Invalid or expired access token"
}
```

**403 Forbidden** - Insufficient permissions
```json
{
  "error": "Forbidden",
  "message": "User does not have 'users:read' permission"
}
```

**500 Internal Server Error** - Server error
```json
{
  "error": "InternalServerError",
  "message": "Failed to list users",
  "request_id": "req_lmn789opq"
}
```

---

---

### 2.7 Create User

**Endpoint:** `POST /api/v1/users`

**Description:** Creates new user account with role assignment, password complexity validation, and optional welcome email.

**Authentication:** JWT Bearer token (required)

**Authorization:** Requires `users:create` permission (PRACTICE_MANAGER, SYSTEM_ADMINISTRATOR)

**Request Headers:**
```http
Authorization: Bearer {access_token}
Content-Type: application/json
```

**Request Body Schema:**

| Field | Type | Required | Validation | Description |
|-------|------|----------|------------|-------------|
| email | String | Yes | Valid email format, unique, max 255 chars | User email address |
| password | String | Yes | Min 12 chars, complexity requirements | User password |
| first_name | String | Yes | Max 100 chars | User first name |
| last_name | String | Yes | Max 100 chars | User last name |
| role | String | Yes | One of 7 RBAC roles | User RBAC role |
| phone | String | No | Valid phone format | Phone number |
| license_number | String | No | Max 50 chars | Medical license (required for REFERRING_PHYSICIAN, RADIOLOGIST) |
| npi_number | String | No | 10 digits | National Provider Identifier (required for REFERRING_PHYSICIAN, RADIOLOGIST) |

**Password Complexity Requirements:**
1. Minimum 12 characters
2. At least one uppercase letter (A-Z)
3. At least one lowercase letter (a-z)
4. At least one digit (0-9)
5. At least one special character (!@#$%^&*()_+-=[]{}|;:,.<>?)

**Business Rules:**
1. Validates email uniqueness in database
2. Enforces password complexity requirements
3. Hashes password using bcrypt before storage
4. For REFERRING_PHYSICIAN and RADIOLOGIST roles, requires license_number and npi_number
5. Assigns default permissions based on role
6. Sets `is_active = TRUE` by default
7. Sends welcome email with temporary password reset link
8. Creates audit log entry
9. Returns user object without password_hash

**Request Example:**
```json
{
  "email": "newradiologist@example.com",
  "password": "SecurePassword123!",
  "first_name": "Michael",
  "last_name": "Chen",
  "role": "RADIOLOGIST",
  "phone": "+1-555-0103",
  "license_number": "MD99887",
  "npi_number": "9988776655"
}
```

**Success Response (201 Created):**

**Response Body Schema:**

| Field | Type | Description |
|-------|------|-------------|
| user_id | UUID | Unique user identifier |
| email | String | User email address |
| first_name | String | User first name |
| last_name | String | User last name |
| role | String | User RBAC role |
| phone | String | Phone number |
| license_number | String | Medical license number |
| npi_number | String | National Provider Identifier |
| mfa_enabled | Boolean | MFA enabled status (false for new users) |
| is_active | Boolean | Active status (true for new users) |
| created_at | String (ISO 8601) | Account creation timestamp |
| temporary_password_reset_required | Boolean | Whether password reset is required |

**Response Example:**
```json
{
  "user_id": "553e8400-e29b-41d4-a716-446655440003",
  "email": "newradiologist@example.com",
  "first_name": "Michael",
  "last_name": "Chen",
  "role": "RADIOLOGIST",
  "phone": "+1-555-0103",
  "license_number": "MD99887",
  "npi_number": "9988776655",
  "mfa_enabled": false,
  "is_active": true,
  "created_at": "2026-04-30T15:00:00Z",
  "temporary_password_reset_required": false
}
```

**Error Responses:**

**400 Bad Request** - Email already exists
```json
{
  "error": "ValidationError",
  "message": "Email already exists",
  "details": {
    "field": "email",
    "value": "newradiologist@example.com"
  }
}
```

**400 Bad Request** - Password complexity
```json
{
  "error": "ValidationError",
  "message": "Password does not meet complexity requirements",
  "details": {
    "requirements": [
      "Minimum 12 characters",
      "At least one uppercase letter",
      "At least one lowercase letter",
      "At least one digit",
      "At least one special character"
    ],
    "failures": [
      "No special character"
    ]
  }
}
```

**400 Bad Request** - Missing required fields
```json
{
  "error": "ValidationError",
  "message": "License number and NPI number required for RADIOLOGIST role",
  "details": {
    "role": "RADIOLOGIST",
    "missing_fields": ["license_number", "npi_number"]
  }
}
```

**401 Unauthorized** - Invalid or expired JWT token
```json
{
  "error": "Unauthorized",
  "message": "Invalid or expired access token"
}
```

**403 Forbidden** - Insufficient permissions
```json
{
  "error": "Forbidden",
  "message": "User does not have 'users:create' permission"
}
```

**500 Internal Server Error** - Server error
```json
{
  "error": "InternalServerError",
  "message": "Failed to create user",
  "request_id": "req_rst012uvw"
}
```

---

---

### 2.8 Update User Role

**Endpoint:** `PUT /api/v1/users/{user_id}/role`

**Description:** Updates user RBAC role, recalculates permissions, invalidates existing sessions, and creates audit log entry.

**Authentication:** JWT Bearer token (required)

**Authorization:** Requires SYSTEM_ADMINISTRATOR role only

**Request Headers:**
```http
Authorization: Bearer {access_token}
Content-Type: application/json
```

**Path Parameters:**

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| user_id | UUID | Yes | User identifier to update |

**Request Body Schema:**

| Field | Type | Required | Validation | Description |
|-------|------|----------|------------|-------------|
| new_role | String | Yes | One of 7 RBAC roles | New role to assign |
| reason | String | Yes | Min 10 chars, max 500 chars | Reason for role change (audit requirement) |

**Business Rules:**
1. Only SYSTEM_ADMINISTRATOR role can update user roles
2. Validates new_role is one of the 7 RBAC roles
3. Recalculates permissions based on new role
4. Invalidates all existing user sessions (forces re-login)
5. Blacklists all active JWT tokens for user
6. Creates detailed audit log entry with reason
7. Cannot change own role (prevents privilege escalation)
8. Returns updated user object with new permissions

**Request Example:**
```json
{
  "new_role": "PRACTICE_MANAGER",
  "reason": "Promoted to Practice Manager position effective 2026-05-01"
}
```

**Success Response (200 OK):**

**Response Body Schema:**

| Field | Type | Description |
|-------|------|-------------|
| user_id | UUID | User identifier |
| email | String | User email address |
| first_name | String | User first name |
| last_name | String | User last name |
| role | String | Updated RBAC role |
| permissions | Array[String] | Updated permissions array |
| updated_at | String (ISO 8601) | Update timestamp |
| sessions_invalidated | Integer | Number of sessions invalidated |

**Response Example:**
```json
{
  "user_id": "554e8400-e29b-41d4-a716-446655440004",
  "email": "user@example.com",
  "first_name": "Sarah",
  "last_name": "Williams",
  "role": "PRACTICE_MANAGER",
  "permissions": [
    "patients:read",
    "orders:read",
    "appointments:read",
    "exams:read",
    "reports:read",
    "invoices:read",
    "users:read",
    "users:create",
    "users:update",
    "audit:read"
  ],
  "updated_at": "2026-04-30T15:30:00Z",
  "sessions_invalidated": 2
}
```

**Error Responses:**

**400 Bad Request** - Invalid role
```json
{
  "error": "ValidationError",
  "message": "Invalid role value",
  "details": {
    "field": "new_role",
    "value": "INVALID_ROLE",
    "allowed_values": [
      "REFERRING_PHYSICIAN",
      "FRONT_DESK_ADMIN",
      "TECHNOLOGIST",
      "RADIOLOGIST",
      "BILLING_SPECIALIST",
      "PRACTICE_MANAGER",
      "SYSTEM_ADMINISTRATOR"
    ]
  }
}
```

**400 Bad Request** - Cannot change own role
```json
{
  "error": "ValidationError",
  "message": "Cannot change your own role",
  "details": {
    "current_user_id": "554e8400-e29b-41d4-a716-446655440004",
    "target_user_id": "554e8400-e29b-41d4-a716-446655440004"
  }
}
```

**401 Unauthorized** - Invalid or expired JWT token
```json
{
  "error": "Unauthorized",
  "message": "Invalid or expired access token"
}
```

**403 Forbidden** - Insufficient permissions
```json
{
  "error": "Forbidden",
  "message": "Only SYSTEM_ADMINISTRATOR can update user roles",
  "current_role": "PRACTICE_MANAGER"
}
```

**404 Not Found** - User not found
```json
{
  "error": "NotFound",
  "message": "User with ID 554e8400-e29b-41d4-a716-446655440004 not found"
}
```

**500 Internal Server Error** - Server error
```json
{
  "error": "InternalServerError",
  "message": "Failed to update user role",
  "request_id": "req_xyz345abc"
}
```

---

---

### 2.9 Get Current User

**Endpoint:** `GET /api/v1/auth/me`

**Description:** Returns complete profile for authenticated user based on JWT token.

**Authentication:** JWT Bearer token (required)

**Request Headers:**
```http
Authorization: Bearer {access_token}
```

**Business Rules:**
1. Extracts user_id from JWT token payload
2. Retrieves complete user record from database
3. Includes current permissions array
4. Excludes password_hash and encrypted fields
5. Returns MFA status and last login information

**Request Example:**
```http
GET /api/v1/auth/me
Authorization: Bearer eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9...
```

**Success Response (200 OK):**

**Response Body Schema:**

| Field | Type | Description |
|-------|------|-------------|
| user_id | UUID | Unique user identifier |
| email | String | User email address |
| first_name | String | User first name |
| last_name | String | User last name |
| role | String | User RBAC role |
| permissions | Array[String] | Array of permission strings |
| phone | String | Phone number (optional) |
| license_number | String | Medical license number (optional) |
| npi_number | String | National Provider Identifier (optional) |
| mfa_enabled | Boolean | MFA enabled status |
| is_active | Boolean | Active status |
| last_login | String (ISO 8601) | Last login timestamp |
| created_at | String (ISO 8601) | Account creation timestamp |

**Response Example:**
```json
{
  "user_id": "550e8400-e29b-41d4-a716-446655440000",
  "email": "radiologist@example.com",
  "first_name": "Jane",
  "last_name": "Doe",
  "role": "RADIOLOGIST",
  "permissions": [
    "patients:read",
    "orders:read",
    "exams:read",
    "reports:read",
    "reports:create",
    "reports:update",
    "reports:sign",
    "reports:amend"
  ],
  "phone": "+1-555-0100",
  "license_number": "MD12345",
  "npi_number": "1234567890",
  "mfa_enabled": true,
  "is_active": true,
  "last_login": "2026-04-30T14:30:00Z",
  "created_at": "2025-01-15T10:00:00Z"
}
```

**Error Responses:**

**401 Unauthorized** - Invalid or expired JWT token
```json
{
  "error": "Unauthorized",
  "message": "Invalid or expired access token"
}
```

**404 Not Found** - User not found
```json
{
  "error": "NotFound",
  "message": "User profile not found",
  "details": {
    "user_id": "550e8400-e29b-41d4-a716-446655440000"
  }
}
```

**500 Internal Server Error** - Server error
```json
{
  "error": "InternalServerError",
  "message": "Failed to retrieve user profile",
  "request_id": "req_def678ghi"
}
```

---

---

### 2.10 Change Password

**Endpoint:** `PUT /api/v1/auth/password`

**Description:** Changes user password with current password verification, enforces complexity requirements, and invalidates all other sessions.

**Authentication:** JWT Bearer token (required)

**Request Headers:**
```http
Authorization: Bearer {access_token}
Content-Type: application/json
```

**Request Body Schema:**

| Field | Type | Required | Validation | Description |
|-------|------|----------|------------|-------------|
| current_password | String | Yes | Min 1 char | Current password for verification |
| new_password | String | Yes | Min 12 chars, complexity requirements | New password |
| confirm_password | String | Yes | Must match new_password | Password confirmation |

**Business Rules:**
1. Extracts user_id from JWT token
2. Verifies current_password using bcrypt
3. Validates new_password meets complexity requirements
4. Verifies new_password matches confirm_password
5. Hashes new password using bcrypt
6. Updates password_hash in database
7. Invalidates all user sessions except current session
8. Blacklists all JWT tokens except current token
9. Creates audit log entry
10. Updates `updated_at` timestamp

**Password Complexity Requirements:**
1. Minimum 12 characters
2. At least one uppercase letter (A-Z)
3. At least one lowercase letter (a-z)
4. At least one digit (0-9)
5. At least one special character (!@#$%^&*()_+-=[]{}|;:,.<>?)

**Request Example:**
```json
{
  "current_password": "OldPassword123!",
  "new_password": "NewSecurePassword456!",
  "confirm_password": "NewSecurePassword456!"
}
```

**Success Response (200 OK):**

**Response Body Schema:**

| Field | Type | Description |
|-------|------|-------------|
| message | String | Success message |
| password_changed_at | String (ISO 8601) | Password change timestamp |
| sessions_invalidated | Integer | Number of other sessions invalidated |

**Response Example:**
```json
{
  "message": "Password changed successfully",
  "password_changed_at": "2026-04-30T16:00:00Z",
  "sessions_invalidated": 2
}
```

**Error Responses:**

**400 Bad Request** - Password mismatch
```json
{
  "error": "ValidationError",
  "message": "New password and confirmation do not match",
  "details": {
    "field": "confirm_password"
  }
}
```

**400 Bad Request** - Password complexity
```json
{
  "error": "ValidationError",
  "message": "New password does not meet complexity requirements",
  "details": {
    "requirements": [
      "Minimum 12 characters",
      "At least one uppercase letter",
      "At least one lowercase letter",
      "At least one digit",
      "At least one special character"
    ],
    "failures": [
      "No special character"
    ]
  }
}
```

**401 Unauthorized** - Invalid current password
```json
{
  "error": "Unauthorized",
  "message": "Current password is incorrect"
}
```

**401 Unauthorized** - Invalid or expired JWT token
```json
{
  "error": "Unauthorized",
  "message": "Invalid or expired access token"
}
```

**500 Internal Server Error** - Server error
```json
{
  "error": "InternalServerError",
  "message": "Failed to change password",
  "request_id": "req_jkl901mno"
}
```

---

---

### 2.4 DICOM Web - WADO-RS

#### Purpose
Web-based image viewing in browser (zero-footprint viewer)

#### Service Type
- **Protocol**: DICOMWeb (RESTful web services)
- **Endpoints**: WADO-RS (Web Access to DICOM Objects)
- **Port**: 8042 (HTTP/HTTPS)
- **Implementation**: Orthanc DICOMWeb plugin

#### WADO-RS Endpoints

**Retrieve Study**:
```
GET /dicom-web/studies/{studyInstanceUID}
Accept: multipart/related; type="application/dicom"
```

Returns entire study as multipart DICOM Part 10 files

**Retrieve Series**:
```
GET /dicom-web/studies/{studyInstanceUID}/series/{seriesInstanceUID}
Accept: multipart/related; type="application/dicom"
```

Returns entire series as multipart DICOM Part 10 files

**Retrieve Instance**:
```
GET /dicom-web/studies/{studyInstanceUID}/series/{seriesInstanceUID}/instances/{sopInstanceUID}
Accept: multipart/related; type="application/dicom"
```

Returns single instance as DICOM Part 10 file

**Retrieve Instance Frames**:
```
GET /dicom-web/studies/{studyInstanceUID}/series/{seriesInstanceUID}/instances/{sopInstanceUID}/frames/{frameNumber}
Accept: multipart/related; type="image/jpeg"
Accept: multipart/related; type="image/png"
Accept: multipart/related; type="application/octet-stream"
```

Returns individual frame as JPEG, PNG, or raw pixel data

**Retrieve Metadata**:
```
GET /dicom-web/studies/{studyInstanceUID}/metadata
Accept: application/dicom+json
```

Returns study metadata as JSON

**Retrieve Instance Metadata**:
```
GET /dicom-web/studies/{studyInstanceUID}/series/{seriesInstanceUID}/instances/{sopInstanceUID}/metadata
Accept: application/dicom+json
```

Returns instance metadata as JSON

#### Response Format

**multipart/related Response**:
```http
HTTP/1.1 200 OK
Content-Type: multipart/related; type="application/dicom"; boundary=boundary123

--boundary123
Content-Type: application/dicom
Content-Location: http://orthanc:8042/instances/uuid

<DICOM Part 10 binary data>

--boundary123--
```

**JPEG Frame Response**:
```http
HTTP/1.1 200 OK
Content-Type: multipart/related; type="image/jpeg"; boundary=boundary123

--boundary123
Content-Type: image/jpeg
Content-Location: http://orthanc:8042/instances/uuid/frames/1

<JPEG image binary data>

--boundary123--
```

**Metadata JSON Response**:
```json
[
  {
    "0008,0018": {
      "vr": "UI",
      "Value": ["1.2.840.113619.2.55.3.12345.20260430.140530.3.1"]
    },
    "0010,0010": {
      "vr": "PN",
      "Value": [{"Alphabetic": "Doe^John^M"}]
    },
    "0020,000D": {
      "vr": "UI",
      "Value": ["1.2.840.113619.2.55.3.12345.20260430"]
    },
    "0020,000E": {
      "vr": "UI",
      "Value": ["1.2.840.113619.2.55.3.12345.20260430.1"]
    }
  }
]
```

#### Orthanc Configuration for DICOMWeb

**orthanc.json**:
```json
{
  "Plugins": [
    "/usr/share/orthanc/plugins/libDicomWeb.so"
  ],
  "DicomWeb": {
    "Enable": true,
    "Root": "/dicom-web/",
    "EnableWado": true,
    "WadoRoot": "/wado/",
    "Host": "0.0.0.0",
    "Ssl": true,
    "SslCertificate": "/etc/orthanc/ssl/cert.pem",
    "SslKey": "/etc/orthanc/ssl/key.pem"
  }
}
```

#### Osimis DICOM Web Viewer Integration

**Embed Viewer in Reporting Interface**:

```html
<!DOCTYPE html>
<html>
<head>
  <title>Radiology Reporting - Study Viewer</title>
  <style>
    #viewer-container {
      width: 100%;
      height: 800px;
      border: 1px solid #ccc;
    }
  </style>
</head>
<body>
  <div id="viewer-container">
    <iframe 
      src="http://orthanc:8042/osimis-viewer/app/index.html?study=1.2.840.113619.2.55.3.12345" 
      width="100%" 
      height="100%" 
      frameborder="0">
    </iframe>
  </div>
</body>
</html>
```

**Viewer Features**:
- Multi-planar reconstruction (MPR)
- Window/Level adjustment
- Zoom, pan, rotate
- Measurement tools (length, angle, ROI)
- DICOM metadata display
- Multi-series layout (1x1, 2x2, 3x3)
- Cine loop for multi-frame images
- Export as JPEG/PNG

#### Frontend Integration with React

```javascript
import React, { useEffect, useState } from 'react';

function DicomViewer({ studyInstanceUID }) {
  const [viewerUrl, setViewerUrl] = useState('');
  
  useEffect(() => {
    // Build Osimis Viewer URL
    const orthancUrl = process.env.REACT_APP_ORTHANC_URL;
    const url = `${orthancUrl}/osimis-viewer/app/index.html?study=${studyInstanceUID}`;
    setViewerUrl(url);
  }, [studyInstanceUID]);
  
  return (
    <div className="dicom-viewer-container">
      <iframe 
        src={viewerUrl}
        width="100%"
        height="800px"
        title="DICOM Viewer"
        frameBorder="0"
        allow="fullscreen"
      />
    </div>
  );
}

export default DicomViewer;
```

#### Alternative: Cornerstone.js Integration

For custom viewer implementation:

```javascript
import * as cornerstone from 'cornerstone-core';
import * as cornerstoneWADOImageLoader from 'cornerstone-wado-image-loader';
import dicomParser from 'dicom-parser';

// Configure WADO Image Loader
cornerstoneWADOImageLoader.external.cornerstone = cornerstone;
cornerstoneWADOImageLoader.external.dicomParser = dicomParser;

cornerstoneWADOImageLoader.configure({
  beforeSend: function(xhr) {
    // Add authentication header
    xhr.setRequestHeader('Authorization', 'Basic ' + btoa('orthanc:password'));
  }
});

// Load and display image
const imageId = 'wadouri:http://orthanc:8042/dicom-web/studies/1.2.840.../series/1.2.840.../instances/1.2.840../frames/1';

const element = document.getElementById('dicom-image');
cornerstone.enable(element);

cornerstone.loadImage(imageId).then(function(image) {
  cornerstone.displayImage(element, image);
});
```

#### Business Rules

1. **Authentication**:
   - All DICOMWeb endpoints require HTTP Basic Auth
   - Use same credentials as Orthanc REST API
   - HTTPS required for production (TLS 1.3)

2. **CORS Configuration**:
   - Enable CORS for frontend applications
   - Whitelist specific frontend domains
   - Example: `Access-Control-Allow-Origin: https://ris.hospital.com`

3. **Frame Retrieval**:
   - Request JPEG frames for faster loading in browser
   - Use PNG for lossless display
   - Use raw pixel data for measurement tools

4. **Caching**:
   - Browser caches JPEG frames for fast navigation
   - Cache expiration: 24 hours
   - Server-side caching via Redis (optional)

5. **Performance**:
   - JPEG frame retrieval: <500ms per frame
   - Full study retrieval: 5-30 seconds (depends on study size)
   - Metadata retrieval: <100ms
   - Concurrent connections: Max 10 per client

6. **Error Handling**:
   - 404 Not Found → Study/Instance does not exist
   - 401 Unauthorized → Invalid credentials
   - 403 Forbidden → User does not have access to study
   - 500 Internal Server Error → Orthanc error, retry

---

---

## Patient Management

**Total Endpoints:** 5

### 1.1 Create Patient

**Endpoint:** `POST /api/v1/patients`

**Description:** Create a new patient record with demographics and insurance information. PHI fields are encrypted using Fernet AES-256.

**Authentication:** Required - JWT Bearer Token with `patients:create` permission

**Request Headers:**
```
Authorization: Bearer {jwt_token}
Content-Type: application/json
```

**Request Schema:**

| Field | Type | Required | Validation | Description |
|-------|------|----------|------------|-------------|
| first_name | string | Yes | Max 100 chars | Patient first name |
| last_name | string | Yes | Max 100 chars | Patient last name |
| date_of_birth | date | Yes | Format: YYYY-MM-DD | Patient date of birth |
| gender | string | No | M, F, O, U | Patient gender |
| ssn | string | No | Format: XXX-XX-XXXX | Social Security Number (will be encrypted) |
| phone | string | No | Max 20 chars | Contact phone number |
| email | string | No | Valid email format | Email address |
| address_line1 | string | No | Max 255 chars | Street address line 1 |
| address_line2 | string | No | Max 255 chars | Street address line 2 |
| city | string | No | Max 100 chars | City |
| state | string | No | 2 chars | State code (US) |
| zip_code | string | No | Max 10 chars | ZIP/Postal code |
| is_vip | boolean | No | Default: false | VIP status flag |
| insurance | object | No | - | Primary insurance information |
| insurance.payer_id | string | No | Max 50 chars | Insurance payer ID |
| insurance.payer_name | string | No | Max 255 chars | Insurance payer name |
| insurance.policy_number | string | No | - | Policy number (will be encrypted) |
| insurance.group_number | string | No | - | Group number (will be encrypted) |
| insurance.subscriber_name | string | No | Max 255 chars | Primary subscriber name |
| insurance.relationship_to_subscriber | string | No | SELF, SPOUSE, CHILD, OTHER | Relationship |
| insurance.effective_date | date | No | Format: YYYY-MM-DD | Coverage effective date |

**Business Rules:**
- MRN (Medical Record Number) is auto-generated with format: `MRN-{YEAR}-{SEQUENCE}`
- SSN is encrypted using Fernet AES-256 before storage
- Policy number and group number are encrypted
- VIP flag triggers immediate audit log entry
- Email must be unique if provided
- At least one contact method (phone or email) recommended

**Request Example:**
```json
{
  "first_name": "John",
  "last_name": "Doe",
  "date_of_birth": "1980-01-15",
  "gender": "M",
  "ssn": "123-45-6789",
  "phone": "555-123-4567",
  "email": "john.doe@example.com",
  "address_line1": "123 Main Street",
  "address_line2": "Apt 4B",
  "city": "Springfield",
  "state": "IL",
  "zip_code": "62701",
  "is_vip": false,
  "insurance": {
    "payer_id": "AETNA",
    "payer_name": "Aetna Insurance",
    "policy_number": "Policy123456",
    "group_number": "Group789",
    "subscriber_name": "John Doe",
    "relationship_to_subscriber": "SELF",
    "effective_date": "2026-01-01"
  }
}
```

**Response Schema:**

| Field | Type | Description |
|-------|------|-------------|
| patient_id | UUID | Unique patient identifier |
| mrn | string | Medical Record Number (auto-generated) |
| first_name | string | Patient first name |
| last_name | string | Patient last name |
| date_of_birth | date | Patient date of birth |
| gender | string | Patient gender |
| ssn_encrypted | string | Encrypted SSN (Fernet token) |
| phone | string | Contact phone |
| email | string | Email address |
| address_line1 | string | Street address line 1 |
| address_line2 | string | Street address line 2 |
| city | string | City |
| state | string | State code |
| zip_code | string | ZIP code |
| is_vip | boolean | VIP status |
| insurance | object | Insurance information |
| created_at | timestamp | Record creation timestamp |
| updated_at | timestamp | Last update timestamp |

**Response Example (201 Created):**
```json
{
  "patient_id": "550e8400-e29b-41d4-a716-446655440001",
  "mrn": "MRN-2026-001234",
  "first_name": "John",
  "last_name": "Doe",
  "date_of_birth": "1980-01-15",
  "gender": "M",
  "ssn_encrypted": "gAAAAABmK1234...encrypted_token...",
  "phone": "555-123-4567",
  "email": "john.doe@example.com",
  "address_line1": "123 Main Street",
  "address_line2": "Apt 4B",
  "city": "Springfield",
  "state": "IL",
  "zip_code": "62701",
  "is_vip": false,
  "insurance": {
    "insurance_id": "660e8400-e29b-41d4-a716-446655440002",
    "payer_id": "AETNA",
    "payer_name": "Aetna Insurance",
    "policy_number_encrypted": "gAAAAABmK5678...encrypted_token...",
    "group_number_encrypted": "gAAAAABmK9012...encrypted_token...",
    "subscriber_name": "John Doe",
    "relationship_to_subscriber": "SELF",
    "effective_date": "2026-01-01",
    "is_primary": true
  },
  "created_at": "2026-04-30T14:30:00Z",
  "updated_at": "2026-04-30T14:30:00Z"
}
```

**Error Responses:**

| Status Code | Error Code | Description |
|-------------|------------|-------------|
| 400 | INVALID_REQUEST | Missing required fields or invalid format |
| 400 | DUPLICATE_EMAIL | Email already exists in system |
| 401 | UNAUTHORIZED | Missing or invalid JWT token |
| 403 | FORBIDDEN | Insufficient permissions (patients:create) |
| 500 | INTERNAL_ERROR | Server error during patient creation |

**Error Example (400 Bad Request):**
```json
{
  "error": {
    "code": "INVALID_REQUEST",
    "message": "Invalid request data",
    "details": [
      {
        "field": "date_of_birth",
        "error": "Date must be in YYYY-MM-DD format"
      },
      {
        "field": "email",
        "error": "Invalid email format"
      }
    ],
    "timestamp": "2026-04-30T14:30:00Z",
    "request_id": "req_abc123"
  }
}
```

---

---

### 1.2 Get Patient Details

**Endpoint:** `GET /api/v1/patients/{patient_id}`

**Description:** Retrieve complete patient demographics and insurance information. PHI fields are masked for security.

**Authentication:** Required - JWT Bearer Token with `patients:read` permission

**Path Parameters:**

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| patient_id | UUID | Yes | Unique patient identifier |

**Request Headers:**
```
Authorization: Bearer {jwt_token}
```

**Response Schema:**

| Field | Type | Description |
|-------|------|-------------|
| patient_id | UUID | Unique patient identifier |
| mrn | string | Medical Record Number |
| first_name | string | Patient first name |
| last_name | string | Patient last name |
| date_of_birth | date | Patient date of birth |
| gender | string | Patient gender |
| ssn_masked | string | Masked SSN (XXX-XX-1234) |
| phone | string | Contact phone |
| email | string | Email address |
| address_line1 | string | Street address line 1 |
| address_line2 | string | Street address line 2 |
| city | string | City |
| state | string | State code |
| zip_code | string | ZIP code |
| is_vip | boolean | VIP status |
| insurance | array | List of insurance records |
| consent_records | array | List of consent records |
| created_at | timestamp | Record creation timestamp |
| updated_at | timestamp | Last update timestamp |

**Response Example (200 OK):**
```json
{
  "patient_id": "550e8400-e29b-41d4-a716-446655440001",
  "mrn": "MRN-2026-001234",
  "first_name": "John",
  "last_name": "Doe",
  "date_of_birth": "1980-01-15",
  "gender": "M",
  "ssn_masked": "XXX-XX-6789",
  "phone": "555-123-4567",
  "email": "john.doe@example.com",
  "address_line1": "123 Main Street",
  "address_line2": "Apt 4B",
  "city": "Springfield",
  "state": "IL",
  "zip_code": "62701",
  "is_vip": false,
  "insurance": [
    {
      "insurance_id": "660e8400-e29b-41d4-a716-446655440002",
      "payer_id": "AETNA",
      "payer_name": "Aetna Insurance",
      "policy_number_masked": "XXXX3456",
      "group_number_masked": "XXX789",
      "subscriber_name": "John Doe",
      "relationship_to_subscriber": "SELF",
      "effective_date": "2026-01-01",
      "termination_date": null,
      "is_primary": true
    }
  ],
  "consent_records": [
    {
      "consent_id": "770e8400-e29b-41d4-a716-446655440003",
      "consent_type": "TREATMENT",
      "consent_date": "2026-04-30",
      "expires_at": "2027-04-30",
      "status": "ACTIVE"
    }
  ],
  "created_at": "2026-04-30T14:30:00Z",
  "updated_at": "2026-04-30T14:30:00Z"
}
```

**Error Responses:**

| Status Code | Error Code | Description |
|-------------|------------|-------------|
| 401 | UNAUTHORIZED | Missing or invalid JWT token |
| 403 | FORBIDDEN | Insufficient permissions (patients:read) |
| 404 | PATIENT_NOT_FOUND | Patient with given ID not found |
| 500 | INTERNAL_ERROR | Server error during retrieval |

**Error Example (404 Not Found):**
```json
{
  "error": {
    "code": "PATIENT_NOT_FOUND",
    "message": "Patient with ID 550e8400-e29b-41d4-a716-446655440001 not found",
    "timestamp": "2026-04-30T14:30:00Z",
    "request_id": "req_xyz789"
  }
}
```

---

---

### 1.3 Update Patient

**Endpoint:** `PUT /api/v1/patients/{patient_id}`

**Description:** Update patient demographics and contact information. Triggers audit logging for PHI modifications.

**Authentication:** Required - JWT Bearer Token with `patients:update` permission

**Path Parameters:**

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| patient_id | UUID | Yes | Unique patient identifier |

**Request Headers:**
```
Authorization: Bearer {jwt_token}
Content-Type: application/json
```

**Request Schema:**

| Field | Type | Required | Validation | Description |
|-------|------|----------|------------|-------------|
| first_name | string | No | Max 100 chars | Patient first name |
| last_name | string | No | Max 100 chars | Patient last name |
| gender | string | No | M, F, O, U | Patient gender |
| phone | string | No | Max 20 chars | Contact phone number |
| email | string | No | Valid email format | Email address |
| address_line1 | string | No | Max 255 chars | Street address line 1 |
| address_line2 | string | No | Max 255 chars | Street address line 2 |
| city | string | No | Max 100 chars | City |
| state | string | No | 2 chars | State code |
| zip_code | string | No | Max 10 chars | ZIP code |
| is_vip | boolean | No | - | VIP status flag |

**Business Rules:**
- Cannot update MRN, patient_id, date_of_birth, or ssn (immutable fields)
- All updates trigger audit log entry
- VIP status change triggers immediate notification to compliance team
- Email must be unique if provided

**Request Example:**
```json
{
  "phone": "555-987-6543",
  "email": "john.doe.updated@example.com",
  "address_line1": "456 Oak Avenue",
  "address_line2": "Suite 10",
  "city": "Chicago",
  "state": "IL",
  "zip_code": "60601"
}
```

**Response Example (200 OK):**
```json
{
  "patient_id": "550e8400-e29b-41d4-a716-446655440001",
  "mrn": "MRN-2026-001234",
  "first_name": "John",
  "last_name": "Doe",
  "date_of_birth": "1980-01-15",
  "gender": "M",
  "ssn_masked": "XXX-XX-6789",
  "phone": "555-987-6543",
  "email": "john.doe.updated@example.com",
  "address_line1": "456 Oak Avenue",
  "address_line2": "Suite 10",
  "city": "Chicago",
  "state": "IL",
  "zip_code": "60601",
  "is_vip": false,
  "created_at": "2026-04-30T14:30:00Z",
  "updated_at": "2026-04-30T15:45:00Z"
}
```

**Error Responses:**

| Status Code | Error Code | Description |
|-------------|------------|-------------|
| 400 | INVALID_REQUEST | Invalid field format or value |
| 400 | DUPLICATE_EMAIL | Email already exists for another patient |
| 401 | UNAUTHORIZED | Missing or invalid JWT token |
| 403 | FORBIDDEN | Insufficient permissions (patients:update) |
| 404 | PATIENT_NOT_FOUND | Patient with given ID not found |
| 500 | INTERNAL_ERROR | Server error during update |

---

---

### 1.4 Search Patients

**Endpoint:** `GET /api/v1/patients/search`

**Description:** Search for patients using various criteria with pagination support. All searches are audit logged.

**Authentication:** Required - JWT Bearer Token with `patients:read` permission

**Query Parameters:**

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| name | string | No | Partial match on first_name or last_name (fuzzy search) |
| mrn | string | No | Exact match on Medical Record Number |
| dob | date | No | Exact match on date of birth (YYYY-MM-DD) |
| phone | string | No | Partial match on phone number |
| email | string | No | Partial match on email address |
| limit | integer | No | Results per page (default: 20, max: 100) |
| offset | integer | No | Pagination offset (default: 0) |

**Request Headers:**
```
Authorization: Bearer {jwt_token}
```

**Business Rules:**
- At least one search parameter must be provided
- Name search uses fuzzy matching (Levenshtein distance)
- MRN and DOB are exact matches for security
- All searches are audit logged with user_id and timestamp
- Results are sorted by relevance score for name searches, or by created_at DESC for other searches

**Request Example:**
```
GET /api/v1/patients/search?name=John&city=Springfield&limit=10&offset=0
```

**Response Schema:**

| Field | Type | Description |
|-------|------|-------------|
| total_count | integer | Total number of matching patients |
| limit | integer | Results per page |
| offset | integer | Current offset |
| items | array | Array of patient summary objects |

**Response Example (200 OK):**
```json
{
  "total_count": 3,
  "limit": 10,
  "offset": 0,
  "items": [
    {
      "patient_id": "550e8400-e29b-41d4-a716-446655440001",
      "mrn": "MRN-2026-001234",
      "first_name": "John",
      "last_name": "Doe",
      "date_of_birth": "1980-01-15",
      "gender": "M",
      "phone": "555-123-4567",
      "email": "john.doe@example.com",
      "city": "Springfield",
      "state": "IL",
      "is_vip": false,
      "created_at": "2026-04-30T14:30:00Z"
    },
    {
      "patient_id": "550e8400-e29b-41d4-a716-446655440010",
      "mrn": "MRN-2026-001567",
      "first_name": "Johnny",
      "last_name": "Smith",
      "date_of_birth": "1985-06-22",
      "gender": "M",
      "phone": "555-234-5678",
      "email": "johnny.smith@example.com",
      "city": "Springfield",
      "state": "IL",
      "is_vip": false,
      "created_at": "2026-04-29T10:15:00Z"
    },
    {
      "patient_id": "550e8400-e29b-41d4-a716-446655440025",
      "mrn": "MRN-2026-002101",
      "first_name": "John",
      "last_name": "Johnson",
      "date_of_birth": "1992-11-30",
      "gender": "M",
      "phone": "555-345-6789",
      "email": "john.johnson@example.com",
      "city": "Springfield",
      "state": "IL",
      "is_vip": true,
      "created_at": "2026-04-28T08:45:00Z"
    }
  ]
}
```

**Error Responses:**

| Status Code | Error Code | Description |
|-------------|------------|-------------|
| 400 | INVALID_REQUEST | No search parameters provided or invalid format |
| 401 | UNAUTHORIZED | Missing or invalid JWT token |
| 403 | FORBIDDEN | Insufficient permissions (patients:read) |
| 500 | INTERNAL_ERROR | Server error during search |

**Error Example (400 Bad Request):**
```json
{
  "error": {
    "code": "INVALID_REQUEST",
    "message": "At least one search parameter must be provided",
    "timestamp": "2026-04-30T14:30:00Z",
    "request_id": "req_search123"
  }
}
```

---

---

### 1.5 Get Patient Insurance

**Endpoint:** `GET /api/v1/patients/{patient_id}/insurance`

**Description:** Retrieve all insurance records for a patient with masked policy information.

**Authentication:** Required - JWT Bearer Token with `patients:read` permission

**Path Parameters:**

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| patient_id | UUID | Yes | Unique patient identifier |

**Request Headers:**
```
Authorization: Bearer {jwt_token}
```

**Response Schema:**

| Field | Type | Description |
|-------|------|-------------|
| patient_id | UUID | Unique patient identifier |
| insurance_records | array | Array of insurance records |

**Response Example (200 OK):**
```json
{
  "patient_id": "550e8400-e29b-41d4-a716-446655440001",
  "insurance_records": [
    {
      "insurance_id": "660e8400-e29b-41d4-a716-446655440002",
      "payer_id": "AETNA",
      "payer_name": "Aetna Insurance",
      "policy_number_masked": "XXXX3456",
      "group_number_masked": "XXX789",
      "subscriber_name": "John Doe",
      "relationship_to_subscriber": "SELF",
      "effective_date": "2026-01-01",
      "termination_date": null,
      "is_primary": true,
      "created_at": "2026-04-30T14:30:00Z"
    },
    {
      "insurance_id": "660e8400-e29b-41d4-a716-446655440015",
      "payer_id": "BCBS",
      "payer_name": "Blue Cross Blue Shield",
      "policy_number_masked": "XXXX9876",
      "group_number_masked": "XXX321",
      "subscriber_name": "Jane Doe",
      "relationship_to_subscriber": "SPOUSE",
      "effective_date": "2025-06-01",
      "termination_date": null,
      "is_primary": false,
      "created_at": "2026-03-15T09:20:00Z"
    }
  ]
}
```

**Error Responses:**

| Status Code | Error Code | Description |
|-------------|------------|-------------|
| 401 | UNAUTHORIZED | Missing or invalid JWT token |
| 403 | FORBIDDEN | Insufficient permissions (patients:read) |
| 404 | PATIENT_NOT_FOUND | Patient with given ID not found |
| 500 | INTERNAL_ERROR | Server error during retrieval |

---

---

---

## Order Management

**Total Endpoints:** 5

### 1.1 Create Order

Create a new imaging order with AI appropriateness scoring integration.

#### Endpoint
```
POST /api/v1/orders
```

#### Request Headers
```
Authorization: Bearer {jwt_token}
Content-Type: application/json
```

#### Request Body Schema

| Field | Type | Required | Validation | Description |
|-------|------|----------|------------|-------------|
| `patient_id` | UUID | Yes | Must exist in patients table | Patient identifier |
| `exam_type` | string | Yes | Max 100 chars, non-empty | Exam description (e.g., "MRI Brain without contrast") |
| `clinical_indication` | string | Yes | Max 2000 chars, non-empty | Clinical reason for exam |
| `ordering_physician_id` | UUID | Yes | Must exist in users table with REFERRING_PHYSICIAN role | Ordering physician identifier |
| `priority` | string | No | Enum: ROUTINE, URGENT, STAT | Order priority (default: ROUTINE) |
| `insurance_id` | UUID | No | Must exist in insurance table | Insurance policy identifier |
| `referring_diagnosis` | string | No | Max 500 chars | Initial diagnosis or symptoms |
| `override_justification` | string | Conditional | Required if appropriateness_score < 7 | Justification for low score override |

#### Request Example
```json
{
  "patient_id": "550e8400-e29b-41d4-a716-446655440000",
  "exam_type": "MRI Brain without contrast",
  "clinical_indication": "Severe headache for 3 weeks, no trauma, persistent despite medication",
  "ordering_physician_id": "660e8400-e29b-41d4-a716-446655440001",
  "priority": "ROUTINE",
  "insurance_id": "770e8400-e29b-41d4-a716-446655440002",
  "referring_diagnosis": "Chronic headache, rule out intracranial pathology"
}
```

#### Response Schema

| Field | Type | Description |
|-------|------|-------------|
| `order_id` | UUID | Unique order identifier |
| `accession_number` | string | Human-readable order number (format: ORD-{YEAR}-{SEQUENCE}) |
| `patient_id` | UUID | Patient identifier |
| `patient_name` | string | Patient full name (for convenience) |
| `exam_type` | string | Exam description |
| `clinical_indication` | string | Clinical reason |
| `ordering_physician_id` | UUID | Physician identifier |
| `ordering_physician_name` | string | Physician name (for convenience) |
| `priority` | string | Order priority |
| `status` | string | Order status (PENDING after creation) |
| `appropriateness_score` | integer | AI score 1-9 (null if AI timeout) |
| `appropriateness_category` | string | Usually Appropriate (7-9), May Be Appropriate (4-6), Usually Not Appropriate (1-3) |
| `appropriateness_rationale` | string | AI explanation for score |
| `appropriateness_alternatives` | array | Alternative exams suggested (if score < 7) |
| `insurance_id` | UUID | Insurance identifier (nullable) |
| `created_at` | string | ISO 8601 timestamp |
| `updated_at` | string | ISO 8601 timestamp |

#### Success Response (201 Created)
```json
{
  "order_id": "880e8400-e29b-41d4-a716-446655440003",
  "accession_number": "ORD-2026-001234",
  "patient_id": "550e8400-e29b-41d4-a716-446655440000",
  "patient_name": "John Doe",
  "exam_type": "MRI Brain without contrast",
  "clinical_indication": "Severe headache for 3 weeks, no trauma, persistent despite medication",
  "ordering_physician_id": "660e8400-e29b-41d4-a716-446655440001",
  "ordering_physician_name": "Dr. Jane Smith",
  "priority": "ROUTINE",
  "status": "PENDING",
  "appropriateness_score": 8,
  "appropriateness_category": "Usually Appropriate",
  "appropriateness_rationale": "MRI preferred for headache evaluation without trauma or acute symptoms. Non-contrast imaging appropriate for initial assessment.",
  "appropriateness_alternatives": [],
  "insurance_id": "770e8400-e29b-41d4-a716-446655440002",
  "created_at": "2026-04-30T14:30:00Z",
  "updated_at": "2026-04-30T14:30:00Z"
}
```

#### Low Score Example (Score < 7)
```json
{
  "order_id": "880e8400-e29b-41d4-a716-446655440004",
  "accession_number": "ORD-2026-001235",
  "patient_id": "550e8400-e29b-41d4-a716-446655440005",
  "patient_name": "Jane Smith",
  "exam_type": "MRI Brain with contrast",
  "clinical_indication": "Head trauma 2 hours ago, suspected skull fracture",
  "ordering_physician_id": "660e8400-e29b-41d4-a716-446655440001",
  "ordering_physician_name": "Dr. Jane Smith",
  "priority": "STAT",
  "status": "PENDING",
  "appropriateness_score": 3,
  "appropriateness_category": "Usually Not Appropriate",
  "appropriateness_rationale": "CT Brain is more appropriate for acute trauma evaluation. MRI not recommended for initial trauma assessment due to longer scan time.",
  "appropriateness_alternatives": [
    {
      "exam_type": "CT Brain without contrast",
      "score": 9,
      "rationale": "Preferred for acute trauma with suspected hemorrhage or skull fracture"
    },
    {
      "exam_type": "X-Ray Skull",
      "score": 4,
      "rationale": "May be appropriate for skull fracture screening in stable patients"
    }
  ],
  "insurance_id": "770e8400-e29b-41d4-a716-446655440006",
  "created_at": "2026-04-30T15:45:00Z",
  "updated_at": "2026-04-30T15:45:00Z"
}
```

#### Business Rules

1. **Accession Number Generation**: Auto-generated in format `ORD-{YEAR}-{SEQUENCE}` (e.g., ORD-2026-001234)
2. **AI Appropriateness Check**: 
   - Triggered automatically via POST to AI Appropriateness Service (`http://ai-appropriateness:5000/ai/appropriateness/score`)
   - Timeout: 3 seconds (proceed without score if timeout)
   - Cache hit rate: 80% (by exam_type + clinical_indication)
   - Response time: <3 seconds (end-to-end)
3. **Low Score Override**: If `appropriateness_score < 7`, order requires `override_justification` field
4. **Status**: All new orders created with status `PENDING`
5. **Audit Logging**: Create audit log entry with action=CREATE, resource_type=ORDER, phi_flag=true
6. **HL7 Integration**: Order creation triggers HL7 ORM^O01 message generation (optional, based on configuration)

#### Error Responses

**400 Bad Request - Missing Required Field**
```json
{
  "error": "ValidationError",
  "message": "Missing required field: clinical_indication",
  "details": {
    "field": "clinical_indication",
    "constraint": "required"
  },
  "timestamp": "2026-04-30T14:30:00Z"
}
```

**400 Bad Request - Low Score Without Override**
```json
{
  "error": "ValidationError",
  "message": "Order has low appropriateness score (3). Override justification required.",
  "details": {
    "appropriateness_score": 3,
    "appropriateness_category": "Usually Not Appropriate",
    "alternatives": [
      {
        "exam_type": "CT Brain without contrast",
        "score": 9
      }
    ],
    "required_field": "override_justification"
  },
  "timestamp": "2026-04-30T14:30:00Z"
}
```

**401 Unauthorized**
```json
{
  "error": "Unauthorized",
  "message": "Invalid or expired JWT token",
  "timestamp": "2026-04-30T14:30:00Z"
}
```

**403 Forbidden**
```json
{
  "error": "Forbidden",
  "message": "Insufficient permissions. Required: orders:create",
  "details": {
    "user_role": "TECHNOLOGIST",
    "required_permission": "orders:create"
  },
  "timestamp": "2026-04-30T14:30:00Z"
}
```

**404 Not Found - Patient Not Found**
```json
{
  "error": "NotFound",
  "message": "Patient not found",
  "details": {
    "patient_id": "550e8400-e29b-41d4-a716-446655440000"
  },
  "timestamp": "2026-04-30T14:30:00Z"
}
```

**500 Internal Server Error**
```json
{
  "error": "InternalServerError",
  "message": "Failed to create order due to database error",
  "details": {
    "error_code": "DB_CONNECTION_ERROR"
  },
  "timestamp": "2026-04-30T14:30:00Z"
}
```

---

---

### 1.2 Get Order Details

Retrieve complete details for a specific order including patient demographics and status history.

#### Endpoint
```
GET /api/v1/orders/{order_id}
```

#### Request Headers
```
Authorization: Bearer {jwt_token}
```

#### Path Parameters

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `order_id` | UUID | Yes | Order identifier |

#### Request Example
```
GET /api/v1/orders/880e8400-e29b-41d4-a716-446655440003
Authorization: Bearer eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9...
```

#### Response Schema

| Field | Type | Description |
|-------|------|-------------|
| `order_id` | UUID | Order identifier |
| `accession_number` | string | Human-readable order number |
| `patient` | object | Patient demographics |
| `patient.patient_id` | UUID | Patient identifier |
| `patient.mrn` | string | Medical Record Number |
| `patient.first_name` | string | Patient first name |
| `patient.last_name` | string | Patient last name |
| `patient.date_of_birth` | string | Date of birth (YYYY-MM-DD) |
| `patient.gender` | string | Gender (M/F/O) |
| `patient.phone` | string | Phone number |
| `exam_type` | string | Exam description |
| `clinical_indication` | string | Clinical reason |
| `ordering_physician` | object | Physician details |
| `ordering_physician.user_id` | UUID | Physician identifier |
| `ordering_physician.first_name` | string | Physician first name |
| `ordering_physician.last_name` | string | Physician last name |
| `ordering_physician.email` | string | Physician email |
| `priority` | string | Order priority |
| `status` | string | Current order status |
| `appropriateness_score` | integer | AI score 1-9 (nullable) |
| `appropriateness_category` | string | Score category |
| `appropriateness_rationale` | string | AI explanation |
| `override_justification` | string | Override reason (if applicable) |
| `insurance` | object | Insurance details (nullable) |
| `insurance.insurance_id` | UUID | Insurance identifier |
| `insurance.payer_name` | string | Insurance company name |
| `insurance.policy_number` | string | Encrypted policy number (masked in response) |
| `referring_diagnosis` | string | Initial diagnosis |
| `status_history` | array | Status change audit trail |
| `created_at` | string | ISO 8601 timestamp |
| `updated_at` | string | ISO 8601 timestamp |

#### Success Response (200 OK)
```json
{
  "order_id": "880e8400-e29b-41d4-a716-446655440003",
  "accession_number": "ORD-2026-001234",
  "patient": {
    "patient_id": "550e8400-e29b-41d4-a716-446655440000",
    "mrn": "123456",
    "first_name": "John",
    "last_name": "Doe",
    "date_of_birth": "1980-01-01",
    "gender": "M",
    "phone": "555-1234",
    "email": "john.doe@example.com"
  },
  "exam_type": "MRI Brain without contrast",
  "clinical_indication": "Severe headache for 3 weeks, no trauma, persistent despite medication",
  "ordering_physician": {
    "user_id": "660e8400-e29b-41d4-a716-446655440001",
    "first_name": "Jane",
    "last_name": "Smith",
    "email": "jane.smith@clinic.com",
    "specialty": "Neurology"
  },
  "priority": "ROUTINE",
  "status": "SCHEDULED",
  "appropriateness_score": 8,
  "appropriateness_category": "Usually Appropriate",
  "appropriateness_rationale": "MRI preferred for headache evaluation without trauma or acute symptoms",
  "override_justification": null,
  "insurance": {
    "insurance_id": "770e8400-e29b-41d4-a716-446655440002",
    "payer_name": "Aetna Insurance",
    "policy_number": "****3456",
    "is_primary": true
  },
  "referring_diagnosis": "Chronic headache, rule out intracranial pathology",
  "status_history": [
    {
      "status": "PENDING",
      "changed_at": "2026-04-30T14:30:00Z",
      "changed_by": "Dr. Jane Smith",
      "reason": "Order created"
    },
    {
      "status": "SCHEDULED",
      "changed_at": "2026-04-30T15:00:00Z",
      "changed_by": "Front Desk Admin",
      "reason": "Appointment scheduled for 2026-05-05"
    }
  ],
  "created_at": "2026-04-30T14:30:00Z",
  "updated_at": "2026-04-30T15:00:00Z"
}
```

#### Business Rules

1. **PHI Access**: Triggers audit log entry with action=READ, resource_type=ORDER, phi_flag=true
2. **Authorization**: User must have `orders:read` permission
3. **Sensitive Data**: Insurance policy number masked (show last 4 digits only)
4. **Status History**: Includes complete audit trail of all status changes
5. **Related Records**: Optionally include related appointment and exam data (query parameter)

#### Error Responses

**404 Not Found**
```json
{
  "error": "NotFound",
  "message": "Order not found",
  "details": {
    "order_id": "880e8400-e29b-41d4-a716-446655440099"
  },
  "timestamp": "2026-04-30T14:30:00Z"
}
```

**401 Unauthorized**
```json
{
  "error": "Unauthorized",
  "message": "Invalid or expired JWT token",
  "timestamp": "2026-04-30T14:30:00Z"
}
```

**403 Forbidden**
```json
{
  "error": "Forbidden",
  "message": "Insufficient permissions. Required: orders:read",
  "details": {
    "user_role": "BILLING_SPECIALIST",
    "required_permission": "orders:read"
  },
  "timestamp": "2026-04-30T14:30:00Z"
}
```

---

---

### 1.3 Update Order Status

Update the status of an existing order with audit trail.

#### Endpoint
```
PUT /api/v1/orders/{order_id}/status
```

#### Request Headers
```
Authorization: Bearer {jwt_token}
Content-Type: application/json
```

#### Path Parameters

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `order_id` | UUID | Yes | Order identifier |

#### Request Body Schema

| Field | Type | Required | Validation | Description |
|-------|------|----------|------------|-------------|
| `status` | string | Yes | Enum: PENDING, SCHEDULED, IN_PROGRESS, COMPLETED, CANCELLED | New order status |
| `reason` | string | No | Max 500 chars | Reason for status change |
| `updated_by` | string | No | Max 255 chars | User making the change (auto-filled from JWT if not provided) |

#### Request Example
```json
{
  "status": "SCHEDULED",
  "reason": "Appointment scheduled for 2026-05-05 at 14:00"
}
```

#### Response Schema

| Field | Type | Description |
|-------|------|-------------|
| `order_id` | UUID | Order identifier |
| `accession_number` | string | Human-readable order number |
| `status` | string | New order status |
| `previous_status` | string | Previous order status |
| `updated_by` | string | User who made the change |
| `reason` | string | Reason for change |
| `updated_at` | string | ISO 8601 timestamp |

#### Success Response (200 OK)
```json
{
  "order_id": "880e8400-e29b-41d4-a716-446655440003",
  "accession_number": "ORD-2026-001234",
  "status": "SCHEDULED",
  "previous_status": "PENDING",
  "updated_by": "Front Desk Admin (admin@clinic.com)",
  "reason": "Appointment scheduled for 2026-05-05 at 14:00",
  "updated_at": "2026-04-30T15:00:00Z"
}
```

#### Business Rules

1. **Status Transitions**: Valid transitions only
   - PENDING → SCHEDULED, CANCELLED
   - SCHEDULED → IN_PROGRESS, CANCELLED
   - IN_PROGRESS → COMPLETED, CANCELLED
   - COMPLETED → (final state, no transitions allowed)
   - CANCELLED → (final state, no transitions allowed)
2. **Audit Logging**: 
   - Create audit log entry with action=UPDATE, resource_type=ORDER
   - Store status change in status_history
3. **Authorization**: User must have `orders:update` permission
4. **Cancellation**: Cancelled orders require `reason` field
5. **Notification**: Status changes trigger notifications to relevant parties (physician, patient, technologist)

#### Error Responses

**400 Bad Request - Invalid Status Transition**
```json
{
  "error": "ValidationError",
  "message": "Invalid status transition",
  "details": {
    "current_status": "COMPLETED",
    "requested_status": "PENDING",
    "allowed_transitions": []
  },
  "timestamp": "2026-04-30T14:30:00Z"
}
```

**400 Bad Request - Missing Reason for Cancellation**
```json
{
  "error": "ValidationError",
  "message": "Cancellation reason required",
  "details": {
    "status": "CANCELLED",
    "required_field": "reason"
  },
  "timestamp": "2026-04-30T14:30:00Z"
}
```

**404 Not Found**
```json
{
  "error": "NotFound",
  "message": "Order not found",
  "details": {
    "order_id": "880e8400-e29b-41d4-a716-446655440099"
  },
  "timestamp": "2026-04-30T14:30:00Z"
}
```

**401 Unauthorized**
```json
{
  "error": "Unauthorized",
  "message": "Invalid or expired JWT token",
  "timestamp": "2026-04-30T14:30:00Z"
}
```

**403 Forbidden**
```json
{
  "error": "Forbidden",
  "message": "Insufficient permissions. Required: orders:update",
  "details": {
    "user_role": "REFERRING_PHYSICIAN",
    "required_permission": "orders:update"
  },
  "timestamp": "2026-04-30T14:30:00Z"
}
```

---

---

### 1.4 List Orders with Filters

Retrieve a paginated list of orders with advanced filtering capabilities.

#### Endpoint
```
GET /api/v1/orders
```

#### Request Headers
```
Authorization: Bearer {jwt_token}
```

#### Query Parameters

| Parameter | Type | Required | Validation | Description |
|-----------|------|----------|------------|-------------|
| `physician_id` | UUID | No | Valid UUID | Filter by ordering physician |
| `patient_id` | UUID | No | Valid UUID | Filter by patient |
| `status` | string | No | Enum: PENDING, SCHEDULED, IN_PROGRESS, COMPLETED, CANCELLED | Filter by status |
| `start_date` | string | No | ISO 8601 date (YYYY-MM-DD) | Start of date range (created_at) |
| `end_date` | string | No | ISO 8601 date (YYYY-MM-DD) | End of date range (created_at) |
| `exam_type` | string | No | Max 100 chars | Partial match on exam type |
| `priority` | string | No | Enum: ROUTINE, URGENT, STAT | Filter by priority |
| `accession_number` | string | No | Exact match | Search by accession number |
| `page` | integer | No | Min: 1, Default: 1 | Page number |
| `limit` | integer | No | Min: 1, Max: 100, Default: 20 | Items per page |
| `sort_by` | string | No | Default: created_at | Sort field (created_at, updated_at, priority) |
| `sort_order` | string | No | Enum: asc, desc, Default: desc | Sort direction |

#### Request Example
```
GET /api/v1/orders?status=PENDING&priority=STAT&start_date=2026-04-01&end_date=2026-04-30&page=1&limit=20&sort_by=created_at&sort_order=desc
Authorization: Bearer eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9...
```

#### Response Schema

| Field | Type | Description |
|-------|------|-------------|
| `total_count` | integer | Total number of orders matching filters |
| `page` | integer | Current page number |
| `limit` | integer | Items per page |
| `total_pages` | integer | Total number of pages |
| `items` | array | Array of order objects |

#### Success Response (200 OK)
```json
{
  "total_count": 45,
  "page": 1,
  "limit": 20,
  "total_pages": 3,
  "items": [
    {
      "order_id": "880e8400-e29b-41d4-a716-446655440010",
      "accession_number": "ORD-2026-001245",
      "patient_id": "550e8400-e29b-41d4-a716-446655440020",
      "patient_name": "Sarah Johnson",
      "patient_mrn": "234567",
      "exam_type": "CT Brain without contrast",
      "clinical_indication": "Head trauma, suspected hemorrhage",
      "ordering_physician_id": "660e8400-e29b-41d4-a716-446655440001",
      "ordering_physician_name": "Dr. Jane Smith",
      "priority": "STAT",
      "status": "PENDING",
      "appropriateness_score": 9,
      "appropriateness_category": "Usually Appropriate",
      "created_at": "2026-04-30T16:30:00Z",
      "updated_at": "2026-04-30T16:30:00Z"
    },
    {
      "order_id": "880e8400-e29b-41d4-a716-446655440011",
      "accession_number": "ORD-2026-001244",
      "patient_id": "550e8400-e29b-41d4-a716-446655440021",
      "patient_name": "Michael Chen",
      "patient_mrn": "234568",
      "exam_type": "X-Ray Chest PA and Lateral",
      "clinical_indication": "Cough and fever, rule out pneumonia",
      "ordering_physician_id": "660e8400-e29b-41d4-a716-446655440002",
      "ordering_physician_name": "Dr. Robert Lee",
      "priority": "STAT",
      "status": "PENDING",
      "appropriateness_score": 8,
      "appropriateness_category": "Usually Appropriate",
      "created_at": "2026-04-30T16:15:00Z",
      "updated_at": "2026-04-30T16:15:00Z"
    }
  ]
}
```

#### Business Rules

1. **Authorization**: User must have `orders:read` permission
2. **Filtering**: All filters are optional, multiple filters are combined with AND logic
3. **Pagination**: Default page=1, limit=20, max limit=100
4. **Date Range**: Both start_date and end_date are inclusive
5. **Exam Type Search**: Case-insensitive partial match
6. **Performance**: Query optimized with database indexes on status, priority, physician_id, patient_id, created_at
7. **Audit Logging**: Bulk read operations logged with action=LIST, resource_type=ORDER

#### Error Responses

**400 Bad Request - Invalid Query Parameter**
```json
{
  "error": "ValidationError",
  "message": "Invalid query parameter",
  "details": {
    "parameter": "limit",
    "value": 150,
    "constraint": "max: 100"
  },
  "timestamp": "2026-04-30T14:30:00Z"
}
```

**400 Bad Request - Invalid Date Range**
```json
{
  "error": "ValidationError",
  "message": "Invalid date range: end_date must be after start_date",
  "details": {
    "start_date": "2026-04-30",
    "end_date": "2026-04-01"
  },
  "timestamp": "2026-04-30T14:30:00Z"
}
```

**401 Unauthorized**
```json
{
  "error": "Unauthorized",
  "message": "Invalid or expired JWT token",
  "timestamp": "2026-04-30T14:30:00Z"
}
```

**403 Forbidden**
```json
{
  "error": "Forbidden",
  "message": "Insufficient permissions. Required: orders:read",
  "details": {
    "user_role": "TECHNOLOGIST",
    "required_permission": "orders:read"
  },
  "timestamp": "2026-04-30T14:30:00Z"
}
```

---

---

### 1.5 Generate HL7 ORM Message

Generate and optionally transmit HL7 ORM^O01 message for order to external EMR via Mirth Connect.

#### Endpoint
```
POST /api/v1/orders/{order_id}/hl7
```

#### Request Headers
```
Authorization: Bearer {jwt_token}
Content-Type: application/json
```

#### Path Parameters

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `order_id` | UUID | Yes | Order identifier |

#### Request Body Schema

| Field | Type | Required | Validation | Description |
|-------|------|----------|------------|-------------|
| `destination` | string | Yes | Must match configured EMR endpoint | EMR identifier (e.g., "MAIN_EMR", "CLINIC_EMR") |
| `send_immediately` | boolean | No | Default: true | Send message immediately or queue for batch processing |
| `include_insurance` | boolean | No | Default: true | Include insurance information in message |
| `include_diagnosis` | boolean | No | Default: true | Include referring diagnosis in message |

#### Request Example
```json
{
  "destination": "MAIN_EMR",
  "send_immediately": true,
  "include_insurance": true,
  "include_diagnosis": true
}
```

#### Response Schema

| Field | Type | Description |
|-------|------|-------------|
| `hl7_message_id` | string | Unique message identifier (format: MSG-{TIMESTAMP}-{SEQUENCE}) |
| `order_id` | UUID | Order identifier |
| `accession_number` | string | Order accession number |
| `message_type` | string | HL7 message type (ORM^O01) |
| `destination` | string | Target EMR identifier |
| `message_status` | string | QUEUED, SENT, ACKNOWLEDGED, FAILED |
| `ack_received` | boolean | HL7 ACK received from destination |
| `ack_code` | string | ACK response code (AA=Accepted, AE=Error, AR=Rejected) |
| `sent_at` | string | ISO 8601 timestamp (null if queued) |
| `ack_received_at` | string | ISO 8601 timestamp (null if no ACK) |
| `message_preview` | string | First 200 chars of HL7 message |
| `retry_count` | integer | Number of transmission retries |

#### Success Response (200 OK)
```json
{
  "hl7_message_id": "MSG-20260430163000-001",
  "order_id": "880e8400-e29b-41d4-a716-446655440003",
  "accession_number": "ORD-2026-001234",
  "message_type": "ORM^O01",
  "destination": "MAIN_EMR",
  "message_status": "ACKNOWLEDGED",
  "ack_received": true,
  "ack_code": "AA",
  "sent_at": "2026-04-30T16:30:00Z",
  "ack_received_at": "2026-04-30T16:30:02Z",
  "message_preview": "MSH|^~\\&|RIS|FACILITY|EMR|HOSPITAL|20260430163000||ORM^O01|MSG-20260430163000-001|P|2.5\nPID|1||123456^^^MRN||Doe^John||19800101|M\nORC|NW|ORD-2026-001234||||||20260430163000\nOBR|1|ORD-2026-001234||71551^MRI Brain w/o contrast|||...",
  "retry_count": 0
}
```

#### HL7 Message Format (ORM^O01)

The generated HL7 message follows this structure:

```
MSH|^~\&|RIS|FACILITY|EMR|HOSPITAL|20260430163000||ORM^O01|MSG-20260430163000-001|P|2.5
PID|1||123456^^^MRN||Doe^John^M||19800101|M|||123 Main St^^Springfield^IL^62701||555-1234|
IN1|1|PPO123|AETNA|Aetna Insurance|||||||Policy123456|Group789
ORC|NW|ORD-2026-001234||||||20260430163000
OBR|1|ORD-2026-001234||71551^MRI Brain w/o contrast|||20260430163000||||||||||||||||||||Severe headache for 3 weeks, no trauma
```

**HL7 Segments:**
- **MSH** (Message Header): Version 2.5, message type ORM^O01
- **PID** (Patient Identification): Patient demographics from patients table
- **IN1** (Insurance): Insurance information (if include_insurance=true)
- **ORC** (Common Order): Order control code (NW = New Order)
- **OBR** (Observation Request): Exam details, CPT code, clinical indication

#### Business Rules

1. **Mirth Connect Integration**: 
   - Order Service POSTs JSON to Mirth REST endpoint: `http://mirth-connect:8080/channels/orm-outbound`
   - Mirth transforms JSON → HL7 v2.x format
   - Mirth sends via MLLP over TLS to EMR endpoint (port 2575)
2. **Message Persistence**: All HL7 messages stored in Mirth PostgreSQL database for audit trail
3. **Retry Logic**: Failed transmissions retried with exponential backoff (1 min, 2 min, 5 min, 10 min)
4. **ACK Handling**: 
   - AA (Application Accept) → message_status=ACKNOWLEDGED
   - AE (Application Error) → message_status=FAILED, retry
   - AR (Application Reject) → message_status=FAILED, manual review required
5. **Timeout**: 10 seconds for ACK response, queue for retry if timeout
6. **Authorization**: User must have `orders:update` permission
7. **Audit Logging**: Create audit log entry with action=HL7_SEND, resource_type=ORDER

#### Error Responses

**400 Bad Request - Invalid Destination**
```json
{
  "error": "ValidationError",
  "message": "Invalid destination EMR",
  "details": {
    "destination": "UNKNOWN_EMR",
    "configured_destinations": ["MAIN_EMR", "CLINIC_EMR"]
  },
  "timestamp": "2026-04-30T14:30:00Z"
}
```

**404 Not Found**
```json
{
  "error": "NotFound",
  "message": "Order not found",
  "details": {
    "order_id": "880e8400-e29b-41d4-a716-446655440099"
  },
  "timestamp": "2026-04-30T14:30:00Z"
}
```

**500 Internal Server Error - Mirth Connection Failed**
```json
{
  "error": "InternalServerError",
  "message": "Failed to connect to Mirth Connect HL7 broker",
  "details": {
    "mirth_endpoint": "http://mirth-connect:8080/channels/orm-outbound",
    "error_code": "CONNECTION_REFUSED"
  },
  "timestamp": "2026-04-30T14:30:00Z"
}
```

**500 Internal Server Error - HL7 Transmission Failed**
```json
{
  "error": "InternalServerError",
  "message": "HL7 message transmission failed",
  "details": {
    "hl7_message_id": "MSG-20260430163000-001",
    "destination": "MAIN_EMR",
    "ack_code": "AR",
    "ack_message": "Invalid patient identifier",
    "retry_count": 3
  },
  "timestamp": "2026-04-30T14:30:00Z"
}
```

---

---

---

## Scheduling & Appointments

**Total Endpoints:** 5

### 2.1 Query Available Slots

Query available appointment slots for a specific modality, date, and duration.

#### Endpoint
```
GET /api/v1/appointments/slots
```

#### Request Headers
```
Authorization: Bearer {jwt_token}
```

#### Query Parameters

| Parameter | Type | Required | Validation | Description |
|-----------|------|----------|------------|-------------|
| `modality` | string | Yes | Enum: MRI, CT, XRAY, US, FLUORO | Imaging modality type |
| `date` | string | Yes | ISO 8601 date (YYYY-MM-DD), must be future date | Appointment date |
| `duration_minutes` | integer | Yes | Min: 15, Max: 180 | Expected exam duration |
| `room_id` | string | No | Max 50 chars | Specific room identifier (optional) |
| `preferred_time` | string | No | Format: HH:MM (24-hour) | Preferred time of day |

#### Request Example
```
GET /api/v1/appointments/slots?modality=MRI&date=2026-05-05&duration_minutes=60&preferred_time=14:00
Authorization: Bearer eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9...
```

#### Response Schema

| Field | Type | Description |
|-------|------|-------------|
| `date` | string | Requested date (YYYY-MM-DD) |
| `modality` | string | Requested modality |
| `duration_minutes` | integer | Requested duration |
| `total_slots` | integer | Total number of available slots |
| `slots` | array | Array of available time slots |

**Slot Object:**

| Field | Type | Description |
|-------|------|-------------|
| `slot_time` | string | Slot start time (ISO 8601 with timezone) |
| `slot_time_display` | string | Human-readable time (HH:MM AM/PM) |
| `modality` | string | Modality type |
| `room` | string | Room identifier |
| `duration_minutes` | integer | Available duration |
| `is_available` | boolean | Slot availability status |
| `assigned_technologist` | object | Technologist assigned to this slot (nullable) |
| `notes` | string | Additional notes (e.g., "Last slot of the day") |

#### Success Response (200 OK)
```json
{
  "date": "2026-05-05",
  "modality": "MRI",
  "duration_minutes": 60,
  "total_slots": 8,
  "slots": [
    {
      "slot_time": "2026-05-05T09:00:00-05:00",
      "slot_time_display": "09:00 AM",
      "modality": "MRI",
      "room": "MRI_ROOM_1",
      "duration_minutes": 60,
      "is_available": true,
      "assigned_technologist": {
        "user_id": "660e8400-e29b-41d4-a716-446655440010",
        "first_name": "Sarah",
        "last_name": "Johnson",
        "specialty": "MRI Technologist"
      },
      "notes": null
    },
    {
      "slot_time": "2026-05-05T10:00:00-05:00",
      "slot_time_display": "10:00 AM",
      "modality": "MRI",
      "room": "MRI_ROOM_1",
      "duration_minutes": 60,
      "is_available": true,
      "assigned_technologist": {
        "user_id": "660e8400-e29b-41d4-a716-446655440010",
        "first_name": "Sarah",
        "last_name": "Johnson",
        "specialty": "MRI Technologist"
      },
      "notes": null
    },
    {
      "slot_time": "2026-05-05T14:00:00-05:00",
      "slot_time_display": "02:00 PM",
      "modality": "MRI",
      "room": "MRI_ROOM_1",
      "duration_minutes": 60,
      "is_available": true,
      "assigned_technologist": {
        "user_id": "660e8400-e29b-41d4-a716-446655440010",
        "first_name": "Sarah",
        "last_name": "Johnson",
        "specialty": "MRI Technologist"
      },
      "notes": "Preferred time slot"
    },
    {
      "slot_time": "2026-05-05T15:00:00-05:00",
      "slot_time_display": "03:00 PM",
      "modality": "MRI",
      "room": "MRI_ROOM_1",
      "duration_minutes": 60,
      "is_available": true,
      "assigned_technologist": {
        "user_id": "660e8400-e29b-41d4-a716-446655440010",
        "first_name": "Sarah",
        "last_name": "Johnson",
        "specialty": "MRI Technologist"
      },
      "notes": null
    }
  ]
}
```

#### Business Rules

1. **Real-Time Availability**: 
   - Check existing appointments for conflicts
   - Consider room capacity and technologist availability
   - Account for cleanup/setup time between appointments (15 minutes buffer)
2. **Operating Hours**: 
   - MRI: 8:00 AM - 6:00 PM (Monday-Friday), 9:00 AM - 3:00 PM (Saturday)
   - CT: 7:00 AM - 7:00 PM (Monday-Saturday)
   - X-Ray: 7:00 AM - 5:00 PM (Monday-Friday)
   - Ultrasound: 8:00 AM - 5:00 PM (Monday-Friday)
3. **Slot Generation**: Generate slots at 15-minute intervals within operating hours
4. **Resource Allocation**: Each modality has dedicated rooms and technologists
5. **Preferred Time**: If provided, prioritize slots near preferred time in response order
6. **Redis Caching**: Cache slot availability for 5 minutes to improve performance
7. **Authorization**: User must have `appointments:read` permission

#### Error Responses

**400 Bad Request - Past Date**
```json
{
  "error": "ValidationError",
  "message": "Cannot query slots for past dates",
  "details": {
    "requested_date": "2026-04-01",
    "current_date": "2026-04-30"
  },
  "timestamp": "2026-04-30T14:30:00Z"
}
```

**400 Bad Request - Invalid Duration**
```json
{
  "error": "ValidationError",
  "message": "Invalid duration",
  "details": {
    "duration_minutes": 200,
    "max_duration": 180,
    "constraint": "Duration must be between 15 and 180 minutes"
  },
  "timestamp": "2026-04-30T14:30:00Z"
}
```

**400 Bad Request - Invalid Modality**
```json
{
  "error": "ValidationError",
  "message": "Invalid modality",
  "details": {
    "modality": "PET",
    "allowed_modalities": ["MRI", "CT", "XRAY", "US", "FLUORO"]
  },
  "timestamp": "2026-04-30T14:30:00Z"
}
```

**401 Unauthorized**
```json
{
  "error": "Unauthorized",
  "message": "Invalid or expired JWT token",
  "timestamp": "2026-04-30T14:30:00Z"
}
```

**403 Forbidden**
```json
{
  "error": "Forbidden",
  "message": "Insufficient permissions. Required: appointments:read",
  "details": {
    "user_role": "BILLING_SPECIALIST",
    "required_permission": "appointments:read"
  },
  "timestamp": "2026-04-30T14:30:00Z"
}
```

---

---

### 2.2 Book Appointment

Create a new appointment for a patient order and trigger DICOM MWL entry creation.

#### Endpoint
```
POST /api/v1/appointments
```

#### Request Headers
```
Authorization: Bearer {jwt_token}
Content-Type: application/json
```

#### Request Body Schema

| Field | Type | Required | Validation | Description |
|-------|------|----------|------------|-------------|
| `order_id` | UUID | Yes | Must exist and have status PENDING | Order identifier |
| `slot_time` | string | Yes | ISO 8601 timestamp, must be future | Appointment date and time |
| `modality` | string | Yes | Enum: MRI, CT, XRAY, US, FLUORO | Imaging modality |
| `room_id` | string | Yes | Must exist and match modality | Room identifier |
| `duration_minutes` | integer | No | Min: 15, Max: 180, Default: 60 | Expected exam duration |
| `special_instructions` | string | No | Max 1000 chars | Special patient or procedure instructions |
| `assigned_technologist_id` | UUID | No | Must have TECHNOLOGIST role | Pre-assign technologist (optional) |

#### Request Example
```json
{
  "order_id": "880e8400-e29b-41d4-a716-446655440003",
  "slot_time": "2026-05-05T14:00:00-05:00",
  "modality": "MRI",
  "room_id": "MRI_ROOM_1",
  "duration_minutes": 60,
  "special_instructions": "Patient has claustrophobia, may need sedation. Contrast allergy documented.",
  "assigned_technologist_id": "660e8400-e29b-41d4-a716-446655440010"
}
```

#### Response Schema

| Field | Type | Description |
|-------|------|-------------|
| `appointment_id` | UUID | Unique appointment identifier |
| `confirmation_number` | string | Human-readable confirmation number (format: APPT-{YEAR}-{SEQUENCE}) |
| `order_id` | UUID | Order identifier |
| `accession_number` | string | Order accession number |
| `patient_details` | object | Patient information |
| `patient_details.patient_id` | UUID | Patient identifier |
| `patient_details.mrn` | string | Medical Record Number |
| `patient_details.first_name` | string | Patient first name |
| `patient_details.last_name` | string | Patient last name |
| `patient_details.date_of_birth` | string | Date of birth |
| `patient_details.phone` | string | Contact phone number |
| `patient_details.email` | string | Contact email |
| `scheduled_time` | string | ISO 8601 timestamp |
| `scheduled_time_display` | string | Human-readable time |
| `modality` | string | Imaging modality |
| `room` | string | Room identifier |
| `duration_minutes` | integer | Exam duration |
| `assigned_technologist` | object | Technologist details (nullable) |
| `status` | string | Appointment status (SCHEDULED) |
| `special_instructions` | string | Special instructions |
| `dicom_worklist_id` | string | Orthanc MWL entry identifier |
| `notification_sent` | boolean | Patient notification sent flag |
| `created_at` | string | ISO 8601 timestamp |

#### Success Response (201 Created)
```json
{
  "appointment_id": "990e8400-e29b-41d4-a716-446655440050",
  "confirmation_number": "APPT-2026-005678",
  "order_id": "880e8400-e29b-41d4-a716-446655440003",
  "accession_number": "ORD-2026-001234",
  "patient_details": {
    "patient_id": "550e8400-e29b-41d4-a716-446655440000",
    "mrn": "123456",
    "first_name": "John",
    "last_name": "Doe",
    "date_of_birth": "1980-01-01",
    "phone": "555-1234",
    "email": "john.doe@example.com"
  },
  "scheduled_time": "2026-05-05T14:00:00-05:00",
  "scheduled_time_display": "Monday, May 5, 2026 at 02:00 PM",
  "modality": "MRI",
  "room": "MRI_ROOM_1",
  "duration_minutes": 60,
  "assigned_technologist": {
    "user_id": "660e8400-e29b-41d4-a716-446655440010",
    "first_name": "Sarah",
    "last_name": "Johnson",
    "email": "sarah.johnson@clinic.com",
    "phone": "555-9876"
  },
  "status": "SCHEDULED",
  "special_instructions": "Patient has claustrophobia, may need sedation. Contrast allergy documented.",
  "dicom_worklist_id": "1.2.840.113619.2.55.3.MWL.20260430.143000.1",
  "notification_sent": true,
  "created_at": "2026-04-30T16:30:00Z"
}
```

#### Business Rules

1. **Slot Reservation**: 
   - Check real-time slot availability
   - Reserve slot for 5 minutes during booking process
   - Release slot if booking not completed within 5 minutes
2. **Order Status Update**: Change order status from PENDING → SCHEDULED
3. **DICOM MWL Creation**: 
   - Automatically trigger POST to `/api/v1/dicom/worklist` endpoint
   - Create MWL entry in Orthanc for zero-typing workflow
   - Include patient demographics, accession number, scheduled time
4. **Patient Notification**: 
   - Send appointment confirmation email with date, time, location, instructions
   - Send SMS reminder 24 hours before appointment
5. **Audit Logging**: Create audit log entry with action=CREATE, resource_type=APPOINTMENT
6. **Authorization**: User must have `appointments:create` permission
7. **Insurance Check**: Optionally trigger insurance eligibility verification (async)

#### Error Responses

**400 Bad Request - Slot Unavailable**
```json
{
  "error": "ValidationError",
  "message": "Selected time slot is no longer available",
  "details": {
    "slot_time": "2026-05-05T14:00:00-05:00",
    "room_id": "MRI_ROOM_1",
    "conflict": "Another appointment was booked at this time"
  },
  "timestamp": "2026-04-30T14:30:00Z"
}
```

**400 Bad Request - Order Already Scheduled**
```json
{
  "error": "ValidationError",
  "message": "Order already has a scheduled appointment",
  "details": {
    "order_id": "880e8400-e29b-41d4-a716-446655440003",
    "existing_appointment_id": "990e8400-e29b-41d4-a716-446655440049",
    "scheduled_time": "2026-05-04T10:00:00-05:00"
  },
  "timestamp": "2026-04-30T14:30:00Z"
}
```

**400 Bad Request - Past Time**
```json
{
  "error": "ValidationError",
  "message": "Cannot book appointment in the past",
  "details": {
    "slot_time": "2026-04-29T14:00:00-05:00",
    "current_time": "2026-04-30T16:30:00Z"
  },
  "timestamp": "2026-04-30T14:30:00Z"
}
```

**404 Not Found - Order Not Found**
```json
{
  "error": "NotFound",
  "message": "Order not found",
  "details": {
    "order_id": "880e8400-e29b-41d4-a716-446655440099"
  },
  "timestamp": "2026-04-30T14:30:00Z"
}
```

**401 Unauthorized**
```json
{
  "error": "Unauthorized",
  "message": "Invalid or expired JWT token",
  "timestamp": "2026-04-30T14:30:00Z"
}
```

**403 Forbidden**
```json
{
  "error": "Forbidden",
  "message": "Insufficient permissions. Required: appointments:create",
  "details": {
    "user_role": "RADIOLOGIST",
    "required_permission": "appointments:create"
  },
  "timestamp": "2026-04-30T14:30:00Z"
}
```

**500 Internal Server Error - DICOM MWL Failed**
```json
{
  "error": "InternalServerError",
  "message": "Appointment created but DICOM worklist entry creation failed",
  "details": {
    "appointment_id": "990e8400-e29b-41d4-a716-446655440050",
    "dicom_error": "Connection to Orthanc failed",
    "action_required": "Manual MWL entry creation required"
  },
  "timestamp": "2026-04-30T14:30:00Z"
}
```

---

---

### 2.3 Digital Check-In

Check in a patient for their scheduled appointment with consent and insurance verification.

#### Endpoint
```
POST /api/v1/appointments/{appointment_id}/checkin
```

#### Request Headers
```
Authorization: Bearer {jwt_token}
Content-Type: application/json
```

#### Path Parameters

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `appointment_id` | UUID | Yes | Appointment identifier |

#### Request Body Schema

| Field | Type | Required | Validation | Description |
|-------|------|----------|------------|-------------|
| `consent_signed` | boolean | Yes | Must be true | Patient consent obtained |
| `insurance_verified` | boolean | Yes | - | Insurance verification status |
| `arrival_time` | string | No | ISO 8601 timestamp, Default: now | Patient arrival time |
| `checked_in_by` | string | No | Max 255 chars, Auto-filled from JWT | Staff member performing check-in |
| `copay_collected` | boolean | No | Default: false | Copay payment collected flag |
| `copay_amount` | number | Conditional | Required if copay_collected=true | Copay amount collected |
| `notes` | string | No | Max 500 chars | Additional check-in notes |

#### Request Example
```json
{
  "consent_signed": true,
  "insurance_verified": true,
  "arrival_time": "2026-05-05T13:45:00-05:00",
  "copay_collected": true,
  "copay_amount": 25.00,
  "notes": "Patient arrived 15 minutes early. All paperwork completed."
}
```

#### Response Schema

| Field | Type | Description |
|-------|------|-------------|
| `appointment_id` | UUID | Appointment identifier |
| `confirmation_number` | string | Confirmation number |
| `status` | string | Updated status (CHECKED_IN) |
| `patient_details` | object | Patient information |
| `scheduled_time` | string | Original scheduled time |
| `check_in_time` | string | Actual check-in timestamp |
| `arrival_time` | string | Patient arrival timestamp |
| `consent_signed` | boolean | Consent status |
| `insurance_verified` | boolean | Insurance verification status |
| `copay_collected` | boolean | Copay collection status |
| `copay_amount` | number | Copay amount (nullable) |
| `checked_in_by` | string | Staff member who checked in patient |
| `technologist_notified` | boolean | Technologist notification sent |
| `notes` | string | Check-in notes |
| `updated_at` | string | ISO 8601 timestamp |

#### Success Response (200 OK)
```json
{
  "appointment_id": "990e8400-e29b-41d4-a716-446655440050",
  "confirmation_number": "APPT-2026-005678",
  "status": "CHECKED_IN",
  "patient_details": {
    "patient_id": "550e8400-e29b-41d4-a716-446655440000",
    "mrn": "123456",
    "first_name": "John",
    "last_name": "Doe",
    "date_of_birth": "1980-01-01"
  },
  "scheduled_time": "2026-05-05T14:00:00-05:00",
  "check_in_time": "2026-05-05T13:50:00-05:00",
  "arrival_time": "2026-05-05T13:45:00-05:00",
  "consent_signed": true,
  "insurance_verified": true,
  "copay_collected": true,
  "copay_amount": 25.00,
  "checked_in_by": "Front Desk Admin (admin@clinic.com)",
  "technologist_notified": true,
  "notes": "Patient arrived 15 minutes early. All paperwork completed.",
  "updated_at": "2026-05-05T13:50:00-05:00"
}
```

#### Business Rules

1. **Check-In Window**: 
   - Early check-in allowed: 30 minutes before scheduled time
   - Late check-in allowed: 15 minutes after scheduled time
   - Outside window: Show warning but allow check-in
2. **Consent Validation**: 
   - `consent_signed` must be true to complete check-in
   - Store consent timestamp and staff member in audit log
3. **Insurance Re-Verification**: 
   - If `insurance_verified=true`, optionally re-run eligibility check
   - Update copay_amount from latest eligibility response
4. **Technologist Notification**: 
   - Send notification to assigned technologist via WebSocket
   - Display patient in technologist's worklist
5. **Appointment Status**: Change status from SCHEDULED → CHECKED_IN
6. **Audit Logging**: Create audit log entry with action=CHECKIN, resource_type=APPOINTMENT
7. **Authorization**: User must have `appointments:checkin` permission
8. **No-Show Prevention**: If patient no-shows, change status to NO_SHOW (separate endpoint)

#### Error Responses

**400 Bad Request - Consent Not Signed**
```json
{
  "error": "ValidationError",
  "message": "Patient consent required for check-in",
  "details": {
    "consent_signed": false,
    "required": true
  },
  "timestamp": "2026-05-05T13:50:00Z"
}
```

**400 Bad Request - Already Checked In**
```json
{
  "error": "ValidationError",
  "message": "Appointment already checked in",
  "details": {
    "appointment_id": "990e8400-e29b-41d4-a716-446655440050",
    "status": "CHECKED_IN",
    "check_in_time": "2026-05-05T13:30:00-05:00"
  },
  "timestamp": "2026-05-05T13:50:00Z"
}
```

**400 Bad Request - Check-In Too Early**
```json
{
  "error": "ValidationError",
  "message": "Check-in outside allowed window",
  "details": {
    "scheduled_time": "2026-05-05T14:00:00-05:00",
    "earliest_checkin": "2026-05-05T13:30:00-05:00",
    "current_time": "2026-05-05T12:00:00-05:00",
    "warning": "Patient is 2 hours early. Proceed with check-in?"
  },
  "timestamp": "2026-05-05T12:00:00Z"
}
```

**404 Not Found**
```json
{
  "error": "NotFound",
  "message": "Appointment not found",
  "details": {
    "appointment_id": "990e8400-e29b-41d4-a716-446655440099"
  },
  "timestamp": "2026-05-05T13:50:00Z"
}
```

**401 Unauthorized**
```json
{
  "error": "Unauthorized",
  "message": "Invalid or expired JWT token",
  "timestamp": "2026-05-05T13:50:00Z"
}
```

**403 Forbidden**
```json
{
  "error": "Forbidden",
  "message": "Insufficient permissions. Required: appointments:checkin",
  "details": {
    "user_role": "RADIOLOGIST",
    "required_permission": "appointments:checkin"
  },
  "timestamp": "2026-05-05T13:50:00Z"
}
```

---

---

### 2.4 Verify Insurance Eligibility

Verify patient insurance eligibility for a specific exam via external clearinghouse (Change Healthcare).

#### Endpoint
```
POST /api/v1/insurance/eligibility
```

#### Request Headers
```
Authorization: Bearer {jwt_token}
Content-Type: application/json
```

#### Request Body Schema

| Field | Type | Required | Validation | Description |
|-------|------|----------|------------|-------------|
| `patient_id` | UUID | Yes | Must exist in patients table | Patient identifier |
| `insurance_id` | UUID | Yes | Must exist in insurance table | Insurance policy identifier |
| `exam_type` | string | Yes | Max 100 chars | Exam description |
| `service_date` | string | Yes | ISO 8601 date (YYYY-MM-DD), must be future | Planned service date |
| `cpt_code` | string | No | Valid CPT code | CPT code for exam (optional, derived from exam_type if not provided) |

#### Request Example
```json
{
  "patient_id": "550e8400-e29b-41d4-a716-446655440000",
  "insurance_id": "770e8400-e29b-41d4-a716-446655440002",
  "exam_type": "MRI Brain without contrast",
  "service_date": "2026-05-05",
  "cpt_code": "70551"
}
```

#### Response Schema

| Field | Type | Description |
|-------|------|-------------|
| `eligibility_id` | UUID | Unique eligibility check identifier |
| `patient_id` | UUID | Patient identifier |
| `insurance_id` | UUID | Insurance policy identifier |
| `eligibility_verified` | boolean | Overall eligibility status |
| `eligibility_status` | string | Active, Inactive, Pending, Unknown |
| `coverage_status` | string | Covered, Not Covered, Partial, Unknown |
| `copay_amount` | number | Patient copay amount (null if not covered) |
| `deductible_remaining` | number | Remaining deductible amount |
| `out_of_pocket_remaining` | number | Remaining out-of-pocket maximum |
| `authorization_required` | boolean | Prior authorization required flag |
| `prior_auth_number` | string | Prior authorization number (nullable) |
| `coverage_details` | object | Detailed coverage information |
| `coverage_details.effective_date` | string | Coverage start date |
| `coverage_details.termination_date` | string | Coverage end date (nullable) |
| `coverage_details.plan_name` | string | Insurance plan name |
| `coverage_details.network_status` | string | In-Network, Out-of-Network, Unknown |
| `coverage_details.benefit_amount` | number | Benefit coverage amount |
| `coverage_details.benefit_percentage` | number | Coverage percentage (0-100) |
| `external_response_id` | string | Change Healthcare transaction ID |
| `response_time_ms` | integer | API response time |
| `cached` | boolean | Result from cache flag |
| `cache_expires_at` | string | Cache expiration timestamp |
| `checked_at` | string | ISO 8601 timestamp |

#### Success Response (200 OK) - Active Coverage
```json
{
  "eligibility_id": "aa0e8400-e29b-41d4-a716-446655440100",
  "patient_id": "550e8400-e29b-41d4-a716-446655440000",
  "insurance_id": "770e8400-e29b-41d4-a716-446655440002",
  "eligibility_verified": true,
  "eligibility_status": "Active",
  "coverage_status": "Covered",
  "copay_amount": 25.00,
  "deductible_remaining": 500.00,
  "out_of_pocket_remaining": 2000.00,
  "authorization_required": false,
  "prior_auth_number": null,
  "coverage_details": {
    "effective_date": "2026-01-01",
    "termination_date": null,
    "plan_name": "Aetna PPO Gold",
    "network_status": "In-Network",
    "benefit_amount": 1500.00,
    "benefit_percentage": 80
  },
  "external_response_id": "CHC-270-20260430-163000-001",
  "response_time_ms": 1250,
  "cached": false,
  "cache_expires_at": "2026-05-01T16:30:00Z",
  "checked_at": "2026-04-30T16:30:00Z"
}
```

#### Success Response (200 OK) - Authorization Required
```json
{
  "eligibility_id": "aa0e8400-e29b-41d4-a716-446655440101",
  "patient_id": "550e8400-e29b-41d4-a716-446655440005",
  "insurance_id": "770e8400-e29b-41d4-a716-446655440006",
  "eligibility_verified": true,
  "eligibility_status": "Active",
  "coverage_status": "Covered",
  "copay_amount": 50.00,
  "deductible_remaining": 1000.00,
  "out_of_pocket_remaining": 3500.00,
  "authorization_required": true,
  "prior_auth_number": null,
  "coverage_details": {
    "effective_date": "2026-01-01",
    "termination_date": null,
    "plan_name": "UnitedHealthcare HMO",
    "network_status": "In-Network",
    "benefit_amount": 1200.00,
    "benefit_percentage": 70
  },
  "external_response_id": "CHC-270-20260430-164500-002",
  "response_time_ms": 1380,
  "cached": false,
  "cache_expires_at": "2026-05-01T16:45:00Z",
  "checked_at": "2026-04-30T16:45:00Z"
}
```

#### Business Rules

1. **External API Integration**: 
   - POST to Change Healthcare API: `https://api.changehealthcare.com/eligibility/v1`
   - Transform RIS JSON → HL7 270 format
   - Parse HL7 271 response → RIS JSON format
   - Cost: $0.20 per eligibility check
2. **Response Caching**: 
   - Cache results by (patient_id, insurance_id, service_date, cpt_code) for 24 hours
   - Redis key: `eligibility:{patient_id}:{insurance_id}:{service_date}:{cpt_code}`
   - Cache hit rate: ~70% expected
3. **Timeout Handling**: 
   - Timeout: 10 seconds
   - If timeout, return cached result (if available) or flag for manual verification
4. **Error Handling**: 
   - Invalid response: Log error, flag for manual review
   - Rate limit (100 requests/minute): Queue excess requests
5. **Audit Logging**: Create audit log entry with action=ELIGIBILITY_CHECK, resource_type=INSURANCE
6. **Authorization**: User must have `appointments:create` or `appointments:checkin` permission
7. **Patient Notification**: If authorization required, notify patient and physician

#### Error Responses

**400 Bad Request - Invalid Insurance**
```json
{
  "error": "ValidationError",
  "message": "Insurance policy not found or inactive",
  "details": {
    "insurance_id": "770e8400-e29b-41d4-a716-446655440099",
    "patient_id": "550e8400-e29b-41d4-a716-446655440000"
  },
  "timestamp": "2026-04-30T16:30:00Z"
}
```

**400 Bad Request - Past Service Date**
```json
{
  "error": "ValidationError",
  "message": "Service date must be in the future",
  "details": {
    "service_date": "2026-04-01",
    "current_date": "2026-04-30"
  },
  "timestamp": "2026-04-30T16:30:00Z"
}
```

**404 Not Found - Patient Not Found**
```json
{
  "error": "NotFound",
  "message": "Patient not found",
  "details": {
    "patient_id": "550e8400-e29b-41d4-a716-446655440099"
  },
  "timestamp": "2026-04-30T16:30:00Z"
}
```

**500 Internal Server Error - External API Timeout**
```json
{
  "error": "InternalServerError",
  "message": "Insurance eligibility check failed due to external API timeout",
  "details": {
    "external_api": "Change Healthcare",
    "timeout_seconds": 10,
    "cached_result": null,
    "action_required": "Manual insurance verification required"
  },
  "timestamp": "2026-04-30T16:30:00Z"
}
```

**500 Internal Server Error - External API Error**
```json
{
  "error": "InternalServerError",
  "message": "Insurance eligibility check failed",
  "details": {
    "external_api": "Change Healthcare",
    "external_error_code": "INVALID_POLICY_NUMBER",
    "external_error_message": "Policy number not found in payer system",
    "action_required": "Verify policy number with patient"
  },
  "timestamp": "2026-04-30T16:30:00Z"
}
```

**503 Service Unavailable - Rate Limit**
```json
{
  "error": "ServiceUnavailable",
  "message": "Insurance eligibility service rate limit exceeded",
  "details": {
    "rate_limit": "100 requests/minute",
    "retry_after_seconds": 30,
    "queued": true,
    "queue_position": 5
  },
  "timestamp": "2026-04-30T16:30:00Z"
}
```

---

---

### 2.5 Push to DICOM Worklist

Create DICOM Modality Worklist (MWL) entry in Orthanc for zero-typing workflow.

#### Endpoint
```
POST /api/v1/dicom/worklist
```

#### Request Headers
```
Authorization: Bearer {jwt_token}
Content-Type: application/json
```

#### Request Body Schema

| Field | Type | Required | Validation | Description |
|-------|------|----------|------------|-------------|
| `appointment_id` | UUID | Yes | Must exist with status SCHEDULED or CHECKED_IN | Appointment identifier |
| `patient_demographics` | object | Yes | - | Patient information for DICOM |
| `patient_demographics.patient_name` | string | Yes | Format: LastName^FirstName^MiddleName | Patient name (DICOM format) |
| `patient_demographics.mrn` | string | Yes | Max 64 chars | Medical Record Number |
| `patient_demographics.date_of_birth` | string | Yes | Format: YYYYMMDD | Date of birth (DICOM format) |
| `patient_demographics.gender` | string | Yes | Enum: M, F, O | Patient gender |
| `scheduled_procedure_step` | object | Yes | - | Procedure scheduling details |
| `scheduled_procedure_step.scheduled_station_ae_title` | string | Yes | Max 16 chars | Modality AE Title (e.g., MRI_ROOM_1) |
| `scheduled_procedure_step.scheduled_start_date` | string | Yes | Format: YYYYMMDD | Procedure date |
| `scheduled_procedure_step.scheduled_start_time` | string | Yes | Format: HHMMSS | Procedure time |
| `scheduled_procedure_step.modality` | string | Yes | Enum: MR, CT, CR, DX, US | DICOM modality code |
| `accession_number` | string | Yes | Max 50 chars | Order accession number |
| `requested_procedure_description` | string | Yes | Max 64 chars | Exam description |
| `study_instance_uid` | string | No | Valid DICOM UID, Auto-generated if not provided | Study Instance UID |

#### Request Example
```json
{
  "appointment_id": "990e8400-e29b-41d4-a716-446655440050",
  "patient_demographics": {
    "patient_name": "Doe^John^M",
    "mrn": "123456",
    "date_of_birth": "19800101",
    "gender": "M"
  },
  "scheduled_procedure_step": {
    "scheduled_station_ae_title": "MRI_ROOM_1",
    "scheduled_start_date": "20260505",
    "scheduled_start_time": "140000",
    "modality": "MR"
  },
  "accession_number": "ORD-2026-001234",
  "requested_procedure_description": "MRI Brain without contrast"
}
```

#### Response Schema

| Field | Type | Description |
|-------|------|-------------|
| `worklist_entry_id` | UUID | RIS worklist entry identifier |
| `appointment_id` | UUID | Appointment identifier |
| `accession_number` | string | Order accession number |
| `status` | string | MWL entry status (ACTIVE, COMPLETED, CANCELLED) |
| `orthanc_worklist_id` | string | Orthanc MWL entry identifier |
| `study_instance_uid` | string | DICOM Study Instance UID |
| `patient_demographics` | object | Patient information |
| `scheduled_procedure_step` | object | Procedure details |
| `created_at` | string | ISO 8601 timestamp |
| `orthanc_response` | object | Orthanc API response details |

#### Success Response (201 Created)
```json
{
  "worklist_entry_id": "bb0e8400-e29b-41d4-a716-446655440200",
  "appointment_id": "990e8400-e29b-41d4-a716-446655440050",
  "accession_number": "ORD-2026-001234",
  "status": "ACTIVE",
  "orthanc_worklist_id": "1.2.840.113619.2.55.3.MWL.20260430.163000.1",
  "study_instance_uid": "1.2.840.113619.2.55.3.12345.20260505.140000.1",
  "patient_demographics": {
    "patient_name": "Doe^John^M",
    "mrn": "123456",
    "date_of_birth": "19800101",
    "gender": "M"
  },
  "scheduled_procedure_step": {
    "scheduled_station_ae_title": "MRI_ROOM_1",
    "scheduled_start_date": "20260505",
    "scheduled_start_time": "140000",
    "modality": "MR"
  },
  "created_at": "2026-04-30T16:30:00Z",
  "orthanc_response": {
    "status_code": 200,
    "message": "MWL entry created successfully",
    "orthanc_endpoint": "http://orthanc:8042/modalities/worklist"
  }
}
```

#### DICOM MWL Entry (C-FIND Response)

When modality queries Orthanc with C-FIND, it receives:

```
(0010,0010) Patient Name: Doe^John^M
(0010,0020) Patient ID: 123456
(0010,0030) Patient Birth Date: 19800101
(0010,0040) Patient Sex: M
(0020,000D) Study Instance UID: 1.2.840.113619.2.55.3.12345.20260505.140000.1
(0040,0100) Scheduled Procedure Step Sequence:
  (0040,0001) Scheduled Station AE Title: MRI_ROOM_1
  (0040,0002) Scheduled Procedure Step Start Date: 20260505
  (0040,0003) Scheduled Procedure Step Start Time: 140000
  (0008,0060) Modality: MR
(0040,1001) Requested Procedure ID: ORD-2026-001234
(0032,1060) Requested Procedure Description: MRI Brain without contrast
```

#### Business Rules

1. **Orthanc Integration**: 
   - POST to Orthanc REST API: `http://orthanc:8042/modalities/worklist`
   - Store MWL entry in Orthanc PostgreSQL database
   - Entry available for C-FIND queries from modalities
2. **Study Instance UID**: 
   - Auto-generated if not provided
   - Format: `1.2.840.113619.2.55.3.{FACILITY_ID}.{DATE}.{TIME}.{SEQUENCE}`
   - Globally unique identifier
3. **Zero-Typing Workflow**: 
   - Technologist queries MWL from modality console
   - Modality pre-populates patient demographics from MWL
   - No manual data entry required
4. **MWL Lifecycle**: 
   - Created when appointment booked
   - Active until images received (C-STORE completed)
   - Marked COMPLETED when exam finished
5. **DICOM Tags**: Map RIS fields to DICOM tags per DICOM MWL specification
6. **Audit Logging**: Create audit log entry with action=DICOM_MWL_CREATE, resource_type=APPOINTMENT
7. **Authorization**: User must have `appointments:create` permission
8. **Error Recovery**: If Orthanc fails, queue for retry with exponential backoff

#### Error Responses

**400 Bad Request - Invalid DICOM Format**
```json
{
  "error": "ValidationError",
  "message": "Invalid DICOM format",
  "details": {
    "field": "patient_demographics.date_of_birth",
    "value": "1980-01-01",
    "expected_format": "YYYYMMDD",
    "example": "19800101"
  },
  "timestamp": "2026-04-30T16:30:00Z"
}
```

**400 Bad Request - Invalid Modality**
```json
{
  "error": "ValidationError",
  "message": "Invalid DICOM modality code",
  "details": {
    "modality": "MRI",
    "allowed_codes": ["MR", "CT", "CR", "DX", "US", "NM", "PT"],
    "note": "Use 'MR' for MRI, not 'MRI'"
  },
  "timestamp": "2026-04-30T16:30:00Z"
}
```

**404 Not Found - Appointment Not Found**
```json
{
  "error": "NotFound",
  "message": "Appointment not found",
  "details": {
    "appointment_id": "990e8400-e29b-41d4-a716-446655440099"
  },
  "timestamp": "2026-04-30T16:30:00Z"
}
```

**500 Internal Server Error - Orthanc Connection Failed**
```json
{
  "error": "InternalServerError",
  "message": "Failed to create DICOM MWL entry in Orthanc",
  "details": {
    "orthanc_endpoint": "http://orthanc:8042/modalities/worklist",
    "error": "Connection refused",
    "retry_scheduled": true,
    "next_retry_at": "2026-04-30T16:31:00Z"
  },
  "timestamp": "2026-04-30T16:30:00Z"
}
```

**500 Internal Server Error - Orthanc Rejected Entry**
```json
{
  "error": "InternalServerError",
  "message": "Orthanc rejected MWL entry",
  "details": {
    "orthanc_error_code": "DUPLICATE_STUDY_UID",
    "orthanc_error_message": "Study Instance UID already exists",
    "study_instance_uid": "1.2.840.113619.2.55.3.12345.20260505.140000.1",
    "action_required": "Generate new Study Instance UID and retry"
  },
  "timestamp": "2026-04-30T16:30:00Z"
}
```

---

---

---

## Technologist/Exam

**Total Endpoints:** 4

### 2.1 Create Exam

**Endpoint:** `POST /api/v1/exams`

**Description:** Create a new exam record linked to an order and appointment. Generates unique accession number.

**Authentication:** Required - JWT Bearer Token with `exams:create` permission

**Request Headers:**
```
Authorization: Bearer {jwt_token}
Content-Type: application/json
```

**Request Schema:**

| Field | Type | Required | Validation | Description |
|-------|------|----------|------------|-------------|
| order_id | UUID | Yes | Must exist in orders table | Reference to imaging order |
| appointment_id | UUID | Yes | Must exist in appointments table | Reference to scheduled appointment |
| modality | string | Yes | MRI, CT, XRAY, US, FLUORO | Imaging modality |
| scheduled_time | timestamp | Yes | ISO 8601 format | Scheduled exam time |
| room_id | string | No | Max 50 chars | Exam room identifier |

**Business Rules:**
- Accession number auto-generated with format: `ACC-{YEAR}-{SEQUENCE}`
- Order must be in SCHEDULED status
- Appointment must be CHECKED_IN or IN_PROGRESS
- Study UID generated using DICOM UID format
- Initial status is SCHEDULED

**Request Example:**
```json
{
  "order_id": "450e8400-e29b-41d4-a716-446655440100",
  "appointment_id": "460e8400-e29b-41d4-a716-446655440200",
  "modality": "MRI",
  "scheduled_time": "2026-04-30T15:00:00Z",
  "room_id": "MRI_ROOM_1"
}
```

**Response Schema:**

| Field | Type | Description |
|-------|------|-------------|
| exam_id | UUID | Unique exam identifier |
| accession_number | string | Auto-generated accession number |
| study_uid | string | DICOM Study Instance UID |
| order_id | UUID | Reference to imaging order |
| appointment_id | UUID | Reference to appointment |
| patient_id | UUID | Reference to patient |
| modality | string | Imaging modality |
| scheduled_time | timestamp | Scheduled exam time |
| room_id | string | Exam room identifier |
| status | string | Exam status (SCHEDULED) |
| created_at | timestamp | Record creation timestamp |

**Response Example (201 Created):**
```json
{
  "exam_id": "750e8400-e29b-41d4-a716-446655440300",
  "accession_number": "ACC-2026-005432",
  "study_uid": "1.2.840.113619.2.55.3.12345.20260430.150000.1",
  "order_id": "450e8400-e29b-41d4-a716-446655440100",
  "appointment_id": "460e8400-e29b-41d4-a716-446655440200",
  "patient_id": "550e8400-e29b-41d4-a716-446655440001",
  "modality": "MRI",
  "scheduled_time": "2026-04-30T15:00:00Z",
  "room_id": "MRI_ROOM_1",
  "status": "SCHEDULED",
  "series_count": null,
  "instance_count": null,
  "images_received": false,
  "created_at": "2026-04-30T14:45:00Z"
}
```

**Error Responses:**

| Status Code | Error Code | Description |
|-------------|------------|-------------|
| 400 | INVALID_REQUEST | Missing required fields or invalid values |
| 400 | ORDER_NOT_FOUND | Referenced order does not exist |
| 400 | APPOINTMENT_NOT_FOUND | Referenced appointment does not exist |
| 400 | INVALID_ORDER_STATUS | Order must be in SCHEDULED status |
| 401 | UNAUTHORIZED | Missing or invalid JWT token |
| 403 | FORBIDDEN | Insufficient permissions (exams:create) |
| 500 | INTERNAL_ERROR | Server error during exam creation |

---

---

### 2.2 Document Exam

**Endpoint:** `PUT /api/v1/exams/{exam_id}/documentation`

**Description:** Add technologist documentation to exam including contrast usage, image quality, and technical notes.

**Authentication:** Required - JWT Bearer Token with `exams:document` permission

**Path Parameters:**

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| exam_id | UUID | Yes | Unique exam identifier |

**Request Headers:**
```
Authorization: Bearer {jwt_token}
Content-Type: application/json
```

**Request Schema:**

| Field | Type | Required | Validation | Description |
|-------|------|----------|------------|-------------|
| contrast_used | boolean | Yes | - | Whether contrast was used |
| contrast_type | string | Conditional | If contrast_used=true | Type of contrast (Gadolinium, Iodinated, etc.) |
| contrast_dose_ml | decimal | Conditional | If contrast_used=true, >0 | Contrast dose in milliliters |
| injection_site | string | Conditional | If contrast_used=true | Injection site (Right Arm, Left Arm, etc.) |
| patient_reactions | array | No | - | Array of patient reaction strings |
| image_quality | string | Yes | EXCELLENT, GOOD, ACCEPTABLE, POOR | Overall image quality assessment |
| tech_notes | string | No | Max 2000 chars | Technologist notes |
| complications | string | No | Max 1000 chars | Any complications during exam |

**Business Rules:**
- If contrast_used is true, contrast_type, contrast_dose_ml, and injection_site are mandatory
- Patient reactions trigger immediate alert to radiologist and ordering physician
- Poor image quality flags exam for review before worklist addition
- All documentation is timestamped and attributed to technologist user_id

**Request Example (With Contrast):**
```json
{
  "contrast_used": true,
  "contrast_type": "Gadolinium (Dotarem)",
  "contrast_dose_ml": 15.0,
  "injection_site": "Right Antecubital",
  "patient_reactions": [],
  "image_quality": "EXCELLENT",
  "tech_notes": "Patient tolerated procedure well. All sequences completed successfully. Patient removed all metal jewelry prior to scan.",
  "complications": null
}
```

**Request Example (Without Contrast):**
```json
{
  "contrast_used": false,
  "contrast_type": null,
  "contrast_dose_ml": null,
  "injection_site": null,
  "patient_reactions": [],
  "image_quality": "GOOD",
  "tech_notes": "Patient had difficulty remaining still during T2 sequence, resulting in minor motion artifacts. Repeat sequence obtained with satisfactory results.",
  "complications": null
}
```

**Request Example (With Patient Reaction):**
```json
{
  "contrast_used": true,
  "contrast_type": "Iodinated (Isovue-370)",
  "contrast_dose_ml": 100.0,
  "injection_site": "Right Antecubital",
  "patient_reactions": [
    "Mild nausea immediately post-injection",
    "Resolved within 5 minutes"
  ],
  "image_quality": "EXCELLENT",
  "tech_notes": "Patient experienced mild nausea post-contrast injection. Monitored for 10 minutes. Symptoms resolved. Vital signs stable. Patient discharged in good condition.",
  "complications": "Mild contrast reaction - nausea (self-resolved)"
}
```

**Response Schema:**

| Field | Type | Description |
|-------|------|-------------|
| exam_id | UUID | Unique exam identifier |
| accession_number | string | Exam accession number |
| documentation | object | Documentation details |
| documented_by | UUID | Technologist user_id |
| documented_at | timestamp | Documentation timestamp |
| updated_at | timestamp | Last update timestamp |

**Response Example (200 OK):**
```json
{
  "exam_id": "750e8400-e29b-41d4-a716-446655440300",
  "accession_number": "ACC-2026-005432",
  "documentation": {
    "contrast_used": true,
    "contrast_type": "Gadolinium (Dotarem)",
    "contrast_dose_ml": 15.0,
    "injection_site": "Right Antecubital",
    "patient_reactions": [],
    "image_quality": "EXCELLENT",
    "tech_notes": "Patient tolerated procedure well. All sequences completed successfully. Patient removed all metal jewelry prior to scan.",
    "complications": null
  },
  "documented_by": "850e8400-e29b-41d4-a716-446655440500",
  "documented_at": "2026-04-30T15:45:00Z",
  "updated_at": "2026-04-30T15:45:00Z",
  "alert_triggered": false
}
```

**Response Example with Alert (200 OK):**
```json
{
  "exam_id": "750e8400-e29b-41d4-a716-446655440300",
  "accession_number": "ACC-2026-005432",
  "documentation": {
    "contrast_used": true,
    "contrast_type": "Iodinated (Isovue-370)",
    "contrast_dose_ml": 100.0,
    "injection_site": "Right Antecubital",
    "patient_reactions": [
      "Mild nausea immediately post-injection",
      "Resolved within 5 minutes"
    ],
    "image_quality": "EXCELLENT",
    "tech_notes": "Patient experienced mild nausea post-contrast injection. Monitored for 10 minutes. Symptoms resolved. Vital signs stable. Patient discharged in good condition.",
    "complications": "Mild contrast reaction - nausea (self-resolved)"
  },
  "documented_by": "850e8400-e29b-41d4-a716-446655440500",
  "documented_at": "2026-04-30T15:45:00Z",
  "updated_at": "2026-04-30T15:45:00Z",
  "alert_triggered": true,
  "alert_details": {
    "alert_type": "PATIENT_REACTION",
    "notified": ["radiologist", "ordering_physician"],
    "alert_timestamp": "2026-04-30T15:45:00Z"
  }
}
```

**Error Responses:**

| Status Code | Error Code | Description |
|-------------|------------|-------------|
| 400 | INVALID_REQUEST | Missing required fields or invalid values |
| 400 | CONTRAST_FIELDS_REQUIRED | Contrast fields required when contrast_used=true |
| 401 | UNAUTHORIZED | Missing or invalid JWT token |
| 403 | FORBIDDEN | Insufficient permissions (exams:document) |
| 404 | EXAM_NOT_FOUND | Exam with given ID not found |
| 500 | INTERNAL_ERROR | Server error during documentation |

---

---

### 2.3 Query DICOM Studies

**Endpoint:** `GET /api/v1/dicom/studies`

**Description:** Query DICOM studies from Orthanc PACS using C-FIND protocol via REST API wrapper.

**Authentication:** Required - JWT Bearer Token with `exams:read` permission

**Query Parameters:**

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| patient_id | UUID | No | Patient identifier (MRN lookup) |
| accession_number | string | No | Exam accession number |
| study_date | date | No | Study date (YYYY-MM-DD) |
| modality | string | No | Modality (MRI, CT, XRAY, US) |
| study_uid | string | No | DICOM Study Instance UID |

**Request Headers:**
```
Authorization: Bearer {jwt_token}
```

**Business Rules:**
- At least one query parameter must be provided
- Queries Orthanc via REST API: `GET http://orthanc:8042/studies`
- Results filtered and formatted for RIS consumption
- Returns DICOM metadata without pixel data

**Request Example:**
```
GET /api/v1/dicom/studies?patient_id=550e8400-e29b-41d4-a716-446655440001&modality=MRI
```

**Response Schema:**

| Field | Type | Description |
|-------|------|-------------|
| total_count | integer | Number of matching studies |
| studies | array | Array of DICOM study objects |

**Response Example (200 OK):**
```json
{
  "total_count": 2,
  "studies": [
    {
      "study_instance_uid": "1.2.840.113619.2.55.3.12345.20260430.150000.1",
      "accession_number": "ACC-2026-005432",
      "study_date": "2026-04-30",
      "study_time": "150000",
      "study_description": "MRI Brain without contrast",
      "modality": "MR",
      "patient_id": "MRN-2026-001234",
      "patient_name": "Doe^John",
      "series_count": 8,
      "instance_count": 200,
      "study_size_mb": 98.5,
      "series": [
        {
          "series_instance_uid": "1.2.840.113619.2.55.3.12345.20260430.150000.1.1",
          "series_number": 1,
          "series_description": "T1 Sagittal",
          "modality": "MR",
          "instance_count": 25
        },
        {
          "series_instance_uid": "1.2.840.113619.2.55.3.12345.20260430.150000.1.2",
          "series_number": 2,
          "series_description": "T2 Axial",
          "modality": "MR",
          "instance_count": 28
        }
      ],
      "orthanc_id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890"
    },
    {
      "study_instance_uid": "1.2.840.113619.2.55.3.12345.20260315.100000.1",
      "accession_number": "ACC-2026-003210",
      "study_date": "2026-03-15",
      "study_time": "100000",
      "study_description": "MRI Lumbar Spine without contrast",
      "modality": "MR",
      "patient_id": "MRN-2026-001234",
      "patient_name": "Doe^John",
      "series_count": 6,
      "instance_count": 150,
      "study_size_mb": 72.3,
      "series": [
        {
          "series_instance_uid": "1.2.840.113619.2.55.3.12345.20260315.100000.1.1",
          "series_number": 1,
          "series_description": "T1 Sagittal",
          "modality": "MR",
          "instance_count": 25
        }
      ],
      "orthanc_id": "b2c3d4e5-f6g7-8901-bcde-fg2345678901"
    }
  ]
}
```

**Error Responses:**

| Status Code | Error Code | Description |
|-------------|------------|-------------|
| 400 | INVALID_REQUEST | No query parameters provided |
| 401 | UNAUTHORIZED | Missing or invalid JWT token |
| 403 | FORBIDDEN | Insufficient permissions (exams:read) |
| 500 | INTERNAL_ERROR | Server error during DICOM query |
| 503 | ORTHANC_UNAVAILABLE | Orthanc PACS server unavailable |

---

---

### 2.4 Complete Exam

**Endpoint:** `POST /api/v1/exams/{exam_id}/complete`

**Description:** Mark exam as completed, trigger AI triage scoring, and add to radiologist worklist.

**Authentication:** Required - JWT Bearer Token with `exams:perform` permission

**Path Parameters:**

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| exam_id | UUID | Yes | Unique exam identifier |

**Request Headers:**
```
Authorization: Bearer {jwt_token}
Content-Type: application/json
```

**Request Schema:**

| Field | Type | Required | Validation | Description |
|-------|------|----------|------------|-------------|
| completed_by | UUID | Yes | Valid user_id | Technologist completing exam |
| completion_notes | string | No | Max 1000 chars | Final notes about exam |
| quality_check_passed | boolean | Yes | - | Whether quality check passed |

**Business Rules:**
- Exam status must be IN_PROGRESS
- Images must be received (images_received=true)
- Triggers AI triage scoring (async call to AI Triage Service)
- Creates worklist entry with AI-assigned priority
- Sends notification to PACS
- Updates order status to COMPLETED

**Request Example:**
```json
{
  "completed_by": "850e8400-e29b-41d4-a716-446655440500",
  "completion_notes": "Exam completed successfully. All sequences acquired. Images sent to PACS.",
  "quality_check_passed": true
}
```

**Response Schema:**

| Field | Type | Description |
|-------|------|-------------|
| exam_id | UUID | Unique exam identifier |
| accession_number | string | Exam accession number |
| status | string | Exam status (COMPLETED) |
| completed_by | UUID | Technologist user_id |
| completed_at | timestamp | Completion timestamp |
| quality_check_passed | boolean | Quality check status |
| ai_triage | object | AI triage results |
| worklist_entry_id | UUID | Created worklist entry ID |

**Response Example (200 OK):**
```json
{
  "exam_id": "750e8400-e29b-41d4-a716-446655440300",
  "accession_number": "ACC-2026-005432",
  "study_uid": "1.2.840.113619.2.55.3.12345.20260430.150000.1",
  "status": "COMPLETED",
  "completed_by": "850e8400-e29b-41d4-a716-446655440500",
  "completed_at": "2026-04-30T16:00:00Z",
  "quality_check_passed": true,
  "completion_notes": "Exam completed successfully. All sequences acquired. Images sent to PACS.",
  "ai_triage": {
    "priority": "P3",
    "priority_label": "Semi-Urgent",
    "rationale": "Severe headache keyword matched. No critical findings on image analysis.",
    "keyword_score": {
      "matched_keywords": ["severe", "headache"],
      "initial_priority": "P3"
    },
    "cv_score": {
      "ich_detected": false,
      "ich_confidence": 0.05,
      "escalated": false
    },
    "response_time_ms": 2890,
    "scored_at": "2026-04-30T16:00:03Z"
  },
  "worklist_entry_id": "950e8400-e29b-41d4-a716-446655440600",
  "notifications_sent": {
    "pacs": true,
    "worklist": true,
    "order_service": true
  }
}
```

**Response Example with Critical Finding (200 OK):**
```json
{
  "exam_id": "750e8400-e29b-41d4-a716-446655440301",
  "accession_number": "ACC-2026-005433",
  "study_uid": "1.2.840.113619.2.55.3.12345.20260430.160500.1",
  "status": "COMPLETED",
  "completed_by": "850e8400-e29b-41d4-a716-446655440500",
  "completed_at": "2026-04-30T16:05:00Z",
  "quality_check_passed": true,
  "completion_notes": "Exam completed successfully.",
  "ai_triage": {
    "priority": "P5",
    "priority_label": "Critical",
    "rationale": "Intracranial hemorrhage detected on image analysis (confidence: 0.89)",
    "keyword_score": {
      "matched_keywords": ["headache"],
      "initial_priority": "P2"
    },
    "cv_score": {
      "ich_detected": true,
      "ich_confidence": 0.89,
      "escalated": true,
      "affected_regions": ["left temporal lobe"]
    },
    "response_time_ms": 2650,
    "scored_at": "2026-04-30T16:05:03Z"
  },
  "worklist_entry_id": "950e8400-e29b-41d4-a716-446655440601",
  "critical_alert": {
    "triggered": true,
    "alert_type": "ICH_DETECTED",
    "notified": ["on_call_radiologist", "ordering_physician", "emergency_department"],
    "notification_timestamp": "2026-04-30T16:05:04Z"
  },
  "notifications_sent": {
    "pacs": true,
    "worklist": true,
    "order_service": true,
    "critical_alert": true
  }
}
```

**Error Responses:**

| Status Code | Error Code | Description |
|-------------|------------|-------------|
| 400 | INVALID_REQUEST | Missing required fields |
| 400 | INVALID_EXAM_STATUS | Exam must be IN_PROGRESS |
| 400 | IMAGES_NOT_RECEIVED | Images must be received before completion |
| 401 | UNAUTHORIZED | Missing or invalid JWT token |
| 403 | FORBIDDEN | Insufficient permissions (exams:perform) |
| 404 | EXAM_NOT_FOUND | Exam with given ID not found |
| 500 | INTERNAL_ERROR | Server error during completion |
| 503 | AI_TRIAGE_UNAVAILABLE | AI Triage Service unavailable (defaulted to P3) |

---

---

---

## Radiologist/Reporting

**Total Endpoints:** 6

### 3.1 Get Worklist

**Endpoint:** `GET /api/v1/reports/worklist`

**Description:** Retrieve prioritized worklist of exams requiring radiologist interpretation with AI triage scoring.

**Authentication:** Required - JWT Bearer Token with `reports:read` permission

**Query Parameters:**

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| radiologist_id | UUID | No | Filter by assigned radiologist |
| modality | string | No | Filter by modality (MRI, CT, XRAY, US) |
| priority | string | No | Filter by priority (P5, P4, P3, P2, P1) |
| status | string | No | Filter by status (PENDING, IN_PROGRESS, COMPLETED) |
| sort | string | No | Sort order (priority DESC default, created_at ASC) |
| limit | integer | No | Results per page (default: 20, max: 100) |
| offset | integer | No | Pagination offset (default: 0) |

**Request Headers:**
```
Authorization: Bearer {jwt_token}
```

**Business Rules:**
- Default sort: priority DESC (P5→P1), created_at ASC (oldest first within priority)
- Status PENDING means unassigned or assigned but not started
- Status IN_PROGRESS means radiologist has opened report
- Real-time updates via WebSocket for new exams and priority changes
- Critical exams (P5) highlighted with red badge
- VIP patients flagged in results

**Request Example:**
```
GET /api/v1/reports/worklist?modality=MRI&priority=P5&status=PENDING&limit=20&offset=0
```

**Response Schema:**

| Field | Type | Description |
|-------|------|-------------|
| total_count | integer | Total matching worklist items |
| limit | integer | Results per page |
| offset | integer | Current offset |
| items | array | Array of worklist item objects |

**Response Example (200 OK):**
```json
{
  "total_count": 15,
  "limit": 20,
  "offset": 0,
  "items": [
    {
      "worklist_id": "950e8400-e29b-41d4-a716-446655440600",
      "exam_id": "750e8400-e29b-41d4-a716-446655440300",
      "accession_number": "ACC-2026-005432",
      "study_uid": "1.2.840.113619.2.55.3.12345.20260430.150000.1",
      "patient": {
        "patient_id": "550e8400-e29b-41d4-a716-446655440001",
        "mrn": "MRN-2026-001234",
        "patient_name": "Doe, John",
        "date_of_birth": "1980-01-15",
        "age": 46,
        "gender": "M",
        "is_vip": false
      },
      "exam_type": "MRI Brain without contrast",
      "modality": "MRI",
      "exam_date": "2026-04-30",
      "exam_time": "15:00:00",
      "clinical_indication": "Severe headache with nausea for 2 weeks",
      "ordering_physician": "Dr. Smith, Robert",
      "priority": "P5",
      "priority_label": "Critical",
      "priority_badge": "🔴",
      "ai_triage_reason": "Intracranial hemorrhage detected on image analysis (confidence: 0.89)",
      "status": "PENDING",
      "assigned_to": null,
      "created_at": "2026-04-30T16:00:00Z",
      "series_count": 8,
      "instance_count": 200,
      "viewer_url": "http://orthanc:8042/osimis-viewer/app/index.html?study=1.2.840.113619.2.55.3.12345.20260430.150000.1"
    },
    {
      "worklist_id": "950e8400-e29b-41d4-a716-446655440610",
      "exam_id": "750e8400-e29b-41d4-a716-446655440310",
      "accession_number": "ACC-2026-005440",
      "study_uid": "1.2.840.113619.2.55.3.12345.20260430.140000.1",
      "patient": {
        "patient_id": "550e8400-e29b-41d4-a716-446655440010",
        "mrn": "MRN-2026-001567",
        "patient_name": "Johnson, Mary",
        "date_of_birth": "1965-08-22",
        "age": 60,
        "gender": "F",
        "is_vip": true
      },
      "exam_type": "CT Chest with contrast",
      "modality": "CT",
      "exam_date": "2026-04-30",
      "exam_time": "14:00:00",
      "clinical_indication": "Suspected pulmonary embolism, acute chest pain",
      "ordering_physician": "Dr. Williams, Jennifer",
      "priority": "P4",
      "priority_label": "Urgent",
      "priority_badge": "🟠",
      "ai_triage_reason": "Acute chest pain keyword matched. PE suspected.",
      "status": "IN_PROGRESS",
      "assigned_to": {
        "user_id": "880e8400-e29b-41d4-a716-446655440700",
        "name": "Dr. Anderson, Sarah",
        "role": "RADIOLOGIST"
      },
      "assigned_at": "2026-04-30T16:10:00Z",
      "created_at": "2026-04-30T14:30:00Z",
      "series_count": 12,
      "instance_count": 350,
      "viewer_url": "http://orthanc:8042/osimis-viewer/app/index.html?study=1.2.840.113619.2.55.3.12345.20260430.140000.1"
    },
    {
      "worklist_id": "950e8400-e29b-41d4-a716-446655440620",
      "exam_id": "750e8400-e29b-41d4-a716-446655440320",
      "accession_number": "ACC-2026-005425",
      "study_uid": "1.2.840.113619.2.55.3.12345.20260430.130000.1",
      "patient": {
        "patient_id": "550e8400-e29b-41d4-a716-446655440020",
        "mrn": "MRN-2026-002101",
        "patient_name": "Davis, Robert",
        "date_of_birth": "1972-03-10",
        "age": 54,
        "gender": "M",
        "is_vip": false
      },
      "exam_type": "MRI Lumbar Spine without contrast",
      "modality": "MRI",
      "exam_date": "2026-04-30",
      "exam_time": "13:00:00",
      "clinical_indication": "Lower back pain radiating to left leg, persistent for 3 months",
      "ordering_physician": "Dr. Martinez, Carlos",
      "priority": "P3",
      "priority_label": "Semi-Urgent",
      "priority_badge": "🟡",
      "ai_triage_reason": "Persistent pain keyword matched.",
      "status": "PENDING",
      "assigned_to": null,
      "created_at": "2026-04-30T13:45:00Z",
      "series_count": 6,
      "instance_count": 150,
      "viewer_url": "http://orthanc:8042/osimis-viewer/app/index.html?study=1.2.840.113619.2.55.3.12345.20260430.130000.1"
    }
  ]
}
```

**Error Responses:**

| Status Code | Error Code | Description |
|-------------|------------|-------------|
| 400 | INVALID_REQUEST | Invalid query parameter values |
| 401 | UNAUTHORIZED | Missing or invalid JWT token |
| 403 | FORBIDDEN | Insufficient permissions (reports:read) |
| 500 | INTERNAL_ERROR | Server error during worklist retrieval |

---

---

### 3.2 Create Report

**Endpoint:** `POST /api/v1/reports`

**Description:** Create a new draft report for an exam with optional template pre-population.

**Authentication:** Required - JWT Bearer Token with `reports:create` permission

**Request Headers:**
```
Authorization: Bearer {jwt_token}
Content-Type: application/json
```

**Request Schema:**

| Field | Type | Required | Validation | Description |
|-------|------|----------|------------|-------------|
| exam_id | UUID | Yes | Must exist and not have active draft | Exam to report on |
| radiologist_id | UUID | Yes | Valid radiologist user_id | Reporting radiologist |
| template_id | UUID | No | Valid template ID | Optional report template |
| report_type | string | Yes | PRELIMINARY, FINAL, ADDENDUM | Report type |

**Business Rules:**
- Only one active draft report per exam
- If template_id provided, pre-populate technique section
- Initial status is DRAFT
- Auto-save enabled (every 30 seconds)
- Report creation assigns worklist item to radiologist

**Request Example:**
```json
{
  "exam_id": "750e8400-e29b-41d4-a716-446655440300",
  "radiologist_id": "880e8400-e29b-41d4-a716-446655440700",
  "template_id": "990e8400-e29b-41d4-a716-446655440800",
  "report_type": "FINAL"
}
```

**Response Schema:**

| Field | Type | Description |
|-------|------|-------------|
| report_id | UUID | Unique report identifier |
| exam_id | UUID | Associated exam ID |
| radiologist_id | UUID | Reporting radiologist ID |
| report_type | string | Report type |
| status | string | Report status (DRAFT) |
| sections | object | Report sections (technique, findings, impressions) |
| created_at | timestamp | Report creation timestamp |

**Response Example (201 Created):**
```json
{
  "report_id": "A50e8400-e29b-41d4-a716-446655440900",
  "exam_id": "750e8400-e29b-41d4-a716-446655440300",
  "exam_details": {
    "accession_number": "ACC-2026-005432",
    "study_uid": "1.2.840.113619.2.55.3.12345.20260430.150000.1",
    "exam_type": "MRI Brain without contrast",
    "modality": "MRI",
    "exam_date": "2026-04-30",
    "clinical_indication": "Severe headache with nausea for 2 weeks"
  },
  "patient": {
    "patient_id": "550e8400-e29b-41d4-a716-446655440001",
    "mrn": "MRN-2026-001234",
    "patient_name": "Doe, John",
    "date_of_birth": "1980-01-15",
    "age": 46,
    "gender": "M"
  },
  "radiologist_id": "880e8400-e29b-41d4-a716-446655440700",
  "radiologist_name": "Dr. Anderson, Sarah",
  "template_id": "990e8400-e29b-41d4-a716-446655440800",
  "report_type": "FINAL",
  "status": "DRAFT",
  "sections": {
    "technique": "MRI of the brain was performed utilizing multiplanar T1, T2, FLAIR, and diffusion-weighted sequences without intravenous contrast.",
    "findings": "",
    "impressions": "",
    "recommendations": ""
  },
  "critical_finding": false,
  "cpt_codes": [],
  "icd10_codes": [],
  "created_at": "2026-04-30T16:15:00Z",
  "last_modified_at": "2026-04-30T16:15:00Z",
  "auto_save_enabled": true
}
```

**Error Responses:**

| Status Code | Error Code | Description |
|-------------|------------|-------------|
| 400 | INVALID_REQUEST | Missing required fields or invalid values |
| 400 | EXAM_NOT_FOUND | Referenced exam does not exist |
| 400 | DUPLICATE_DRAFT | Exam already has an active draft report |
| 400 | INVALID_TEMPLATE | Template ID not found or incompatible |
| 401 | UNAUTHORIZED | Missing or invalid JWT token |
| 403 | FORBIDDEN | Insufficient permissions (reports:create) |
| 500 | INTERNAL_ERROR | Server error during report creation |

---

---

### 3.3 Update Report

**Endpoint:** `PUT /api/v1/reports/{report_id}`

**Description:** Update report sections with auto-save support. Critical findings trigger notification workflow.

**Authentication:** Required - JWT Bearer Token with `reports:update` permission

**Path Parameters:**

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| report_id | UUID | Yes | Unique report identifier |

**Request Headers:**
```
Authorization: Bearer {jwt_token}
Content-Type: application/json
```

**Request Schema:**

| Field | Type | Required | Validation | Description |
|-------|------|----------|------------|-------------|
| technique | string | No | Max 5000 chars | Technique section |
| findings | string | No | Max 10000 chars | Findings section |
| impressions | string | No | Max 5000 chars | Impressions section |
| recommendations | string | No | Max 2000 chars | Recommendations section |
| critical_finding | boolean | No | - | Critical finding flag |

**Business Rules:**
- Report must be in DRAFT status
- Auto-save occurs every 30 seconds
- Critical finding flag triggers immediate notification to ordering physician
- All updates timestamped
- Version history maintained for audit

**Request Example:**
```json
{
  "technique": "MRI of the brain was performed utilizing multiplanar T1, T2, FLAIR, and diffusion-weighted sequences without intravenous contrast.",
  "findings": "There is no evidence of acute intracranial hemorrhage, mass effect, or midline shift. The ventricles and sulci are normal in size and configuration. No abnormal signal is identified within the brain parenchyma. The visualized portions of the orbits, paranasal sinuses, and mastoid air cells are unremarkable.",
  "impressions": "No acute intracranial abnormality.",
  "recommendations": "Clinical correlation recommended. If symptoms persist, consider follow-up imaging in 6 months.",
  "critical_finding": false
}
```

**Request Example with Critical Finding:**
```json
{
  "technique": "MRI of the brain was performed utilizing multiplanar T1, T2, FLAIR, and diffusion-weighted sequences without intravenous contrast.",
  "findings": "There is an acute left temporal lobe intraparenchymal hemorrhage measuring approximately 3.5 x 2.8 cm with surrounding vasogenic edema. Mild mass effect with effacement of the adjacent left lateral ventricle and minimal midline shift of 4 mm to the right. No evidence of herniation at this time.",
  "impressions": "CRITICAL: Acute left temporal lobe intraparenchymal hemorrhage with mass effect and mild midline shift. Immediate clinical correlation and neurosurgical consultation recommended.",
  "recommendations": "STAT neurosurgical consultation. Repeat imaging in 24 hours to assess for interval change.",
  "critical_finding": true
}
```

**Response Schema:**

| Field | Type | Description |
|-------|------|-------------|
| report_id | UUID | Unique report identifier |
| status | string | Report status |
| sections | object | Updated report sections |
| critical_finding | boolean | Critical finding flag |
| last_modified_at | timestamp | Last modification timestamp |
| auto_saved | boolean | Whether this was auto-save |

**Response Example (200 OK):**
```json
{
  "report_id": "A50e8400-e29b-41d4-a716-446655440900",
  "exam_id": "750e8400-e29b-41d4-a716-446655440300",
  "status": "DRAFT",
  "sections": {
    "technique": "MRI of the brain was performed utilizing multiplanar T1, T2, FLAIR, and diffusion-weighted sequences without intravenous contrast.",
    "findings": "There is no evidence of acute intracranial hemorrhage, mass effect, or midline shift. The ventricles and sulci are normal in size and configuration. No abnormal signal is identified within the brain parenchyma. The visualized portions of the orbits, paranasal sinuses, and mastoid air cells are unremarkable.",
    "impressions": "No acute intracranial abnormality.",
    "recommendations": "Clinical correlation recommended. If symptoms persist, consider follow-up imaging in 6 months."
  },
  "critical_finding": false,
  "last_modified_at": "2026-04-30T16:30:00Z",
  "auto_saved": false,
  "word_count": 87,
  "character_count": 562
}
```

**Response Example with Critical Finding (200 OK):**
```json
{
  "report_id": "A50e8400-e29b-41d4-a716-446655440901",
  "exam_id": "750e8400-e29b-41d4-a716-446655440301",
  "status": "DRAFT",
  "sections": {
    "technique": "MRI of the brain was performed utilizing multiplanar T1, T2, FLAIR, and diffusion-weighted sequences without intravenous contrast.",
    "findings": "There is an acute left temporal lobe intraparenchymal hemorrhage measuring approximately 3.5 x 2.8 cm with surrounding vasogenic edema. Mild mass effect with effacement of the adjacent left lateral ventricle and minimal midline shift of 4 mm to the right. No evidence of herniation at this time.",
    "impressions": "CRITICAL: Acute left temporal lobe intraparenchymal hemorrhage with mass effect and mild midline shift. Immediate clinical correlation and neurosurgical consultation recommended.",
    "recommendations": "STAT neurosurgical consultation. Repeat imaging in 24 hours to assess for interval change."
  },
  "critical_finding": true,
  "critical_notification": {
    "triggered": true,
    "notified": ["ordering_physician", "emergency_department", "neurosurgery_on_call"],
    "notification_method": ["phone", "email", "sms"],
    "notification_timestamp": "2026-04-30T16:30:01Z",
    "acknowledgment_required": true
  },
  "last_modified_at": "2026-04-30T16:30:00Z",
  "auto_saved": false,
  "word_count": 142,
  "character_count": 891
}
```

**Error Responses:**

| Status Code | Error Code | Description |
|-------------|------------|-------------|
| 400 | INVALID_REQUEST | Invalid field values or format |
| 400 | REPORT_SIGNED | Cannot update signed report (use addendum) |
| 401 | UNAUTHORIZED | Missing or invalid JWT token |
| 403 | FORBIDDEN | Insufficient permissions (reports:update) |
| 404 | REPORT_NOT_FOUND | Report with given ID not found |
| 500 | INTERNAL_ERROR | Server error during update |

---

---

### 3.4 Voice-to-Text Transcription

**Endpoint:** `POST /api/v1/reports/{report_id}/transcribe`

**Description:** Transcribe audio dictation to text using AWS Transcribe Medical with radiology vocabulary.

**Authentication:** Required - JWT Bearer Token with `reports:update` permission

**Path Parameters:**

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| report_id | UUID | Yes | Unique report identifier |

**Request Headers:**
```
Authorization: Bearer {jwt_token}
Content-Type: application/json
```

**Request Schema:**

| Field | Type | Required | Validation | Description |
|-------|------|----------|------------|-------------|
| audio_data | string | Yes | Base64 encoded | Audio data in base64 format |
| audio_format | string | Yes | WAV, MP3, FLAC | Audio format |
| section | string | Yes | TECHNIQUE, FINDINGS, IMPRESSIONS, RECOMMENDATIONS | Target report section |
| append | boolean | No | Default: false | Append to existing text or replace |

**Business Rules:**
- Audio processed through AWS Transcribe Medical
- Custom radiology vocabulary (1,000+ medical terms)
- Confidence score returned for quality assessment
- Low confidence (<0.7) highlighted for review
- Maximum audio length: 5 minutes
- Billing: $0.025 per minute

**Request Example:**
```json
{
  "audio_data": "UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAAB9AAACABAAZGF0YQAAAAA=",
  "audio_format": "WAV",
  "section": "FINDINGS",
  "append": false
}
```

**Response Schema:**

| Field | Type | Description |
|-------|------|-------------|
| report_id | UUID | Report identifier |
| section | string | Target section |
| transcribed_text | string | Transcribed text |
| confidence_score | decimal | Overall confidence (0.0-1.0) |
| processing_time_ms | integer | Processing time in milliseconds |
| words | array | Word-level confidence scores |

**Response Example (200 OK):**
```json
{
  "report_id": "A50e8400-e29b-41d4-a716-446655440900",
  "section": "FINDINGS",
  "transcribed_text": "There is no evidence of acute intracranial hemorrhage, mass effect, or midline shift. The ventricles and sulci are normal in size and configuration. No abnormal signal is identified within the brain parenchyma. The visualized portions of the orbits, paranasal sinuses, and mastoid air cells are unremarkable.",
  "confidence_score": 0.97,
  "processing_time_ms": 3450,
  "audio_duration_seconds": 42,
  "words": [
    {
      "word": "intracranial",
      "confidence": 0.99,
      "start_time": 2.5,
      "end_time": 3.2
    },
    {
      "word": "hemorrhage",
      "confidence": 0.98,
      "start_time": 3.2,
      "end_time": 3.9
    },
    {
      "word": "parenchyma",
      "confidence": 0.95,
      "start_time": 15.1,
      "end_time": 15.8
    }
  ],
  "low_confidence_words": [],
  "applied_to_report": true,
  "timestamp": "2026-04-30T16:20:00Z"
}
```

**Response Example with Low Confidence (200 OK):**
```json
{
  "report_id": "A50e8400-e29b-41d4-a716-446655440900",
  "section": "TECHNIQUE",
  "transcribed_text": "MRI of the brain was performed utilizing multiplanar T1, T2, FLAIR, and diffusion-weighted sequences without intravenous contrast.",
  "confidence_score": 0.82,
  "processing_time_ms": 2890,
  "audio_duration_seconds": 28,
  "words": [
    {
      "word": "FLAIR",
      "confidence": 0.65,
      "start_time": 12.3,
      "end_time": 12.8
    }
  ],
  "low_confidence_words": [
    {
      "word": "FLAIR",
      "confidence": 0.65,
      "suggested_alternatives": ["FLARE", "FAIR", "player"]
    }
  ],
  "applied_to_report": true,
  "review_recommended": true,
  "timestamp": "2026-04-30T16:18:00Z"
}
```

**Error Responses:**

| Status Code | Error Code | Description |
|-------------|------------|-------------|
| 400 | INVALID_REQUEST | Missing required fields or invalid audio format |
| 400 | AUDIO_TOO_LONG | Audio exceeds 5-minute maximum |
| 400 | INVALID_AUDIO_DATA | Audio data is corrupted or invalid |
| 401 | UNAUTHORIZED | Missing or invalid JWT token |
| 403 | FORBIDDEN | Insufficient permissions (reports:update) |
| 404 | REPORT_NOT_FOUND | Report with given ID not found |
| 500 | INTERNAL_ERROR | Server error during transcription |
| 503 | TRANSCRIBE_UNAVAILABLE | AWS Transcribe Medical service unavailable |

---

---

### 3.5 Get Report

**Endpoint:** `GET /api/v1/reports/{report_id}`

**Description:** Retrieve complete report with all sections, patient demographics, exam details, and transmission status.

**Authentication:** Required - JWT Bearer Token with `reports:read` permission

**Path Parameters:**

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| report_id | UUID | Yes | Unique report identifier |

**Request Headers:**
```
Authorization: Bearer {jwt_token}
```

**Response Schema:**

| Field | Type | Description |
|-------|------|-------------|
| report_id | UUID | Unique report identifier |
| exam_id | UUID | Associated exam ID |
| exam_details | object | Exam information |
| patient | object | Patient demographics |
| radiologist | object | Reporting radiologist info |
| report_type | string | Report type |
| status | string | Report status |
| sections | object | Report sections |
| critical_finding | boolean | Critical finding flag |
| cpt_codes | array | CPT procedure codes |
| icd10_codes | array | ICD-10 diagnosis codes |
| signed_at | timestamp | Signature timestamp (if signed) |
| signature_hash | string | SHA-256 signature hash (if signed) |
| hl7_transmission | object | HL7 transmission status |
| created_at | timestamp | Report creation timestamp |
| last_modified_at | timestamp | Last modification timestamp |

**Response Example - Draft Report (200 OK):**
```json
{
  "report_id": "A50e8400-e29b-41d4-a716-446655440900",
  "exam_id": "750e8400-e29b-41d4-a716-446655440300",
  "exam_details": {
    "accession_number": "ACC-2026-005432",
    "study_uid": "1.2.840.113619.2.55.3.12345.20260430.150000.1",
    "exam_type": "MRI Brain without contrast",
    "modality": "MRI",
    "exam_date": "2026-04-30",
    "exam_time": "15:00:00",
    "clinical_indication": "Severe headache with nausea for 2 weeks"
  },
  "patient": {
    "patient_id": "550e8400-e29b-41d4-a716-446655440001",
    "mrn": "MRN-2026-001234",
    "patient_name": "Doe, John",
    "date_of_birth": "1980-01-15",
    "age": 46,
    "gender": "M"
  },
  "ordering_physician": {
    "user_id": "780e8400-e29b-41d4-a716-446655440500",
    "name": "Dr. Smith, Robert",
    "npi": "1234567890"
  },
  "radiologist": {
    "user_id": "880e8400-e29b-41d4-a716-446655440700",
    "name": "Dr. Anderson, Sarah",
    "npi": "9876543210",
    "role": "RADIOLOGIST"
  },
  "report_type": "FINAL",
  "status": "DRAFT",
  "sections": {
    "technique": "MRI of the brain was performed utilizing multiplanar T1, T2, FLAIR, and diffusion-weighted sequences without intravenous contrast.",
    "findings": "There is no evidence of acute intracranial hemorrhage, mass effect, or midline shift. The ventricles and sulci are normal in size and configuration. No abnormal signal is identified within the brain parenchyma. The visualized portions of the orbits, paranasal sinuses, and mastoid air cells are unremarkable.",
    "impressions": "No acute intracranial abnormality.",
    "recommendations": "Clinical correlation recommended. If symptoms persist, consider follow-up imaging in 6 months."
  },
  "critical_finding": false,
  "cpt_codes": [],
  "icd10_codes": [],
  "signed_at": null,
  "signed_by": null,
  "signature_hash": null,
  "hl7_transmission": {
    "transmitted": false,
    "message_id": null,
    "transmission_timestamp": null,
    "acknowledgment_received": false
  },
  "created_at": "2026-04-30T16:15:00Z",
  "last_modified_at": "2026-04-30T16:30:00Z"
}
```

**Response Example - Signed Report (200 OK):**
```json
{
  "report_id": "A50e8400-e29b-41d4-a716-446655440910",
  "exam_id": "750e8400-e29b-41d4-a716-446655440310",
  "exam_details": {
    "accession_number": "ACC-2026-005420",
    "study_uid": "1.2.840.113619.2.55.3.12345.20260430.140000.1",
    "exam_type": "CT Chest with contrast",
    "modality": "CT",
    "exam_date": "2026-04-30",
    "exam_time": "14:00:00",
    "clinical_indication": "Suspected pulmonary embolism"
  },
  "patient": {
    "patient_id": "550e8400-e29b-41d4-a716-446655440010",
    "mrn": "MRN-2026-001567",
    "patient_name": "Johnson, Mary",
    "date_of_birth": "1965-08-22",
    "age": 60,
    "gender": "F"
  },
  "ordering_physician": {
    "user_id": "780e8400-e29b-41d4-a716-446655440510",
    "name": "Dr. Williams, Jennifer",
    "npi": "1234567891"
  },
  "radiologist": {
    "user_id": "880e8400-e29b-41d4-a716-446655440700",
    "name": "Dr. Anderson, Sarah",
    "npi": "9876543210",
    "role": "RADIOLOGIST"
  },
  "report_type": "FINAL",
  "status": "SIGNED",
  "sections": {
    "technique": "CT of the chest was performed with intravenous contrast utilizing 1.25mm slice thickness with multiplanar reconstruction.",
    "findings": "The pulmonary arteries opacify normally without evidence of filling defect to suggest pulmonary embolism. The heart is normal in size. No pericardial effusion. The lungs are clear bilaterally without focal consolidation, mass, or pleural effusion. The mediastinal and hilar lymph nodes are not enlarged.",
    "impressions": "No evidence of pulmonary embolism. Normal chest CT.",
    "recommendations": "No further imaging recommended at this time."
  },
  "critical_finding": false,
  "cpt_codes": [
    {
      "code": "71260",
      "description": "CT Chest with contrast",
      "confidence": 0.98,
      "source": "AI_NLP"
    }
  ],
  "icd10_codes": [
    {
      "code": "R07.9",
      "description": "Chest pain, unspecified",
      "confidence": 0.95,
      "source": "AI_NLP"
    },
    {
      "code": "I26.99",
      "description": "Other pulmonary embolism without acute cor pulmonale",
      "confidence": 0.88,
      "source": "AI_NLP"
    }
  ],
  "signed_at": "2026-04-30T17:00:00Z",
  "signed_by": {
    "user_id": "880e8400-e29b-41d4-a716-446655440700",
    "name": "Dr. Anderson, Sarah",
    "npi": "9876543210"
  },
  "signature_hash": "a7f3b89c2d1e4f5a6b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a",
  "hl7_transmission": {
    "transmitted": true,
    "message_id": "HL7-ORU-2026-001234",
    "message_type": "ORU^R01",
    "transmission_timestamp": "2026-04-30T17:00:05Z",
    "acknowledgment_received": true,
    "acknowledgment_timestamp": "2026-04-30T17:00:10Z",
    "destination": "EMR_HOSPITAL"
  },
  "created_at": "2026-04-30T16:25:00Z",
  "last_modified_at": "2026-04-30T16:55:00Z"
}
```

**Error Responses:**

| Status Code | Error Code | Description |
|-------------|------------|-------------|
| 401 | UNAUTHORIZED | Missing or invalid JWT token |
| 403 | FORBIDDEN | Insufficient permissions (reports:read) |
| 404 | REPORT_NOT_FOUND | Report with given ID not found |
| 500 | INTERNAL_ERROR | Server error during retrieval |

---

---

### 3.6 Digital Signature

**Endpoint:** `POST /api/v1/reports/{report_id}/sign`

**Description:** Digitally sign report with PIN validation, making it immutable. Triggers HL7 ORU^R01 transmission and NLP coding extraction.

**Authentication:** Required - JWT Bearer Token with `reports:sign` permission

**Path Parameters:**

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| report_id | UUID | Yes | Unique report identifier |

**Request Headers:**
```
Authorization: Bearer {jwt_token}
Content-Type: application/json
```

**Request Schema:**

| Field | Type | Required | Validation | Description |
|-------|------|----------|------------|-------------|
| signature_pin | string | Yes | 4-6 digits | Radiologist signature PIN |
| signing_radiologist_id | UUID | Yes | Valid radiologist user_id | Signing radiologist |

**Business Rules:**
- Report must be in DRAFT status
- All report sections (technique, findings, impressions) must be completed
- At least one CPT code and one ICD-10 code required (can be AI-suggested)
- PIN must match radiologist's stored PIN (hashed comparison)
- After signing, report is immutable (only addendum allowed)
- Signature hash = SHA256(report_text + radiologist_id + signed_at)
- Triggers HL7 ORU^R01 message generation and transmission to EMR
- Triggers NLP coding extraction if codes not already present
- Creates invoice record in Billing Service

**Request Example:**
```json
{
  "signature_pin": "1234",
  "signing_radiologist_id": "880e8400-e29b-41d4-a716-446655440700"
}
```

**Response Schema:**

| Field | Type | Description |
|-------|------|-------------|
| report_id | UUID | Unique report identifier |
| status | string | Report status (SIGNED) |
| signed_at | timestamp | Signature timestamp |
| signed_by | object | Signing radiologist info |
| signature_hash | string | SHA-256 signature hash |
| cpt_codes | array | Final CPT codes |
| icd10_codes | array | Final ICD-10 codes |
| hl7_message_id | string | HL7 ORU message ID |
| hl7_transmission | object | HL7 transmission details |
| invoice_created | boolean | Invoice creation status |

**Response Example (200 OK):**
```json
{
  "report_id": "A50e8400-e29b-41d4-a716-446655440900",
  "exam_id": "750e8400-e29b-41d4-a716-446655440300",
  "status": "SIGNED",
  "signed_at": "2026-04-30T17:00:00Z",
  "signed_by": {
    "user_id": "880e8400-e29b-41d4-a716-446655440700",
    "name": "Dr. Anderson, Sarah",
    "npi": "9876543210",
    "role": "RADIOLOGIST"
  },
  "signature_hash": "b8f4c90d2e1f5a7b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2",
  "report_immutable": true,
  "cpt_codes": [
    {
      "code": "70551",
      "description": "MRI Brain without contrast",
      "confidence": 0.95,
      "source": "AI_NLP",
      "charge_amount": 1200.00
    }
  ],
  "icd10_codes": [
    {
      "code": "R51",
      "description": "Headache",
      "confidence": 0.88,
      "source": "AI_NLP"
    }
  ],
  "hl7_message_id": "HL7-ORU-2026-001235",
  "hl7_transmission": {
    "transmitted": true,
    "message_type": "ORU^R01",
    "transmission_timestamp": "2026-04-30T17:00:05Z",
    "acknowledgment_received": true,
    "acknowledgment_timestamp": "2026-04-30T17:00:10Z",
    "acknowledgment_code": "AA",
    "destination": "EMR_HOSPITAL",
    "retry_count": 0
  },
  "nlp_extraction": {
    "triggered": true,
    "codes_extracted": 2,
    "extraction_timestamp": "2026-04-30T17:00:02Z",
    "confidence_score": 0.92
  },
  "invoice_created": {
    "success": true,
    "invoice_id": "B60e8400-e29b-41d4-a716-446655441000",
    "total_charges": 1200.00,
    "created_timestamp": "2026-04-30T17:00:15Z"
  },
  "notifications_sent": {
    "ordering_physician": true,
    "patient_portal": true,
    "billing_department": true
  }
}
```

**Error Responses:**

| Status Code | Error Code | Description |
|-------------|------------|-------------|
| 400 | INVALID_REQUEST | Missing required fields |
| 400 | INVALID_PIN | Signature PIN is incorrect |
| 400 | REPORT_INCOMPLETE | Report sections not completed |
| 400 | CODES_REQUIRED | CPT and ICD-10 codes required |
| 400 | ALREADY_SIGNED | Report is already signed |
| 401 | UNAUTHORIZED | Missing or invalid JWT token |
| 403 | FORBIDDEN | Insufficient permissions (reports:sign) |
| 404 | REPORT_NOT_FOUND | Report with given ID not found |
| 500 | INTERNAL_ERROR | Server error during signing |
| 503 | HL7_TRANSMISSION_FAILED | HL7 message transmission failed (report still signed) |

**Error Example (400 Bad Request - Invalid PIN):**
```json
{
  "error": {
    "code": "INVALID_PIN",
    "message": "Signature PIN is incorrect",
    "details": {
      "attempts_remaining": 2,
      "lockout_after": 3,
      "lockout_duration_minutes": 15
    },
    "timestamp": "2026-04-30T17:00:00Z",
    "request_id": "req_sign123"
  }
}
```

**Error Example (400 Bad Request - Report Incomplete):**
```json
{
  "error": {
    "code": "REPORT_INCOMPLETE",
    "message": "Report cannot be signed - required sections missing or empty",
    "details": {
      "missing_sections": [],
      "empty_sections": ["impressions"],
      "missing_codes": {
        "cpt_codes": false,
        "icd10_codes": true
      }
    },
    "timestamp": "2026-04-30T17:00:00Z",
    "request_id": "req_sign124"
  }
}
```

---

---

## Billing & Analytics

**Total Endpoints:** 8

### 1.1 Create Charge

**Endpoint:** `POST /api/v1/billing/charges`

**Description:** Creates a billing charge record with CPT and ICD-10 codes, generates invoice, and triggers billing workflow.

**Authorization:** Requires `invoices:create` permission (BILLING_SPECIALIST, PRACTICE_MANAGER, SYSTEM_ADMINISTRATOR)

**Request Headers:**
```http
Authorization: Bearer {access_token}
Content-Type: application/json
```

**Request Body Schema:**

| Field | Type | Required | Validation | Description |
|-------|------|----------|------------|-------------|
| exam_id | UUID | Yes | Valid UUID | Reference to completed exam |
| cpt_codes | Array[String] | Yes | Min 1 item, max 10 items, valid CPT code format | Array of CPT procedure codes |
| icd10_codes | Array[String] | Yes | Min 1 item, max 20 items, valid ICD-10 code format | Array of ICD-10 diagnosis codes |
| amount | Decimal | No | >= 0.00, max 99999.99 | Total charge amount (auto-calculated if omitted) |
| billing_notes | String | No | Max 1000 characters | Additional billing documentation |

**Business Rules:**
1. Validates all CPT codes exist in `cpt_codes` table and are active
2. Validates all ICD-10 codes exist in `icd10_codes` table and are active
3. Automatically calculates `amount` from CPT code prices if not provided
4. Creates invoice record with status `PENDING`
5. Creates invoice line items for each CPT code
6. Triggers billing workflow notification
7. Records audit log entry with PHI flag

**Request Example:**
```json
{
  "exam_id": "550e8400-e29b-41d4-a716-446655440000",
  "cpt_codes": ["70551", "70553"],
  "icd10_codes": ["R51", "G43.909"],
  "billing_notes": "MRI Brain with and without contrast. Migraine follow-up study."
}
```

**Success Response (201 Created):**

**Response Body Schema:**

| Field | Type | Description |
|-------|------|-------------|
| charge_id | UUID | Unique identifier for the charge record (same as invoice_id) |
| invoice_id | UUID | Generated invoice identifier |
| total_amount | Decimal | Total calculated charge amount |
| line_items | Array[Object] | Array of billing line items |
| line_items[].line_item_id | UUID | Unique line item identifier |
| line_items[].cpt_code | String | CPT procedure code |
| line_items[].description | String | CPT code description |
| line_items[].units | Integer | Quantity (typically 1) |
| line_items[].charge_amount | Decimal | Individual line item charge |
| created_at | String (ISO 8601) | Timestamp of charge creation |
| status | String | Invoice status (always "PENDING" on creation) |

**Response Example:**
```json
{
  "charge_id": "660e8400-e29b-41d4-a716-446655440000",
  "invoice_id": "660e8400-e29b-41d4-a716-446655440000",
  "total_amount": 2800.00,
  "line_items": [
    {
      "line_item_id": "770e8400-e29b-41d4-a716-446655440000",
      "cpt_code": "70551",
      "description": "MRI Brain without contrast",
      "units": 1,
      "charge_amount": 1000.00
    },
    {
      "line_item_id": "880e8400-e29b-41d4-a716-446655440000",
      "cpt_code": "70553",
      "description": "MRI Brain without and with contrast",
      "units": 1,
      "charge_amount": 1800.00
    }
  ],
  "created_at": "2026-04-30T14:30:00Z",
  "status": "PENDING"
}
```

**Error Responses:**

**400 Bad Request** - Invalid request data
```json
{
  "error": "ValidationError",
  "message": "Invalid CPT code: 99999",
  "details": {
    "field": "cpt_codes",
    "invalid_codes": ["99999"],
    "reason": "CPT code does not exist in reference table"
  }
}
```

**401 Unauthorized** - Missing or invalid JWT token
```json
{
  "error": "Unauthorized",
  "message": "Invalid or expired access token"
}
```

**403 Forbidden** - Insufficient permissions
```json
{
  "error": "Forbidden",
  "message": "User does not have 'invoices:create' permission",
  "required_permission": "invoices:create"
}
```

**404 Not Found** - Exam not found
```json
{
  "error": "NotFound",
  "message": "Exam with ID 550e8400-e29b-41d4-a716-446655440000 not found"
}
```

**500 Internal Server Error** - Server error
```json
{
  "error": "InternalServerError",
  "message": "Failed to create billing charge",
  "request_id": "req_abc123xyz"
}
```

---

---

### 1.2 Search CPT Codes

**Endpoint:** `GET /api/v1/billing/codes/cpt`

**Description:** Search CPT procedure codes with fuzzy text matching and category filtering. Returns paginated results.

**Authorization:** Requires `invoices:read` permission (BILLING_SPECIALIST, PRACTICE_MANAGER, RADIOLOGIST, SYSTEM_ADMINISTRATOR)

**Request Headers:**
```http
Authorization: Bearer {access_token}
```

**Query Parameters:**

| Parameter | Type | Required | Default | Validation | Description |
|-----------|------|----------|---------|------------|-------------|
| query | String | Yes | - | Min 2 characters | Search text for code or description |
| category | String | No | - | Valid category name | Filter by radiology category (e.g., "MRI", "CT", "X-Ray") |
| limit | Integer | No | 20 | 1-100 | Number of results per page |
| offset | Integer | No | 0 | >= 0 | Pagination offset |

**Business Rules:**
1. Performs fuzzy text search on CPT code and description fields using PostgreSQL `ILIKE` or full-text search
2. Only returns active codes (`is_active = TRUE`)
3. Results ordered by relevance (exact match > partial match) then alphabetically
4. Pagination applied after filtering
5. Category filter is case-insensitive

**Request Example:**
```http
GET /api/v1/billing/codes/cpt?query=MRI%20Brain&category=MRI&limit=10&offset=0
Authorization: Bearer eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9...
```

**Success Response (200 OK):**

**Response Body Schema:**

| Field | Type | Description |
|-------|------|-------------|
| total_count | Integer | Total number of matching CPT codes |
| limit | Integer | Results per page |
| offset | Integer | Current pagination offset |
| results | Array[Object] | Array of CPT code objects |
| results[].cpt_code | String | CPT code (5 digits) |
| results[].description | String | Full code description |
| results[].category | String | Radiology category |
| results[].relative_value_units | Decimal | RVU for reimbursement calculation |
| results[].facility_price | Decimal | Price in facility setting |
| results[].non_facility_price | Decimal | Price in non-facility setting |
| results[].is_active | Boolean | Active status (always true in results) |

**Response Example:**
```json
{
  "total_count": 5,
  "limit": 10,
  "offset": 0,
  "results": [
    {
      "cpt_code": "70551",
      "description": "MRI Brain without contrast",
      "category": "MRI",
      "relative_value_units": 3.50,
      "facility_price": 1000.00,
      "non_facility_price": 1200.00,
      "is_active": true
    },
    {
      "cpt_code": "70552",
      "description": "MRI Brain with contrast",
      "category": "MRI",
      "relative_value_units": 4.20,
      "facility_price": 1400.00,
      "non_facility_price": 1600.00,
      "is_active": true
    },
    {
      "cpt_code": "70553",
      "description": "MRI Brain without and with contrast",
      "category": "MRI",
      "relative_value_units": 5.00,
      "facility_price": 1800.00,
      "non_facility_price": 2000.00,
      "is_active": true
    },
    {
      "cpt_code": "70557",
      "description": "MRI Brain functional (fMRI)",
      "category": "MRI",
      "relative_value_units": 6.50,
      "facility_price": 2200.00,
      "non_facility_price": 2500.00,
      "is_active": true
    },
    {
      "cpt_code": "70559",
      "description": "MRI Brain spectroscopy",
      "category": "MRI",
      "relative_value_units": 7.00,
      "facility_price": 2500.00,
      "non_facility_price": 2800.00,
      "is_active": true
    }
  ]
}
```

**Error Responses:**

**400 Bad Request** - Invalid query parameters
```json
{
  "error": "ValidationError",
  "message": "Query parameter must be at least 2 characters",
  "details": {
    "field": "query",
    "value": "M",
    "min_length": 2
  }
}
```

**401 Unauthorized** - Missing or invalid JWT token
```json
{
  "error": "Unauthorized",
  "message": "Invalid or expired access token"
}
```

**403 Forbidden** - Insufficient permissions
```json
{
  "error": "Forbidden",
  "message": "User does not have 'invoices:read' permission"
}
```

**500 Internal Server Error** - Server error
```json
{
  "error": "InternalServerError",
  "message": "Failed to search CPT codes",
  "request_id": "req_def456uvw"
}
```

---

---

### 1.3 Search ICD-10 Codes

**Endpoint:** `GET /api/v1/billing/codes/icd10`

**Description:** Search ICD-10 diagnosis codes with fuzzy text matching and category filtering. Returns paginated results.

**Authorization:** Requires `invoices:read` permission (BILLING_SPECIALIST, PRACTICE_MANAGER, RADIOLOGIST, SYSTEM_ADMINISTRATOR)

**Request Headers:**
```http
Authorization: Bearer {access_token}
```

**Query Parameters:**

| Parameter | Type | Required | Default | Validation | Description |
|-----------|------|----------|---------|------------|-------------|
| query | String | Yes | - | Min 2 characters | Search text for code or description |
| category | String | No | - | Valid category name | Filter by diagnostic category |
| limit | Integer | No | 20 | 1-100 | Number of results per page |
| offset | Integer | No | 0 | >= 0 | Pagination offset |

**Business Rules:**
1. Performs fuzzy text search on ICD-10 code and description fields
2. Only returns active codes (`is_active = TRUE`)
3. Results ordered by relevance then alphabetically
4. Supports both ICD-10-CM (clinical modification) codes
5. Category filter is case-insensitive

**Request Example:**
```http
GET /api/v1/billing/codes/icd10?query=headache&limit=10&offset=0
Authorization: Bearer eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9...
```

**Success Response (200 OK):**

**Response Body Schema:**

| Field | Type | Description |
|-------|------|-------------|
| total_count | Integer | Total number of matching ICD-10 codes |
| limit | Integer | Results per page |
| offset | Integer | Current pagination offset |
| results | Array[Object] | Array of ICD-10 code objects |
| results[].icd10_code | String | ICD-10 code (3-7 characters) |
| results[].description | String | Full diagnosis description |
| results[].category | String | Diagnostic category |
| results[].is_active | Boolean | Active status (always true in results) |

**Response Example:**
```json
{
  "total_count": 10,
  "limit": 10,
  "offset": 0,
  "results": [
    {
      "icd10_code": "R51",
      "description": "Headache",
      "category": "Symptoms, signs and abnormal clinical findings",
      "is_active": true
    },
    {
      "icd10_code": "G43.909",
      "description": "Migraine, unspecified, not intractable, without status migrainosus",
      "category": "Diseases of the nervous system",
      "is_active": true
    },
    {
      "icd10_code": "G43.109",
      "description": "Migraine with aura, not intractable, without status migrainosus",
      "category": "Diseases of the nervous system",
      "is_active": true
    },
    {
      "icd10_code": "G44.209",
      "description": "Tension-type headache, unspecified, not intractable",
      "category": "Diseases of the nervous system",
      "is_active": true
    },
    {
      "icd10_code": "G44.1",
      "description": "Vascular headache, not elsewhere classified",
      "category": "Diseases of the nervous system",
      "is_active": true
    },
    {
      "icd10_code": "G44.309",
      "description": "Post-traumatic headache, unspecified, not intractable",
      "category": "Diseases of the nervous system",
      "is_active": true
    },
    {
      "icd10_code": "G44.89",
      "description": "Other headache syndrome",
      "category": "Diseases of the nervous system",
      "is_active": true
    },
    {
      "icd10_code": "R51.9",
      "description": "Headache, unspecified",
      "category": "Symptoms, signs and abnormal clinical findings",
      "is_active": true
    },
    {
      "icd10_code": "G43.A0",
      "description": "Cyclical vomiting, not intractable",
      "category": "Diseases of the nervous system",
      "is_active": true
    },
    {
      "icd10_code": "G43.C0",
      "description": "Periodic headache syndromes in child or adult, not intractable",
      "category": "Diseases of the nervous system",
      "is_active": true
    }
  ]
}
```

**Error Responses:**

**400 Bad Request** - Invalid query parameters
```json
{
  "error": "ValidationError",
  "message": "Query parameter must be at least 2 characters",
  "details": {
    "field": "query",
    "value": "H",
    "min_length": 2
  }
}
```

**401 Unauthorized** - Missing or invalid JWT token
```json
{
  "error": "Unauthorized",
  "message": "Invalid or expired access token"
}
```

**403 Forbidden** - Insufficient permissions
```json
{
  "error": "Forbidden",
  "message": "User does not have 'invoices:read' permission"
}
```

**500 Internal Server Error** - Server error
```json
{
  "error": "InternalServerError",
  "message": "Failed to search ICD-10 codes",
  "request_id": "req_ghi789rst"
}
```

---

---

### 1.4 AI Coding Suggestions

**Endpoint:** `POST /api/v1/billing/coding/suggest`

**Description:** Uses NLP Coding Service (BioBERT) to extract CPT and ICD-10 code suggestions from radiology report text. Returns confidence scores and rationale for each suggestion.

**Authorization:** Requires `invoices:read` permission (BILLING_SPECIALIST, RADIOLOGIST, PRACTICE_MANAGER, SYSTEM_ADMINISTRATOR)

**Integration:** Calls NLP Coding Service at `http://ai-nlp:5002/ai/nlp/extract-codes`

**Request Headers:**
```http
Authorization: Bearer {access_token}
Content-Type: application/json
```

**Request Body Schema:**

| Field | Type | Required | Validation | Description |
|-------|------|----------|------------|-------------|
| report_text | String | Yes | Min 50 characters, max 10000 characters | Full radiology report with TECHNIQUE, FINDINGS, and IMPRESSION sections |
| exam_type | String | Yes | Non-empty | Exam type/modality (e.g., "MRI Brain", "CT Chest") |

**Business Rules:**
1. Parses report sections (TECHNIQUE, FINDINGS, IMPRESSION)
2. Extracts CPT codes from TECHNIQUE section using BioBERT classifier
3. Extracts ICD-10 codes from FINDINGS and IMPRESSION sections
4. Returns top 3 suggestions per code type with confidence scores (0.0-1.0)
5. Confidence threshold 0.7 for auto-suggestion (manual review required for <0.7)
6. Timeout: 5 seconds (allows manual code entry if timeout)
7. Response time target: <2 seconds per report

**Request Example:**
```json
{
  "report_text": "TECHNIQUE: MRI Brain performed with multiplanar T1, T2, and FLAIR sequences without contrast.\n\nFINDINGS: No acute intracranial hemorrhage. No mass effect. Ventricles are normal in size. White matter shows age-appropriate changes. No abnormal enhancement.\n\nIMPRESSION: No acute intracranial abnormality. Mild chronic small vessel ischemic changes.",
  "exam_type": "MRI Brain"
}
```

**Success Response (200 OK):**

**Response Body Schema:**

| Field | Type | Description |
|-------|------|-------------|
| cpt_suggestions | Array[Object] | Array of CPT code suggestions |
| cpt_suggestions[].code | String | CPT code |
| cpt_suggestions[].description | String | CPT code description |
| cpt_suggestions[].confidence | Decimal | Confidence score (0.0-1.0) |
| cpt_suggestions[].rationale | String | Explanation for suggestion |
| cpt_suggestions[].source_section | String | Report section analyzed (TECHNIQUE) |
| icd10_suggestions | Array[Object] | Array of ICD-10 code suggestions |
| icd10_suggestions[].code | String | ICD-10 code |
| icd10_suggestions[].description | String | ICD-10 code description |
| icd10_suggestions[].confidence | Decimal | Confidence score (0.0-1.0) |
| icd10_suggestions[].rationale | String | Explanation for suggestion |
| icd10_suggestions[].source_section | String | Report section analyzed (FINDINGS/IMPRESSION) |
| processing_time_ms | Integer | Processing time in milliseconds |

**Response Example:**
```json
{
  "cpt_suggestions": [
    {
      "code": "70551",
      "description": "MRI Brain without contrast",
      "confidence": 0.95,
      "rationale": "Report explicitly mentions 'MRI Brain' and 'without contrast' in TECHNIQUE section",
      "source_section": "TECHNIQUE"
    },
    {
      "code": "70552",
      "description": "MRI Brain with contrast",
      "confidence": 0.12,
      "rationale": "Low confidence - report states 'without contrast'",
      "source_section": "TECHNIQUE"
    }
  ],
  "icd10_suggestions": [
    {
      "code": "I67.89",
      "description": "Other cerebrovascular disease - chronic small vessel ischemic changes",
      "confidence": 0.88,
      "rationale": "IMPRESSION mentions 'chronic small vessel ischemic changes' which indicates cerebrovascular disease",
      "source_section": "IMPRESSION"
    },
    {
      "code": "R51",
      "description": "Headache",
      "confidence": 0.45,
      "rationale": "Common indication for MRI Brain, but not explicitly mentioned in report",
      "source_section": "IMPRESSION"
    },
    {
      "code": "Z79.899",
      "description": "Other long term (current) drug therapy",
      "confidence": 0.22,
      "rationale": "Low confidence - no medication references in report",
      "source_section": "FINDINGS"
    }
  ],
  "processing_time_ms": 1850
}
```

**Error Responses:**

**400 Bad Request** - Invalid request data
```json
{
  "error": "ValidationError",
  "message": "Report text must be at least 50 characters",
  "details": {
    "field": "report_text",
    "length": 30,
    "min_length": 50
  }
}
```

**401 Unauthorized** - Missing or invalid JWT token
```json
{
  "error": "Unauthorized",
  "message": "Invalid or expired access token"
}
```

**403 Forbidden** - Insufficient permissions
```json
{
  "error": "Forbidden",
  "message": "User does not have 'invoices:read' permission"
}
```

**500 Internal Server Error** - Server error
```json
{
  "error": "InternalServerError",
  "message": "NLP Coding Service unavailable",
  "details": {
    "service": "ai-nlp",
    "error": "Connection timeout after 5 seconds"
  },
  "request_id": "req_jkl012mno"
}
```

**504 Gateway Timeout** - NLP service timeout
```json
{
  "error": "GatewayTimeout",
  "message": "AI coding suggestion timed out after 5 seconds",
  "details": {
    "service": "ai-nlp",
    "timeout_seconds": 5,
    "suggestion": "Please enter codes manually"
  }
}
```

---

---

### 1.5 Turnaround Time Analytics

**Endpoint:** `GET /api/v1/analytics/turnaround-time`

**Description:** Calculates turnaround time (TAT) analytics from exam completion to report signature. Provides average, median, percentiles, and trend data.

**Authorization:** Requires `audit:read` permission (PRACTICE_MANAGER, SYSTEM_ADMINISTRATOR)

**Request Headers:**
```http
Authorization: Bearer {access_token}
```

**Query Parameters:**

| Parameter | Type | Required | Default | Validation | Description |
|-----------|------|----------|---------|------------|-------------|
| start_date | String | Yes | - | YYYY-MM-DD format | Start date of analysis period |
| end_date | String | Yes | - | YYYY-MM-DD format | End date of analysis period |
| modality | String | No | - | Valid modality code | Filter by modality (MR, CT, XR, US, NM) |
| radiologist_id | UUID | No | - | Valid UUID | Filter by specific radiologist |

**Business Rules:**
1. TAT calculated as: `reports.signed_at - exams.completed_at` (in hours)
2. Only includes signed reports (`status = 'SIGNED'`)
3. Excludes weekends and holidays from business hour calculations (optional)
4. Percentiles calculated: P50 (median), P75, P90, P95
5. Trend data aggregated by day
6. Breakdown provided by modality type
7. Date range limited to 365 days maximum

**Calculation Method:**
```sql
-- TAT Calculation
SELECT 
  AVG(EXTRACT(EPOCH FROM (r.signed_at - e.completed_at))/3600) as avg_tat_hours,
  PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM (r.signed_at - e.completed_at))/3600) as median_tat_hours,
  PERCENTILE_CONT(0.75) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM (r.signed_at - e.completed_at))/3600) as p75_tat_hours,
  PERCENTILE_CONT(0.90) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM (r.signed_at - e.completed_at))/3600) as p90_tat_hours,
  PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM (r.signed_at - e.completed_at))/3600) as p95_tat_hours
FROM reports r
JOIN exams e ON r.exam_id = e.exam_id
WHERE r.status = 'SIGNED'
  AND e.completed_at BETWEEN :start_date AND :end_date;
```

**Request Example:**
```http
GET /api/v1/analytics/turnaround-time?start_date=2026-04-01&end_date=2026-04-30&modality=MR
Authorization: Bearer eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9...
```

**Success Response (200 OK):**

**Response Body Schema:**

| Field | Type | Description |
|-------|------|-------------|
| start_date | String | Analysis start date (YYYY-MM-DD) |
| end_date | String | Analysis end date (YYYY-MM-DD) |
| total_reports | Integer | Total number of signed reports in period |
| average_tat_hours | Decimal | Mean turnaround time in hours |
| median_tat_hours | Decimal | Median turnaround time in hours (P50) |
| percentiles | Object | Percentile breakdown |
| percentiles.p50 | Decimal | 50th percentile (median) |
| percentiles.p75 | Decimal | 75th percentile |
| percentiles.p90 | Decimal | 90th percentile |
| percentiles.p95 | Decimal | 95th percentile |
| trend_data | Array[Object] | Daily trend data |
| trend_data[].date | String | Date (YYYY-MM-DD) |
| trend_data[].avg_tat_hours | Decimal | Average TAT for that day |
| trend_data[].report_count | Integer | Number of reports signed that day |
| modality_breakdown | Array[Object] | TAT by modality |
| modality_breakdown[].modality | String | Modality code |
| modality_breakdown[].avg_tat_hours | Decimal | Average TAT for modality |
| modality_breakdown[].report_count | Integer | Report count for modality |
| filters_applied | Object | Applied filters |

**Response Example:**
```json
{
  "start_date": "2026-04-01",
  "end_date": "2026-04-30",
  "total_reports": 450,
  "average_tat_hours": 8.5,
  "median_tat_hours": 6.2,
  "percentiles": {
    "p50": 6.2,
    "p75": 12.8,
    "p90": 18.4,
    "p95": 23.6
  },
  "trend_data": [
    {
      "date": "2026-04-01",
      "avg_tat_hours": 7.2,
      "report_count": 15
    },
    {
      "date": "2026-04-02",
      "avg_tat_hours": 9.1,
      "report_count": 18
    },
    {
      "date": "2026-04-03",
      "avg_tat_hours": 8.8,
      "report_count": 14
    },
    {
      "date": "2026-04-04",
      "avg_tat_hours": 7.5,
      "report_count": 16
    },
    {
      "date": "2026-04-05",
      "avg_tat_hours": 6.9,
      "report_count": 12
    }
  ],
  "modality_breakdown": [
    {
      "modality": "MR",
      "avg_tat_hours": 8.5,
      "report_count": 450
    },
    {
      "modality": "CT",
      "avg_tat_hours": 5.2,
      "report_count": 0
    },
    {
      "modality": "XR",
      "avg_tat_hours": 3.1,
      "report_count": 0
    },
    {
      "modality": "US",
      "avg_tat_hours": 4.5,
      "report_count": 0
    }
  ],
  "filters_applied": {
    "modality": "MR",
    "radiologist_id": null
  }
}
```

**Error Responses:**

**400 Bad Request** - Invalid date range
```json
{
  "error": "ValidationError",
  "message": "Date range cannot exceed 365 days",
  "details": {
    "start_date": "2025-01-01",
    "end_date": "2026-04-30",
    "days_requested": 485,
    "max_days": 365
  }
}
```

**401 Unauthorized** - Missing or invalid JWT token
```json
{
  "error": "Unauthorized",
  "message": "Invalid or expired access token"
}
```

**403 Forbidden** - Insufficient permissions
```json
{
  "error": "Forbidden",
  "message": "User does not have 'audit:read' permission",
  "required_permission": "audit:read"
}
```

**500 Internal Server Error** - Server error
```json
{
  "error": "InternalServerError",
  "message": "Failed to calculate turnaround time analytics",
  "request_id": "req_pqr345stu"
}
```

---

---

### 1.6 Modality Utilization Analytics

**Endpoint:** `GET /api/v1/analytics/modality-utilization`

**Description:** Calculates equipment utilization metrics by modality, including capacity hours, used hours, utilization percentage, and exam statistics.

**Authorization:** Requires `audit:read` permission (PRACTICE_MANAGER, SYSTEM_ADMINISTRATOR)

**Request Headers:**
```http
Authorization: Bearer {access_token}
```

**Query Parameters:**

| Parameter | Type | Required | Default | Validation | Description |
|-----------|------|----------|---------|------------|-------------|
| start_date | String | Yes | - | YYYY-MM-DD format | Start date of analysis period |
| end_date | String | Yes | - | YYYY-MM-DD format | End date of analysis period |
| facility_id | UUID | No | - | Valid UUID | Filter by specific facility |

**Business Rules:**
1. Capacity calculated from room/equipment schedules (operational hours)
2. Used capacity calculated from actual exam durations
3. Utilization percentage = (used_capacity_hours / total_capacity_hours) * 100
4. Excludes maintenance downtime and holidays
5. Average duration calculated per modality
6. Date range limited to 365 days maximum

**Calculation Method:**
```sql
-- Utilization Calculation
SELECT 
  e.modality,
  COUNT(*) as total_exams,
  SUM(EXTRACT(EPOCH FROM (e.completed_at - e.started_at))/3600) as used_capacity_hours,
  AVG(EXTRACT(EPOCH FROM (e.completed_at - e.started_at))/60) as average_duration_minutes,
  -- Capacity from equipment schedules
  (SELECT SUM(operational_hours) 
   FROM equipment_schedules 
   WHERE modality = e.modality 
     AND date BETWEEN :start_date AND :end_date) as total_capacity_hours
FROM exams e
WHERE e.started_at BETWEEN :start_date AND :end_date
  AND e.status = 'COMPLETED'
GROUP BY e.modality;
```

**Request Example:**
```http
GET /api/v1/analytics/modality-utilization?start_date=2026-04-01&end_date=2026-04-30
Authorization: Bearer eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9...
```

**Success Response (200 OK):**

**Response Body Schema:**

| Field | Type | Description |
|-------|------|-------------|
| start_date | String | Analysis start date (YYYY-MM-DD) |
| end_date | String | Analysis end date (YYYY-MM-DD) |
| results | Array[Object] | Array of modality utilization objects |
| results[].modality | String | Modality code (MR, CT, XR, US) |
| results[].modality_name | String | Full modality name |
| results[].total_capacity_hours | Decimal | Total available operational hours |
| results[].used_capacity_hours | Decimal | Total hours actually used for exams |
| results[].utilization_percentage | Decimal | Utilization rate (0-100%) |
| results[].total_exams | Integer | Number of completed exams |
| results[].average_duration_minutes | Decimal | Average exam duration in minutes |
| filters_applied | Object | Applied filters |

**Response Example:**
```json
{
  "start_date": "2026-04-01",
  "end_date": "2026-04-30",
  "results": [
    {
      "modality": "MR",
      "modality_name": "Magnetic Resonance Imaging",
      "total_capacity_hours": 480.0,
      "used_capacity_hours": 384.5,
      "utilization_percentage": 80.1,
      "total_exams": 245,
      "average_duration_minutes": 94.2
    },
    {
      "modality": "CT",
      "modality_name": "Computed Tomography",
      "total_capacity_hours": 440.0,
      "used_capacity_hours": 286.3,
      "utilization_percentage": 65.1,
      "total_exams": 412,
      "average_duration_minutes": 41.7
    },
    {
      "modality": "XR",
      "modality_name": "X-Ray",
      "total_capacity_hours": 360.0,
      "used_capacity_hours": 189.2,
      "utilization_percentage": 52.6,
      "total_exams": 568,
      "average_duration_minutes": 20.0
    },
    {
      "modality": "US",
      "modality_name": "Ultrasound",
      "total_capacity_hours": 320.0,
      "used_capacity_hours": 224.8,
      "utilization_percentage": 70.3,
      "total_exams": 384,
      "average_duration_minutes": 35.1
    }
  ],
  "filters_applied": {
    "facility_id": null
  }
}
```

**Error Responses:**

**400 Bad Request** - Invalid date range
```json
{
  "error": "ValidationError",
  "message": "Date range cannot exceed 365 days",
  "details": {
    "start_date": "2025-01-01",
    "end_date": "2026-04-30",
    "days_requested": 485,
    "max_days": 365
  }
}
```

**401 Unauthorized** - Missing or invalid JWT token
```json
{
  "error": "Unauthorized",
  "message": "Invalid or expired access token"
}
```

**403 Forbidden** - Insufficient permissions
```json
{
  "error": "Forbidden",
  "message": "User does not have 'audit:read' permission"
}
```

**500 Internal Server Error** - Server error
```json
{
  "error": "InternalServerError",
  "message": "Failed to calculate modality utilization",
  "request_id": "req_vwx678yza"
}
```

---

---

### 1.7 Referral Pattern Analytics

**Endpoint:** `GET /api/v1/analytics/referral-patterns`

**Description:** Analyzes referral patterns by ranking referring physicians by order volume, revenue contribution, and exam type preferences.

**Authorization:** Requires `audit:read` permission (PRACTICE_MANAGER, SYSTEM_ADMINISTRATOR)

**Request Headers:**
```http
Authorization: Bearer {access_token}
```

**Query Parameters:**

| Parameter | Type | Required | Default | Validation | Description |
|-----------|------|----------|---------|------------|-------------|
| start_date | String | Yes | - | YYYY-MM-DD format | Start date of analysis period |
| end_date | String | Yes | - | YYYY-MM-DD format | End date of analysis period |
| top_n | Integer | No | 20 | 1-100 | Number of top physicians to return |

**Business Rules:**
1. Ranks physicians by total order volume (descending)
2. Calculates total revenue contribution from invoices
3. Identifies top 3 exam types per physician
4. Calculates average orders per month (prorated for date range)
5. Only includes active physicians with at least 1 order in period
6. Date range limited to 365 days maximum

**Calculation Method:**
```sql
-- Referral Pattern Analysis
SELECT 
  u.user_id as physician_id,
  u.first_name || ' ' || u.last_name as physician_name,
  u.specialty,
  COUNT(DISTINCT o.order_id) as total_orders,
  SUM(i.total_charges) as total_revenue,
  -- Top exam types subquery
  ARRAY_AGG(DISTINCT o.exam_type ORDER BY COUNT(*) DESC LIMIT 3) as top_exam_types,
  COUNT(DISTINCT o.order_id) / EXTRACT(MONTH FROM AGE(:end_date, :start_date)) as avg_orders_per_month
FROM users u
JOIN orders o ON u.user_id = o.ordering_physician_id
LEFT JOIN invoices i ON o.order_id = i.order_id
WHERE o.created_at BETWEEN :start_date AND :end_date
  AND u.role = 'REFERRING_PHYSICIAN'
GROUP BY u.user_id, u.first_name, u.last_name, u.specialty
ORDER BY total_orders DESC
LIMIT :top_n;
```

**Request Example:**
```http
GET /api/v1/analytics/referral-patterns?start_date=2026-04-01&end_date=2026-04-30&top_n=20
Authorization: Bearer eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9...
```

**Success Response (200 OK):**

**Response Body Schema:**

| Field | Type | Description |
|-------|------|-------------|
| start_date | String | Analysis start date (YYYY-MM-DD) |
| end_date | String | Analysis end date (YYYY-MM-DD) |
| total_physicians | Integer | Total referring physicians with orders |
| results | Array[Object] | Array of physician referral data |
| results[].physician_id | UUID | Unique physician identifier |
| results[].physician_name | String | Full name (First Last) |
| results[].specialty | String | Medical specialty |
| results[].total_orders | Integer | Total orders placed in period |
| results[].total_revenue | Decimal | Total revenue generated (USD) |
| results[].top_exam_types | Array[Object] | Top 3 exam types ordered |
| results[].top_exam_types[].exam_type | String | Exam type name |
| results[].top_exam_types[].order_count | Integer | Number of orders for this exam type |
| results[].top_exam_types[].percentage | Decimal | Percentage of physician's total orders |
| results[].average_orders_per_month | Decimal | Average monthly order volume |
| filters_applied | Object | Applied filters |

**Response Example:**
```json
{
  "start_date": "2026-04-01",
  "end_date": "2026-04-30",
  "total_physicians": 45,
  "results": [
    {
      "physician_id": "990e8400-e29b-41d4-a716-446655440000",
      "physician_name": "Dr. John Smith",
      "specialty": "Neurology",
      "total_orders": 89,
      "total_revenue": 125600.00,
      "top_exam_types": [
        {
          "exam_type": "MRI Brain without contrast",
          "order_count": 42,
          "percentage": 47.2
        },
        {
          "exam_type": "MRI Cervical Spine",
          "order_count": 28,
          "percentage": 31.5
        },
        {
          "exam_type": "CT Brain without contrast",
          "order_count": 19,
          "percentage": 21.3
        }
      ],
      "average_orders_per_month": 89.0
    },
    {
      "physician_id": "991e8400-e29b-41d4-a716-446655440001",
      "physician_name": "Dr. Sarah Johnson",
      "specialty": "Orthopedic Surgery",
      "total_orders": 76,
      "total_revenue": 98400.00,
      "top_exam_types": [
        {
          "exam_type": "MRI Knee",
          "order_count": 34,
          "percentage": 44.7
        },
        {
          "exam_type": "MRI Shoulder",
          "order_count": 22,
          "percentage": 28.9
        },
        {
          "exam_type": "X-Ray Knee 2 views",
          "order_count": 20,
          "percentage": 26.3
        }
      ],
      "average_orders_per_month": 76.0
    },
    {
      "physician_id": "992e8400-e29b-41d4-a716-446655440002",
      "physician_name": "Dr. Michael Chen",
      "specialty": "Internal Medicine",
      "total_orders": 68,
      "total_revenue": 72800.00,
      "top_exam_types": [
        {
          "exam_type": "CT Chest without contrast",
          "order_count": 25,
          "percentage": 36.8
        },
        {
          "exam_type": "Ultrasound Abdomen",
          "order_count": 23,
          "percentage": 33.8
        },
        {
          "exam_type": "X-Ray Chest PA/Lateral",
          "order_count": 20,
          "percentage": 29.4
        }
      ],
      "average_orders_per_month": 68.0
    },
    {
      "physician_id": "993e8400-e29b-41d4-a716-446655440003",
      "physician_name": "Dr. Emily Rodriguez",
      "specialty": "Cardiology",
      "total_orders": 54,
      "total_revenue": 65200.00,
      "top_exam_types": [
        {
          "exam_type": "CT Chest with contrast",
          "order_count": 28,
          "percentage": 51.9
        },
        {
          "exam_type": "X-Ray Chest PA/Lateral",
          "order_count": 18,
          "percentage": 33.3
        },
        {
          "exam_type": "CT Abdomen/Pelvis with contrast",
          "order_count": 8,
          "percentage": 14.8
        }
      ],
      "average_orders_per_month": 54.0
    },
    {
      "physician_id": "994e8400-e29b-41d4-a716-446655440004",
      "physician_name": "Dr. David Lee",
      "specialty": "Emergency Medicine",
      "total_orders": 52,
      "total_revenue": 58400.00,
      "top_exam_types": [
        {
          "exam_type": "CT Brain without contrast",
          "order_count": 22,
          "percentage": 42.3
        },
        {
          "exam_type": "CT Abdomen/Pelvis without contrast",
          "order_count": 18,
          "percentage": 34.6
        },
        {
          "exam_type": "X-Ray various",
          "order_count": 12,
          "percentage": 23.1
        }
      ],
      "average_orders_per_month": 52.0
    }
  ],
  "filters_applied": {
    "top_n": 20
  }
}
```

**Error Responses:**

**400 Bad Request** - Invalid date range
```json
{
  "error": "ValidationError",
  "message": "Date range cannot exceed 365 days",
  "details": {
    "start_date": "2025-01-01",
    "end_date": "2026-04-30",
    "days_requested": 485,
    "max_days": 365
  }
}
```

**401 Unauthorized** - Missing or invalid JWT token
```json
{
  "error": "Unauthorized",
  "message": "Invalid or expired access token"
}
```

**403 Forbidden** - Insufficient permissions
```json
{
  "error": "Forbidden",
  "message": "User does not have 'audit:read' permission"
}
```

**500 Internal Server Error** - Server error
```json
{
  "error": "InternalServerError",
  "message": "Failed to analyze referral patterns",
  "request_id": "req_bcd901efg"
}
```

---

---

---

### 1.3 NLP Medical Coding API (Port 5002)

#### Overview
- **Endpoint**: `POST /ai/nlp/extract-codes`
- **Purpose**: Extract CPT and ICD-10 codes from radiology reports using BioBERT
- **Technology**: FastAPI + Transformers (BioBERT/ClinicalBERT) + PostgreSQL
- **Model**: BioBERT fine-tuned on radiology reports with post-processing validation

#### Algorithm
1. Parse report sections (TECHNIQUE, FINDINGS, IMPRESSION)
2. Extract CPT codes from TECHNIQUE section using BioBERT classifier
3. Extract ICD-10 codes from FINDINGS and IMPRESSION sections
4. Validate codes against CPT/ICD-10 code databases
5. Return top 3 suggestions per code type with confidence scores
6. Flag for manual review if confidence < 0.7

#### Performance Requirements
- **Response Time**: <5 seconds per report
- **Timeout**: 5 seconds (allow manual code entry if timeout)

#### Business Rules
- Confidence threshold 0.7 for auto-apply codes
- Manual review required for confidence < 0.7
- Cache results per report_id to avoid duplicate processing
- Response time must be <5 seconds
- Return maximum 3 CPT codes and 5 ICD-10 codes per report

#### Request Schema

```json
{
  "report_id": "UUID (optional)",
  "report_text": "string (required)",
  "sections": {
    "technique": "string (optional)",
    "findings": "string (optional)",
    "impression": "string (optional)"
  },
  "exam_type": "string (required)",
  "modality": "string (required)",
  "signed_at": "ISO 8601 timestamp (optional)"
}
```

**Field Specifications:**
- `report_id` (UUID, optional): Unique report identifier for caching
- `report_text` (string, required): Full report text (fallback if sections not provided)
- `sections` (object, optional): Parsed report sections
  - `technique` (string, optional): Technique section text
  - `findings` (string, optional): Findings section text
  - `impression` (string, optional): Impression section text
- `exam_type` (string, required): Modality + body part
- `modality` (string, required): Imaging modality (MRI/CT/XRAY/US/etc.)
- `signed_at` (ISO 8601 timestamp, optional): Report signing timestamp

#### Response Schema

```json
{
  "cpt_suggestions": [
    {
      "code": "string",
      "description": "string",
      "confidence": "float (0.0-1.0)",
      "rationale": "string",
      "section_source": "string (enum: TECHNIQUE/FINDINGS/IMPRESSION)"
    }
  ],
  "icd10_suggestions": [
    {
      "code": "string",
      "description": "string",
      "confidence": "float (0.0-1.0)",
      "rationale": "string",
      "section_source": "string (enum: TECHNIQUE/FINDINGS/IMPRESSION)"
    }
  ],
  "processing_time_ms": "integer",
  "model_version": "string",
  "requires_manual_review": "boolean"
}
```

**Field Specifications:**
- `cpt_suggestions` (array, required): CPT code suggestions (up to 3)
  - `code` (string, required): CPT code (5 digits)
  - `description` (string, required): CPT code description
  - `confidence` (float, required): Confidence score 0.0-1.0
  - `rationale` (string, required): Explanation with matched keywords
  - `section_source` (string, required): Report section where code was extracted
- `icd10_suggestions` (array, required): ICD-10 code suggestions (up to 5)
  - `code` (string, required): ICD-10 code (alphanumeric)
  - `description` (string, required): ICD-10 code description
  - `confidence` (float, required): Confidence score 0.0-1.0
  - `rationale` (string, required): Explanation with matched keywords
  - `section_source` (string, required): Report section where code was extracted
- `processing_time_ms` (integer, required): Processing time in milliseconds
- `model_version` (string, required): BioBERT model version
- `requires_manual_review` (boolean, required): True if any confidence < 0.7

#### Example Request/Response: Simple MRI Brain

**Request:**
```json
{
  "report_id": "550e8400-e29b-41d4-a716-446655440000",
  "report_text": "TECHNIQUE: MRI Brain performed with multiplanar T1, T2, and FLAIR sequences without contrast.\n\nFINDINGS: No acute intracranial hemorrhage. No mass effect. Ventricles are normal in size. No restricted diffusion to suggest acute infarction.\n\nIMPRESSION: No acute abnormality.",
  "sections": {
    "technique": "MRI Brain performed with multiplanar T1, T2, and FLAIR sequences without contrast.",
    "findings": "No acute intracranial hemorrhage. No mass effect. Ventricles are normal in size. No restricted diffusion to suggest acute infarction.",
    "impression": "No acute abnormality."
  },
  "exam_type": "MRI Brain",
  "modality": "MR",
  "signed_at": "2026-04-30T14:30:00Z"
}
```

**Response:**
```json
{
  "cpt_suggestions": [
    {
      "code": "70551",
      "description": "MRI Brain without contrast",
      "confidence": 0.95,
      "rationale": "Multiplanar T1, T2, FLAIR sequences without contrast administration matches CPT 70551",
      "section_source": "TECHNIQUE"
    },
    {
      "code": "70552",
      "description": "MRI Brain with contrast",
      "confidence": 0.12,
      "rationale": "Low confidence due to explicit 'without contrast' statement",
      "section_source": "TECHNIQUE"
    }
  ],
  "icd10_suggestions": [
    {
      "code": "R51",
      "description": "Headache",
      "confidence": 0.68,
      "rationale": "Common indication for brain MRI, though not explicitly stated in report",
      "section_source": "IMPRESSION"
    },
    {
      "code": "Z01.89",
      "description": "Encounter for other specified special examinations",
      "confidence": 0.45,
      "rationale": "No acute abnormality suggests screening or evaluation",
      "section_source": "IMPRESSION"
    }
  ],
  "processing_time_ms": 1850,
  "model_version": "biobert-radiology-v2.1",
  "requires_manual_review": true
}
```

#### Example Request/Response: Complex Chest CT with Multiple Findings

**Request:**
```json
{
  "report_id": "660e8400-e29b-41d4-a716-446655440000",
  "report_text": "TECHNIQUE: CT Chest with intravenous contrast. Coronal and sagittal reformations were performed.\n\nFINDINGS: Multiple bilateral pulmonary nodules measuring up to 1.2 cm in the right upper lobe. Ground-glass opacities in both lower lobes. Small right pleural effusion. No mediastinal or hilar lymphadenopathy. Heart size is normal.\n\nIMPRESSION:\n1. Multiple bilateral pulmonary nodules, largest 1.2 cm right upper lobe - concerning for metastatic disease. Recommend PET-CT for further evaluation.\n2. Ground-glass opacities bilateral lower lobes - may represent infection vs. inflammatory process.\n3. Small right pleural effusion.",
  "sections": {
    "technique": "CT Chest with intravenous contrast. Coronal and sagittal reformations were performed.",
    "findings": "Multiple bilateral pulmonary nodules measuring up to 1.2 cm in the right upper lobe. Ground-glass opacities in both lower lobes. Small right pleural effusion. No mediastinal or hilar lymphadenopathy. Heart size is normal.",
    "impression": "1. Multiple bilateral pulmonary nodules, largest 1.2 cm right upper lobe - concerning for metastatic disease. Recommend PET-CT for further evaluation.\n2. Ground-glass opacities bilateral lower lobes - may represent infection vs. inflammatory process.\n3. Small right pleural effusion."
  },
  "exam_type": "CT Chest with contrast",
  "modality": "CT",
  "signed_at": "2026-04-30T15:45:00Z"
}
```

**Response:**
```json
{
  "cpt_suggestions": [
    {
      "code": "71260",
      "description": "CT Chest with contrast",
      "confidence": 0.97,
      "rationale": "CT Chest with IV contrast and multiplanar reformations matches CPT 71260",
      "section_source": "TECHNIQUE"
    },
    {
      "code": "71250",
      "description": "CT Chest without contrast",
      "confidence": 0.08,
      "rationale": "Low confidence - report explicitly states contrast was used",
      "section_source": "TECHNIQUE"
    }
  ],
  "icd10_suggestions": [
    {
      "code": "R91.8",
      "description": "Other nonspecific abnormal finding of lung field",
      "confidence": 0.92,
      "rationale": "Multiple bilateral pulmonary nodules documented in findings",
      "section_source": "FINDINGS"
    },
    {
      "code": "C79.51",
      "description": "Secondary malignant neoplasm of bone",
      "confidence": 0.85,
      "rationale": "Report states 'concerning for metastatic disease' for pulmonary nodules",
      "section_source": "IMPRESSION"
    },
    {
      "code": "J91.8",
      "description": "Pleural effusion in other conditions classified elsewhere",
      "confidence": 0.88,
      "rationale": "Small right pleural effusion explicitly documented",
      "section_source": "FINDINGS"
    },
    {
      "code": "J98.4",
      "description": "Other disorders of lung",
      "confidence": 0.76,
      "rationale": "Ground-glass opacities may represent infection or inflammatory process",
      "section_source": "IMPRESSION"
    },
    {
      "code": "R91.1",
      "description": "Solitary pulmonary nodule",
      "confidence": 0.42,
      "rationale": "Low confidence - report describes multiple nodules, not solitary",
      "section_source": "FINDINGS"
    }
  ],
  "processing_time_ms": 3240,
  "model_version": "biobert-radiology-v2.1",
  "requires_manual_review": false
}
```

#### Example Request/Response: MRI Knee with Sports Injury

**Request:**
```json
{
  "report_id": "770e8400-e29b-41d4-a716-446655440000",
  "report_text": "TECHNIQUE: MRI right knee without contrast. Multiplanar, multisequence imaging including T1, T2, PD fat-saturated sequences.\n\nFINDINGS: Complete tear of the anterior cruciate ligament (ACL) with abnormal fiber orientation and increased signal. Intact posterior cruciate ligament (PCL), medial collateral ligament (MCL), and lateral collateral ligament (LCL). Horizontal tear of the posterior horn of the medial meniscus. Small joint effusion. Bone marrow edema in the lateral femoral condyle and lateral tibial plateau consistent with bone contusion.\n\nIMPRESSION:\n1. Complete ACL tear.\n2. Horizontal tear posterior horn medial meniscus.\n3. Bone contusions lateral femoral condyle and lateral tibial plateau.\n4. Small joint effusion.",
  "sections": {
    "technique": "MRI right knee without contrast. Multiplanar, multisequence imaging including T1, T2, PD fat-saturated sequences.",
    "findings": "Complete tear of the anterior cruciate ligament (ACL) with abnormal fiber orientation and increased signal. Intact posterior cruciate ligament (PCL), medial collateral ligament (MCL), and lateral collateral ligament (LCL). Horizontal tear of the posterior horn of the medial meniscus. Small joint effusion. Bone marrow edema in the lateral femoral condyle and lateral tibial plateau consistent with bone contusion.",
    "impression": "1. Complete ACL tear.\n2. Horizontal tear posterior horn medial meniscus.\n3. Bone contusions lateral femoral condyle and lateral tibial plateau.\n4. Small joint effusion."
  },
  "exam_type": "MRI Right Knee",
  "modality": "MR",
  "signed_at": "2026-04-30T16:20:00Z"
}
```

**Response:**
```json
{
  "cpt_suggestions": [
    {
      "code": "73721",
      "description": "MRI Lower extremity without contrast",
      "confidence": 0.94,
      "rationale": "MRI right knee without contrast with multiplanar multisequence imaging matches CPT 73721",
      "section_source": "TECHNIQUE"
    },
    {
      "code": "73722",
      "description": "MRI Lower extremity with contrast",
      "confidence": 0.11,
      "rationale": "Low confidence - report explicitly states without contrast",
      "section_source": "TECHNIQUE"
    }
  ],
  "icd10_suggestions": [
    {
      "code": "S83.511A",
      "description": "Sprain of anterior cruciate ligament of right knee, initial encounter",
      "confidence": 0.96,
      "rationale": "Complete tear of ACL explicitly documented as primary finding",
      "section_source": "IMPRESSION"
    },
    {
      "code": "S83.241A",
      "description": "Other tear of medial meniscus, current injury, right knee, initial encounter",
      "confidence": 0.93,
      "rationale": "Horizontal tear posterior horn medial meniscus documented",
      "section_source": "IMPRESSION"
    },
    {
      "code": "S89.001A",
      "description": "Unspecified physeal fracture of upper end of right tibia, initial encounter for closed fracture",
      "confidence": 0.78,
      "rationale": "Bone contusion lateral tibial plateau - physeal injury code may apply",
      "section_source": "FINDINGS"
    },
    {
      "code": "M25.461",
      "description": "Effusion, right knee",
      "confidence": 0.91,
      "rationale": "Small joint effusion explicitly documented",
      "section_source": "FINDINGS"
    },
    {
      "code": "S83.90XA",
      "description": "Sprain of unspecified site of unspecified knee, initial encounter",
      "confidence": 0.35,
      "rationale": "Low confidence - more specific codes available for documented injuries",
      "section_source": "IMPRESSION"
    }
  ],
  "processing_time_ms": 2980,
  "model_version": "biobert-radiology-v2.1",
  "requires_manual_review": false
}
```

---

---

## Health & System

**Total Endpoints:** 2

### 1.1 Appropriateness Scoring API (Port 5000)

#### Overview
- **Endpoint**: `POST /ai/appropriateness/score`
- **Purpose**: Validate order appropriateness using ACR Select-style criteria
- **Technology**: FastAPI + PostgreSQL + Redis (caching)
- **Model**: Rule-based engine with 500+ ACR Appropriateness Criteria

#### Algorithm
1. Extract exam type and clinical indication from order
2. Perform keyword matching against clinical guidelines database (500+ criteria)
3. Score exam appropriateness on 1-9 scale:
   - **7-9**: Usually Appropriate (Green) - Proceed with order
   - **4-6**: May Be Appropriate (Yellow) - Consider alternatives
   - **1-3**: Usually Not Appropriate (Red) - Suggest alternatives
4. Suggest alternative exams if score < 7
5. Cache results by (exam_type, indication) for 24 hours

#### Performance Requirements
- **Response Time**: <3 seconds (end-to-end)
- **Cache Hit**: <50ms (80% hit rate expected)
- **Timeout**: 3 seconds (proceed without score if timeout)

#### Business Rules
- Score <7 requires override justification from ordering physician
- Cache results for 24 hours per unique (exam_type, clinical_indication) combination
- Response time must be <3 seconds to avoid order workflow delays
- Confidence scores below 0.7 should trigger manual review flag

#### Request Schema

```json
{
  "exam_type": "string (required)",
  "clinical_indication": "string (required)",
  "patient_age": "integer (required)",
  "patient_gender": "string (required, enum: M/F/O)",
  "ordering_physician_id": "UUID (optional)",
  "previous_exams": [
    {
      "exam_type": "string",
      "exam_date": "ISO 8601 timestamp",
      "findings": "string"
    }
  ]
}
```

**Field Specifications:**
- `exam_type` (string, required): Modality + body part (e.g., "MRI Brain without contrast", "CT Chest with contrast")
- `clinical_indication` (string, required): Free-text clinical indication (e.g., "Severe headache for 3 weeks")
- `patient_age` (integer, required): Patient age in years (0-150)
- `patient_gender` (string, required): Patient gender (M/F/O)
- `ordering_physician_id` (UUID, optional): Unique identifier for ordering physician
- `previous_exams` (array, optional): Array of previous exams for context

#### Response Schema

```json
{
  "score": "integer (1-9)",
  "category": "string (enum: Usually Appropriate/May Be Appropriate/Usually Not Appropriate)",
  "rationale": "string",
  "alternatives": [
    {
      "exam_type": "string",
      "score": "integer (1-9)",
      "rationale": "string"
    }
  ],
  "guideline_reference": "string (optional)",
  "confidence": "float (0.0-1.0)",
  "cached": "boolean",
  "response_time_ms": "integer"
}
```

**Field Specifications:**
- `score` (integer, required): Appropriateness score 1-9
- `category` (string, required): Category label based on score
- `rationale` (string, required): Human-readable explanation for the score
- `alternatives` (array, required): Alternative exams if score < 7, empty array otherwise
- `guideline_reference` (string, optional): ACR criteria ID reference
- `confidence` (float, required): Model confidence 0.0-1.0
- `cached` (boolean, required): Whether result was retrieved from cache
- `response_time_ms` (integer, required): Processing time in milliseconds

#### Example Request/Response: High Score (Usually Appropriate)

**Request:**
```json
{
  "exam_type": "MRI Brain without contrast",
  "clinical_indication": "Severe headache for 3 weeks",
  "patient_age": 45,
  "patient_gender": "M",
  "ordering_physician_id": "550e8400-e29b-41d4-a716-446655440000"
}
```

**Response:**
```json
{
  "score": 8,
  "category": "Usually Appropriate",
  "rationale": "MRI preferred for headache evaluation without trauma or acute symptoms",
  "alternatives": [],
  "guideline_reference": "ACR-2023-HEADACHE-001",
  "confidence": 0.95,
  "cached": false,
  "response_time_ms": 2450
}
```

#### Example Request/Response: Borderline Score (May Be Appropriate)

**Request:**
```json
{
  "exam_type": "CT Abdomen with contrast",
  "clinical_indication": "Chronic abdominal pain",
  "patient_age": 32,
  "patient_gender": "F",
  "ordering_physician_id": "660e8400-e29b-41d4-a716-446655440000",
  "previous_exams": [
    {
      "exam_type": "Ultrasound Abdomen",
      "exam_date": "2026-04-15T10:30:00Z",
      "findings": "No acute findings"
    }
  ]
}
```

**Response:**
```json
{
  "score": 6,
  "category": "May Be Appropriate",
  "rationale": "CT may be appropriate for chronic pain evaluation after negative ultrasound. Consider MRI for better soft tissue evaluation without radiation exposure.",
  "alternatives": [
    {
      "exam_type": "MRI Abdomen without and with contrast",
      "score": 7,
      "rationale": "Better soft tissue characterization, no radiation exposure"
    }
  ],
  "guideline_reference": "ACR-2023-ABDOMEN-PAIN-005",
  "confidence": 0.88,
  "cached": false,
  "response_time_ms": 2680
}
```

#### Example Request/Response: Low Score (Usually Not Appropriate)

**Request:**
```json
{
  "exam_type": "MRI Brain without contrast",
  "clinical_indication": "Head trauma 1 hour ago, loss of consciousness",
  "patient_age": 28,
  "patient_gender": "M",
  "ordering_physician_id": "770e8400-e29b-41d4-a716-446655440000"
}
```

**Response:**
```json
{
  "score": 3,
  "category": "Usually Not Appropriate",
  "rationale": "CT Brain is more appropriate for acute trauma evaluation",
  "alternatives": [
    {
      "exam_type": "CT Brain without contrast",
      "score": 9,
      "rationale": "Preferred for acute trauma with suspected hemorrhage. Fast acquisition, excellent bone and acute blood detection."
    },
    {
      "exam_type": "X-Ray Skull",
      "score": 4,
      "rationale": "May be appropriate for skull fracture screening only"
    }
  ],
  "guideline_reference": "ACR-2023-HEAD-TRAUMA-001",
  "confidence": 0.92,
  "cached": false,
  "response_time_ms": 2780
}
```

---

---

### 1.2 Triage Priority Scoring API (Port 5001)

#### Overview
- **Endpoint**: `POST /ai/triage/score`
- **Purpose**: Prioritize radiologist worklist using keyword analysis and computer vision
- **Technology**: FastAPI + PyTorch + Redis (caching)
- **Model**: Hybrid (Keyword Detection + Computer Vision for intracranial hemorrhage)

#### Algorithm

**Phase 1: Keyword Detection (<1 second)**
- Extract clinical indication keywords: "stroke", "trauma", "hemorrhage", "PE", "critical"
- Assign initial priority based on keyword matching:
  - Critical keywords (stroke, trauma, hemorrhage) → **P5**
  - Urgent keywords (acute, severe, sudden onset) → **P4**
  - Semi-urgent keywords (persistent, worsening) → **P3**
  - Normal → **P2**
  - Routine → **P1**

**Phase 2: Computer Vision Analysis (<2 seconds, optional)**
- Fetch first 10 DICOM instances from Orthanc via REST API
- Run intracranial hemorrhage (ICH) detector model (PyTorch)
- If ICH detected (confidence >0.7) → Escalate to **P5**

**Phase 3: Final Priority Assignment**
- Combine keyword and computer vision scores
- Return priority (P5-P1) and rationale

#### Performance Requirements
- **Response Time**: <3 seconds total (keyword + CV analysis)
- **Timeout**: 3 seconds (default to P3 if timeout)

#### Priority Scale
- **P5 (Critical)**: Stroke, trauma keywords OR ICH detected → Red badge 🔴 - Immediate radiologist notification
- **P4 (Urgent)**: Acute symptoms, PE keywords → Orange badge 🟠 - Read within 1 hour
- **P3 (Semi-Urgent)**: Severe symptoms → Yellow badge 🟡 - Read within 4 hours
- **P2 (Routine)**: Standard exams → Green badge 🟢 - Read within 24 hours
- **P1 (Low)**: Follow-up, screening → White badge ⚪ - Read within 48 hours

#### Business Rules
- P5 Critical triggers immediate notification to on-call radiologist
- Keyword weights: trauma (0.9), stroke (0.95), emergency (0.8), hemorrhage (0.95), PE (0.90)
- Response time must be <3 seconds
- Computer vision analysis optional (skip if DICOM images not available)
- Confidence threshold 0.7 for ICH detection to trigger escalation

#### Request Schema

```json
{
  "exam_id": "UUID (required)",
  "clinical_indication": "string (required)",
  "exam_urgency": "string (optional, enum: STAT/URGENT/ROUTINE)",
  "modality": "string (required, enum: MRI/CT/XRAY/US/NM/PET)",
  "patient_age": "integer (required)",
  "ordering_physician_specialty": "string (optional)",
  "study_instance_uid": "string (optional)"
}
```

**Field Specifications:**
- `exam_id` (UUID, required): Unique exam identifier
- `clinical_indication` (string, required): Free-text clinical indication
- `exam_urgency` (string, optional): Ordering urgency (STAT/URGENT/ROUTINE)
- `modality` (string, required): Imaging modality (MRI/CT/XRAY/US/NM/PET)
- `patient_age` (integer, required): Patient age in years
- `ordering_physician_specialty` (string, optional): Ordering physician's specialty
- `study_instance_uid` (string, optional): DICOM Study Instance UID for image analysis

#### Response Schema

```json
{
  "priority": "integer (1-5)",
  "priority_label": "string (enum: CRITICAL/URGENT/SEMI_URGENT/ROUTINE/LOW)",
  "rationale": "string",
  "detected_conditions": [
    {
      "condition_name": "string",
      "confidence": "float (0.0-1.0)",
      "keywords_matched": ["string"]
    }
  ],
  "keyword_score": {
    "matched_keywords": ["string"],
    "initial_priority": "string"
  },
  "cv_score": {
    "ich_detected": "boolean",
    "ich_confidence": "float (0.0-1.0)",
    "escalated": "boolean",
    "affected_regions": ["string"]
  },
  "confidence": "float (0.0-1.0)",
  "processing_time_ms": "integer",
  "should_notify_radiologist": "boolean"
}
```

**Field Specifications:**
- `priority` (integer, required): Priority level 1-5 (P1-P5)
- `priority_label` (string, required): Human-readable priority label
- `rationale` (string, required): Explanation for priority assignment
- `detected_conditions` (array, required): Conditions detected from keywords/imaging
- `keyword_score` (object, required): Keyword analysis results
- `cv_score` (object, optional): Computer vision analysis results (null if not performed)
- `confidence` (float, required): Overall confidence 0.0-1.0
- `processing_time_ms` (integer, required): Processing time in milliseconds
- `should_notify_radiologist` (boolean, required): Whether to send immediate notification

#### Example Request/Response: P5 Critical (ICH Detected)

**Request:**
```json
{
  "exam_id": "550e8400-e29b-41d4-a716-446655440000",
  "clinical_indication": "Patient with severe headache, fell 2 hours ago",
  "exam_urgency": "STAT",
  "modality": "CT",
  "patient_age": 67,
  "ordering_physician_specialty": "Emergency Medicine",
  "study_instance_uid": "1.2.840.113619.2.55.3.12345.20260430.140530.1"
}
```

**Response:**
```json
{
  "priority": 5,
  "priority_label": "CRITICAL",
  "rationale": "Intracranial hemorrhage detected on image analysis (confidence: 0.89). Patient with trauma history requires immediate radiologist review.",
  "detected_conditions": [
    {
      "condition_name": "Intracranial Hemorrhage",
      "confidence": 0.89,
      "keywords_matched": ["fell", "trauma"]
    },
    {
      "condition_name": "Head Trauma",
      "confidence": 0.92,
      "keywords_matched": ["fell", "headache"]
    }
  ],
  "keyword_score": {
    "matched_keywords": ["severe", "headache", "fell"],
    "initial_priority": "P3"
  },
  "cv_score": {
    "ich_detected": true,
    "ich_confidence": 0.89,
    "escalated": true,
    "affected_regions": ["left temporal lobe"]
  },
  "confidence": 0.91,
  "processing_time_ms": 2650,
  "should_notify_radiologist": true
}
```

#### Example Request/Response: P4 Urgent (Stroke Keywords)

**Request:**
```json
{
  "exam_id": "660e8400-e29b-41d4-a716-446655440000",
  "clinical_indication": "Acute onset right sided weakness and slurred speech 30 minutes ago",
  "exam_urgency": "STAT",
  "modality": "MRI",
  "patient_age": 72,
  "ordering_physician_specialty": "Neurology",
  "study_instance_uid": "1.2.840.113619.2.55.3.12345.20260430.141530.2"
}
```

**Response:**
```json
{
  "priority": 5,
  "priority_label": "CRITICAL",
  "rationale": "Stroke keywords detected (acute onset, weakness, slurred speech). Potential stroke requires immediate evaluation for treatment window.",
  "detected_conditions": [
    {
      "condition_name": "Acute Stroke",
      "confidence": 0.95,
      "keywords_matched": ["acute onset", "weakness", "slurred speech"]
    }
  ],
  "keyword_score": {
    "matched_keywords": ["acute", "onset", "weakness", "slurred speech"],
    "initial_priority": "P5"
  },
  "cv_score": null,
  "confidence": 0.95,
  "processing_time_ms": 890,
  "should_notify_radiologist": true
}
```

#### Example Request/Response: P3 Semi-Urgent

**Request:**
```json
{
  "exam_id": "770e8400-e29b-41d4-a716-446655440000",
  "clinical_indication": "Severe persistent abdominal pain for 2 days",
  "exam_urgency": "URGENT",
  "modality": "CT",
  "patient_age": 45,
  "ordering_physician_specialty": "Internal Medicine"
}
```

**Response:**
```json
{
  "priority": 3,
  "priority_label": "SEMI_URGENT",
  "rationale": "Severe persistent symptoms warrant expedited review within 4 hours.",
  "detected_conditions": [
    {
      "condition_name": "Acute Abdomen",
      "confidence": 0.72,
      "keywords_matched": ["severe", "persistent", "abdominal pain"]
    }
  ],
  "keyword_score": {
    "matched_keywords": ["severe", "persistent", "pain"],
    "initial_priority": "P3"
  },
  "cv_score": null,
  "confidence": 0.72,
  "processing_time_ms": 650,
  "should_notify_radiologist": false
}
```

#### Example Request/Response: P2 Routine

**Request:**
```json
{
  "exam_id": "880e8400-e29b-41d4-a716-446655440000",
  "clinical_indication": "Follow-up chest x-ray for pneumonia treatment",
  "exam_urgency": "ROUTINE",
  "modality": "XRAY",
  "patient_age": 38,
  "ordering_physician_specialty": "Family Medicine"
}
```

**Response:**
```json
{
  "priority": 2,
  "priority_label": "ROUTINE",
  "rationale": "Routine follow-up examination. Standard 24-hour turnaround appropriate.",
  "detected_conditions": [
    {
      "condition_name": "Follow-up Study",
      "confidence": 0.88,
      "keywords_matched": ["follow-up"]
    }
  ],
  "keyword_score": {
    "matched_keywords": ["follow-up"],
    "initial_priority": "P2"
  },
  "cv_score": null,
  "confidence": 0.88,
  "processing_time_ms": 420,
  "should_notify_radiologist": false
}
```

#### Example Request/Response: P1 Low Priority

**Request:**
```json
{
  "exam_id": "990e8400-e29b-41d4-a716-446655440000",
  "clinical_indication": "Screening mammogram, annual wellness visit",
  "exam_urgency": "ROUTINE",
  "modality": "MG",
  "patient_age": 52,
  "ordering_physician_specialty": "Primary Care"
}
```

**Response:**
```json
{
  "priority": 1,
  "priority_label": "LOW",
  "rationale": "Routine screening examination with no urgent clinical indication. Standard 48-hour turnaround appropriate.",
  "detected_conditions": [
    {
      "condition_name": "Screening Study",
      "confidence": 0.92,
      "keywords_matched": ["screening", "annual"]
    }
  ],
  "keyword_score": {
    "matched_keywords": ["screening", "annual"],
    "initial_priority": "P1"
  },
  "cv_score": null,
  "confidence": 0.92,
  "processing_time_ms": 380,
  "should_notify_radiologist": false
}
```

---

---

# WebSocket Event Types and Notification Requirements
## Extracted from docs/system_design.md

**Document:** docs/system_design.md (2,203 lines)  
**Extraction Date:** 2026-05-05  
**Status:** PARTIAL - Document contains limited WebSocket/notification specifications

---

## Executive Summary

The system_design.md document mentions WebSocket technology in several places but **does NOT contain detailed specifications** for:
- Specific event type names or payload schemas
- Toast notification specifications (positioning, duration, styling)
- Notification center/bell icon specifications
- Frontend integration patterns with code examples
- Connection management details (reconnection strategy, heartbeat intervals)

The document provides **high-level references** to WebSocket usage but defers implementation details to later phases.

---

## 1. WebSocket Event Types

### 1.1 Referenced Use Cases

The document mentions WebSocket in the following contexts but does NOT provide event schemas:

#### Voice Dictation (AWS Transcribe Medical Integration)
- **Location:** Section 4.6 (Reporting Service), Lines 582, 587, 601-602, 1074-1077
- **Technology:** FastAPI + PostgreSQL + **WebSocket**
- **Use Case:** Voice audio streams from radiologist browser via WebSocket
- **Description:** 
  - Portal opens WebSocket connection to Reporting Service
  - Reporting Service forwards audio stream to AWS Transcribe Medical
  - Transcription appears in real-time with partial results (every ~500ms)

**Extracted Text:**
```
Port: 5005
Technology: FastAPI + PostgreSQL + WebSocket
Responsibility: AI-prioritized worklist, DICOM viewer integration, voice-to-text dictation, 
                report creation/signing, HL7 ORU generation

Inputs:
- Voice audio streams from radiologist browser (via WebSocket)

Outputs:
- AI-prioritized worklist (real-time WebSocket updates)

Workflow:
3. Starts voice dictation via WebSocket connection to AWS Transcribe Medical
4. Transcription appears in real-time (partial results every ~500ms)

User Journey (Report Creation):
9. Portal opens WebSocket connection to Reporting Service
10. Reporting Service forwards audio stream to AWS Transcribe Medical
11. Radiologist speaks report: "MRI of the brain without contrast. TECHNIQUE: Multiplanar T1, 
    T2, and FLAIR sequences. FINDINGS: No acute intracranial hemorrhage..."
12. Transcription appears in real-time with partial results (every ~500ms)
```

#### Worklist Updates
- **Location:** Lines 592, 1026-1027
- **Use Case:** Real-time worklist updates broadcast to all radiologists
- **Description:** When a new exam is added to the worklist, the Reporting Service broadcasts updates via WebSocket

**Extracted Text:**
```
Outputs:
- AI-prioritized worklist (real-time WebSocket updates)

User Journey (Exam Performance):
20. Reporting Service broadcasts worklist update via WebSocket
21. All online radiologists see new exam appear in worklist in real-time
```

### 1.2 Event Names (Inferred - NOT Explicitly Defined)

Based on the user journeys and service descriptions, the following events are IMPLIED but NOT documented with schemas:
- **Exam completion** → Triggers worklist update broadcast
- **Voice transcription partial results** → Real-time transcription updates
- **Voice transcription final result** → Complete transcript delivery

**NOTE:** The document does NOT provide:
- Explicit event type names (e.g., "order_placed", "exam_ready", "report_signed")
- Event payload schemas with field definitions
- Event routing/subscription patterns
- Connection management specifications

---

## 2. Notification Requirements

### 2.1 Real-Time Updates

**Location:** Lines 28, 79, 182, 219, 240, 255, 1026-1027

The document mentions "real-time" in several contexts:

**External Integrations:**
```
External API Integrations (Section 2.2.3):
- Insurance Eligibility: Real-time insurance verification (HL7 270/271 over HTTPS)
- Voice-to-Text: AWS Transcribe Medical (WebSocket Streaming)
```

**Architecture:**
```
Technology Stack (Section 3.2.1):
- Cache: Redis 7.2+ - In-memory key-value store for sessions, API response caching, 
  pub/sub for real-time updates

- Task Queue: Celery + RabbitMQ 5.3+ / 3.12+ - Asynchronous task processing 
  (AI triage, email notifications, report generation)
```

**Audit Logging:**
```
Audit Logging Requirements (Section 2.4.2):
- Alerting: Real-time alerts for failed logins (>3 attempts), after-hours access, 
  VIP record access
```

**Data Flow:**
```
Cache Layer (Section 6.3.2):
Purpose: Session storage, API response caching, pub/sub for real-time updates

Use Cases:
- Pub/Sub: Worklist updates broadcast to all radiologists
```

### 2.2 Toast Notifications

**Status:** NOT SPECIFIED in the document

The document does NOT contain specifications for:
- Toast notification positioning
- Duration settings
- Styling or themes
- Priority levels (info, warning, error, success)

### 2.3 Notification Center / Bell Icon

**Status:** NOT SPECIFIED in the document

The document does NOT contain specifications for:
- Notification center UI
- Bell icon with unread count
- Notification history retention
- Mark as read functionality

### 2.4 Notification Types Referenced

**Location:** Section 1.3 (Line 79) - Explicitly marked as OUT OF SCOPE for MVP

```
Non-Goals (P1+ Features - Explicitly Excluded from MVP):
- Real-time critical findings notification system
```

**Email Notifications:**
```
Task Queue (Line 258):
- Celery + RabbitMQ: Asynchronous task processing (AI triage, email notifications, 
  report generation)

Appointment Scheduling Workflow (Line 981):
16. System sends appointment confirmation email to patient (if email provided)
```

### 2.5 Notification Delivery Guarantees

**Status:** NOT SPECIFIED in the document

The document does NOT specify:
- At-least-once delivery guarantees
- Exactly-once semantics
- Retry mechanisms for notifications
- Failure handling for notification delivery

---

## 3. WebSocket Connection Details

### 3.1 Connection Architecture

**Location:** Section 6.2.2 (Lines 1372-1384)

```
#### 6.2.2 Asynchronous Data Flow (WebSocket)

Client (Portal) ⟷ WebSocket ⟷ Reporting Service ⟷ AWS Transcribe Medical
                                     ↓
                                Real-time updates
                                Broadcast to all clients

Characteristics:
- Bidirectional: Client and server push messages
- Latency: <500ms for real-time updates
- Use Cases: Voice dictation, worklist updates, live transcription
```

### 3.2 Connection URL/Endpoint

**Status:** NOT SPECIFIED in the document

The document does NOT provide:
- WebSocket connection URLs (e.g., ws://localhost:5005/ws)
- Endpoint paths for different WebSocket services
- Port numbers for WebSocket connections (only HTTP ports are specified)

### 3.3 Authentication Mechanism

**Status:** PARTIALLY SPECIFIED

**General Authentication (Section 4.1):**
```
Authentication & Authorization Service:
Port: 5010
Technology: FastAPI + PostgreSQL + Redis

Outputs:
- Access tokens (JWT, 1-hour expiry, RS256 signed)
- Refresh tokens (7-day expiry)
- User profile with role and permissions

Session Management: 
- 15-minute inactivity timeout
- 8-hour maximum session duration
```

**NOTE:** The document does NOT explicitly specify how JWT tokens are used for WebSocket authentication (e.g., token in query string, header, or initial handshake message).

### 3.4 Heartbeat/Ping-Pong Intervals

**Status:** NOT SPECIFIED in the document

The document does NOT provide:
- Heartbeat/keepalive intervals
- Ping-pong mechanisms
- Connection timeout settings

### 3.5 Reconnection Strategy

**Status:** NOT SPECIFIED in the document

The document does NOT provide:
- Reconnection backoff strategy (exponential, linear)
- Maximum retry attempts
- Reconnection delay intervals

**General Retry Logic (Line 1418):**
```
Integration Data Flow (HL7/DICOM):
Characteristics:
- Retry Logic: Exponential backoff for transient failures
```

This retry logic is mentioned for HL7/DICOM integrations but NOT for WebSocket connections.

---

## 4. Frontend Integration Patterns

### 4.1 Technology Stack

**Location:** Section 3.2.2 (Lines 260-269)

```
Frontend Technologies:

Component          | Technology        | Version | Justification
-------------------|-------------------|---------|--------------------------------------------------
Framework          | React             | 18+     | Component-based, large ecosystem, TypeScript support
Language           | TypeScript        | 5.4+    | Type safety, improved developer experience
Build Tool         | Vite              | 5.2+    | Fast HMR, optimized production builds
State Management   | Zustand           | 4.5+    | Lightweight, simple API, TypeScript-first
UI Components      | Tailwind CSS +    | -       | Utility-first CSS, accessible components
                   | shadcn/ui         |         |
DICOM Viewer       | Osimis Web Viewer | (Orthanc)| Integrated with Orthanc
```

### 4.2 State Management

**Referenced Technology:** Zustand 4.5+

**Description (Line 267):**
```
State Management: Zustand 4.5+ - Lightweight, simple API, TypeScript-first, no boilerplate
```

**NOTE:** The document does NOT provide:
- Code examples for managing WebSocket state in Zustand
- How to handle real-time data updates in state
- Patterns for optimistic updates vs server-driven updates

### 4.3 React Integration Patterns

**Status:** NOT SPECIFIED in the document

The document does NOT provide:
- How to subscribe to specific event types in React components
- Custom hooks for WebSocket connections
- Component lifecycle management for WebSocket connections
- Error handling patterns for connection failures
- Code examples or pseudocode

### 4.4 Error Handling

**General Error Handling (Section 5.4, Lines 1113-1119):**

```
Error Paths (Report Creation Journey):
- Voice-to-text timeout → Save partial transcript, allow manual typing
- NLP service failure → Allow manual code entry
- Invalid signature credentials → Show error, allow retry
- HL7 transmission failure → Queue message for retry, flag report for manual transmission
- Duplicate signature attempt → Prevent re-signing, show already signed status
```

**NOTE:** These are general error handling patterns but NOT specific to WebSocket connection failures.

---

## 5. Redis Pub/Sub for Real-Time Updates

**Location:** Lines 255, 1447-1452

```
Technology Stack - Cache (Section 3.2.1):
Cache: Redis 7.2+ - In-memory key-value store for sessions, API response caching, 
       pub/sub for real-time updates

Cache Layer (Section 6.3.2):
Purpose: Session storage, API response caching, pub/sub for real-time updates

Use Cases:
- Session Storage: JWT token blacklist, active sessions
- API Caching: Appropriateness check results (24-hour TTL)
- Pub/Sub: Worklist updates broadcast to all radiologists

Configuration:
- Version: Redis 7.2+
- Deployment:
  - Development: Docker container (port 4379)
  - Staging/Production: ElastiCache Redis cluster (cache.r6g.large)
- Persistence: RDB snapshots every 15 minutes
- Eviction Policy: LRU (Least Recently Used)
```

**NOTE:** The document mentions Redis pub/sub for worklist updates but does NOT provide:
- Pub/Sub channel naming conventions
- Message format/schema for published events
- How WebSocket servers subscribe to Redis channels
- How WebSocket clients receive Redis pub/sub messages

---

## 6. Event-Driven Architecture (Message Queue)

**Location:** Section 6.2.3 (Lines 1386-1398)

```
#### 6.2.3 Event-Driven Data Flow (Message Queue)

Reporting Service → RabbitMQ → Billing Service
                              → Email Service
                              → Analytics Service

Characteristics:
- Decoupled: Publisher doesn't wait for consumers
- Eventual Consistency: Data synced asynchronously
- Use Cases: Report signed event, invoice created event
```

**NOTE:** This describes RabbitMQ-based async messaging, NOT WebSocket real-time events. The document does NOT specify:
- How RabbitMQ events relate to WebSocket events
- If WebSocket clients can subscribe to message queue events
- Event schemas for "report signed" or "invoice created"

---

## 7. Performance Requirements

**Location:** Section 2.3 (Lines 188-200)

```
Performance Requirements:

Metric                      | Target       | Measurement
----------------------------|--------------|------------------------------------------
Page Load Time              | <2 seconds   | 95th percentile for dashboard views
API Response Time           | <500ms       | 95th percentile for CRUD operations
AI Appropriateness Check    | <3 seconds   | End-to-end (cache hit <50ms)
AI Triage Scoring           | <3 seconds   | Keyword detection + computer vision
DICOM Image Transmission    | ~15 minutes  | 200 image study (10 min exam + 5 min transfer)
Report Creation Workflow    | ~8 minutes   | 5 min dictation + 3 min review/sign
System Uptime               | 99.9%        | Monthly availability SLA
Concurrent Users            | 100          | Peak load during business hours
Database Query Performance  | <100ms       | Complex joins for worklist queries
```

**WebSocket-Specific Performance (Line 1383):**
```
Asynchronous Data Flow (WebSocket):
- Latency: <500ms for real-time updates
```

---

## 8. Production Deployment

**Location:** Section 7.1.3 (Lines 1602, 1612)

```
Production Environment - EKS Kubernetes Cluster:

Reporting Service Pods (10 replicas)  # High load - most WebSocket connections

ElastiCache Redis Cluster (cache.r6g.xlarge, Multi-AZ)
```

**NOTE:** The Reporting Service has 10 replicas in production, suggesting it handles significant WebSocket load for voice dictation and worklist updates.

---

## 9. Missing Specifications

The following details are **NOT SPECIFIED** in the document and would need to be defined in implementation specifications:

### 9.1 WebSocket Event Types
- [ ] Event type enumeration (e.g., WORKLIST_UPDATED, EXAM_COMPLETED, TRANSCRIPTION_PARTIAL)
- [ ] Event payload schemas with all fields and types
- [ ] Event versioning strategy
- [ ] Event routing/subscription patterns (topics, channels, rooms)

### 9.2 Connection Management
- [ ] WebSocket endpoint URLs and paths
- [ ] Connection authentication flow with JWT
- [ ] Heartbeat/keepalive configuration
- [ ] Reconnection strategy (backoff algorithm, max retries)
- [ ] Connection timeout settings
- [ ] Session management for WebSocket connections

### 9.3 Notification UI Specifications
- [ ] Toast notification component specifications
  - Positioning (top-right, bottom-right, etc.)
  - Duration (auto-dismiss timing)
  - Styling (themes, colors, icons)
  - Priority levels (info, success, warning, error, critical)
  - Animation effects (slide-in, fade-in)
- [ ] Notification center/bell icon
  - Unread count badge
  - History retention policy
  - Mark as read/unread functionality
  - Notification grouping/categorization
  - Filter and search capabilities

### 9.4 Notification Delivery
- [ ] Delivery guarantees (at-least-once, exactly-once)
- [ ] Acknowledgment mechanisms
- [ ] Retry policies for failed deliveries
- [ ] Fallback mechanisms (SMS, email if WebSocket unavailable)
- [ ] Notification persistence (database storage)

### 9.5 Frontend Integration
- [ ] React custom hooks for WebSocket connections
- [ ] TypeScript interfaces for event types
- [ ] Zustand store patterns for real-time data
- [ ] Error handling and fallback UI patterns
- [ ] Loading states and connection status indicators
- [ ] Code examples and best practices

### 9.6 Security
- [ ] WebSocket-specific CORS configuration
- [ ] Rate limiting for WebSocket connections
- [ ] Message validation and sanitization
- [ ] Authorization for event subscriptions (role-based)
- [ ] Audit logging for WebSocket events

### 9.7 Monitoring & Observability
- [ ] WebSocket connection metrics (active connections, connection duration)
- [ ] Event delivery metrics (sent, received, failed)
- [ ] Latency monitoring for real-time updates
- [ ] Error rate tracking
- [ ] Dashboard for WebSocket health

---

## 10. Recommendations

Based on this extraction, the following work is needed before implementation:

1. **Create detailed WebSocket API specification document** with:
   - Event type definitions and schemas
   - Connection lifecycle documentation
   - Authentication flow diagrams

2. **Define notification system specification** with:
   - UI/UX mockups for toast notifications
   - Notification center design
   - User preference settings

3. **Develop frontend integration guide** with:
   - React component examples
   - Custom hooks for WebSocket
   - State management patterns
   - Error handling examples

4. **Establish monitoring and alerting** for:
   - WebSocket connection health
   - Event delivery performance
   - System scalability metrics

---

## Conclusion

The docs/system_design.md document provides **high-level architectural context** for WebSocket usage in the Enterprise Radiology Information System but **lacks detailed implementation specifications** for:
- Event schemas and types
- Notification UI components
- Frontend integration patterns
- Connection management details

These specifications should be created in separate technical design documents before implementation begins.

---

**End of Extraction**
# Backend Validation Results Extract
## From: docs/skeleton_validation_report.md

## Executive Summary
✅ **VALIDATION PASSED** - Backend skeleton is production-ready for happy paths implementation

**Validation Date**: 2026-05-05
**Validator**: Myra (Backend QA Engineer)
**Backend Type**: Traditional REST API (Spring Boot)
**Server Port**: 4100

## Critical Acceptance Criteria - ALL MET
- ✅ All infrastructure services operational
- ✅ Maven build passes with zero errors
- ✅ Server starts successfully on port 4100
- ✅ All 12 database tables exist
- ✅ Health endpoint returns 200
- ✅ All 8 API controllers respond (no 404s)
- ✅ DICOM mock service operational

## Infrastructure Services Status

| Service | Container Name | Status | Ports | Health Check |
|---------|---------------|--------|-------|--------------|
| PostgreSQL | ris-postgres | Up | 4532:5432 | ✅ Healthy |
| Redis | ris-redis | Up | 6379:6379 | ✅ Healthy |
| HL7 Mock | ris-hl7-mock | Up | 4533:1080 | ⚠️ Unhealthy (not configured yet) |
| DICOM Mock | ris-dicom-mock | Up | 4534:8042, 11112:4242 | ✅ Operational |
| AI Mock | ris-ai-mock | Up | 4535:1080 | ⚠️ Unhealthy (not configured yet) |
| PACS Mock | ris-pacs-mock | Up | 4536:1080 | ⚠️ Unhealthy (not configured yet) |

**Note**: HL7/AI/PACS mock services returning 404 is acceptable for skeleton phase. Containers are running and ports are accessible.

## Database Schema (12 Tables Created via Liquibase)

**Connection Details**:
- Database: `ris_db`
- User: `ris_user`
- Host: `localhost:4532`
- Connection Pool: HikariCP (10 connections)

**Tables Created**:
1. ✅ `users` - User accounts and authentication
2. ✅ `audit_log` - PHI access tracking
3. ✅ `patient` - Patient demographics (PHI)
4. ✅ `insurance` - Insurance policies
5. ✅ `orders` - Radiology orders
6. ✅ `appointment` - Scheduled appointments
7. ✅ `exam` - DICOM exam metadata
8. ✅ `report` - Radiology reports
9. ✅ `invoice` - Billing invoices
10. ✅ `invoice_line_item` - Invoice details
11. ✅ `cpt_code` - CPT billing codes
12. ✅ `icd10_code` - ICD-10 diagnosis codes

## Backend API Endpoints - All Validated (9 Endpoints)

**Health Endpoint**: `/health`
- Status: 200 OK
- Response: `{"status": "UP", "checks": {"database": {"status": "UP", "responseTime": "2ms"}, "redis": {"status": "DOWN", "error": "Connection refused"}}}`
- Note: Redis DOWN is acceptable for skeleton phase

**API Controllers** (All returning 200 with stub data):

### 1. Authentication (`/api/v1/auth/*`)
- **GET** `/api/v1/auth/me` - Returns mock user data
- Response: `{userId, email, firstName, lastName, role, licenseNumber, mfaEnabled, isActive}`
- Sample: `john.doe@hospital.com`, role: `RADIOLOGIST`

### 2. User Management (`/api/v1/users`)
- **GET** `/api/v1/users` - Returns paginated user list
- Response: `{total: 10, page: 0, size: 10, users: [...]}`

### 3. Patient Management (`/api/v1/patients/*`)
- **GET** `/api/v1/patients/search` - Returns stub patients
- Response: Array of 5 stub patients with MRN

### 4. Order Management (`/api/v1/orders`)
- **GET** `/api/v1/orders` - Returns paginated orders
- Response: `{total: 20, page: 0, size: 10, orders: [{orderId, accessionNumber, patientId, examType, status, referringPhysician, createdAt}]}`
- Sample: `ACC-2026-001`, examType: `CT Chest with Contrast`, status: `PENDING`

### 5. Scheduling (`/api/v1/appointments/*`)
- **GET** `/api/v1/appointments/slots` - Returns available slots
- Response: Array of 5 available CT slots for 2026-05-10

### 6. Exam/Technologist (`/api/v1/exams/*`)
- **GET** `/api/v1/exams/dicom/studies` - Returns DICOM study list
- Response: Array of 3 studies (CT/MRI) with 150-170 images each

### 7. Reporting/Radiologist (`/api/v1/reports/*`)
- **GET** `/api/v1/reports/worklist` - Returns radiologist worklist
- Response: Array of 15 reports with AI priority P1-P5

### 8. Billing (`/api/v1/billing/*`)
- **GET** `/api/v1/billing/analytics/turnaround-time` - Returns TAT metrics
- Response: `{startDate, endDate, averageTurnaroundHours: 18.5, p50TurnaroundHours: 16.0, p95TurnaroundHours: 24.0, p99TurnaroundHours: 36.0, totalReports: 450}`

## Build Verification
- **Maven Build**: SUCCESS
- **Total Time**: 32.779 s
- **Modules**: 6/6 compiled (ris-parent, ris-core, ris-entities, ris-repositories, ris-services, ris-controllers)
- **Errors**: 0
- **Warnings**: 0

## Server Startup
- **Tomcat Port**: 4100 (http)
- **Startup Time**: ~18 seconds
- **Spring Boot**: Started successfully
- **Liquibase Migrations**: 12/12 applied successfully
- **Spring Security**: Initialized
- **REST Controllers**: 8 registered

## Mock Service Details

### DICOM Mock (Orthanc) - ✅ OPERATIONAL
- **REST API Port**: 4534
- **DICOM Protocol Port**: 11112
- **Authentication**: username: `ris`, password: `ris_password`
- **API Version**: 30
- **DICOM AET**: ORTHANC
- **Database Version**: 6
- **Status**: Fully operational

### HL7/AI/PACS Mocks - ⚠️ NOT CONFIGURED (Acceptable)
- Containers running and ports accessible
- Will be configured during happy-path implementation phase
- No impact on backend skeleton validation

## Frontend-Relevant Information

### Backend URL
- **Base URL**: `http://localhost:4100`
- **API Prefix**: `/api/v1`

### Available Endpoints for Frontend Integration
All 8 API controller base paths are operational and return stub data:
1. `/api/v1/auth/*` - Authentication & current user
2. `/api/v1/users` - User management
3. `/api/v1/patients/*` - Patient search and details
4. `/api/v1/orders` - Order creation and tracking
5. `/api/v1/appointments/*` - Scheduling and slots
6. `/api/v1/exams/*` - DICOM studies and exam data
7. `/api/v1/reports/*` - Worklist and report management
8. `/api/v1/billing/*` - Billing and analytics

### CORS Configuration
- Frontend will need CORS configured for port 4200
- Backend security configuration ready for CORS setup

### Authentication
- JWT tokens (RS256, 1-hour expiry)
- MFA support (not yet configured)
- Session management ready

### Database Schema Reference
Frontend should be aware of these entity relationships:
- **Patient** → Insurance (one-to-many)
- **Patient** → Orders (one-to-many)
- **Order** → Appointments (one-to-many)
- **Appointment** → Exam (one-to-one)
- **Exam** → Report (one-to-one)
- **Report** → Invoice (one-to-one)
- **Invoice** → InvoiceLineItems (one-to-many)
- **User** → AuditLog (one-to-many)

### PHI Access Audit
- AuditInterceptor configured and operational
- Logs all PHI endpoint access
- Tracks: user ID, resource type, IP address, timestamp

## Known Issues (Non-Blocking)

### Minor Issues
1. **MockServer Services Not Configured**: HL7/AI/PACS mocks need initialization files
   - Severity: Minor
   - Impact: None for skeleton phase
   - Resolution: Configure in happy-path phase

2. **Redis Connection Refused**: Redis not configured in application.yml
   - Severity: Minor
   - Impact: None (caching disabled)
   - Resolution: Configure Redis connection in happy-path phase

## Recommendations for Frontend Development

### High Priority
1. **Backend Must Be Running**: Frontend depends on backend being operational on port 4100
2. **CORS Configuration**: Backend needs CORS configured for frontend port 4200
3. **API Contract Validation**: Use OpenAPI spec from `/openapi.json` to generate TypeScript types
4. **JWT Token Handling**: Frontend must handle JWT tokens (1-hour expiry, refresh mechanism)
5. **Error Handling**: Backend returns standard error responses (400, 401, 403, 404, 500, 503)

### Medium Priority
6. **HIPAA Compliance**: Frontend must implement 15-minute session timeout
7. **Audit Logging**: All PHI access must be tracked (backend handles this via interceptor)
8. **Real-time Updates**: WebSocket/SSE integration for worklist updates and notifications

### Low Priority
9. **Performance**: Backend response times are acceptable (<2ms for database checks)
10. **Monitoring**: Health endpoint available at `/health` for status checks

## Conclusion
✅ Backend skeleton is **production-ready** for frontend integration. All critical API endpoints are operational and returning stub data. Frontend can begin development with confidence that backend infrastructure is stable.
# HIPAA Compliance Requirements Extract
## Consolidated from: docs/prd.md, docs/system_design.md, docs/api_specification.md

## Executive Summary
Enterprise RIS must maintain **highest standards of HIPAA compliance** for all PHI (Protected Health Information) handling across the entire radiology workflow.

## 1. Session Management & Authentication

### 1.1 Session Timeout (P0)
**From docs/prd.md and docs/system_design.md**:
- **15-minute inactivity timeout** (HIPAA requirement for unattended workstations)
- **Warning at 13 minutes**: Display modal warning with countdown timer
- **8-hour maximum session duration** (hard limit regardless of activity)
- **Auto-logout behavior**: Clear all tokens, redirect to login page
- **Session extension**: User can click "Stay Logged In" during warning period to extend session

**Frontend Implementation Requirements**:
```typescript
// Session timeout configuration
const SESSION_CONFIG = {
  idleTimeout: 15 * 60 * 1000,        // 15 minutes in milliseconds
  warningTime: 13 * 60 * 1000,        // 13 minutes - show warning modal
  maxSessionDuration: 8 * 60 * 60 * 1000,  // 8 hours
  checkInterval: 30 * 1000            // Check every 30 seconds
};

// Warning modal must include:
// - Countdown timer ("You will be logged out in 2:00")
// - "Stay Logged In" button (extends session)
// - "Log Out Now" button (immediate logout)
```

### 1.2 JWT Token Management (P0)
**From docs/system_design.md**:
- **Algorithm**: RS256 (RSA signature with SHA-256)
- **Token expiry**: 1 hour
- **Refresh token**: Required for session extension
- **Token storage**: 
  - ❌ NOT in localStorage (vulnerable to XSS)
  - ✅ HttpOnly secure cookies (preferred)
  - ✅ sessionStorage (acceptable alternative)
- **Token claims**: Must include user ID, role, license number, MFA status

**API Endpoints**:
- `POST /api/v1/auth/login` → Returns access token + refresh token
- `POST /api/v1/auth/refresh` → Exchanges refresh token for new access token
- `POST /api/v1/auth/logout` → Invalidates tokens server-side

### 1.3 Multi-Factor Authentication (P0)
**From docs/prd.md**:
- **REQ-SEC-017**: MFA required for all users accessing PHI
- **Methods**: TOTP (Time-based One-Time Password) via authenticator apps
- **Setup flow**: QR code generation, secret key backup, verification code test
- **Backup codes**: 10 single-use recovery codes generated at MFA setup

## 2. Encryption Requirements

### 2.1 Data in Transit (P0)
**From docs/prd.md - REQ-SEC-005 to REQ-SEC-008**:
- **TLS 1.3 preferred** (TLS 1.2 minimum acceptable)
- **HTTPS for all web applications** with valid SSL/TLS certificates
- **HL7 over TLS** for secure messaging
- **DICOM TLS** for secure image transfer
- **WebSocket over TLS** (wss://) for real-time notifications

**Frontend Implementation**:
```typescript
// All API calls must use HTTPS
const API_BASE_URL = process.env.VITE_API_URL || 'https://localhost:4100';

// WebSocket connection must use WSS
const WS_URL = process.env.VITE_WS_URL || 'wss://localhost:4100/ws';

// Enforce HTTPS in production
if (import.meta.env.PROD && window.location.protocol !== 'https:') {
  window.location.protocol = 'https:';
}
```

### 2.2 Data at Rest (P0)
**From docs/prd.md - REQ-SEC-002**:
- **Database encryption**: Transparent Data Encryption (TDE) for PostgreSQL
- **Field-level encryption**: SSN, insurance policy numbers, MFA secrets
- **Encrypted fields** in database schema:
  - `patient.ssn_encrypted`
  - `insurance.policy_number_encrypted`
  - `user.mfa_secret_encrypted`

### 2.3 Digital Consent Encryption (P0)
**From docs/prd.md - REQ-FD-041**:
- **TLS 1.2+ encryption** from tablet to RIS
- **Signature capture**: Encrypted transmission
- **PDF generation**: Password-protected PDFs for consent forms

## 3. Audit Logging (P0)

### 3.1 PHI Access Logging
**From docs/prd.md - REQ-SEC-022**:

**All PHI access must be logged with**:
- User ID (UUID of authenticated user)
- Patient ID/MRN (which patient's data was accessed)
- Timestamp (ISO 8601 format with timezone)
- Action type: `VIEWED`, `CREATED`, `UPDATED`, `DELETED`, `EXPORTED`, `PRINTED`
- Resource accessed (e.g., `/api/v1/patients/123`, `/api/v1/reports/456`)
- Source IP address
- Device identifier (User-Agent string)
- Success/failure status

**PHI Endpoints** (must be audit-logged):
- `/api/v1/patients/*` - Patient demographics
- `/api/v1/orders/*` - Order details with patient info
- `/api/v1/appointments/*` - Appointment scheduling
- `/api/v1/exams/*` - DICOM studies and exam data
- `/api/v1/reports/*` - Radiology reports
- `/api/v1/billing/*` - Billing and invoices

### 3.2 Security Event Logging
**From docs/prd.md - REQ-SEC-023**:

**Log all security events**:
- Login/logout attempts
- Failed login attempts (track for brute force detection)
- Password changes
- User permission changes
- Emergency access usage (break-glass scenarios)
- PHI export/download/print operations

### 3.3 Audit Log Requirements
**From docs/prd.md - REQ-SEC-024 to REQ-SEC-030**:
- **Immutable logs**: Cannot be modified or deleted by users
- **Tamper-proof**: Cryptographic hash chain or write-once storage
- **Retention**: Minimum 6 years (HIPAA requirement)
- **Searchability**: Query by user, patient, date range, action type
- **Real-time alerting**: Suspicious patterns trigger alerts
- **Separate storage**: Dedicated database or log management system (ELK stack, Splunk, AWS CloudWatch)
- **Restricted access**: Only compliance/security team can view audit logs

### 3.4 Frontend Audit Integration
**From docs/skeleton_validation_report.md**:
- Backend `AuditInterceptor` automatically logs all PHI endpoint access
- Frontend must track client-side events:
  - Page views (which patient record was viewed)
  - Print actions (reports, consent forms)
  - Export actions (download reports, export data)
  - Critical result acknowledgments

**Frontend Implementation**:
```typescript
// Track PHI access client-side
const trackPhiAccess = (action: string, resourceType: string, resourceId: string) => {
  // Send to backend audit endpoint
  fetch('/api/v1/audit/log', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action,
      resourceType,
      resourceId,
      timestamp: new Date().toISOString(),
      userAgent: navigator.userAgent,
      // IP address captured by backend interceptor
    })
  });
};

// Example usage:
trackPhiAccess('VIEWED', 'patient', patientId);
trackPhiAccess('PRINTED', 'report', reportId);
trackPhiAccess('EXPORTED', 'order', orderId);
```

## 4. Digital Consent Management (P0)

### 4.1 Consent Tablet Interface
**From docs/prd.md - REQ-FD-036 to REQ-FD-042**:
- **HIPAA privacy notice display** with acknowledgment
- **Pre-populated consent form** (patient demographics auto-filled)
- **Signature capture** (touchscreen or stylus)
- **Multi-language support** (English, Spanish, Chinese, etc.)
- **TLS encrypted transmission** from tablet to RIS
- **Audit log**: Who presented consent, when patient signed, IP address of tablet
- **PDF generation**: Signed consent stored as encrypted PDF

## 5. Role-Based Access Control (RBAC) (P0)

### 5.1 User Roles
**From docs/prd.md and docs/skeleton_validation_report.md**:
- `REFERRING_PHYSICIAN` - Can create orders, view order status, view reports
- `FRONT_DESK` - Can schedule appointments, verify insurance, check-in patients
- `TECHNOLOGIST` - Can view worklist, document exams, upload images
- `RADIOLOGIST` - Can view worklist, dictate reports, sign reports
- `BILLING_SPECIALIST` - Can code exams, submit claims, view analytics
- `ADMIN` - Full system access, user management

### 5.2 Permission Matrix
**Frontend must enforce**:
- Referring Physician: Read-only access to own orders and reports
- Front Desk: Cannot view exam images or reports
- Technologist: Cannot view billing information
- Radiologist: Cannot schedule appointments or verify insurance
- Billing: Cannot view images or create orders

**Implementation**:
```typescript
// Route guards based on user role
const RouteGuard = ({ allowedRoles, children }) => {
  const { user } = useAuth();
  if (!allowedRoles.includes(user.role)) {
    return <AccessDenied />;
  }
  return children;
};

// Usage:
<RouteGuard allowedRoles={['RADIOLOGIST', 'ADMIN']}>
  <ReportingInterface />
</RouteGuard>
```

## 6. Business Associate Agreements (BAA)

### 6.1 Third-Party Services
**From docs/prd.md - REQ-SEC-031**:

**BAA required with all vendors handling PHI**:
- PACS vendor (image storage)
- AI service providers (appropriateness scoring, triage, coding, voice-to-text)
- Cloud hosting provider (AWS, Azure, GCP)
- HL7 interface engine vendor
- Insurance eligibility clearinghouse
- Backup/disaster recovery service

**Frontend consideration**: All third-party JavaScript libraries must be vetted for HIPAA compliance. Do NOT use analytics services (Google Analytics, Mixpanel) that transmit PHI without BAA.

## 7. Emergency Access (Break-Glass) (P1)

### 7.1 Emergency Access Protocol
**From docs/prd.md - REQ-SEC-023**:
- **Emergency override**: Allow access to patient records in life-threatening situations
- **Justification required**: User must enter reason for emergency access
- **Heightened audit logging**: Emergency access triggers immediate alert to compliance team
- **Post-access review**: Compliance team reviews all emergency access within 24 hours

## 8. Clear Desk Policy (P0)

### 8.1 Physical Security
**From docs/prd.md - REQ-SEC-046**:
- **Printed PHI**: Must not be left unattended on desks
- **Screen locking**: Workstations auto-lock after 15 minutes
- **Privacy screens**: Recommended for workstations in public areas

## 9. Compliance Metrics & Monitoring

### 9.1 Key Metrics
**From docs/prd.md - Section 10.5**:
- **PHI audit log completeness**: 100% of PHI access logged (automated verification)
- **HIPAA breach events**: 0 events (reportable breaches to HHS)
- **Unauthorized access attempts**: 0 incidents (audit log alerts)
- **BAA coverage**: 100% of vendors have signed, current BAAs

### 9.2 Frontend Monitoring
**Implementation requirements**:
```typescript
// Track HIPAA compliance metrics
const complianceMetrics = {
  sessionTimeouts: 0,           // Count of session timeouts
  mfaUsage: 0,                  // Count of MFA logins
  phiAccessEvents: 0,           // Count of PHI access logs sent
  encryptedConnections: true,   // Verify HTTPS/WSS
  failedLoginAttempts: 0,       // Track for alerting
};

// Dashboard for compliance officer
<ComplianceDashboard metrics={complianceMetrics} />
```

## 10. Frontend-Specific HIPAA Requirements

### 10.1 Browser Security Headers
**Required HTTP headers** (configured in backend, verified in frontend):
- `Strict-Transport-Security: max-age=31536000; includeSubDomains` (HSTS)
- `X-Frame-Options: DENY` (prevent clickjacking)
- `X-Content-Type-Options: nosniff` (prevent MIME sniffing)
- `Content-Security-Policy: default-src 'self'; script-src 'self'; img-src 'self' data:;` (CSP)

### 10.2 Input Sanitization
**Prevent XSS attacks**:
- Sanitize all user inputs before rendering
- Use React's built-in XSS protection (avoid `dangerouslySetInnerHTML`)
- Validate all form inputs server-side AND client-side

### 10.3 Secure Password Requirements
**From docs/prd.md - REQ-SEC-010 to REQ-SEC-016**:
- Minimum 12 characters
- At least 1 uppercase, 1 lowercase, 1 number, 1 special character
- No common passwords (dictionary check)
- Password expiry: 90 days
- Password history: Cannot reuse last 12 passwords
- Account lockout: 5 failed attempts → 15-minute lockout

### 10.4 Session Handling Best Practices
```typescript
// Clear sensitive data on logout
const logout = async () => {
  // Clear tokens
  sessionStorage.clear();
  localStorage.clear();
  
  // Clear form data
  resetAllForms();
  
  // Clear cache
  if ('caches' in window) {
    const cacheNames = await caches.keys();
    await Promise.all(cacheNames.map(name => caches.delete(name)));
  }
  
  // Redirect to login
  window.location.href = '/login';
};
```

## 11. Critical Result Communication (P0)

### 11.1 Critical Findings Workflow
**From docs/prd.md - REQ-RAD-063**:
- **Audit log**: All critical result communications must be logged
- **30-minute reminder**: If critical result not communicated within 30 minutes
- **1-hour escalation**: If still not communicated after 1 hour, escalate to radiologist supervisor
- **Documentation required**: Who was contacted, time of contact, method of contact

### 11.2 Frontend Implementation
```typescript
// Critical result notification
const CriticalResultAlert = ({ reportId, findingDescription }) => {
  const [contacted, setContacted] = useState(false);
  const [contactTime, setContactTime] = useState<Date | null>(null);
  
  // 30-minute reminder
  useEffect(() => {
    if (!contacted) {
      const timer = setTimeout(() => {
        showNotification('Critical result not communicated - 30 minutes elapsed', 'warning');
      }, 30 * 60 * 1000);
      return () => clearTimeout(timer);
    }
  }, [contacted]);
  
  // 1-hour escalation
  useEffect(() => {
    if (!contacted) {
      const timer = setTimeout(() => {
        escalateToClinicalLeader(reportId);
        showNotification('Critical result escalated to clinical leader', 'error');
      }, 60 * 60 * 1000);
      return () => clearTimeout(timer);
    }
  }, [contacted]);
  
  return (
    <CriticalAlertBanner>
      <strong>CRITICAL FINDING:</strong> {findingDescription}
      <button onClick={() => documentCommunication(reportId)}>
        Document Communication
      </button>
    </CriticalAlertBanner>
  );
};
```

## 12. HIPAA Compliance Checklist for Frontend

**Before deploying frontend to production, verify**:
- ✅ All API calls use HTTPS
- ✅ WebSocket connections use WSS
- ✅ JWT tokens stored securely (HttpOnly cookies or sessionStorage, NOT localStorage)
- ✅ 15-minute session timeout implemented with 13-minute warning
- ✅ MFA flow implemented and tested
- ✅ PHI access tracking implemented for all PHI views
- ✅ Role-based access control enforced on all routes
- ✅ No PHI logged to browser console in production
- ✅ No third-party analytics services transmit PHI
- ✅ All user inputs sanitized to prevent XSS
- ✅ Content Security Policy headers verified
- ✅ Password strength requirements enforced
- ✅ Critical result communication workflow implemented
- ✅ Digital consent signature capture encrypted
- ✅ Audit logs sent to backend for all PHI access events
- ✅ Emergency access (break-glass) UI implemented

## Summary

HIPAA compliance for the Enterprise RIS frontend requires:
1. **Session Management**: 15-min timeout with 13-min warning, 8-hour max session
2. **Encryption**: TLS 1.3 for all connections, secure token storage
3. **Audit Logging**: Log ALL PHI access with user, patient, timestamp, action, IP
4. **RBAC**: Enforce role-based access on all routes and UI elements
5. **MFA**: Required for all users accessing PHI
6. **Secure Development**: Input sanitization, XSS prevention, CSP headers
7. **Critical Results**: 30-min reminder, 1-hour escalation workflow
8. **Digital Consent**: Encrypted tablet signature capture

**Non-negotiable requirements**: Items marked (P0) must be implemented before production deployment. HIPAA violations can result in fines up to $1.5M per violation category per year.
# Technology Stack Decisions for Enterprise RIS Frontend

## Decision 1: Build Tool - **Vite** ✅

### Evaluation
**Vite Pros:**
- Fast dev server with HMR (Hot Module Replacement) - <100ms refresh time
- Optimized production builds with code splitting and tree shaking
- Native ESM support in development
- Smaller bundle sizes (20-30% smaller than CRA)
- Better developer experience with faster startup time
- Modern tooling with esbuild and Rollup
- Built-in TypeScript support without additional configuration

**Create React App (CRA) Pros:**
- Battle-tested with large community
- Zero configuration setup
- Wider historical adoption
- More Stack Overflow answers

### Recommendation: **Vite**

**Rationale:**
1. **Performance Critical**: Enterprise RIS requires fast development iteration for complex UIs (3-pane layouts, real-time updates)
2. **Large Codebase**: With 5 user journeys and 50+ components, fast HMR is essential for developer productivity
3. **Modern Stack**: React 18+ and TypeScript 5.x are already required - Vite is optimized for modern tooling
4. **Bundle Size**: Smaller production bundles improve load time for healthcare professionals on hospital networks
5. **Active Development**: Vite is actively maintained and has become the de facto standard for new React projects

### Configuration:
```typescript
// vite.config.ts
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 4200,
    host: '0.0.0.0'
  },
  build: {
    sourcemap: true,
    rollupOptions: {
      output: {
        manualChunks: {
          'react-vendor': ['react', 'react-dom', 'react-router-dom'],
          'ui-vendor': ['@mui/material', '@emotion/react'],
          'form-vendor': ['react-hook-form', 'zod']
        }
      }
    }
  }
})
```

---

## Decision 2: Routing - **React Router v6**

### Setup Pattern
**10+ Routes Across 5 User Journeys:**
- Referring Physician: `/physician/orders/new`, `/physician/tracker`
- Front Desk: `/frontdesk/scheduling`, `/frontdesk/checkin`
- Technologist: `/tech/worklist`, `/tech/exam/:examId`
- Radiologist: `/radiologist/worklist`, `/radiologist/report/:reportId`
- Billing/Admin: `/billing/invoices`, `/admin/dashboard`, `/admin/users`

### Protected Routes with RBAC Implementation:
```typescript
// src/routes/ProtectedRoute.tsx
interface ProtectedRouteProps {
  children: React.ReactNode;
  allowedRoles: string[];
}

const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ children, allowedRoles }) => {
  const { user, isAuthenticated } = useAuth();
  
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }
  
  if (!allowedRoles.includes(user.role)) {
    return <Navigate to="/unauthorized" replace />;
  }
  
  return <>{children}</>;
};

// src/routes/index.tsx
const router = createBrowserRouter([
  {
    path: '/',
    element: <RootLayout />,
    children: [
      { path: 'login', element: <LoginPage /> },
      {
        path: 'physician',
        element: (
          <ProtectedRoute allowedRoles={['REFERRING_PHYSICIAN']}>
            <PhysicianLayout />
          </ProtectedRoute>
        ),
        children: [
          { path: 'orders/new', element: <OrderEntry />, lazy: true },
          { path: 'tracker', element: <OrderTracker />, lazy: true }
        ]
      },
      {
        path: 'radiologist',
        element: (
          <ProtectedRoute allowedRoles={['RADIOLOGIST']}>
            <RadiologistLayout />
          </ProtectedRoute>
        ),
        children: [
          { path: 'worklist', element: <RadiologistWorklist /> },
          { path: 'report/:reportId', element: <ReportingInterface /> }
        ]
      }
      // ... other role-based routes
    ]
  }
]);
```

### Lazy Loading Strategy:
- Route-based code splitting for each major journey (5 chunks: physician, frontdesk, tech, radiologist, billing)
- Component-level lazy loading for heavy components (PACS viewer, analytics charts)
- Preload next likely route on hover (e.g., hovering over worklist row preloads reporting interface)

```typescript
const OrderEntry = lazy(() => import('./pages/ReferringPhysician/OrderEntry'));
const ReportingInterface = lazy(() => import('./pages/Radiologist/ReportingInterface'));

// With Suspense boundary
<Suspense fallback={<LoadingSpinner />}>
  <Outlet />
</Suspense>
```

---

## Decision 3: HTTP Client - **Axios**

### Configuration:
```typescript
// src/services/api.ts
import axios from 'axios';
import type { paths } from '@/types/api';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:4100';

export const apiClient = axios.create({
  baseURL: `${API_BASE_URL}/api/v1`,
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json'
  }
});

// Request interceptor - JWT token injection
apiClient.interceptors.request.use(
  (config) => {
    const token = sessionStorage.getItem('access_token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    
    // Add correlation ID for audit logging
    config.headers['X-Correlation-ID'] = crypto.randomUUID();
    
    console.info('[API Request]', config.method?.toUpperCase(), config.url, {
      params: config.params,
      data: config.data
    });
    
    return config;
  },
  (error) => {
    console.error('[API Request Error]', error);
    return Promise.reject(error);
  }
);

// Response interceptor - automatic token refresh on 401
apiClient.interceptors.response.use(
  (response) => {
    console.info('[API Response]', response.config.method?.toUpperCase(), 
                 response.config.url, response.status);
    return response;
  },
  async (error) => {
    const originalRequest = error.config;
    
    // Token expired - attempt refresh
    if (error.response?.status === 401 && !originalRequest._retry) {
      originalRequest._retry = true;
      
      try {
        const refreshToken = sessionStorage.getItem('refresh_token');
        const response = await axios.post(`${API_BASE_URL}/api/v1/auth/refresh`, {
          refresh_token: refreshToken
        });
        
        const { access_token } = response.data;
        sessionStorage.setItem('access_token', access_token);
        
        // Retry original request with new token
        originalRequest.headers.Authorization = `Bearer ${access_token}`;
        return apiClient(originalRequest);
      } catch (refreshError) {
        // Refresh failed - redirect to login
        sessionStorage.clear();
        window.location.href = '/login';
        return Promise.reject(refreshError);
      }
    }
    
    console.error('[API Response Error]', error.response?.status, 
                  error.config?.method, error.config?.url, error.response?.data);
    return Promise.reject(error);
  }
);

// Type-safe API wrapper functions
export async function apiCall<T>(
  method: 'get' | 'post' | 'put' | 'delete',
  url: string,
  data?: any,
  params?: any
): Promise<T> {
  const response = await apiClient.request<T>({
    method,
    url,
    data,
    params
  });
  return response.data;
}
```

---

## Decision 4: WebSocket Client - **Native WebSocket** ✅

### Evaluation
**Socket.IO Pros:**
- Auto-reconnection with exponential backoff
- Room/namespace support for targeted broadcasting
- Fallback transports (polling) for restrictive networks
- Built-in acknowledgments and event emitters

**Native WebSocket Pros:**
- Lighter weight (0 dependencies vs ~100KB for Socket.IO)
- Native browser support (100% compatibility)
- Lower latency (<500ms requirement for voice dictation)
- Simpler protocol for backend Spring Boot WebSocket integration
- Direct AWS Transcribe Medical integration support

### Recommendation: **Native WebSocket**

**Rationale:**
1. **Low Latency Critical**: Voice-to-text dictation requires <500ms latency - native WebSocket has ~50ms less overhead than Socket.IO
2. **Backend Compatibility**: Spring Boot WebSocket and FastAPI WebSocket both use standard WebSocket protocol (not Socket.IO protocol)
3. **AWS Transcribe Medical**: Native WebSocket required for streaming audio to AWS Transcribe Medical service
4. **Bundle Size**: Every KB matters for hospital network performance - save 100KB by not including Socket.IO
5. **Simpler Stack**: One less dependency to maintain and update

### Implementation:
```typescript
// src/services/websocket.ts
export class WebSocketClient {
  private ws: WebSocket | null = null;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 5;
  private reconnectDelay = 1000;
  private heartbeatInterval: NodeJS.Timeout | null = null;

  connect(url: string, onMessage: (data: any) => void) {
    const token = sessionStorage.getItem('access_token');
    const wsUrl = `${url}?token=${token}`;
    
    this.ws = new WebSocket(wsUrl);
    
    this.ws.onopen = () => {
      console.info('[WebSocket] Connected to', url);
      this.reconnectAttempts = 0;
      this.startHeartbeat();
    };
    
    this.ws.onmessage = (event) => {
      const data = JSON.parse(event.data);
      onMessage(data);
    };
    
    this.ws.onerror = (error) => {
      console.error('[WebSocket] Error:', error);
    };
    
    this.ws.onclose = () => {
      console.warn('[WebSocket] Connection closed');
      this.stopHeartbeat();
      this.reconnect(url, onMessage);
    };
  }
  
  private reconnect(url: string, onMessage: (data: any) => void) {
    if (this.reconnectAttempts < this.maxReconnectAttempts) {
      this.reconnectAttempts++;
      const delay = this.reconnectDelay * Math.pow(2, this.reconnectAttempts - 1);
      
      console.info(`[WebSocket] Reconnecting in ${delay}ms (attempt ${this.reconnectAttempts})`);
      
      setTimeout(() => {
        this.connect(url, onMessage);
      }, delay);
    } else {
      console.error('[WebSocket] Max reconnection attempts reached');
    }
  }
  
  private startHeartbeat() {
    this.heartbeatInterval = setInterval(() => {
      if (this.ws?.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: 'ping' }));
      }
    }, 30000); // 30 second heartbeat
  }
  
  private stopHeartbeat() {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }
  }
  
  send(data: any) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(data));
    } else {
      console.error('[WebSocket] Cannot send - connection not open');
    }
  }
  
  close() {
    this.stopHeartbeat();
    this.ws?.close();
    this.ws = null;
  }
}

// Usage for voice dictation
const voiceWs = new WebSocketClient();
voiceWs.connect('ws://localhost:5005/ws/transcribe', (data) => {
  if (data.type === 'transcript') {
    updateReportText(data.text);
  }
});
```

---

## Decision 5: State Management - **Zustand** ✅

### Evaluation
**Context API Pros:**
- Built-in React, no dependencies
- Simple for small apps
- Good for infrequent updates

**Zustand Pros:**
- Lightweight (1KB gzipped)
- No boilerplate (no providers, no Context.Provider wrappers)
- Better performance for frequent updates (no re-render of entire tree)
- Simple API with hooks
- Built-in devtools support
- Middleware for persistence, immer, subscriptions

### Recommendation: **Zustand**

**Rationale:**
1. **Already Specified**: System design document explicitly specifies Zustand for state management
2. **Frequent Updates**: Real-time worklist updates, notification badges, session timer require high-frequency state updates
3. **Performance**: With 50+ components across 5 journeys, Context API re-render cascades would cause performance issues
4. **Developer Experience**: Simple API reduces boilerplate compared to Context API
5. **State Complexity**: Multiple global states (auth, notifications, worklist, form drafts) benefit from separate stores

### Implementation:
```typescript
// src/stores/authStore.ts
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface User {
  userId: string;
  email: string;
  role: string;
  firstName: string;
  lastName: string;
}

interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  sessionStartTime: number | null;
  lastActivityTime: number;
  login: (user: User) => void;
  logout: () => void;
  updateLastActivity: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      isAuthenticated: false,
      sessionStartTime: null,
      lastActivityTime: Date.now(),
      login: (user) => set({
        user,
        isAuthenticated: true,
        sessionStartTime: Date.now(),
        lastActivityTime: Date.now()
      }),
      logout: () => set({
        user: null,
        isAuthenticated: false,
        sessionStartTime: null
      }),
      updateLastActivity: () => set({ lastActivityTime: Date.now() })
    }),
    {
      name: 'auth-storage',
      partialize: (state) => ({ user: state.user, isAuthenticated: state.isAuthenticated })
    }
  )
);

// src/stores/notificationStore.ts
interface Notification {
  id: string;
  type: 'order_placed' | 'exam_ready' | 'report_signed';
  message: string;
  timestamp: number;
  read: boolean;
}

interface NotificationState {
  notifications: Notification[];
  unreadCount: number;
  addNotification: (notification: Omit<Notification, 'id' | 'timestamp' | 'read'>) => void;
  markAsRead: (id: string) => void;
  clearAll: () => void;
}

export const useNotificationStore = create<NotificationState>((set) => ({
  notifications: [],
  unreadCount: 0,
  addNotification: (notification) => set((state) => {
    const newNotification: Notification = {
      ...notification,
      id: crypto.randomUUID(),
      timestamp: Date.now(),
      read: false
    };
    return {
      notifications: [newNotification, ...state.notifications],
      unreadCount: state.unreadCount + 1
    };
  }),
  markAsRead: (id) => set((state) => ({
    notifications: state.notifications.map(n => 
      n.id === id ? { ...n, read: true } : n
    ),
    unreadCount: state.unreadCount - 1
  })),
  clearAll: () => set({ notifications: [], unreadCount: 0 })
}));

// src/stores/worklistStore.ts
interface WorklistState {
  items: any[];
  filters: { priority?: string; modality?: string };
  setItems: (items: any[]) => void;
  updateItem: (id: string, updates: any) => void;
  setFilters: (filters: any) => void;
}

export const useWorklistStore = create<WorklistState>((set) => ({
  items: [],
  filters: {},
  setItems: (items) => set({ items }),
  updateItem: (id, updates) => set((state) => ({
    items: state.items.map(item => 
      item.id === id ? { ...item, ...updates } : item
    )
  })),
  setFilters: (filters) => set({ filters })
}));
```

---

## Decision 6: UI Library - **Ant Design (antd)** ✅

### Evaluation
**Material-UI (MUI) Pros:**
- Comprehensive component library (100+ components)
- Material Design aesthetic
- Good accessibility (ARIA support)
- Large community and ecosystem
- Customizable theming

**Ant Design Pros:**
- **Enterprise-focused design** - built for B2B/healthcare applications
- **Data-heavy components** - advanced Table, Form, DatePicker components
- Drawer, Modal, Notification components with excellent UX
- Built-in form validation integration
- **Better out-of-box styling** for professional/clinical UIs
- Smaller bundle size than MUI for same functionality

**Headless UI Pros:**
- Unstyled components - full design control
- Lightweight (minimal bundle size)
- Accessibility primitives included

### Recommendation: **Ant Design (antd)**

**Rationale:**
1. **Enterprise Healthcare Focus**: Ant Design was designed for enterprise applications - perfect fit for clinical radiology system
2. **Data-Heavy Tables**: Worklist tables require sorting, filtering, pagination, row selection - Ant Design Table component has all built-in
3. **Complex Forms**: Order entry, scheduling, exam documentation forms benefit from Ant Design's Form component with built-in validation
4. **Professional Aesthetic**: Healthcare professionals expect professional, clean UI - not consumer-facing Material Design
5. **Time to Market**: Out-of-box components reduce custom CSS work by 60-70%
6. **Components Match Requirements**:
   - Table (worklists)
   - Form (order entry, scheduling)
   - DatePicker/TimePicker (scheduling calendar)
   - Drawer (3-pane layouts)
   - Modal (session timeout, confirmations)
   - Notification/Message (real-time alerts)
   - Badge (notification counts)
   - Steps (order tracker status visualization)

### Configuration:
```typescript
// src/App.tsx
import { ConfigProvider } from 'antd';

const theme = {
  token: {
    colorPrimary: '#1890ff',
    borderRadius: 4,
    fontSize: 14
  }
};

function App() {
  return (
    <ConfigProvider theme={theme}>
      <RouterProvider router={router} />
    </ConfigProvider>
  );
}

// Example: Worklist table with Ant Design
import { Table, Tag, Badge } from 'antd';

const WorklistTable = () => {
  const columns = [
    {
      title: 'Priority',
      dataIndex: 'aiPriority',
      key: 'priority',
      render: (priority: number) => (
        <Badge 
          count={priority} 
          style={{ 
            backgroundColor: priority >= 4 ? '#f5222d' : priority >= 3 ? '#fa8c16' : '#52c41a' 
          }} 
        />
      ),
      sorter: (a, b) => b.aiPriority - a.aiPriority
    },
    {
      title: 'Patient Name',
      dataIndex: 'patientName',
      key: 'patientName'
    },
    {
      title: 'MRN',
      dataIndex: 'mrn',
      key: 'mrn'
    },
    {
      title: 'Exam Type',
      dataIndex: 'examType',
      key: 'examType'
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      render: (status: string) => (
        <Tag color={status === 'PENDING' ? 'blue' : 'green'}>{status}</Tag>
      )
    }
  ];

  return (
    <Table 
      columns={columns} 
      dataSource={worklistItems}
      rowKey="examId"
      pagination={{ pageSize: 20 }}
    />
  );
};
```

---

## Decision 7: Form Handling - **React Hook Form + Zod** ✅

### Rationale
**React Hook Form:**
- Performance: Uncontrolled inputs minimize re-renders (critical for complex forms like Order Entry with 15+ fields)
- Small bundle size: 9KB gzipped vs 25KB for Formik
- Built-in validation with schema libraries
- Excellent TypeScript support
- Easy integration with Ant Design Form components

**Zod:**
- Type-safe schema validation
- Runtime type checking
- Composable schemas (reuse validation logic)
- Excellent error messages
- Integration with React Hook Form via @hookform/resolvers

### Implementation:
```typescript
// src/schemas/orderSchema.ts
import { z } from 'zod';

export const orderEntrySchema = z.object({
  patientId: z.string().uuid('Invalid patient ID'),
  examType: z.string().min(1, 'Exam type is required'),
  clinicalIndication: z.string().min(10, 'Clinical indication must be at least 10 characters'),
  priority: z.enum(['STAT', 'URGENT', 'ROUTINE']),
  referringPhysicianId: z.string().uuid('Invalid physician ID'),
  scheduledDate: z.date().optional(),
  // Insurance fields
  insuranceProvider: z.string().optional(),
  policyNumber: z.string().optional(),
  authorizationNumber: z.string().optional()
});

export type OrderEntryFormData = z.infer<typeof orderEntrySchema>;

// src/pages/ReferringPhysician/OrderEntry.tsx
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Form, Input, Select, Button } from 'antd';

const OrderEntry = () => {
  const { 
    register, 
    handleSubmit, 
    formState: { errors, isSubmitting },
    watch 
  } = useForm<OrderEntryFormData>({
    resolver: zodResolver(orderEntrySchema),
    defaultValues: {
      priority: 'ROUTINE'
    }
  });

  const onSubmit = async (data: OrderEntryFormData) => {
    try {
      const response = await apiCall<any>('post', '/orders', data);
      toast.success('Order created successfully');
      navigate(`/physician/tracker?orderId=${response.orderId}`);
    } catch (error) {
      toast.error('Failed to create order');
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)}>
      <Form.Item 
        label="Clinical Indication" 
        validateStatus={errors.clinicalIndication ? 'error' : ''}
        help={errors.clinicalIndication?.message}
      >
        <Input.TextArea 
          {...register('clinicalIndication')}
          rows={4}
          placeholder="Enter clinical indication (minimum 10 characters)"
        />
      </Form.Item>

      <Form.Item 
        label="Priority" 
        validateStatus={errors.priority ? 'error' : ''}
        help={errors.priority?.message}
      >
        <Select {...register('priority')}>
          <Select.Option value="STAT">STAT</Select.Option>
          <Select.Option value="URGENT">URGENT</Select.Option>
          <Select.Option value="ROUTINE">ROUTINE</Select.Option>
        </Select>
      </Form.Item>

      <Button type="primary" htmlType="submit" loading={isSubmitting}>
        Submit Order
      </Button>
    </form>
  );
};

// Complex validation example - exam documentation form
export const examDocumentationSchema = z.object({
  contrastAgent: z.enum(['Iodinated', 'Gadolinium', 'Barium', 'None']),
  contrastVolume: z.number().min(0).max(500).optional(),
  contrastLotNumber: z.string().optional(),
  injectionSite: z.enum(['Right antecubital', 'Left antecubital', 'Right hand', 'Left hand']).optional(),
  patientCooperation: z.enum(['Excellent', 'Good', 'Fair', 'Poor']),
  motionArtifacts: z.boolean(),
  diagnosticQuality: z.enum(['Diagnostic', 'Non-diagnostic']),
  adverseEvent: z.boolean(),
  adverseEventSeverity: z.enum(['Mild', 'Moderate', 'Severe']).optional(),
  adverseEventDescription: z.string().optional()
}).refine(
  (data) => {
    // If adverse event occurred, severity and description are required
    if (data.adverseEvent) {
      return data.adverseEventSeverity && data.adverseEventDescription;
    }
    return true;
  },
  {
    message: 'Adverse event severity and description are required when adverse event occurred',
    path: ['adverseEventDescription']
  }
).refine(
  (data) => {
    // If contrast agent is not None, volume and lot number are required
    if (data.contrastAgent !== 'None') {
      return data.contrastVolume && data.contrastLotNumber;
    }
    return true;
  },
  {
    message: 'Contrast volume and lot number are required when contrast agent is administered',
    path: ['contrastVolume']
  }
);
```

---

## Decision 8: Chart Library - **Recharts** ✅

### Evaluation
**Recharts Pros:**
- React-native (built for React, not wrapper)
- Declarative API (components like <PieChart>, <BarChart>)
- Responsive by default
- Good documentation
- SVG-based (crisp at any resolution)
- Smaller bundle size (45KB vs 150KB for Chart.js + react-chartjs-2)

**Chart.js Pros:**
- Feature-rich (more chart types)
- Canvas-based (better performance with 1000+ data points)
- Mature library with large community
- Good animation options

### Recommendation: **Recharts**

**Rationale:**
1. **Data Size**: Analytics dashboard charts have <500 data points (modality utilization, TAT, no-show rates) - SVG performance is sufficient
2. **React Integration**: Recharts is built for React with proper hooks and component lifecycle
3. **Declarative API**: Easier to maintain and customize compared to Chart.js imperative API
4. **Responsive**: Healthcare professionals use various screen sizes (desktop, tablet) - Recharts handles responsiveness automatically
5. **Bundle Size**: 45KB vs 150KB saves bandwidth on hospital networks

### Implementation:
```typescript
// src/components/Analytics/ModalityUtilizationChart.tsx
import { PieChart, Pie, Cell, ResponsiveContainer, Legend, Tooltip } from 'recharts';

interface ModalityData {
  modality: string;
  count: number;
}

const COLORS = {
  'CT': '#1890ff',
  'MRI': '#52c41a',
  'X-ray': '#faad14',
  'US': '#722ed1'
};

export const ModalityUtilizationChart: React.FC<{ data: ModalityData[] }> = ({ data }) => {
  return (
    <ResponsiveContainer width="100%" height={300}>
      <PieChart>
        <Pie
          data={data}
          dataKey="count"
          nameKey="modality"
          cx="50%"
          cy="50%"
          outerRadius={100}
          label={(entry) => `${entry.modality}: ${entry.count}`}
        >
          {data.map((entry, index) => (
            <Cell key={`cell-${index}`} fill={COLORS[entry.modality]} />
          ))}
        </Pie>
        <Tooltip />
        <Legend />
      </PieChart>
    </ResponsiveContainer>
  );
};

// src/components/Analytics/TurnaroundTimeChart.tsx
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';

interface TATData {
  examType: string;
  avgMinutes: number;
}

export const TurnaroundTimeChart: React.FC<{ data: TATData[] }> = ({ data }) => {
  return (
    <ResponsiveContainer width="100%" height={400}>
      <BarChart data={data}>
        <CartesianGrid strokeDasharray="3 3" />
        <XAxis dataKey="examType" />
        <YAxis label={{ value: 'Minutes', angle: -90, position: 'insideLeft' }} />
        <Tooltip />
        <Bar dataKey="avgMinutes" fill="#1890ff" />
      </BarChart>
    </ResponsiveContainer>
  );
};

// src/components/Analytics/NoShowRatesChart.tsx
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';

interface NoShowData {
  date: string;
  rate: number;
}

export const NoShowRatesChart: React.FC<{ data: NoShowData[] }> = ({ data }) => {
  return (
    <ResponsiveContainer width="100%" height={300}>
      <LineChart data={data}>
        <CartesianGrid strokeDasharray="3 3" />
        <XAxis dataKey="date" />
        <YAxis label={{ value: 'No-Show Rate (%)', angle: -90, position: 'insideLeft' }} />
        <Tooltip />
        <Line type="monotone" dataKey="rate" stroke="#f5222d" strokeWidth={2} />
      </LineChart>
    </ResponsiveContainer>
  );
};
```

---

## Decision 9: Folder Structure - **Feature-based** ✅

### Evaluation
**Feature-based Structure:**
```
src/
├── features/
│   ├── auth/
│   │   ├── components/
│   │   ├── hooks/
│   │   ├── services/
│   │   └── types/
│   ├── orders/
│   │   ├── components/
│   │   ├── hooks/
│   │   ├── services/
│   │   └── types/
│   ├── scheduling/
│   ├── reporting/
│   └── billing/
├── shared/
│   ├── components/
│   ├── hooks/
│   └── utils/
├── stores/
├── routes/
└── types/
```

**Layer-based Structure:**
```
src/
├── components/
│   ├── auth/
│   ├── orders/
│   ├── scheduling/
│   └── reporting/
├── services/
├── hooks/
├── utils/
└── types/
```

### Recommendation: **Feature-based**

**Rationale:**
1. **Domain Separation**: 5 distinct user journeys map cleanly to 5 feature modules
2. **Team Scalability**: Different developers can work on different features with minimal conflicts
3. **Code Colocation**: Related code (components, hooks, services) stays together - easier to understand and maintain
4. **Import Clarity**: `import { OrderEntry } from '@/features/orders'` is clearer than `import { OrderEntry } from '@/components/orders'`
5. **Lazy Loading**: Feature-based structure aligns with route-based code splitting
6. **Reusability**: Shared components go in `/shared`, feature-specific components stay in feature folders

### Detailed Structure:
```
impl/frontend/src/
├── features/
│   ├── auth/
│   │   ├── components/
│   │   │   ├── LoginForm.tsx
│   │   │   ├── MfaSetup.tsx
│   │   │   └── SessionTimeoutModal.tsx
│   │   ├── hooks/
│   │   │   ├── useAuth.ts
│   │   │   ├── useIdleTimer.ts
│   │   │   └── useMfa.ts
│   │   ├── services/
│   │   │   └── authService.ts
│   │   └── types.ts
│   ├── orders/
│   │   ├── components/
│   │   │   ├── OrderEntry.tsx
│   │   │   ├── OrderTracker.tsx
│   │   │   ├── AIAppropriatenessScore.tsx
│   │   │   └── PatientSearch.tsx
│   │   ├── hooks/
│   │   │   ├── useOrders.ts
│   │   │   └── useAppropriatenessScore.ts
│   │   ├── services/
│   │   │   └── orderService.ts
│   │   └── types.ts
│   ├── scheduling/
│   │   ├── components/
│   │   │   ├── ThreePaneScheduler.tsx
│   │   │   ├── CalendarView.tsx
│   │   │   ├── CheckInFlow.tsx
│   │   │   └── DigitalConsentCapture.tsx
│   │   ├── hooks/
│   │   │   ├── useScheduling.ts
│   │   │   └── useEligibilityVerification.ts
│   │   ├── services/
│   │   │   └── schedulingService.ts
│   │   └── types.ts
│   ├── reporting/
│   │   ├── components/
│   │   │   ├── RadiologistWorklist.tsx
│   │   │   ├── ReportingInterface.tsx
│   │   │   ├── VoiceToText.tsx
│   │   │   └── PACSViewer.tsx
│   │   ├── hooks/
│   │   │   ├── useVoiceDictation.ts
│   │   │   ├── useReportTemplates.ts
│   │   │   └── useWorklist.ts
│   │   ├── services/
│   │   │   ├── reportService.ts
│   │   │   └── transcriptionService.ts
│   │   └── types.ts
│   ├── billing/
│   │   ├── components/
│   │   │   ├── CodingPanel.tsx
│   │   │   ├── InvoiceManagement.tsx
│   │   │   └── AnalyticsDashboard.tsx
│   │   ├── hooks/
│   │   │   └── useBilling.ts
│   │   ├── services/
│   │   │   └── billingService.ts
│   │   └── types.ts
│   └── worklist/
│       ├── components/
│       │   └── TechnologistWorklist.tsx
│       ├── hooks/
│       │   └── useWorklist.ts
│       └── services/
│           └── worklistService.ts
├── shared/
│   ├── components/
│   │   ├── Layout/
│   │   │   ├── AppLayout.tsx
│   │   │   ├── Sidebar.tsx
│   │   │   └── Header.tsx
│   │   ├── LoadingSpinner.tsx
│   │   ├── ErrorBoundary.tsx
│   │   └── NotificationToast.tsx
│   ├── hooks/
│   │   ├── useWebSocket.ts
│   │   ├── useNotifications.ts
│   │   └── usePhiTracking.ts
│   └── utils/
│       ├── formatters.ts
│       ├── validators.ts
│       └── logger.ts
├── stores/
│   ├── authStore.ts
│   ├── notificationStore.ts
│   └── worklistStore.ts
├── routes/
│   ├── index.tsx
│   ├── ProtectedRoute.tsx
│   └── RoleBasedRoute.tsx
├── services/
│   ├── api.ts
│   └── websocket.ts
├── types/
│   ├── api.ts (generated from OpenAPI)
│   └── models.ts
├── App.tsx
└── main.tsx
```

---

## Decision 10: Additional Libraries

### Date Handling: **date-fns** ✅

**Rationale:**
- Lightweight: 13KB (dayjs) vs 70KB (moment.js) vs 13KB (date-fns) - date-fns and dayjs are equal
- **Immutable**: date-fns functions don't mutate dates (safer)
- **Tree-shakeable**: Import only functions you need
- **TypeScript support**: Excellent types
- **Healthcare-friendly**: Good timezone support for appointment scheduling

```typescript
import { format, addDays, isBefore, parseISO } from 'date-fns';

// Format appointment time
const formattedTime = format(new Date(appointment.scheduledDatetime), 'MMM dd, yyyy HH:mm');

// Check if appointment is in the past
const isPast = isBefore(parseISO(appointment.scheduledDatetime), new Date());

// Add days for follow-up scheduling
const followUpDate = addDays(new Date(), 7);
```

### Voice Input: **Web Speech API (Native Browser API)** ✅

**Rationale:**
- **No additional library needed** - native browser support
- **Backend integration**: Audio streams to AWS Transcribe Medical via WebSocket
- Low latency: Direct audio capture without library overhead
- Chrome/Edge support: 100% of enterprise browsers in hospitals

```typescript
// src/hooks/useVoiceDictation.ts
import { useEffect, useRef, useState } from 'react';

export const useVoiceDictation = (onTranscript: (text: string) => void) => {
  const [isRecording, setIsRecording] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  const startRecording = async () => {
    try {
      // Get microphone access
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      
      // Create MediaRecorder for audio capture
      const mediaRecorder = new MediaRecorder(stream, {
        mimeType: 'audio/webm'
      });
      
      // Connect to transcription WebSocket
      const ws = new WebSocket('ws://localhost:5005/ws/transcribe');
      
      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0 && ws.readyState === WebSocket.OPEN) {
          // Stream audio chunks to backend
          ws.send(event.data);
        }
      };
      
      ws.onmessage = (event) => {
        const data = JSON.parse(event.data);
        if (data.type === 'transcript') {
          onTranscript(data.text);
        }
      };
      
      mediaRecorder.start(250); // Send audio chunks every 250ms for <500ms latency
      
      mediaRecorderRef.current = mediaRecorder;
      wsRef.current = ws;
      setIsRecording(true);
    } catch (error) {
      console.error('Failed to start recording:', error);
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      mediaRecorderRef.current.stream.getTracks().forEach(track => track.stop());
    }
    if (wsRef.current) {
      wsRef.current.close();
    }
    setIsRecording(false);
  };

  return { isRecording, startRecording, stopRecording };
};
```

### PDF Generation: **jsPDF** ✅

**Rationale:**
- **Simpler API** than pdfmake for basic reports
- Smaller bundle size: 65KB vs 200KB for pdfmake
- Good for simple radiology reports (mostly text with minimal formatting)
- Can add images (signatures, logos)

```typescript
// src/utils/pdfGenerator.ts
import jsPDF from 'jspdf';

export const generateReportPDF = (report: any) => {
  const doc = new jsPDF();
  
  // Header
  doc.setFontSize(16);
  doc.text('Radiology Report', 20, 20);
  
  // Patient demographics
  doc.setFontSize(12);
  doc.text(`Patient: ${report.patientName}`, 20, 40);
  doc.text(`MRN: ${report.mrn}`, 20, 50);
  doc.text(`Exam Type: ${report.examType}`, 20, 60);
  doc.text(`Date: ${format(new Date(report.signedAt), 'MMM dd, yyyy')}`, 20, 70);
  
  // Report sections
  doc.setFontSize(10);
  let yPosition = 90;
  
  const sections = ['HISTORY', 'TECHNIQUE', 'COMPARISON', 'FINDINGS', 'IMPRESSION'];
  sections.forEach(section => {
    doc.setFont('helvetica', 'bold');
    doc.text(section + ':', 20, yPosition);
    yPosition += 10;
    
    doc.setFont('helvetica', 'normal');
    const lines = doc.splitTextToSize(report[section.toLowerCase()], 170);
    doc.text(lines, 20, yPosition);
    yPosition += lines.length * 7 + 10;
  });
  
  // Digital signature
  doc.setFont('helvetica', 'italic');
  doc.text(`Electronically signed by: ${report.radiologistName}`, 20, yPosition);
  doc.text(`NPI: ${report.radiologistNpi}`, 20, yPosition + 10);
  doc.text(`Timestamp: ${report.signedAt}`, 20, yPosition + 20);
  
  // Save PDF
  doc.save(`Report_${report.accessionNumber}.pdf`);
};
```

### Accessibility Testing: **@axe-core/react** ✅

**Rationale:**
- Automated a11y testing during development
- Detects WCAG 2.1 AA violations
- Integrates with React dev environment
- Console warnings for accessibility issues
- HIPAA compliance requires accessibility for healthcare systems

```typescript
// src/main.tsx (development only)
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';

if (process.env.NODE_ENV === 'development') {
  import('@axe-core/react').then((axe) => {
    axe.default(React, ReactDOM, 1000);
  });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
```

### Additional Recommended Libraries:

**Toast Notifications: react-hot-toast** (2KB)
```bash
npm install react-hot-toast
```
- Lightweight toast notifications for real-time updates
- Better UX than browser alerts
- Customizable positioning and styling

**HTTP State Management: @tanstack/react-query** (already in package.json from research phase)
```typescript
import { useQuery, useMutation } from '@tanstack/react-query';

const useOrders = () => {
  return useQuery({
    queryKey: ['orders'],
    queryFn: () => apiCall('get', '/orders'),
    refetchInterval: 30000 // Refetch every 30s for real-time updates
  });
};
```
- Automatic caching and refetching
- Background updates
- Optimistic updates for better UX

**Drag-and-Drop: @dnd-kit/core** (15KB)
```bash
npm install @dnd-kit/core @dnd-kit/sortable
```
- Modern drag-and-drop for React
- Accessibility built-in (keyboard navigation)
- Required for scheduling calendar drag-and-drop appointments

**Icons: @ant-design/icons** (comes with antd)
```typescript
import { UserOutlined, CalendarOutlined, FileTextOutlined } from '@ant-design/icons';
```
- Consistent icon set with Ant Design
- Tree-shakeable (import only needed icons)

---

## Summary: Complete Technology Stack

| Category | Decision | Size | Rationale |
|----------|----------|------|-----------|
| Build Tool | **Vite** | - | Fast HMR, modern tooling, better DX |
| Routing | **React Router v6** | 12KB | Protected routes, lazy loading, RBAC |
| HTTP Client | **Axios** | 15KB | Interceptors, auto token refresh |
| WebSocket | **Native WebSocket** | 0KB | Low latency, AWS Transcribe compat |
| State Management | **Zustand** | 1KB | Performance, simple API, specified in design |
| UI Library | **Ant Design** | 1.2MB | Enterprise focus, data tables, forms |
| Form Handling | **React Hook Form + Zod** | 18KB | Performance, type-safe validation |
| Charts | **Recharts** | 45KB | React-native, declarative, responsive |
| Folder Structure | **Feature-based** | - | Domain separation, scalability |
| Date Handling | **date-fns** | 13KB | Immutable, tree-shakeable, TS support |
| Voice Input | **Web Speech API** | 0KB | Native browser, low latency |
| PDF Generation | **jsPDF** | 65KB | Simple API, sufficient for reports |
| Accessibility | **@axe-core/react** | 50KB | WCAG 2.1 AA compliance testing |
| Notifications | **react-hot-toast** | 2KB | Lightweight toast notifications |
| HTTP State | **@tanstack/react-query** | 16KB | Caching, refetching, optimistic updates |
| Drag-and-Drop | **@dnd-kit/core** | 15KB | Modern, accessible DnD |

**Total Core Bundle Size**: ~1.4MB (uncompressed), ~400KB (gzipped)

**Key Principles:**
1. **Performance First**: Native APIs over libraries where possible
2. **Enterprise Focus**: Ant Design for professional healthcare UI
3. **Type Safety**: TypeScript + Zod for runtime validation
4. **HIPAA Compliance**: Built-in accessibility and audit logging support
5. **Developer Experience**: Modern tooling (Vite, Zustand) for fast iteration
