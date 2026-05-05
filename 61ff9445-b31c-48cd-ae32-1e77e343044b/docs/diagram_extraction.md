# Diagram Extraction Document

**Project:** Enterprise RIS (Radiology Information System)  
**Date:** May 5, 2026  
**Purpose:** Consolidated extraction for creating 3 Mermaid diagrams  
**Source Documents:**
- bob_integration_design.md
- bob_data_tech_design.md
- bob_hipaa_architecture.md

---

## 1. Integration Flows (for Interaction Diagram)

### Actors

1. **EMR System** - Electronic Medical Record system sending orders
2. **RIS Frontend** - React-based user interface (Web Client)
3. **RIS Backend Services**:
   - ris-hl7-adapter (HL7 integration service)
   - ris-dicom-service (DICOM MWL, Storage Commitment, Query/Retrieve)
   - ris-ai-client (AI service integration)
   - ris-notification-service (WebSocket notifications)
   - ris-core-api (REST API backend)
4. **PACS System** - Picture Archiving and Communication System
5. **Imaging Modality** - CT/MRI/X-Ray scanners
6. **AI Services**:
   - ACR Select Appropriateness API
   - Worklist Triage Priority Scoring API
   - NLP Coding Engine API
   - Voice-to-Text Service
7. **RabbitMQ** - Message broker for asynchronous processing
8. **PostgreSQL** - Primary database
9. **Redis** - Cache and Pub/Sub for WebSocket coordination

### HL7 Message Flows

#### Inbound Messages (EMR → RIS)

| Message Type | Purpose | Flow | Processing Pattern |
|--------------|---------|------|-------------------|
| **ORM^O01** | New/Update imaging orders | EMR → MLLP Receiver → Parser → Validator → RabbitMQ → Processor → DB | Async via RabbitMQ |
| **ADT^A04** | Register outpatient | EMR → MLLP Receiver → Parser → Validator → RabbitMQ → Processor → DB | Async via RabbitMQ |
| **ADT^A08** | Update patient demographics | EMR → MLLP Receiver → Parser → Validator → RabbitMQ → Processor → DB | Async via RabbitMQ |
| **ADT^A40** | Merge patient records | EMR → MLLP Receiver → Parser → Validator → RabbitMQ → Processor → DB | Async via RabbitMQ |
| **270** | Insurance eligibility inquiry | EMR → MLLP Receiver → Validator → Response Generator | Sync (real-time) |

#### Outbound Messages (RIS → EMR)

| Message Type | Purpose | Trigger Event | Flow |
|--------------|---------|---------------|------|
| **ORU^R01** | Send signed radiology reports | Report status = FINAL | RIS App → Generator → RabbitMQ → MLLP Sender → EMR |
| **SIU^S12** | Appointment notification | Exam scheduled | RIS App → Generator → RabbitMQ → MLLP Sender → EMR |
| **DFT^P03** | Billing charges | Exam completed | RIS App → Generator → RabbitMQ → MLLP Sender → EMR |
| **271** | Eligibility response | Response to 270 inquiry | RIS App → Generator → MLLP Sender → EMR |

#### HL7 Integration Flow Details

**Inbound Processing Steps:**
1. MLLP Reception (0-50ms) - Accept TCP connection on port 2575 with TLS 1.3
2. Message Parsing (50-150ms) - Parse HL7 using HAPI library
3. Business Validation (150-300ms) - Validate required fields, provider directory, exam codes
4. ACK/NACK Generation (300-400ms) - Send acknowledgment back to EMR (<500ms total)
5. Asynchronous Processing (400ms - 5s) - Queue to RabbitMQ, create/update records, archive message

**RabbitMQ Topology:**
- Exchange: `hl7.inbound` (type: topic)
  - Routing keys: `orm.new_order`, `orm.update_order`, `adt.register`, `adt.update`, `adt.merge`
- Exchange: `hl7.outbound` (type: topic)
  - Routing keys: `oru.report`, `siu.schedule`, `dft.charge`
- Queues: `hl7.inbound.orders`, `hl7.inbound.adt`, `hl7.outbound.reports`, `hl7.dlq` (Dead Letter Queue)

**Retry Logic:**
- Max attempts: 3
- Initial interval: 5 seconds
- Multiplier: 2.0 (exponential backoff)
- Max interval: 5 minutes

### DICOM Operations

#### DICOM Modality Worklist (MWL) - C-FIND

**Flow:**
```
Modality → DICOM MWL SCP (port 11112) → AE Title Registry (Auth) → PostgreSQL (scheduled_exams) → Response
```

**Query Keys:**
- (0008,0050) Accession Number [Optional]
- (0010,0020) Patient ID [Optional]
- (0010,0010) Patient's Name [Optional]
- (0040,0100)[0].(0040,0001) Scheduled Station AE Title [Required]
- (0040,0100)[0].(0040,0002) Scheduled Procedure Step Start Date [Required]
- (0008,0060) Modality [Optional]

**Return Keys:**
- Patient demographics: Name, ID, DOB, Sex, Weight
- Procedure details: Accession Number, Exam Description, Scheduled Date/Time
- Study Instance UID

**Security:**
- TLS 1.3 with mutual TLS (mTLS)
- AE Title whitelist with IP address validation
- Connection pooling (max 50 concurrent)

#### DICOM Storage Commitment - N-ACTION

**Flow:**
```
Modality → PACS (C-STORE images)
Modality → RIS (MPPS N-CREATE - Exam Started)
Modality → RIS (MPPS N-SET - Exam Completed)
RIS → PACS (N-ACTION - Storage Commitment Request)
PACS → RIS (N-EVENT-REPORT - Success/Failure)
RIS → DB (Update exam.status = READY_FOR_READING or IMAGES_INCOMPLETE)
RIS → Notification Service (WebSocket broadcast)
```

