# Research & Analysis: Enterprise RIS UI/UX Requirements
## Agent: Sarah (UI/UX Designer)
## Created: 2026-05-04

## Context Summary

This document consolidates UI/UX requirements extracted from the approved PRD (docs/prd.md) for the Enterprise Radiology Information System (RIS). The system supports 5 distinct user journeys with modern 3-pane layouts, AI-driven workflows, and real-time notifications.

**Key Design Principles:**
- Modern 3-pane layouts for complex workflows (Front Desk scheduling, Radiologist reporting)
- Real-time WebSocket updates for order tracking and notifications
- Role-based access control with 7 standard roles
- AI-enhanced user experiences (appropriateness scoring, triage, coding suggestions)
- HIPAA-compliant security and audit logging
- Responsive design for desktop, tablet, and mobile
- WCAG 2.1 Level AA accessibility compliance

## Key Decisions

### Decision 1: 3-Pane Layout Pattern
**Rationale:** Complex workflows (scheduling, radiologist reporting) require simultaneous access to multiple information sources without context switching. 3-pane layouts optimize screen real estate and reduce cognitive load.

**Application:**
- Front Desk: Demographics + Calendar + AI Suggestions
- Radiologist: Clinical History + PACS Viewer + Reporting

### Decision 2: WebSocket Real-Time Updates
**Rationale:** Critical workflows (order tracking, exam status, critical findings) require sub-minute latency. WebSocket connections provide bidirectional push notifications without polling overhead.

**Application:**
- Order status changes visible within 30 seconds
- Technologist notifications when patient arrives
- Radiologist notifications for critical findings

### Decision 3: Color-Coded Priority System
**Rationale:** Visual hierarchy using color coding enables rapid identification of urgent cases without reading text labels.

**Application:**
- AI Appropriateness: Green (7-9), Yellow (4-6), Red (1-3)
- AI Triage Priority: Red (5), Orange (4), Yellow (3), Green (2), Gray (1)
- Insurance Eligibility: Green (Active), Yellow (Pending), Red (Inactive)

## Human Clarifications

*No human clarifications requested during audit phase - all requirements extracted from approved PRD*

---

## Execution Steps

### 1. Referring Physician Journey UI

**Action:** Create Order Entry form with AI appropriateness feedback and Order Tracker dashboard

**Files:**
- `docs/screens/screen_order_entry/default.html` - Order entry form
- `docs/screens/screen_order_tracker/default.html` - Order tracking dashboard

**Details:**

#### Order Entry Form
- **Patient Search Section:**
  - Search input with fuzzy matching (MRN, name, DOB, SSN)
  - Search results dropdown with patient demographics preview
  
- **Exam Selection Section:**
  - Exam type dropdown with search and categorization by body part/modality/specialty
  - Priority level dropdown (STAT, URGENT, ROUTINE)
  
- **Clinical Indication Section:**
  - Free text area (minimum 10 characters required)
  - Inline validation with real-time character count
  
- **AI Appropriateness Feedback Panel:**
  - Display within 3 seconds of exam type selection
  - Score display: Large number (1-9) with color coding:
    - Green background: 7-9 (Usually Appropriate)
    - Yellow background: 4-6 (May Be Appropriate)
    - Red background: 1-3 (Usually Not Appropriate)
  - Rationale text with clinical guideline reference
  - Alternative exam suggestions if score < 7
  - Override checkbox with justification text field (required if override)
  
- **Order Preview & Confirmation:**
  - Summary card showing all entered data
  - "Submit Order" button (primary action)
  - "Cancel" button (secondary action)

#### Order Tracker Dashboard
- **Header Section:**
  - "My Orders" title
  - Filter controls:
    - Status dropdown (All, Scheduled, In Progress, Complete)
    - Date range picker
    - Patient search input
    - Exam type filter
    
- **Orders List:**
  - Card-based layout, one card per order
  - Each card displays:
    - Patient name and MRN
    - Exam type and ordered date
    - 5-stage status tracker with icons:
      1. ✅ Order Placed (timestamp)
      2. 🕐 Scheduling Pending → ✅ Scheduled for [date/time]
      3. 🕐 Patient Check-in → ✅ Patient Arrived
      4. 🕐 Exam in Progress → ✅ Exam Complete
      5. 🕐 Reading in Progress → ✅ Report Signed
    - Current stage highlighted with progress bar
    - "View Report" link (appears when status = Report Signed)
    
- **Real-Time Updates:**
  - WebSocket connection for status changes
  - Toast notification when status changes
  - Badge count on navigation showing pending reports

**Success Criteria:**
- Order placement completes in <2 minutes
- AI appropriateness score displays within 3 seconds
- Status updates visible within 30 seconds of state change

---

### 2. Front Desk Journey UI

**Action:** Create 3-pane scheduling interface and digital check-in form

**Files:**
- `docs/screens/screen_scheduling/default.html` - 3-pane scheduling interface
- `docs/screens/screen_checkin/default.html` - Digital check-in form
- `docs/screens/screen_consent/default.html` - Digital consent tablet view

**Details:**

#### 3-Pane Scheduling Interface

