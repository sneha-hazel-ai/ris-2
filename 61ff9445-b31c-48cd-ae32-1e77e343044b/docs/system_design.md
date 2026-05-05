# System Design: Enterprise Radiology Information System (RIS)

**Version:** 1.0  
**Date:** April 30, 2026  
**Author:** Bob (System Architect)  
**Status:** Draft - Awaiting Approval

---

## 1. Scope & Goals

### 1.1 Project Scope

This system design document describes the architecture for an **Enterprise Radiology Information System (RIS)** targeting **outpatient imaging centers**. The system enables end-to-end radiology workflow management from order entry through billing, with integrated AI-powered clinical decision support and HIPAA-compliant security.

### 1.2 P0 Requirements (MVP Scope)

The following features constitute the **Minimum Viable Product** for a **2-week demonstration deployment**:

#### Core User Journeys (P0)
1. **Order Entry** (Referring Physician)
   - Patient search and selection
   - Imaging order creation with clinical indication
   - AI-powered appropriateness check (ACR Select-style scoring)
   - HL7 ORM^O01 message generation and transmission

2. **Appointment Scheduling** (Front Desk Administrator)
   - Real-time insurance eligibility verification (HL7 270/271)
   - Appointment slot management with resource allocation
   - DICOM Modality Worklist (MWL) generation
   - Patient check-in workflow

3. **Exam Performance** (Technologist)
   - DICOM MWL query from modality (zero typing)
   - Exam documentation and protocol capture
   - DICOM C-STORE image reception and storage
   - Automatic worklist addition with AI triage

4. **Report Creation** (Radiologist)
   - AI-prioritized worklist (P5 Critical → P1 Low)
   - Embedded DICOM viewer (Osimis/Orthanc)
   - Voice-to-text dictation (AWS Transcribe Medical)
   - NLP-powered CPT/ICD-10 coding suggestions
   - Digital signature and report finalization
   - HL7 ORU^R01 transmission to referring physician EMR

5. **Billing & Analytics** (Billing Specialist)
   - Automatic invoice generation from signed reports
   - CPT/ICD-10 code validation
   - Basic financial analytics dashboard

#### Technical Requirements (P0)
- **HL7 v2.x Integration**: ORM^O01, ORU^R01, ADT^A04, QBP^Q11/RSP^K11 (270/271 eligibility)
- **DICOM Integration**: MWL C-FIND, Storage C-STORE, Query/Retrieve C-FIND/C-MOVE, DICOM Web WADO-RS
- **AI Features**: 
  - Appropriateness check engine (1-9 scoring, <3 second response)
  - Triage engine for worklist prioritization (P5-P1 scoring, keyword + computer vision)
  - NLP medical coding (BioBERT-based CPT/ICD-10 extraction)
- **HIPAA Compliance**: 
  - Encryption at rest (field-level AES-256 for PHI)
  - Encryption in transit (TLS 1.3 for all connections)
  - Comprehensive audit logging (6-year retention)
  - Role-based access control (7 roles, 60+ permissions)
- **External Integrations**:
  - Insurance eligibility API (Change Healthcare clearinghouse)
  - Voice-to-text service (AWS Transcribe Medical)
- **User Management**: JWT authentication, MFA for privileged users, 15-minute session timeout

### 1.3 Non-Goals (P1+ Features - Explicitly Excluded from MVP)

The following features are **out of scope** for the initial MVP and deferred to future phases:

- **P1 Features**:
  - Mobile applications (iOS/Android for referring physicians or technologists)
  - Patient portal for appointment booking and report access
  - Billing claims submission (837 institutional/professional claims)
  - Advanced analytics dashboards with business intelligence
  - Multi-facility support with centralized administration
  - Real-time critical findings notification system
  - Peer review workflow for report quality assurance
  - Teaching file management with de-identification

- **P2+ Features**:
  - Integration with external PACS systems
  - Teleradiology platform with subspecialty routing
  - Voice recognition for structured reporting templates
  - Integration with dose monitoring systems
  - Quality assurance tracking (ACR accreditation metrics)
  - Research database with anonymization pipeline

### 1.4 Success Criteria

The system will be considered successful if it demonstrates:

1. **Functional Completeness**: All 5 P0 user journeys executable end-to-end
2. **Performance**: 
   - Page load times <2 seconds (95th percentile)
   - AI appropriateness check <3 seconds (cache hit <50ms)
   - AI triage scoring <3 seconds total
   - System uptime 99.9% during demo period
3. **Compliance**: Passes HIPAA security assessment (encryption, audit logs, access controls)
4. **Interoperability**: Successfully exchanges HL7/DICOM messages with test EMR and modalities
5. **Usability**: Positive feedback from user acceptance testing with radiologists and staff

---

## 2. Requirements Analysis

### 2.1 Data Requirements

#### 2.1.1 Core Data Entities

| Entity | Key Attributes | Volume (Annual) | Retention |
|--------|---------------|-----------------|-----------|
| **Patient** | Demographics, MRN, Insurance, Contact Info, Medical History | 10,000 new patients | Indefinite (6+ years) |
| **Order** | Accession Number, Exam Type, Clinical Indication, Appropriateness Score, Status | 25,000 orders | 7 years |
| **Appointment** | Scheduled DateTime, Modality, Room, Status, Check-in Time | 25,000 appointments | 2 years |
| **Exam** | Study UID, Series Count, Image Count, Protocol, Tech Notes, AI Priority | 25,000 exams | 7 years |
| **Report** | Report Text, CPT Codes, ICD-10 Codes, Signature, Transmission Status | 25,000 reports | 7 years |
| **Invoice** | Line Items, Total Amount, Insurance Claims, Payment Status | 25,000 invoices | 7 years (IRS) |
| **User** | Credentials, Role, MFA Secret, Session History, License Number | 100 users | Indefinite |
| **Audit Log** | User ID, Action, Resource, PHI Flag, IP Address, Timestamp | 2M+ events/year | 6 years (HIPAA) |

#### 2.1.2 Protected Health Information (PHI)

The following data elements are classified as **PHI under HIPAA** and require encryption:

- **Direct Identifiers**: Patient name, MRN, SSN, insurance policy number, email, phone, address, date of birth
- **Clinical Data**: Medical history, clinical indications, diagnoses (ICD-10), radiology reports, DICOM images
- **Financial Data**: Insurance information, billing records, payment details

**Encryption Requirements**:
- **At Rest**: Field-level encryption with Fernet (AES-256) for SSN, insurance numbers, MFA secrets
- **In Transit**: TLS 1.3 for all API calls, database connections, HL7 messages, DICOM transmissions

#### 2.1.3 Data Relationships

```
Patient (1) ──< (M) Order ──< (M) Exam ──< (1) Report
   │                            │
   └──< (M) Appointment        └──< (M) Invoice
   │                            
   └──< (M) Insurance           
   │
   └──< (M) Consent
```

- One **Patient** can have many **Orders**, **Appointments**, **Insurance** records, **Consents**
- One **Order** can have many **Exams** (e.g., bilateral studies, multiple views)
- One **Exam** produces one **Report** (1:1 relationship)
- One **Report** generates one **Invoice** (1:1 relationship)

### 2.2 Integration Requirements

#### 2.2.1 HL7 v2.x Message Interfaces

| Message Type | Direction | Trigger Event | Purpose | Frequency |
|--------------|-----------|---------------|---------|-----------|
| **ORM^O01** | Outbound | Order created | Send imaging order to EMR/RIS | 100/day |
| **ORU^R01** | Outbound | Report signed | Send finalized report to EMR | 100/day |
| **ADT^A04** | Inbound | Patient registered | Receive patient demographics from EMR | 40/day |
| **QBP^Q11** | Outbound | Eligibility check | Query insurance eligibility | 40/day |
| **RSP^K11** | Inbound | Eligibility response | Receive eligibility status | 40/day |

**HL7 Broker**: Mirth Connect 4.x with PostgreSQL backend for message persistence

#### 2.2.2 DICOM Services

| Service | SCP/SCU | Port | Purpose | Implementation |
|---------|---------|------|---------|----------------|
| **Modality Worklist (MWL)** | SCP | 4242 | Provide scheduled exams to modalities | Orthanc with PostgreSQL |
| **Storage (C-STORE)** | SCP | 4242 | Receive DICOM images from modalities | Orthanc with webhook |
| **Query/Retrieve (C-FIND/C-MOVE)** | SCP | 4242 | Query prior studies | Orthanc |
| **DICOM Web (WADO-RS)** | HTTP | 8042 | Browser-based image viewing | Orthanc Osimis Viewer |

**DICOM Server**: Orthanc 1.12+ with PostgreSQL backend, integrated with Exam Service via REST webhook

#### 2.2.3 External API Integrations

| Service | Provider | Protocol | Purpose | Cost Model |
|---------|----------|----------|---------|------------|
| **Insurance Eligibility** | Change Healthcare | HL7 270/271 over HTTPS | Real-time insurance verification | $0.20 per check |
| **Voice-to-Text** | AWS Transcribe Medical | WebSocket Streaming | Medical dictation transcription | $0.025 per minute |
| **NLP Coding** | Internal (BioBERT) | REST API | CPT/ICD-10 code suggestions | Free (self-hosted) |
| **AI Appropriateness** | Internal (Rule Engine) | REST API | Order appropriateness scoring | Free (self-hosted) |
| **AI Triage** | Internal (ML Model) | REST API | Worklist prioritization | Free (self-hosted) |

### 2.3 Performance Requirements

| Metric | Target | Measurement |
|--------|--------|-------------|
| **Page Load Time** | <2 seconds | 95th percentile for dashboard views |
| **API Response Time** | <500ms | 95th percentile for CRUD operations |
| **AI Appropriateness Check** | <3 seconds | End-to-end (cache hit <50ms) |
| **AI Triage Scoring** | <3 seconds | Keyword detection + computer vision |
| **DICOM Image Transmission** | ~15 minutes | 200 image study (10 min exam + 5 min transfer) |
| **Report Creation Workflow** | ~8 minutes | 5 min dictation + 3 min review/sign |
| **System Uptime** | 99.9% | Monthly availability SLA |
| **Concurrent Users** | 100 | Peak load during business hours |
| **Database Query Performance** | <100ms | Complex joins for worklist queries |

### 2.4 Security & Compliance Requirements

#### 2.4.1 HIPAA Security Rule Compliance

| Requirement | Implementation |
|-------------|----------------|
| **Administrative Safeguards** | Role-based access control (7 roles), user training documentation, incident response plan |
| **Physical Safeguards** | Cloud infrastructure with SOC 2 compliance (AWS/Azure), facility access controls |
| **Technical Safeguards** | TLS 1.3 encryption, field-level encryption (AES-256), audit logging, session management |
| **Breach Notification** | Automated alerting for suspicious access patterns, incident tracking system |

#### 2.4.2 Audit Logging Requirements

- **Scope**: All PHI access (create, read, update, delete), authentication events, configuration changes
- **Retention**: 6 years minimum per HIPAA
- **Integrity**: Append-only storage with SHA-256 hash chain for tamper detection
- **Searchability**: Full-text search by user, action, date range, resource type
- **Alerting**: Real-time alerts for failed logins (>3 attempts), after-hours access, VIP record access

#### 2.4.3 Data Retention Policy

| Data Type | Retention Period | Justification |
|-----------|-----------------|---------------|
| Patient Demographics | 6 years after last service | HIPAA minimum |
| Clinical Images (DICOM) | 7 years | State medical record laws |
| Radiology Reports | 7 years | Medical record retention |
| Audit Logs | 6 years | HIPAA requirement |
| Financial Records | 7 years | IRS requirement |

---

## 3. System Architecture

### 3.1 Architecture Pattern

**Microservices Architecture** with domain-driven design principles:

- **Service Decomposition**: Services aligned with bounded contexts (Patient, Order, Scheduling, Exam, Reporting, Billing)
- **Communication**: RESTful APIs (synchronous), Message Queue (asynchronous for event notifications)
- **Data Ownership**: Each service owns its database schema (no shared databases)
- **API Gateway**: Kong for centralized authentication, rate limiting, TLS termination
- **Service Discovery**: Kubernetes DNS or Docker Compose networking