**Timeout and Retry:**
- Timeout: 5 minutes
- Max attempts: 3
- Initial interval: 1 minute
- Multiplier: 2.0

#### DICOM Query/Retrieve - C-FIND and C-MOVE

**C-FIND (Query for Prior Studies):**
```
RIS → PACS (C-FIND with Patient ID) → PACS returns matching studies
```

**C-MOVE (Retrieve Images):**
```
RIS → PACS (C-MOVE with Study Instance UID) → PACS sends images to destination AE Title
```

**Query Level:** STUDY (Study Root Query/Retrieve Information Model)

#### DICOM Web (WADO-RS) - P1 Feature

**Endpoints:**
- GET /dicom-web/studies
- GET /dicom-web/studies/{StudyInstanceUID}
- GET /dicom-web/studies/{StudyInstanceUID}/metadata
- GET /dicom-web/studies/{StudyInstanceUID}/series/{SeriesInstanceUID}

### FHIR REST API Endpoints

**Base URL:** https://ris.example.com/fhir/R4

**Supported Resources (Read-Only):**

| FHIR Resource | Operations | Purpose | Example Endpoint |
|---------------|------------|---------|------------------|
| **Patient** | GET, SEARCH | Query patient demographics | GET /fhir/Patient/{id} |
| **ServiceRequest** | GET, SEARCH | Query imaging orders | GET /fhir/ServiceRequest?patient={id} |
| **DiagnosticReport** | GET, SEARCH | Query radiology reports | GET /fhir/DiagnosticReport?patient={id} |
| **ImagingStudy** | GET, SEARCH | Query DICOM study metadata | GET /fhir/ImagingStudy?patient={id} |
| **Observation** | GET, SEARCH | Query exam observations | GET /fhir/Observation?subject={id} |