**LEFT PANE: Patient Demographics & Insurance**
- **Patient Search:**
  - Search input (MRN, name, DOB, phone) with fuzzy matching
  - "Add New Patient" button
  
- **Demographics Display:**
  - Name, DOB, MRN (read-only, large font)
  - Phone, Email, Address (editable fields)
  - "Edit Demographics" button
  
- **Insurance Information:**
  - Primary Insurance section:
    - Provider name
    - Policy number
    - Group number
    - Authorization number (if required)
  - Secondary Insurance section (collapsible)
  - "Verify Eligibility" button (primary action, triggers HL7 270 transaction)
  
- **Eligibility Results Panel (appears after verification):**
  - Coverage Status with color coding:
    - Green badge: "Active"
    - Yellow badge: "Pending"
    - Red badge: "Inactive"
  - Benefits summary (collapsible)
  - Copay amount (highlighted)
  - Deductible status (remaining amount)
  - Authorization requirements (if applicable)

**MIDDLE PANE: Modality Calendar**
- **Calendar Header:**
  - View toggle buttons: Week, Day, Month
  - Date navigation arrows
  - Today button
  - Filter dropdowns:
    - Modality type (All, MRI, CT, X-Ray, Ultrasound)
    - Location (if multi-site)
    
- **Calendar Grid:**
  - Color-coded by modality type with legend
  - Time slots (rows) vs. Modality rooms (columns)
  - Available slots: white background
  - Booked slots: gray background with patient initials
  - Hover tooltip shows: Patient name, Exam type, Tech assigned, Duration
  - Conflict detection: Red border for double-bookings
  - Prep time requirements: Orange border for prep required
  - Drag-and-drop target areas
  
- **Slot Interaction:**
  - Click available slot → Booking confirmation dialog
  - Drag from right pane suggestions → Drop on slot → Auto-book
  - Click booked slot → View/Edit appointment dialog

**RIGHT PANE: AI Scheduling Suggestions**
- **Suggestions Header:**
  - "Recommended Time Slots" title
  - Refresh button (re-run AI analysis)
  
- **Top 3 Suggestions List:**
  - Each suggestion card displays:
    - Rank badge (1st, 2nd, 3rd)
    - Date and time (large font)
    - Modality room name
    - Rationale badge with icon:
      - "Optimal" (green): No conflicts, full time window
      - "Good" (blue): Efficient back-to-back scheduling
      - "Adequate" (yellow): End of day or partial window
    - Duration estimate
    - "Book This Slot" button
    
- **AI Analysis Details (collapsible):**
  - Exam duration (historical average)
  - Prep time requirements
  - Modality availability
  - Patient preferences (if available)

#### Digital Check-In Form
- **Patient Lookup:**
  - Search input (MRN, name, DOB, or scan barcode)
  - Scheduled exam details display (exam type, time, modality)
  
- **Insurance Verification:**
  - Same eligibility check as scheduling interface
  - Real-time HL7 270/271 transaction
  - Response time: <5 seconds
  
- **Copay Collection:**
  - Copay amount display (from eligibility response)
  - Payment method dropdown (Cash, Card, Check)
  - Amount input field
  - "Collect Payment" button
  - Receipt print button (appears after payment)
  
- **Digital Consent:**
  - "Present Consent Form" button → Opens tablet view
  - Tablet View (screen_consent.html):
    - Consent form pre-populated with patient name, DOB, exam type
    - Contrast usage disclosure (if applicable)
    - HIPAA privacy notice
    - Signature capture area (canvas element)
    - "Sign" button
    - Timestamp displayed after signature
  
- **Check-In Completion:**
  - "Mark Patient as Arrived" button (primary action, large)
  - Triggers automated workflows:
    - Push to DICOM Modality Worklist
    - Notify technologist via WebSocket
    - Update order status tracker

**Success Criteria:**
- Scheduling completes in <3 minutes per exam
- Eligibility verification response within 5 seconds
- Digital consent capture 100% (no paper forms)
- DICOM MWL data available within 1 minute of "Arrived" status

---

### 3. Technologist Journey UI

**Action:** Create DICOM Modality Worklist table view and Exam Documentation form

**Files:**
- `docs/screens/screen_tech_worklist/default.html` - Worklist table view
- `docs/screens/screen_tech_worksheet/default.html` - Exam documentation form

**Details:**

#### DICOM Modality Worklist Table View
- **Worklist Header:**
  - "Today's Exams" title with auto-refresh indicator
  - Modality filter dropdown (if tech works multiple modalities)
  - Status filter: All, Pending, In Progress, Complete
  - Refresh button (manual refresh)
  
- **Worklist Table:**
  - Columns:
    - Time (scheduled time, sortable)
    - Patient Name
    - MRN
    - Exam Type
    - Accession Number
    - Status badge (Pending yellow, In Progress blue, Complete green)
  - Row interaction:
    - Click row → Auto-populates demographics and opens Tech Worksheet
    - No manual data entry required (zero-typo design)
  - Auto-refresh every 30 seconds via WebSocket
  - New patient notification toast when patient marked "Arrived"
  
- **Empty State:**
  - "No scheduled exams" message
  - "Refresh" button

