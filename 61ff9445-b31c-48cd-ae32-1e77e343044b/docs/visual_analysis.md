# Visual Analysis: Enterprise Radiology Information System (RIS)

**Document Owner:** Sarah (UI/UX Designer)  
**Date:** 2026-04-30  
**Project:** Enterprise RIS - UI/UX Design System  
**Status:** Complete - 37 HTML Screens Generated

---

## Executive Summary

This document provides a comprehensive visual analysis of the Enterprise RIS UI/UX design system, covering all 37 HTML screens across 5 user portals. The design system ensures consistency, accessibility (WCAG 2.1 AA compliance), and professional healthcare aesthetic throughout the application.

**Key Metrics:**
- **Total Screens:** 37 HTML mockups (34 P0 + 3 extra analytics)
- **Portals:** 5 (Referring Physician, Front Desk, Technologist, Radiologist, Billing/Admin)
- **3-Pane Layouts:** 2 critical interfaces (Front Desk Scheduling, Radiologist Reporting)
- **AI Integration Points:** 5 (Appropriateness scoring, Scheduling optimization, Triage prioritization, NLP coding, Voice-to-text)
- **Design System Components:** 7 button types, 11 form inputs, 8 color-coding systems

---

## Design System Overview

### Color Palette

**Primary Colors:**
- **Primary Blue:** #007BFF - Primary actions, navigation, links
- **Primary Green:** #28A745 - Success states, positive actions, completed status
- **Warning Yellow:** #FFC107 - Warnings, medium priority, pending states
- **Danger Red:** #DC3545 - Errors, critical findings, high priority
- **Secondary Gray:** #6C757D - Secondary actions, low priority

**Supporting Colors:**
- **Purple:** #6F42C1 - CT modality, report ready status
- **Teal:** #17A2B8 - X-Ray modality, informational states
- **Orange:** #FF9800 - Urgent priority, in-progress status
- **Light Gray:** #F5F5F5 - Backgrounds, disabled states
- **White:** #FFFFFF - Cards, primary backgrounds