**Authentication:** OAuth 2.0 Bearer Token
- Token endpoint: https://ris.example.com/oauth/token
- Scopes: patient/*.read, system/*.read

**Search Parameters:**
- _id: Resource ID
- patient: Patient reference
- date: Date range
- status: Resource status
- _count: Page size (default 20, max 100)
- _offset: Page offset

**Response Format:** JSON (application/fhir+json)

### AI Service Integration

#### ACR Select Appropriateness API

**Endpoint:** POST /api/appropriateness/evaluate

**Flow:**
```
RIS Order Entry → ACR AI Service → Appropriateness Score (1-9) + Rationale → RIS DB
```

**Request Data:**
- Patient age, sex
- Clinical indication
- Exam CPT code
- Diagnosis ICD-10 codes
- Prior imaging

**Response Data:**
- Appropriateness score (1-9)
- Appropriateness rating (Usually Appropriate, May Be Appropriate, Usually Not Appropriate)
- Confidence score
- Rationale
- Alternative exams
- Evidence references

**Integration Pattern:**
- Circuit breaker: Resilience4j
- Retry: Max 3 attempts with exponential backoff
- Timeout: 3 seconds
- Fallback: Return "Unknown" rating, allow order to proceed

#### Worklist Triage Priority Scoring API

**Endpoint:** POST /api/triage/prioritize

**Flow:**
```
RIS Exam Completed → AI Triage Service → Priority Score (1-5) → RIS DB → WebSocket Notification (if URGENT/STAT)
```

**Request Data:**
- Accession number
- Patient demographics
- Modality, body part
- Clinical indication
- DICOM metadata (study UID, series count, image types)
- Prior exam count

**Response Data:**
- Priority score (1-5): STAT, URGENT, ROUTINE+, ROUTINE, LOW
- Confidence score
- Reasoning
- Findings suspected
- Recommended SLA

**Integration Pattern:**
- Circuit breaker: Resilience4j
- Timeout: 3 seconds
- Fallback: Assign default priority=2 (ROUTINE)

#### NLP Coding Engine API

**Endpoint:** POST /api/coding/extract

**Flow:**
```
RIS Report Signed → NLP Coding Service → CPT/ICD-10 codes + confidence → RIS Billing DB (pending review)
```

**Request Data:**
- Report text (full radiology report)
- Exam type, modality, body part
- Contrast used flag

**Response Data:**
- CPT codes with confidence
- ICD-10 codes with confidence
- Coding summary (overall confidence, manual review recommended flag)
- Extracted findings

**Integration Pattern:**
- Timeout: 5 seconds
- Confidence threshold: >85% for auto-population
- Fallback: Skip auto-population, require manual coding

#### Voice-to-Text Service

**Endpoint:** wss://voice.service.example.com/transcribe

**Protocol:** WebSocket (secure)

**Flow:**
```
Radiologist Microphone → RIS Frontend → Voice-to-Text WebSocket → Transcription stream → RIS Backend → Report Draft → WebSocket Notification to UI
```

**Audio Format:**
- Encoding: PCM (Linear16)
- Sample Rate: 16000 Hz
- Channels: Mono
- Bit Depth: 16-bit

**Section Detection:**
- HISTORY/INDICATION
- TECHNIQUE
- COMPARISON
- FINDINGS
- IMPRESSION/CONCLUSION
- RECOMMENDATIONS

**Performance:**
- Medical terminology accuracy: >99%
- Latency: <200ms per chunk

### WebSocket Notification Flows

**Connection Endpoint:** wss://ris.example.com/ws

**Protocol:** STOMP over WebSocket

**Authentication Flow:**
```
Web Client → WebSocket Upgrade (JWT in headers) → Auth Service (validate token) → WebSocket Established → Subscribe to topics
```

**Subscription Topics:**

| Topic Pattern | Purpose | Subscribers |
|---------------|---------|-------------|
| `/topic/orders/{orderId}` | Order status updates | Referring Physician, Front Desk |
| `/topic/exams/{accessionNumber}` | Exam lifecycle events | Technologist, Radiologist |
| `/topic/reports/{reportId}` | Report creation/signing | Radiologist, Referring Physician |
| `/topic/rooms/{roomId}` | Room-based notifications | Technologist in room |
| `/topic/user/{userId}` | User-specific notifications | Individual user |
| `/topic/role/{role}` | Role-based broadcasts | All users with role |

**Event Types:**
- ORDER_STATUS_CHANGED
- EXAM_SCHEDULED
- IMAGES_AVAILABLE
- URGENT_EXAM_READY
- REPORT_COMPLETED
- REPORT_SIGNED
- TRANSCRIPTION_UPDATE

**Coordination:**
- Redis Pub/Sub for multi-instance WebSocket server coordination
- Heartbeat: Every 30 seconds
- Auto-reconnect with exponential backoff

**Event Message Format:**
```json
{
  "event_id": "uuid",
  "event_type": "ORDER_STATUS_CHANGED",
  "timestamp": "ISO 8601",
  "resource_type": "Order",
  "resource_id": "order-uuid",
  "data": {
    "accession_number": "ACC123",
    "old_status": "PENDING",
    "new_status": "SCHEDULED",
    "scheduled_datetime": "2026-05-05T14:00:00Z"
  }
}
```

### Integration Patterns

1. **Asynchronous Processing with RabbitMQ**
   - HL7 message processing
   - Decouples systems for high throughput
   - Dead Letter Queue (DLQ) for failed messages

2. **Circuit Breaker Pattern (Resilience4j)**
   - All AI service calls
   - Failure rate threshold: 50%
   - Wait duration: 60 seconds
   - States: CLOSED → OPEN → HALF_OPEN → CLOSED

3. **Retry with Exponential Backoff**
   - HL7 outbound messages
   - DICOM storage commitment
   - AI service calls
   - Max attempts: 3
   - Multiplier: 2.0

4. **Request/Response with Timeout**
   - HL7 270/271 eligibility (sync)
   - DICOM C-FIND queries (30 seconds)
   - AI service calls (3-5 seconds)

5. **Pub/Sub Pattern**
   - Redis Pub/Sub for WebSocket coordination
   - Multi-instance horizontal scaling

6. **Message Archival**
   - All HL7 messages stored in PostgreSQL
   - Retention: 7 years (HIPAA compliance)
   - Encryption: AES-256 at rest

---

## 2. Cloud Architecture Components (for Cloud Architecture Diagram)

### Network Topology

**External Access:**
- Public Internet → Cloud Load Balancer (HTTPS/TLS 1.3)
- EMR Systems → HL7 Gateway (MLLP over TLS 1.3, port 2575)
- Imaging Modalities → DICOM Gateway (DICOM TLS, port 11112)
- PACS → DICOM Service (DICOM TLS)

**Internal Network:**
- Private subnet for application tier
- Private subnet for data tier
- VPC peering for cross-AZ communication

### Load Balancer

**Type:** Application Load Balancer (Layer 7)

**Configuration:**
- TLS 1.3 termination
- Certificate: DigiCert/Let's Encrypt with auto-renewal
- Health checks: HTTP GET /actuator/health (every 30 seconds)
- Connection draining: 300 seconds
- Sticky sessions: Cookie-based (for WebSocket)

**Routing Rules:**
- `/api/*` → ris-core-api (port 8080)
- `/fhir/*` → ris-fhir-api (port 8081)
- `/ws` → ris-notification-service (port 4100)
- `/dicom-web/*` → ris-dicom-service (port 8082)

**Security:**
- WAF (Web Application Firewall) - OWASP Top 10 protection
- DDoS protection
- IP whitelisting for HL7/DICOM endpoints
- Rate limiting: 1000 req/min per IP

### Application Tier (Spring Boot Modules)

#### ris-core-api (Primary REST API)

**Technology:**
- Spring Boot 3.x
- Spring Security (OAuth 2.0 + JWT)
- Spring Data JPA
- Spring Web (REST endpoints)

**Port:** 8080

**Responsibilities:**
- Order management
- Patient management
- Scheduling
- Reporting workflow
- User management
- RBAC authorization

**Horizontal Scaling:**
- Auto-scaling: 2-10 instances
- Metrics: CPU > 70%, Request rate > 500/sec
- Session management: Redis-backed sessions

#### ris-hl7-adapter (HL7 Integration)

**Technology:**
- Spring Boot 3.x
- Spring Integration
- HAPI HL7 library v2.5+
- RabbitMQ client

**Ports:**
- 2575 (MLLP receiver - inbound HL7)
- 2576 (MLLP sender - outbound HL7)

**Responsibilities:**
- HL7 v2.x message parsing and generation
- MLLP protocol handling
- RabbitMQ integration
- Message archival

**Scaling:** 2-4 instances with load balancing

#### ris-dicom-service (DICOM Integration)

**Technology:**
- Spring Boot 3.x
- dcm4che 5.x DICOM library
- PostgreSQL for MWL queries

**Ports:**
- 11112 (DICOM MWL SCP)
- 11113 (DICOM Storage Commitment)

**Responsibilities:**
- DICOM Modality Worklist (C-FIND)
- Storage Commitment (N-ACTION)
- Query/Retrieve (C-FIND, C-MOVE)
- DICOM Web (WADO-RS)
- AE Title authentication

**Scaling:** 2-3 instances (stateful DICOM connections)

#### ris-ai-client (AI Service Integration)

**Technology:**
- Spring Boot 3.x
- WebClient (reactive HTTP client)
- Resilience4j (circuit breaker, retry)
- Redis for response caching

**Port:** 8083

**Responsibilities:**
- ACR Appropriateness API calls
- Worklist Triage API calls
- NLP Coding Engine API calls
- Voice-to-Text WebSocket client
- Circuit breaker management
- Fallback handling

**Scaling:** 3-6 instances (high throughput)

#### ris-notification-service (WebSocket Server)

**Technology:**
- Spring Boot 3.x
- Spring WebSocket with STOMP
- Redis Pub/Sub for coordination
- JWT authentication

**Port:** 4100

**Responsibilities:**
- WebSocket connection management
- STOMP message broker
- Event routing to subscribers
- RBAC-based subscription filtering
- Heartbeat/keep-alive

**Scaling:** 2-5 instances with Redis coordination

#### ris-fhir-api (FHIR R4 Interface)

**Technology:**
- Spring Boot 3.x
- HAPI FHIR Server
- OAuth 2.0 authentication

**Port:** 8081

**Responsibilities:**
- FHIR R4 resource mapping
- Patient, ServiceRequest, DiagnosticReport, ImagingStudy, Observation
- Search parameter handling
- OAuth 2.0 token validation

**Scaling:** 2-4 instances

#### ris-frontend (React UI)

**Technology:**
- React 18
- TypeScript
- Material-UI
- Redux for state management
- WebSocket client (STOMP)
- Axios for REST calls

**Deployment:**
- Static files served via CDN (CloudFront/Cloud CDN)
- SPA with client-side routing

**Features:**
- Order entry
- Scheduling
- Worklist management
- Report viewer
- Voice dictation
- Real-time notifications

### Data Tier

#### PostgreSQL (Primary Database)

**Version:** PostgreSQL 14+

**Configuration:**
- Multi-AZ deployment (primary + standby replica)
- Instance size: db.r5.2xlarge (8 vCPU, 64 GB RAM)
- Storage: 2 TB SSD (auto-scaling up to 10 TB)
- Connection pooling: HikariCP (max 50 connections per app instance)

**Databases:**
- `ris_production` - main application database
- `ris_audit` - audit logs (separate for security)

**Extensions:**
- pgAudit - audit logging
- pgcrypto - encryption functions
- pg_stat_statements - query performance monitoring

**Backup:**
- Automated daily snapshots (35-day retention)
- Point-in-time recovery (PITR) - RPO: 1 hour
- Weekly full backups to S3/Cloud Storage (7-year retention for PHI)

**Security:**
- TLS 1.3 for all connections
- Row-Level Security (RLS) for multi-tenancy
- Encryption at rest: AES-256
- Network isolation: Private subnet only

**High Availability:**
- Automatic failover to standby replica
- RTO: 2-3 minutes
- Synchronous replication within AZ

#### Redis (Cache and Pub/Sub)

**Version:** Redis 7.0+

**Deployment Mode:** Redis Cluster (3 master + 3 replica nodes)

**Configuration:**
- Instance size: cache.r5.large (2 vCPU, 13 GB RAM per node)
- Persistence: AOF (Append-Only File) with fsync every second
- Eviction policy: allkeys-lru

**Use Cases:**

1. **Application Caching:**
   - Session storage (Spring Session)
   - API response caching (FHIR queries, AI responses)
   - DICOM MWL query results (TTL: 5 minutes)
   - User permission caching

2. **Pub/Sub for WebSocket Coordination:**
   - Channels: `ws.events.*`
   - Multi-instance message broadcasting
   - Real-time event distribution

3. **Rate Limiting:**
   - Token bucket algorithm
   - Per-user, per-IP rate limits

**Backup:**
- Automated daily snapshots
- 7-day retention

**Security:**
- TLS encryption in transit
- AUTH password protection
- Private subnet only

#### RabbitMQ (Message Broker)

**Version:** RabbitMQ 3.12+

**Deployment Mode:** Cluster (3 nodes with mirrored queues)

**Configuration:**
- Instance size: 4 vCPU, 16 GB RAM per node
- Disk: 500 GB SSD per node
- Quorum queues for high availability

**Exchanges:**
- `hl7.inbound` (topic) - HL7 inbound messages
- `hl7.outbound` (topic) - HL7 outbound messages
- `hl7.dlq` (direct) - Dead Letter Queue

**Queues:**
- `hl7.inbound.orders` - ORM messages
- `hl7.inbound.adt` - ADT messages
- `hl7.outbound.reports` - ORU messages
- `hl7.dlq` - Failed messages

**Message Properties:**
- Delivery mode: 2 (persistent)
- TTL: 7 days
- Max length: 100,000 messages per queue
- Prefetch: 10 messages per consumer

**Monitoring:**
- Management UI (port 15672)
- Prometheus metrics export
- Alert when DLQ depth > 100 messages

**Security:**
- TLS 1.3 for all connections
- User authentication with strong passwords
- Virtual hosts for namespace isolation
- Private subnet only

**Backup:**
- Configuration backup daily
- Message persistence to disk

### External Integrations

#### EMR Systems
- Protocol: HL7 v2.x over MLLP with TLS 1.3
- Port: 2575 (inbound), 2576 (outbound)
- Message types: ORM, ADT, ORU, SIU, DFT, 270/271
- Connection: Direct network connection or VPN tunnel
- Authentication: TLS client certificates (optional)

#### PACS Systems
- Protocol: DICOM with TLS
- Ports: 11112 (MWL), 11113 (Storage Commitment)
- Operations: C-FIND, C-MOVE, N-ACTION, N-EVENT-REPORT
- AE Titles: Configured per PACS
- Authentication: Mutual TLS + AE Title whitelist

#### Imaging Modalities
- Protocol: DICOM MWL
- Port: 11112
- Operations: C-FIND (query worklist)
- AE Titles: Unique per modality (CT_SUITE_A, MRI_SUITE_A, etc.)
- Authentication: AE Title + IP whitelist

#### AI Services
- ACR Select Appropriateness: REST API over HTTPS
- Worklist Triage: REST API over HTTPS
- NLP Coding Engine: REST API over HTTPS
- Voice-to-Text: WebSocket over WSS
- Authentication: OAuth 2.0 client credentials
- Network: Public internet with TLS 1.3

#### Voice Service
- Protocol: WebSocket Secure (WSS)
- Audio streaming: PCM Linear16, 16 kHz
- Latency: <200ms
- Authentication: JWT in handshake

### Deployment Architecture

**Cloud Provider:** AWS / GCP / Azure (cloud-agnostic design)

**Regions:**
- Primary: us-east-1 (or equivalent)
- Disaster Recovery: us-west-2 (standby)

**Availability Zones:**
- Multi-AZ deployment for all services
- Minimum 2 AZs active at all times

**Container Orchestration:**
- Kubernetes (EKS/GKE/AKS)
- Helm charts for deployment
- Horizontal Pod Autoscaler (HPA)
- Cluster Autoscaler

**CI/CD Pipeline:**
- GitHub Actions / GitLab CI
- Docker container builds
- Automated testing (unit, integration, E2E)
- Blue-green deployments
- Canary releases for production

**Monitoring and Observability:**
- Metrics: Prometheus + Grafana
- Logging: ELK Stack (Elasticsearch, Logstash, Kibana) or Cloud Logging
- Tracing: Jaeger or OpenTelemetry
- APM: New Relic or Datadog
- Uptime monitoring: PagerDuty alerts

**Security Tools:**
- Secrets management: HashiCorp Vault or AWS Secrets Manager
- Certificate management: cert-manager (Kubernetes)
- Vulnerability scanning: Trivy, Snyk
- SIEM: Splunk or Cloud SIEM

---

## 3. Entity Models (for Class Diagram)

### All 11 Entity Models with Key Fields

#### 1. Organization

**Purpose:** Multi-tenancy root entity

**Key Fields:**
- organization_id: UUID (PK)
- organization_name: VARCHAR(255)
- organization_type: ENUM (IMAGING_CENTER, HOSPITAL, CLINIC, TELERADIOLOGY)
- npi: VARCHAR(10)
- address_line1, address_line2, city, state, zip_code: VARCHAR
- phone: VARCHAR(20)
- email: VARCHAR(255)
- active: BOOLEAN
- subscription_tier: ENUM (STARTER, PROFESSIONAL, ENTERPRISE)
- subscription_status: ENUM (TRIAL, ACTIVE, SUSPENDED, CANCELLED)
- max_users: INTEGER
- max_locations: INTEGER
- features_enabled: JSONB
- created_at, updated_at: TIMESTAMP
- created_by, updated_by: UUID (FK to User)
- deleted_at: TIMESTAMP (soft delete)

#### 2. Patient

**Purpose:** Patient demographics and PHI

**Key Fields:**
- patient_id: UUID (PK)
- organization_id: UUID (FK to Organization)
- mrn: VARCHAR(100) (unique within organization)
- first_name: VARCHAR(100)
- middle_name: VARCHAR(100)
- last_name: VARCHAR(100)
- date_of_birth: DATE
- sex: ENUM (M, F, U)
- phone: VARCHAR(20)
- email: VARCHAR(255)
- address_line1, address_line2, city, state, zip_code: VARCHAR
- ssn: VARCHAR(11) (encrypted)
- primary_insurance_id: UUID (FK to Insurance)
- secondary_insurance_id: UUID (FK to Insurance)
- created_at, updated_at: TIMESTAMP
- created_by, updated_by: UUID (FK to User)
- deleted_at: TIMESTAMP

#### 3. Order

**Purpose:** Radiology exam orders

**Key Fields:**
- order_id: UUID (PK)
- organization_id: UUID (FK to Organization)
- accession_number: VARCHAR(50) (unique globally)
- patient_id: UUID (FK to Patient)
- ordering_physician_id: UUID (FK to Provider)
- ordering_physician_npi: VARCHAR(10)
- exam_code: VARCHAR(50)
- exam_type: VARCHAR(255)
- clinical_indication: TEXT
- priority_level: ENUM (STAT, URGENT, ROUTINE)
- appropriateness_score: INTEGER (1-9)
- appropriateness_rationale: TEXT
- order_status: ENUM (PENDING, SCHEDULED, IN_PROGRESS, COMPLETED, CANCELLED)
- order_date: TIMESTAMP
- scheduled_date: TIMESTAMP
- hl7_orm_message: TEXT
- created_at, updated_at: TIMESTAMP
- created_by, updated_by: UUID (FK to User)
- deleted_at: TIMESTAMP

#### 4. ScheduledExam

**Purpose:** Scheduled imaging exams for DICOM MWL

**Key Fields:**
- scheduled_exam_id: UUID (PK)
- organization_id: UUID (FK to Organization)
- order_id: UUID (FK to Order)
- patient_id: UUID (FK to Patient)
- accession_number: VARCHAR(50)
- scheduled_datetime: TIMESTAMP
- scheduled_station_ae_title: VARCHAR(50) (modality AE title)
- modality_type: VARCHAR(10) (CT, MR, XR, US, etc.)
- exam_description: VARCHAR(255)
- room_id: UUID (FK to Room)
- technologist_id: UUID (FK to User)
- study_instance_uid: VARCHAR(255) (DICOM UID)
- exam_status: ENUM (SCHEDULED, IN_PROGRESS, COMPLETED, CANCELLED)
- scheduled_duration_minutes: INTEGER
- actual_start_time: TIMESTAMP
- actual_end_time: TIMESTAMP
- images_available: BOOLEAN
- created_at, updated_at: TIMESTAMP
- created_by, updated_by: UUID (FK to User)
- deleted_at: TIMESTAMP

#### 5. Report

**Purpose:** Radiology reports

**Key Fields:**
- report_id: UUID (PK)
- organization_id: UUID (FK to Organization)
- accession_number: VARCHAR(50)
- scheduled_exam_id: UUID (FK to ScheduledExam)
- patient_id: UUID (FK to Patient)
- radiologist_id: UUID (FK to User)
- report_status: ENUM (DRAFT, PRELIMINARY, FINAL, ADDENDUM, CORRECTED)
- report_text: TEXT
- impression: TEXT
- clinical_history: TEXT
- technique: TEXT
- findings: TEXT
- recommendations: TEXT
- dictated_at: TIMESTAMP
- transcribed_at: TIMESTAMP
- signed_at: TIMESTAMP
- ai_coding_confidence: DECIMAL(3,2)
- ai_coding_completed_at: TIMESTAMP
- hl7_oru_sent_at: TIMESTAMP
- created_at, updated_at: TIMESTAMP
- created_by, updated_by: UUID (FK to User)
- deleted_at: TIMESTAMP

#### 6. User

**Purpose:** System users (physicians, technologists, radiologists, staff)

**Key Fields:**
- user_id: UUID (PK)
- organization_id: UUID (FK to Organization)
- username: VARCHAR(100) (unique)
- email: VARCHAR(255) (unique)
- password_hash: VARCHAR(255)
- first_name: VARCHAR(100)
- last_name: VARCHAR(100)
- phone: VARCHAR(20)
- role: ENUM (PHYSICIAN, RADIOLOGIST, TECHNOLOGIST, FRONT_DESK, BILLING, ADMIN, SUPER_ADMIN)
- npi: VARCHAR(10) (for physicians)
- signature_image_url: VARCHAR(500)
- active: BOOLEAN
- last_login_at: TIMESTAMP
- password_expires_at: TIMESTAMP
- mfa_enabled: BOOLEAN
- mfa_secret: VARCHAR(255) (encrypted)
- created_at, updated_at: TIMESTAMP
- created_by, updated_by: UUID (FK to User)
- deleted_at: TIMESTAMP

#### 7. Provider

**Purpose:** Ordering physicians (external referring physicians)

**Key Fields:**
- provider_id: UUID (PK)
- organization_id: UUID (FK to Organization)
- npi: VARCHAR(10) (unique)
- first_name: VARCHAR(100)
- last_name: VARCHAR(100)
- specialty: VARCHAR(100)
- phone: VARCHAR(20)
- email: VARCHAR(255)
- fax: VARCHAR(20)
- address_line1, address_line2, city, state, zip_code: VARCHAR
- facility_name: VARCHAR(255)
- active: BOOLEAN
- created_at, updated_at: TIMESTAMP
- created_by, updated_by: UUID (FK to User)
- deleted_at: TIMESTAMP

#### 8. Insurance

**Purpose:** Insurance payer information

**Key Fields:**
- insurance_id: UUID (PK)
- organization_id: UUID (FK to Organization)
- payer_name: VARCHAR(255)
- payer_id: VARCHAR(50)
- plan_name: VARCHAR(255)
- plan_type: ENUM (HMO, PPO, EPO, POS, MEDICARE, MEDICAID, SELF_PAY)
- policy_number: VARCHAR(100) (encrypted)
- group_number: VARCHAR(100)
- subscriber_name: VARCHAR(255)
- subscriber_relationship: ENUM (SELF, SPOUSE, CHILD, OTHER)
- subscriber_dob: DATE
- authorization_required: BOOLEAN
- active: BOOLEAN
- created_at, updated_at: TIMESTAMP
- created_by, updated_by: UUID (FK to User)
- deleted_at: TIMESTAMP

#### 9. Billing

**Purpose:** Billing and charges

**Key Fields:**
- billing_id: UUID (PK)
- organization_id: UUID (FK to Organization)
- accession_number: VARCHAR(50)
- patient_id: UUID (FK to Patient)
- order_id: UUID (FK to Order)
- report_id: UUID (FK to Report)
- primary_insurance_id: UUID (FK to Insurance)
- secondary_insurance_id: UUID (FK to Insurance)
- billing_status: ENUM (PENDING, SUBMITTED, PAID, DENIED, APPEALED)
- total_charge: DECIMAL(10,2)
- insurance_paid: DECIMAL(10,2)
- patient_responsibility: DECIMAL(10,2)
- cpt_codes: JSONB (array of CPT codes with charges)
- icd10_codes: JSONB (array of ICD-10 codes)
- ai_coding_confidence: DECIMAL(3,2)
- claim_submitted_at: TIMESTAMP
- payment_received_at: TIMESTAMP
- created_at, updated_at: TIMESTAMP
- created_by, updated_by: UUID (FK to User)
- deleted_at: TIMESTAMP

#### 10. Room

**Purpose:** Imaging rooms/suites

**Key Fields:**
- room_id: UUID (PK)
- organization_id: UUID (FK to Organization)
- room_name: VARCHAR(100)
- room_number: VARCHAR(50)
- modality_type: VARCHAR(10) (CT, MR, XR, US, etc.)
- ae_title: VARCHAR(50) (DICOM AE Title)
- ip_address: VARCHAR(50)
- active: BOOLEAN
- maintenance_mode: BOOLEAN
- location_description: VARCHAR(255)
- created_at, updated_at: TIMESTAMP
- created_by, updated_by: UUID (FK to User)
- deleted_at: TIMESTAMP

#### 11. AuditLog

**Purpose:** HIPAA audit trail

**Key Fields:**
- audit_id: UUID (PK)
- organization_id: UUID (FK to Organization)
- event_type: ENUM (PHI_ACCESS, PHI_CREATE, PHI_UPDATE, PHI_DELETE, PHI_EXPORT, LOGIN, LOGOUT, FAILED_AUTH, CONFIG_CHANGE, EMERGENCY_ACCESS)
- user_id: UUID (FK to User)
- patient_id: UUID (FK to Patient)
- resource_type: VARCHAR(50)
- resource_id: UUID
- action: ENUM (READ, CREATE, UPDATE, DELETE, PRINT, EMAIL, EXPORT)
- phi_fields_accessed: JSONB
- before_value: TEXT
- after_value: TEXT
- ip_address: VARCHAR(50)
- user_agent: VARCHAR(500)
- session_id: VARCHAR(255)
- request_id: VARCHAR(255)
- event_timestamp: TIMESTAMP
- created_at: TIMESTAMP

### Entity Relationships

**Notation for Class Diagram:**
- Use `--` for associations
- Use `*` and `1` for cardinality
- Use `<|--` for inheritance (if any)
- Use composition/aggregation as needed

#### Primary Relationships

1. **Organization → Patient**
   - Organization "1" -- "*" Patient : contains
   - FK: Patient.organization_id → Organization.organization_id

2. **Organization → User**
   - Organization "1" -- "*" User : employs
   - FK: User.organization_id → Organization.organization_id

3. **Organization → Provider**
   - Organization "1" -- "*" Provider : has referring physicians
   - FK: Provider.organization_id → Organization.organization_id

4. **Organization → Order**
   - Organization "1" -- "*" Order : manages
   - FK: Order.organization_id → Organization.organization_id

5. **Organization → ScheduledExam**
   - Organization "1" -- "*" ScheduledExam : schedules
   - FK: ScheduledExam.organization_id → Organization.organization_id

6. **Organization → Report**
   - Organization "1" -- "*" Report : produces
   - FK: Report.organization_id → Organization.organization_id

7. **Organization → Room**
   - Organization "1" -- "*" Room : operates
   - FK: Room.organization_id → Organization.organization_id

8. **Organization → Insurance**
   - Organization "1" -- "*" Insurance : accepts
   - FK: Insurance.organization_id → Organization.organization_id

9. **Organization → Billing**
   - Organization "1" -- "*" Billing : bills
   - FK: Billing.organization_id → Organization.organization_id

10. **Organization → AuditLog**
    - Organization "1" -- "*" AuditLog : audits
    - FK: AuditLog.organization_id → Organization.organization_id

11. **Patient → Order**
    - Patient "1" -- "*" Order : has orders
    - FK: Order.patient_id → Patient.patient_id

12. **Patient → ScheduledExam**
    - Patient "1" -- "*" ScheduledExam : scheduled for
    - FK: ScheduledExam.patient_id → Patient.patient_id

13. **Patient → Report**
    - Patient "1" -- "*" Report : has reports
    - FK: Report.patient_id → Patient.patient_id

14. **Patient → Billing**
    - Patient "1" -- "*" Billing : billed
    - FK: Billing.patient_id → Patient.patient_id

15. **Patient → Insurance (Primary)**
    - Patient "*" -- "1" Insurance : has primary insurance
    - FK: Patient.primary_insurance_id → Insurance.insurance_id

16. **Patient → Insurance (Secondary)**
    - Patient "*" -- "0..1" Insurance : has secondary insurance
    - FK: Patient.secondary_insurance_id → Insurance.insurance_id

17. **Patient → AuditLog**
    - Patient "1" -- "*" AuditLog : accessed via
    - FK: AuditLog.patient_id → Patient.patient_id

18. **Provider → Order**
    - Provider "1" -- "*" Order : orders
    - FK: Order.ordering_physician_id → Provider.provider_id

19. **Order → ScheduledExam**
    - Order "1" -- "1" ScheduledExam : scheduled as
    - FK: ScheduledExam.order_id → Order.order_id

20. **Order → Billing**
    - Order "1" -- "1" Billing : billed as
    - FK: Billing.order_id → Order.order_id

21. **ScheduledExam → Report**
    - ScheduledExam "1" -- "1..*" Report : documented by
    - FK: Report.scheduled_exam_id → ScheduledExam.scheduled_exam_id

22. **ScheduledExam → Room**
    - ScheduledExam "*" -- "1" Room : performed in
    - FK: ScheduledExam.room_id → Room.room_id

23. **ScheduledExam → User (Technologist)**
    - ScheduledExam "*" -- "1" User : performed by
    - FK: ScheduledExam.technologist_id → User.user_id

24. **Report → User (Radiologist)**
    - Report "*" -- "1" User : interpreted by
    - FK: Report.radiologist_id → User.user_id

25. **Report → Billing**
    - Report "1" -- "1" Billing : coded for
    - FK: Billing.report_id → Report.report_id

26. **Billing → Insurance (Primary)**
    - Billing "*" -- "1" Insurance : primary payer
    - FK: Billing.primary_insurance_id → Insurance.insurance_id

27. **Billing → Insurance (Secondary)**
    - Billing "*" -- "0..1" Insurance : secondary payer
    - FK: Billing.secondary_insurance_id → Insurance.insurance_id

28. **User → AuditLog**
    - User "1" -- "*" AuditLog : performs actions
    - FK: AuditLog.user_id → User.user_id

29. **User (created_by) → Multiple Entities**
    - User "1" -- "*" Organization : created
    - User "1" -- "*" Patient : created
    - User "1" -- "*" Order : created
    - User "1" -- "*" ScheduledExam : created
    - User "1" -- "*" Report : created
    - (All audit fields: created_by, updated_by)

### Class Diagram Notes

**Multi-Tenancy:**
- All entities (except Organization) have organization_id for tenant isolation
- Row-Level Security (RLS) enforced at database level

**Audit Trail:**
- All entities have: created_at, updated_at, created_by, updated_by, deleted_at
- Soft delete pattern (deleted_at IS NULL = active record)

**Enums:**
- Use enumerations for constrained value sets
- Examples: sex_enum, order_status_enum, priority_level_enum, role_enum

**Encryption:**
- PHI fields encrypted: ssn, tax_id, policy_number
- Encryption: AES-256 with database-level or application-level encryption

**DICOM Integration:**
- ScheduledExam.study_instance_uid maps to DICOM Study Instance UID
- ScheduledExam.scheduled_station_ae_title maps to DICOM Scheduled Station AE Title
- Room.ae_title is the modality AE Title for DICOM communication

**HL7 Integration:**
- Order.hl7_orm_message stores original HL7 ORM^O01 message
- Report.hl7_oru_sent_at tracks when ORU^R01 was sent to EMR

**Indexes:**
- Primary keys on all ID fields
- Foreign key indexes for join performance
- Composite indexes for worklist queries (organization_id + status + date)
- Soft delete filters (WHERE deleted_at IS NULL)

**Constraints:**
- Unique constraints: MRN within organization, accession_number globally
- Check constraints: Date validations, format validations (email, NPI)
- Foreign key constraints with appropriate ON DELETE actions

---

## Verification Checklist

### Integration Flows Extraction
✅ All actors identified: EMR, RIS Frontend, RIS Backend services, PACS, Imaging Modality, AI Services, RabbitMQ, PostgreSQL, Redis

✅ HL7 message types extracted:
- Inbound: ORM^O01, ADT^A04, ADT^A08, ADT^A40, 270
- Outbound: ORU^R01, SIU^S12, DFT^P03, 271

✅ DICOM operations extracted:
- Modality Worklist (C-FIND)
- Storage Commitment (N-ACTION, N-EVENT-REPORT)
- Query/Retrieve (C-FIND, C-MOVE)
- DICOM Web (WADO-RS)

✅ FHIR endpoints extracted:
- Patient, ServiceRequest, DiagnosticReport, ImagingStudy, Observation
- OAuth 2.0 authentication
- Search parameters

✅ WebSocket notification flows extracted:
- Subscription topics
- Event types
- Redis Pub/Sub coordination
- STOMP protocol

✅ AI service integrations extracted:
- ACR Select Appropriateness API
- Worklist Triage Priority Scoring API
- NLP Coding Engine API
- Voice-to-Text Service

✅ Integration patterns documented:
- Asynchronous processing with RabbitMQ
- Circuit breaker with Resilience4j
- Retry with exponential backoff
- Pub/Sub pattern
- Message archival

### Cloud Architecture Extraction
✅ Load balancer details: Application Load Balancer, TLS 1.3, health checks, routing rules, WAF

✅ Application tier Spring Boot modules:
- ris-core-api
- ris-hl7-adapter
- ris-dicom-service
- ris-ai-client
- ris-notification-service
- ris-fhir-api
- ris-frontend (React)

✅ Data tier components:
- PostgreSQL: Multi-AZ, backup strategy, encryption, RLS
- Redis: Cluster mode, caching, Pub/Sub, rate limiting
- RabbitMQ: Cluster, exchanges, queues, DLQ

✅ External integrations: EMR, PACS, Modalities, AI Services, Voice Service

✅ Network topology: Public internet, private subnets, VPC peering

✅ Deployment architecture: Kubernetes, multi-AZ, CI/CD, monitoring

### Entity Models Extraction
✅ All 11 entities identified with key fields:
1. Organization
2. Patient
3. Order
4. ScheduledExam
5. Report
6. User
7. Provider
8. Insurance
9. Billing
10. Room
11. AuditLog

✅ All entity relationships documented with cardinality

✅ Foreign key relationships identified (29+ relationships)

✅ Multi-tenancy architecture (organization_id)

✅ Audit trail fields (created_at, updated_at, created_by, updated_by, deleted_at)

✅ DICOM integration fields (study_instance_uid, ae_title)

✅ HL7 integration fields (hl7_orm_message, hl7_oru_sent_at)

✅ Enumerations identified (organization_type, sex, order_status, priority_level, role, etc.)

✅ Encryption fields noted (ssn, tax_id, policy_number)

---

## Summary

This extraction document provides comprehensive information from the three research documents for creating Mermaid diagrams:

1. **Integration Flows (Interaction Diagram)**: Complete workflows for HL7, DICOM, FHIR, AI services, and WebSocket notifications with all actors, message types, and integration patterns.

2. **Cloud Architecture Components (Cloud Architecture Diagram)**: Full deployment architecture including load balancer, 7 Spring Boot microservices, data tier (PostgreSQL, Redis, RabbitMQ), external integrations, and network topology.

3. **Entity Models (Class Diagram)**: All 11 entity models with key fields, 29+ relationships with proper cardinality, multi-tenancy architecture, audit trails, and DICOM/HL7 integration points.

All critical information has been extracted and organized for diagram creation.
