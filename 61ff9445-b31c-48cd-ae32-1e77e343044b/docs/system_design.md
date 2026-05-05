# System Design Document: Enterprise Radiology Information System (RIS)

**Document Version:** 1.0  
**Date:** May 5, 2026  
**Author:** Bob (System Architect)  
**Status:** Draft for Approval  
**Project:** Enterprise RIS - AI-Native, Cloud-First Radiology Information System

---

## Table of Contents

1. [Scope & Goals](#1-scope--goals)
2. [Requirements Analysis](#2-requirements-analysis)
3. [System Architecture](#3-system-architecture)
4. [Component Descriptions](#4-component-descriptions)
5. [User Journey Mapping](#5-user-journey-mapping)
6. [Data Flow & Conceptual Data Model](#6-data-flow--conceptual-data-model)
7. [Cloud Architecture](#7-cloud-architecture)
8. [Implementation Scale](#8-implementation-scale)
9. [Risks & Open Questions](#9-risks--open-questions)
10. [Stakeholder Approval Matrix](#10-stakeholder-approval-matrix)

---

## 1. Scope & Goals

### 1.1 Vision

Create a next-generation Radiology Information System that leverages AI-agentic workflows to eliminate manual processes, reduce diagnostic delays, and improve revenue cycle efficiency while maintaining the highest standards of HIPAA compliance and interoperability.

### 1.2 Target Market

- **Primary:** Outpatient radiology centers (single-location or small chains with 2-5 locations)
- **Secondary:** Multi-specialty imaging centers with 3-10 modalities
- **Tertiary:** Community hospitals with dedicated outpatient imaging departments

### 1.3 Product Positioning

**Positioning Statement:** "An AI-native, cloud-first Radiology Information System purpose-built for outpatient imaging centers. Streamlined workflows optimize patient throughput, intelligent automation reduces administrative burden, and seamless referring physician engagement drives referral growth—all at a fraction of enterprise RIS costs."

**Competitive Advantages:**
1. Outpatient-optimized workflows (not hospital workflows adapted for outpatient)
2. AI-first design (embedded in core workflows for scheduling, triage, coding)
3. Referring physician engagement (direct order entry portal with real-time status)
4. Modern architecture (cloud-native microservices, scales from single-location to multi-site)
5. Rapid deployment (4-8 week implementation vs. 6-12 months for traditional RIS)
6. Transparent pricing (SaaS subscription, per-exam pricing, no hidden costs)

### 1.4 P0 Requirements Summary (212 Requirements)

This design addresses **only P0 requirements** from the PRD to achieve MVP (Minimum Viable Product) status for demo and pilot deployment.

#### Core Functional Areas

**1. Order Management (24 P0 requirements)**
- Referring physician order entry portal with AI appropriateness checking
- ACR Select-style appropriateness scoring (1-9 scale) with rationale
- Order status tracking with real-time updates
- HL7 ORM^O01 integration for order receipt from EMR systems
- Order placement time target: <2 minutes end-to-end

**2. Patient Management (18 P0 requirements)**
- Patient registration via HL7 ADT^A04 messages
- Demographics management with validation
- Insurance verification via HL7 270/271 (eligibility inquiry/response)
- Patient merge support via HL7 ADT^A40
- MRN uniqueness within organization (multi-tenant isolation)

**3. Scheduling (26 P0 requirements)**
- 3-pane scheduling interface (patient info + modality calendar + AI suggestions)
- AI-powered scheduling optimization for modality utilization
- Real-time calendar availability with conflict prevention
- Appointment confirmation via HL7 SIU^S12 to EMR
- DICOM Modality Worklist (MWL) generation for zero manual entry
- Scheduling time target: <3 minutes per exam

**4. Exam Workflow (31 P0 requirements)**
- Zero manual patient entry via DICOM MWL consumption
- Tech worksheet documentation (tablet-based, <2 minutes)
- DICOM MPPS (Modality Performed Procedure Step) status updates
- Image storage to PACS via DICOM C-STORE
- Storage commitment verification (5-minute timeout)
- Automated radiologist notification upon image availability

**5. Reporting (42 P0 requirements)**
- AI-prioritized worklist with triage scores (1-5 priority levels)
- 3-pane reporting interface (clinical context + PACS viewer + reporting)
- Voice-to-text dictation with real-time transcription (<200ms latency)
- Structured reporting templates
- Digital signature workflow
- Report delivery to EMR via HL7 ORU^R01 within 5 minutes
- Critical result communication within 15 minutes for STAT findings

**6. Billing (34 P0 requirements)**
- AI-powered CPT/ICD-10 coding with NLP engine
- Confidence scoring for AI-suggested codes (>80% threshold for auto-acceptance)
- Manual code review and adjustment interface
- Billing charge posting via HL7 DFT^P03
- Clean claims rate target: >95% on first submission
- Accounts receivable tracking with <30 days target

**7. Real-time Notifications (37 P0 requirements)**
- WebSocket-based status updates for all workflow events
- Multi-instance coordination via Redis Pub/Sub
- RBAC-filtered event broadcasting per organization
- Event types: ORDER_STATUS_CHANGED, PATIENT_REGISTERED, EXAM_SCHEDULED, EXAM_IN_PROGRESS, IMAGES_AVAILABLE, REPORT_SIGNED, BILLING_UPDATED

### 1.5 Non-Goals (Out of Scope for P0)

The following features are **NOT included** in this design (P1/P2 requirements):

- Advanced analytics dashboards (basic operational analytics only)
- Revenue cycle management beyond billing charge posting
- Patient portal for self-scheduling
- Mobile applications for iOS/Android
- Multi-language support (English only for P0)
- Integration with revenue cycle management (RCM) vendors
- Contrast reaction tracking and management
- Quality assurance (QA) workflows for peer review
- Teaching file management
- Research protocols and clinical trials support

### 1.6 Success Criteria

#### Clinical Impact
- **Zero** wrong-patient imaging events via DICOM MWL
- **<15 minutes** for STAT critical result communication
- **>90%** agreement with ACR Appropriateness Criteria

#### Operational Impact
- **<12-hour** routine report turnaround time
- **>80%** modality utilization
- **<10%** no-show rate

#### Financial Impact
- **>95%** clean claims rate on first submission
- **<30 days** in accounts receivable
- **+10%** revenue per exam through improved coding accuracy

#### User Satisfaction
- **>4.5/5** user satisfaction score across all personas
- **>90%** system adoption rate by month 3
- **100%** training completion within 2 weeks

---

## 2. Requirements Analysis

### 2.1 Data Requirements

#### Patient Data
- **Demographics:** Full name, MRN, DOB, sex, contact information, address
- **Insurance:** Primary and secondary insurance with policy numbers (encrypted), eligibility status
- **Clinical History:** Prior imaging exams, allergies, contrast contraindications
- **DICOM Identifiers:** Patient ID (maps to MRN), Patient Name, DOB, Sex for MWL
- **Privacy Requirements:** SSN encrypted, PHI fields tracked in audit logs

#### Order Data
- **Order Details:** Accession number (unique per organization), exam code, exam type, clinical indication
- **Ordering Provider:** NPI, name, facility, contact information
- **Priority:** STAT, URGENT, ROUTINE priority levels
- **Appropriateness:** AI score (1-9), rationale, alternative recommendations
- **HL7 Integration:** Full HL7 ORM^O01 message stored for audit trail

#### Exam Data
- **Scheduling:** Scheduled date/time, modality type, room, technologist assignment
- **DICOM Workflow:** Study Instance UID, scheduled station AE Title, MPPS status
- **Timing:** Scheduled duration, actual start/end times, turnaround metrics
- **Image Metadata:** PACS archive status, image availability flag, storage commitment confirmation
- **AI Triage:** Priority score (1-5), reasoning, confidence level

#### Report Data
- **Content:** Report text with structured sections (History, Technique, Findings, Impression)
- **Status:** DRAFT, FINAL, AMENDED with timestamps for each transition
- **Signatures:** Digital signature with timestamp, radiologist NPI
- **Voice Transcription:** Audio stream metadata, transcription accuracy metrics
- **AI Coding:** CPT/ICD-10 codes with confidence scores, manual adjustments tracking

#### Billing Data
- **Charges:** CPT codes with modifiers, ICD-10 diagnosis codes, charge amounts
- **Payer Information:** Primary/secondary insurance, authorization numbers
- **Status:** Claim submission status, payment tracking, denial management
- **Financial Metrics:** Total charges, insurance payments, patient responsibility

### 2.2 Integration Requirements Overview

#### HL7 v2.x Integration
**Purpose:** Bidirectional messaging with EMR systems for patient registration, orders, reports, billing

**Inbound Messages (EMR → RIS):**
- **ADT^A04** - Register outpatient (creates patient record)
- **ADT^A08** - Update patient demographics (updates existing patient)
- **ADT^A40** - Merge patient records (consolidates duplicate patients)
- **ORM^O01** - New/updated imaging orders (creates orders with AI appropriateness check)
- **270** - Insurance eligibility inquiry (synchronous, 5-second SLA)

**Outbound Messages (RIS → EMR):**
- **ORU^R01** - Radiology reports (sent within 5 minutes of signature)
- **SIU^S12** - Appointment notifications (sent upon exam scheduling)
- **DFT^P03** - Billing charges with CPT/ICD-10 codes
- **271** - Eligibility response (synchronous reply to 270 inquiry)

**Performance Requirements:**
- HL7 ACK response time: <500ms for all inbound messages
- Asynchronous processing via RabbitMQ for non-blocking workflows
- Message retry logic with exponential backoff (3 attempts, then dead letter queue)
- Message archival for 7 years (HIPAA compliance)

#### DICOM Integration
**Purpose:** Modality worklist, image storage, prior study retrieval

**Service Class Providers (SCP):**
- **Modality Worklist (C-FIND)** - Provides scheduled exams to imaging modalities
- **Storage Commitment (N-ACTION/N-EVENT-REPORT)** - Verifies PACS image archival
- **Query/Retrieve (C-FIND/C-MOVE)** - Retrieves prior studies from PACS

**Performance Requirements:**
- MWL query response time: <2 seconds
- Storage commitment timeout: 5 minutes (failure triggers alert)
- Prior study retrieval: <30 seconds for typical 100-image study

**Security:**
- AE Title and IP address validation for all DICOM associations
- DICOM TLS encryption for all traffic
- Mutual TLS (mTLS) for high-security environments

#### FHIR R4 Integration
**Purpose:** Standards-based read-only API for external integrations

**Resources Exposed:**
- **Patient** - Patient demographics and identifiers
- **DiagnosticReport** - Radiology reports with observations
- **ImagingStudy** - Exam metadata with DICOM study/series references

**Performance Requirements:**
- API response time: <300ms for p95
- Pagination support for large result sets (max 100 resources per page)
- OAuth 2.0 authentication with scope-based access control

#### AI Service Integration
**Purpose:** External AI services for appropriateness, triage, coding, voice transcription

**Services:**
1. **ACR Select Appropriateness API** - Scores exam appropriateness (1-9 scale) with rationale
2. **Worklist Triage Priority API** - Assigns priority scores (1-5) based on exam metadata
3. **NLP Coding Engine API** - Extracts CPT/ICD-10 codes from report text
4. **Voice-to-Text Streaming API** - Real-time transcription via WebSocket (<200ms latency)

**Reliability Requirements:**
- Circuit breaker pattern (Resilience4j) with 50% failure threshold
- Fallback to manual workflows when AI services unavailable
- Response caching for appropriateness checks (24-hour TTL)

### 2.3 Performance Requirements

| Metric | Target | Measurement Method |
|--------|--------|-------------------|
| HL7 ACK Response Time | <500ms | Prometheus metric: `hl7_ack_duration_seconds{p95}` |
| Order Placement (End-to-End) | <2 minutes | User journey timing from order entry to confirmation |
| Scheduling (Per Exam) | <3 minutes | User journey timing from search to appointment confirmation |
| Report Delivery to EMR | <5 minutes | Time from signature to HL7 ORU^R01 ACK |
| Critical Result Communication | <15 minutes | Time from report signature to referring physician notification for STAT exams |
| Voice Transcription Latency | <200ms per chunk | WebSocket message round-trip time |
| API Response Time (p95) | <300ms | Prometheus metric: `http_request_duration_seconds{p95}` |
| System Uptime | 99.9% (43 min/month downtime) | Uptime monitoring across all services |
| Database Query Time (p95) | <100ms | PostgreSQL slow query log |
| WebSocket Notification Latency | <500ms | End-to-end event propagation time |

### 2.4 Security Requirements

#### HIPAA Compliance
- **Encryption at Rest:** AES-256 for all PHI fields (SSN, insurance policy numbers)
- **Encryption in Transit:** TLS 1.3 for all HTTP/WebSocket, MLLP over TLS for HL7, DICOM TLS for modality connections
- **Audit Logging:** Comprehensive PHI access logging with 7-year retention, tamper-proof append-only logs
- **Access Control:** Role-based access control (RBAC) with 7 roles, row-level security (RLS) for multi-tenancy
- **Authentication:** Multi-factor authentication (MFA) required, OAuth 2.0 + SAML 2.0 SSO support
- **Data Privacy:** Minimum necessary principle enforced via RBAC, PHI field access tracking per audit log

#### Network Security
- **Perimeter Defense:** Web Application Firewall (WAF) with DDoS protection, rate limiting
- **Network Segmentation:** Private subnets for application and data tiers, no direct public internet access
- **TLS Termination:** Application Load Balancer (ALB) terminates TLS 1.3, enforces HTTPS-only
- **Service-to-Service:** Mutual TLS (mTLS) for internal microservice communication
- **Secrets Management:** HashiCorp Vault or AWS Secrets Manager for API keys, database credentials

#### Application Security
- **Authentication:** OAuth 2.0 with JWT tokens (15-minute expiration), refresh tokens (7-day expiration)
- **Authorization:** Spring Security with method-level annotations, PostgreSQL RLS for data-level isolation
- **Input Validation:** Comprehensive validation at API boundaries, SQL injection prevention via parameterized queries
- **Session Management:** Redis-based session store with secure cookie flags (HttpOnly, Secure, SameSite)
- **CORS Policy:** Restrictive CORS allowing only trusted frontend origins

---

## 3. System Architecture

### 3.1 Technology Stack

#### Backend Architecture: Spring Boot Microservices

**Framework Selection Rationale:**
- **Spring Boot 3.x with Java 17+:** Mature ecosystem, excellent HIPAA-compliant libraries (HAPI HL7/FHIR, dcm4che DICOM), strong community support for healthcare integrations
- **Microservices Pattern:** Independent scaling of high-traffic components (HL7 adapter, DICOM service), technology flexibility for specialized services, fault isolation

**Services:**
1. **ris-core-api** (Port 8080, 2-10 instances) - Order, Patient, Scheduling, Reporting, User Management
2. **ris-hl7-adapter** (Port 2575/2576, 2-4 instances) - HL7 v2.x message processing with HAPI library
3. **ris-dicom-service** (Port 11112/11113, 2-3 instances) - DICOM protocol with dcm4che library
4. **ris-ai-client** (Port 8083, 3-6 instances) - AI service integration with circuit breaker
5. **ris-notification-service** (Port 4100, 2-5 instances) - WebSocket STOMP with Redis Pub/Sub
6. **ris-fhir-api** (Port 8081, 2-4 instances) - HAPI FHIR Server R4

#### Frontend Architecture: React with TypeScript

**Framework Selection Rationale:**
- **React 18+ with TypeScript 5+:** Type safety reduces runtime errors, excellent ecosystem for medical UI components, strong developer talent pool
- **Vite 4+:** Fast build times (<2s for dev server start), modern ES module support, optimized production builds
- **Material-UI (MUI) or Ant Design:** Healthcare-appropriate component library, accessibility compliance (WCAG 2.1 AA), customizable theming

**Key Libraries:**
- **State Management:** Redux Toolkit or Zustand (lightweight alternative)
- **API Client:** Axios with interceptors for auth token refresh, error handling
- **WebSocket:** SockJS + STOMP for real-time notifications
- **Router:** React Router v6 for single-page application navigation
- **Forms:** React Hook Form with Yup validation

#### Data Tier

**1. PostgreSQL 14+ (Primary Database)**
- **Instance Type:** db.r5.2xlarge (8 vCPU, 64 GB RAM)
- **Storage:** 2 TB SSD with auto-scaling up to 10 TB
- **Configuration:** Primary/Standby replica with multi-AZ failover
- **Connection Pooling:** HikariCP with max 20 connections per service instance
- **Row-Level Security (RLS):** Multi-tenant isolation via organization_id policies
- **Partitioning:** Time-based partitioning for audit_logs table (monthly partitions)

**2. Redis 7.0+ (Cache & Pub/Sub)**
- **Instance Type:** cache.r5.large (2 vCPU, 13 GB RAM)
- **Configuration:** 3 master + 3 replica nodes in cluster mode
- **Use Cases:**
  - Session store (15-minute TTL)
  - API response cache (TTL varies by endpoint: 1 min for orders, 5 min for patients)
  - WebSocket Pub/Sub coordination across notification service instances

**3. RabbitMQ 3.12+ (Message Queue)**
- **Instance Type:** 4 vCPU, 16 GB RAM per node
- **Configuration:** 3-node cluster with mirrored queues
- **Queues:**
  - `hl7.inbound` - Topic exchange for ADT/ORM messages
  - `hl7.outbound` - Topic exchange for ORU/SIU/DFT messages
  - `hl7.dlq` - Dead letter queue for failed messages
- **Durability:** All queues durable with persistent messages

#### Storage Layer

**Object Storage:** AWS S3 / Google Cloud Storage / Azure Blob Storage
- DICOM images (referenced by Study Instance UID)
- Report PDFs (generated on-demand)
- Audit logs (archived after 90 days for 7-year retention)
- User signature images

**Backup Storage:**
- Database snapshots (daily incremental, weekly full)
- HL7 message archive (7-year retention for compliance)

#### Infrastructure & Observability

**Load Balancing & Edge:**
- Application Load Balancer (ALB) - Layer 7 with TLS 1.3 termination, health checks
- CDN (CloudFront/Cloud CDN) - Static asset caching, edge optimization
- WAF - DDoS protection, rate limiting (100 req/sec per IP), SQL injection detection

**Monitoring & Logging:**
- **Prometheus** - Metrics collection (5-second scrape interval)
- **Grafana** - Dashboards (system health, business KPIs, HL7/DICOM metrics)
- **ELK Stack** (Elasticsearch, Logstash, Kibana) - Centralized logging with 90-day retention
- **Jaeger** - Distributed tracing for microservices (10% sampling rate)

**Secrets Management:**
- HashiCorp Vault or AWS Secrets Manager
- Automatic secret rotation (database credentials every 90 days)
- Environment-specific secret namespaces (dev, staging, production)

**Certificate Management:**
- cert-manager (Kubernetes) or AWS Certificate Manager
- Automatic TLS certificate renewal via Let's Encrypt or internal CA

### 3.2 Architecture Pattern

**Pattern:** Microservices with Event-Driven Communication

**Rationale:**
- **Scalability:** Independent scaling of high-traffic components (HL7 adapter processes 1000+ messages/hour, DICOM service handles 500+ MWL queries/day)
- **Fault Isolation:** Failure in DICOM service doesn't impact order management
- **Technology Flexibility:** Specialized services use optimal technology (HAPI for HL7, dcm4che for DICOM)
- **Team Autonomy:** Backend engineers can work on separate services with minimal coordination

**Communication Patterns:**
- **Synchronous:** REST APIs for request-response workflows (frontend → core API)
- **Asynchronous:** RabbitMQ for HL7 message processing, WebSocket for real-time notifications
- **Event-Driven:** Redis Pub/Sub for cross-service event broadcasting (exam completed → notification service)

### 3.3 Component Diagram

```
┌─────────────────────────────────────────────────────────────────────────┐
│                          PUBLIC INTERNET                                 │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐ │
│  │   Web    │  │   EMR    │  │ Modality │  │   PACS   │  │    AI    │ │
│  │  Users   │  │ Systems  │  │  (DICOM) │  │  System  │  │ Services │ │
│  └──────────┘  └──────────┘  └──────────┘  └──────────┘  └──────────┘ │
└─────────────────────────────────────────────────────────────────────────┘
         │              │              │              │              │
         │              │              │              │              │
┌─────────────────────────────────────────────────────────────────────────┐
│                       EDGE & SECURITY LAYER                              │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐ │
│  │   CDN    │  │   WAF    │  │   ALB    │  │HL7 Gateway│ │DICOM Gate│ │
│  │ (Static) │  │ (DDoS)   │  │(TLS 1.3) │  │(MLLP/TLS)│  │(TLS/mTLS)│ │
│  └──────────┘  └──────────┘  └──────────┘  └──────────┘  └──────────┘ │
└─────────────────────────────────────────────────────────────────────────┘
         │              │              │              │              │
         ▼              ▼              ▼              ▼              ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                   APPLICATION TIER (PRIVATE SUBNET)                      │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐ │
│  │ Core API │  │HL7 Adapt │  │  DICOM   │  │AI Client │  │ WebSocket│ │
│  │  :8080   │  │:2575/2576│  │:11112/113│  │  :8083   │  │  :4100   │ │
│  │ 2-10 inst│  │ 2-4 inst │  │ 2-3 inst │  │ 3-6 inst │  │ 2-5 inst │ │
│  └──────────┘  └──────────┘  └──────────┘  └──────────┘  └──────────┘ │
│       │              │              │              │              │      │
│       └──────────────┴──────────────┴──────────────┴──────────────┘      │
│                                     │                                     │
└─────────────────────────────────────┼─────────────────────────────────────┘
                                      │
                                      ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                     DATA TIER (PRIVATE SUBNET)                           │
│  ┌──────────────────┐  ┌──────────────────┐  ┌──────────────────┐     │
│  │   PostgreSQL     │  │   Redis Cluster  │  │  RabbitMQ Cluster│     │
│  │   Primary +      │  │  3 Master +      │  │    3 Nodes       │     │
│  │   Standby        │  │  3 Replica       │  │  Mirrored Queues │     │
│  │   Multi-AZ       │  │  Session/Cache   │  │  HL7 In/Out/DLQ  │     │
│  └──────────────────┘  └──────────────────┘  └──────────────────┘     │
└─────────────────────────────────────────────────────────────────────────┘
                                      │
                                      ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                         STORAGE LAYER                                    │
│  ┌──────────────────────────────────────────────────────────────┐      │
│  │  S3/Cloud Storage: DICOM Images, Report PDFs, Audit Logs     │      │
│  │  Backup Storage: Database Snapshots (7-year retention)        │      │
│  └──────────────────────────────────────────────────────────────┘      │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## 4. Component Descriptions

### 4.1 ris-core-api (Core Application Service)

**Responsibility:**
Central REST API service handling core business logic for order management, patient management, scheduling, reporting workflow, user management, and billing.

**Technology Stack:**
- Spring Boot 3.x with Spring Web MVC
- Spring Data JPA with Hibernate
- Spring Security with OAuth 2.0
- Jackson for JSON serialization
- Flyway for database migrations

**Modules:**
1. **Order Management** - Order creation, updates, status tracking, AI appropriateness integration
2. **Patient Management** - CRUD operations, demographics validation, insurance linkage
3. **Scheduling** - Calendar management, AI scheduling suggestions, conflict detection
4. **Reporting Workflow** - Report drafting, signing, HL7 ORU generation
5. **User Management** - Authentication, authorization, role management, MFA

**Inputs:**
- REST API requests from frontend (JSON over HTTPS)
- HL7 messages from hl7-adapter via RabbitMQ (ADT, ORM processing)
- DICOM metadata from dicom-service (exam status updates)
- AI service responses from ai-client (appropriateness scores, triage priorities, coding suggestions)

**Outputs:**
- REST API responses to frontend (JSON)
- Database writes to PostgreSQL (patients, orders, reports, billing)
- HL7 message generation requests to hl7-adapter via RabbitMQ (ORU, SIU, DFT)
- WebSocket events to notification-service (order status changes, report signatures)
- S3 uploads (report PDFs, audit logs)

**Communication:**
- **Frontend:** HTTP/HTTPS REST API with JWT authentication
- **hl7-adapter:** RabbitMQ queues (`hl7.inbound` consumer, `hl7.outbound` producer)
- **dicom-service:** HTTP REST API for exam status queries
- **ai-client:** HTTP REST API for AI service requests
- **notification-service:** Redis Pub/Sub for event broadcasting
- **PostgreSQL:** JDBC connection pool (HikariCP)
- **Redis:** Jedis client for session storage and caching

**Scaling:** Horizontal (2-10 instances) with sticky sessions via ALB, stateless design with Redis session store

**Health Check:** `/actuator/health` endpoint checked every 30 seconds by ALB

### 4.2 ris-hl7-adapter (HL7 Integration Service)

**Responsibility:**
Bidirectional HL7 v2.x message processing for EMR integration. Receives inbound messages (ADT, ORM, 270), parses with HAPI library, queues for processing, generates outbound messages (ORU, SIU, DFT, 271), sends via MLLP over TLS.

**Technology Stack:**
- Spring Boot 3.x with Spring Integration
- HAPI HL7 v2.5+ library for parsing/generation
- MLLP (Minimal Lower Layer Protocol) over TLS 1.3
- RabbitMQ for async message processing

**Inputs:**
- HL7 messages from EMR via MLLP on port 2575/2576 (ADT^A04/A08/A40, ORM^O01, 270 eligibility inquiry)
- HL7 generation requests from core-api via RabbitMQ (ORU^R01, SIU^S12, DFT^P03, 271 eligibility response)

**Outputs:**
- HL7 ACK messages to EMR (synchronous, <500ms SLA)
- Parsed HL7 messages to core-api via RabbitMQ for processing
- HL7 messages to EMR via MLLP (ORU, SIU, DFT)
- Message archive to S3 (7-year retention for HIPAA compliance)

**Communication:**
- **EMR Systems:** MLLP over TLS on ports 2575 (inbound) and 2576 (outbound)
- **core-api:** RabbitMQ queues (`hl7.inbound` producer, `hl7.outbound` consumer)
- **PostgreSQL:** Direct JDBC for message logging
- **S3:** Message archival via AWS SDK

**Message Processing Flow:**
1. Receive HL7 message via MLLP connection
2. Parse with HAPI library, validate structure
3. Send ACK back to EMR (<500ms)
4. Enqueue message to RabbitMQ `hl7.inbound` queue
5. core-api processes message asynchronously
6. For outbound, consume from `hl7.outbound` queue
7. Generate HL7 message with HAPI library
8. Send via MLLP to EMR, retry 3x on failure
9. Archive all messages to S3

**Scaling:** Horizontal (2-4 instances) with load balancing via HL7 Gateway, connection pooling for MLLP

**Health Check:** MLLP connection test to EMR every 60 seconds

### 4.3 ris-dicom-service (DICOM Protocol Service)

**Responsibility:**
DICOM protocol implementation for Modality Worklist (MWL), Storage Commitment, Query/Retrieve. Provides scheduled exam data to modalities, verifies image archival in PACS, retrieves prior studies.

**Technology Stack:**
- Spring Boot 3.x
- dcm4che 5.x library for DICOM protocol
- DICOM TLS encryption with optional mTLS
- PostgreSQL for worklist queries

**Services Provided:**
1. **Modality Worklist SCP (C-FIND)** - Port 11112, responds to modality queries for scheduled exams
2. **Storage Commitment SCP (N-ACTION/N-EVENT-REPORT)** - Verifies PACS archival (5-minute timeout)
3. **Query/Retrieve SCP (C-FIND/C-MOVE)** - Queries PACS for prior studies, retrieves images

**Inputs:**
- DICOM C-FIND queries from modalities (MWL requests)
- DICOM MPPS N-CREATE/N-SET from modalities (exam status updates)
- Storage commitment requests from core-api (verify PACS archival)
- Prior study retrieval requests from core-api

**Outputs:**
- DICOM C-FIND responses to modalities (patient demographics + scheduled procedure step)
- DICOM N-EVENT-REPORT to core-api (storage commitment success/failure)
- DICOM C-MOVE requests to PACS (prior study retrieval)
- Exam status updates to core-api via REST API
- AI triage requests to ai-client (after images available)

**Communication:**
- **Modalities:** DICOM protocol on port 11112/11113 with TLS
- **PACS:** DICOM protocol for C-FIND, C-MOVE, Storage Commitment
- **core-api:** HTTP REST API for exam status updates
- **ai-client:** HTTP REST API for triage priority requests
- **PostgreSQL:** JDBC for scheduled_exams table queries

**Security:**
- AE Title validation (whitelist of known modality AE titles)
- IP address validation (whitelist of modality IP ranges)
- DICOM TLS encryption for all associations
- Optional mutual TLS (mTLS) for high-security environments

**Scaling:** Horizontal (2-3 instances) with DICOM Gateway load balancing

**Health Check:** DICOM C-ECHO to PACS every 60 seconds

### 4.4 ris-ai-client (AI Service Integration)

**Responsibility:**
Centralized client for external AI services with circuit breaker pattern for fault tolerance. Handles appropriateness checking, triage priority scoring, NLP coding extraction, request/response caching.

**Technology Stack:**
- Spring Boot 3.x
- Resilience4j for circuit breaker, retry, rate limiting
- RestTemplate or WebClient for HTTP requests
- Redis for response caching

**AI Services Integrated:**
1. **ACR Select Appropriateness API** - POST /api/appropriateness/evaluate (3-second SLA)
2. **Worklist Triage Priority API** - POST /api/triage/prioritize (2-second SLA)
3. **NLP Coding Engine API** - POST /api/coding/extract (5-second SLA)
4. **Voice-to-Text Streaming API** - WSS /transcribe (WebSocket, <200ms latency)

**Circuit Breaker Configuration:**
- **Failure Threshold:** 50% failure rate over 10 requests
- **Wait Duration:** 60 seconds in open state before half-open
- **Permitted Calls in Half-Open:** 3 test calls
- **Fallback:** Return cached response or null (triggers manual workflow)

**Inputs:**
- AI service requests from core-api (appropriateness check, triage, coding)
- Audio streams from frontend (voice-to-text via WebSocket proxy)

**Outputs:**
- AI service responses to core-api (scores, codes, transcriptions)
- Circuit breaker metrics to Prometheus

**Communication:**
- **AI Services:** HTTP REST API with TLS 1.3, API key authentication
- **core-api:** HTTP REST API (acts as facade for AI services)
- **Redis:** Response caching (24-hour TTL for appropriateness, no caching for voice)

**Caching Strategy:**
- Appropriateness checks: Cache by (exam_type, clinical_indication, patient_age) key for 24 hours
- Triage priority: No caching (exam-specific metadata)
- NLP coding: Cache by report_text hash for 1 hour
- Voice-to-text: No caching (real-time streaming)

**Scaling:** Horizontal (3-6 instances) for high throughput, stateless design

**Health Check:** HTTP GET to each AI service `/health` endpoint every 30 seconds

### 4.5 ris-notification-service (WebSocket Real-Time Notifications)

**Responsibility:**
WebSocket-based real-time event broadcasting to frontend clients with RBAC filtering, multi-instance coordination via Redis Pub/Sub.

**Technology Stack:**
- Spring Boot 3.x with Spring WebSocket
- SockJS for browser compatibility (fallback to long polling)
- STOMP protocol over WebSocket
- Redis Pub/Sub for multi-instance coordination

**Event Types:**
- ORDER_STATUS_CHANGED - Order state transitions (NEW → SCHEDULED → IN_PROGRESS → COMPLETED)
- PATIENT_REGISTERED - New patient added
- EXAM_SCHEDULED - Appointment confirmed
- EXAM_IN_PROGRESS - Technologist started exam (MPPS N-CREATE)
- IMAGES_AVAILABLE - PACS storage confirmed
- REPORT_SIGNED - Radiologist signed report
- BILLING_UPDATED - Claim status changed

**Inputs:**
- Event messages from core-api via Redis Pub/Sub (order updates, report signatures)
- Event messages from dicom-service via Redis Pub/Sub (exam status changes)
- WebSocket connections from frontend clients (subscription requests)

**Outputs:**
- WebSocket messages to subscribed clients (STOMP SEND frames)
- Connection metrics to Prometheus (active connections, message throughput)

**Communication:**
- **Frontend:** WebSocket STOMP on port 4100 (upgrade from HTTP)
- **core-api / dicom-service:** Redis Pub/Sub channels (`events:orders:{org_id}`, `events:exams:{org_id}`, `events:reports:{org_id}`)
- **Redis:** Pub/Sub for event distribution, sorted set for active connections

**RBAC Filtering:**
- Events filtered by user role (radiologists only see IMAGES_AVAILABLE for assigned exams)
- Organization isolation via organization_id in event payload
- Subscription topics: `/topic/orders/{org_id}`, `/topic/exams/{org_id}`, `/topic/reports/{org_id}`

**Multi-Instance Coordination:**
- All instances subscribe to Redis Pub/Sub channels
- Events published by core-api broadcast to all notification-service instances
- Each instance sends to its locally connected WebSocket clients

**Scaling:** Horizontal (2-5 instances) with Redis Pub/Sub coordination, sticky sessions recommended but not required

**Health Check:** WebSocket connection test every 30 seconds

### 4.6 ris-fhir-api (FHIR R4 API Service)

**Responsibility:**
Standards-based FHIR R4 API for external integrations, exposing read-only access to Patient, DiagnosticReport, and ImagingStudy resources.

**Technology Stack:**
- HAPI FHIR Server 6.x
- Spring Boot 3.x
- PostgreSQL read replica for queries

**FHIR Resources:**
1. **Patient** - Maps to patients table (demographics, identifiers)
2. **DiagnosticReport** - Maps to reports table (radiology reports with observations)
3. **ImagingStudy** - Maps to scheduled_exams table (exam metadata with DICOM references)

**Inputs:**
- FHIR API requests from external systems (GET only, no POST/PUT/DELETE)

**Outputs:**
- FHIR resources in JSON format (no XML support in P0)

**Communication:**
- **External Systems:** HTTP REST API on port 8081 with OAuth 2.0 authentication
- **PostgreSQL:** Read replica for queries (no writes)

**Security:**
- OAuth 2.0 authentication with scope-based access (`read:patient`, `read:report`)
- Rate limiting (100 requests/minute per API key)
- Organization-based access control (client can only access own organization data)

**Scaling:** Horizontal (2-4 instances) with read replica queries, stateless design

**Health Check:** FHIR metadata endpoint (`/fhir/metadata`) checked every 30 seconds

---

## 5. User Journey Mapping

This section maps the 5 P0 user journeys from the PRD to system components, showing actor → trigger → flow through components → error paths. Each journey includes a traceability matrix linking PRD requirements to implementation components.

### 5.1 Interaction Diagram (Embedded)

The following sequence diagram illustrates the complete end-to-end workflow from order entry through billing, showing all system components and their interactions.

```mermaid
sequenceDiagram
    participant EMR as EMR System
    participant HL7 as RIS HL7 Adapter
    participant MQ as RabbitMQ
    participant API as RIS Core API
    participant DB as PostgreSQL
    participant DICOM as RIS DICOM Service
    participant Modality as Imaging Modality
    participant PACS as PACS System
    participant AI as AI Services
    participant WS as WebSocket Service
    participant Redis as Redis Cache
    participant Frontend as RIS Frontend

    Note over EMR,Frontend: Order Entry & Patient Registration Workflow

    EMR->>HL7: HL7 ADT^A04 (Register Patient)
    HL7->>HL7: Parse & Validate
    HL7-->>EMR: ACK
    HL7->>MQ: Queue ADT Message
    MQ->>API: Process Patient Registration
    API->>DB: INSERT patients table
    API->>WS: Patient Registered Event
    WS->>Redis: Pub/Sub Broadcast
    WS->>Frontend: WebSocket Notification

    EMR->>HL7: HL7 ORM^O01 (New Imaging Order)
    HL7->>HL7: Parse & Validate
    HL7-->>EMR: ACK (<500ms)
    HL7->>MQ: Queue Order Message
    MQ->>API: Process Order
    API->>AI: POST /api/appropriateness/evaluate
    Note over API,AI: ACR Select Appropriateness Check
    AI-->>API: Score 1-9 + Rationale
    API->>DB: INSERT orders table
    API->>DB: INSERT schedules table
    API->>WS: Order Created Event
    WS->>Redis: Pub/Sub Broadcast
    WS->>Frontend: WebSocket: ORDER_STATUS_CHANGED

    Note over Frontend,DB: Scheduling & Exam Preparation

    Frontend->>API: POST /api/schedules (Schedule Exam)
    API->>DB: UPDATE schedules table
    API->>HL7: Generate HL7 SIU^S12
    HL7->>MQ: Queue Outbound Message
    MQ->>HL7: Send Appointment Notification
    HL7->>EMR: HL7 SIU^S12 (Appointment)
    EMR-->>HL7: ACK

    Note over Modality,DB: DICOM Modality Worklist (MWL)

    Modality->>DICOM: C-FIND (MWL Query)
    Note over Modality,DICOM: Request scheduled exams for today
    DICOM->>DICOM: Validate AE Title & IP
    DICOM->>DB: Query schedules WHERE status=SCHEDULED
    DB-->>DICOM: Return scheduled exams
    DICOM-->>Modality: C-FIND Response (Patient + Procedure)

    Note over Modality,PACS: Image Acquisition & Storage

    Modality->>DICOM: MPPS N-CREATE (Exam Started)
    DICOM->>DB: UPDATE exams.status = IN_PROGRESS
    DICOM->>WS: Exam Started Event
    WS->>Frontend: WebSocket: EXAM_IN_PROGRESS

    Modality->>PACS: C-STORE (Send DICOM Images)
    PACS-->>Modality: Storage Success

    Modality->>DICOM: MPPS N-SET (Exam Completed)
    DICOM->>DB: UPDATE exams.status = COMPLETED
    DICOM->>PACS: N-ACTION (Storage Commitment Request)
    Note over DICOM,PACS: Verify images archived (5 min timeout)
    PACS-->>DICOM: N-EVENT-REPORT (Success)
    DICOM->>DB: UPDATE exams.pacs_archived = true
    
    DICOM->>AI: POST /api/triage/prioritize
    Note over DICOM,AI: Worklist Triage Priority Scoring
    AI-->>DICOM: Priority 1-5 + Reasoning
    DICOM->>DB: UPDATE exams.ai_triage_priority
    DICOM->>WS: Images Available Event
    WS->>Redis: Pub/Sub Broadcast
    WS->>Frontend: WebSocket: IMAGES_AVAILABLE

    Note over Frontend,PACS: Prior Study Retrieval

    Frontend->>API: GET /api/exams/{id}/priors
    API->>DICOM: C-FIND (Query Prior Studies)
    DICOM->>PACS: C-FIND (Patient ID)
    PACS-->>DICOM: Prior Study List
    DICOM-->>API: Prior Study Metadata
    API-->>Frontend: Prior Studies JSON

    Frontend->>API: POST /api/exams/{id}/retrieve-prior
    API->>DICOM: C-MOVE (Retrieve Images)
    DICOM->>PACS: C-MOVE (Study UID)
    PACS->>Modality: C-STORE (Send Images to Destination)
    PACS-->>DICOM: Move Complete
    DICOM-->>API: Retrieval Success

    Note over Frontend,AI: Report Dictation with Voice-to-Text

    Frontend->>AI: WSS /transcribe (Audio Stream)
    Note over Frontend,AI: Real-time voice transcription
    AI-->>Frontend: Transcription Chunks (<200ms)
    Frontend->>API: POST /api/reports (Create Draft)
    API->>DB: INSERT reports table (status=DRAFT)

    Frontend->>API: PUT /api/reports/{id} (Update Report)
    API->>DB: UPDATE reports.report_text
    
    Frontend->>API: POST /api/reports/{id}/sign
    API->>DB: UPDATE reports.status = FINAL
    API->>DB: UPDATE reports.signed_at
    
    API->>AI: POST /api/coding/extract
    Note over API,AI: NLP Coding Engine for CPT/ICD-10
    AI-->>API: CPT + ICD-10 Codes + Confidence
    API->>DB: INSERT ai_coding_suggestions table
    
    API->>HL7: Generate HL7 ORU^R01
    HL7->>MQ: Queue Outbound Message
    MQ->>HL7: Send Report
    HL7->>EMR: HL7 ORU^R01 (Radiology Report)
    EMR-->>HL7: ACK

    API->>WS: Report Signed Event
    WS->>Redis: Pub/Sub Broadcast
    WS->>Frontend: WebSocket: REPORT_SIGNED

    Note over Frontend,EMR: Billing & Charge Posting

    Frontend->>API: POST /api/billing (Create Claim)
    API->>DB: INSERT billing table
    API->>HL7: Generate HL7 DFT^P03
    HL7->>MQ: Queue Outbound Message
    MQ->>HL7: Send Charges
    HL7->>EMR: HL7 DFT^P03 (Billing Charges)
    EMR-->>HL7: ACK

    Note over EMR,Frontend: Insurance Eligibility Check (Sync)

    EMR->>HL7: HL7 270 (Eligibility Inquiry)
    HL7->>API: Validate & Process
    API->>DB: Query insurance table
    API->>HL7: Generate Response
    HL7->>EMR: HL7 271 (Eligibility Response)

    Note over Frontend,EMR: FHIR API Integration (Read-Only)

    Frontend->>API: GET /fhir/Patient/{id}
    API->>DB: Query patients table
    API-->>Frontend: FHIR Patient Resource (JSON)

    Frontend->>API: GET /fhir/DiagnosticReport?patient={id}
    API->>DB: Query reports table
    API-->>Frontend: FHIR DiagnosticReport Bundle

    Frontend->>API: GET /fhir/ImagingStudy?patient={id}
    API->>DB: Query exams table
    API-->>Frontend: FHIR ImagingStudy Bundle
```

**Diagram File:** See `docs/system_design-interaction-diagram.mermaid` for the standalone Mermaid source file.

### 5.2 Journey 1: Referring Physician - "The Order"

**Actor:** Dr. Sarah Miller (Referring Physician)  
**Goal:** Order appropriate imaging exam quickly (<2 minutes)  
**Trigger:** Patient needs imaging exam during clinic visit

**Flow:**
1. **Login to Order Portal** → Frontend → core-api (OAuth 2.0 authentication with JWT)
2. **Search Patient by MRN** → Frontend → core-api → PostgreSQL (patients table query)
3. **Select Exam Type** → Frontend displays exam catalog (CT, MRI, X-Ray, etc.)
4. **Enter Clinical Indication** → Frontend text area with auto-complete suggestions
5. **AI Appropriateness Check** → Frontend → core-api → ai-client → ACR Select API (returns score 1-9 + rationale in <3 seconds)
6. **Display Appropriateness Score** → Frontend shows color-coded score (green 7-9, yellow 4-6, red 1-3) with rationale
7. **Confirm Order** → Frontend → core-api → PostgreSQL (INSERT orders table) → hl7-adapter → EMR (HL7 ORM^O01)
8. **Real-time Status Tracker** → notification-service pushes ORDER_STATUS_CHANGED events to frontend via WebSocket

**Success Criteria:**
- Order placement <2 minutes from login to confirmation
- Appropriateness score displayed within 3 seconds
- Report delivered to EMR within 5 minutes of radiologist signature

**Error Paths:**
1. **Invalid Patient MRN** → Frontend displays "Patient not found" error, suggests "Create New Patient" workflow
2. **Low Appropriateness Score (1-3)** → Frontend displays warning modal with rationale, allows override with justification (logged in audit_logs)
3. **HL7 Transmission Failure** → hl7-adapter retries 3x with exponential backoff (5s, 15s, 45s), then moves to dead letter queue, alerts admin
4. **AI Service Timeout** → ai-client circuit breaker opens after 3 consecutive timeouts, frontend allows manual order submission without appropriateness score

**Traceability Matrix:**

| PRD Requirement | Component | Implementation Detail |
|-----------------|-----------|----------------------|
| REQ-ORD-001: Order entry portal | Frontend, core-api | React order form with validation, REST API POST /api/orders |
| REQ-ORD-005: AI appropriateness check | ai-client, ACR Select API | HTTP POST /api/appropriateness/evaluate with clinical indication |
| REQ-ORD-008: Order status tracking | notification-service, Frontend | WebSocket subscription to /topic/orders/{org_id} |
| REQ-INT-002: HL7 ORM^O01 to EMR | hl7-adapter | HAPI library generates ORM^O01 with ORC/OBR segments |
| REQ-PERF-001: <2 min order placement | All components | Optimized API endpoints, Redis caching, async HL7 processing |

### 5.3 Journey 2: Front Desk - "The Gatekeeper"

**Actor:** Jessica Chen (Front Desk Administrator)  
**Goal:** Efficient scheduling, insurance verification, digital check-in  
**Trigger:** Order received from referring physician, patient needs appointment

**Flow:**
1. **Search Patient** → Frontend → core-api → PostgreSQL (patients table query by MRN/name/DOB)
2. **View Order Details** → Frontend displays exam type, clinical indication, appropriateness score, priority level
3. **Open 3-Pane Scheduling Interface:**
   - **Left Pane:** Patient demographics, insurance info, prior exams
   - **Center Pane:** Modality calendar (CT, MRI, X-Ray) with 15-minute time slots, color-coded availability
   - **Right Pane:** AI scheduling suggestions (optimal slots based on modality utilization, patient travel time)
4. **Select Recommended Slot** → Frontend highlights AI-suggested slots (green), allows manual selection
5. **Real-time Insurance Eligibility Check** → Frontend → core-api → hl7-adapter → EMR (HL7 270 eligibility inquiry, synchronous response 271 within 5 seconds) → Display coverage status, copay, deductible, authorization requirements
6. **Confirm Appointment** → Frontend → core-api → PostgreSQL (UPDATE scheduled_exams table) → hl7-adapter → EMR (HL7 SIU^S12 appointment notification)
7. **Digital Consent on Tablet** → Frontend tablet app displays consent form, captures signature via touch/stylus, stores signed PDF in S3
8. **Patient Arrival Check-In** → Frontend marks patient as arrived → core-api updates exam_status = CHECKED_IN → dicom-service generates DICOM MWL entry

**Success Criteria:**
- Scheduling time <3 minutes from search to confirmation
- Insurance eligibility response <5 seconds (synchronous HL7 270/271)
- 100% digital consent capture (no paper)
- DICOM MWL available to modality within 1 minute of check-in

**Error Paths:**
1. **Eligibility Check Timeout** → Frontend displays "Unable to verify insurance, proceed with manual verification?" with manual entry fields for copay/deductible
2. **Double-Booking Conflict** → Frontend calendar prevents overlapping appointments, displays "Slot unavailable, please select another time"
3. **Consent Signature Failure** → Tablet app retries signature capture, fallback to email consent link with unique token
4. **DICOM MWL Generation Failure** → dicom-service alerts admin, front desk can trigger manual MWL push

**Traceability Matrix:**

| PRD Requirement | Component | Implementation Detail |
|-----------------|-----------|----------------------|
| REQ-SCH-001: 3-pane scheduling interface | Frontend | React layout with patient panel, calendar grid, suggestions sidebar |
| REQ-SCH-010: AI scheduling suggestions | core-api, AI scheduling algorithm | Algorithm considers modality utilization, travel time, exam prep requirements |
| REQ-INT-007: HL7 270/271 eligibility | hl7-adapter | Synchronous request-response with 5-second timeout |
| REQ-SCH-015: Digital consent capture | Frontend tablet, S3 | Canvas element for signature, PDF generation via jsPDF, S3 upload |
| REQ-INT-012: DICOM MWL generation | dicom-service | dcm4che library generates MWL with scheduled procedure step |

### 5.4 Journey 3: Technologist - "The Image Capture"

**Actor:** Mark Rodriguez (Radiology Technologist)  
**Goal:** Zero manual patient entry, efficient exam documentation  
**Trigger:** Patient arrived, exam scheduled in DICOM MWL

**Flow:**
1. **Modality Queries DICOM MWL** → Modality → dicom-service (DICOM C-FIND query for scheduled exams, filters by scheduled_datetime = today, modality_type = current modality, scheduled_station_ae_title = modality AE title)
2. **Select Patient from Worklist** → Technologist selects patient on modality console (zero manual entry, all demographics pre-populated from MWL)
3. **Exam Started (MPPS N-CREATE)** → Modality → dicom-service → core-api → PostgreSQL (UPDATE scheduled_exams.exam_status = IN_PROGRESS, actual_start_time = NOW()) → notification-service → Frontend (WebSocket EXAM_IN_PROGRESS event)
4. **Perform Scan** → Technologist operates modality, acquires images
5. **Tech Worksheet on Tablet** → Technologist opens RIS tablet app, documents contrast administration, radiopharmaceutical dose, positioning notes, any complications (<2 minutes) → core-api saves to exam_notes field
6. **Exam Completed (MPPS N-SET)** → Modality → dicom-service → core-api → PostgreSQL (UPDATE scheduled_exams.exam_status = COMPLETED, actual_end_time = NOW())
7. **Images Sent to PACS** → Modality → PACS (DICOM C-STORE of all images)
8. **Storage Commitment Request** → dicom-service → PACS (DICOM N-ACTION storage commitment request with 5-minute timeout)
9. **PACS Confirmation** → PACS → dicom-service (DICOM N-EVENT-REPORT storage success) → core-api → PostgreSQL (UPDATE scheduled_exams.pacs_archived = true, images_available = true)
10. **AI Triage Scoring** → dicom-service → ai-client → Triage Priority API (sends exam metadata, patient age, exam type) → Returns priority 1-5 with reasoning → core-api → PostgreSQL (UPDATE scheduled_exams.ai_triage_priority)
11. **Radiologist Worklist Update** → core-api → notification-service → Frontend (WebSocket IMAGES_AVAILABLE event to radiologists, worklist auto-refreshes with AI priority sorting)

**Success Criteria:**
- Zero manual patient data entry (100% MWL consumption)
- Tech worksheet completion <2 minutes
- Images available in PACS within 5 minutes of exam completion
- Radiologist notification within 1 minute of PACS confirmation

**Error Paths:**
1. **MWL Query Failure** → dicom-service logs error, technologist uses fallback manual entry mode (logs audit alert for review)
2. **PACS Storage Failure** → Modality retries C-STORE 3x, if all fail, alerts technologist with "Images not stored, contact support"
3. **Storage Commitment Timeout** → dicom-service waits 5 minutes, if no N-EVENT-REPORT from PACS, alerts admin with "PACS archival unconfirmed for Accession {number}", triggers manual PACS verification
4. **AI Triage Service Unavailable** → ai-client circuit breaker opens, exam defaults to priority 3 (Routine), admin notified of degraded AI service

**Traceability Matrix:**

| PRD Requirement | Component | Implementation Detail |
|-----------------|-----------|----------------------|
| REQ-DICOM-001: Modality Worklist SCP | dicom-service | dcm4che C-FIND SCP implementation on port 11112 |
| REQ-EXAM-003: Zero manual entry | DICOM MWL, Modality | All patient demographics in MWL response, modality consumes automatically |
| REQ-EXAM-010: Tech worksheet | Frontend tablet, core-api | React Native tablet app, REST API POST /api/exams/{id}/notes |
| REQ-DICOM-005: MPPS N-CREATE/N-SET | dicom-service | dcm4che MPPS SCP updates exam status in PostgreSQL |
| REQ-DICOM-008: Storage Commitment | dicom-service, PACS | dcm4che N-ACTION request, 5-minute timeout monitoring |
| REQ-AI-002: Triage priority scoring | ai-client, Triage API | HTTP POST /api/triage/prioritize after images available |

### 5.5 Journey 4: Radiologist - "The Interpretation"

**Actor:** Dr. Rajesh Singh (Radiologist)  
**Goal:** AI-prioritized worklist, voice dictation, single interface  
**Trigger:** Images available in PACS (IMAGES_AVAILABLE event)

**Flow:**
1. **Login to Reporting Interface** → Frontend → core-api (OAuth 2.0 authentication)
2. **AI-Prioritized Worklist** → Frontend displays exams sorted by AI triage priority (5=Critical STAT with AI finding, 4=Urgent, 3=Routine+, 2=Routine, 1=Teaching cases)
3. **Select Exam** → Radiologist clicks exam from worklist → Frontend loads 3-pane interface:
   - **Left Pane:** Clinical context (order details, clinical indication, patient demographics, prior reports, lab results if available)
   - **Center Pane:** Embedded PACS viewer (DICOM WADO-RS image loading, window/level tools, measurement tools, multiplanar reconstruction)
   - **Right Pane:** Reporting interface (structured template with sections: History, Technique, Findings, Impression)
4. **Voice Dictation** → Radiologist activates foot pedal → Frontend opens WebSocket connection to ai-client (proxies to Voice-to-Text API via WSS /transcribe) → Audio stream sent as PCM 16-bit 16kHz binary chunks
5. **Real-time Transcription** → Voice-to-Text API returns transcription chunks with <200ms latency → Frontend updates report text in real-time with section detection (auto-inserts "HISTORY:", "TECHNIQUE:", etc.)
6. **Review/Edit Report** → Radiologist reviews transcribed text, makes corrections, adds measurements from PACS viewer
7. **Digital Signature** → Radiologist clicks "Sign Report" → Frontend → core-api (validates report completeness) → PostgreSQL (UPDATE reports.report_status = FINAL, signed_at = NOW(), radiologist_id = current_user)
8. **AI NLP Coding** → core-api → ai-client → NLP Coding API (extracts CPT/ICD-10 codes from report text in <5 seconds) → PostgreSQL (INSERT ai_coding_suggestions table with codes + confidence scores)
9. **HL7 Report Delivery** → core-api → hl7-adapter (generates HL7 ORU^R01 with report text in OBX segments) → RabbitMQ → EMR (delivery with retry logic, target <5 minutes from signature)
10. **WebSocket Notification** → core-api → notification-service → Frontend (REPORT_SIGNED event to referring physician portal, billing specialist)

**Success Criteria:**
- Critical cases (priority 5) reviewed within 15 minutes of IMAGES_AVAILABLE event
- Voice dictation accuracy >99% for medical terminology
- Report delivered to EMR within 5 minutes of signature

**Error Paths:**
1. **Voice-to-Text Service Unavailable** → Frontend displays "Voice service offline, typing mode enabled", radiologist uses keyboard input
2. **AI Coding Confidence <80%** → Frontend displays warning "Low AI confidence, manual code review required", billing specialist reviews before claim submission
3. **HL7 ORU Transmission Failure** → hl7-adapter retries 3x with exponential backoff (10s, 30s, 90s), if all fail, moves to dead letter queue, alerts admin with "Report delivery failed for Accession {number}"
4. **PACS Viewer Load Failure** → Frontend displays "Unable to load images, check PACS connectivity", fallback to separate PACS workstation with worklist integration

**Traceability Matrix:**

| PRD Requirement | Component | Implementation Detail |
|-----------------|-----------|----------------------|
| REQ-REP-001: AI-prioritized worklist | Frontend, core-api | SQL query ORDER BY ai_triage_priority DESC, scheduled_datetime ASC |
| REQ-REP-005: 3-pane reporting interface | Frontend | React layout with clinical panel, PACS iframe/WADO viewer, report editor |
| REQ-AI-003: Voice-to-text dictation | ai-client, Voice API | WebSocket audio streaming, <200ms latency chunks |
| REQ-REP-015: Digital signature | Frontend, core-api | REST API POST /api/reports/{id}/sign with JWT authentication |
| REQ-AI-004: NLP coding extraction | ai-client, NLP API | HTTP POST /api/coding/extract with report_text |
| REQ-INT-004: HL7 ORU^R01 delivery | hl7-adapter | HAPI library generates ORU^R01 with OBX segments for report sections |

### 5.6 Journey 5: Billing Specialist - "The Revenue Cycle"

**Actor:** Linda Patel (Billing Specialist)  
**Goal:** AI-assisted coding, minimize claim denials, operational visibility  
**Trigger:** Report signed (REPORT_SIGNED event)

**Flow:**
1. **Notification of Signed Report** → notification-service → Frontend (WebSocket REPORT_SIGNED event to billing dashboard)
2. **Open Billing Interface** → Frontend displays report with AI-suggested CPT/ICD-10 codes
3. **Review AI-Suggested Codes** → Frontend shows:
   - **CPT Codes:** 70450 (CT Head without contrast) - Confidence 95%
   - **ICD-10 Codes:** R51.9 (Headache, unspecified) - Confidence 88%, G44.1 (Vascular headache) - Confidence 62%
   - Color-coded confidence: Green >90%, Yellow 80-90%, Red <80%
4. **Verify Confidence Scores** → If all codes >80% confidence, auto-accept. If any <80%, manual review required
5. **Adjust Codes if Needed** → Billing specialist can add/remove/modify codes with justification (logged in audit_logs)
6. **Create Billing Record** → Frontend → core-api → PostgreSQL (INSERT billing table with CPT/ICD-10 codes, charge amounts, insurance info)
7. **HL7 Charge Posting** → core-api → hl7-adapter (generates HL7 DFT^P03 with FT1 segment containing CPT/ICD-10 codes) → RabbitMQ → EMR
8. **Track Claim Status** → Frontend displays claim submission status, payment tracking (updates from EMR via HL7 if integrated)
9. **Operational Dashboard** → Frontend displays KPIs: Clean claims rate, average days in AR, denial rate by payer, coding accuracy metrics

**Success Criteria:**
- Coding time <1 minute per report with AI assistance
- >95% clean claims rate on first submission
- <30 days in accounts receivable

**Error Paths:**
1. **Low AI Confidence (<80%)** → Frontend flags for mandatory manual review, prevents automatic claim submission
2. **Claim Rejection from EMR** → Frontend displays rejection reason (invalid code, missing modifier, authorization required), billing specialist corrects and resubmits
3. **Missing Insurance Information** → Frontend alerts billing specialist with "Primary insurance missing for patient {name}", triggers alert to front desk to update demographics
4. **HL7 DFT Transmission Failure** → hl7-adapter retries 3x, if all fail, moves to dead letter queue, alerts admin

**Traceability Matrix:**

| PRD Requirement | Component | Implementation Detail |
|-----------------|-----------|----------------------|
| REQ-BILL-001: AI-assisted coding | ai-client, NLP API | AI coding suggestions displayed in billing UI |
| REQ-BILL-008: Confidence scoring | Frontend, core-api | Color-coded confidence thresholds with manual review workflow |
| REQ-BILL-012: Billing record creation | Frontend, core-api | REST API POST /api/billing with CPT/ICD-10 codes |
| REQ-INT-006: HL7 DFT^P03 charges | hl7-adapter | HAPI library generates DFT^P03 with FT1 financial transaction segment |
| REQ-BILL-020: Operational dashboard | Frontend, core-api | Analytics queries with PostgreSQL materialized views |

---

## 6. Data Flow & Conceptual Data Model

### 6.1 Core Entities and Relationships

The RIS data model consists of **11 core entities** with **multi-tenant isolation** via `organization_id` foreign key on all tables. All entities implement **soft delete** via `deleted_at` timestamp and **audit trail** via `created_at`, `updated_at`, `created_by`, `updated_by` fields.

#### Entity Summary

| Entity | Primary Key | Purpose | Key Relationships |
|--------|-------------|---------|-------------------|
| **organizations** | organization_id (UUID) | Multi-tenant root entity | Parent to all other entities |
| **patients** | patient_id (UUID) | Patient demographics and identifiers | Has orders, exams, reports, billing; linked to insurance |
| **orders** | order_id (UUID) | Imaging orders from referring physicians | 1-to-1 with scheduled_exam, 1-to-1 with billing |
| **scheduled_exams** | scheduled_exam_id (UUID) | Scheduled exams with DICOM workflow | 1-to-many with reports, belongs to order, room, technologist |
| **reports** | report_id (UUID) | Radiology reports with AI coding | Belongs to scheduled_exam, patient, radiologist; 1-to-1 with billing |
| **users** | user_id (UUID) | System users with RBAC roles | Performs actions logged in audit_logs |
| **providers** | provider_id (UUID) | External referring physicians | Orders exams via orders table |
| **insurance** | insurance_id (UUID) | Patient insurance information | Linked by patients (primary/secondary) |
| **billing** | billing_id (UUID) | Billing records with CPT/ICD-10 codes | Linked to order, report, insurance |
| **rooms** | room_id (UUID) | Modality rooms with DICOM AE titles | Scheduled exams performed in rooms |
| **audit_logs** | audit_id (UUID) | HIPAA audit trail (7-year retention) | All PHI access logged |

### 6.2 Class Diagram (Embedded)

The following class diagram shows all 11 entities with their fields and relationships, illustrating the complete data model with cardinalities.

```mermaid
classDiagram
    class Organization {
        +UUID organization_id
        +String organization_name
        +Enum organization_type
        +String npi
        +String address_line1
        +String city
        +String state
        +String zip_code
        +String phone
        +String email
        +Boolean active
        +Enum subscription_tier
        +Enum subscription_status
        +Integer max_users
        +Integer max_locations
        +JSONB features_enabled
        +Timestamp created_at
        +Timestamp updated_at
        +UUID created_by
        +UUID updated_by
        +Timestamp deleted_at
    }

    class Patient {
        +UUID patient_id
        +UUID organization_id
        +String mrn
        +String first_name
        +String middle_name
        +String last_name
        +Date date_of_birth
        +Enum sex
        +String phone
        +String email
        +String address_line1
        +String city
        +String state
        +String zip_code
        +String ssn_encrypted
        +UUID primary_insurance_id
        +UUID secondary_insurance_id
        +Timestamp created_at
        +Timestamp updated_at
        +UUID created_by
        +UUID updated_by
        +Timestamp deleted_at
    }

    class Order {
        +UUID order_id
        +UUID organization_id
        +String accession_number
        +UUID patient_id
        +UUID ordering_physician_id
        +String ordering_physician_npi
        +String exam_code
        +String exam_type
        +Text clinical_indication
        +Enum priority_level
        +Integer appropriateness_score
        +Text appropriateness_rationale
        +Enum order_status
        +Timestamp order_date
        +Timestamp scheduled_date
        +Text hl7_orm_message
        +Timestamp created_at
        +Timestamp updated_at
        +UUID created_by
        +UUID updated_by
        +Timestamp deleted_at
    }

    class ScheduledExam {
        +UUID scheduled_exam_id
        +UUID organization_id
        +UUID order_id
        +UUID patient_id
        +String accession_number
        +Timestamp scheduled_datetime
        +String scheduled_station_ae_title
        +String modality_type
        +String exam_description
        +UUID room_id
        +UUID technologist_id
        +String study_instance_uid
        +Enum exam_status
        +Integer scheduled_duration_minutes
        +Timestamp actual_start_time
        +Timestamp actual_end_time
        +Boolean images_available
        +Timestamp created_at
        +Timestamp updated_at
        +UUID created_by
        +UUID updated_by
        +Timestamp deleted_at
    }

    class Report {
        +UUID report_id
        +UUID organization_id
        +String accession_number
        +UUID scheduled_exam_id
        +UUID patient_id
        +UUID radiologist_id
        +Enum report_status
        +Text report_text
        +Text impression
        +Text clinical_history
        +Text technique
        +Text findings
        +Text recommendations
        +Timestamp dictated_at
        +Timestamp transcribed_at
        +Timestamp signed_at
        +Decimal ai_coding_confidence
        +Timestamp ai_coding_completed_at
        +Timestamp hl7_oru_sent_at
        +Timestamp created_at
        +Timestamp updated_at
        +UUID created_by
        +UUID updated_by
        +Timestamp deleted_at
    }

    class User {
        +UUID user_id
        +UUID organization_id
        +String username
        +String email
        +String password_hash
        +String first_name
        +String last_name
        +String phone
        +Enum role
        +String npi
        +String signature_image_url
        +Boolean active
        +Timestamp last_login_at
        +Timestamp password_expires_at
        +Boolean mfa_enabled
        +String mfa_secret_encrypted
        +Timestamp created_at
        +Timestamp updated_at
        +UUID created_by
        +UUID updated_by
        +Timestamp deleted_at
    }

    class Provider {
        +UUID provider_id
        +UUID organization_id
        +String npi
        +String first_name
        +String last_name
        +String specialty
        +String phone
        +String email
        +String fax
        +String address_line1
        +String city
        +String state
        +String zip_code
        +String facility_name
        +Boolean active
        +Timestamp created_at
        +Timestamp updated_at
        +UUID created_by
        +UUID updated_by
        +Timestamp deleted_at
    }

    class Insurance {
        +UUID insurance_id
        +UUID organization_id
        +String payer_name
        +String payer_id
        +String plan_name
        +Enum plan_type
        +String policy_number_encrypted
        +String group_number
        +String subscriber_name
        +Enum subscriber_relationship
        +Date subscriber_dob
        +Boolean authorization_required
        +Boolean active
        +Timestamp created_at
        +Timestamp updated_at
        +UUID created_by
        +UUID updated_by
        +Timestamp deleted_at
    }

    class Billing {
        +UUID billing_id
        +UUID organization_id
        +String accession_number
        +UUID patient_id
        +UUID order_id
        +UUID report_id
        +UUID primary_insurance_id
        +UUID secondary_insurance_id
        +Enum billing_status
        +Decimal total_charge
        +Decimal insurance_paid
        +Decimal patient_responsibility
        +JSONB cpt_codes
        +JSONB icd10_codes
        +Decimal ai_coding_confidence
        +Timestamp claim_submitted_at
        +Timestamp payment_received_at
        +Timestamp created_at
        +Timestamp updated_at
        +UUID created_by
        +UUID updated_by
        +Timestamp deleted_at
    }

    class Room {
        +UUID room_id
        +UUID organization_id
        +String room_name
        +String room_number
        +String modality_type
        +String ae_title
        +String ip_address
        +Boolean active
        +Boolean maintenance_mode
        +String location_description
        +Timestamp created_at
        +Timestamp updated_at
        +UUID created_by
        +UUID updated_by
        +Timestamp deleted_at
    }

    class AuditLog {
        +UUID audit_id
        +UUID organization_id
        +Enum event_type
        +UUID user_id
        +UUID patient_id
        +String resource_type
        +UUID resource_id
        +Enum action
        +JSONB phi_fields_accessed
        +Text before_value
        +Text after_value
        +String ip_address
        +String user_agent
        +String session_id
        +String request_id
        +Timestamp event_timestamp
        +Timestamp created_at
    }

    %% Multi-tenancy relationships
    Organization "1" --> "*" Patient : contains
    Organization "1" --> "*" User : employs
    Organization "1" --> "*" Provider : has referring physicians
    Organization "1" --> "*" Order : manages
    Organization "1" --> "*" ScheduledExam : schedules
    Organization "1" --> "*" Report : produces
    Organization "1" --> "*" Room : operates
    Organization "1" --> "*" Insurance : accepts
    Organization "1" --> "*" Billing : bills
    Organization "1" --> "*" AuditLog : audits

    %% Patient relationships
    Patient "1" --> "*" Order : has orders
    Patient "1" --> "*" ScheduledExam : scheduled for
    Patient "1" --> "*" Report : has reports
    Patient "1" --> "*" Billing : billed
    Patient "*" --> "1" Insurance : has primary insurance
    Patient "*" --> "0..1" Insurance : has secondary insurance
    Patient "1" --> "*" AuditLog : accessed via

    %% Provider relationships
    Provider "1" --> "*" Order : orders

    %% Order relationships
    Order "1" --> "1" ScheduledExam : scheduled as
    Order "1" --> "1" Billing : billed as

    %% ScheduledExam relationships
    ScheduledExam "1" --> "1..*" Report : documented by
    ScheduledExam "*" --> "1" Room : performed in
    ScheduledExam "*" --> "1" User : performed by technologist

    %% Report relationships
    Report "*" --> "1" User : interpreted by radiologist
    Report "1" --> "1" Billing : coded for

    %% Billing relationships
    Billing "*" --> "1" Insurance : primary payer
    Billing "*" --> "0..1" Insurance : secondary payer

    %% User relationships
    User "1" --> "*" AuditLog : performs actions

    %% Audit creation relationships
    User "1" --> "*" Organization : created org
    User "1" --> "*" Patient : created patient
    User "1" --> "*" Order : created order
    User "1" --> "*" ScheduledExam : created exam
    User "1" --> "*" Report : created report
```

**Diagram File:** See `docs/system_design-class-diagram.mermaid` for the standalone Mermaid source file.

### 6.3 Data Movement Patterns

#### Order Flow (End-to-End)
```
1. EMR → HL7 Adapter (HL7 ORM^O01)
2. HL7 Adapter → RabbitMQ (hl7.inbound queue)
3. RabbitMQ → Core API (async processing)
4. Core API → AI Client (appropriateness check)
5. Core API → PostgreSQL (INSERT orders, scheduled_exams)
6. Core API → Notification Service (ORDER_STATUS_CHANGED event)
7. Notification Service → Redis Pub/Sub
8. Redis Pub/Sub → Frontend (WebSocket push)
```

#### Exam Workflow (DICOM)
```
1. Modality → DICOM Service (C-FIND MWL query)
2. DICOM Service → PostgreSQL (query scheduled_exams)
3. DICOM Service → Modality (C-FIND response with patient demographics)
4. Modality → DICOM Service (MPPS N-CREATE exam started)
5. DICOM Service → PostgreSQL (UPDATE exam_status = IN_PROGRESS)
6. Modality → PACS (C-STORE images)
7. Modality → DICOM Service (MPPS N-SET exam completed)
8. DICOM Service → PACS (N-ACTION storage commitment)
9. PACS → DICOM Service (N-EVENT-REPORT success)
10. DICOM Service → AI Client (triage priority request)
11. DICOM Service → PostgreSQL (UPDATE images_available = true, ai_triage_priority)
```

#### Report Workflow
```
1. Frontend → AI Client (WebSocket audio stream)
2. AI Client → Voice API (real-time transcription)
3. Voice API → Frontend (transcription chunks <200ms)
4. Frontend → Core API (POST /api/reports draft)
5. Core API → PostgreSQL (INSERT reports status=DRAFT)
6. Frontend → Core API (POST /api/reports/{id}/sign)
7. Core API → PostgreSQL (UPDATE reports status=FINAL, signed_at)
8. Core API → AI Client (NLP coding extraction)
9. AI Client → NLP API (report text analysis)
10. Core API → PostgreSQL (INSERT ai_coding_suggestions)
11. Core API → HL7 Adapter (generate HL7 ORU^R01)
12. HL7 Adapter → RabbitMQ (hl7.outbound queue)
13. RabbitMQ → HL7 Adapter (async send to EMR)
14. HL7 Adapter → EMR (HL7 ORU^R01 via MLLP)
```

### 6.4 Storage Strategy

#### Hot Data (PostgreSQL Primary)
- **Scope:** Current exams (last 90 days), active orders, draft/final reports, billing records pending payment
- **Retention:** 90 days in primary, then move to cold storage
- **Performance:** SSD storage, aggressive indexing on query fields (organization_id, patient_id, accession_number, exam_status, report_status)

#### Warm Data (PostgreSQL Standby Replica)
- **Scope:** Historical reports (91 days - 2 years), completed billing records
- **Retention:** 2 years
- **Performance:** Read-only queries for analytics, FHIR API

#### Cold Data (S3/Cloud Storage)
- **Scope:** DICOM images (all studies, permanent retention), report PDFs (>2 years), audit logs (>90 days, 7-year retention)
- **Retention:** Permanent (images), 7 years (audit logs)
- **Performance:** Glacier/Archive tier for infrequent access, lifecycle policies for automatic tiering

#### Backup Strategy
- **Database:** Daily incremental backups (30-day retention), weekly full backups (90-day retention)
- **HL7 Messages:** Archived to S3 immediately after processing (7-year retention for HIPAA compliance)
- **DICOM Images:** Replicated across 3 availability zones in S3, versioning enabled
- **Disaster Recovery:** Cross-region replication for database snapshots and S3 buckets, RTO 4 hours, RPO 1 hour

---

## 7. Cloud Architecture

### 7.1 Deployment Topology

The system is deployed in a **5-layer architecture** with clear separation of concerns, security boundaries, and fault isolation. All components are deployed in a cloud environment (AWS/GCP/Azure) with multi-region support for disaster recovery.

#### Layer 1: Edge & Security
- **CDN (CloudFront/Cloud CDN):** Caches static assets (JavaScript, CSS, images), reduces origin load by 80%, 50+ global edge locations
- **WAF (Web Application Firewall):** DDoS protection (Layer 3/4/7), rate limiting (100 req/sec per IP), SQL injection/XSS detection
- **Application Load Balancer (ALB):** Layer 7 load balancing with TLS 1.3 termination, health checks (30-second interval), sticky sessions
- **HL7 Gateway:** TCP load balancer on ports 2575/2576 for MLLP connections, TLS 1.3 passthrough
- **DICOM Gateway:** TCP load balancer on ports 11112/11113 for DICOM connections, TLS 1.3 + optional mTLS

#### Layer 2: Application Tier (Private Subnet)
- **ris-core-api:** 2-10 auto-scaling instances (CPU >70% triggers scale-up), port 8080, Spring Boot 3.x
- **ris-hl7-adapter:** 2-4 instances, ports 2575/2576, HAPI HL7 library
- **ris-dicom-service:** 2-3 instances, ports 11112/11113, dcm4che library
- **ris-ai-client:** 3-6 instances, port 8083, Resilience4j circuit breaker
- **ris-notification-service:** 2-5 instances, port 4100, WebSocket STOMP
- **ris-fhir-api:** 2-4 instances, port 8081, HAPI FHIR Server R4

**Network:** Private subnet (10.0.2.0/24), no direct internet access, outbound via NAT Gateway

#### Layer 3: Data Tier (Private Subnet)
- **PostgreSQL Cluster:** Primary (db.r5.2xlarge, 8 vCPU, 64 GB RAM, 2 TB SSD) + Standby replica (multi-AZ), connection pooling (HikariCP max 20 per instance)
- **Redis Cluster:** 3 master + 3 replica nodes (cache.r5.large, 2 vCPU, 13 GB RAM), cluster mode enabled
- **RabbitMQ Cluster:** 3 nodes (4 vCPU, 16 GB RAM), mirrored queues for HA

**Network:** Private subnet (10.0.3.0/24), no direct internet access, accessible only from application tier

#### Layer 4: Storage Layer
- **S3/Cloud Storage:** DICOM images (Intelligent-Tiering for cost optimization), report PDFs (Standard tier), audit logs (Glacier for 7-year retention)
- **Backup Storage:** Database snapshots (daily incremental, weekly full), HL7 message archive (7-year retention)

#### Layer 5: Observability & Security
- **Monitoring:** Prometheus (metrics), Grafana (dashboards), ELK Stack (logging), Jaeger (tracing)
- **Secrets Management:** HashiCorp Vault or AWS Secrets Manager (API keys, DB credentials, encryption keys)
- **Certificate Management:** cert-manager or AWS Certificate Manager (TLS certificates, auto-renewal)

### 7.2 Cloud Architecture Diagram (Embedded)

```mermaid
flowchart TB
    subgraph Internet["Public Internet"]
        Users["Web Users<br/>(Radiologists, Physicians,<br/>Front Desk Staff)"]
        EMR["EMR Systems<br/>(HL7 v2.x over MLLP)"]
        Modalities["Imaging Modalities<br/>(CT, MRI, X-Ray)<br/>DICOM Protocol"]
        PACS["PACS System<br/>(DICOM Protocol)"]
        AIServices["AI Services<br/>(ACR, Triage, NLP, Voice)"]
    end

    subgraph EdgeLayer["Edge & Security Layer"]
        CDN["CDN<br/>(CloudFront/Cloud CDN)<br/>Static Assets"]
        WAF["WAF<br/>(Web Application Firewall)<br/>DDoS Protection<br/>Rate Limiting"]
        ALB["Application Load Balancer<br/>(Layer 7)<br/>TLS 1.3 Termination<br/>Health Checks"]
        HL7Gateway["HL7 Gateway<br/>(Port 2575/2576)<br/>MLLP over TLS"]
        DICOMGateway["DICOM Gateway<br/>(Port 11112/11113)<br/>DICOM TLS + mTLS"]
    end

    subgraph AppTier["Application Tier (Private Subnet)"]
        subgraph CoreAPI["ris-core-api<br/>(Port 8080)<br/>2-10 instances"]
            Core1["Order Management"]
            Core2["Patient Management"]
            Core3["Scheduling"]
            Core4["Reporting Workflow"]
            Core5["User Management"]
        end

        subgraph HL7Adapter["ris-hl7-adapter<br/>(Port 2575/2576)<br/>2-4 instances"]
            HL7_1["MLLP Receiver"]
            HL7_2["HL7 Parser/Generator"]
            HL7_3["HAPI Library"]
        end

        subgraph DICOMService["ris-dicom-service<br/>(Port 11112/11113)<br/>2-3 instances"]
            DICOM_1["Modality Worklist SCP"]
            DICOM_2["Storage Commitment"]
            DICOM_3["Query/Retrieve"]
        end

        subgraph AIClient["ris-ai-client<br/>(Port 8083)<br/>3-6 instances"]
            AI_1["Appropriateness API"]
            AI_2["Triage Priority API"]
            AI_3["NLP Coding API"]
            AI_4["Circuit Breaker"]
        end

        subgraph WSService["ris-notification-service<br/>(Port 4100)<br/>2-5 instances"]
            WS_1["WebSocket STOMP"]
            WS_2["Event Router"]
            WS_3["RBAC Filtering"]
        end

        subgraph FHIRAPI["ris-fhir-api<br/>(Port 8081)<br/>2-4 instances"]
            FHIR_1["HAPI FHIR Server"]
            FHIR_2["Patient Resource"]
            FHIR_3["DiagnosticReport"]
        end
    end

    subgraph DataTier["Data Tier (Private Subnet)"]
        subgraph PostgresCluster["PostgreSQL Cluster<br/>(14+, db.r5.2xlarge)"]
            PG_Primary["Primary<br/>(Read/Write)<br/>2 TB SSD"]
            PG_Standby["Standby Replica<br/>(Read-Only)<br/>Multi-AZ Failover"]
        end

        subgraph RedisCluster["Redis Cluster<br/>(7.0+, cache.r5.large)"]
            Redis_M1["Master 1<br/>(Session Store)"]
            Redis_M2["Master 2<br/>(API Cache)"]
            Redis_M3["Master 3<br/>(Pub/Sub)"]
            Redis_R1["Replica 1"]
            Redis_R2["Replica 2"]
            Redis_R3["Replica 3"]
        end

        subgraph RabbitCluster["RabbitMQ Cluster<br/>(3.12+, 4 vCPU/16 GB)"]
            RMQ_1["Node 1<br/>(HL7 Inbound Queue)"]
            RMQ_2["Node 2<br/>(HL7 Outbound Queue)"]
            RMQ_3["Node 3<br/>(Dead Letter Queue)"]
        end
    end

    subgraph StorageLayer["Storage Layer"]
        S3["Object Storage<br/>(S3/Cloud Storage)<br/>DICOM Images<br/>Report PDFs<br/>Audit Logs"]
        Backup["Backup Storage<br/>(7-year retention)<br/>Database Snapshots<br/>HL7 Message Archive"]
    end

    subgraph Monitoring["Monitoring & Observability"]
        Prometheus["Prometheus<br/>(Metrics Collection)"]
        Grafana["Grafana<br/>(Dashboards)"]
        ELK["ELK Stack<br/>(Elasticsearch/Logstash/Kibana)<br/>Centralized Logging"]
        Jaeger["Jaeger<br/>(Distributed Tracing)"]
    end

    subgraph Security["Security & Secrets"]
        Vault["HashiCorp Vault<br/>AWS Secrets Manager<br/>(API Keys, DB Credentials)"]
        CertManager["cert-manager<br/>(TLS Certificate Management)"]
    end

    %% User Connections
    Users -->|HTTPS| CDN
    Users -->|HTTPS/WSS| WAF
    CDN -->|Static Files| WAF
    WAF --> ALB
    
    %% External System Connections
    EMR -->|HL7 MLLP/TLS| HL7Gateway
    Modalities -->|DICOM TLS| DICOMGateway
    PACS -->|DICOM TLS| DICOMGateway
    AIServices -->|REST API HTTPS| WAF

    %% Load Balancer Routing
    ALB -->|/api/*| CoreAPI
    ALB -->|/fhir/*| FHIRAPI
    ALB -->|/ws| WSService
    ALB -->|/dicom-web/*| DICOMService
    HL7Gateway --> HL7Adapter
    DICOMGateway --> DICOMService

    %% Application to Data Tier
    CoreAPI --> PG_Primary
    CoreAPI --> PG_Standby
    CoreAPI --> Redis_M1
    CoreAPI --> Redis_M2
    HL7Adapter --> PG_Primary
    HL7Adapter --> RMQ_1
    HL7Adapter --> RMQ_2
    DICOMService --> PG_Primary
    DICOMService --> Redis_M2
    AIClient --> Redis_M2
    AIClient -->|Circuit Breaker| AIServices
    WSService --> Redis_M3
    FHIRAPI --> PG_Standby

    %% Message Queue Flow
    RMQ_1 --> CoreAPI
    CoreAPI --> RMQ_2
    RMQ_2 --> HL7Adapter

    %% Redis Replication
    Redis_M1 -.->|Replicate| Redis_R1
    Redis_M2 -.->|Replicate| Redis_R2
    Redis_M3 -.->|Replicate| Redis_R3

    %% PostgreSQL Replication
    PG_Primary -.->|Sync Replication| PG_Standby

    %% RabbitMQ Clustering
    RMQ_1 -.->|Mirror Queues| RMQ_2
    RMQ_2 -.->|Mirror Queues| RMQ_3
    RMQ_3 -.->|Mirror Queues| RMQ_1

    %% Storage Connections
    CoreAPI --> S3
    DICOMService --> S3
    PG_Primary --> Backup
    RabbitCluster --> Backup

    %% Monitoring Connections
    CoreAPI -.->|Metrics| Prometheus
    HL7Adapter -.->|Metrics| Prometheus
    DICOMService -.->|Metrics| Prometheus
    AIClient -.->|Metrics| Prometheus
    WSService -.->|Metrics| Prometheus
    FHIRAPI -.->|Metrics| Prometheus
    Prometheus --> Grafana
    CoreAPI -.->|Logs| ELK
    HL7Adapter -.->|Logs| ELK
    DICOMService -.->|Logs| ELK
    CoreAPI -.->|Traces| Jaeger

    %% Security Connections
    CoreAPI -.->|Fetch Secrets| Vault
    HL7Adapter -.->|Fetch Secrets| Vault
    DICOMService -.->|Fetch Secrets| Vault
    AIClient -.->|Fetch Secrets| Vault
    ALB -.->|TLS Certs| CertManager

    %% Styling
    classDef internet fill:#e1f5ff,stroke:#01579b,stroke-width:2px
    classDef edge fill:#fff3e0,stroke:#e65100,stroke-width:2px
    classDef app fill:#e8f5e9,stroke:#2e7d32,stroke-width:2px
    classDef data fill:#f3e5f5,stroke:#6a1b9a,stroke-width:2px
    classDef storage fill:#fff9c4,stroke:#f57f17,stroke-width:2px
    classDef monitor fill:#fce4ec,stroke:#c2185b,stroke-width:2px
    classDef security fill:#ffebee,stroke:#c62828,stroke-width:2px

    class Users,EMR,Modalities,PACS,AIServices internet
    class CDN,WAF,ALB,HL7Gateway,DICOMGateway edge
    class CoreAPI,HL7Adapter,DICOMService,AIClient,WSService,FHIRAPI app
    class PostgresCluster,RedisCluster,RabbitCluster data
    class S3,Backup storage
    class Prometheus,Grafana,ELK,Jaeger monitor
    class Vault,CertManager security
```

**Diagram File:** See `docs/system_design-cloud-architecture.mermaid` for the standalone Mermaid source file.

### 7.3 Scaling Strategy

#### Horizontal Scaling (Auto-Scaling)
- **Trigger:** CPU >70% sustained for 5 minutes
- **Scale-Up:** Add 1 instance, max 10 instances per service (except DICOM: max 3, HL7: max 4)
- **Scale-Down:** CPU <30% for 15 minutes, remove 1 instance, min 2 instances
- **Cool-Down:** 5 minutes between scaling events

#### Vertical Scaling (Database)
- **Trigger:** CPU >80% or memory >85% sustained for 30 minutes
- **Action:** Increase instance class (db.r5.2xlarge → db.r5.4xlarge), requires brief downtime (~2 minutes for failover)
- **Scheduled Maintenance:** Weekly window for database upgrades (Sunday 2-4 AM UTC)

#### Storage Scaling
- **PostgreSQL:** Auto-scaling enabled, grows in 100 GB increments up to 10 TB max
- **S3/Cloud Storage:** Unlimited capacity, cost-optimized with Intelligent-Tiering lifecycle policy
- **Redis:** Cluster mode allows adding shards, each shard 2 vCPU/13 GB RAM

### 7.4 Security Boundaries

#### Network Security
- **Public Internet → Edge Layer:** Only CDN/WAF/ALB/Gateways accessible, all other components in private subnets
- **Edge Layer → Application Tier:** TLS 1.3 encryption, security groups restrict to application ports only (8080, 2575/2576, 11112/11113, 4100, 8081, 8083)
- **Application Tier → Data Tier:** Private network only, security groups restrict to database ports (5432 PostgreSQL, 6379 Redis, 5672 RabbitMQ)
- **Application Tier → Storage:** IAM role-based access, no hardcoded credentials
- **Application Tier → External AI Services:** Outbound via NAT Gateway, TLS 1.3, API key authentication

#### Data Security
- **At Rest:** AES-256 encryption for PostgreSQL, Redis, RabbitMQ, S3 (SSE-S3 or SSE-KMS)
- **In Transit:** TLS 1.3 for all HTTP/WebSocket, MLLP over TLS for HL7, DICOM TLS for modality connections
- **Secrets:** HashiCorp Vault or AWS Secrets Manager with automatic rotation every 90 days
- **Database Access:** IAM authentication for AWS RDS, no username/password in application code

#### Application Security
- **Authentication:** OAuth 2.0 with JWT tokens (15-minute expiration), refresh tokens (7-day expiration), MFA required for admin roles
- **Authorization:** Spring Security with method-level annotations, PostgreSQL Row-Level Security (RLS) for multi-tenancy
- **API Security:** Rate limiting (100 req/sec per IP), CORS policy (restrictive origins), input validation at all API boundaries
- **Session Security:** Redis session store with secure cookie flags (HttpOnly, Secure, SameSite=Strict)

---

## 8. Implementation Scale

This section provides file count estimates by category for cost prediction using the CostAnalysis API. The estimate is based on typical Spring Boot microservices + React frontend architecture for a healthcare integration system of this complexity.

### 8.1 Backend Files (~80 files)

#### ris-core-api (25 files)
- **Controllers:** 8 files (OrderController, PatientController, ScheduleController, ReportController, UserController, BillingController, InsuranceController, ProviderController)
- **Services:** 8 files (OrderService, PatientService, ScheduleService, ReportService, UserService, BillingService, InsuranceService, ProviderService)
- **Repositories:** 8 files (OrderRepository, PatientRepository, ScheduleRepository, ReportRepository, UserRepository, BillingRepository, InsuranceRepository, ProviderRepository)
- **Entities:** 11 files (Organization, Patient, Order, ScheduledExam, Report, User, Provider, Insurance, Billing, Room, AuditLog)
- **DTOs:** 15 files (OrderDTO, PatientDTO, ScheduleDTO, ReportDTO, etc. with request/response variants)
- **Config:** 5 files (SecurityConfig, WebConfig, CacheConfig, JpaConfig, AsyncConfig)

#### ris-hl7-adapter (15 files)
- **Message Handlers:** 5 files (ADTMessageHandler, ORMMessageHandler, EligibilityHandler, OutboundMessageHandler, AckGenerator)
- **Message Parsers:** 4 files (ADTParser, ORMParser, ORUGenerator, SIUGenerator)
- **MLLP Layer:** 2 files (MllpServer, MllpClient)
- **Config:** 2 files (HapiConfig, RabbitMQConfig)
- **Utils:** 2 files (HL7Util, MessageArchiver)

#### ris-dicom-service (15 files)
- **SCP Implementations:** 4 files (ModalityWorklistSCP, StorageCommitmentSCP, QueryRetrieveSCP, MPPSHandler)
- **DICOM Handlers:** 3 files (CFindHandler, CMoveHandler, NActionHandler)
- **Config:** 2 files (DicomConfig, AETitleValidator)
- **Utils:** 3 files (DicomUtil, ImageMetadataExtractor, StudyValidator)
- **Integration:** 3 files (PACSClient, CoreAPIClient, AIClientProxy)

#### ris-ai-client (10 files)
- **REST Clients:** 4 files (AppropriatenessClient, TriageClient, CodingClient, VoiceClient)
- **Circuit Breaker:** 2 files (CircuitBreakerConfig, FallbackHandler)
- **DTOs:** 3 files (AppropriatenessDTO, TriageDTO, CodingDTO)
- **Config:** 1 file (Resilience4jConfig)

#### ris-notification-service (10 files)
- **WebSocket Config:** 2 files (WebSocketConfig, StompConfig)
- **Event Handlers:** 3 files (OrderEventHandler, ExamEventHandler, ReportEventHandler)
- **Event Router:** 2 files (EventRouter, RBACFilter)
- **Redis Integration:** 2 files (RedisPubSubConfig, RedisMessageListener)
- **Connection Manager:** 1 file (ConnectionManager)

#### ris-fhir-api (5 files)
- **Resource Providers:** 3 files (PatientResourceProvider, DiagnosticReportResourceProvider, ImagingStudyResourceProvider)
- **Config:** 1 file (FhirConfig)
- **Utils:** 1 file (FhirMapper)

### 8.2 Frontend Files (~60 files)

#### Pages/Views (15 files)
- OrderEntryPage.tsx
- PatientSearchPage.tsx
- SchedulingPage.tsx
- ExamWorkflowPage.tsx
- ReportingPage.tsx
- WorklistPage.tsx
- BillingPage.tsx
- DashboardPage.tsx
- LoginPage.tsx
- UserManagementPage.tsx
- ProviderManagementPage.tsx
- RoomManagementPage.tsx
- InsuranceManagementPage.tsx
- SettingsPage.tsx
- AuditLogPage.tsx

#### Components (25 files)
- OrderForm.tsx, PatientForm.tsx, ScheduleForm.tsx, ReportEditor.tsx
- Calendar.tsx, ModalityCalendar.tsx, TimeSlotPicker.tsx
- WorklistTable.tsx, PatientTable.tsx, OrderTable.tsx
- AppropriatenessScoreBadge.tsx, PriorityBadge.tsx, StatusBadge.tsx
- VoiceRecorder.tsx, TranscriptionViewer.tsx
- CodingSuggestions.tsx, BillingForm.tsx
- InsuranceEligibilityCheck.tsx, ConsentCapture.tsx
- Navbar.tsx, Sidebar.tsx, Modal.tsx, Toast.tsx, Spinner.tsx, ErrorBoundary.tsx

#### State Management (10 files)
- orderSlice.ts, patientSlice.ts, scheduleSlice.ts, reportSlice.ts, billingSlice.ts (Redux Toolkit slices or Zustand stores)
- userSlice.ts, notificationSlice.ts, uiSlice.ts
- store.ts (Redux store configuration)
- hooks.ts (Custom React hooks for state access)

#### API Integration (5 files)
- apiClient.ts (Axios instance with interceptors)
- orderApi.ts, patientApi.ts, scheduleApi.ts, reportApi.ts (API service layer functions)

#### Utilities (5 files)
- dateFormatter.ts, currencyFormatter.ts, validators.ts, constants.ts, helpers.ts

### 8.3 Test Files (~50 files)

#### Backend Unit Tests (25 files)
- **Service Layer Tests:** 8 files (OrderServiceTest, PatientServiceTest, etc.)
- **Repository Layer Tests:** 8 files (OrderRepositoryTest, PatientRepositoryTest, etc.)
- **HL7 Tests:** 4 files (ADTParserTest, ORMParserTest, ORUGeneratorTest, SIUGeneratorTest)
- **DICOM Tests:** 3 files (ModalityWorklistSCPTest, StorageCommitmentSCPTest, QueryRetrieveSCPTest)
- **AI Client Tests:** 2 files (CircuitBreakerTest, FallbackHandlerTest)

#### Backend Integration Tests (10 files)
- **API Integration Tests:** 5 files (OrderAPITest, PatientAPITest, ScheduleAPITest, ReportAPITest, BillingAPITest)
- **HL7 Integration Tests:** 2 files (HL7AdapterIntegrationTest, EligibilityIntegrationTest)
- **DICOM Integration Tests:** 2 files (MWLIntegrationTest, StorageCommitmentIntegrationTest)
- **End-to-End Tests:** 1 file (OrderToReportE2ETest)

#### Frontend Unit Tests (10 files)
- **Component Tests:** 8 files (OrderForm.test.tsx, Calendar.test.tsx, WorklistTable.test.tsx, etc.)
- **Slice/Store Tests:** 2 files (orderSlice.test.ts, notificationSlice.test.ts)

#### Frontend E2E Tests (5 files)
- OrderWorkflowE2E.spec.ts (Cypress or Playwright)
- SchedulingWorkflowE2E.spec.ts
- ReportingWorkflowE2E.spec.ts
- BillingWorkflowE2E.spec.ts
- AuthenticationE2E.spec.ts

### 8.4 Configuration Files (~20 files)

#### Docker Compose (3 files)
- docker-compose.yml (base configuration)
- docker-compose.dev.yml (development overrides with MockServer, LocalStack)
- docker-compose.sta.yml (staging overrides with real services)

#### Application Config (4 files)
- application.yml (base Spring Boot configuration)
- application-dev.yml (development profile)
- application-staging.yml (staging profile)
- application-prod.yml (production profile)

#### Database Migrations (5 files)
- V1__create_organizations_users_tables.sql (Flyway migration)
- V2__create_patients_orders_tables.sql
- V3__create_exams_reports_tables.sql
- V4__create_billing_insurance_tables.sql
- V5__create_audit_logs_indexes.sql

#### CI/CD (3 files)
- .github/workflows/ci.yml (GitHub Actions for build/test)
- Dockerfile (multi-stage build for all Spring Boot services)
- docker-entrypoint.sh (container startup script)

#### Infrastructure as Code (5 files)
- main.tf (Terraform configuration for AWS/GCP/Azure)
- variables.tf, outputs.tf
- networking.tf (VPC, subnets, security groups)
- database.tf (PostgreSQL, Redis, RabbitMQ)

### 8.5 Total Estimated Files: **210 files**

| Category | File Count |
|----------|------------|
| Backend | 80 |
| Frontend | 60 |
| Tests | 50 |
| Configuration | 20 |
| **TOTAL** | **210** |

**Note for Cost Prediction:** This file count estimate will be passed to the `CostAnalysis.predict_project_cost(estimated_files=210)` function during the API specification phase (task 1g/2e) to generate the pre-implementation budget estimate for stakeholder approval.

---

## 9. Risks & Open Questions

### 9.1 Technical Risks

#### 1. HL7 Interface Variability (HIGH RISK)
**Description:** Each EMR vendor (Epic, Cerner, Allscripts, etc.) implements HL7 v2.x with custom Z-segments and non-standard field mappings. Example: Clinical indication may be in OBR-13 (common practice), OBR-31 (Cerner), or a custom ZDS segment (Epic).

**Impact:** Requires site-specific interface configuration and testing for each EMR integration. Development effort increases from estimated 15 HL7 adapter files to 15 base files + 5-10 vendor-specific adapters.

**Mitigation:**
- Design hl7-adapter with pluggable vendor adapter pattern (VendorAdapterFactory)
- Create EMR vendor interface specification template for onboarding new sites
- Budget 2-4 weeks per new EMR vendor for interface development and testing
- Maintain EMR compatibility matrix (Epic: fully supported, Cerner: partial, Allscripts: pending)

#### 2. DICOM Modality Compatibility (MEDIUM RISK)
**Description:** Older modalities (>10 years old) may not support MPPS (Modality Performed Procedure Step) or Storage Commitment. Some vendors (GE, Philips, Siemens) have proprietary DICOM implementations with non-standard behavior.

**Impact:** Zero manual entry goal may not be achievable for all modalities. Fallback to manual entry for non-compliant modalities undermines workflow efficiency.

**Mitigation:**
- Implement fallback workflow with manual patient entry for non-MPPS modalities (logs audit alert)
- Use DICOM conformance statement validation during site assessment
- Maintain modality compatibility matrix (CT: 95% compliant, MRI: 90%, X-Ray: 70%, US: 50%)
- Provide modality upgrade recommendations for sites with old equipment

#### 3. AI Service Availability (MEDIUM RISK)
**Description:** External AI services (appropriateness, triage, coding, voice-to-text) may have downtime or rate limiting. Dependence on third-party services creates single points of failure.

**Impact:** Circuit breaker opens after 50% failure rate, system degrades to manual workflows. Order entry without appropriateness check, worklist without AI priority, billing without AI coding suggestions.

**Mitigation:**
- Circuit breaker pattern (Resilience4j) with 60-second open state before retry
- Fallback to manual workflows with UI notifications ("AI service offline, manual mode enabled")
- Response caching for appropriateness checks (24-hour TTL) to reduce external calls
- SLA monitoring with alerts for >5% failure rate
- Consider on-premise AI deployment for air-gapped or high-security environments (increases infrastructure cost)

#### 4. Voice-to-Text Medical Terminology Accuracy (MEDIUM RISK)
**Description:** Medical terminology accuracy varies by specialty (radiology, cardiology, oncology). Generic voice-to-text models may achieve only 85-90% accuracy for complex medical terms.

**Impact:** Radiologists spend extra time correcting transcription errors, reducing efficiency gains from voice dictation.

**Mitigation:**
- Custom vocabulary training for radiology terminology (ACR RadLex ontology)
- Implement confidence scoring for transcribed terms (<80% confidence highlighted for review)
- Provide keyboard shortcuts for common terms (expand "CTH" to "CT Head without contrast")
- User feedback loop for transcription errors (submit corrections to improve AI model)
- Fallback to typing mode if voice service unavailable

#### 5. Multi-Tenant Row-Level Security Performance (LOW RISK)
**Description:** PostgreSQL Row-Level Security (RLS) adds overhead to every query (estimated 5-10% query time increase). Performance degrades with large datasets (>10M rows in orders/exams/reports tables).

**Impact:** API response times increase from <300ms to >500ms for large organizations (>1000 exams/day).

**Mitigation:**
- Aggressive indexing on organization_id (BTREE index on all multi-tenant tables)
- Query optimization with EXPLAIN ANALYZE for slow queries (>100ms)
- Consider table partitioning by organization_id for high-volume tenants (>10K exams/month)
- Monitor query performance with PostgreSQL slow query log (threshold: 100ms)
- Vertical scaling option (db.r5.4xlarge) for performance-critical deployments

### 9.2 Assumptions

#### 1. EMR Integration Assumptions
- **Assumed:** HL7 v2.5.1 support with ORM/ADT/ORU/SIU/DFT messages
- **Reality Check:** Some EMRs use v2.3 (legacy) or v2.7 (newer). May need to support multiple HL7 versions simultaneously.
- **Contingency:** HAPI library supports v2.3 through v2.8, implement version auto-detection from MSH-12 field

#### 2. PACS Integration Assumptions
- **Assumed:** DICOM 3.0 compliance with WADO-RS support for web-based image viewing
- **Reality Check:** Some PACS vendors use proprietary web viewers, WADO-RS may not be available
- **Contingency:** Embed PACS vendor web viewer iframe in reporting interface (requires CORS configuration)

#### 3. AI Service Assumptions
- **Assumed:** REST API availability with <5 second response times
- **Reality Check:** AI services may be cloud-hosted with unpredictable latency or rate limits
- **Contingency:** On-premise deployment option for AI services (Docker containers), increases infrastructure requirements

#### 4. Network Connectivity Assumptions
- **Assumed:** Reliable internet connectivity for cloud deployment
- **Reality Check:** Some outpatient centers have limited bandwidth or frequent outages
- **Contingency:** VPN/SD-WAN deployment for remote sites, local caching of critical data (patient demographics, orders)

#### 5. User Training Assumptions
- **Assumed:** 2-week training period sufficient for all roles
- **Reality Check:** Technologists may need 4-6 weeks for workflow changes (MWL consumption, tablet documentation)
- **Contingency:** Extended training program with super-user model (train 2-3 super-users per site, they train peers)

### 9.3 Open Questions (Require Human Clarification)

#### 1. PACS Vendor Selection
**Question:** Which PACS vendor(s) need to be supported for MVP? (Sectra, GE, Fujifilm, Carestream, etc.)

**Impact:** Each PACS vendor requires integration testing for:
- DICOM Modality Worklist (C-FIND) compatibility
- Storage Commitment (N-ACTION) support
- Query/Retrieve (C-FIND/C-MOVE) for prior studies
- WADO-RS web viewer integration

**Decision Needed:** Prioritize top 3 PACS vendors for initial support, document others as "pending validation"

#### 2. EMR Vendor Priority
**Question:** Which EMR systems are most common in target market? (Epic, Cerner, Allscripts, athenahealth, etc.)

**Impact:** HL7 interface development effort:
- Epic: Custom Z-segments, requires Epic-specific adapter (~3 weeks)
- Cerner: Non-standard OBR field mappings, requires Cerner adapter (~2 weeks)
- Allscripts: Standard HL7 v2.5.1, minimal customization (~1 week)

**Decision Needed:** Build adapters for top 2 EMR vendors in MVP, provide generic adapter for others

#### 3. AI Service Hosting Model
**Question:** Cloud-hosted AI services acceptable, or must they be deployed on-premise?

**Impact on Architecture:**
- **Cloud-hosted (current design):** ai-client calls external APIs, lower infrastructure cost, dependent on internet connectivity
- **On-premise:** Deploy AI service Docker containers in application tier, higher infrastructure cost (+4 servers @ 8 vCPU/32 GB RAM), better latency/reliability

**Decision Needed:** Cloud-hosted for MVP, on-premise option for enterprise tier customers

#### 4. Modality Count per Site
**Question:** What is the average number of modalities per site? (2-5 typical, but need confirmation)

**Impact:** DICOM service scaling:
- 2-5 modalities: 2-3 dicom-service instances sufficient
- 6-10 modalities: 4-5 instances recommended
- >10 modalities: Dedicated DICOM gateway appliance required

**Decision Needed:** Design for 2-5 modalities per site, document scaling recommendations for larger sites

#### 5. Expected Daily Exam Volume
**Question:** What is the expected daily exam volume per site? (20-50 typical for outpatient centers)

**Impact:** Database sizing and caching strategy:
- 20-50 exams/day: db.r5.2xlarge sufficient, Redis cache optional
- 51-100 exams/day: db.r5.2xlarge + Redis cache required
- >100 exams/day: db.r5.4xlarge + Redis cluster required

**Decision Needed:** Design for 20-50 exams/day per site, provide scaling guidance for high-volume sites

#### 6. Disaster Recovery Requirements
**Question:** What are the RTO (Recovery Time Objective) and RPO (Recovery Point Objective) requirements?

**Impact on Backup Strategy:**
- **RTO 4 hours / RPO 1 hour (current design):** Multi-AZ failover, hourly snapshots, acceptable data loss = 1 hour
- **RTO 1 hour / RPO 15 minutes:** Multi-region active-active, continuous replication, higher cost (+50% infrastructure)
- **RTO 24 hours / RPO 24 hours:** Daily backups only, lower cost (-30% infrastructure)

**Decision Needed:** RTO 4 hours / RPO 1 hour acceptable for MVP, provide RTO/RPO SLA options for enterprise tier

---

## 10. Stakeholder Approval Matrix

This section tracks approval status for the system design document across key stakeholders. All stakeholders must review and approve (or provide feedback) before proceeding to API specification phase.

| Stakeholder Role | Review Scope | Approval Status | Approved By | Approval Date | Comments |
|------------------|--------------|-----------------|-------------|---------------|----------|
| **Product Owner** | P0 requirements coverage, user journeys, success criteria | Pending | | | Verify all 212 P0 requirements addressed |
| **Engineering Lead** | Technology stack, architecture pattern, component design | Pending | | | Confirm Spring Boot + React + PostgreSQL stack |
| **DevOps Lead** | Cloud architecture, deployment topology, scaling strategy | Pending | | | Review AWS/GCP/Azure multi-cloud support |
| **Security Lead** | HIPAA compliance, encryption, audit logging, access control | Pending | | | Validate TLS 1.3, AES-256, RLS, MFA requirements |
| **Integration Lead** | HL7/DICOM/FHIR integration design, EMR/PACS compatibility | Pending | | | Confirm HL7 v2.x + DICOM + FHIR R4 support |
| **AI/ML Lead** | AI service integration, circuit breaker, fallback workflows | Pending | | | Review Resilience4j circuit breaker configuration |
| **QA Lead** | Testing strategy, E2E test scenarios, performance benchmarks | Pending | | | Confirm 50 test files estimate sufficient |
| **UX Designer** | User journey mapping, 3-pane interfaces, real-time notifications | Pending | | | Validate 5 user journeys with PRD requirements |
| **Compliance Officer** | HIPAA audit trail, 7-year retention, encryption at rest/transit | Pending | | | Approve audit_logs design and storage strategy |
| **Finance** | Implementation scale estimate (210 files), budget implications | Pending | | | Review cost prediction inputs for Section 8 |

### Approval Instructions

**For Reviewers:**
1. Review assigned sections (see Review Scope column)
2. Provide feedback via comments in this document or separate review document
3. Update Approval Status to one of: **Approved**, **Approved with Comments**, **Changes Requested**
4. Sign-off with name and date

**Approval Statuses:**
- **Pending** - Awaiting review
- **Approved** - No changes required, proceed to next phase
- **Approved with Comments** - Minor suggestions, no blocking issues
- **Changes Requested** - Blocking issues identified, revision required before approval

**Next Steps After Approval:**
1. All stakeholders approve → Proceed to API Specification phase (task 1f/2d)
2. Changes requested → Bob (System Architect) revises design, requests re-approval
3. API Specification phase includes: Detailed API contracts, database schema, external dependencies, environment variables

---

## Document Change Log

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2026-05-05 | Bob (System Architect) | Initial draft for stakeholder review |

---

**END OF SYSTEM DESIGN DOCUMENT**