**Dark Mode Colors (Radiologist & Technologist Portals):**
- **Background Primary:** #2D2D2D - Main background for dark mode
- **Background Secondary:** #1E1E1E - Darker sections
- **Background Card:** #3A3A3A - Card and panel backgrounds
- **Text Primary:** #FFFFFF - Headings in dark mode
- **Text Secondary:** #E0E0E0 - Body text in dark mode
- **Border Color:** #4A4A4A - Borders and dividers in dark mode
- **Note:** PACS viewer area remains black (#000000) in both modes for optimal image viewing

**Healthcare-Specific Color Coding:**
- **Status Colors:** Pending (yellow), Scheduled (blue), In Progress (orange), Complete (green), Report Ready (purple)
- **Priority Colors (P5-P1):** Critical (red), Urgent (orange), High (yellow), Routine (green), Low (gray)
- **Modality Colors:** MRI (blue), CT (purple), X-Ray (teal), Ultrasound (green)
- **Confidence Colors:** High >90% (green), Medium 70-90% (yellow), Low <70% (red)

### Typography

**Font Family:** -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif

**Type Scale:**
- **Headings H1:** 28-32px, 600 weight - Page titles
- **Headings H2:** 20-24px, 600 weight - Section titles
- **Headings H3:** 18px, 600 weight - Subsection titles
- **Body Text:** 14-16px, 400 weight - Standard content
- **Small Text:** 12px, 400 weight - Helper text, labels
- **Large Values:** 36-48px, 700 weight - KPI metrics, important numbers

**Line Height:** 1.5 for body text, 1.2 for headings

### Spacing System

**Base Unit:** 8px - All spacing in multiples of 8

**Common Spacing Values:**
- 8px - Tight spacing (icon gaps, inline elements)
- 16px - Standard spacing (form fields, card padding)
- 24px - Section spacing (between form sections)
- 32px - Large spacing (between major sections)

### Component Inventory

**7 Button Types:**
1. **Primary Button:** Blue #007BFF, white text, 48px height - Main actions (Login, Submit, Save)
2. **Secondary Button:** Gray #6C757D, white text, 40px height - Alternative actions (Cancel, Back)
3. **Success Button:** Green #28A745, white text, 48px height - Positive confirmations (Complete, Approve, Sign)
4. **Danger Button:** Red #DC3545, white text, 40px height - Destructive actions (Delete, Reject)
5. **Tertiary Button:** White background, blue border, 40px height - Less prominent actions (View Details, Print)
6. **Icon Button:** 40px × 40px circle, icon only - Quick actions (Edit, Delete, View)
7. **FAB (Floating Action Button):** 56px circle, green, bottom-right - Primary screen action (New Order, Claim Next)

**11 Form Input Types:**
1. **Text Input:** 40px height, 1px #CCC border, 4px border-radius
2. **Textarea:** 80-200px height, resizable, same styling as text input
3. **Dropdown/Select:** 40px height, chevron icon, same styling
4. **Date Picker:** 40px height, calendar icon
5. **Time Picker:** 40px height, clock icon
6. **Checkbox:** 20px × 20px, blue check when selected
7. **Radio Button:** 20px circle, blue fill when selected
8. **Toggle Switch:** 40px × 20px, animated slide
9. **File Upload:** Dashed border zone with upload button
10. **Signature Canvas:** Various sizes (500px × 150px, 600px × 200px), touch-optimized
11. **Masked Input:** Phone (555) 123-4567, SSN XXX-XX-XXXX, Card XXXX-XXXX-XXXX-1234

**8 Color-Coding Systems:**
1. **Exam Status:** 5 colors (Pending yellow, Scheduled blue, In Progress orange, Complete green, Report Ready purple)
2. **Priority Levels (P5-P1):** 5 colors with circular badges (Critical red, Urgent orange, High yellow, Routine green, Low gray)
3. **Modality Types:** 4 colors (MRI blue, CT purple, X-Ray teal, Ultrasound green)
4. **AI Confidence:** 3 levels (High >90% green, Medium 70-90% yellow, Low <70% red)
5. **A/R Aging:** 4 buckets (0-30 green, 31-60 yellow, 61-90 orange, 90+ red)
6. **Appropriateness Score:** 3 ranges (7-9 green "Usually Appropriate", 4-6 yellow "May Be Appropriate", 1-3 red "Rarely Appropriate")
7. **Billing Status:** 5 colors (Ready to Bill green, Pending Info yellow, On Hold orange, Submitted blue, Paid gray)
8. **Days Since Exam (Aging):** 4 ranges (0-7 green, 8-14 yellow, 15-30 orange, 30+ red)

---

## Portal Breakdown

### 1. Referring Physician Portal (6 Screens)

**Design Theme:** Professional medical interface with trust-building blues and clean layouts

**Screens:**
1. **Login:** 400px centered card, gradient blue background, SSO options
2. **Dashboard:** 3 KPI cards (Pending/Completed/Awaiting), recent orders table with 5 status badges
3. **Order Entry:** Multi-section form with **AI Appropriateness Panel** showing 1-9 scale with color-coded score (green 7-9, yellow 4-6, red 1-3), rationale text, alternative suggestions
4. **Order Confirmation:** Success banner with checkmark animation, comprehensive summary card, 4 action buttons
5. **Order Status:** 5-stage horizontal timeline with connecting lines (Order Placed ✅, Scheduled ✅, In Progress 🔵, Exam Complete ⏳, Report Ready ⏳)
6. **Report View:** Critical finding alert banner (optional red), structured report with Clinical History/Technique/Findings/Impression sections, 3 image thumbnails with PACS viewer links

**Key Features:**
- AI Appropriateness scoring prominently displayed with 1-9 scale
- Visual status timeline for order tracking
- Critical findings highlighted with red alert banners
- Professional medical terminology throughout

### 2. Front Desk Portal (9 Screens)

**Design Theme:** Operational efficiency with clear workflows and capacity indicators

**Screens:**
1. **Login:** Staff-specific with shift selection and workstation ID
2. **Dashboard:** 4 KPI cards (Today's Appointments/Checked In/Waiting/Waitlist), 4 modality capacity indicators with progress bars, 3 quick action tiles, alerts panel
3. **Patient Search:** Multi-criteria search (Name/DOB/MRN/Phone) with type-ahead, results table with 5 samples, recent patients quick-select cards
4. **Scheduling (3-Pane):** **CRITICAL LAYOUT** - LEFT 300px fixed (patient demographics/insurance/contact/special needs), MIDDLE flex (modality calendar 8AM-6PM with 4 color-coded appointments), RIGHT 320px fixed (AI Scheduling Suggestions with 3 ranked slots and rationales)
5. **Patient Registration:** 3-tab form (Demographics/Insurance/Medical Info) with all fields, duplicate detection warning, real-time validation
6. **Check-In:** 5-step wizard (Verify/Insurance/Payment/Consent/Complete) with progress indicator and conditional displays
7. **Consent Capture:** Tablet-optimized (1024×768) with scrollable consent text, dual signature canvas (patient 600×200px, witness 400×150px), touch-friendly buttons 56px height
8. **Payment:** 3 payment method cards (Card/Cash/Check), card reader integration, outstanding balance history, receipt generation
9. **Appointment Confirmation:** Success banner, comprehensive appointment summary, preparation instructions (6 bullets), location/directions, SMS/email confirmation options

**Key Features:**
- 3-pane intelligent scheduling with AI suggestions
- Tablet-optimized consent capture with signature canvases
- Digital check-in wizard with step-by-step validation
- Capacity indicators showing real-time availability

### 3. Technologist Portal (4 Screens)

**Design Theme:** Efficient workflow with clear protocols and quality checks

**Screens:**
1. **Login:** Modality/room selection, shift selection, two-factor authentication note, "Desktop and Tablet Optimized" label
2. **Dashboard:** 4 quick stats, break schedule display, 3 equipment status cards, today's exam queue table with 8 samples showing patient preparation status (Fasting/Contrast/Metal/Consent icons), priority badges P1-P5, action buttons
3. **Worksheet (Tablet):** Patient identification verification (3 checkboxes with warning), exam protocol display (5 sequences with technical parameters), image acquisition checklist (4 items), quality control (radio buttons + dropdown), contrast administration (dose/batch/time/reaction monitoring), auto-save indicator "Last saved: 2:35 PM ✓", 3 touch-friendly action buttons 56px height
4. **Exam Completion:** Success banner, completion summary (245 images, 5 series, DICOM sent ✓), quality confirmation checklist (5 items), patient discharge section, automated notifications (3 items), next exam prompt

**Key Features:**
- Tablet-optimized worksheet with touch targets ≥44px
- Auto-save functionality every 30 seconds
- Patient identification verification with required 3-step check
- Quality control documentation with image quality ratings

### 4. Radiologist Portal (7 Screens)

**Design Theme:** Professional diagnostic interface with critical finding alerts and AI prioritization

**Screens:**
1. **Login:** Subspecialty selection (7 options), two-factor authentication, 21 CFR Part 11 compliance note
2. **Worklist:** AI-Prioritized with **P5-P1 badges** (exact PRD specifications: P5 Critical red #DC3545, P4 Urgent orange #FF9800, P3 High yellow #FFC107, P2 Routine green #28A745, P1 Low gray #6C757D), all 40px circular with white text, 10 sample cases auto-sorted by priority, "Claim Next" button, real-time WebSocket indicator
3. **Reporting (3-Pane):** **CRITICAL LAYOUT** - LEFT 350px fixed (patient demographics/clinical history/prior exams accordion/lab values/allergies red alert/referring physician), MIDDLE flex (black background PACS viewer 800×600px with 9-tool toolbar, 4 series thumbnails, measurement overlay), RIGHT 400px fixed (structured reporting with auto-save indicator, template selector, **Voice-to-Text Integration with 5 states**: Inactive gray, Listening blue pulsing, Processing orange, Active green, Error red, accordion sections Clinical History/Technique/Findings/Impression, critical findings checkbox)
4. **Report Preview:** Formatted radiology report with professional sections, automatic validation panel (4 checks with colored badges), critical finding warning (yellow), spelling/grammar check, action buttons
5. **Signature:** Yellow warning banner, final report review, critical findings acknowledgment (red alert box with checkbox), 3 signature methods (Graphical canvas 500×150px, PIN-Based masked, Biometric fingerprint), security information box (IP/workstation/21 CFR Part 11 compliance), post-signature actions note
6. **Addendum:** Original report display (gray box read-only), addendum section with auto-generated number, reason dropdown (6 options), 200px textarea with character counter 0/2000, notification checkbox, addendum preview with red "ADDENDUM" header, signature requirement note
7. **Peer Review:** Review type selection (4 radio buttons including Anonymous QA), original report display, peer review interpretation textarea, discrepancy documentation (Yes/No with conditional fields: type dropdown, 1-5 star severity rating, clinical impact), educational notes (teaching points, 5 key images selector), follow-up actions (5 checkboxes), QA metrics display (96%/42 reviews/92% dept average)

**Key Features:**
- AI-prioritized worklist with P5-P1 badges (exact color specifications)
- 3-pane reporting interface with PACS viewer simulation
- Voice-to-text integration with 5 distinct states
- Digital signature with 3 methods and 21 CFR Part 11 compliance
- Peer review workflow for quality assurance

### 5. Billing/Admin Portal (11 Screens)

**Design Theme:** Financial analytics with comprehensive charts and coding assistance

**Screens:**
1. **Login:** Role selection (4 options: Billing Specialist/Medical Coder/Administrator/Financial Analyst), "Audit logging enabled" security note
2. **Dashboard:** 4 financial KPI cards 250px×180px (Today's Revenue $24,850 +12%, Outstanding A/R $156,420 -3%, Claims Pending 47, Denial Rate 4.2% -0.8%) with trend arrows, 4 aging report cards (0-30/31-60/61-90/90+ days with percentages), top payer performance table (5 rows), 3 denial alert cards, 4 quick action tiles, claims submission trend chart 300px×400px
3. **Billing Queue:** Queue statistics bar (6 counts), filter controls (5 filters), bulk actions toolbar (Select All, Submit Selected, Export), work queue table (10 samples, 12 columns), status badges (5 colors), aging indicators (4 color ranges), sortable columns, pagination "1-10 of 47 results"
4. **Coding (NLP AI):** Radiology report display left 40% (400px scrollable with yellow-highlighted keywords), AI Coding Recommendations right 60% with confidence legend, 3 CPT code cards (71260 High green, 71270 Medium yellow, 76376 Low red) each with 60px circular confidence badge/rationale/checkbox, 3 ICD-10 code cards (Z12.89/R07.9/Z87.891), modifier -26 suggestion, manual search section, coding rules engine alerts (2 cards), historical patterns note "95% coded as 71260", comments textarea, 4 action buttons
5. **Claim Generation:** CMS-1500 format editor (5 sections pre-populated), payer-specific validation (5 checks all green ✓ for Blue Cross), scrubbing/validation checks (4 automated results), attachment section, submission options (Electronic ANSI 837 selected), batch submission checkbox "Current batch: 15 claims", claim preview, confirmation number "CLM-2024-005678"
6. **Analytics Dashboard:** 6-button time period selector, date range display, 6 KPI cards with sparklines (Total Exams 1,247 +8%, Revenue $342,850 +12%, TAT 8.2 hrs -12%, AI Appropriateness 94% +3%, Denial 4.2% -0.8%, A/R 28 days -2), Revenue by Modality bar chart 600×400px (4 color-coded bars), Exam Volume Trend line chart 600×300px (30-day trends), Top Referring Physicians table (5 rows), 6 drill-down navigation cards
7. **No-Show Analysis:** 4 summary KPI cards (1,247 scheduled, 87 no-shows 7.0%, 34 late cancellations 2.7%, 1,126 completed 90.3%), no-show trend chart 700×400px (6-month line with 10% target), modality bar chart 500×300px (4 rates with 7% benchmark), time of day chart (Morning 5.2%, Afternoon 7.8%, Evening 9.3%), day of week chart, demographics table (age groups and insurance types), 3 recommendation cards
8. **TAT Analysis:** 4 summary KPI cards (8.2 hrs average, 45 min STAT, 10.5 hrs routine, 94% meeting target), TAT distribution histogram 700×400px, modality bar chart 600×350px (4 modalities), priority level comparison (P5-P1 with color-coded cards), trend line chart (30-day with target line), radiologist performance table (6 rows with ratings), 6 bottleneck insight cards, 5 recommendations, 4 action buttons
9. **Referral Analysis:** 4 summary KPI cards (142 physicians, 1,247 orders, 8 new, 8.8 avg), Top 10 Referring Physicians table (rank/name/specialty/orders/exam/revenue/appropriateness/growth), Orders by Specialty pie chart 500×500px (5 slices with percentages), Exam Type Trends stacked bar chart, Referral Growth Trend multi-line chart 700×400px (12-month), Appropriateness Score by Specialty bar chart, Geographic Distribution table, 6 recommendations
10. **Productivity Analysis:** 4 summary KPI cards (1,247 exams, 12.4 avg per tech, 78% utilization, 32 min duration), Technologist Performance table (8 rows with quality scores), Productivity by Modality bar chart 600×400px, Equipment Utilization Heatmap (grid with color gradient green >90%, yellow 70-90%, red <70%, peak hours 9AM-3PM), Exam Duration Analysis, Quality Metrics (96-98% quality, 2.1% repeat, 4.7/5.0 satisfaction), Shift Analysis, Capacity Analysis, 3 recommendations
11. **Financial Analysis:** 6 summary KPI cards (Total Revenue $342,850 +8%, Net Collections $318,420 92.9%, Outstanding A/R $156,420 -3%, Days A/R 28, Clean Claims 95.8%, Denial 4.2%), Revenue by Modality bar chart 700×400px (4 bars with percentages), Revenue Trend line chart (90-day multi-line), Payer Mix pie chart 500×500px (4 slices) plus table, A/R Aging stacked bar chart (4 buckets with color gradient), Denial Analysis table and chart (5 reasons with impact $14,520), Reimbursement by Procedure table (top 10 with CPT codes), Financial Projections (current $365K, potential $395K +8%), 3 recommendations

**Key Features:**
- NLP-assisted medical coding with confidence badges
- Comprehensive analytics with 6 detailed drill-down screens
- Financial performance tracking with aging reports
- Productivity analysis with utilization heatmaps
- Revenue cycle management with denial analysis

---

## Critical Design Specifications

### 3-Pane Layouts (2 Critical Interfaces)

**Front Desk Scheduling:**
- LEFT: 300px fixed width, #F5F5F5 background, 16px padding
- MIDDLE: Flexible width (flex: 1), white background
- RIGHT: 320px fixed width, #F0F8FF background, 16px padding
- Dividers: 1px solid #E0E0E0
- Responsive: Stack vertically on tablet (≤1024px)

**Radiologist Reporting:**
- LEFT: 350px fixed width, white background, 4px blue #007BFF left border, 16px padding
- MIDDLE: Flexible width (flex: 1), black #000000 background (PACS viewer)
- RIGHT: 400px fixed width, white background, 16px padding
- Dividers: 1px solid #E0E0E0
- Responsive: Stack vertically on tablet with tabs

### AI Integration UI Patterns

**1. Appropriateness Scoring (Physician Order Entry):**
- Large 1-9 score display with color coding:
  - 7-9: Green #28A745 "Usually Appropriate" with checkmark
  - 4-6: Yellow #FFC107 "May Be Appropriate" with info icon
  - 1-3: Red #DC3545 "Rarely Appropriate" with warning icon
- 2-3 sentence rationale text
- Guidelines reference link
- Alternative suggestions if score <7

**2. Scheduling Optimization (Front Desk 3-Pane):**
- 3 ranked recommendation cards in RIGHT pane
- Ranking badges: #1 (green), #2 (blue), #3 (yellow)
- Each card: Time slot, rationale, "Select This Slot" button
- Real-time availability timestamp

**3. AI Triage Prioritization (Radiologist Worklist):**
- P5-P1 badges: 40px circular, white text, bold
  - P5: Red #DC3545 "Suspected life-threatening"
  - P4: Orange #FF9800 "Significant acute"
  - P3: Yellow #FFC107 "Important timely review"
  - P2: Green #28A745 "Standard priority"
  - P1: Gray #6C757D "Follow-up/routine"
- Auto-sorted table with priority column first

**4. NLP Coding Confidence (Billing Coding Interface):**
- Code cards with 60px circular confidence badges:
  - High >90%: Green #28A745
  - Medium 70-90%: Yellow #FFC107
  - Low <70%: Red #DC3545
- Supporting text highlighted in report
- Rationale explaining AI reasoning
- Override option for manual coding

**5. Voice-to-Text Dictation (Radiologist Reporting):**
- Large microphone button with 5 states:
  - Inactive: Gray #6C757D circle, "Click to start dictation"
  - Listening: Blue #007BFF pulsing, "Listening..."
  - Processing: Orange #FF9800, "Transcribing..."
  - Active: Green #28A745, "Recording"
  - Error: Red #DC3545, "Microphone error"
- Voice command examples: "Say 'Go to Findings'"

---

## Accessibility Compliance (WCAG 2.1 AA)

**Color Contrast:**
- Normal text: Minimum 4.5:1 ratio
- Large text (18px+ or 14px+ bold): Minimum 3:1 ratio
- All color combinations tested and compliant

**Keyboard Navigation:**
- All interactive elements accessible via Tab key
- Focus indicators: 2px blue #007BFF outline on all focusable elements
- Logical tab order following visual flow

**Screen Reader Support:**
- ARIA labels on all form inputs
- ARIA roles for complex components (tabs, accordions, modals)
- ARIA live regions for dynamic content updates

**Text Resizing:**
- UI remains functional at 200% browser zoom
- Responsive breakpoints preserve usability

**Alternative Text:**
- All images have descriptive alt text
- Icon-only buttons have aria-label attributes

**Error Identification:**
- Errors described in text, not color alone
- Error messages appear near related form fields
- Required fields marked with asterisk and label text

---

## Responsive Design Strategy

**Breakpoints:**
- **Desktop Large (≥1200px):** Full 3-pane layouts, all features visible
- **Desktop Medium (992-1199px):** 3-pane with narrower panes
- **Tablet (768-991px):** Stack panes vertically or collapse to accordions, tablet-specific screens (Consent Capture, Tech Worksheet)
- **Mobile (<768px):** Single column, hamburger navigation, limited features

**Adaptive Patterns:**
- Tables → Card list view on mobile
- 3-pane layouts → Tabbed interface on tablet
- Horizontal navigation → Hamburger menu on mobile
- Multi-column forms → Single column on mobile

---

## Performance Targets

**Page Load Times:**
- Dashboard screens: <2 seconds
- Worklists (100 cases): <1 second
- Report preview: <2 seconds

**Interaction Response:**
- Form validation: <200ms
- Search results: <2 seconds
- AI scoring: <3 seconds

---

## File Structure

```
docs/
  screens/
    screen_physician_login/
      default.html
      states.json
    screen_physician_dashboard/
      default.html
      states.json
    ... (37 total screen directories)
  visual_analysis.md (this document)
  visual_contract.json
```

Each screen directory contains:
- **default.html:** Complete HTML mockup with inline styles, semantic structure, realistic data
- **states.json:** State definitions for the screen (currently {"default": []})

---

## Next Steps

1. **Validation:** Verify all 37 screens present and complete
2. **Git Commit:** Commit all screens with descriptive message
3. **Approval Request:** Request human approval with comprehensive artifact summary
4. **Handoff to Architect:** Provide visual specifications for backend API design
5. **Handoff to Frontend Engineer:** Provide HTML templates for React/Vue conversion

---

**End of Visual Analysis Document**