#### Exam Documentation Form (Tech Worksheet)
- **Header Section:**
  - Patient name and MRN (read-only, prominent)
  - Accession number (read-only)
  - Exam type (read-only)
  - Exam start time (auto-captured, read-only)
  - Current time display (live clock)
  
- **Contrast Documentation Section:**
  - "Contrast Used?" toggle (Yes/No)
  - If Yes, show fields:
    - Agent type dropdown (Gadolinium, Iodinated, etc.)
    - Volume input (mL)
    - Lot number input
    - Injection site dropdown (Antecubital vein left/right, Hand vein, etc.)
    - Administration route radio buttons (IV, Oral)
  
- **Patient Condition Section:**
  - Cooperation level dropdown (Excellent, Good, Fair, Poor)
  - Motion artifacts checkbox
  - Claustrophobia checkbox
  - Anxiety checkbox
  - Additional notes text area
  
- **Image Quality Section:**
  - Quality radio buttons (Diagnostic, Non-diagnostic)
  - If Non-diagnostic, require Technical notes text area
  
- **Adverse Events Section:**
  - "Adverse Reaction?" toggle (Yes/No)
  - If Yes, show fields:
    - Severity dropdown (Mild, Moderate, Severe)
    - Description text area (required)
    - Actions taken text area (required)
    - Alert badge: "Radiologist and Physician will be notified immediately"
  
- **Form Actions:**
  - "Save Draft" button (auto-saves every 30 seconds anyway)
  - "Complete Exam" button (primary action, large, green)
    - Triggers automated hand-off workflow
    - Shows progress modal: "Verifying images in PACS... Adding to radiologist worklist... Done!"
  
- **Auto-Save Indicator:**
  - "Last saved: [timestamp]" text
  - Syncing icon when saving

**Success Criteria:**
- Zero manual patient data entry (100% DICOM MWL usage)
- Tech Worksheet completion time <2 minutes
- Images available in PACS within 5 minutes of exam completion
- Radiologist notification within 1 minute of image availability

---

### 4. Radiologist Journey UI

**Action:** Create Smart Worklist with AI triage and 3-pane reporting interface

**Files:**
- `docs/screens/screen_rad_worklist/default.html` - Smart worklist
- `docs/screens/screen_rad_reporting/default.html` - 3-pane reporting interface
- `docs/screens/screen_rad_critical/default.html` - Critical result documentation modal

**Details:**

#### Smart Worklist with AI Triage
- **Worklist Header:**
  - "Radiologist Worklist" title
  - Priority filter dropdown (All, Critical, Urgent, Routine)
  - Modality filter (All, MRI, CT, X-Ray, Ultrasound, etc.)
  - Body part filter (All, Brain, Chest, Abdomen, MSK, etc.)
  - Date range picker
  - Ordering physician search
  - Subspecialty toggle (if radiologist has subspecialty)
  
- **Worklist Table:**
  - Sorted by priority score (highest first)
  - Columns:
    - Priority badge (large, color-coded):
      - Priority 5: Red badge "CRITICAL" with alert icon
      - Priority 4: Orange badge "URGENT"
      - Priority 3: Yellow badge "ROUTINE+"
      - Priority 2: Green badge "ROUTINE"
      - Priority 1: Gray badge "LOW"
    - Patient Name, Age, Sex
    - MRN
    - Exam Type
    - Body Part
    - Clinical Indication (truncated, hover for full text)
    - Ordering Physician
    - Exam Complete Time
    - TAT countdown (time elapsed since exam complete)
  - Row interaction:
    - Click row → Load 3-pane reporting interface
  - Real-time updates via WebSocket
  - Push notification for Priority 5 cases (toast + browser notification)
  
- **Load Balancing Indicator:**
  - Top-right corner shows: "Your queue: 18 exams"
  - Color-coded: Green (<20), Yellow (20-30), Red (>30)

#### 3-Pane Reporting Interface

**LEFT PANE: Clinical Context**
- **Patient Demographics Card:**
  - Name, Age, Sex, MRN (prominent)
  - Height, Weight (if available)
  
- **Clinical Indication Card:**
  - Indication text from order (large font, easy to read)
  - Priority badge (same color coding as worklist)
  
- **Ordering Physician Card:**
  - Physician name
  - Contact phone number (clickable for critical results)
  - Specialty
  
- **Relevant History Card (from EMR via HL7/FHIR):**
  - Chief Complaint
  - Physical Exam Findings
  - Medications (list)
  - Allergies (highlighted in red)
  - Recent Lab Results (expandable)
  
- **Prior Imaging Card:**
  - List of prior studies with:
    - Date
    - Modality
    - Body part
    - Link to view in PACS
  - "Compare with Current" button → Side-by-side view in middle pane
  
- **Collapse/Expand Toggle:** Minimize pane to gain more space for PACS viewer

**MIDDLE PANE: PACS Viewer**
- **Embedded PACS Viewer (iframe or DICOM Web WADO-RS):**
  - Displays all series and instances for current exam
  - Thumbnail strip at bottom showing all series
  