### 3.2 Technology Stack

#### 3.2.1 Backend Technologies

| Component | Technology | Version | Justification |
|-----------|-----------|---------|---------------|
| **Application Framework** | FastAPI | 0.110+ | Async Python, automatic OpenAPI docs, high performance, Pydantic validation |
| **Database** | PostgreSQL | 15+ | ACID compliance, JSONB support, full-text search, spatial extensions, mature ecosystem |
| **Message Broker (HL7)** | Mirth Connect | 4.4+ | HL7 v2.x native support, JavaScript transforms, FHIR adapter, visual channel designer |
| **DICOM Server** | Orthanc | 1.12+ | Open-source, REST API, PostgreSQL backend, WADO-RS, Python plugin support |
| **Cache** | Redis | 7.2+ | In-memory key-value store for sessions, API response caching, pub/sub for real-time updates |
| **API Gateway** | Kong | 3.6+ | TLS termination, JWT validation, rate limiting, plugin ecosystem |
| **Authentication** | JWT (RS256) | - | Stateless token-based auth, asymmetric signing for security |
| **Task Queue** | Celery + RabbitMQ | 5.3+ / 3.12+ | Asynchronous task processing (AI triage, email notifications, report generation) |

#### 3.2.2 Frontend Technologies

| Component | Technology | Version | Justification |
|-----------|-----------|---------|---------------|
| **Framework** | React | 18+ | Component-based, large ecosystem, TypeScript support, excellent tooling |
| **Language** | TypeScript | 5.4+ | Type safety, improved developer experience, better refactoring |
| **Build Tool** | Vite | 5.2+ | Fast HMR, optimized production builds, modern ES modules |
| **State Management** | Zustand | 4.5+ | Lightweight, simple API, TypeScript-first, no boilerplate |
| **UI Components** | Tailwind CSS + shadcn/ui | - | Utility-first CSS, accessible components, customizable |
| **DICOM Viewer** | Osimis Web Viewer | (Orthanc) | Integrated with Orthanc, no separate deployment, supports MPR |

#### 3.2.3 AI/ML Technologies

| Component | Technology | Purpose |
|-----------|-----------|---------|
| **NLP Model** | BioBERT / ClinicalBERT | Medical text understanding for CPT/ICD-10 coding |
| **ML Framework** | PyTorch | Computer vision models for critical finding detection |
| **Model Serving** | FastAPI | REST API endpoints for model inference |

#### 3.2.4 Infrastructure

| Component | Technology | Purpose |
|-----------|-----------|---------|
| **Containerization** | Docker | Service isolation, consistent environments |
| **Orchestration** | Docker Compose (dev) / Kubernetes (prod) | Service orchestration, auto-scaling, health checks |
| **Cloud Provider** | AWS / Azure | RDS (PostgreSQL), ElastiCache (Redis), S3 (backups), KMS (encryption keys) |
| **Monitoring** | Prometheus + Grafana | Metrics collection, visualization, alerting |
| **Logging** | ELK Stack (Elasticsearch, Logstash, Kibana) | Centralized logging, log analysis |
| **Secrets Management** | AWS Secrets Manager / HashiCorp Vault | API keys, database credentials, encryption keys |

### 3.3 High-Level System Architecture

![High-Level Architecture](./architecture-high-level.mermaid)

**Diagram Reference**: See `docs/architecture-high-level.mermaid` for the complete system topology showing:
- 5 external systems (EMR, Modalities, Insurance Clearinghouse, AWS Services)
- 3 integration layer components (HL7 Broker, DICOM Server, MockServer for dev)
- Kong API Gateway with TLS termination
- 7 core microservices (Auth, Patient, Order, Scheduling, Exam, Reporting, Billing)
- 3 AI services (Appropriateness, Triage, NLP)
- Data layer (PostgreSQL, Redis, S3)
- 5 frontend portals (React SPAs)

### 3.4 Architecture Principles

1. **Separation of Concerns**: Each service has a single responsibility (Patient management, Order tracking, etc.)
2. **API-First Design**: All services expose RESTful APIs with OpenAPI documentation
3. **Stateless Services**: No server-side session state (JWT tokens for authentication)
4. **Eventual Consistency**: Asynchronous event propagation for non-critical updates
5. **Fail Fast**: Input validation at service boundaries, circuit breakers for external services
6. **Defense in Depth**: Security at multiple layers (network, API gateway, service, database)
7. **Observable Systems**: Structured logging, distributed tracing, metrics collection
8. **Infrastructure as Code**: All infrastructure defined in version control (Docker Compose, Kubernetes manifests)

---

## 4. Component Descriptions

### 4.1 Authentication & Authorization Service

**Port**: 5010  
**Technology**: FastAPI + PostgreSQL + Redis  
**Responsibility**: Centralized authentication, JWT token generation, role-based access control (RBAC), session management

#### Inputs
- Login credentials (email, password, optional MFA code)
- Refresh token for token renewal
- SSO assertions (SAML, OAuth2)

#### Outputs
- Access tokens (JWT, 1-hour expiry, RS256 signed)
- Refresh tokens (7-day expiry)
- User profile with role and permissions

#### Key Features
- **JWT Authentication**: RS256 asymmetric signing with RSA key pair
- **7 Role Definitions**: 
  - `REFERRING_PHYSICIAN`: Order creation, own order tracking
  - `FRONT_DESK_ADMIN`: Patient registration, scheduling, insurance verification
  - `TECHNOLOGIST`: Exam performance, DICOM worklist, documentation
  - `RADIOLOGIST`: Report creation/signing, worklist management, image viewing
  - `BILLING_SPECIALIST`: Invoice creation, claims, CPT/ICD-10 coding
  - `PRACTICE_MANAGER`: Operational oversight, analytics, user management
  - `SYSTEM_ADMINISTRATOR`: Full system access, configuration
- **Permission Matrix**: 60+ granular permissions (format: `resource:action` e.g., `reports:sign`, `patients:read`)
- **MFA Enforcement**: TOTP-based (Google Authenticator) required for Radiologist, Practice Manager, System Administrator
- **Session Management**: 15-minute inactivity timeout, 8-hour maximum session duration
- **SSO Integration**: SAML 2.0 and OAuth2/OIDC support for enterprise identity providers

#### Technology Choices
- **FastAPI**: Async framework for high-performance authentication endpoints
- **PostgreSQL**: User accounts, role assignments, session tracking
- **Redis**: Session storage for fast token validation
- **pyotp**: TOTP implementation for MFA
- **python-jose**: JWT encoding/decoding
- **passlib + bcrypt**: Password hashing

---

### 4.2 Patient Service

**Port**: 5002  
**Technology**: FastAPI + PostgreSQL  
**Responsibility**: Patient demographics, insurance information, medical history, consent management

#### Inputs
- Patient registration data (name, DOB, SSN, contact info, insurance)
- HL7 ADT^A04 messages from external EMR (via HL7 Broker)
- Patient search queries (MRN, name, DOB)

#### Outputs
- Patient demographics for other services
- Insurance information for scheduling and billing
- Medical history for clinical decision support

#### Data Schema
```sql
CREATE TABLE patients (
    patient_id UUID PRIMARY KEY,
    mrn VARCHAR(20) UNIQUE NOT NULL,
    first_name VARCHAR(100) NOT NULL,
    last_name VARCHAR(100) NOT NULL,
    ssn_encrypted TEXT,  -- Fernet encrypted
    date_of_birth DATE NOT NULL,
    gender VARCHAR(10),
    phone VARCHAR(20),
    email VARCHAR(255),
    address_line1 VARCHAR(255),
    address_line2 VARCHAR(255),
    city VARCHAR(100),
    state VARCHAR(2),
    zip_code VARCHAR(10),
    is_vip BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE insurance (
    insurance_id UUID PRIMARY KEY,
    patient_id UUID REFERENCES patients(patient_id),
    payer_id VARCHAR(50),
    payer_name VARCHAR(255),
    policy_number_encrypted TEXT,  -- Fernet encrypted
    group_number_encrypted TEXT,   -- Fernet encrypted
    subscriber_name VARCHAR(255),
    relationship_to_subscriber VARCHAR(50),
    effective_date DATE,
    termination_date DATE,
    is_primary BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT NOW()
);
```

#### Integration Points
- **HL7 Broker**: Receives ADT^A04 messages for patient updates
- **Order Service**: Provides patient demographics for order creation
- **Scheduling Service**: Provides insurance information for eligibility checks
- **Billing Service**: Provides insurance for claim submission

---

### 4.3 Order Service

**Port**: 5001  
**Technology**: FastAPI + PostgreSQL  
**Responsibility**: Imaging order creation, AI appropriateness check integration, HL7 ORM generation, order tracking

#### Inputs
- Order requests from referring physicians (exam type, clinical indication)
- Order status updates (scheduled, in progress, completed, cancelled)

#### Outputs
- HL7 ORM^O01 messages to external EMR
- Appropriateness scores (1-9 scale) with alternative exam suggestions
- Order tracking information for all users

#### Workflow
1. Physician creates order with exam type and clinical indication
2. Service calls **AI Appropriateness Service** (port 5000) for scoring
3. If score < 7 ("Usually Not Appropriate"), display warning with alternatives
4. Physician can override with justification
5. Order saved to database with appropriateness score
6. HL7 ORM^O01 message generated and sent to HL7 Broker
7. Order status tracked through lifecycle (Pending → Scheduled → In Progress → Completed)

#### Data Schema
```sql
CREATE TABLE orders (
    order_id UUID PRIMARY KEY,
    accession_number VARCHAR(50) UNIQUE NOT NULL,
    patient_id UUID REFERENCES patients(patient_id),
    ordering_physician_id UUID REFERENCES users(user_id),
    exam_type VARCHAR(100) NOT NULL,  -- e.g., "MRI Brain without contrast"
    clinical_indication TEXT NOT NULL,
    appropriateness_score INTEGER,  -- 1-9 from AI
    appropriateness_rationale TEXT,
    override_justification TEXT,  -- If physician overrides low score
    status VARCHAR(50) DEFAULT 'PENDING',
    priority VARCHAR(10) DEFAULT 'ROUTINE',  -- ROUTINE, URGENT, STAT
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);
```

#### Integration Points
- **AI Appropriateness Service**: gRPC call for scoring (3s timeout)
- **HL7 Broker**: Sends ORM^O01 messages
- **Scheduling Service**: Notifies when order ready for scheduling
- **Patient Service**: Fetches patient demographics

---

### 4.4 Scheduling Service

**Port**: 5003  
**Technology**: FastAPI + PostgreSQL + Redis  
**Responsibility**: Appointment slot management, insurance eligibility verification, DICOM Modality Worklist generation

#### Inputs
- Appointment scheduling requests (patient, exam type, preferred date/time)
- Insurance eligibility queries (patient, insurance, service date)
- Resource availability (modality rooms, equipment, technologists)

#### Outputs
- Scheduled appointments with confirmed insurance coverage
- DICOM MWL entries pushed to Orthanc
- Insurance eligibility results (copay, deductible, authorization required)

#### Workflow
1. Front desk selects patient and exam type from pending orders
2. Service queries **Insurance Clearinghouse API** (Change Healthcare) with HL7 270 message
3. Clearinghouse responds with 271 (eligibility status, copay, deductible, authorization)
4. Service displays available appointment slots based on modality availability
5. Front desk books appointment
6. Service generates DICOM MWL entry with patient demographics and exam details
7. MWL entry pushed to Orthanc via REST API for modality query

#### Data Schema
```sql
CREATE TABLE appointments (
    appointment_id UUID PRIMARY KEY,
    order_id UUID REFERENCES orders(order_id),
    patient_id UUID REFERENCES patients(patient_id),
    scheduled_datetime TIMESTAMP NOT NULL,
    modality VARCHAR(50) NOT NULL,  -- MRI, CT, X-Ray, Ultrasound
    room VARCHAR(50),
    assigned_technologist_id UUID REFERENCES users(user_id),
    status VARCHAR(50) DEFAULT 'SCHEDULED',
    check_in_time TIMESTAMP,
    eligibility_verified BOOLEAN DEFAULT FALSE,
    copay_amount DECIMAL(10,2),
    created_at TIMESTAMP DEFAULT NOW()
);
```