- **Viewer Toolbar:**
  - Window/Level presets dropdown (Bone, Soft Tissue, Lung, etc.)
  - Zoom tool
  - Pan tool
  - Rotate/Flip tools
  - Measurement tools:
    - Linear distance
    - Angle
    - Area
    - Volume (for 3D)
  - Annotation tools:
    - Arrow
    - Circle
    - Text label
  - MPR (Multi-Planar Reconstruction) button for CT/MRI
  - Cine mode button for multi-phase studies
  - Key image capture button
  
- **Comparison Mode:**
  - Split-screen: Current study (left) vs. Prior study (right)
  - Synchronized scrolling toggle
  - Link series button (for aligned viewing)

**RIGHT PANE: Structured Reporting**
- **Report Header:**
  - Report template dropdown (auto-selected by exam type)
  - Template library: 100+ templates organized by body part/modality
  - Macro dropdown (common phrases: "Normal chest X-ray", etc.)
  
- **Report Sections (tabs or accordion):**
  - HISTORY (auto-populated from clinical indication)
  - TECHNIQUE (auto-populated from exam metadata)
  - COMPARISON (link to prior report, auto-populated if comparison study)
  - FINDINGS (main text area, large)
  - IMPRESSION (summary text area)
  
- **Voice-to-Text Controls:**
  - Microphone button (toggle on/off)
  - Status indicator: "Listening..." (pulsing red dot)
  - Foot pedal indicator: "Foot pedal connected ✓"
  - Voice command cheat sheet (collapsible):
    - "New paragraph"
    - "Delete last sentence"
    - "Insert normal [exam type] template"
    - "Insert measurement" (pulls from PACS measurement tool)
  - Real-time transcription display (<500ms latency)
  - Section detection: Speaking "History:" auto-creates HISTORY section
  - Auto-formatting: "5.2 centimeters" → "5.2 cm"
  
- **Report Actions:**
  - "Save Draft" button (auto-saves every 30 seconds)
  - "Spelling & Grammar Check" button
  - "Preview Report" button → Shows formatted report
  - "Sign Report" button (primary action, large, green)
    - Triggers 2FA dialog: Password + Token/Biometric
    - Shows digital signature confirmation
    - Report status changes: Draft → Final
    - Generates PDF with letterhead and signature
    - Triggers HL7 ORU message to EMR
  
- **Critical Finding Checkbox:**
  - Large checkbox: "This report contains a critical finding"
  - If checked, opens Critical Result Documentation modal after signing

#### Critical Result Documentation Modal
- **Modal Header:** "Critical Finding - Physician Communication Required"
- **Communication Fields:**
  - Referring physician name (read-only, from order)
  - Contact phone number (editable, pre-filled from order)
  - Communication attempt date/time (auto-filled with current time)
  - Outcome dropdown:
    - Reached physician directly
    - Left voicemail
    - Spoke with covering physician
    - Unable to reach (requires escalation)
  - Notes text area (details of conversation)
  
- **Reminder System:**
  - "30-minute reminder will be sent if no acknowledgment received"
  - "1-hour escalation to department chief if no contact"
  
- **Actions:**
  - "Document Communication" button (primary)
  - "Escalate Now" button (secondary, if unable to reach)
  
- **Audit Trail Display:**
  - Shows all communication attempts with timestamps

**Success Criteria:**
- Critical cases reviewed within 15 minutes of image availability
- Single 3-pane interface (no context switching)
- Voice dictation accuracy >99% for medical terminology
- Report delivery to EMR within 5 minutes of signature
- Average reporting time <5 minutes per routine exam

---

### 5. Billing/Admin Journey UI

**Action:** Create CPT/ICD-10 coding suggestion panel and Analytics Dashboard

**Files:**
- `docs/screens/screen_billing_queue/default.html` - Billing queue with coding panel
- `docs/screens/screen_analytics_dashboard/default.html` - Analytics dashboard

**Details:**

#### AI-Powered Coding Assistance Panel
- **Billing Queue List (left side, 30% width):**
  - Filter controls:
    - Status dropdown (All, Awaiting Coding, Submitted, Denied)
    - Date range picker
    - Radiologist filter
    - Payer filter
  - Queue list items:
    - Patient name and MRN
    - Exam type
    - Report signed date
    - Status badge
  - Click item → Load coding panel (right side)
  
- **Coding Panel (right side, 70% width):**
  
  **Report Display Section:**
  - Full report text (scrollable)
  - Highlighted sections supporting AI code suggestions
  
  **CPT Code Suggestions Section:**
  - "Suggested CPT Codes" header
  - List of suggested codes:
    - Code number (large font): 72148
    - Description: "MRI Lumbar Spine Without Contrast"
    - Confidence badge:
      - High (>90%): Green badge "HIGH CONFIDENCE"
      - Medium (70-90%): Yellow badge "MEDIUM CONFIDENCE"
      - Low (<70%): Red badge "LOW CONFIDENCE"
    - Rationale text with highlighted report excerpt supporting the code
    - Expected reimbursement: "$450 (Medicare rate)"
    - Accept/Reject toggle (default: Accept if High confidence)
  
  **ICD-10 Code Suggestions Section:**
  - "Suggested ICD-10 Codes" header
  - List of suggested codes:
    - Code: M51.16
    - Description: "Intervertebral disc disorders with radiculopathy, lumbar region"
    - Confidence badge (same styling as CPT)
    - Rationale with highlighted report excerpt
    - Primary/Secondary designation radio buttons
    - Accept/Reject toggle
  
  **Compatibility Validation Section:**
  - "Code Compatibility Check" header
  - CPT-ICD-10 validation:
    - Green checkmark: "✓ ICD-10 codes support medical necessity for CPT 72148"
  - Payer rules check:
    - Green checkmark: "✓ No pre-authorization required for this payer"
    - Or warning icon: "⚠️ Pre-authorization required - Authorization #: [input field]"
  
  **Modifier Suggestions Section:**
  - "Recommended Modifiers" header
  - Checkbox list:
    - -26 Professional Component
    - -TC Technical Component
    - -59 Distinct Procedural Service
    - (etc.)
  
  **Manual Code Search:**
  - "Search CPT/ICD-10 Codes" search input (if AI suggestions incorrect)
  - Search results dropdown
  
  **Coding Actions:**
  - "Accept All Suggestions" button (primary action)
  - "Submit for Billing" button (secondary action, enabled after code selection)
  - "Save Draft" button
  
  **Coding Time Tracker:**
  - "Time on this report: 0:42" (live timer)
  - Target: <1 minute per report

#### Analytics Dashboard
- **Dashboard Header:**
  - "Operations Analytics" title
  - Date range selector (Last 7 days, Last 30 days, Last 90 days, Custom range)
  - Facility/Location filter (if multi-site)
  - Export button dropdown (PDF, Excel, CSV)
  - Schedule Email button → Opens dialog to set up automated delivery
  
- **Key Performance Indicators (KPI Cards Row):**
  
  **Exam Volume Card:**
  - Large number: 2,450
  - Trend indicator: ▲ 8% vs. prior period (green)
  - Sparkline chart (mini trend)
  - Breakdown pie chart (click to expand):
    - MRI 35%
    - CT 30%
    - X-Ray 25%
    - Ultrasound 10%
  
  **Report TAT Card:**
  - Routine TAT: 9.5 hours (target: <12 hours)
  - Status indicator: ✅ Meeting target (green)
  - STAT TAT: 28 minutes (target: <1 hour)
  - Status indicator: ✅ Meeting target (green)
  - Mini bar chart by radiologist
  
  **Modality Utilization Card:**
  - Overall: 76%
  - Target: >80%
  - Status indicator: ⚠️ Below target (yellow)
  - Breakdown:
    - MRI: 82% (green)
    - CT: 75% (yellow)
    - X-Ray: 68% (yellow)
    - Ultrasound: 71% (yellow)
  - Mini trend line
  
  **No-Show Rate Card:**
  - Overall: 12%
  - Target: <10%
  - Status indicator: ⚠️ Above target (red)
  - Breakdown by modality:
    - MRI: 15% (highest, red)
    - CT: 10% (yellow)
    - X-Ray: 8% (green)
    - Ultrasound: 9% (green)
  
  **Clean Claims Rate Card:**
  - First pass: 96%
  - Target: >95%
  - Status indicator: ✅ Meeting target (green)
  - Denial breakdown pie chart:
    - Coding errors 2%
    - Eligibility issues 1%
    - Other 1%
  
  **Revenue Metrics Card:**
  - Total collections: $1,125,000
  - Days in A/R: 28 days (target: <30, green ✅)
  - Trend: ▼ 2 days vs. prior period (green)
  
- **Detailed Analytics Sections (tabs or scrollable panels):**
  
  **No-Show Analysis Panel:**
  - Bar graph: No-show rate by modality
  - Time-of-day heatmap: Afternoon appointments show higher no-shows
  - Reminder impact chart:
    - With phone reminders: 8% no-show
    - Without reminders: 22% no-show
  - Recommendation card: "Implement automated SMS/email reminders 48h and 24h before appointment"
  
  **TAT Breakdown Panel:**
  - Line graph: Average TAT over last 30 days
  - Stage funnel chart:
    - Exam Complete → Images in PACS: 8 min ✓
    - Images in PACS → Radiologist Starts: 4.2 hours ⚠️ BOTTLENECK
    - Radiologist Starts → Report Signed: 12 min ✓
    - Report Signed → Result to EMR: 3 min ✓
  - Recommendation card: "Hire additional radiologist or implement teleradiology for overflow"
  
  **Referral Pattern Analysis Panel:**
  - Table: Top 10 referring physicians
    - Columns: Physician Name, Specialty, Exam Count, % of Total, Trend
    - Example row: Dr. Robert Johnson, Primary Care, 145 exams, 6%, ▲ 12%
  - Heatmap: Specialties (rows) vs. Modalities (columns)
    - Color intensity = volume
    - Orthopedics heavily uses MRI (dark blue)
    - Primary Care balanced across all modalities (medium blue)
    - Neurology heavily uses MRI/CT (dark blue)
  - Insight card: "Top 20 physicians generate 40% of exam volume - prioritize relationship management"
  
  **Radiologist Productivity Panel:**
  - Table: Radiologist performance metrics
    - Columns: Radiologist Name, Exams/Day, Avg TAT (min), Clean Claim Rate
    - Example rows:
      - Dr. Singh: 95 exams/day, 10.2 min, 98% ✓ (green)
      - Dr. Nguyen: 88 exams/day, 11.5 min, 96% ✓ (green)
      - Dr. Patterson: 82 exams/day, 13.8 min, 94% ⚠️ (yellow)
  - Insight card: "Dr. Patterson may benefit from additional training or voice-to-text optimization"
  
  **Financial Performance Panel:**
  - Stacked bar chart: Revenue by modality over time (last 12 months)
  - Collections rate by payer table:
    - Medicare: 97% (green)
    - Commercial Insurance: 96% (green)
    - Medicaid: 89% (yellow)
    - Self-Pay: 62% (red)
  - Revenue trend line (total collections over time)
  