#### Integration Points
- **Insurance Clearinghouse**: HL7 270/271 via Mirth Connect
- **Orthanc DICOM Server**: Pushes MWL entries via REST API
- **Order Service**: Fetches pending orders for scheduling
- **Patient Service**: Fetches patient and insurance information

---

### 4.5 Exam Service

**Port**: 5004  
**Technology**: FastAPI + PostgreSQL  
**Responsibility**: Exam performance tracking, DICOM C-STORE webhook, technologist documentation, AI triage trigger

#### Inputs
- DICOM C-STORE webhook from Orthanc (study UID, series count, instance count)
- Technologist exam notes and protocol documentation
- Appointment check-in events

#### Outputs
- Exam completion notifications to Reporting Service
- AI triage priority scores (P5 Critical → P1 Low)
- Exam metadata for billing and reporting

#### Workflow
1. Modality queries DICOM MWL from Orthanc (C-FIND)
2. Technologist performs exam (10-30 minutes)
3. Modality sends DICOM images to Orthanc (C-STORE, ~5 minutes for 200 images)
4. Orthanc triggers webhook to Exam Service: `POST /exams/dicom-received`
5. Exam Service updates exam status to "COMPLETED"
6. Service calls **AI Triage Service** (port 5001) with clinical indication
7. Triage service returns priority score (P5-P1) based on keywords and computer vision
8. Exam Service adds exam to Reporting Service worklist with priority

#### Data Schema
```sql
CREATE TABLE exams (
    exam_id UUID PRIMARY KEY,
    appointment_id UUID REFERENCES appointments(appointment_id),
    order_id UUID REFERENCES orders(order_id),
    patient_id UUID REFERENCES patients(patient_id),
    study_uid VARCHAR(255) UNIQUE NOT NULL,
    modality VARCHAR(50) NOT NULL,
    exam_date DATE NOT NULL,
    series_count INTEGER,
    instance_count INTEGER,
    images_received BOOLEAN DEFAULT FALSE,
    status VARCHAR(50) DEFAULT 'SCHEDULED',
    ai_priority VARCHAR(5),  -- P5, P4, P3, P2, P1
    ai_priority_rationale TEXT,
    tech_notes TEXT,
    created_at TIMESTAMP DEFAULT NOW(),
    completed_at TIMESTAMP
);
```

#### Integration Points
- **Orthanc DICOM Server**: Receives C-STORE webhook notifications
- **AI Triage Service**: REST API call for priority scoring
- **Reporting Service**: Adds exam to radiologist worklist
- **Appointment Service**: Updates appointment status

---

### 4.6 Reporting Service

**Port**: 5005  
**Technology**: FastAPI + PostgreSQL + WebSocket  
**Responsibility**: AI-prioritized worklist, DICOM viewer integration, voice-to-text dictation, report creation/signing, HL7 ORU generation

#### Inputs
- Completed exams from Exam Service
- Voice audio streams from radiologist browser (via WebSocket)
- Report text edits and CPT/ICD-10 code assignments
- Digital signature requests

#### Outputs
- AI-prioritized worklist (real-time WebSocket updates)
- Transcribed report text from voice dictation
- NLP-suggested CPT/ICD-10 codes
- Signed radiology reports
- HL7 ORU^R01 messages to external EMR

#### Workflow
1. Radiologist views worklist sorted by priority (P5 → P1) then time
2. Selects exam and views embedded Osimis DICOM viewer
3. Starts voice dictation via WebSocket connection to AWS Transcribe Medical
4. Transcription appears in real-time (partial results every ~500ms)
5. Radiologist reviews/edits transcript (TECHNIQUE, FINDINGS, IMPRESSION sections)
6. Service calls **NLP Coding Service** for CPT/ICD-10 suggestions
7. Radiologist accepts/modifies codes
8. Clicks "Sign Report" → enters PIN or MFA code
9. Service stores report with SHA-256 signature hash
10. Generates HL7 ORU^R01 message with report text and codes
11. Sends ORU to HL7 Broker for transmission to EMR
12. Triggers Billing Service to create invoice

#### Data Schema
```sql
CREATE TABLE reports (
    report_id UUID PRIMARY KEY,
    exam_id UUID REFERENCES exams(exam_id),
    patient_id UUID REFERENCES patients(patient_id),
    radiologist_id UUID REFERENCES users(user_id),
    report_text TEXT NOT NULL,
    cpt_codes VARCHAR(50)[],  -- Array of CPT codes
    icd10_codes VARCHAR(50)[],  -- Array of ICD-10 codes
    status VARCHAR(50) DEFAULT 'DRAFT',
    signed_at TIMESTAMP,
    signature_hash VARCHAR(64),  -- SHA-256 of report + radiologist + timestamp
    hl7_transmitted BOOLEAN DEFAULT FALSE,
    hl7_transmitted_at TIMESTAMP,
    created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE worklist (
    worklist_id UUID PRIMARY KEY,
    exam_id UUID REFERENCES exams(exam_id),
    priority VARCHAR(5) NOT NULL,  -- P5, P4, P3, P2, P1
    assigned_to UUID REFERENCES users(user_id),
    status VARCHAR(50) DEFAULT 'UNASSIGNED',
    created_at TIMESTAMP DEFAULT NOW(),
    completed_at TIMESTAMP
);
```

#### Integration Points
- **AWS Transcribe Medical**: WebSocket streaming for voice-to-text
- **NLP Coding Service**: REST API for CPT/ICD-10 suggestions
- **Orthanc DICOM Server**: WADO-RS for image viewing
- **HL7 Broker**: Sends ORU^R01 messages
- **Billing Service**: Triggers invoice creation

---

### 4.7 Billing Service

**Port**: 5006  
**Technology**: FastAPI + PostgreSQL  
**Responsibility**: Invoice generation, CPT/ICD-10 lookup tables, financial analytics

#### Inputs
- Signed reports from Reporting Service (with CPT/ICD-10 codes)
- Insurance information from Patient Service
- Payment records from billing staff

#### Outputs
- Invoices with line items (CPT codes, modifiers, charges)
- Financial analytics (revenue, collections, aging)
- CPT/ICD-10 validation results

#### Workflow
1. Reporting Service triggers invoice creation via webhook: `POST /billing/create-invoice`
2. Billing Service fetches report with CPT/ICD-10 codes
3. Looks up CPT code descriptions and charges from reference table
4. Creates invoice line items
5. Applies insurance adjustments (contracted rates)
6. Calculates patient responsibility (copay, deductible, coinsurance)
7. Stores invoice for billing staff review

#### Data Schema
```sql
CREATE TABLE invoices (
    invoice_id UUID PRIMARY KEY,
    report_id UUID REFERENCES reports(report_id),
    patient_id UUID REFERENCES patients(patient_id),
    insurance_id UUID REFERENCES insurance(insurance_id),
    total_charges DECIMAL(10,2),
    insurance_payment DECIMAL(10,2),
    patient_responsibility DECIMAL(10,2),
    status VARCHAR(50) DEFAULT 'PENDING',
    created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE invoice_line_items (
    line_item_id UUID PRIMARY KEY,
    invoice_id UUID REFERENCES invoices(invoice_id),
    cpt_code VARCHAR(10) NOT NULL,
    description VARCHAR(255),
    units INTEGER DEFAULT 1,
    charge_amount DECIMAL(10,2),
    created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE cpt_codes (
    cpt_code VARCHAR(10) PRIMARY KEY,
    description TEXT NOT NULL,
    relative_value_unit DECIMAL(10,2),
    facility_price DECIMAL(10,2),
    non_facility_price DECIMAL(10,2)
);
```

#### Integration Points
- **Reporting Service**: Receives signed report notifications
- **Patient Service**: Fetches patient and insurance information
- **Analytics**: Provides data for financial dashboards

---

### 4.8 HL7/FHIR Message Broker (Mirth Connect)

**Port**: 6661 (MLLP), 8080 (Admin Console)  
**Technology**: Mirth Connect 4.4 + PostgreSQL  
**Responsibility**: HL7 v2.x message routing and transformation, FHIR R4 adapter (future)

#### HL7 Channels

| Channel Name | Source | Destination | Message Type | Transformation |
|--------------|--------|-------------|--------------|----------------|
| **ORM Outbound** | Order Service (REST) | External EMR (MLLP/TLS port 2575) | ORM^O01 | JSON → HL7 v2.x |
| **ORU Outbound** | Reporting Service (REST) | External EMR (MLLP/TLS port 2575) | ORU^R01 | JSON → HL7 v2.x |
| **ADT Inbound** | External EMR (MLLP/TLS port 6661) | Patient Service (REST) | ADT^A04 | HL7 v2.x → JSON |
| **Eligibility Outbound** | Scheduling Service (REST) | Clearinghouse (HTTPS) | QBP^Q11 (270) | JSON → HL7 v2.x |
| **Eligibility Inbound** | Clearinghouse (HTTPS) | Scheduling Service (REST) | RSP^K11 (271) | HL7 v2.x → JSON |

#### Message Transformation Example (ORM^O01)

**Input (JSON from Order Service)**:
```json
{
  "order_id": "ORD-2026-001",
  "patient_mrn": "123456",
  "patient_name": "John Doe",
  "exam_type": "MRI Brain without contrast",
  "clinical_indication": "Severe headache"
}
```

**Output (HL7 v2.x)**:
```
MSH|^~\&|RIS|FACILITY|EMR|HOSPITAL|20260430120000||ORM^O01|MSG-001|P|2.5
PID|1||123456^^^MRN||Doe^John||19800101|M
ORC|NW|ORD-2026-001||||||20260430120000
OBR|1|ORD-2026-001||71551^MRI Brain w/o contrast|||20260430120000||||||||||||||||||||Severe headache
```

#### Technology Choices
- **Mirth Connect**: Industry standard for healthcare integration, visual channel designer
- **PostgreSQL Backend**: Message persistence for debugging and audit trail
- **TLS 1.3**: Mutual TLS for secure MLLP connections

---

### 4.9 DICOM Server (Orthanc)

**Port**: 4242 (DICOM), 8042 (HTTP REST API)  
**Technology**: Orthanc 1.12 + PostgreSQL + Osimis Web Viewer  
**Responsibility**: DICOM Modality Worklist, image storage, query/retrieve, DICOM Web (WADO-RS)

#### DICOM Services

1. **Modality Worklist (MWL) - C-FIND SCP**
   - Listens on port 4242 for C-FIND queries from modalities
   - Returns scheduled exams from PostgreSQL database
   - Auto-populated by Scheduling Service via REST API

2. **Storage - C-STORE SCP**
   - Receives DICOM images from modalities
   - Stores files in filesystem or S3
   - Indexes metadata in PostgreSQL
   - Triggers webhook to Exam Service: `POST http://exam-service:5004/exams/dicom-received`

3. **Query/Retrieve - C-FIND/C-MOVE SCP**
   - Supports queries for prior studies by patient MRN, study date, modality
   - Supports C-MOVE for retrieving images to requesting modality

4. **DICOM Web (WADO-RS)**
   - REST API for retrieving images: `GET /wado/studies/{studyUID}/series/{seriesUID}/instances/{instanceUID}`
   - Used by Osimis Web Viewer for browser-based image viewing
   - No separate PACS viewer deployment required

#### Orthanc Configuration

```json
{
  "Name": "OUTPATIENT_RIS_ORTHANC",
  "DicomAet": "ORTHANC",
  "DicomPort": 4242,
  "HttpPort": 8042,
  "DicomModalities": {
    "MRI_ROOM_1": ["MRI_ROOM_1", "192.168.1.100", 4242],
    "CT_ROOM_1": ["CT_ROOM_1", "192.168.1.101", 4242]
  },
  "DicomModalityStore": true,
  "PostgreSQL": {
    "EnableIndex": true,
    "Host": "postgres",
    "Port": 5432,
    "Database": "orthanc_db",
    "Username": "orthanc_user",
    "Password": "${ORTHANC_DB_PASSWORD}"
  },
  "StorageDirectory": "/var/lib/orthanc/storage",
  "Plugins": [
    "/usr/share/orthanc/plugins/libModalityWorklist.so",
    "/usr/share/orthanc/plugins/libDicomWeb.so",
    "/usr/share/orthanc/plugins/libPostgreSQLIndex.so"
  ],
  "DicomWeb": {
    "Enable": true,
    "Root": "/dicom-web/"
  },
  "OrthancExplorer2": {
    "Enable": true,
    "IsDefaultUI": true
  }
}
```

#### Integration Points
- **Scheduling Service**: Receives MWL entries via REST API
- **Exam Service**: Sends webhook notifications on C-STORE
- **Reporting Service**: Provides WADO-RS for DICOM viewer

---

### 4.10 AI Services

#### 4.10.1 AI Appropriateness Service

**Port**: 5000  
**Technology**: FastAPI + PostgreSQL + Redis (caching)  
**Responsibility**: Order appropriateness scoring using ACR Appropriateness Criteria-style rules

**Algorithm**:
1. Extract exam type and clinical indication from order
2. Perform keyword matching against clinical guidelines database
3. Score exam appropriateness on 1-9 scale:
   - 7-9: Usually Appropriate
   - 4-6: May Be Appropriate
   - 1-3: Usually Not Appropriate
4. Suggest alternative exams if score < 7
5. Cache results by (exam_type, indication) for 24 hours

**Response Time**: <3 seconds (cache hit <50ms, 80% hit rate expected)

**Example**:
- **Input**: `exam_type="MRI Brain without contrast"`, `indication="Severe headache"`
- **Output**: `score=8`, `rationale="MRI preferred for headache evaluation"`, `alternatives=[]`

#### 4.10.2 AI Triage Service

**Port**: 5001  
**Technology**: FastAPI + PyTorch + Redis (caching)  
**Responsibility**: Worklist prioritization with P5-P1 scoring

**Algorithm**:
1. **Keyword Detection** (Phase 1, <1 second):
   - Extract clinical indication keywords: "stroke", "trauma", "hemorrhage", "PE", "critical"
   - Assign initial priority: Critical keywords → P5, Urgent → P4, Normal → P3

2. **Computer Vision Analysis** (Phase 2, <2 seconds):
   - Fetch first 10 DICOM instances from Orthanc
   - Run intracranial hemorrhage (ICH) detector model
   - If ICH detected (confidence >0.7) → escalate to P5

3. **Final Priority Assignment**:
   - Combine keyword and CV scores
   - Return priority (P5-P1) and rationale

**Response Time**: <3 seconds total

**Example**:
- **Input**: `indication="Severe headache"`, `study_uid="1.2.840.xxx"`
- **Keyword Match**: "severe headache" → P3 (Semi-Urgent)
- **CV Analysis**: No ICH detected (confidence 0.05)
- **Output**: `priority="P3"`, `rationale="Severe headache keyword matched"`

#### 4.10.3 NLP Medical Coding Service

**Port**: 5002  
**Technology**: FastAPI + Transformers (BioBERT) + PostgreSQL  
**Responsibility**: CPT/ICD-10 code suggestions from radiology reports

**Algorithm**:
1. Parse report sections (TECHNIQUE, FINDINGS, IMPRESSION)
2. Extract CPT codes from TECHNIQUE section using BioBERT classifier
3. Extract ICD-10 codes from FINDINGS and IMPRESSION sections
4. Return top 3 suggestions per code type with confidence scores

**Response Time**: <2 seconds per report

**Example**:
- **Input**: Report text with "MRI Brain performed with multiplanar T1, T2, FLAIR sequences without contrast"
- **Output**: 
  - CPT: `70551` (MRI Brain w/o contrast, confidence 0.95)
  - ICD-10: `R51` (Headache, confidence 0.88)

---

## 5. User Journey Mapping

### 5.1 Journey 1: Order Entry (Referring Physician)

**Actor**: Referring Physician (external user)  
**Trigger**: Patient presents with symptoms requiring imaging  
**Goal**: Create imaging order with AI-powered appropriateness check

**Flow**:
1. Physician logs in to Referring Physician Portal (JWT authentication)
2. Searches for patient by MRN or name
3. Selects patient and clicks "Create New Order"
4. Fills order form:
   - Exam type (dropdown: MRI Brain, CT Chest, X-Ray Lumbar Spine, etc.)
   - Clinical indication (free text: "Severe headache for 3 weeks")
   - Priority (Routine, Urgent, STAT)
5. Clicks "Check Appropriateness"
6. **AI Appropriateness Service** scores order (1-9 scale) in <3 seconds
7. System displays score with color coding:
   - **Green (7-9)**: "Usually Appropriate - Proceed"
   - **Yellow (4-6)**: "May Be Appropriate - Review alternatives"
   - **Red (1-3)**: "Usually Not Appropriate - Consider alternatives"
8. If score < 7, system shows alternative exams with rationales
9. Physician can:
   - **Accept alternative**: System updates order form
   - **Override with justification**: Enter reason for override
10. Clicks "Submit Order"
11. Order Service generates HL7 ORM^O01 message
12. HL7 Broker transmits message to external EMR via MLLP/TLS
13. System displays confirmation with accession number

**Error Paths**:
- Patient not found → Show "Create New Patient" option
- AI service timeout (>3s) → Proceed without score, log error
- HL7 transmission failure → Queue message for retry, notify physician
- Duplicate order detection → Prompt to confirm or cancel

**Success Criteria**: Order created in <5 seconds, HL7 message transmitted successfully

**Traceability**: See sequence diagram `docs/dataflow-order-entry.mermaid`

---

### 5.2 Journey 2: Appointment Scheduling (Front Desk Admin)

**Actor**: Front Desk Administrator  
**Trigger**: New order requires scheduling  
**Goal**: Schedule appointment with confirmed insurance coverage

**Flow**:
1. Front desk logs in to Front Desk Portal
2. Views "Pending Orders" dashboard (orders without scheduled appointments)
3. Selects order and clicks "Schedule Appointment"
4. System displays patient demographics and insurance information
5. Clicks "Verify Insurance Eligibility"
6. **Scheduling Service** sends HL7 270 message to Change Healthcare clearinghouse
7. Clearinghouse returns 271 response with:
   - Eligibility status (Active, Inactive, Pending)
   - Copay amount ($25)
   - Deductible remaining ($500)
   - Authorization required (Yes/No)
8. System displays eligibility results with color coding
9. If authorization required, system flags order for prior auth workflow
10. System displays available appointment slots based on:
    - Modality availability (MRI, CT, X-Ray)
    - Room scheduling
    - Technologist availability
11. Front desk selects date/time and modality room
12. Clicks "Book Appointment"
13. System creates appointment record
14. **Scheduling Service** generates DICOM MWL entry with:
    - Patient demographics (name, MRN, DOB, gender)
    - Scheduled procedure (exam type, accession number)
    - Scheduled date/time and location
15. MWL entry pushed to Orthanc via REST API: `POST /modalities/worklist`
16. System sends appointment confirmation email to patient (if email provided)

**Error Paths**:
- Eligibility service timeout (>10s) → Show cached result or proceed with manual verification
- No available slots → Show next available date, allow waitlist entry
- Duplicate appointment → Prevent double-booking, show existing appointment
- MWL push failure → Log error, retry on next sync

**Success Criteria**: Appointment scheduled in <3 minutes, insurance verified, MWL entry created

**Traceability**: Eligibility check integrated into order entry diagram

---

### 5.3 Journey 3: Exam Performance (Technologist)

**Actor**: Technologist  
**Trigger**: Scheduled appointment time  
**Goal**: Perform exam with zero typing via DICOM MWL

**Flow**:
1. Technologist powers on imaging modality (MRI, CT, X-Ray)
2. Modality sends DICOM C-FIND query to Orthanc MWL service (port 4242)
   - Query parameters: `ScheduledStationAETitle="MRI_ROOM_1"`, `ScheduledProcedureStepStartDate=TODAY`
3. Orthanc returns list of scheduled exams with patient demographics
4. Technologist selects patient from worklist (zero typing - demographics auto-filled)
5. Logs in to Tech Portal on workstation
6. Searches for patient by MRN (from modality worklist)
7. Clicks "Check In Patient"
8. System updates appointment status to "CHECKED_IN"
9. Technologist escorts patient to exam room
10. Performs exam (10-30 minutes depending on modality)
11. Modality sends DICOM images to Orthanc (C-STORE, port 4242)
    - Typical study: 200 images, ~5 minutes transmission time
12. Orthanc receives images, stores in filesystem/S3, indexes in PostgreSQL
13. Orthanc triggers webhook to Exam Service: `POST /exams/dicom-received`
14. **Exam Service** receives notification with:
    - `study_uid`, `accession_number`, `series_count`, `instance_count`
15. Exam Service updates exam status to "COMPLETED"
16. **Exam Service** calls **AI Triage Service** with clinical indication
17. Triage Service performs:
    - Keyword detection (stroke, trauma, hemorrhage) → Initial priority
    - Computer vision analysis (ICH detector on first 10 images) → Escalate if critical
18. Triage Service returns priority (P5-P1) and rationale
19. Exam Service adds exam to **Reporting Service** worklist with priority
20. Reporting Service broadcasts worklist update via WebSocket
21. All online radiologists see new exam appear in worklist in real-time
22. Technologist logs exam notes in Tech Portal:
    - Protocol used (standard, enhanced, pediatric)
    - Contrast type and volume (if applicable)
    - Patient tolerance and complications
23. System saves tech notes and marks exam documentation complete

**Error Paths**:
- MWL query failure → Technologist manually types demographics (fallback)
- DICOM transmission failure → Modality retries C-STORE automatically
- AI triage timeout → Default to P3 (semi-urgent), log error
- Webhook failure → Retry webhook delivery every 1 minute for 10 attempts

**Success Criteria**: Exam completed in ~15 minutes (10 min exam + 5 min transmission), worklist updated automatically

**Traceability**: See sequence diagram `docs/dataflow-dicom-workflow.mermaid`

---

### 5.4 Journey 4: Report Creation (Radiologist)

**Actor**: Radiologist  
**Trigger**: Completed exam appears in worklist  
**Goal**: Create, dictate, sign, and transmit radiology report

**Flow**:
1. Radiologist logs in to Radiologist Portal
2. Views AI-prioritized worklist sorted by:
   - **Primary**: Priority (P5 Critical → P1 Low)
   - **Secondary**: Created timestamp (oldest first)
3. Worklist shows AI badges:
   - 🔴 P5: Critical (stroke, trauma keywords or ICH detected)
   - 🟠 P4: Urgent
   - 🟡 P3: Semi-urgent (severe symptoms)
   - 🟢 P2: Routine
   - ⚪ P1: Low priority
4. Selects exam from worklist
5. System updates worklist status to "IN_PROGRESS" and assigns to radiologist
6. Portal displays 3-pane layout:
   - **Left pane**: Osimis DICOM viewer (embedded Orthanc viewer)
   - **Middle pane**: Report editor with voice dictation
   - **Right pane**: Patient demographics, order details, clinical indication
7. Radiologist reviews images using viewer tools:
   - Multi-planar reconstruction (MPR)
   - Windowing/leveling
   - Zoom, pan, measure
8. Clicks "Start Dictation" button
9. Portal opens WebSocket connection to Reporting Service
10. Reporting Service forwards audio stream to **AWS Transcribe Medical**
11. Radiologist speaks report: "MRI of the brain without contrast. TECHNIQUE: Multiplanar T1, T2, and FLAIR sequences. FINDINGS: No acute intracranial hemorrhage..."
12. Transcription appears in real-time with partial results (every ~500ms)
13. After 5 minutes of dictation, radiologist clicks "Stop Dictation"
14. AWS Transcribe returns final complete transcript
15. Radiologist reviews and edits transcript in report editor
16. Clicks "Suggest Codes" button
17. **NLP Coding Service** analyzes report text:
    - Extracts CPT codes from TECHNIQUE section
    - Extracts ICD-10 codes from FINDINGS and IMPRESSION sections