- **Drill-Down Functionality:**
  - Click any chart → Opens detail modal with underlying data table
  - Export detail data to CSV

**Success Criteria:**
- Coding time <1 minute per report (with AI assistance)
- Clean claims rate >95% on first submission
- Dashboard load time <3 seconds
- Real-time data refresh (every 5 minutes)
- Custom reports exportable (PDF, Excel, CSV)

---

## Testing Strategy

### Functional Testing
1. **Order Entry Flow:** Test order placement, AI appropriateness scoring (mock API), order submission, HL7 ORM generation
2. **Scheduling Flow:** Test patient search, calendar availability, AI suggestions, drag-and-drop booking, conflict detection
3. **Check-In Flow:** Test insurance eligibility verification (mock HL7 270/271), digital consent capture, DICOM MWL push
4. **Tech Workflow:** Test DICOM MWL query, worksheet completion, contrast documentation, adverse event alerting
5. **Radiologist Flow:** Test worklist filtering, AI triage prioritization, 3-pane layout loading, voice-to-text (mock API), report signing, HL7 ORU generation
6. **Billing Flow:** Test NLP coding suggestions (mock API), code acceptance, claim generation
7. **Analytics:** Test dashboard data loading, chart rendering, drill-downs, exports

### Integration Testing
1. **WebSocket Real-Time Updates:** Test order status changes, technologist notifications, radiologist alerts
2. **HL7 Integration:** Test ORM, ORU, ADT, 270/271 message generation and parsing (mock HL7 interface engine)
3. **DICOM Integration:** Test MWL server (mock), Storage Commitment, WADO image retrieval (mock PACS)
4. **AI Service Integration:** Test appropriateness API, triage API, coding API, voice-to-text API (all mocked during development)

### Accessibility Testing
1. **Keyboard Navigation:** Test all workflows using keyboard only (Tab, Enter, Arrow keys, Esc)
2. **Screen Reader:** Test with NVDA/JAWS (aria-labels, semantic HTML, focus management)
3. **Color Contrast:** Verify all text meets WCAG 2.1 AA ratio (4.5:1 normal text, 3:1 large text)
4. **Focus Indicators:** Verify visible focus rings on all interactive elements

### Responsive Design Testing
1. **Desktop:** Test at 1920x1080, 1366x768, 1280x720
2. **Tablet:** Test at 1024x768 (iPad), 768x1024 (iPad portrait)
3. **Mobile:** Test at 375x667 (iPhone), 360x640 (Android)
4. **3-Pane Layouts:** Test responsive behavior (collapse to tabs/accordion on smaller screens)

### Performance Testing
1. **Page Load Time:** Measure and verify <2s for dashboards, <3s for reporting interface
2. **WebSocket Latency:** Verify status updates arrive within 30 seconds
3. **AI API Response Time:** Verify appropriateness scoring <3s, coding suggestions <2s
4. **Voice-to-Text Latency:** Verify real-time transcription <500ms
5. **Dashboard Rendering:** Verify analytics dashboard loads in <3s with 30 days of data

---

## Common UI Components

### Navigation
- **Top Navigation Bar:**
  - Logo (left)
  - Role-based menu items (center):
    - Referring Physician: Orders, Order Tracker, Reports
    - Front Desk: Scheduling, Check-In, Patients
    - Technologist: Worklist, My Exams
    - Radiologist: Worklist, Reporting, Templates
    - Billing: Coding Queue, Claims, Reports
    - Admin: Analytics, Settings, Users
  - Notification bell icon with badge count (right)
  - User profile dropdown (right):
    - Name and role
    - Settings
    - Help
    - Logout

### Notification System
- **WebSocket Connection:**
  - Establish connection on login
  - Reconnect automatically on disconnect
  - Heartbeat every 30 seconds
  
- **Notification Types:**
  - Order status change (for Referring Physician)
  - Patient arrived (for Technologist)
  - Critical finding (for Radiologist)
  - Exam ready for reading (for Radiologist)
  - Report signed (for Referring Physician)
  
- **Notification UI:**
  - Toast notification (bottom-right corner, 5-second auto-dismiss)
  - Browser notification (if permission granted)
  - Badge count on navigation bell icon
  - Notification panel (click bell icon):
    - List of recent notifications
    - Mark as read
    - Clear all button

### Form Components
- **Input Fields:**
  - Label above input
  - Placeholder text for format guidance
  - Inline validation with error message below input
  - Red border for invalid, green checkmark for valid
  - Required fields marked with red asterisk
  
- **Dropdowns:**
  - Search-enabled for long lists
  - Keyboard navigation (Arrow keys, Enter)
  - Clear selection button
  