18. System displays suggested codes with confidence scores:
    - CPT: 70551 (MRI Brain w/o contrast, 95% confidence)
    - ICD-10: R51 (Headache, 88% confidence)
19. Radiologist accepts or modifies codes
20. Clicks "Sign Report" button
21. System prompts for digital signature:
    - **Option 1**: Enter 4-digit PIN
    - **Option 2**: Enter MFA code (for radiologists with MFA enabled)
22. Radiologist enters credentials
23. Reporting Service validates credentials
24. System performs:
    - Updates report status to "SIGNED"
    - Records `signed_at` timestamp and `radiologist_id`
    - Calculates SHA-256 signature hash of report + radiologist + timestamp
    - Stores signature in `report_signatures` table
25. Reporting Service generates HL7 ORU^R01 message with:
    - Patient demographics (PID segment)
    - Order information (OBR segment)
    - Report text (OBX segments, split into 64KB chunks)
    - CPT/ICD-10 codes (custom Z segments)
26. HL7 Broker transmits message to external EMR via MLLP/TLS
27. EMR responds with ACK acknowledgment
28. Reporting Service triggers **Billing Service** webhook: `POST /billing/create-invoice`
29. Billing Service creates invoice with line items for CPT codes
30. Reporting Service removes exam from worklist (status "COMPLETED")
31. Portal displays "Report signed and transmitted successfully"
32. Radiologist proceeds to next exam in worklist

**Error Paths**:
- Voice-to-text timeout → Save partial transcript, allow manual typing
- NLP service failure → Allow manual code entry
- Invalid signature credentials → Show error, allow retry
- HL7 transmission failure → Queue message for retry, flag report for manual transmission
- Duplicate signature attempt → Prevent re-signing, show already signed status

**Success Criteria**: Report created in ~8 minutes (5 min dictation + 3 min review/sign), HL7 transmitted successfully

**Traceability**: See sequence diagram `docs/dataflow-report-signoff.mermaid`

---

### 5.5 Journey 5: Billing & Analytics (Billing Specialist)

**Actor**: Billing Specialist  
**Trigger**: Signed report generates invoice  
**Goal**: Review invoice, validate codes, track collections

**Flow**:
1. Billing specialist logs in to Billing Portal
2. Views "Pending Invoices" dashboard (invoices requiring review)
3. Selects invoice and clicks "Review"
4. Portal displays invoice details:
   - Patient demographics and insurance
   - Exam type and report summary
   - CPT codes with descriptions and charges
   - ICD-10 codes with descriptions
   - Total charges, insurance adjustments, patient responsibility
5. Specialist validates CPT/ICD-10 codes against report
6. If codes are incorrect:
   - Clicks "Edit Codes"
   - Searches for correct codes in lookup tables
   - Updates invoice line items
   - System recalculates charges
7. If codes are correct, clicks "Approve Invoice"
8. System updates invoice status to "APPROVED"
9. **Future P1 Enhancement**: System submits HL7 837 claim to clearinghouse (out of scope for MVP)
10. Specialist views financial analytics dashboard:
    - Revenue by modality (MRI, CT, X-Ray)
    - Top CPT codes by volume and revenue
    - Collection rate and aging (30/60/90 day buckets)
    - Radiologist productivity (reports per day)

**Error Paths**:
- Invalid CPT code → Show warning, prevent approval
- Missing ICD-10 code → Require at least one diagnosis code
- Insurance inactive → Flag for patient billing

**Success Criteria**: Invoice reviewed in <3 minutes, accurate coding, analytics updated

**Traceability**: Integrated into report sign-off flow (triggers billing)

---

### 5.6 Traceability Matrix

| Requirement ID | Requirement Description | Implemented By | Verified By |
|----------------|------------------------|----------------|-------------|
| **REQ-001** | Referring physician can create imaging orders | Order Service API, Referring Portal | User acceptance testing |
| **REQ-002** | AI appropriateness check scores orders 1-9 | AI Appropriateness Service | Unit tests with clinical guidelines |
| **REQ-003** | HL7 ORM^O01 transmitted to external EMR | HL7 Broker Mirth Connect | Integration testing with test EMR |
| **REQ-004** | Real-time insurance eligibility verification | Scheduling Service + Clearinghouse API | Integration testing with sandbox |
| **REQ-005** | DICOM MWL enables zero-typing on modality | Orthanc MWL C-FIND service | Integration testing with test modality |
| **REQ-006** | DICOM C-STORE receives images from modality | Orthanc Storage service | Integration testing with test modality |
| **REQ-007** | AI triage prioritizes worklist P5-P1 | AI Triage Service (keyword + CV) | Unit tests with sample indications |
| **REQ-008** | Voice-to-text dictation for radiologists | AWS Transcribe Medical integration | Integration testing with sample audio |
| **REQ-009** | NLP suggests CPT/ICD-10 codes from reports | NLP Coding Service (BioBERT) | Unit tests with annotated reports |
| **REQ-010** | Digital signature with PIN or MFA | Reporting Service signature validation | Security testing |
| **REQ-011** | HL7 ORU^R01 transmitted with report | HL7 Broker Mirth Connect | Integration testing with test EMR |
| **REQ-012** | Invoice auto-generated from signed report | Billing Service webhook | Integration testing |
| **REQ-013** | Field-level encryption for PHI | Patient Service (Fernet AES-256) | Security testing |
| **REQ-014** | Audit logging for all PHI access | Audit Logger middleware | Security testing |
| **REQ-015** | JWT authentication with RBAC | Auth Service with 7 roles | Security testing |

---

## 6. Data Flow & Conceptual Data Model

### 6.1 Core Data Entities

#### 6.1.1 Entity-Relationship Overview

```
┌─────────────┐
│   Patient   │
│  (PHI Core) │
└──────┬──────┘
       │
       ├──< Insurance (1:M)
       ├──< Consent (1:M)
       ├──< Order (1:M)
       ├──< Appointment (1:M)
       ├──< Exam (1:M)
       ├──< Report (1:M)
       └──< Invoice (1:M)

Order (1) ──< (M) Exam
              │
              └──< (1) Report
                    │
                    └──< (1) Invoice

User (1) ──< (M) Report (radiologist_id)
         ──< (M) Order (ordering_physician_id)
         ──< (M) AuditLog (user_id)
```

#### 6.1.2 Patient Entity

**Purpose**: Central entity for all patient-related information

**Attributes**:
- `patient_id` (UUID, PK): Unique identifier
- `mrn` (VARCHAR, UNIQUE): Medical Record Number
- `first_name`, `last_name` (VARCHAR): Name components
- `ssn_encrypted` (TEXT): **Encrypted PHI** with Fernet AES-256
- `date_of_birth` (DATE): DOB for age calculation
- `gender` (VARCHAR): M, F, Other, Unknown
- `phone`, `email` (VARCHAR): Contact information
- `address_line1`, `address_line2`, `city`, `state`, `zip_code` (VARCHAR): Address
- `is_vip` (BOOLEAN): VIP status flag (triggers audit alerts)
- Timestamps: `created_at`, `updated_at`

**Relationships**:
- 1:M with Insurance, Consent, Order, Appointment, Exam, Report, Invoice

#### 6.1.3 Order Entity

**Purpose**: Imaging order request from referring physician

**Attributes**:
- `order_id` (UUID, PK)
- `accession_number` (VARCHAR, UNIQUE): Human-readable identifier (ORD-2026-001)
- `patient_id` (UUID, FK → patients)
- `ordering_physician_id` (UUID, FK → users)
- `exam_type` (VARCHAR): MRI Brain, CT Chest, X-Ray Lumbar Spine
- `clinical_indication` (TEXT): Free-text clinical reason
- `appropriateness_score` (INTEGER): 1-9 from AI
- `appropriateness_rationale` (TEXT): Explanation from AI
- `override_justification` (TEXT): If physician overrides low score
- `status` (VARCHAR): PENDING, SCHEDULED, IN_PROGRESS, COMPLETED, CANCELLED
- `priority` (VARCHAR): ROUTINE, URGENT, STAT
- Timestamps: `created_at`, `updated_at`

**Business Rules**:
- Accession number auto-generated (format: ORD-{YEAR}-{SEQUENCE})
- Status transitions: PENDING → SCHEDULED → IN_PROGRESS → COMPLETED
- Appropriateness score <7 requires override justification

#### 6.1.4 Appointment Entity

**Purpose**: Scheduled imaging appointment with resource allocation

**Attributes**:
- `appointment_id` (UUID, PK)
- `order_id` (UUID, FK → orders)
- `patient_id` (UUID, FK → patients)
- `scheduled_datetime` (TIMESTAMP): Date and time of appointment
- `modality` (VARCHAR): MRI, CT, X-Ray, Ultrasound, Fluoroscopy
- `room` (VARCHAR): MRI_ROOM_1, CT_ROOM_1
- `assigned_technologist_id` (UUID, FK → users)
- `status` (VARCHAR): SCHEDULED, CHECKED_IN, IN_PROGRESS, COMPLETED, CANCELLED, NO_SHOW
- `check_in_time` (TIMESTAMP): When patient checked in
- `eligibility_verified` (BOOLEAN): Insurance verified flag
- `copay_amount` (DECIMAL): Patient copay from eligibility check
- Timestamps: `created_at`

**Business Rules**:
- One appointment per order (1:1 initially, 1:M for rescheduling)
- Appointment must be in the future at creation time
- Check-in window: 30 minutes before to 15 minutes after scheduled time

#### 6.1.5 Exam Entity

**Purpose**: Performed imaging exam with DICOM linkage

**Attributes**:
- `exam_id` (UUID, PK)
- `appointment_id` (UUID, FK → appointments)
- `order_id` (UUID, FK → orders)
- `patient_id` (UUID, FK → patients)
- `study_uid` (VARCHAR, UNIQUE): DICOM Study Instance UID
- `modality` (VARCHAR): MRI, CT, X-Ray
- `exam_date` (DATE): Date exam performed
- `series_count` (INTEGER): Number of DICOM series
- `instance_count` (INTEGER): Number of DICOM instances (images)
- `images_received` (BOOLEAN): All images received flag
- `status` (VARCHAR): SCHEDULED, IN_PROGRESS, COMPLETED, CANCELLED
- `ai_priority` (VARCHAR): P5, P4, P3, P2, P1 from AI Triage
- `ai_priority_rationale` (TEXT): Explanation from AI
- `tech_notes` (TEXT): Technologist documentation
- Timestamps: `created_at`, `completed_at`

**Business Rules**:
- Study UID must be globally unique (generated by modality)
- Status COMPLETED only after `images_received = TRUE`
- AI priority assigned automatically by Exam Service

#### 6.1.6 Report Entity

**Purpose**: Radiology report with digital signature

**Attributes**:
- `report_id` (UUID, PK)
- `exam_id` (UUID, FK → exams, UNIQUE): One report per exam
- `patient_id` (UUID, FK → patients)
- `radiologist_id` (UUID, FK → users)
- `report_text` (TEXT): **PHI** - Full report content (TECHNIQUE, FINDINGS, IMPRESSION)
- `cpt_codes` (VARCHAR[]): Array of CPT procedure codes
- `icd10_codes` (VARCHAR[]): Array of ICD-10 diagnosis codes
- `status` (VARCHAR): DRAFT, SIGNED, AMENDED, CORRECTED
- `signed_at` (TIMESTAMP): Digital signature timestamp
- `signature_hash` (VARCHAR): SHA-256 hash for legal validity
- `hl7_transmitted` (BOOLEAN): ORU^R01 sent flag
- `hl7_transmitted_at` (TIMESTAMP): Transmission timestamp
- Timestamps: `created_at`

**Business Rules**:
- Cannot sign report without at least one CPT code and one ICD-10 code
- Once signed, report text cannot be edited (only addendum allowed)
- Signature hash = SHA256(report_text + radiologist_id + signed_at)

#### 6.1.7 Invoice Entity

**Purpose**: Billing invoice for rendered services