- **Date Pickers:**
  - Calendar popup
  - Keyboard input support (MM/DD/YYYY format)
  - Today shortcut button
  
- **Toggle Switches:**
  - On/Off states with color coding (green/gray)
  - Label to the right
  
- **Checkboxes and Radio Buttons:**
  - Large click target (44x44px minimum)
  - Label clickable
  
- **Buttons:**
  - Primary action: Blue background, white text, large
  - Secondary action: White background, blue border, medium
  - Destructive action: Red background, white text
  - Disabled state: Gray background, not clickable
  - Loading state: Spinner icon, "Processing..." text

### Status Badges
- **Color Coding:**
  - Red: Critical, Error, Inactive
  - Orange: Urgent, Warning
  - Yellow: Pending, Caution
  - Green: Success, Active, Complete
  - Blue: In Progress, Information
  - Gray: Low Priority, Neutral
  
- **Badge Styles:**
  - Rounded corners (4px border-radius)
  - Padding: 4px 8px
  - Font size: 12px, bold
  - Uppercase text

### Loading States
- **Skeleton Screens:**
  - Gray placeholder boxes for content loading
  - Pulsing animation
  
- **Spinners:**
  - Blue circular spinner for inline loading
  - "Loading..." text below spinner
  
- **Progress Bars:**
  - Blue progress indicator
  - Percentage display

### Empty States
- **Illustration + Message:**
  - Icon or small illustration
  - "No [items] found" message
  - Call-to-action button (e.g., "Add New Patient")

### Modals
- **Structure:**
  - Overlay (semi-transparent black)
  - Modal card (white background, centered)
  - Header with title and close button (X)
  - Body content (scrollable if needed)
  - Footer with action buttons (right-aligned)
  
- **Interaction:**
  - Escape key closes modal
  - Click overlay closes modal
  - Focus trapped within modal
  - Return focus to trigger element on close

### Tables
- **Structure:**
  - Header row with column labels
  - Sortable columns (click header, show arrow icon)
  - Hover state on rows (light gray background)
  - Clickable rows for detail view
  
- **Features:**
  - Pagination (if >100 rows)
  - Row selection checkboxes
  - Bulk actions (if row selection enabled)
  - Export button (CSV, Excel)

### Charts (for Analytics Dashboard)
- **Chart Types:**
  - Line charts: Trends over time (TAT, revenue, utilization)
  - Bar charts: Comparisons (no-show by modality, TAT by radiologist)
  - Pie charts: Proportions (exam breakdown by modality, denial reasons)
  - Heatmaps: Two-dimensional data (referral patterns, time-of-day no-shows)
  
- **Chart Features:**
  - Tooltips on hover (show exact values)
  - Legend (toggle series on/off)
  - Zoom and pan (for detailed views)
  - Export as image (PNG, SVG)
  - Color-blind friendly palettes

---

## Accessibility Requirements

### WCAG 2.1 Level AA Compliance

#### Perceivable
- **Text Alternatives (1.1.1):**
  - All images have alt text
  - Decorative images have empty alt (alt="")
  - Icons have aria-labels
  
- **Captions and Transcripts (1.2):**
  - N/A (no video/audio content)
  
- **Adaptable Content (1.3):**
  - Semantic HTML (header, nav, main, section, article, aside, footer)
  - Proper heading hierarchy (h1 → h2 → h3, no skipping)
  - Form labels properly associated (for/id or aria-labelledby)
  - ARIA landmarks (role="banner", "navigation", "main", "complementary", "contentinfo")
  
- **Color Contrast (1.4.3):**
  - Normal text: 4.5:1 minimum
  - Large text (18pt+ or 14pt+ bold): 3:1 minimum
  - UI components: 3:1 minimum
  - Test with WebAIM Contrast Checker

#### Operable
- **Keyboard Accessible (2.1):**
  - All functionality available via keyboard
  - Tab order follows logical flow
  - No keyboard traps
  - Bypass blocks (skip to main content link)
  
- **Enough Time (2.2):**
  - Session timeout warning (5-minute warning before 15-minute timeout)
  - "Extend Session" button on timeout warning
  - Auto-save prevents data loss
  
- **Seizures and Physical Reactions (2.3):**
  - No flashing content >3 times per second
  
- **Navigable (2.4):**
  - Page titles describe purpose
  - Link text is descriptive (avoid "click here")
  - Focus order is logical
  - Focus visible (outline: 2px solid blue)
  - Multiple ways to find pages (navigation, search)

#### Understandable
- **Readable (3.1):**
  - Language declared (lang="en")
  
- **Predictable (3.2):**
  - Navigation consistent across pages
  - Components behave predictably
  - No automatic changes on focus
  
- **Input Assistance (3.3):**
  - Error identification (inline validation)
  - Error suggestions (helpful messages)
  - Error prevention (confirmation dialogs for destructive actions)
  - Labels and instructions provided

#### Robust
- **Compatible (4.1):**
  - Valid HTML (no parsing errors)
  - ARIA attributes used correctly
  - Status messages announced (aria-live regions)