**Attributes**:
- `invoice_id` (UUID, PK)
- `report_id` (UUID, FK → reports, UNIQUE): One invoice per report
- `patient_id` (UUID, FK → patients)
- `insurance_id` (UUID, FK → insurance)
- `total_charges` (DECIMAL): Sum of all line items
- `insurance_payment` (DECIMAL): Amount paid by insurance
- `patient_responsibility` (DECIMAL): Patient owes
- `status` (VARCHAR): PENDING, APPROVED, SUBMITTED, PAID, DENIED
- Timestamps: `created_at`

**Business Rules**:
- Auto-generated when report signed
- Line items created from CPT codes in report

### 6.2 Data Movement Patterns

#### 6.2.1 Synchronous Data Flow (REST API)

```
Client (Portal) → Kong API Gateway → Microservice → PostgreSQL
                        ↓
                   JWT Validation
                   Permission Check
                   Rate Limiting
```

**Characteristics**:
- **Request-Response**: Client waits for result
- **Latency**: <500ms for CRUD operations
- **Use Cases**: Create order, search patient, view report

#### 6.2.2 Asynchronous Data Flow (WebSocket)

```
Client (Portal) ⟷ WebSocket ⟷ Reporting Service ⟷ AWS Transcribe Medical
                                     ↓
                                Real-time updates
                                Broadcast to all clients
```

**Characteristics**:
- **Bidirectional**: Client and server push messages
- **Latency**: <500ms for real-time updates
- **Use Cases**: Voice dictation, worklist updates, live transcription

#### 6.2.3 Event-Driven Data Flow (Message Queue)

```
Reporting Service → RabbitMQ → Billing Service
                              → Email Service
                              → Analytics Service
```

**Characteristics**:
- **Decoupled**: Publisher doesn't wait for consumers
- **Eventual Consistency**: Data synced asynchronously
- **Use Cases**: Report signed event, invoice created event

#### 6.2.4 Integration Data Flow (HL7/DICOM)

```
Order Service → HL7 Broker (Mirth) → External EMR (MLLP/TLS)
                    ↓
                Transform JSON to HL7 v2.x
                Persist message for audit
```

```
Modality → Orthanc (DICOM C-STORE) → Exam Service (Webhook)
              ↓
           Store images in S3
           Index in PostgreSQL
```

**Characteristics**:
- **Protocol Translation**: JSON ↔ HL7, DICOM ↔ REST
- **Store-and-Forward**: Messages queued if destination unavailable
- **Retry Logic**: Exponential backoff for transient failures

### 6.3 Data Storage Strategy

#### 6.3.1 Primary Database (PostgreSQL)

**Purpose**: Structured data for all entities (patients, orders, reports, etc.)

**Configuration**:
- **Version**: PostgreSQL 15+
- **Deployment**: 
  - Development: Docker container (port 4532)
  - Staging: RDS Multi-AZ (m6g.large)
  - Production: RDS Multi-AZ with read replicas (r6g.xlarge)
- **Encryption**: 
  - At rest: AWS RDS encryption (AES-256)
  - In transit: TLS 1.3 (sslmode=verify-full)
  - Field-level: Fernet encryption for SSN, insurance numbers
- **Backup**: 
  - Automated daily snapshots (30-day retention)
  - Point-in-time recovery (5-minute RPO)
  - Cross-region replication for DR
- **Performance**: 
  - Indexes on all foreign keys
  - Composite indexes for common queries (e.g., worklist: priority + created_at)
  - Partitioning for audit_logs table (monthly partitions)

#### 6.3.2 Cache Layer (Redis)

**Purpose**: Session storage, API response caching, pub/sub for real-time updates

**Use Cases**:
- **Session Storage**: JWT token blacklist, active sessions
- **API Caching**: Appropriateness check results (24-hour TTL)
- **Pub/Sub**: Worklist updates broadcast to all radiologists

**Configuration**:
- **Version**: Redis 7.2+
- **Deployment**: 
  - Development: Docker container (port 4379)
  - Staging/Production: ElastiCache Redis cluster (cache.r6g.large)
- **Persistence**: RDB snapshots every 15 minutes
- **Eviction Policy**: LRU (Least Recently Used)

#### 6.3.3 Object Storage (S3)

**Purpose**: DICOM image storage, database backups, audit log archives

**Buckets**:
- `ris-dicom-images`: DICOM files from Orthanc (versioning enabled)
- `ris-db-backups`: PostgreSQL backups (lifecycle: 90 days → Glacier)
- `ris-audit-archives`: Audit logs older than 12 months (encrypted, object lock)

**Configuration**:
- **Encryption**: Server-side encryption with AWS KMS
- **Versioning**: Enabled for DICOM images (ransomware protection)
- **Lifecycle**: Transition to Glacier after 90 days, delete after 7 years

#### 6.3.4 Search Engine (Future P1 Enhancement)

**Purpose**: Full-text search for radiology reports

**Technology**: Elasticsearch (out of scope for MVP)

**Use Cases**: Search reports by keywords, patient name, diagnosis

---

## 7. Cloud Architecture (Conceptual)

### 7.1 Deployment Environments

#### 7.1.1 Development Environment

**Deployment Model**: Docker Compose on local workstations

**Services**:
- **Frontend**: React dev server (port 4200) with hot module replacement
- **Backend**: 7 FastAPI services (ports 5000-5010) with auto-reload
- **Database**: PostgreSQL 15 (port 4532)
- **Cache**: Redis 7 (port 4379)
- **HL7 Broker**: Mirth Connect (port 4661)
- **DICOM Server**: Orthanc (ports 4242/4842)
- **MockServer**: Mock external APIs (port 4080)

**Configuration**:
```yaml
# docker-compose.yml (base services)
version: '3.8'
services:
  postgres:
    image: postgres:15
    environment:
      POSTGRES_DB: ris_db
      POSTGRES_USER: ris_user
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}
    ports:
      - "4532:5432"
    volumes:
      - postgres_data:/var/lib/postgresql/data

  redis:
    image: redis:7-alpine
    ports:
      - "4379:6379"

  orthanc:
    image: orthancteam/orthanc:24.3.1
    ports:
      - "4242:4242"  # DICOM
      - "4842:8042"  # HTTP
    volumes:
      - ./orthanc-config.json:/etc/orthanc/orthanc.json
      - orthanc_storage:/var/lib/orthanc/db

# docker-compose.dev.yml (dev-specific overrides)
services:
  mock-server:
    image: mockserver/mockserver:5.15.0
    ports:
      - "4080:1080"
    volumes:
      - ./mockserver-init.json:/config/mockserver-init.json
```

**External Service Mocking**:
- **Insurance Eligibility**: MockServer returns fake 271 responses
- **Voice-to-Text**: MockServer returns sample transcripts
- **All External APIs**: No real API keys required for development

#### 7.1.2 Staging Environment

**Deployment Model**: AWS ECS Fargate (containers) in 2 Availability Zones

**Architecture**:
```
CloudFlare CDN
    ↓
Application Load Balancer (TLS termination)
    ↓
┌────────────────────┬────────────────────┐
│   AZ-1 (us-east-1a) │  AZ-2 (us-east-1b)  │
├────────────────────┼────────────────────┤
│ Kong Gateway (ECS) │ Kong Gateway (ECS) │
│ Microservices (ECS)│ Microservices (ECS)│
└────────────────────┴────────────────────┘
              ↓
    RDS PostgreSQL Multi-AZ
    ElastiCache Redis Cluster
    S3 (DICOM + Backups)
```

**Services**:
- **Load Balancer**: Application Load Balancer (port 443, TLS 1.3)
- **Containers**: ECS Fargate tasks (2 vCPU, 4 GB RAM per service)
- **Database**: RDS PostgreSQL 15 Multi-AZ (db.m6g.large, 100 GB gp3)
- **Cache**: ElastiCache Redis cluster (cache.r6g.large, 2 nodes)
- **Storage**: S3 with versioning and lifecycle policies
- **Monitoring**: CloudWatch logs and metrics
- **Secrets**: AWS Secrets Manager for credentials

**External Services**:
- **Insurance Eligibility**: Change Healthcare sandbox API
- **Voice-to-Text**: AWS Transcribe Medical (test mode)

#### 7.1.3 Production Environment

**Deployment Model**: AWS EKS (Kubernetes) with Multi-Region DR

**Primary Region (us-east-1)**:
```
Route 53 (DNS + Health Checks)
    ↓
CloudFront CDN (Global Edge Locations)
    ↓
Application Load Balancer (Multi-AZ)
    ↓
EKS Kubernetes Cluster (Auto-scaling)
├─ Kong Gateway Pods (3 replicas)
├─ Auth Service Pods (5 replicas)
├─ Patient Service Pods (5 replicas)
├─ Order Service Pods (5 replicas)
├─ Scheduling Service Pods (5 replicas)
├─ Exam Service Pods (5 replicas)
├─ Reporting Service Pods (10 replicas)  # High load
├─ Billing Service Pods (3 replicas)
├─ AI Appropriateness Pods (3 replicas, GPU)
├─ AI Triage Pods (3 replicas, GPU)
└─ NLP Coding Pods (3 replicas)
    ↓
RDS PostgreSQL Multi-AZ (db.r6g.xlarge, 500 GB)
├─ Read Replica 1 (analytics queries)
└─ Read Replica 2 (reporting queries)
    ↓
ElastiCache Redis Cluster (cache.r6g.xlarge, Multi-AZ)
S3 (Cross-Region Replication to us-west-2)
```

**DR Region (us-west-2)**:
```
EKS Kubernetes Cluster (Minimal)
├─ Microservice Pods (1 replica each, standby mode)
    ↓
RDS PostgreSQL Read Replica (promotable)
ElastiCache Redis Global Datastore
S3 Replica (read-only)
```

**Failover Strategy**:
1. **Route 53 Health Checks**: Monitor primary region ALB
2. **Automatic Failover**: DNS switches to DR region ALB (TTL 60 seconds)
3. **Database Promotion**: Promote RDS read replica to primary (5-10 minutes)
4. **EKS Scaling**: Scale up DR pods to production capacity (3-5 minutes)
5. **RTO Target**: <15 minutes total

**Scaling Strategy**:
- **Horizontal Pod Autoscaler (HPA)**: Scale pods based on CPU/memory
- **Cluster Autoscaler**: Add nodes when pods cannot be scheduled
- **Target Metrics**: 
  - CPU: 70% average utilization
  - Memory: 80% average utilization
  - Custom: API response time <500ms

### 7.2 Security Boundaries

![Security Architecture](./security-architecture.mermaid)

**Diagram Reference**: See `docs/security-architecture.mermaid` for detailed security layers

**Network Security**:
- **Firewall**: Port restrictions (only 443, 4242, 6661 exposed)
- **WAF**: OWASP Top 10 protection, SQL injection, XSS filtering
- **DDoS Protection**: CloudFlare or AWS Shield

**Application Security**:
- **API Gateway**: Kong with JWT validation, rate limiting (100 req/min per user)
- **TLS Termination**: TLS 1.3 only, strong cipher suites (AES-256-GCM)
- **Service Mesh**: Optional mTLS between microservices (future P1)

**Data Security**:
- **Encryption at Rest**: 
  - Database: AWS RDS encryption (AES-256)
  - Field-level: Fernet encryption for PHI (SSN, insurance)
  - S3: Server-side encryption with KMS
- **Encryption in Transit**: 
  - API: TLS 1.3
  - Database: PostgreSQL TLS (sslmode=verify-full)
  - HL7: MLLP over TLS
  - DICOM: DICOM TLS with mutual authentication

**Key Management**:
- **AWS KMS**: Master keys for envelope encryption
- **DEK Rotation**: Every 90 days
- **CMK Rotation**: Annually (automatic)

### 7.3 Deployment Architecture Diagram

![Deployment Architecture](./deployment-architecture.mermaid)

**Diagram Reference**: See `docs/deployment-architecture.mermaid` for complete deployment topology across dev/staging/production

**Key Components**:
- **Development**: Docker Compose with MockServer
- **Staging**: ECS Fargate in 2 AZs with RDS Multi-AZ
- **Production**: EKS Kubernetes with Multi-Region DR, read replicas, global datastore

---

## 8. Implementation Scale (For Cost Prediction)

### 8.1 Estimated File Count by Component

| Component | File Count | Notes |
|-----------|-----------|-------|
| **Backend Microservices** | 105 | 7 services × 15 files avg (models, routes, services, tests, config) |
| **AI Services** | 36 | 3 services × 12 files (models, inference, caching, tests) |
| **Frontend Portals** | 100 | 5 portals × 20 files avg (components, pages, hooks, styles, tests) |
| **HL7 Integration** | 10 | Mirth Connect channels (5 channels × 2 files: config XML + transform JS) |
| **DICOM Integration** | 5 | Orthanc configuration (orthanc.json, worklist config, plugins) |
| **Infrastructure** | 15 | Docker Compose (3 files), Kubernetes manifests (10 files), Terraform (2 files) |
| **Database** | 20 | Migration scripts (15 migrations), seed data (5 files) |
| **Tests** | 80 | Unit tests (50), integration tests (20), E2E tests (10) |
| **Documentation** | 10 | README files, API docs, deployment guides |
| **Configuration** | 10 | Environment configs, secrets templates, CI/CD pipelines |
| **Total** | **391 files** | Estimated implementation scale |

### 8.2 Detailed Breakdown

#### 8.2.1 Backend Microservices (105 files)

**Per Service Structure** (~15 files each):
```
service_name/
├── app/
│   ├── models/              # 3 files (domain models)
│   ├── routes/              # 2 files (API endpoints)
│   ├── services/            # 2 files (business logic)
│   ├── repositories/        # 1 file (database access)
│   └── utils/               # 1 file (helpers)
├── tests/
│   ├── unit/                # 3 files (unit tests)
│   └── integration/         # 1 file (integration tests)
├── requirements.txt         # 1 file (dependencies)
├── Dockerfile               # 1 file (container image)
└── README.md                # 1 file (service documentation)
```

**Services**:
1. Auth Service (15 files)
2. Patient Service (15 files)
3. Order Service (15 files)
4. Scheduling Service (15 files)
5. Exam Service (15 files)
6. Reporting Service (15 files)
7. Billing Service (15 files)

**Total**: 7 × 15 = **105 files**

#### 8.2.2 AI Services (36 files)

**Per Service Structure** (~12 files each):
```
ai_service_name/
├── models/
│   ├── model_weights/       # 1 file (PyTorch .pth or TensorFlow .h5)
│   └── model_loader.py      # 1 file (load model)
├── inference/
│   ├── predictor.py         # 1 file (prediction logic)
│   └── preprocessing.py     # 1 file (input preprocessing)
├── caching/
│   └── redis_cache.py       # 1 file (caching logic)
├── api/
│   └── routes.py            # 1 file (FastAPI endpoints)
├── tests/
│   ├── test_inference.py    # 1 file (unit tests)
│   └── test_api.py          # 1 file (integration tests)
├── config/
│   └── guidelines.json      # 1 file (clinical guidelines or training config)
├── requirements.txt         # 1 file (dependencies)
├── Dockerfile               # 1 file (container with GPU support)
└── README.md                # 1 file (service documentation)
```

**Services**:
1. AI Appropriateness Service (12 files)
2. AI Triage Service (12 files)
3. NLP Coding Service (12 files)

**Total**: 3 × 12 = **36 files**

#### 8.2.3 Frontend Portals (100 files)

**Per Portal Structure** (~20 files each):
```
portal_name/
├── src/
│   ├── components/          # 5 files (reusable UI components)
│   ├── pages/               # 4 files (page-level components)
│   ├── hooks/               # 2 files (custom React hooks)
│   ├── services/            # 2 files (API clients)
│   ├── stores/              # 1 file (Zustand state management)
│   ├── utils/               # 1 file (helper functions)
│   └── styles/              # 1 file (global styles)
├── tests/
│   └── components.test.tsx  # 2 files (component tests)
├── package.json             # 1 file (dependencies)
├── vite.config.ts           # 1 file (Vite configuration)
└── README.md                # 1 file (portal documentation)
```

**Portals**:
1. Referring Physician Portal (20 files)
2. Front Desk Portal (20 files)
3. Technologist Portal (20 files)
4. Radiologist Portal (20 files)
5. Billing Portal (20 files)

**Total**: 5 × 20 = **100 files**

#### 8.2.4 Integration Layer (15 files)

**HL7 Integration** (10 files):
- Mirth Connect channels (5 channels × 2 files each):
  - ORM Outbound: `orm_outbound_config.xml`, `orm_transform.js`
  - ORU Outbound: `oru_outbound_config.xml`, `oru_transform.js`
  - ADT Inbound: `adt_inbound_config.xml`, `adt_transform.js`
  - Eligibility Outbound: `eligibility_outbound_config.xml`, `eligibility_transform.js`
  - Eligibility Inbound: `eligibility_inbound_config.xml`, `eligibility_response.js`

**DICOM Integration** (5 files):
- `orthanc.json` (main configuration)
- `worklist.lua` (Lua script for MWL customization)
- `dicom_web.json` (DICOM Web plugin config)
- `modalities.json` (configured modalities)
- `orthanc_plugins.conf` (plugin configuration)

**Total**: 10 + 5 = **15 files**

#### 8.2.5 Infrastructure (15 files)

**Docker Compose** (3 files):
- `docker-compose.yml` (base services: postgres, redis, orthanc, mirth)
- `docker-compose.dev.yml` (dev overrides: mock-server, debug ports)
- `docker-compose.sta.yml` (staging overrides: production images, healthchecks)

**Kubernetes** (10 files):
- `k8s/namespace.yaml` (namespace definition)
- `k8s/configmap.yaml` (configuration)
- `k8s/secrets.yaml` (secrets template)
- `k8s/postgres.yaml` (StatefulSet)
- `k8s/redis.yaml` (Deployment)
- `k8s/kong.yaml` (API Gateway)
- `k8s/backend-services.yaml` (7 microservices)
- `k8s/ai-services.yaml` (3 AI services)
- `k8s/ingress.yaml` (Ingress controller)
- `k8s/hpa.yaml` (Horizontal Pod Autoscaler)

**Terraform** (2 files):
- `terraform/main.tf` (AWS infrastructure)
- `terraform/variables.tf` (variables)

**Total**: 3 + 10 + 2 = **15 files**

#### 8.2.6 Database (20 files)

**Migration Scripts** (15 files):
- `migrations/001_create_users_table.sql`
- `migrations/002_create_patients_table.sql`
- `migrations/003_create_insurance_table.sql`
- `migrations/004_create_orders_table.sql`
- `migrations/005_create_appointments_table.sql`
- `migrations/006_create_exams_table.sql`
- `migrations/007_create_reports_table.sql`
- `migrations/008_create_invoices_table.sql`
- `migrations/009_create_audit_logs_table.sql`
- `migrations/010_create_sessions_table.sql`
- `migrations/011_create_cpt_codes_table.sql`
- `migrations/012_create_icd10_codes_table.sql`
- `migrations/013_create_worklist_table.sql`
- `migrations/014_add_encryption_key_version.sql`
- `migrations/015_add_indexes.sql`

**Seed Data** (5 files):
- `seeds/users.sql` (demo users for all 7 roles)
- `seeds/patients.sql` (synthetic patient data)
- `seeds/cpt_codes.sql` (radiology CPT codes)
- `seeds/icd10_codes.sql` (common ICD-10 codes)
- `seeds/clinical_guidelines.sql` (appropriateness criteria)

**Total**: 15 + 5 = **20 files**

#### 8.2.7 Tests (80 files)

**Unit Tests** (50 files):
- Backend: 7 services × 5 test files = 35 files
- AI Services: 3 services × 5 test files = 15 files

**Integration Tests** (20 files):
- API endpoint tests: 10 files
- HL7 message tests: 5 files
- DICOM integration tests: 5 files

**End-to-End Tests** (10 files):
- User journey tests (5 journeys × 2 test files) = 10 files

**Total**: 50 + 20 + 10 = **80 files**

### 8.3 Lines of Code Estimate

| Component | Estimated LOC | Rationale |
|-----------|--------------|-----------|
| Backend Microservices | 21,000 | 105 files × 200 LOC avg (Python with FastAPI is concise) |
| AI Services | 5,400 | 36 files × 150 LOC avg (model inference code) |
| Frontend Portals | 15,000 | 100 files × 150 LOC avg (React components) |
| HL7 Integration | 1,500 | 10 files × 150 LOC avg (Mirth JavaScript transforms) |
| DICOM Integration | 500 | 5 files × 100 LOC avg (JSON/Lua config) |
| Infrastructure | 1,500 | 15 files × 100 LOC avg (YAML/Terraform) |
| Database | 4,000 | 20 files × 200 LOC avg (SQL migrations) |
| Tests | 16,000 | 80 files × 200 LOC avg (test code with assertions) |
| Documentation | 5,000 | 10 files × 500 LOC avg (markdown docs) |
| Configuration | 1,000 | 10 files × 100 LOC avg (JSON/YAML) |
| **Total** | **~70,000 LOC** | Comprehensive enterprise RIS implementation |

### 8.4 Development Timeline Estimate

Based on file count and complexity:

| Phase | Duration | Deliverables |
|-------|----------|--------------|
| **Phase 1: Infrastructure** | 1 week | Docker Compose, PostgreSQL, Mirth, Orthanc |
| **Phase 2: Core Services** | 3 weeks | Auth, Patient, Order, Scheduling services |
| **Phase 3: Clinical Services** | 2 weeks | Exam, Reporting, Billing services |
| **Phase 4: AI Services** | 2 weeks | Appropriateness, Triage, NLP services |
| **Phase 5: Frontend** | 3 weeks | 5 portals with core workflows |
| **Phase 6: Integration** | 2 weeks | HL7 channels, DICOM workflows |
| **Phase 7: Testing & QA** | 2 weeks | Unit, integration, E2E tests |
| **Total** | **15 weeks** | (~3.5 months) |

**Note**: This is an **optimistic timeline** assuming 2 full-time engineers. A 2-week demo deployment would require:
- Reducing scope to P0 features only
- Parallel development (4-6 engineers)
- Reusing existing libraries and templates
- Simplified testing (focus on happy path)

---

## 9. Risks & Open Questions

### 9.1 Technical Risks

#### 9.1.1 DICOM Modality Compatibility

**Risk**: Older imaging modalities may not support DICOM MWL or have outdated DICOM implementations

**Likelihood**: Medium  
**Impact**: High (zero typing workflow fails)

**Mitigation**:
- Test with target modality vendors during requirements phase
- Provide fallback manual entry workflow if MWL unavailable
- Use Orthanc compatibility layer to handle non-standard DICOM implementations
- Budget for modality firmware upgrades if needed

#### 9.1.2 HL7 Integration Complexity

**Risk**: External EMR systems may have custom HL7 implementations requiring extensive transformation logic

**Likelihood**: High  
**Impact**: Medium (additional development time)

**Mitigation**:
- Request HL7 interface specifications from target EMR vendors early
- Use Mirth Connect's flexible transformation engine for custom mappings
- Budget time for integration testing with test EMR environments
- Plan for iterative refinement based on real message examples

#### 9.1.3 AI Model Accuracy

**Risk**: AI appropriateness and triage models may have insufficient accuracy, requiring physician overrides

**Likelihood**: Medium  
**Impact**: Medium (reduced AI value proposition)

**Mitigation**:
- **Appropriateness**: Use rule-based engine (not ML) based on ACR Appropriateness Criteria for high accuracy
- **Triage**: Start with keyword detection (high precision), add computer vision cautiously
- **NLP Coding**: Provide suggestions only, always require physician review
- Track override rates and refine models based on feedback

#### 9.1.4 Performance Under Load

**Risk**: System may not meet performance targets (<2s page load, <3s AI response) under production load

**Likelihood**: Medium  
**Impact**: High (user dissatisfaction)

**Mitigation**:
- Implement aggressive caching (Redis) for AI results
- Use horizontal scaling (Kubernetes HPA) for load spikes
- Optimize database queries with proper indexes
- Conduct load testing early (Apache JMeter, 100 concurrent users)