### Screen Reader Support
- **ARIA Labels:**
  - All icon buttons: aria-label="[action]"
  - All form inputs: aria-label or associated <label>
  - All navigation links: descriptive text or aria-label
  
- **ARIA Live Regions:**
  - Notifications: aria-live="polite" (non-critical updates)
  - Alerts: aria-live="assertive" (critical updates)
  
- **Focus Management:**
  - After modal opens: focus moves to modal
  - After modal closes: focus returns to trigger
  - After form submission: focus moves to success message or error summary

### Keyboard Shortcuts
- **Global:**
  - `/` : Focus search
  - `Esc` : Close modal/dialog
  - `?` : Show keyboard shortcuts help
  
- **Navigation:**
  - `Alt + 1-9` : Navigate to menu items
  
- **Radiologist Reporting:**
  - `Ctrl + S` : Save draft
  - `Ctrl + Enter` : Sign report (with confirmation)
  - `Ctrl + M` : Toggle microphone (voice-to-text)

---

## Responsive Design Considerations

### Breakpoints
- **Mobile:** 320px - 767px
- **Tablet:** 768px - 1023px
- **Desktop:** 1024px+

### Layout Adaptations

#### 3-Pane Layouts (Scheduling, Radiologist Reporting)
- **Desktop (1024px+):**
  - 3 panes side-by-side
  - Left pane: 25% width
  - Middle pane: 50% width
  - Right pane: 25% width
  - Panes resizable (drag divider)
  
- **Tablet (768px - 1023px):**
  - 2 panes visible, 1 collapsed
  - Toggle buttons to switch visible panes
  - OR tabs to switch between panes
  
- **Mobile (320px - 767px):**
  - 1 pane visible, others in tabs or accordion
  - Swipe to navigate between panes

#### Tables
- **Desktop:** Full table with all columns
- **Tablet:** Hide less important columns, add "View Details" button
- **Mobile:** Card-based layout instead of table

#### Navigation
- **Desktop:** Horizontal menu bar
- **Tablet/Mobile:** Hamburger menu (3-line icon) opens slide-out navigation

#### Forms
- **Desktop:** Multi-column layout (2-3 columns)
- **Tablet/Mobile:** Single-column layout, full-width inputs

#### Charts (Analytics Dashboard)
- **Desktop:** Multiple charts per row
- **Tablet:** 1-2 charts per row
- **Mobile:** 1 chart per row, scrollable

### Touch Targets
- **Minimum size:** 44x44px (iOS guideline)
- **Spacing:** 8px minimum between targets
- **Buttons:** Large enough for thumb tap

### Viewport Meta Tag
```html
<meta name="viewport" content="width=device-width, initial-scale=1.0">
```

---

## References

### PRD Sections
- Section 4.2: User Journeys (pages 10-50)
- Section 5: Functional Requirements (pages 51-90)
- Section 6.4: User Experience Requirements (pages 110-115)
- Section 6.1: HIPAA Compliance (pages 95-105)
- Section 6.2: Interoperability (HL7/DICOM/FHIR) (pages 105-110)

### Design Resources
- Material-UI: https://mui.com/ (React component library)
- Ant Design: https://ant.design/ (Alternative React component library)
- WCAG 2.1 Quick Reference: https://www.w3.org/WAI/WCAG21/quickref/
- WebAIM Contrast Checker: https://webaim.org/resources/contrastchecker/

### Healthcare Standards
- HL7 v2.x Messaging: https://www.hl7.org/implement/standards/product_brief.cfm?product_id=185
- DICOM Standard: https://www.dicomstandard.org/
- FHIR R4: https://hl7.org/fhir/R4/

---

## Next Steps

1. **UI Designer (Sarah) - Generate HTML Screens (W1d):**
   - Create all 13 HTML screens listed in Execution Steps
   - Ensure all screens follow Kannagi structure: `docs/screens/screen_[name]/default.html`
   - Include states.json for each screen if multiple states needed
   - Use inline styles only (no CSS classes)
   - Use semantic HTML5 elements
   - Add ARIA attributes for accessibility
   - Use {{SCREEN:screen_id}} template syntax for navigation links
   - Use {{ASSET:path}} template syntax for images

2. **System Architect (Bob) - Review UI Specifications (W1e):**
   - Review this research document
   - Design backend API endpoints to support UI workflows
   - Design WebSocket message formats for real-time updates
   - Design database schema for UI data requirements

3. **Frontend Engineer (Nandini) - Implement React Components (W3e-f):**
   - Convert HTML screens to React components
   - Implement WebSocket connections
   - Implement API integrations (mocked during development)
   - Implement responsive layouts

4. **Backend Engineer (Rion) - Implement API Endpoints (W4a-c):**
   - Implement order entry API
   - Implement scheduling API with conflict detection
   - Implement DICOM MWL server
   - Implement reporting API with voice-to-text integration
   - Implement billing API with NLP coding integration
   - Implement analytics API

5. **QA (Myra) - Test UI/UX (W4d-f, W5d-f, W6d-f):**
   - Functional testing of all workflows
   - Accessibility testing (WCAG 2.1 AA)
   - Responsive design testing (desktop/tablet/mobile)
   - Performance testing (load times, WebSocket latency)
   - Integration testing (HL7, DICOM, AI services)