#### 9.1.5 Voice-to-Text Accuracy for Medical Terms

**Risk**: AWS Transcribe Medical may have lower accuracy for rare medical terms or accents

**Likelihood**: Medium  
**Impact**: Low (radiologists review transcript)

**Mitigation**:
- Use custom vocabulary feature (1,000+ radiology terms)
- Allow radiologists to train on specific terms
- Provide fallback manual typing workflow
- Budget for Nuance Dragon Medical upgrade if AWS accuracy insufficient

### 9.2 Assumptions

#### 9.2.1 Technology Assumptions

| Assumption | Validation Required |
|------------|---------------------|
| **Standard PostgreSQL in Docker** is acceptable for development (not enterprise PostgreSQL with TDE) | Confirm with security team |
| **FastAPI** performance is sufficient for 100 concurrent users | Load testing required |
| **Orthanc** can handle 200-image studies without performance degradation | Stress testing required |
| **AWS Transcribe Medical** has <500ms latency for streaming | Integration testing required |
| **Mirth Connect Community Edition** has all required HL7 features (not Enterprise) | Feature comparison required |

#### 9.2.2 Integration Assumptions

| Assumption | Validation Required |
|------------|---------------------|
| External EMR supports **HL7 v2.5** (not 2.3 or 2.8) | Request EMR interface specifications |
| Imaging modalities support **DICOM MWL C-FIND** (not just manual entry) | Test with actual modalities |
| Insurance clearinghouse (Change Healthcare) supports **HL7 270/271** (not SOAP/REST API) | Review API documentation |
| External EMR accepts **HL7 ORU^R01** with embedded PDF reports (not FHIR DiagnosticReport) | Confirm with EMR vendor |

#### 9.2.3 Operational Assumptions

| Assumption | Validation Required |
|------------|---------------------|
| Facility has **stable internet connection** (10 Mbps upload for DICOM) | Network assessment required |
| **100 concurrent users** is accurate peak load estimate | Validate with facility administrators |
| **25,000 exams/year** is accurate volume estimate | Review historical data |
| Radiologists are willing to use **voice-to-text** (not traditional transcription) | User acceptance testing required |

### 9.3 Open Questions

#### 9.3.1 Requirements Clarifications

| Question | Impact on Design | Decision Needed By |
|----------|------------------|-------------------|
| **Which specific EMR system** will be integrated? (Epic, Cerner, Allscripts, etc.) | HL7 message format, custom segments | Week 1 |
| **Which modality vendors** are in the facility? (GE, Siemens, Philips, etc.) | DICOM compatibility, firmware versions | Week 1 |
| **What is the acceptable downtime** for database maintenance? | Backup strategy, maintenance windows | Week 2 |
| Should the system support **multiple facilities** (different locations)? | Data partitioning, multi-tenancy | Week 1 |
| Is **patient portal** (P1 feature) required for MVP or can it be deferred? | Scope, timeline | Week 1 |
| What is the **disaster recovery RTO/RPO** requirement? | DR infrastructure, cost | Week 2 |

#### 9.3.2 Technical Decisions Pending

| Question | Options | Recommendation |
|----------|---------|----------------|
| Should we use **PostgreSQL TDE** (requires enterprise version) or **field-level encryption** (standard PostgreSQL)? | TDE: Transparent, all data encrypted. Field-level: Granular, standard PostgreSQL | **Field-level** (cost-effective, sufficient for MVP) |
| Should frontend use **React** (popular), **Vue** (simpler), or **Angular** (enterprise)? | React: Large ecosystem. Vue: Easy to learn. Angular: Opinionated | **React** (team experience, ecosystem) |
| Should AI services use **PyTorch** (research-friendly) or **TensorFlow** (production-optimized)? | PyTorch: Easier debugging. TensorFlow: Better serving | **PyTorch** (team experience) |
| Should we use **AWS** (mature), **Azure** (Microsoft integration), or **GCP** (Google AI)? | AWS: Most services. Azure: AD integration. GCP: AI/ML tools | **AWS** (most mature healthcare offerings) |

#### 9.3.3 Integration Clarifications

| Question | Impact | Priority |
|----------|--------|----------|
| Does the external EMR support **mutual TLS** for HL7 connections? | Security architecture | High |
| Are imaging modalities **on the same network** as the RIS servers? | Network architecture, firewall rules | High |
| Does the facility have an existing **PACS system** that needs integration? | DICOM architecture, avoid duplicating storage | High |
| Are there existing **billing codes** (CPT/ICD-10) that must be used? | CPT/ICD-10 seed data | Medium |

### 9.4 Risk Mitigation Summary

| Risk Category | Mitigation Strategy |
|---------------|---------------------|
| **Integration Risks** | Early vendor engagement, test environments, iterative refinement |
| **Performance Risks** | Load testing, caching, horizontal scaling, query optimization |
| **Security Risks** | Multi-layer encryption, penetration testing, HIPAA compliance audit |
| **AI Accuracy Risks** | Rule-based engines (not pure ML), human-in-the-loop, override mechanisms |
| **Operational Risks** | Comprehensive documentation, training materials, 24/7 support plan |

---

## 10. Stakeholder Approval Matrix

| Stakeholder | Role | Review Scope | Approval Status | Comments |
|-------------|------|--------------|-----------------|----------|
| **Product Owner** | Business Sponsor | Business requirements alignment, ROI | ⏳ Pending | Needs to confirm P0 scope is sufficient for demo |
| **Clinical Director** | Radiologist | Clinical workflows, AI appropriateness, report creation | ⏳ Pending | Needs to validate voice-to-text workflow |
| **IT Director** | Infrastructure | Cloud architecture, scalability, disaster recovery | ⏳ Pending | Needs to confirm AWS vs Azure decision |
| **HIPAA Compliance Officer** | Security & Privacy | Encryption, audit logging, access controls | ⏳ Pending | Needs to review field-level encryption approach |
| **Integration Architect** | EMR Integration | HL7 message formats, DICOM specifications | ⏳ Pending | Needs EMR interface specifications |
| **CFO** | Financial | Budget, cost projections, implementation timeline | ⏳ Pending | Needs detailed cost breakdown |
| **Lead Developer (Backend)** | Technical Implementation | Microservices architecture, API design | ⏳ Pending | Needs to confirm FastAPI choice |
| **Lead Developer (Frontend)** | Technical Implementation | Frontend architecture, user experience | ⏳ Pending | Needs to confirm React + TypeScript |
| **QA Manager** | Testing & Quality | Test strategy, acceptance criteria | ⏳ Pending | Needs test plan aligned with user journeys |
| **DevOps Engineer** | Deployment & Operations | CI/CD pipeline, monitoring, alerting | ⏳ Pending | Needs Kubernetes vs ECS decision |

### 10.1 Approval Workflow

**Phase 1: Initial Review** (This Document)
- Stakeholders review system design document
- Provide feedback and questions via comments
- Architect addresses feedback and updates document

**Phase 2: Technical Approval**
- Lead Developers approve technology choices
- Integration Architect approves HL7/DICOM specifications
- IT Director approves cloud architecture

**Phase 3: Compliance Approval**
- HIPAA Compliance Officer approves security architecture
- Clinical Director approves clinical workflows

**Phase 4: Business Approval**
- Product Owner approves scope and requirements
- CFO approves budget and timeline

**Phase 5: Final Sign-Off**
- All stakeholders provide written approval
- System Architect proceeds to implementation planning

### 10.2 Next Steps

Upon approval of this system design:

1. **Week 1**: Infrastructure setup (Docker Compose, PostgreSQL, Mirth, Orthanc)
2. **Week 2**: Core service development begins (Auth, Patient, Order services)
3. **Week 3**: Integration testing with test EMR and modalities
4. **Week 4**: AI service development and frontend portal implementation
5. **Week 5**: End-to-end testing and user acceptance testing
6. **Week 6**: Security audit, HIPAA compliance validation
7. **Week 7**: Staging deployment and production readiness review
8. **Week 8**: Production deployment and go-live support

---

## Appendices

### Appendix A: Glossary

| Term | Definition |
|------|------------|
| **ACR** | American College of Radiology - professional organization providing clinical guidelines |
| **Accession Number** | Unique identifier for an imaging order (e.g., ORD-2026-001) |
| **ADT** | Admission, Discharge, Transfer - HL7 message type for patient demographics |
| **AES-256** | Advanced Encryption Standard with 256-bit key - symmetric encryption algorithm |
| **C-FIND** | DICOM query service for searching studies or modality worklist |
| **C-MOVE** | DICOM retrieve service for transferring images between systems |
| **C-STORE** | DICOM storage service for sending images from modality to PACS/RIS |
| **CPT** | Current Procedural Terminology - medical procedure coding system |
| **DICOM** | Digital Imaging and Communications in Medicine - standard for medical images |
| **Fernet** | Symmetric encryption scheme (AES-128 in CBC mode with HMAC authentication) |
| **HIPAA** | Health Insurance Portability and Accountability Act - US healthcare privacy law |
| **HL7** | Health Level Seven - international standard for healthcare data exchange |
| **ICD-10** | International Classification of Diseases, 10th Revision - diagnosis coding system |
| **JWT** | JSON Web Token - token-based authentication standard |
| **MLLP** | Minimal Lower Layer Protocol - HL7 transport protocol over TCP |
| **MRN** | Medical Record Number - unique patient identifier |
| **MWL** | Modality Worklist - DICOM service providing scheduled exams to modalities |
| **ORM** | Order Message - HL7 message type for orders |
| **ORU** | Observation Result Unsolicited - HL7 message type for results |
| **PHI** | Protected Health Information - individually identifiable health data |
| **RBAC** | Role-Based Access Control - authorization model based on user roles |
| **RPO** | Recovery Point Objective - maximum acceptable data loss (e.g., 1 hour) |
| **RTO** | Recovery Time Objective - maximum acceptable downtime (e.g., 4 hours) |
| **Study UID** | Study Instance UID - globally unique identifier for a DICOM study |
| **WADO-RS** | Web Access to DICOM Objects RESTful Services - HTTP-based DICOM retrieval |

### Appendix B: Reference Diagrams

This system design references the following Mermaid diagrams in the `docs/` directory:

1. **architecture-high-level.mermaid** - Complete system topology (Section 3.3)
2. **dataflow-order-entry.mermaid** - Order entry with AI appropriateness sequence (Section 5.1)
3. **dataflow-dicom-workflow.mermaid** - DICOM MWL and C-STORE workflow sequence (Section 5.3)
4. **dataflow-report-signoff.mermaid** - Report creation and HL7 transmission sequence (Section 5.4)
5. **security-architecture.mermaid** - Multi-layer security architecture (Section 7.2)
6. **deployment-architecture.mermaid** - Dev/staging/production deployment topology (Section 7.3)

### Appendix C: Technology Stack Summary

**Backend**:
- Language: Python 3.11+
- Framework: FastAPI 0.110+
- Database: PostgreSQL 15+
- Cache: Redis 7.2+
- Message Queue: RabbitMQ 3.12+ (future)
- HL7 Broker: Mirth Connect 4.4+
- DICOM Server: Orthanc 1.12+

**Frontend**:
- Language: TypeScript 5.4+
- Framework: React 18+
- Build Tool: Vite 5.2+
- State Management: Zustand 4.5+
- UI Library: Tailwind CSS + shadcn/ui

**AI/ML**:
- Framework: PyTorch 2.2+
- NLP Model: BioBERT / ClinicalBERT
- Model Serving: FastAPI

**Infrastructure**:
- Containers: Docker 24+
- Orchestration: Docker Compose (dev) / Kubernetes 1.28+ (prod)
- Cloud: AWS (RDS, ECS/EKS, ElastiCache, S3, KMS)
- Monitoring: Prometheus + Grafana

**Security**:
- Authentication: JWT with RS256 signing
- Encryption: Fernet (AES-256), TLS 1.3
- Key Management: AWS KMS

---

**Document End**

This system design document provides a comprehensive architecture for the Enterprise Radiology Information System. All stakeholders are requested to review and provide approval or feedback.

For questions or clarifications, contact: Bob (System Architect)
