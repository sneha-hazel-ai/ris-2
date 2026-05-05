# API Specification: Enterprise Radiology Information System (RIS)

**Version:** 1.0  
**Date:** April 30, 2026  
**Author:** Bob (System Architect)

---

## Table of Contents

1. [Overview](#1-overview)
2. [Authentication & Authorization](#2-authentication--authorization)
3. [API Endpoints by Service](#3-api-endpoints-by-service)
   - 3.1 [Order Service API (Port 5001)](#31-order-service-api-port-5001)
   - 3.2 [Scheduling Service API (Port 5003)](#32-scheduling-service-api-port-5003)
   - 3.3 [Patient Service API (Port 5002)](#33-patient-service-api-port-5002)
   - 3.4 [Exam Service API (Port 5004)](#34-exam-service-api-port-5004)
   - 3.5 [Reporting Service API (Port 5005)](#35-reporting-service-api-port-5005)
   - 3.6 [Billing Service API (Port 5006)](#36-billing-service-api-port-5006)
   - 3.7 [Auth Service API (Port 5010)](#37-auth-service-api-port-5010)
4. [HL7 v2.x Message Specifications](#4-hl7-v2x-message-specifications)
5. [DICOM Integration Specifications](#5-dicom-integration-specifications)
6. [AI Agent Endpoints](#6-ai-agent-endpoints)
7. [Error Codes & HTTP Status Conventions](#7-error-codes--http-status-conventions)
8. [Environment Variables](#8-environment-variables)
9. [Rate Limiting](#9-rate-limiting)
10. [HIPAA Compliance & Security](#10-hipaa-compliance--security)

---

## 1. Overview

### System Description

The Enterprise Radiology Information System (RIS) is a comprehensive, cloud-native platform designed to manage the complete radiology workflow from order placement through final report delivery. Built on a microservices architecture, the system provides:

- **Order Management**: Imaging order creation with AI-powered appropriateness checking
- **Scheduling**: Intelligent appointment scheduling with insurance eligibility verification
- **Patient Management**: Centralized patient demographics and insurance information
- **Exam Workflow**: Digital exam documentation and DICOM image management
- **Reporting**: Dictation, transcription, and report signing with radiologist worklists
- **Billing**: Automated charge capture, CPT/ICD-10 coding with AI assistance
- **Authentication**: Role-based access control with MFA for privileged users
- **AI Services**: Clinical decision support for appropriateness, triage, and coding

### Base URLs

| Environment | Base URL | Description |
|-------------|----------|-------------|
| **Development** | `http://localhost:XXXX/api/v1` | Local development (XXXX = service port) |
| **Staging** | `https://staging-api.example.com/api/v1` | Staging environment for testing |
| **Production** | `https://api.example.com/api/v1` | Production environment |

### API Versioning Strategy

All API endpoints are versioned using URI path versioning:

- **Current Version**: `/api/v1/`
- **Version Format**: `/api/v{major}/`
- **Breaking Changes**: Require new major version
- **Backward Compatibility**: Maintained within major versions
- **Deprecation Policy**: 6-month notice before removal

### Service Architecture Summary

The system consists of 7 core services and 3 AI services:

**Core Services:**

| Service | Port | Responsibility | Database |
|---------|------|----------------|----------|
| **Order Service** | 5001 | Order creation and management | PostgreSQL |
| **Patient Service** | 5002 | Patient demographics and insurance | PostgreSQL |
| **Scheduling Service** | 5003 | Appointment scheduling and check-in | PostgreSQL |
| **Exam Service** | 5004 | Exam documentation and DICOM integration | PostgreSQL |
| **Reporting Service** | 5005 | Report creation, transcription, and signing | PostgreSQL |
| **Billing Service** | 5006 | Charge capture and coding | PostgreSQL |
| **Auth Service** | 5010 | Authentication and user management | PostgreSQL + Redis |

**AI Services:**

| Service | Port | Responsibility | Model Type |
|---------|------|----------------|------------|
| **Appropriateness AI** | 5000 | Clinical decision support for exam appropriateness | Fine-tuned BERT |
| **Triage AI** | 5001 | Priority scoring for exam scheduling | Random Forest + NLP |
| **NLP Coding AI** | 5002 | Automated CPT/ICD-10 code extraction | BioBERT |

### Technology Stack

**Backend:**
- **Framework**: FastAPI (Python 3.11+)
- **API Documentation**: OpenAPI 3.0 (Swagger UI)
- **Async Runtime**: Uvicorn with asyncio

**Data Storage:**
- **Primary Database**: PostgreSQL 15+ (with PostGIS for geospatial)
- **Cache Layer**: Redis 7+ (sessions, rate limiting, pub/sub)
- **DICOM Storage**: Orthanc PACS
- **Document Storage**: AWS S3 (reports, consent forms)

**Integration:**
- **HL7 v2.x Broker**: Mirth Connect 4.x
- **DICOM Server**: Orthanc 1.11+
- **Message Queue**: RabbitMQ 3.11+

**Security:**
- **Authentication**: JWT (RS256 asymmetric signing)
- **Encryption**: Fernet AES-256 for PHI fields
- **TLS**: 1.3 for all communications
- **MFA**: TOTP (Time-based One-Time Password)

**AI/ML:**
- **Framework**: PyTorch, Transformers (HuggingFace)
- **Models**: BERT, BioBERT, Random Forest
- **Serving**: FastAPI with model caching

---

## 2. Authentication & Authorization

### JWT Bearer Token Authentication

All API endpoints (except `/auth/login`) require JWT Bearer token authentication using RS256 asymmetric signing.

**Authorization Header Format:**
```
Authorization: Bearer {jwt_token}
```

**Token Structure:**
```json
{
  "header": {
    "alg": "RS256",
    "typ": "JWT"
  },
  "payload": {
    "user_id": "uuid",
    "email": "user@example.com",
    "role": "RADIOLOGIST",
    "permissions": ["orders:read", "reports:write"],
    "session_id": "uuid",
    "iat": 1714492800,
    "exp": 1714496400
  }
}
```

### Token Lifecycle

| Token Type | Lifetime | Storage | Purpose |
|------------|----------|---------|---------|
| **Access Token** | 60 minutes | Memory/localStorage | API authentication |
| **Refresh Token** | 7 days | HttpOnly cookie | Token renewal |
| **MFA Token** | 5 minutes | Memory only | MFA verification |

**Token Refresh Flow:**
1. Client detects access token expiration (exp claim or 401 response)
2. Client sends refresh token to `POST /auth/refresh`
3. Server validates refresh token and session in Redis
4. Server issues new access token (and optionally new refresh token)
5. Client updates stored access token

### Role-Based Access Control (RBAC)

The system implements 7 roles with hierarchical permissions:

| Role | Description | Key Permissions | MFA Required |
|------|-------------|-----------------|--------------|
| **REFERRING_PHYSICIAN** | External ordering physician | `orders:create`, `orders:read`, `patients:read` | No |
| **FRONT_DESK_ADMIN** | Front desk staff | `patients:write`, `appointments:write`, `insurance:verify` | No |
| **TECHNOLOGIST** | Imaging technologist | `exams:write`, `dicom:access`, `appointments:checkin` | No |
| **RADIOLOGIST** | Reading radiologist | `reports:write`, `reports:sign`, `exams:read`, `dicom:access` | Yes |
| **BILLING_SPECIALIST** | Billing and coding staff | `billing:write`, `coding:access`, `analytics:read` | No |
| **PRACTICE_MANAGER** | Clinic manager | All permissions except system admin | Yes |
| **SYSTEM_ADMINISTRATOR** | IT administrator | All permissions including user management | Yes |

### MFA Requirements

Multi-Factor Authentication (MFA) is required for privileged roles:

- **RADIOLOGIST**: Required (report signing is legally binding)
- **PRACTICE_MANAGER**: Required (access to financial and administrative data)
- **SYSTEM_ADMINISTRATOR**: Required (system-wide access)

**MFA Methods Supported:**
1. **TOTP (Time-based One-Time Password)**: Google Authenticator, Authy
2. **SMS**: Fallback method (less secure)
3. **Email**: Fallback method (less secure)

**MFA Flow:**
1. User submits credentials to `POST /auth/login`
2. Server validates credentials and returns `mfa_required: true`
3. User submits MFA code to `POST /auth/mfa/verify`
4. Server validates code and issues access/refresh tokens

### Session Management

Sessions are managed using Redis for real-time validation:

**Session Data (Redis):**
```json
{
  "session_id": "uuid",
  "user_id": "uuid",
  "role": "RADIOLOGIST",
  "login_time": "2026-04-30T14:00:00Z",
  "last_activity": "2026-04-30T14:45:00Z",
  "ip_address": "192.168.1.100",
  "user_agent": "Mozilla/5.0...",
  "mfa_verified": true
}
```

**Session Timeout:**
- **Standard Users**: 30 minutes of inactivity
- **Privileged Users**: 15 minutes of inactivity
- **Absolute Timeout**: 12 hours (re-authentication required)

### Security Best Practices

1. **Token Storage**:
   - Store access tokens in memory or sessionStorage (never localStorage for PHI systems)
   - Store refresh tokens in HttpOnly cookies

2. **Token Validation**:
   - Verify signature using public key
   - Check expiration (exp claim)
   - Validate session exists in Redis
   - Check user account is active

3. **Permissions**:
   - Validate both role and specific permissions
   - Use principle of least privilege
   - Audit all PHI access

4. **Logout**:
   - Invalidate session in Redis
   - Clear all client-side tokens
   - Revoke refresh token

---

## 3. API Endpoints by Service

This section provides comprehensive documentation for all 43 API endpoints across 7 core services.

---

### 3.1 Order Service API (Port 5001)

**Base URL:** `http://order-service:5001/api/v1`

**Authentication:** All endpoints require JWT Bearer token in Authorization header.

**Database Schema Reference:**
```sql
CREATE TABLE orders (
    order_id UUID PRIMARY KEY,
    accession_number VARCHAR(50) UNIQUE NOT NULL,
    patient_id UUID REFERENCES patients(patient_id),
    ordering_physician_id UUID REFERENCES users(user_id),
    exam_type VARCHAR(100) NOT NULL,
    clinical_indication TEXT NOT NULL,
    appropriateness_score INTEGER,
    appropriateness_rationale TEXT,
    override_justification TEXT,
    status VARCHAR(50) DEFAULT 'PENDING',
    priority VARCHAR(10) DEFAULT 'ROUTINE',
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);
```

---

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

### 3.2 Scheduling Service API (Port 5003)

**Base URL:** `http://scheduling-service:5003/api/v1`

**Authentication:** All endpoints require JWT Bearer token in Authorization header.

**Database Schema Reference:**
```sql
CREATE TABLE appointments (
    appointment_id UUID PRIMARY KEY,
    order_id UUID REFERENCES orders(order_id),
    patient_id UUID REFERENCES patients(patient_id),
    scheduled_datetime TIMESTAMP NOT NULL,
    modality VARCHAR(50) NOT NULL,
    room VARCHAR(50),
    assigned_technologist_id UUID REFERENCES users(user_id),
    status VARCHAR(50) DEFAULT 'SCHEDULED',
    check_in_time TIMESTAMP,
    eligibility_verified BOOLEAN DEFAULT FALSE,
    copay_amount DECIMAL(10,2),
    created_at TIMESTAMP DEFAULT NOW()
);
```

---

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

### 3.3 Patient Service API (Port 5002)

Base URL: `http://patient-service:5002/api/v1`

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

### 3.4 Exam Service API (Port 5004)

Base URL: `http://exam-service:5004/api/v1`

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

### 3.5 Reporting Service API (Port 5005)

Base URL: `http://reporting-service:5005/api/v1`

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

### 3.7 WebSocket Worklist Updates

**Endpoint:** `ws://reporting-service:5005/ws/worklist`

**Description:** Real-time WebSocket connection for worklist updates including new exams, status changes, and priority changes.

**Authentication:** JWT Bearer Token via query parameter

**Connection URL:**
```
ws://reporting-service:5005/ws/worklist?token={jwt_token}
```

**Connection Protocol:**

1. **Client Connection:**
   - Client opens WebSocket connection with JWT token in query parameter
   - Server validates JWT token
   - Server subscribes client to worklist updates
   - Server sends initial connection acknowledgment

2. **Message Flow:**
   - Server pushes updates when worklist changes occur
   - Client sends heartbeat every 30 seconds
   - Server responds with pong
   - Client can send filter preferences

3. **Disconnection:**
   - Client closes connection
   - Server removes subscription
   - Automatic reconnection on connection loss

**Connection Handshake:**

**Client → Server:**
```json
{
  "type": "connect",
  "client_id": "client_abc123",
  "filters": {
    "radiologist_id": "880e8400-e29b-41d4-a716-446655440700",
    "modality": ["MRI", "CT"],
    "priority": ["P5", "P4", "P3"]
  }
}
```

**Server → Client:**
```json
{
  "type": "connected",
  "connection_id": "conn_xyz789",
  "timestamp": "2026-04-30T16:00:00Z",
  "message": "Connected to worklist updates"
}
```

**Message Types:**

#### 1. NEW_EXAM - New exam added to worklist

**Server → Client:**
```json
{
  "type": "NEW_EXAM",
  "event_id": "evt_abc123",
  "timestamp": "2026-04-30T16:00:00Z",
  "data": {
    "worklist_id": "950e8400-e29b-41d4-a716-446655440600",
    "exam_id": "750e8400-e29b-41d4-a716-446655440300",
    "accession_number": "ACC-2026-005432",
    "patient": {
      "patient_id": "550e8400-e29b-41d4-a716-446655440001",
      "mrn": "MRN-2026-001234",
      "patient_name": "Doe, John",
      "age": 46,
      "gender": "M",
      "is_vip": false
    },
    "exam_type": "MRI Brain without contrast",
    "modality": "MRI",
    "priority": "P5",
    "priority_label": "Critical",
    "priority_badge": "🔴",
    "ai_triage_reason": "Intracranial hemorrhage detected on image analysis (confidence: 0.89)",
    "clinical_indication": "Severe headache with nausea",
    "ordering_physician": "Dr. Smith, Robert",
    "created_at": "2026-04-30T16:00:00Z",
    "viewer_url": "http://orthanc:8042/osimis-viewer/app/index.html?study=1.2.840.113619.2.55.3.12345.20260430.150000.1"
  }
}
```

#### 2. STATUS_UPDATE - Worklist item status changed

**Server → Client:**
```json
{
  "type": "STATUS_UPDATE",
  "event_id": "evt_def456",
  "timestamp": "2026-04-30T16:15:00Z",
  "data": {
    "worklist_id": "950e8400-e29b-41d4-a716-446655440610",
    "exam_id": "750e8400-e29b-41d4-a716-446655440310",
    "accession_number": "ACC-2026-005440",
    "previous_status": "PENDING",
    "new_status": "IN_PROGRESS",
    "assigned_to": {
      "user_id": "880e8400-e29b-41d4-a716-446655440700",
      "name": "Dr. Anderson, Sarah",
      "role": "RADIOLOGIST"
    },
    "assigned_at": "2026-04-30T16:15:00Z"
  }
}
```

#### 3. PRIORITY_CHANGE - Exam priority changed (manual override or AI re-evaluation)

**Server → Client:**
```json
{
  "type": "PRIORITY_CHANGE",
  "event_id": "evt_ghi789",
  "timestamp": "2026-04-30T16:20:00Z",
  "data": {
    "worklist_id": "950e8400-e29b-41d4-a716-446655440620",
    "exam_id": "750e8400-e29b-41d4-a716-446655440320",
    "accession_number": "ACC-2026-005425",
    "previous_priority": "P3",
    "new_priority": "P4",
    "priority_label": "Urgent",
    "priority_badge": "🟠",
    "reason": "Clinical indication updated - acute symptoms reported",
    "changed_by": {
      "user_id": "980e8400-e29b-41d4-a716-446655440800",
      "name": "Dr. Martinez, Carlos",
      "role": "PRACTICE_MANAGER"
    },
    "changed_at": "2026-04-30T16:20:00Z"
  }
}
```

#### 4. EXAM_COMPLETED - Exam reporting completed

**Server → Client:**
```json
{
  "type": "EXAM_COMPLETED",
  "event_id": "evt_jkl012",
  "timestamp": "2026-04-30T17:00:00Z",
  "data": {
    "worklist_id": "950e8400-e29b-41d4-a716-446655440630",
    "exam_id": "750e8400-e29b-41d4-a716-446655440330",
    "accession_number": "ACC-2026-005415",
    "report_id": "A50e8400-e29b-41d4-a716-446655440920",
    "status": "COMPLETED",
    "completed_by": {
      "user_id": "880e8400-e29b-41d4-a716-446655440700",
      "name": "Dr. Anderson, Sarah",
      "role": "RADIOLOGIST"
    },
    "report_signed_at": "2026-04-30T17:00:00Z",
    "completed_at": "2026-04-30T17:00:00Z"
  }
}
```

#### 5. HEARTBEAT - Keepalive ping/pong

**Client → Server (every 30 seconds):**
```json
{
  "type": "ping",
  "timestamp": "2026-04-30T16:30:00Z"
}
```

**Server → Client:**
```json
{
  "type": "pong",
  "timestamp": "2026-04-30T16:30:00Z",
  "connection_status": "active"
}
```

#### 6. FILTER_UPDATE - Client updates filter preferences

**Client → Server:**
```json
{
  "type": "filter_update",
  "filters": {
    "modality": ["MRI"],
    "priority": ["P5", "P4"]
  }
}
```

**Server → Client:**
```json
{
  "type": "filter_updated",
  "filters": {
    "modality": ["MRI"],
    "priority": ["P5", "P4"]
  },
  "timestamp": "2026-04-30T16:35:00Z",
  "message": "Filters updated successfully"
}
```

**Error Messages:**

**Authentication Error:**
```json
{
  "type": "error",
  "error_code": "AUTHENTICATION_FAILED",
  "message": "Invalid or expired JWT token",
  "timestamp": "2026-04-30T16:00:00Z"
}
```

**Connection Limit Exceeded:**
```json
{
  "type": "error",
  "error_code": "CONNECTION_LIMIT_EXCEEDED",
  "message": "Maximum concurrent connections (5) exceeded for this user",
  "timestamp": "2026-04-30T16:00:00Z"
}
```

**Business Rules:**
- Maximum 5 concurrent WebSocket connections per user
- Automatic reconnection with exponential backoff (1s, 2s, 4s, 8s, 16s max)
- Messages queued if client temporarily disconnected (up to 100 messages, 5 minutes)
- Heartbeat timeout: 60 seconds (connection closed if no heartbeat)
- Filter updates applied immediately to future messages
- Critical priority (P5) messages always delivered regardless of filters

---

---

### 3.6 Billing Service API (Port 5006)

**Base URL:** `http://billing-service:5006`  
**Authentication:** JWT Bearer token (required for all endpoints)  
**Content-Type:** `application/json`

### Database Schema Reference

#### Invoices Table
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
```

#### Invoice Line Items Table
```sql
CREATE TABLE invoice_line_items (
    line_item_id UUID PRIMARY KEY,
    invoice_id UUID REFERENCES invoices(invoice_id),
    cpt_code VARCHAR(10) NOT NULL,
    description VARCHAR(255),
    units INTEGER DEFAULT 1,
    charge_amount DECIMAL(10,2),
    created_at TIMESTAMP DEFAULT NOW()
);
```

#### CPT Codes Reference Table
```sql
CREATE TABLE cpt_codes (
    cpt_code VARCHAR(10) PRIMARY KEY,
    description TEXT NOT NULL,
    relative_value_unit DECIMAL(10,2),
    facility_price DECIMAL(10,2),
    non_facility_price DECIMAL(10,2),
    category VARCHAR(100),
    is_active BOOLEAN DEFAULT TRUE
);
```

#### ICD-10 Codes Reference Table
```sql
CREATE TABLE icd10_codes (
    icd10_code VARCHAR(10) PRIMARY KEY,
    description TEXT NOT NULL,
    category VARCHAR(100),
    is_active BOOLEAN DEFAULT TRUE
);
```

---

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

### 3.7 Auth Service API (Port 5010)

**Base URL:** `http://auth-service:5010`  
**Content-Type:** `application/json`

### Database Schema Reference

#### Users Table
```sql
CREATE TABLE users (
    user_id UUID PRIMARY KEY,
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,  -- bcrypt
    first_name VARCHAR(100) NOT NULL,
    last_name VARCHAR(100) NOT NULL,
    role VARCHAR(50) NOT NULL,  -- 7 RBAC roles
    phone VARCHAR(20),
    license_number VARCHAR(50),  -- For physicians/radiologists
    npi_number VARCHAR(10),      -- National Provider Identifier
    mfa_enabled BOOLEAN DEFAULT FALSE,
    mfa_secret_encrypted TEXT,   -- TOTP secret (Fernet encrypted)
    is_active BOOLEAN DEFAULT TRUE,
    last_login TIMESTAMP,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);
```

#### Sessions Table (Redis)
```python
# Redis key: session:{user_id}:{session_id}
{
  "user_id": "UUID",
  "session_id": "UUID",
  "created_at": timestamp,
  "last_activity": timestamp,
  "ip_address": "string",
  "user_agent": "string",
  "expires_at": timestamp
}
```

#### Token Blacklist (Redis)
```python
# Redis key: blacklist:{jti}
# TTL: Token expiration time
{
  "jti": "JWT ID",
  "user_id": "UUID",
  "revoked_at": timestamp,
  "reason": "string"
}
```

---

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

## 3. Appendix

### 3.1 RBAC Roles & Permissions

**7 RBAC Roles:**

1. **REFERRING_PHYSICIAN** - External ordering physician
2. **FRONT_DESK_ADMIN** - Appointment scheduling, check-in
3. **TECHNOLOGIST** - Exam performance
4. **RADIOLOGIST** - Report creation and signing (MFA Required)
5. **BILLING_SPECIALIST** - Invoice management
6. **PRACTICE_MANAGER** - Operational oversight (MFA Required)
7. **SYSTEM_ADMINISTRATOR** - Full system access (MFA Required)

**Permission Matrix (60+ Permissions):**

```python
ROLE_PERMISSIONS = {
    "REFERRING_PHYSICIAN": [
        "patients:read",
        "orders:read",
        "orders:create"
    ],
    "FRONT_DESK_ADMIN": [
        "patients:read",
        "patients:create",
        "patients:update",
        "orders:read",
        "appointments:read",
        "appointments:create",
        "appointments:update",
        "appointments:checkin"
    ],
    "TECHNOLOGIST": [
        "patients:read",
        "appointments:read",
        "exams:read",
        "exams:perform",
        "exams:document"
    ],
    "RADIOLOGIST": [
        "patients:read",
        "orders:read",
        "exams:read",
        "reports:read",
        "reports:create",
        "reports:update",
        "reports:sign",
        "reports:amend"
    ],
    "BILLING_SPECIALIST": [
        "patients:read",
        "reports:read",
        "invoices:read",
        "invoices:create",
        "invoices:update",
        "invoices:approve"
    ],
    "PRACTICE_MANAGER": [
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
    "SYSTEM_ADMINISTRATOR": [
        "*"  # Full access to all resources
    ]
}
```

**Permission Format:** `resource:action`

**Resource Types:**
- patients
- orders
- appointments
- exams
- reports
- invoices
- users
- config
- audit

**Action Types:**
- read
- create
- update
- delete
- sign (reports only)
- amend (reports only)
- perform (exams only)
- document (exams only)
- checkin (appointments only)
- approve (invoices only)

---

### 3.2 Error Response Codes

**Standard HTTP Status Codes:**

| Code | Name | Description | When to Use |
|------|------|-------------|-------------|
| **200** | OK | Success | Successful GET, PUT, or other read/update operations |
| **201** | Created | Resource created | Successful POST creating new resource |
| **400** | Bad Request | Invalid request data | Validation errors, malformed JSON, invalid parameters |
| **401** | Unauthorized | Authentication failed | Missing/invalid/expired JWT token, invalid credentials |
| **403** | Forbidden | Authorization failed | Valid authentication but insufficient permissions |
| **404** | Not Found | Resource not found | Requested resource does not exist |
| **429** | Too Many Requests | Rate limit exceeded | Too many requests from IP or user |
| **500** | Internal Server Error | Server error | Unexpected server errors, database failures |
| **504** | Gateway Timeout | External service timeout | AI service timeout, external API timeout |

**Error Response Format:**

All error responses follow this consistent structure:

```json
{
  "error": "ErrorType",
  "message": "Human-readable error message",
  "details": {
    "field": "field_name",
    "additional": "context"
  },
  "request_id": "req_unique_id"
}
```

**Common Error Types:**
- ValidationError
- Unauthorized
- Forbidden
- NotFound
- TooManyRequests
- InternalServerError
- GatewayTimeout
- MFARequired

---

### 3.3 Security Standards

**JWT Token Specifications:**

**Algorithm:** RS256 (RSA Signature with SHA-256)  
**Key Size:** 2048-bit RSA  
**Access Token Expiration:** 60 minutes (3600 seconds)  
**Refresh Token Expiration:** 7 days (604800 seconds)  
**Issuer:** `ris-auth-service`  
**Audience:** `ris-api`

**JWT Payload Structure:**
```json
{
  "sub": "user_id (UUID)",
  "email": "user email",
  "role": "RBAC role",
  "permissions": ["array", "of", "permissions"],
  "jti": "JWT ID (for revocation)",
  "iat": "issued at (Unix timestamp)",
  "exp": "expiration (Unix timestamp)",
  "iss": "ris-auth-service",
  "aud": "ris-api"
}
```

**Password Hashing:**

**Algorithm:** bcrypt  
**Cost Factor:** 12 (2^12 = 4096 iterations)  
**Salt:** Automatically generated per password

**Password Complexity Requirements:**
1. Minimum 12 characters
2. At least one uppercase letter (A-Z)
3. At least one lowercase letter (a-z)
4. At least one digit (0-9)
5. At least one special character (!@#$%^&*()_+-=[]{}|;:,.<>?)

**Multi-Factor Authentication (MFA):**

**Algorithm:** TOTP (Time-based One-Time Password)  
**Hash Algorithm:** SHA1  
**Digits:** 6  
**Time Step:** 30 seconds  
**Time Window:** ±1 step (allows 30-second clock skew)  
**Issuer:** RIS (Radiology Information System)  
**Backup Codes:** 10 single-use codes, 8 characters each

**Supported Authenticator Apps:**
- Google Authenticator
- Authy
- Microsoft Authenticator
- 1Password
- LastPass Authenticator

**Session Management:**

**Storage:** Redis with TTL  
**Inactivity Timeout:** 15 minutes (900 seconds)  
**Maximum Session Duration:** 8 hours (28800 seconds)  
**Session Key Format:** `session:{user_id}:{session_id}`

**Token Blacklist:**

**Storage:** Redis with TTL  
**Blacklist Key Format:** `blacklist:{jti}`  
**TTL:** Remaining token lifetime  
**Purpose:** Revoked tokens, logout, role changes

**Rate Limiting:**

| Endpoint | Limit | Window | Lockout |
|----------|-------|--------|---------|
| Login | 5 attempts | 5 minutes | 5 minutes |
| MFA Verify | 5 attempts | 1 minute | 1 minute |
| Password Reset | 3 attempts | 1 hour | 1 hour |
| General API | 100 requests | 1 minute | N/A |

**Audit Logging:**

**Retention:** 6 years (HIPAA requirement)  
**Storage:** PostgreSQL (12 months) → S3 archive (6 years)  
**PHI Flag:** All patient data access logged with PHI flag  
**Events Logged:**
- Authentication (login, logout, MFA)
- Authorization (permission denied)
- PHI Access (patient record views)
- PHI Modifications (create, update, delete)
- Configuration Changes (user role updates)
- Security Events (failed logins, rate limits)

**Encryption:**

**At Rest:**
- Database: AES-256 encryption (RDS)
- Field-Level: Fernet (AES-256 in CBC mode)
- S3: Server-side encryption with AWS KMS

**In Transit:**
- TLS 1.3 for all connections
- Strong cipher suites (AES-256-GCM)
- Certificate rotation every 90 days

**Encrypted Fields:**
- patients.ssn_encrypted
- insurance.policy_number_encrypted
- insurance.group_number_encrypted
- users.mfa_secret_encrypted

---

## Document Change Log

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2026-04-30 | API Team | Initial comprehensive API specification |

---

**End of Document**

---

## 4. HL7 v2.x Message Specifications



---

## 5. DICOM Integration Specifications

### 2.1 DICOM Modality Worklist (MWL) - C-FIND

#### Purpose
Provide scheduled exams to imaging modalities for zero-typing workflow

#### Service Type
- **SOP Class**: Modality Worklist Information Model - FIND (1.2.840.10008.5.1.4.31)
- **Service Class**: C-FIND SCP (Service Class Provider)
- **Port**: 4242 (DICOM)
- **Implementation**: Orthanc with MWL plugin

#### Workflow

1. **Worklist Entry Creation**:
   - Scheduling Service generates MWL entry when appointment is booked
   - REST API call to Orthanc: `POST /modalities/worklist`
   - MWL entry stored in Orthanc PostgreSQL database

2. **Modality Query**:
   - Imaging modality sends DICOM C-FIND query to Orthanc (port 4242)
   - Query parameters: Scheduled Station AE Title, Scheduled Date
   - Orthanc returns list of scheduled exams with patient demographics

3. **Worklist Removal**:
   - MWL entry removed when exam status changes to "IN_PROGRESS"
   - Prevents technologist from selecting completed exam

#### C-FIND Query Parameters

**Scheduled Procedure Step Sequence (0040,0100)**:
- **(0040,0001)** Scheduled Station AE Title - Modality AE title (e.g., "MRI_ROOM_1")
- **(0040,0002)** Scheduled Procedure Step Start Date - Study date (YYYYMMDD)
- **(0040,0003)** Scheduled Procedure Step Start Time - Study time (HHmmss)
- **(0008,0060)** Modality - MR, CT, CR, DX, US, etc.
- **(0040,0006)** Scheduled Performing Physician Name - Radiologist name

**Patient Identification**:
- **(0010,0010)** Patient Name - Format: `Last^First^Middle`
- **(0010,0020)** Patient ID - Medical Record Number (MRN)
- **(0010,0030)** Patient Birth Date - YYYYMMDD format
- **(0010,0040)** Patient Sex - M, F, O, or empty

**Study Identification**:
- **(0020,000D)** Study Instance UID - Unique study identifier
- **(0008,0050)** Accession Number - Order/exam identifier (e.g., "ORD-2026-001")
- **(0040,1001)** Requested Procedure ID - Same as accession number
- **(0032,1060)** Requested Procedure Description - Exam type (e.g., "MRI Brain without contrast")

**Optional Tags**:
- **(0010,1010)** Patient Age - Age string (e.g., "045Y")
- **(0010,1030)** Patient Weight - Weight in kg (e.g., "70.5")
- **(0010,2000)** Medical Alerts - Allergy information
- **(0010,21C0)** Pregnancy Status - Pregnancy indicator
- **(0040,0400)** Comments on Scheduled Procedure Step - Special instructions

#### MWL Entry Fields (DICOM Tags)

Complete tag mapping for worklist entry:

| Tag | Name | VR | Example Value | Required |
|-----|------|----|--------------|----|
| (0008,0005) | Specific Character Set | CS | ISO_IR 100 | M |
| (0010,0010) | Patient Name | PN | Doe^John^M | M |
| (0010,0020) | Patient ID | LO | 123456 | M |
| (0010,0030) | Patient Birth Date | DA | 19800101 | M |
| (0010,0040) | Patient Sex | CS | M | M |
| (0010,1010) | Patient Age | AS | 045Y | O |
| (0010,1030) | Patient Weight | DS | 70.5 | O |
| (0020,000D) | Study Instance UID | UI | 1.2.840.113619.2.55.3.12345 | M |
| (0008,0050) | Accession Number | SH | ORD-2026-001 | M |
| (0032,1060) | Requested Procedure Description | LO | MRI Brain without contrast | M |
| (0040,0100) | Scheduled Procedure Step Sequence | SQ | (see below) | M |

**Scheduled Procedure Step Sequence (0040,0100) Items**:

| Tag | Name | VR | Example Value | Required |
|-----|------|----|--------------|----|
| (0008,0060) | Modality | CS | MR | M |
| (0040,0001) | Scheduled Station AE Title | AE | MRI_ROOM_1 | M |
| (0040,0002) | Scheduled Procedure Step Start Date | DA | 20260430 | M |
| (0040,0003) | Scheduled Procedure Step Start Time | TM | 140000 | M |
| (0040,0006) | Scheduled Performing Physician Name | PN | Johnson^Michael^MD | O |
| (0040,0007) | Scheduled Procedure Step Description | LO | MRI Brain without contrast | O |
| (0040,0009) | Scheduled Procedure Step ID | SH | SPS-001 | M |
| (0040,1001) | Requested Procedure ID | SH | ORD-2026-001 | M |

VR = Value Representation, M = Mandatory, O = Optional

#### REST API for MWL Entry Creation

**Orthanc REST API Endpoint**:
```
POST http://orthanc:8042/modalities/worklist
Authorization: Basic {base64(username:password)}
Content-Type: application/json
```

**Request Body**:
```json
{
  "PatientName": "Doe^John^M",
  "PatientID": "123456",
  "PatientBirthDate": "19800101",
  "PatientSex": "M",
  "PatientAge": "045Y",
  "PatientWeight": "70.5",
  "StudyInstanceUID": "1.2.840.113619.2.55.3.12345.20260430",
  "AccessionNumber": "ORD-2026-001",
  "RequestedProcedureDescription": "MRI Brain without contrast",
  "ScheduledProcedureStepSequence": [
    {
      "Modality": "MR",
      "ScheduledStationAETitle": "MRI_ROOM_1",
      "ScheduledProcedureStepStartDate": "20260430",
      "ScheduledProcedureStepStartTime": "140000",
      "ScheduledPerformingPhysicianName": "Johnson^Michael^MD",
      "ScheduledProcedureStepDescription": "MRI Brain without contrast",
      "ScheduledProcedureStepID": "SPS-001",
      "RequestedProcedureID": "ORD-2026-001"
    }
  ]
}
```

**Response**:
```json
{
  "ID": "worklist-12345",
  "Path": "/worklist/worklist-12345",
  "Status": "Success"
}
```

#### Integration with Scheduling Service

**API Call from Scheduling Service**:
```python
import requests
import json
from datetime import datetime

def create_mwl_entry(appointment):
    """Create MWL entry when appointment is scheduled"""
    
    # Format patient name
    patient_name = f"{appointment.patient.last_name}^{appointment.patient.first_name}"
    if appointment.patient.middle_name:
        patient_name += f"^{appointment.patient.middle_name}"
    
    # Format dates
    dob = appointment.patient.date_of_birth.strftime("%Y%m%d")
    scheduled_date = appointment.scheduled_datetime.strftime("%Y%m%d")
    scheduled_time = appointment.scheduled_datetime.strftime("%H%M%S")
    
    # Calculate patient age
    age_years = (datetime.now() - appointment.patient.date_of_birth).days // 365
    patient_age = f"{age_years:03d}Y"
    
    # Build MWL entry
    mwl_entry = {
        "PatientName": patient_name,
        "PatientID": appointment.patient.mrn,
        "PatientBirthDate": dob,
        "PatientSex": appointment.patient.gender,
        "PatientAge": patient_age,
        "StudyInstanceUID": appointment.study_instance_uid,
        "AccessionNumber": appointment.accession_number,
        "RequestedProcedureDescription": appointment.exam_type,
        "ScheduledProcedureStepSequence": [{
            "Modality": appointment.modality,
            "ScheduledStationAETitle": appointment.modality_ae_title,
            "ScheduledProcedureStepStartDate": scheduled_date,
            "ScheduledProcedureStepStartTime": scheduled_time,
            "ScheduledProcedureStepID": f"SPS-{appointment.id}",
            "RequestedProcedureID": appointment.accession_number
        }]
    }
    
    # Send to Orthanc
    response = requests.post(
        "http://orthanc:8042/modalities/worklist",
        auth=("orthanc", os.environ["ORTHANC_PASSWORD"]),
        json=mwl_entry,
        timeout=10
    )
    
    return response.json()
```

#### Business Rules

1. **Worklist Entry Lifecycle**:
   - Created: When appointment is scheduled
   - Active: Visible to modality for exam selection
   - Removed: When exam status changes to "IN_PROGRESS" or "COMPLETED"
   - Expired: Automatically removed 24 hours after scheduled time

2. **Query Filtering**:
   - Modality queries with AE Title and Date
   - Return only worklist entries matching modality AE Title
   - Return only entries scheduled for query date
   - Sort by scheduled time (earliest first)

3. **Patient Demographics**:
   - Patient Name must be in DICOM PN format: `Last^First^Middle`
   - Patient ID (MRN) must match RIS patient database
   - Date of Birth in YYYYMMDD format
   - Patient Sex: M, F, O, or empty (unknown)

4. **Study Instance UID**:
   - Generate unique Study Instance UID when appointment created
   - Format: `{OrgRoot}.{StudyID}.{Timestamp}`
   - Example: `1.2.840.113619.2.55.3.12345.20260430.140000`
   - Must be globally unique

5. **Error Handling**:
   - Duplicate accession number → Reject with error
   - Invalid modality AE Title → Reject with error
   - Missing required fields → Reject with error
   - Failed to create worklist entry → Retry 3 times

---

### 2.2 DICOM Storage - C-STORE

#### Purpose
Receive DICOM images from modalities after exam completion

#### Service Type
- **SOP Classes**: Multiple Image Storage SOP Classes (see table below)
- **Service Class**: C-STORE SCP (Service Class Provider)
- **Port**: 4242 (DICOM)
- **Implementation**: Orthanc with PostgreSQL backend

#### Supported SOP Classes

| Modality | SOP Class Name | SOP Class UID |
|----------|----------------|---------------|
| CT | CT Image Storage | 1.2.840.10008.5.1.4.1.1.2 |
| MR | MR Image Storage | 1.2.840.10008.5.1.4.1.1.4 |
| CR/DX | Digital X-Ray Image Storage - For Presentation | 1.2.840.10008.5.1.4.1.1.1.1 |
| CR/DX | Digital X-Ray Image Storage - For Processing | 1.2.840.10008.5.1.4.1.1.1.1.1 |
| US | Ultrasound Image Storage | 1.2.840.10008.5.1.4.1.1.6.1 |
| US | Ultrasound Multi-frame Image Storage | 1.2.840.10008.5.1.4.1.1.3.1 |
| NM | Nuclear Medicine Image Storage | 1.2.840.10008.5.1.4.1.1.20 |
| PET | Positron Emission Tomography Image Storage | 1.2.840.10008.5.1.4.1.1.128 |
| MG | Digital Mammography X-Ray Image Storage | 1.2.840.10008.5.1.4.1.1.1.2 |
| XA | X-Ray Angiographic Image Storage | 1.2.840.10008.5.1.4.1.1.12.1 |

#### Workflow

1. **Exam Performance**:
   - Technologist performs exam on modality
   - Modality acquires images (typical MR study: 200 instances, 8 series)
   - Estimated transmission time: ~5 minutes per study

2. **Image Transmission**:
   - Modality sends DICOM images to Orthanc via C-STORE (port 4242)
   - Orthanc verifies modality AE Title is configured
   - Images stored in filesystem or S3
   - Metadata indexed in PostgreSQL database

3. **Webhook Notification**:
   - Orthanc triggers HTTP POST webhook to Exam Service
   - Endpoint: `http://exam-service:5004/api/v1/webhooks/dicom/instance`
   - Payload: Study UID, Series UID, Instance UID, patient ID, modality
   - Exam Service updates exam status to "IN_PROGRESS"

4. **Study Completion Detection**:
   - When all instances received (based on expected count)
   - Exam Service triggers AI Triage
   - Exam status updated to "READY_FOR_READ"

#### Storage Configuration

**Filesystem Storage**:
- **Path**: `/var/lib/orthanc/storage`
- **Format**: Hierarchical directory structure by Study UID
- **Compression**: Optional JPEG Lossless compression
- **Backup**: Daily incremental backup to NAS

**S3 Storage (Production)**:
- **Bucket**: `ris-dicom-images-prod`
- **Region**: `us-east-1`
- **Storage Class**: S3 Standard-IA (Infrequent Access)
- **Lifecycle**: Transition to Glacier after 1 year
- **Encryption**: Server-side encryption (SSE-S3)

**PostgreSQL Index**:
- **Database**: `orthanc_db`
- **Tables**: `DicomIdentifiers`, `Resources`, `MainDicomTags`
- **Indexes**: Patient ID, Accession Number, Study Instance UID
- **Retention**: Metadata retained indefinitely

#### Webhook Configuration

**Orthanc Lua Script** (`/etc/orthanc/python/on-stored-instance.lua`):

```lua
function OnStoredInstance(instanceId, tags, metadata, origin)
    -- Extract DICOM tags
    local studyInstanceUID = tags["StudyInstanceUID"]
    local seriesInstanceUID = tags["SeriesInstanceUID"]
    local sopInstanceUID = tags["SOPInstanceUID"]
    local patientID = tags["PatientID"]
    local accessionNumber = tags["AccessionNumber"]
    local modality = tags["Modality"]
    local studyDate = tags["StudyDate"]
    local studyTime = tags["StudyTime"]
    
    -- Build webhook payload
    local payload = {}
    payload["study_uid"] = studyInstanceUID
    payload["series_uid"] = seriesInstanceUID
    payload["instance_uid"] = sopInstanceUID
    payload["patient_id"] = patientID
    payload["accession_number"] = accessionNumber
    payload["modality"] = modality
    payload["study_date"] = studyDate
    payload["study_time"] = studyTime
    payload["instance_id"] = instanceId
    
    -- Send HTTP POST to Exam Service
    local jsonPayload = DumpJson(payload, true)
    HttpPost("http://exam-service:5004/api/v1/webhooks/dicom/instance", jsonPayload)
end
```

#### Webhook Payload

**Request**:
```http
POST http://exam-service:5004/api/v1/webhooks/dicom/instance
Content-Type: application/json
X-Orthanc-Webhook: dicom-instance-stored
```

**Payload**:
```json
{
  "study_uid": "1.2.840.113619.2.55.3.12345.20260430.140530.1",
  "series_uid": "1.2.840.113619.2.55.3.12345.20260430.140530.2",
  "instance_uid": "1.2.840.113619.2.55.3.12345.20260430.140530.3.1",
  "patient_id": "123456",
  "accession_number": "ORD-2026-001",
  "modality": "MR",
  "study_date": "20260430",
  "study_time": "140530",
  "instance_id": "orthanc-instance-uuid",
  "series_count": 8,
  "instance_count": 200
}
```

**Response**:
```json
{
  "status": "success",
  "message": "Instance received and processed",
  "exam_status": "IN_PROGRESS"
}
```

#### Integration with Exam Service

**Webhook Handler** (`exam_service/api/webhooks.py`):

```python
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

router = APIRouter()

class DicomInstanceWebhook(BaseModel):
    study_uid: str
    series_uid: str
    instance_uid: str
    patient_id: str
    accession_number: str
    modality: str
    study_date: str
    study_time: str
    instance_id: str

@router.post("/webhooks/dicom/instance")
async def handle_dicom_instance(webhook: DicomInstanceWebhook):
    """Handle DICOM instance received webhook from Orthanc"""
    
    # Find exam by accession number
    exam = await get_exam_by_accession(webhook.accession_number)
    if not exam:
        raise HTTPException(status_code=404, detail="Exam not found")
    
    # Update exam status to IN_PROGRESS
    if exam.status == "SCHEDULED":
        exam.status = "IN_PROGRESS"
        exam.study_uid = webhook.study_uid
        await update_exam(exam)
    
    # Increment instance count
    exam.instance_count += 1
    await update_exam(exam)
    
    # Check if study is complete
    if is_study_complete(exam):
        # Trigger AI Triage
        await trigger_ai_triage(exam)
        exam.status = "READY_FOR_READ"
        await update_exam(exam)
    
    return {
        "status": "success",
        "message": "Instance received and processed",
        "exam_status": exam.status
    }

def is_study_complete(exam):
    """Check if all instances have been received"""
    # Query Orthanc for study metadata
    study_metadata = get_orthanc_study(exam.study_uid)
    expected_instances = study_metadata.get("ExpectedNumberOfInstances", 0)
    
    # If expected count is known, check if all received
    if expected_instances > 0:
        return exam.instance_count >= expected_instances
    
    # Otherwise, assume complete if no new instances for 2 minutes
    time_since_last_instance = datetime.now() - exam.last_instance_time
    return time_since_last_instance.seconds > 120
```

#### Business Rules

1. **Modality Authentication**:
   - Only accept C-STORE from configured modality AE Titles
   - Reject C-STORE from unknown modalities with error
   - Log all C-STORE attempts with AE Title, IP address, timestamp

2. **Storage Optimization**:
   - Compress images with JPEG Lossless (reduces storage by ~40%)
   - Store original uncompressed images for diagnostic use
   - Use S3 Intelligent-Tiering for cost optimization

3. **Exam Status Updates**:
   - First instance received → Status: "IN_PROGRESS"
   - All instances received → Status: "READY_FOR_READ"
   - Trigger AI Triage when study complete
   - Update exam metadata (instance count, series count, study UID)

4. **Error Handling**:
   - Failed C-STORE → Return error status to modality, modality will retry
   - Duplicate instance → Accept and overwrite (modality may resend)
   - Missing study metadata → Create placeholder study
   - Webhook failure → Retry webhook 3 times with exponential backoff

5. **Study Completion Detection**:
   - Check "Expected Number of Instances" tag if present
   - If not present, assume complete after 2 minutes of inactivity
   - Technologist can manually mark study complete in UI

6. **Performance**:
   - Typical MR study: 200 instances, ~100MB total
   - Transmission time: ~5 minutes (depends on network speed)
   - Storage write time: <1 second per instance
   - Webhook processing: <100ms per instance

---

### 2.3 DICOM Query/Retrieve - C-FIND/C-MOVE

#### Purpose
Search for prior studies and retrieve images for comparison

#### Service Type
- **SOP Classes**: 
  - Study Root Query/Retrieve Information Model - FIND (1.2.840.10008.5.1.4.1.2.2.1)
  - Study Root Query/Retrieve Information Model - MOVE (1.2.840.10008.5.1.4.1.2.2.2)
- **Service Class**: C-FIND SCP, C-MOVE SCP
- **Port**: 4242 (DICOM)
- **Implementation**: Orthanc

#### C-FIND Query Levels

**PATIENT Level**:
Query for all studies for a patient

**STUDY Level**:
Query for specific studies

**SERIES Level**:
Query for specific series within a study

**IMAGE Level**:
Query for specific instances within a series

#### PATIENT Level Query Parameters

| Tag | Name | VR | Query Key | Return Key |
|-----|------|----|-----------|-----------|
| (0010,0020) | Patient ID | LO | Yes | Yes |
| (0010,0010) | Patient Name | PN | Yes | Yes |
| (0010,0030) | Patient Birth Date | DA | Yes | Yes |
| (0010,0040) | Patient Sex | CS | Yes | Yes |
| (0020,1200) | Number of Patient Related Studies | IS | No | Yes |
| (0020,1202) | Number of Patient Related Series | IS | No | Yes |
| (0020,1204) | Number of Patient Related Instances | IS | No | Yes |

**Example C-FIND Query** (PATIENT Level):
```
Query Dataset:
(0008,0052) Query/Retrieve Level: PATIENT
(0010,0020) Patient ID: 123456
(0010,0010) Patient Name: Doe^John
(0010,0030) Patient Birth Date: 19800101
(0010,0040) Patient Sex: M
```

#### STUDY Level Query Parameters

| Tag | Name | VR | Query Key | Return Key |
|-----|------|----|-----------|-----------|
| (0010,0020) | Patient ID | LO | Yes | Yes |
| (0010,0010) | Patient Name | PN | Yes | Yes |
| (0020,000D) | Study Instance UID | UI | Yes | Yes |
| (0008,0020) | Study Date | DA | Yes | Yes |
| (0008,0030) | Study Time | TM | Yes | Yes |
| (0008,0050) | Accession Number | SH | Yes | Yes |
| (0008,0061) | Modalities in Study | CS | No | Yes |
| (0008,1030) | Study Description | LO | Yes | Yes |
| (0008,0090) | Referring Physician Name | PN | Yes | Yes |
| (0020,0010) | Study ID | SH | Yes | Yes |
| (0020,1206) | Number of Study Related Series | IS | No | Yes |
| (0020,1208) | Number of Study Related Instances | IS | No | Yes |

**Example C-FIND Query** (STUDY Level):
```
Query Dataset:
(0008,0052) Query/Retrieve Level: STUDY
(0010,0020) Patient ID: 123456
(0008,0020) Study Date: 20260101-20260430  (range query)
(0008,0061) Modalities in Study: MR
(0020,000D) Study Instance UID: *  (return all)
(0008,1030) Study Description: *  (return all)
```

#### SERIES Level Query Parameters

| Tag | Name | VR | Query Key | Return Key |
|-----|------|----|-----------|-----------|
| (0020,000D) | Study Instance UID | UI | Yes | Yes |
| (0020,000E) | Series Instance UID | UI | Yes | Yes |
| (0008,0060) | Modality | CS | Yes | Yes |
| (0020,0011) | Series Number | IS | Yes | Yes |
| (0008,103E) | Series Description | LO | Yes | Yes |
| (0008,0021) | Series Date | DA | Yes | Yes |
| (0008,0031) | Series Time | TM | Yes | Yes |
| (0018,0015) | Body Part Examined | CS | Yes | Yes |
| (0020,1209) | Number of Series Related Instances | IS | No | Yes |

**Example C-FIND Query** (SERIES Level):
```
Query Dataset:
(0008,0052) Query/Retrieve Level: SERIES
(0020,000D) Study Instance UID: 1.2.840.113619.2.55.3.12345
(0008,0060) Modality: MR
(0020,000E) Series Instance UID: *  (return all)
(0008,103E) Series Description: *  (return all)
```

#### IMAGE Level Query Parameters

| Tag | Name | VR | Query Key | Return Key |
|-----|------|----|-----------|-----------|
| (0020,000D) | Study Instance UID | UI | Yes | Yes |
| (0020,000E) | Series Instance UID | UI | Yes | Yes |
| (0008,0018) | SOP Instance UID | UI | Yes | Yes |
| (0008,0016) | SOP Class UID | UI | Yes | Yes |
| (0020,0013) | Instance Number | IS | Yes | Yes |
| (0028,0010) | Rows | US | No | Yes |
| (0028,0011) | Columns | US | No | Yes |
| (0028,0008) | Number of Frames | IS | No | Yes |

**Example C-FIND Query** (IMAGE Level):
```
Query Dataset:
(0008,0052) Query/Retrieve Level: IMAGE
(0020,000D) Study Instance UID: 1.2.840.113619.2.55.3.12345
(0020,000E) Series Instance UID: 1.2.840.113619.2.55.3.12345.1
(0008,0018) SOP Instance UID: *  (return all)
(0020,0013) Instance Number: *  (return all)
```

#### C-MOVE Workflow

1. **Identify Study**:
   - Use C-FIND to search for study by Patient ID or Accession Number
   - Obtain Study Instance UID from C-FIND response

2. **Initiate C-MOVE**:
   - Requesting workstation sends C-MOVE request to Orthanc
   - Specify Study Instance UID and destination AE Title
   - Orthanc retrieves images from storage

3. **Image Transfer**:
   - Orthanc sends images to destination via C-STORE
   - Destination must be configured modality or workstation
   - Orthanc acts as C-STORE SCU for transfer

4. **Completion**:
   - C-MOVE response includes number of images transferred
   - Destination acknowledges receipt of images

**Example C-MOVE Request**:
```
Move Dataset:
(0008,0052) Query/Retrieve Level: STUDY
(0020,000D) Study Instance UID: 1.2.840.113619.2.55.3.12345
Move Destination AE Title: PACS_VIEWER
```

#### Orthanc REST API Alternative

For web-based applications, use Orthanc REST API instead of DICOM C-FIND:

**Query Studies**:
```http
GET http://orthanc:8042/studies?expand&since=0&limit=100
GET http://orthanc:8042/patients/{patientID}/studies
```

**Query Series**:
```http
GET http://orthanc:8042/studies/{studyUID}/series
GET http://orthanc:8042/series/{seriesUID}
```

**Query Instances**:
```http
GET http://orthanc:8042/series/{seriesUID}/instances
GET http://orthanc:8042/instances/{instanceUID}
```

**Download Study**:
```http
GET http://orthanc:8042/studies/{studyUID}/archive
```

**Example REST API Query**:
```python
import requests

# Query all studies for patient
response = requests.get(
    f"http://orthanc:8042/patients/{patient_id}/studies",
    auth=("orthanc", os.environ["ORTHANC_PASSWORD"])
)

studies = response.json()
for study in studies:
    print(f"Study UID: {study['MainDicomTags']['StudyInstanceUID']}")
    print(f"Study Date: {study['MainDicomTags']['StudyDate']}")
    print(f"Modality: {study['MainDicomTags']['ModalitiesInStudy']}")
    print(f"Description: {study['MainDicomTags']['StudyDescription']}")
```

#### Business Rules

1. **Query Matching**:
   - Exact match for UIDs (Study, Series, Instance)
   - Wildcard support for names and descriptions (use `*`)
   - Range queries for dates (use `-` separator, e.g., `20260101-20260430`)
   - Case-insensitive matching for text fields

2. **Prior Study Comparison**:
   - Radiologists query for patient's prior exams
   - Compare current study with historical studies
   - Display prior exams in DICOM viewer side-by-side

3. **C-MOVE Destinations**:
   - Only allow C-MOVE to configured AE Titles (security)
   - Destination must be PACS workstation or DICOM viewer
   - Log all C-MOVE requests for audit trail

4. **Performance**:
   - PATIENT level query: <1 second (indexed by Patient ID)
   - STUDY level query: <2 seconds (indexed by Study Date, Patient ID)
   - SERIES level query: <500ms (indexed by Study UID)
   - IMAGE level query: <500ms (indexed by Series UID)

5. **Error Handling**:
   - Unknown Patient ID → Return empty result set
   - Invalid date range → Return error status
   - Destination AE Title not configured → Reject C-MOVE
   - Network timeout → Retry automatically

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

### 2.5 DICOM Tag Mapping Reference

Complete reference of commonly used DICOM tags with descriptions

#### Patient Tags

| Tag | Name | VR | Description | Example |
|-----|------|----|-------------|---------|
| (0010,0010) | Patient Name | PN | Patient's full name | Doe^John^M |
| (0010,0020) | Patient ID | LO | Medical Record Number (MRN) | 123456 |
| (0010,0030) | Patient Birth Date | DA | Date of birth | 19800101 |
| (0010,0040) | Patient Sex | CS | Gender | M, F, O |
| (0010,1010) | Patient Age | AS | Age at time of study | 045Y |
| (0010,1020) | Patient Size | DS | Height in meters | 1.75 |
| (0010,1030) | Patient Weight | DS | Weight in kilograms | 70.5 |
| (0010,2000) | Medical Alerts | LO | Allergy information | Penicillin allergy |
| (0010,2110) | Contrast Allergies | LO | Contrast agent allergies | Gadolinium allergy |
| (0010,21C0) | Pregnancy Status | US | Pregnancy indicator | 1 (not pregnant), 2 (possibly pregnant), 3 (definitely pregnant), 4 (unknown) |

VR = Value Representation: PN (Person Name), LO (Long String), DA (Date), CS (Code String), AS (Age String), DS (Decimal String), US (Unsigned Short)

#### Study Tags

| Tag | Name | VR | Description | Example |
|-----|------|----|-------------|---------|
| (0020,000D) | Study Instance UID | UI | Unique study identifier | 1.2.840.113619.2.55.3.12345 |
| (0008,0020) | Study Date | DA | Date study performed | 20260430 |
| (0008,0030) | Study Time | TM | Time study performed | 140530 |
| (0008,0050) | Accession Number | SH | Order/exam identifier | ORD-2026-001 |
| (0020,0010) | Study ID | SH | Study identifier | ST-001 |
| (0008,1030) | Study Description | LO | Description of study | MRI Brain without contrast |
| (0008,0090) | Referring Physician Name | PN | Ordering provider name | Smith^Jane^MD |
| (0008,0061) | Modalities in Study | CS | List of modalities | MR, CT |
| (0020,1206) | Number of Study Related Series | IS | Series count | 8 |
| (0020,1208) | Number of Study Related Instances | IS | Instance count | 200 |

VR = Value Representation: UI (Unique Identifier), DA (Date), TM (Time), SH (Short String), LO (Long String), PN (Person Name), CS (Code String), IS (Integer String)

#### Series Tags

| Tag | Name | VR | Description | Example |
|-----|------|----|-------------|---------|
| (0020,000E) | Series Instance UID | UI | Unique series identifier | 1.2.840.113619.2.55.3.12345.1 |
| (0008,0060) | Modality | CS | Imaging modality | MR, CT, CR, DX, US |
| (0020,0011) | Series Number | IS | Series number | 1 |
| (0008,103E) | Series Description | LO | Description of series | T1 Axial Pre-contrast |
| (0008,0021) | Series Date | DA | Date series acquired | 20260430 |
| (0008,0031) | Series Time | TM | Time series acquired | 140530 |
| (0018,0015) | Body Part Examined | CS | Anatomical region | BRAIN, CHEST, ABDOMEN |
| (0018,5100) | Patient Position | CS | Patient orientation | HFS (Head First Supine), FFS (Feet First Supine) |
| (0020,1209) | Number of Series Related Instances | IS | Instance count in series | 25 |
| (0008,0070) | Manufacturer | LO | Equipment manufacturer | GE Healthcare, Siemens |

VR = Value Representation: UI (Unique Identifier), CS (Code String), IS (Integer String), LO (Long String), DA (Date), TM (Time)

#### Instance Tags

| Tag | Name | VR | Description | Example |
|-----|------|----|-------------|---------|
| (0008,0018) | SOP Instance UID | UI | Unique instance identifier | 1.2.840.113619.2.55.3.12345.1.1 |
| (0008,0016) | SOP Class UID | UI | Image type identifier | 1.2.840.10008.5.1.4.1.1.4 (MR) |
| (0020,0013) | Instance Number | IS | Instance number | 1 |
| (0008,0008) | Image Type | CS | Image classification | ORIGINAL\PRIMARY\AXIAL |
| (0020,0032) | Image Position Patient | DS | 3D position (x,y,z) | -125.0\-125.0\50.0 |
| (0020,0037) | Image Orientation Patient | DS | Row/column direction cosines | 1\0\0\0\1\0 |
| (0028,0010) | Rows | US | Image height in pixels | 512 |
| (0028,0011) | Columns | US | Image width in pixels | 512 |
| (0028,0008) | Number of Frames | IS | Frame count (multi-frame) | 24 |
| (0028,0030) | Pixel Spacing | DS | Physical spacing (mm) | 0.5\0.5 |

VR = Value Representation: UI (Unique Identifier), IS (Integer String), CS (Code String), DS (Decimal String), US (Unsigned Short)

#### MR-Specific Tags

| Tag | Name | VR | Description | Example |
|-----|------|----|-------------|---------|
| (0018,0080) | Repetition Time | DS | TR in milliseconds | 500.0 |
| (0018,0081) | Echo Time | DS | TE in milliseconds | 20.0 |
| (0018,0083) | Number of Averages | DS | Signal averaging count | 2 |
| (0018,0087) | Magnetic Field Strength | DS | Field strength in Tesla | 3.0 |
| (0018,0095) | Pixel Bandwidth | DS | Bandwidth in Hz | 250 |
| (0018,1314) | Flip Angle | DS | Flip angle in degrees | 90 |
| (0018,0091) | Echo Train Length | IS | Turbo factor | 16 |
| (0018,0023) | MR Acquisition Type | CS | 2D or 3D acquisition | 2D, 3D |

#### CT-Specific Tags

| Tag | Name | VR | Description | Example |
|-----|------|----|-------------|---------|
| (0018,0060) | KVP | DS | Tube voltage in kV | 120.0 |
| (0018,1150) | Exposure Time | IS | Exposure in milliseconds | 1000 |
| (0018,1151) | X-Ray Tube Current | IS | Tube current in mA | 250 |
| (0018,1152) | Exposure | IS | Exposure in mAs | 250 |
| (0018,0050) | Slice Thickness | DS | Slice thickness in mm | 5.0 |
| (0018,1100) | Reconstruction Diameter | DS | FOV in mm | 350.0 |
| (0018,1120) | Gantry/Detector Tilt | DS | Gantry tilt angle | 0.0 |
| (0028,1050) | Window Center | DS | Default window center | 40 |
| (0028,1051) | Window Width | DS | Default window width | 400 |

#### Private Tags (Custom Implementation)

| Tag | Name | VR | Description | Example |
|-----|------|----|-------------|---------|
| (0009,0010) | Private Creator | LO | Identifies private tag owner | RIS_CUSTOM |
| (0009,1001) | RIS Order ID | LO | Internal order identifier | ORD-2026-001 |
| (0009,1002) | AI Triage Priority | CS | AI triage priority | P5, P4, P3, P2, P1 |
| (0009,1003) | AI Triage Confidence | DS | AI confidence score | 0.89 |
| (0009,1004) | Referring Physician NPI | LO | NPI number | 1234567890 |

---

### 2.6 Orthanc Configuration Example

Complete Orthanc configuration file for Enterprise RIS

#### orthanc.json

```json
{
  "Name": "OUTPATIENT_RIS_ORTHANC",
  "DicomAet": "ORTHANC",
  "DicomPort": 4242,
  "HttpPort": 8042,
  
  "DicomModalities": {
    "MRI_ROOM_1": ["MRI_ROOM_1", "192.168.1.100", 4242],
    "MRI_ROOM_2": ["MRI_ROOM_2", "192.168.1.101", 4242],
    "CT_ROOM_1": ["CT_ROOM_1", "192.168.1.102", 4242],
    "CT_ROOM_2": ["CT_ROOM_2", "192.168.1.103", 4242],
    "XRAY_ROOM_1": ["XRAY_ROOM_1", "192.168.1.104", 4242],
    "US_ROOM_1": ["US_ROOM_1", "192.168.1.105", 4242],
    "PACS_ARCHIVE": ["PACS_ARCHIVE", "192.168.1.200", 4242]
  },
  
  "DicomModalitiesInDatabase": false,
  "DicomAlwaysAllowEcho": true,
  "DicomAlwaysAllowStore": false,
  "DicomCheckCalledAet": true,
  "DicomCheckModalityHost": true,
  
  "RemoteAccessAllowed": true,
  "AuthenticationEnabled": true,
  "RegisteredUsers": {
    "orthanc": "${ORTHANC_PASSWORD}",
    "ris-scheduler": "${RIS_SCHEDULER_PASSWORD}",
    "ris-exam": "${RIS_EXAM_PASSWORD}",
    "ris-reporting": "${RIS_REPORTING_PASSWORD}"
  },
  
  "PostgreSQL": {
    "EnableIndex": true,
    "EnableStorage": false,
    "Host": "postgres",
    "Port": 5432,
    "Database": "orthanc_db",
    "Username": "orthanc_user",
    "Password": "${ORTHANC_DB_PASSWORD}",
    "ConnectionRetries": 10,
    "Lock": false,
    "MaximumConnectionRetries": 10,
    "ConnectionTimeout": 5
  },
  
  "StorageDirectory": "/var/lib/orthanc/storage",
  "StorageCompression": false,
  "MaximumStorageSize": 0,
  "MaximumPatientCount": 0,
  
  "Plugins": [
    "/usr/share/orthanc/plugins/libModalityWorklist.so",
    "/usr/share/orthanc/plugins/libDicomWeb.so",
    "/usr/share/orthanc/plugins/libPostgreSQLIndex.so",
    "/usr/share/orthanc/plugins/libOrthancExplorer2.so"
  ],
  
  "DicomWeb": {
    "Enable": true,
    "Root": "/dicom-web/",
    "EnableWado": true,
    "WadoRoot": "/wado/",
    "Ssl": true,
    "SslCertificate": "/etc/orthanc/ssl/cert.pem",
    "SslKey": "/etc/orthanc/ssl/key.pem",
    "SslMinimumProtocolVersion": 3,
    "SslCiphersAccepted": [],
    "Host": "0.0.0.0",
    "Port": 8042,
    "StudiesMetadata": "Full",
    "SeriesMetadata": "Full"
  },
  
  "OrthancExplorer2": {
    "Enable": true,
    "IsDefaultUI": true,
    "UiOptions": {
      "EnableShares": true,
      "EnableUpload": false,
      "EnableDeleteResources": false,
      "EnableDownloadDicomDir": false,
      "EnableDownloadDicomFile": true,
      "EnableDownloadZip": true,
      "EnableSendTo": false,
      "StudyListColumns": [
        "PatientName",
        "PatientID",
        "StudyDate",
        "StudyDescription",
        "AccessionNumber",
        "ModalitiesInStudy"
      ]
    }
  },
  
  "ModalityWorklist": {
    "WorklistRoot": "/var/lib/orthanc/worklist",
    "Database": "/var/lib/orthanc/worklist.db"
  },
  
  "LuaScripts": [
    "/etc/orthanc/lua/on-stored-instance.lua",
    "/etc/orthanc/lua/on-stable-study.lua"
  ],
  
  "StableAge": 120,
  "
StrictAetComparison": false,
  "HttpTimeout": 60,
  "HttpVerbose": false,
  "HttpCompressionEnabled": true,
  
  "JobsHistorySize": 1000,
  "SaveJobs": true,
  
  "OverwriteInstances": true,
  "SynchronousCMove": true,
  "DicomScpTimeout": 30,
  
  "HttpsCACertificates": "/etc/ssl/certs/ca-certificates.crt",
  "SslEnabled": true,
  "SslCertificate": "/etc/orthanc/ssl/cert.pem",
  "SslKey": "/etc/orthanc/ssl/key.pem",
  "SslMinimumProtocolVersion": 3,
  
  "HttpRequestTimeout": 30,
  "DefaultEncoding": "Latin1",
  "AcceptedTransferSyntaxes": [
    "1.2.840.10008.1.2.1",
    "1.2.840.10008.1.2",
    "1.2.840.10008.1.2.2"
  ],
  
  "UnknownSopClassAccepted": false,
  
  "LogLevel": "default",
  "LogFile": "/var/log/orthanc/orthanc.log",
  
  "Warnings": true,
  "WarningsToStderr": true
}
```

#### Lua Script: on-stored-instance.lua

Webhook trigger when DICOM instance is stored:

```lua
function OnStoredInstance(instanceId, tags, metadata, origin)
    -- Only process instances from modalities (not from REST API uploads)
    if origin["RequestOrigin"] ~= "DicomProtocol" then
        return
    end
    
    -- Extract DICOM tags
    local studyInstanceUID = tags["StudyInstanceUID"]
    local seriesInstanceUID = tags["SeriesInstanceUID"]
    local sopInstanceUID = tags["SOPInstanceUID"]
    local patientID = tags["PatientID"]
    local accessionNumber = tags["AccessionNumber"]
    local modality = tags["Modality"]
    local studyDate = tags["StudyDate"]
    local studyTime = tags["StudyTime"]
    
    -- Get series and instance counts
    local study = RestApiGet("/studies/" .. studyInstanceUID)
    local studyJson = ParseJson(study)
    local seriesCount = #studyJson["Series"]
    local instanceCount = studyJson["Instances"]
    
    -- Build webhook payload
    local payload = {}
    payload["study_uid"] = studyInstanceUID
    payload["series_uid"] = seriesInstanceUID
    payload["instance_uid"] = sopInstanceUID
    payload["patient_id"] = patientID
    payload["accession_number"] = accessionNumber
    payload["modality"] = modality
    payload["study_date"] = studyDate
    payload["study_time"] = studyTime
    payload["instance_id"] = instanceId
    payload["series_count"] = seriesCount
    payload["instance_count"] = instanceCount
    
    -- Send HTTP POST to Exam Service
    local jsonPayload = DumpJson(payload, true)
    local headers = {}
    headers["Content-Type"] = "application/json"
    headers["X-Orthanc-Webhook"] = "dicom-instance-stored"
    
    local response = HttpPost(
        "http://exam-service:5004/api/v1/webhooks/dicom/instance",
        jsonPayload,
        headers
    )
    
    -- Log webhook result
    if response == nil then
        print("Webhook failed for instance: " .. instanceId)
    else
        print("Webhook success for instance: " .. instanceId)
    end
end
```

#### Lua Script: on-stable-study.lua

Trigger when study is stable (no new instances for 2 minutes):

```lua
function OnStableStudy(studyId, tags, metadata)
    -- Extract DICOM tags
    local studyInstanceUID = tags["StudyInstanceUID"]
    local patientID = tags["PatientID"]
    local accessionNumber = tags["AccessionNumber"]
    local modality = tags["Modality"]
    
    -- Get study details
    local study = RestApiGet("/studies/" .. studyId)
    local studyJson = ParseJson(study)
    local seriesCount = #studyJson["Series"]
    local instanceCount = studyJson["Instances"]
    
    -- Build webhook payload
    local payload = {}
    payload["study_uid"] = studyInstanceUID
    payload["patient_id"] = patientID
    payload["accession_number"] = accessionNumber
    payload["modality"] = modality
    payload["series_count"] = seriesCount
    payload["instance_count"] = instanceCount
    payload["status"] = "STABLE"
    
    -- Send HTTP POST to Exam Service
    local jsonPayload = DumpJson(payload, true)
    local headers = {}
    headers["Content-Type"] = "application/json"
    headers["X-Orthanc-Webhook"] = "dicom-study-stable"
    
    HttpPost(
        "http://exam-service:5004/api/v1/webhooks/dicom/study-complete",
        jsonPayload,
        headers
    )
    
    print("Study stable webhook sent for: " .. studyInstanceUID)
end
```

#### Docker Compose Configuration

```yaml
version: '3.8'

services:
  orthanc:
    image: jodogne/orthanc-plugins:1.12.0
    container_name: orthanc
    ports:
      - "4242:4242"  # DICOM
      - "8042:8042"  # HTTP REST API
    environment:
      - ORTHANC_JSON=/etc/orthanc/orthanc.json
      - ORTHANC_PASSWORD=${ORTHANC_PASSWORD}
      - ORTHANC_DB_PASSWORD=${ORTHANC_DB_PASSWORD}
      - RIS_SCHEDULER_PASSWORD=${RIS_SCHEDULER_PASSWORD}
      - RIS_EXAM_PASSWORD=${RIS_EXAM_PASSWORD}
      - RIS_REPORTING_PASSWORD=${RIS_REPORTING_PASSWORD}
      - VERBOSE_ENABLED=true
      - VERBOSE_STARTUP=true
    volumes:
      - ./orthanc/config:/etc/orthanc:ro
      - ./orthanc/storage:/var/lib/orthanc/storage
      - ./orthanc/worklist:/var/lib/orthanc/worklist
      - ./orthanc/logs:/var/log/orthanc
      - ./orthanc/lua:/etc/orthanc/lua:ro
      - ./orthanc/ssl:/etc/orthanc/ssl:ro
    depends_on:
      - postgres
    networks:
      - ris_network
    restart: unless-stopped
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:8042/system"]
      interval: 30s
      timeout: 10s
      retries: 3
      start_period: 60s

  postgres:
    image: postgres:15
    container_name: postgres
    environment:
      - POSTGRES_USER=postgres
      - POSTGRES_PASSWORD=${POSTGRES_PASSWORD}
      - POSTGRES_DB=postgres
    volumes:
      - postgres_data:/var/lib/postgresql/data
      - ./postgres/init:/docker-entrypoint-initdb.d:ro
    networks:
      - ris_network
    restart: unless-stopped

networks:
  ris_network:
    driver: bridge

volumes:
  postgres_data:
```

#### PostgreSQL Initialization Script

Create Orthanc database and user:

```sql
-- /postgres/init/01-create-orthanc-db.sql

CREATE DATABASE orthanc_db;
CREATE USER orthanc_user WITH ENCRYPTED PASSWORD '${ORTHANC_DB_PASSWORD}';
GRANT ALL PRIVILEGES ON DATABASE orthanc_db TO orthanc_user;

\c orthanc_db

-- Grant schema permissions
GRANT ALL ON SCHEMA public TO orthanc_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO orthanc_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO orthanc_user;
```

#### Security Configuration

**TLS Certificates** (generate with certbot or self-signed):

```bash
# Generate self-signed certificate (development only)
openssl req -x509 -nodes -days 365 -newkey rsa:2048 \
  -keyout /etc/orthanc/ssl/key.pem \
  -out /etc/orthanc/ssl/cert.pem \
  -subj "/C=US/ST=State/L=City/O=Hospital/CN=orthanc.hospital.com"

# Set permissions
chmod 600 /etc/orthanc/ssl/key.pem
chmod 644 /etc/orthanc/ssl/cert.pem
```

**Authentication**:
- HTTP Basic Auth for REST API
- Username/password stored in orthanc.json
- Passwords stored as environment variables
- API keys for service-to-service communication

**Network Security**:
- Firewall rules: Only allow DICOM connections from modality subnet
- VPN tunnel for external PACS connections
- Rate limiting on HTTP endpoints (via Kong API Gateway)

---

## 3. Integration Workflows

### 3.1 Complete Order-to-Report Workflow

**Step 1: Order Creation**
1. Ordering physician creates order in Order Service
2. Order Service triggers AI Appropriateness check
3. If approved, Order Service sends JSON to Mirth Connect
4. Mirth transforms JSON to HL7 ORM^O01 and sends to EMR

**Step 2: Appointment Scheduling**
1. Scheduler creates appointment in Scheduling Service
2. Scheduling Service queries insurance eligibility via Mirth (QBP^Q11)
3. Clearinghouse responds with eligibility (RSP^K11) via Mirth
4. If eligible, Scheduling Service creates MWL entry in Orthanc

**Step 3: Exam Performance**
1. Technologist selects exam from modality worklist (C-FIND)
2. Technologist performs exam on modality
3. Modality sends DICOM images to Orthanc (C-STORE)
4. Orthanc triggers webhook to Exam Service for each instance
5. When study stable, Exam Service triggers AI Triage

**Step 4: Radiologist Reading**
1. Radiologist views worklist in Reporting Service (sorted by AI priority)
2. Radiologist opens study in DICOM viewer (WADO-RS)
3. Radiologist dictates report (voice recognition or typing)
4. Radiologist signs report (digital signature)

**Step 5: Report Distribution**
1. Reporting Service sends JSON to Mirth Connect
2. Mirth transforms JSON to HL7 ORU^R01 and sends to EMR
3. EMR distributes report to ordering physician
4. Referring physician reviews report in EMR

### 3.2 Error Handling and Retry Logic

**HL7 Message Failures**:
- Retry with exponential backoff (1, 2, 5, 10 minutes)
- After 4 failed attempts, move to error queue
- Alert HL7 administrator
- Manual intervention required

**DICOM Transmission Failures**:
- Modality automatically retries C-STORE
- If Orthanc unavailable, modality queues images locally
- Once Orthanc available, modality resends images
- No data loss

**Webhook Failures**:
- Retry webhook 3 times with 30-second delay
- If all retries fail, log error
- Exam Service polls Orthanc every 5 minutes for missed studies
- Background job reconciles missing webhooks

### 3.3 Data Consistency and Synchronization

**Patient Demographics**:
- ADT^A04 from EMR is source of truth
- Update RIS patient database on each ADT message
- Reconcile discrepancies manually (alert on mismatch)

**Order Status**:
- Order Service tracks order lifecycle
- Update order status based on exam status
- Sync order status back to EMR via HL7 (optional)

**Image Availability**:
- Exam status "READY_FOR_READ" only after images stored in Orthanc
- Radiologist cannot open study until images available
- Display image count in worklist

---

## 4. Monitoring and Troubleshooting

### 4.1 HL7 Monitoring

**Message Metrics**:
- Messages sent/received per hour
- Failed messages per hour
- Average processing time
- NACK rate

**Alerts**:
- NACK rate >5% → Alert HL7 administrator
- Message queue backlog >100 → Alert system administrator
- EMR connection failure >1 hour → Critical alert

### 4.2 DICOM Monitoring

**Storage Metrics**:
- Studies received per day
- Storage usage (GB)
- Average study size
- Instance count per study

**Performance Metrics**:
- C-STORE latency (time per instance)
- C-FIND query response time
- WADO-RS frame retrieval time
- Webhook delivery time

**Alerts**:
- Storage usage >90% → Alert system administrator
- C-STORE failures >5% → Alert DICOM administrator
- Webhook failures >10% → Alert integration team

### 4.3 Troubleshooting Common Issues

**HL7 Issue: Messages stuck in queue**
- Check Mirth channel status (running/stopped)
- Check EMR connection (MLLP connection test)
- Review error logs for validation errors
- Restart Mirth Connect if necessary

**DICOM Issue: Images not received**
- Verify modality AE Title is configured in Orthanc
- Check network connectivity (ping, telnet to port 4242)
- Review Orthanc logs for C-STORE errors
- Verify modality is sending to correct IP/port

**Webhook Issue: Exam status not updating**
- Check Exam Service logs for webhook errors
- Verify webhook URL is accessible from Orthanc
- Check network connectivity between Orthanc and Exam Service
- Manually trigger webhook reconciliation job

---

## 5. Appendices

### 5.1 HL7 Encoding Characters

- **|** (pipe): Field separator
- **^** (caret): Component separator
- **&** (ampersand): Subcomponent separator
- **~** (tilde): Repetition separator
- **\\** (backslash): Escape character

### 5.2 HL7 Escape Sequences

- **\\F\\**: Field separator (|)
- **\\S\\**: Component separator (^)
- **\\T\\**: Subcomponent separator (&)
- **\\R\\**: Repetition separator (~)
- **\\E\\**: Escape character (\\)
- **\\.br\\**: Line break

### 5.3 DICOM Value Representations (VR)

- **AE**: Application Entity (max 16 chars)
- **AS**: Age String (4 chars, e.g., "045Y")
- **CS**: Code String (max 16 chars)
- **DA**: Date (8 chars, YYYYMMDD)
- **DS**: Decimal String
- **DT**: Date Time (26 chars, YYYYMMDDHHMMSS.FFFFFF&ZZXX)
- **IS**: Integer String
- **LO**: Long String (max 64 chars)
- **PN**: Person Name (max 64 chars per component)
- **SH**: Short String (max 16 chars)
- **TM**: Time (14 chars, HHMMSS.FFFFFF)
- **UI**: Unique Identifier (max 64 chars)
- **US**: Unsigned Short (16-bit integer)

### 5.4 HL7 Order Control Codes

- **NW**: New order
- **CA**: Cancel order request
- **OC**: Order canceled
- **SC**: Status changed
- **RE**: Observations/results to follow
- **XX**: Order changed, unsolicited

### 5.5 HL7 Result Status Codes

- **F**: Final result
- **P**: Preliminary result
- **C**: Corrected result
- **X**: Cannot be obtained
- **I**: In process

---

**End of Document**

---

## 6. AI Agent Endpoints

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

## 2. Comprehensive Environment Variables

### 2.1 Database Configuration (PostgreSQL)

| Variable Name | Description | Required | Default Value | Environment | Sensitive | Example Value |
|---------------|-------------|----------|---------------|-------------|-----------|---------------|
| `POSTGRES_HOST` | PostgreSQL server hostname | Yes | `localhost` | All | No | `postgres` (Docker), `ris-db.abc123.us-east-1.rds.amazonaws.com` (Production) |
| `POSTGRES_PORT` | PostgreSQL server port | No | `5432` | All | No | `5432` (Production), `4532` (Development) |
| `POSTGRES_DB` | PostgreSQL database name | No | `ris_db` | All | No | `ris_db` |
| `POSTGRES_USER` | PostgreSQL username | Yes | None | All | No | `ris_user` |
| `POSTGRES_PASSWORD` | PostgreSQL password | Yes | None | All | Yes | `SecurePassword123!` (Store in AWS Secrets Manager) |
| `POSTGRES_SSLMODE` | PostgreSQL SSL mode | No | `prefer` | Production | No | `verify-full` (Production), `disable` (Development) |
| `POSTGRES_MAX_CONNECTIONS` | Maximum database connections | No | `100` | All | No | `100` |
| `DB_POOL_SIZE` | Connection pool size | No | `20` | All | No | `20` |
| `DB_POOL_MAX_OVERFLOW` | Connection pool max overflow | No | `10` | All | No | `10` |
| `DB_POOL_TIMEOUT` | Connection pool timeout (seconds) | No | `30` | All | No | `30` |
| `DATABASE_URL` | Full PostgreSQL connection URL | No | Constructed | All | Yes | `postgresql://ris_user:password@postgres:5432/ris_db` |
| `ORTHANC_DB_HOST` | Orthanc PostgreSQL hostname | Yes | `postgres` | All | No | `postgres` |
| `ORTHANC_DB_PORT` | Orthanc PostgreSQL port | No | `5432` | All | No | `5432` |
| `ORTHANC_DB_NAME` | Orthanc PostgreSQL database | No | `orthanc_db` | All | No | `orthanc_db` |
| `ORTHANC_DB_USER` | Orthanc PostgreSQL username | Yes | None | All | No | `orthanc_user` |
| `ORTHANC_DB_PASSWORD` | Orthanc PostgreSQL password | Yes | None | All | Yes | `OrthanmcPassword456!` |

### 2.2 HL7 Broker Configuration (Mirth Connect)

| Variable Name | Description | Required | Default Value | Environment | Sensitive | Example Value |
|---------------|-------------|----------|---------------|-------------|-----------|---------------|
| `MIRTH_HOST` | Mirth Connect server hostname | Yes | `localhost` | All | No | `mirth` (Docker), `mirth.ris.local` |
| `MIRTH_MLLP_PORT` | Mirth MLLP listener port | No | `6661` | All | No | `6661` |
| `MIRTH_ADMIN_PORT` | Mirth web interface port | No | `8080` | All | No | `8080` |
| `MIRTH_ADMIN_USER` | Mirth admin username | Yes | None | All | No | `admin` |
| `MIRTH_ADMIN_PASSWORD` | Mirth admin password | Yes | None | All | Yes | `MirthAdmin123!` |
| `MIRTH_DB_HOST` | Mirth PostgreSQL hostname | Yes | `postgres` | All | No | `postgres` |
| `MIRTH_DB_NAME` | Mirth PostgreSQL database | No | `mirth_db` | All | No | `mirth_db` |
| `MIRTH_DB_USER` | Mirth PostgreSQL username | Yes | None | All | No | `mirth_user` |
| `MIRTH_DB_PASSWORD` | Mirth PostgreSQL password | Yes | None | All | Yes | `MirthDBPass789!` |
| `MIRTH_CHANNEL_ID_ORM` | Outbound order channel ID | No | None | All | No | `order-outbound-channel-001` |
| `MIRTH_CHANNEL_ID_ORU` | Outbound result channel ID | No | None | All | No | `result-outbound-channel-002` |
| `MIRTH_CHANNEL_ID_ADT` | Inbound patient registration channel ID | No | None | All | No | `adt-inbound-channel-003` |
| `MIRTH_CHANNEL_ID_ELIGIBILITY` | Eligibility query/response channel ID | No | None | All | No | `eligibility-channel-004` |
| `HL7_SENDING_FACILITY` | HL7 sending facility identifier | No | `RIS` | All | No | `RIS` |
| `HL7_SENDING_APPLICATION` | HL7 sending application identifier | No | `Enterprise_RIS_v1` | All | No | `Enterprise_RIS_v1` |
| `EMR_HL7_HOST` | External EMR HL7 hostname | No | None | Production/Staging | No | `emr.hospital.com` |
| `EMR_HL7_PORT` | External EMR HL7 port | No | `2575` | Production/Staging | No | `2575` |
| `EMR_HL7_TLS_ENABLED` | Enable TLS for EMR HL7 | No | `false` | Production/Staging | No | `true` |
| `EMR_HL7_CLIENT_CERT` | EMR HL7 client certificate path | No | None | Production/Staging | No | `/secrets/emr-client.crt` |
| `EMR_HL7_CLIENT_KEY` | EMR HL7 client key path | No | None | Production/Staging | Yes | `/secrets/emr-client.key` |

### 2.3 DICOM Server Configuration (Orthanc)

| Variable Name | Description | Required | Default Value | Environment | Sensitive | Example Value |
|---------------|-------------|----------|---------------|-------------|-----------|---------------|
| `ORTHANC_HOST` | Orthanc server hostname | Yes | `localhost` | All | No | `orthanc` (Docker), `orthanc.ris.local` |
| `ORTHANC_DICOM_PORT` | Orthanc DICOM listener port | No | `4242` | All | No | `4242` |
| `ORTHANC_HTTP_PORT` | Orthanc REST API port | No | `8042` | All | No | `8042` (Production), `4842` (Development) |
| `ORTHANC_USERNAME` | Orthanc REST API username | Yes | None | All | No | `orthanc` |
| `ORTHANC_PASSWORD` | Orthanc REST API password | Yes | None | All | Yes | `OrthanmcAPI456!` |
| `ORTHANC_AET` | Orthanc Application Entity Title | No | `ORTHANC` | All | No | `RIS_PACS` |
| `ORTHANC_AE_TITLE` | Alias for ORTHANC_AET | No | `RIS_PACS` | All | No | `RIS_PACS` |
| `ORTHANC_NAME` | Orthanc server display name | No | `ORTHANC` | All | No | `OUTPATIENT_RIS_ORTHANC` |
| `ORTHANC_STORAGE_DIR` | Orthanc DICOM storage directory | No | `/var/lib/orthanc/storage` | All | No | `/var/lib/orthanc/storage` |
| `ORTHANC_DICOMWEB_ENABLED` | Enable DICOMweb plugin | No | `true` | All | No | `true` |
| `ORTHANC_DICOMWEB_ROOT` | DICOMweb URL root path | No | `/dicom-web` | All | No | `/dicom-web` |
| `DICOM_MODALITIES` | Comma-separated modality configurations | No | None | All | No | `MRI_ROOM_1:192.168.1.100:4242,CT_ROOM_1:192.168.1.101:4242` |

### 2.4 Redis Configuration

| Variable Name | Description | Required | Default Value | Environment | Sensitive | Example Value |
|---------------|-------------|----------|---------------|-------------|-----------|---------------|
| `REDIS_HOST` | Redis server hostname | Yes | `localhost` | All | No | `redis` (Docker), `ris-cache.abc123.cache.amazonaws.com` (Production) |
| `REDIS_PORT` | Redis server port | No | `6379` | All | No | `6379` (Production), `4379` (Development) |
| `REDIS_PASSWORD` | Redis authentication password | No | None | Production/Staging | Yes | `RedisSecure123!` |
| `REDIS_DB` | Redis database number | No | `0` | All | No | `0` |
| `REDIS_SSL` | Enable Redis SSL/TLS | No | `false` | Production/Staging | No | `true` (Production), `false` (Development) |
| `REDIS_MAX_CONNECTIONS` | Maximum Redis connections | No | `50` | All | No | `50` |
| `REDIS_SESSION_TTL` | Session TTL in seconds | No | `3600` | All | No | `3600` (1 hour) |
| `REDIS_CLUSTER_ENABLED` | Enable Redis cluster mode | No | `false` | Production | No | `true` |
| `REDIS_CLUSTER_NODES` | Comma-separated Redis cluster nodes | No | None | Production | No | `redis-1:6379,redis-2:6379,redis-3:6379` |
| `ELASTICACHE_ENDPOINT` | AWS ElastiCache endpoint | No | None | Production | No | `ris-cache.abc123.cache.amazonaws.com` |
| `ELASTICACHE_PORT` | AWS ElastiCache port | No | `6379` | Production | No | `6379` |

### 2.5 External API Integration

| Variable Name | Description | Required | Default Value | Environment | Sensitive | Example Value |
|---------------|-------------|----------|---------------|-------------|-----------|---------------|
| `INSURANCE_ELIGIBILITY_API_URL` | Insurance eligibility API endpoint | Yes | Varies | All | No | `http://mockserver:1080/eligibility` (Dev), `https://api.changehealthcare.com/eligibility` (Prod) |
| `INSURANCE_ELIGIBILITY_API_KEY` | Insurance eligibility API key | Yes (Prod/Staging) | None | Staging/Production | Yes | `chc_live_key_abc123xyz` |
| `INSURANCE_ELIGIBILITY_TIMEOUT` | Eligibility API timeout (seconds) | No | `10` | All | No | `10` |
| `CHANGEHC_API_URL` | Change Healthcare API URL | No | None | Production/Staging | No | `https://api.changehealthcare.com/eligibility/v1` |
| `CHANGEHC_API_KEY` | Change Healthcare API key | Yes (Prod/Staging) | None | Production/Staging | Yes | `chc_api_key_xyz789` |
| `CHANGEHC_TIMEOUT` | Change Healthcare timeout (seconds) | No | `10` | All | No | `10` |
| `CHANGEHC_RETRY_COUNT` | Change Healthcare retry attempts | No | `3` | All | No | `3` |
| `VOICE_TO_TEXT_API_URL` | Voice transcription API endpoint | Yes | Varies | All | No | `http://mockserver:1080/transcribe` (Dev), `https://transcribe.us-east-1.amazonaws.com` (Prod) |
| `VOICE_TO_TEXT_API_KEY` | Voice transcription API key | Yes (Prod/Staging) | None | Staging/Production | Yes | AWS credentials |
| `AWS_TRANSCRIBE_REGION` | AWS Transcribe region | No | `us-east-1` | Production/Staging | No | `us-east-1` |
| `AWS_TRANSCRIBE_LANGUAGE` | AWS Transcribe language code | No | `en-US` | All | No | `en-US` |
| `AWS_TRANSCRIBE_SPECIALTY` | AWS Transcribe medical specialty | No | `RADIOLOGY` | All | No | `RADIOLOGY` |
| `AWS_TRANSCRIBE_VOCABULARY` | AWS Transcribe custom vocabulary | No | None | All | No | `radiology-terms` |
| `AWS_REGION` | AWS region for all services | No | `us-east-1` | Production/Staging | No | `us-east-1` |
| `AWS_ACCESS_KEY_ID` | AWS access key ID | Yes (Prod/Staging) | None | Production/Staging | Yes | `AKIAIOSFODNN7EXAMPLE` |
| `AWS_SECRET_ACCESS_KEY` | AWS secret access key | Yes (Prod/Staging) | None | Production/Staging | Yes | `wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY` |
| `AWS_S3_BUCKET` | S3 bucket for DICOM images | No | None | Production/Staging | No | `ris-dicom-images` |
| `AWS_S3_BACKUP_BUCKET` | S3 bucket for database backups | No | None | Production/Staging | No | `ris-db-backups` |
| `AWS_S3_AUDIT_BUCKET` | S3 bucket for audit log archives | No | None | Production/Staging | No | `ris-audit-archives` |
| `CLOUD_PROVIDER` | Cloud provider identifier | No | None | Production | No | `aws` |

### 2.6 AI Services Configuration

| Variable Name | Description | Required | Default Value | Environment | Sensitive | Example Value |
|---------------|-------------|----------|---------------|-------------|-----------|---------------|
| `APPROPRIATENESS_SERVICE_URL` | AI Appropriateness service URL | Yes | `http://appropriateness-service:5000` | All | No | `http://ai-appropriateness:5000` (Docker), `http://ai-appropriateness.ris.local:5000` |
| `APPROPRIATENESS_SERVICE_TIMEOUT` | Appropriateness service timeout (seconds) | No | `3` | All | No | `3` |
| `AI_APPROPRIATENESS_HOST` | Appropriateness service hostname | Yes | `ai-appropriateness` | All | No | `ai-appropriateness` |
| `AI_APPROPRIATENESS_PORT` | Appropriateness service port | No | `5000` | All | No | `5000` |
| `AI_APPROPRIATENESS_TIMEOUT` | Appropriateness timeout (seconds) | No | `3` | All | No | `3` |
| `AI_APPROPRIATENESS_CACHE_TTL` | Appropriateness cache TTL (seconds) | No | `86400` | All | No | `86400` (24 hours) |
| `TRIAGE_SERVICE_URL` | AI Triage service URL | Yes | `http://triage-service:5001` | All | No | `http://ai-triage:5001` (Docker) |
| `TRIAGE_SERVICE_TIMEOUT` | Triage service timeout (seconds) | No | `3` | All | No | `3` |
| `AI_TRIAGE_HOST` | Triage service hostname | Yes | `ai-triage` | All | No | `ai-triage` |
| `AI_TRIAGE_PORT` | Triage service port | No | `5001` | All | No | `5001` |
| `AI_TRIAGE_TIMEOUT` | Triage timeout (seconds) | No | `3` | All | No | `3` |
| `AI_TRIAGE_GPU_ENABLED` | Enable GPU for triage CV analysis | No | `false` | Production/Staging | No | `true` (if GPU available) |
| `AI_TRIAGE_MODEL_PATH` | Path to ICH detector model | No | `/models/ich_detector.pth` | All | No | `/models/ich_detector.pth` |
| `NLP_SERVICE_URL` | NLP Coding service URL | Yes | `http://nlp-service:5002` | All | No | `http://ai-nlp:5002` (Docker) |
| `NLP_SERVICE_TIMEOUT` | NLP service timeout (seconds) | No | `5` | All | No | `5` |
| `AI_NLP_HOST` | NLP service hostname | Yes | `ai-nlp` | All | No | `ai-nlp` |
| `AI_NLP_PORT` | NLP service port | No | `5002` | All | No | `5002` |
| `AI_NLP_TIMEOUT` | NLP timeout (seconds) | No | `5` | All | No | `5` |
| `AI_NLP_MODEL_PATH` | Path to BioBERT model | No | `/models/biobert-radiology` | All | No | `/models/biobert-radiology` |
| `AI_NLP_MAX_LENGTH` | BioBERT max token length | No | `512` | All | No | `512` |
| `AI_CACHE_ENABLED` | Enable AI result caching | No | `true` | All | No | `true` |
| `AI_CACHE_TTL` | AI cache TTL (seconds) | No | `86400` | All | No | `86400` (24 hours) |

### 2.7 JWT Authentication Configuration

| Variable Name | Description | Required | Default Value | Environment | Sensitive | Example Value |
|---------------|-------------|----------|---------------|-------------|-----------|---------------|
| `JWT_SECRET_KEY` | JWT secret key (for HS256) | No | None | All | Yes | `your-256-bit-secret-key-here` (Not used with RS256) |
| `JWT_ALGORITHM` | JWT signing algorithm | No | `RS256` | All | No | `RS256` (asymmetric), `HS256` (symmetric) |
| `JWT_PUBLIC_KEY_PATH` | Path to RSA public key PEM file | Yes (RS256) | None | All | No | `/secrets/jwt-public.pem` |
| `JWT_PRIVATE_KEY_PATH` | Path to RSA private key PEM file | Yes (RS256) | None | All | Yes | `/secrets/jwt-private.pem` |
| `JWT_ACCESS_TOKEN_EXPIRE_MINUTES` | Access token expiration (minutes) | No | `60` | All | No | `60` (1 hour) |
| `JWT_REFRESH_TOKEN_EXPIRE_DAYS` | Refresh token expiration (days) | No | `7` | All | No | `7` |
| `JWT_ISSUER` | JWT issuer claim | No | `ris-auth-service` | All | No | `ris-auth-service` |
| `JWT_AUDIENCE` | JWT audience claim | No | `ris-api` | All | No | `ris-api` |
| `SESSION_TIMEOUT_MINUTES` | Inactivity session timeout (minutes) | No | `15` | All | No | `15` |
| `SESSION_MAX_DURATION_HOURS` | Maximum session duration (hours) | No | `8` | All | No | `8` |
| `SESSION_SECRET_KEY` | Session management secret key | Yes | None | All | Yes | `session-secret-key-256-bit` |
| `MFA_ENABLED` | Enable multi-factor authentication | No | `true` | All | No | `true` |
| `MFA_ISSUER` | MFA TOTP issuer name | No | `RIS` | All | No | `Enterprise_RIS` |
| `MFA_BACKUP_CODE_COUNT` | Number of MFA backup codes | No | `10` | All | No | `10` |

### 2.8 Application Configuration

| Variable Name | Description | Required | Default Value | Environment | Sensitive | Example Value |
|---------------|-------------|----------|---------------|-------------|-----------|---------------|
| `APP_ENV` | Application environment | Yes | None | All | No | `development` / `staging` / `production` |
| `ENVIRONMENT` | Alias for APP_ENV | Yes | None | All | No | `development` / `staging` / `production` |
| `APP_NAME` | Application name | No | `Enterprise RIS` | All | No | `Enterprise RIS` |
| `APP_VERSION` | Application version | No | `1.0.0` | All | No | `1.0.0` |
| `DEBUG` | Enable debug mode | No | `false` | All | No | `true` (Development), `false` (Production) |
| `RELOAD_ON_CHANGE` | Enable auto-reload on code changes | No | `false` | Development | No | `true` (Development), `false` (Production) |
| `LOG_LEVEL` | Logging level | No | `INFO` | All | No | `DEBUG` / `INFO` / `WARNING` / `ERROR` / `CRITICAL` |
| `LOG_FORMAT` | Log output format | No | `json` | All | No | `json` (Production), `text` (Development) |
| `LOG_FILE_PATH` | Log file path | No | None | All | No | `/var/log/ris/app.log` |
| `LOG_ROTATION_SIZE` | Log file rotation size | No | `100MB` | All | No | `100MB` |
| `LOG_RETENTION_DAYS` | Log retention period (days) | No | `90` | All | No | `90` |
| `CORS_ORIGINS` | Comma-separated allowed CORS origins | No | `*` | All | No | `http://localhost:4200` (Dev), `https://ris.example.com,https://admin.example.com` (Prod) |
| `CORS_ALLOWED_ORIGINS` | Alias for CORS_ORIGINS | No | None | All | No | `https://portal.example.com,https://admin.example.com` |
| `CORS_ALLOW_CREDENTIALS` | Allow CORS credentials | No | `true` | All | No | `true` |
| `CORS_MAX_AGE` | CORS preflight cache time (seconds) | No | `3600` | All | No | `3600` |
| `API_RATE_LIMIT_PER_MINUTE` | API rate limit per user/minute | No | `1000` | All | No | `1000` (Development), `100` (Production) |
| `API_REQUEST_TIMEOUT` | API request timeout (seconds) | No | `30` | All | No | `30` |
| `ENABLE_API_DOCS` | Enable OpenAPI documentation | No | Varies | All | No | `true` (Development), `false` (Production) |
| `MOCK_EXTERNAL_APIS` | Use mock external APIs | No | `false` | Development | No | `true` (Development), `false` (Production) |
| `MOCKSERVER_HOST` | MockServer hostname | No | None | Development | No | `mock-server` |
| `MOCKSERVER_PORT` | MockServer port | No | `4080` | Development | No | `4080` |
| `VITE_API_URL` | Frontend API URL | No | None | Development | No | `http://localhost:8000` |
| `VITE_WS_URL` | Frontend WebSocket URL | No | None | Development | No | `ws://localhost:5005` |
| `VITE_DICOM_VIEWER_URL` | Frontend DICOM viewer URL | No | None | Development | No | `http://localhost:4842` |

### 2.9 Encryption & Security Configuration

| Variable Name | Description | Required | Default Value | Environment | Sensitive | Example Value |
|---------------|-------------|----------|---------------|-------------|-----------|---------------|
| `FERNET_ENCRYPTION_KEY` | Fernet encryption key for PHI | Yes | None | All | Yes | `32-byte-url-safe-base64-encoded-key=` (Generate with `Fernet.generate_key()`) |
| `ENCRYPTION_KEY_ID` | Encryption key identifier | No | None | All | No | `ris-fernet-key-2026` |
| `ENCRYPTION_KEY_ROTATION_DAYS` | Key rotation period (days) | No | `90` | All | No | `90` |
| `TLS_ENABLED` | Enable TLS/SSL | No | Varies | All | No | `false` (Development), `true` (Staging/Production) |
| `TLS_CERT_PATH` | TLS certificate file path | No | None | Production/Staging | No | `/secrets/tls-cert.pem` |
| `TLS_KEY_PATH` | TLS private key file path | No | None | Production/Staging | Yes | `/secrets/tls-key.pem` |
| `AUDIT_LOG_RETENTION_DAYS` | Audit log retention (days) | No | `2190` | All | No | `2190` (6 years for HIPAA compliance) |

### 2.10 Service-Specific Ports

| Variable Name | Description | Required | Default Value | Environment | Sensitive | Example Value |
|---------------|-------------|----------|---------------|-------------|-----------|---------------|
| `AUTH_SERVICE_PORT` | Auth service port | No | `5010` | All | No | `5010` |
| `PATIENT_SERVICE_PORT` | Patient service port | No | `5002` | All | No | `5002` |
| `ORDER_SERVICE_PORT` | Order service port | No | `5001` | All | No | `5001` |
| `SCHEDULING_SERVICE_PORT` | Scheduling service port | No | `5003` | All | No | `5003` |
| `EXAM_SERVICE_PORT` | Exam service port | No | `5004` | All | No | `5004` |
| `REPORTING_SERVICE_PORT` | Reporting service port | No | `5005` | All | No | `5005` |
| `BILLING_SERVICE_PORT` | Billing service port | No | `5006` | All | No | `5006` |
| `AI_APPROPRIATENESS_PORT` | AI Appropriateness service port | No | `5000` | All | No | `5000` |
| `AI_TRIAGE_PORT` | AI Triage service port | No | `5001` | All | No | `5001` |
| `AI_NLP_PORT` | AI NLP Coding service port | No | `5002` | All | No | `5002` |
| `KONG_ADMIN_PORT` | Kong API Gateway admin port | No | `8001` | All | No | `8001` |
| `KONG_PROXY_PORT` | Kong API Gateway proxy port | No | `8000` | All | No | `8000` |
| `KONG_PROXY_SSL_PORT` | Kong API Gateway SSL port | No | `8443` | All | No | `8443` |
| `KONG_RATE_LIMIT` | Kong rate limit (requests/min) | No | `100` | All | No | `100` |

### 2.11 AWS Production Configuration

| Variable Name | Description | Required | Default Value | Environment | Sensitive | Example Value |
|---------------|-------------|----------|---------------|-------------|-----------|---------------|
| `RDS_ENDPOINT` | AWS RDS database endpoint | No | None | Production | No | `ris-db.abc123.us-east-1.rds.amazonaws.com` |
| `RDS_PORT` | AWS RDS port | No | `5432` | Production | No | `5432` |
| `RDS_MULTI_AZ` | AWS RDS multi-AZ enabled | No | `false` | Production | No | `true` |
| `RDS_READ_REPLICA_ENDPOINT` | AWS RDS read replica endpoint | No | None | Production | No | `ris-db-read.abc123.us-east-1.rds.amazonaws.com` |
| `ECS_CLUSTER_NAME` | AWS ECS cluster name | No | None | Production | No | `ris-production` |
| `EKS_CLUSTER_NAME` | AWS EKS cluster name | No | None | Production | No | `ris-k8s-production` |
| `ECS_TASK_ROLE_ARN` | AWS ECS task IAM role ARN | No | None | Production | No | `arn:aws:iam::123456789012:role/ris-ecs-task-role` |
| `PROMETHEUS_ENDPOINT` | Prometheus monitoring endpoint | No | None | Production/Staging | No | `http://prometheus:9090` |
| `GRAFANA_ENDPOINT` | Grafana dashboard endpoint | No | None | Production/Staging | No | `http://grafana:3000` |
| `CLOUDWATCH_LOG_GROUP` | AWS CloudWatch log group | No | None | Production | No | `/aws/ecs/ris-production` |

### 2.12 Message Queue Configuration

| Variable Name | Description | Required | Default Value | Environment | Sensitive | Example Value |
|---------------|-------------|----------|---------------|-------------|-----------|---------------|
| `RABBITMQ_HOST` | RabbitMQ server hostname | No | `localhost` | All | No | `rabbitmq` (Docker) |
| `RABBITMQ_PORT` | RabbitMQ server port | No | `5672` | All | No | `5672` |
| `RABBITMQ_USERNAME` | RabbitMQ username | No | `guest` | All | No | `ris_user` |
| `RABBITMQ_PASSWORD` | RabbitMQ password | No | `guest` | All | Yes | `RabbitMQPass123!` |
| `RABBITMQ_VHOST` | RabbitMQ virtual host | No | `/` | All | No | `/ris` |

---

## 3. Environment Variable Summary by Environment

### Development Environment
- Use local services (localhost, Docker containers)
- Mock external APIs enabled
- Debug logging enabled
- TLS disabled for simplicity
- Default passwords acceptable (not production)
- API documentation enabled

**Key Settings:**
```bash
ENVIRONMENT=development
DEBUG=true
MOCK_EXTERNAL_APIS=true
TLS_ENABLED=false
ENABLE_API_DOCS=true
LOG_LEVEL=DEBUG
```

### Staging Environment
- Use cloud services (AWS RDS, ElastiCache)
- Real external API integrations
- Production-like configuration
- TLS enabled
- Real secrets from AWS Secrets Manager
- Limited API documentation access

**Key Settings:**
```bash
ENVIRONMENT=staging
DEBUG=false
MOCK_EXTERNAL_APIS=false
TLS_ENABLED=true
ENABLE_API_DOCS=true
LOG_LEVEL=INFO
```

### Production Environment
- Fully managed cloud services
- Multi-AZ databases for high availability
- TLS/SSL everywhere
- All secrets from AWS Secrets Manager
- API documentation disabled
- Audit logging with 6-year retention
- Rate limiting enforced

**Key Settings:**
```bash
ENVIRONMENT=production
DEBUG=false
MOCK_EXTERNAL_APIS=false
TLS_ENABLED=true
ENABLE_API_DOCS=false
LOG_LEVEL=INFO
RDS_MULTI_AZ=true
```

---

## 4. Security Best Practices

### Secret Management
1. **Never commit secrets to version control**
2. Use AWS Secrets Manager or HashiCorp Vault for production
3. Use environment-specific `.env` files for development (git-ignored)
4. Rotate encryption keys every 90 days
5. Use IAM roles for AWS service authentication when possible

### Encryption Requirements
1. **At Rest:**
   - RDS encryption enabled (AES-256)
   - Field-level encryption for PHI (Fernet AES-256)
   - S3 server-side encryption with AWS KMS
   
2. **In Transit:**
   - TLS 1.3 for all API communication
   - PostgreSQL SSL mode: verify-full (production)
   - Redis SSL enabled (production)
   - DICOM TLS for image transmission

### HIPAA Compliance
1. Audit log retention: 6 years (2,190 days)
2. PHI field-level encryption required
3. Access logging for all PHI views/modifications
4. MFA required for privileged roles (RADIOLOGIST, PRACTICE_MANAGER, SYSTEM_ADMINISTRATOR)
5. Session timeout: 15 minutes inactivity, 8 hours maximum

---

## 5. Quick Start Environment Files

### Development `.env` Example

```bash
# Environment
ENVIRONMENT=development
DEBUG=true
MOCK_EXTERNAL_APIS=true

# Database
POSTGRES_HOST=postgres
POSTGRES_PORT=4532
POSTGRES_DB=ris_db
POSTGRES_USER=ris_user
POSTGRES_PASSWORD=dev_password_123

# Redis
REDIS_HOST=redis
REDIS_PORT=4379
REDIS_PASSWORD=dev_redis_pass

# Orthanc
ORTHANC_HOST=orthanc
ORTHANC_HTTP_PORT=4842
ORTHANC_USERNAME=orthanc
ORTHANC_PASSWORD=dev_orthanc_pass

# Mirth
MIRTH_HOST=mirth
MIRTH_ADMIN_USER=admin
MIRTH_ADMIN_PASSWORD=dev_mirth_pass

# AI Services
AI_APPROPRIATENESS_HOST=ai-appropriateness
AI_APPROPRIATENESS_PORT=5000
AI_TRIAGE_HOST=ai-triage
AI_TRIAGE_PORT=5001
AI_NLP_HOST=ai-nlp
AI_NLP_PORT=5002

# JWT
JWT_ALGORITHM=RS256
JWT_PRIVATE_KEY_PATH=/secrets/jwt-private.pem
JWT_PUBLIC_KEY_PATH=/secrets/jwt-public.pem

# Encryption
FERNET_ENCRYPTION_KEY=generate_with_fernet_generate_key

# Application
LOG_LEVEL=DEBUG
CORS_ORIGINS=http://localhost:4200
ENABLE_API_DOCS=true
```

### Production `.env` Example (Secrets via AWS Secrets Manager)

```bash
# Environment
ENVIRONMENT=production
DEBUG=false
MOCK_EXTERNAL_APIS=false

# Database (RDS)
POSTGRES_HOST=${RDS_ENDPOINT}
POSTGRES_PORT=5432
POSTGRES_DB=ris_db
POSTGRES_USER=${SECRET:ris-db-username}
POSTGRES_PASSWORD=${SECRET:ris-db-password}
POSTGRES_SSLMODE=verify-full

# Redis (ElastiCache)
REDIS_HOST=${ELASTICACHE_ENDPOINT}
REDIS_PORT=6379
REDIS_PASSWORD=${SECRET:redis-password}
REDIS_SSL=true

# External APIs
CHANGEHC_API_KEY=${SECRET:changehc-api-key}
AWS_ACCESS_KEY_ID=${SECRET:aws-access-key}
AWS_SECRET_ACCESS_KEY=${SECRET:aws-secret-key}

# AI Services
AI_APPROPRIATENESS_HOST=ai-appropriateness.ris.internal
AI_TRIAGE_HOST=ai-triage.ris.internal
AI_NLP_HOST=ai-nlp.ris.internal
AI_TRIAGE_GPU_ENABLED=true

# JWT
JWT_ALGORITHM=RS256
JWT_PRIVATE_KEY_PATH=/secrets/jwt-private.pem
JWT_PUBLIC_KEY_PATH=/secrets/jwt-public.pem

# Encryption
FERNET_ENCRYPTION_KEY=${SECRET:fernet-encryption-key}

# Security
TLS_ENABLED=true
MFA_ENABLED=true
AUDIT_LOG_RETENTION_DAYS=2190

# Application
LOG_LEVEL=INFO
LOG_FORMAT=json
CORS_ORIGINS=https://ris.example.com,https://admin.example.com
ENABLE_API_DOCS=false
API_RATE_LIMIT_PER_MINUTE=100
```

---

## 6. Generating Required Keys

### Fernet Encryption Key (PHI Field Encryption)
```python
from cryptography.fernet import Fernet

# Generate key
key = Fernet.generate_key()
print(key.decode())
# Example output: YZBmYnNX4kpXGR5jF4C-N4rqL0R1_zT3qZT1XmPXYwM=
```

### RSA Key Pair (JWT Signing)
```bash
# Generate private key (2048-bit)
openssl genrsa -out jwt-private.pem 2048

# Extract public key
openssl rsa -in jwt-private.pem -pubout -out jwt-public.pem

# Display public key
cat jwt-public.pem
```

### Session Secret Key
```python
import secrets

# Generate 256-bit secret key
secret_key = secrets.token_urlsafe(32)
print(secret_key)
# Example output: qL9p7X-8w3vYtB2nZ5mK1jH6gF4dC3eR2aT1sQ0pO8N
```

---

**End of Document**

---

## 7. Error Codes & HTTP Status Conventions

### HTTP Status Codes

The API uses standard HTTP status codes to indicate success or failure:

| Status Code | Name | Description | When to Use |
|-------------|------|-------------|-------------|
| **200** | OK | Successful GET/PUT request | Resource retrieved or updated successfully |
| **201** | Created | Successful POST request | Resource created successfully |
| **204** | No Content | Successful DELETE request | Resource deleted successfully |
| **400** | Bad Request | Invalid request parameters | Validation errors, malformed JSON, missing required fields |
| **401** | Unauthorized | Missing or invalid authentication | No token, expired token, invalid signature |
| **403** | Forbidden | Insufficient permissions | Valid token but lacks required permission |
| **404** | Not Found | Resource not found | Requested resource does not exist |
| **409** | Conflict | Resource conflict | Duplicate MRN, accession number collision |
| **422** | Unprocessable Entity | Business logic validation failed | Order score too low, invalid status transition |
| **429** | Too Many Requests | Rate limit exceeded | User exceeded requests per minute quota |
| **500** | Internal Server Error | Server-side error | Unhandled exception, database connection failure |
| **503** | Service Unavailable | Service temporarily unavailable | Maintenance mode, database down |

### Error Response Schema

All error responses follow a consistent JSON schema:

```json
{
  "error": "ErrorCode",
  "message": "Human-readable error message",
  "details": {
    "field": "field_name",
    "constraint": "validation_rule",
    "additional_context": "value"
  },
  "timestamp": "2026-04-30T14:30:00Z",
  "request_id": "uuid"
}
```

### Common Error Codes

| Error Code | HTTP Status | Description | Resolution |
|------------|-------------|-------------|------------|
| `ValidationError` | 400 | Request validation failed | Check request body against schema, ensure all required fields present |
| `Unauthorized` | 401 | Authentication failed | Obtain valid JWT token via `/auth/login` |
| `TokenExpired` | 401 | JWT token expired | Refresh token via `/auth/refresh` |
| `Forbidden` | 403 | Insufficient permissions | Check user role and required permissions |
| `NotFound` | 404 | Resource not found | Verify resource ID exists in database |
| `DuplicateMRN` | 409 | Patient MRN already exists | Use existing patient or update MRN |
| `DuplicateAccession` | 409 | Accession number collision | System auto-generates, retry request |
| `InvalidStatusTransition` | 422 | Status change not allowed | Check valid transitions for current status |
| `LowAppropriatenessScore` | 422 | Order score < 7 without override | Provide `override_justification` field |
| `RateLimitExceeded` | 429 | Too many requests | Wait for rate limit reset (see X-RateLimit-Reset header) |
| `InternalServerError` | 500 | Unhandled server error | Contact system administrator |
| `DatabaseError` | 500 | Database connection failed | Check database connectivity, retry |
| `ServiceUnavailable` | 503 | Service temporarily down | Retry with exponential backoff |

---

## 8. Environment Variables



---

## 9. Rate Limiting

### Rate Limits by Role

API rate limits are enforced per user based on their role:

| Role | Requests per Minute | Burst Allowance | Description |
|------|---------------------|-----------------|-------------|
| **SYSTEM_ADMINISTRATOR** | 10,000 | 15,000 | System maintenance and monitoring |
| **PRACTICE_MANAGER** | 5,000 | 7,500 | Administrative dashboard and reports |
| **RADIOLOGIST** | 1,000 | 1,500 | Report reading and signing |
| **BILLING_SPECIALIST** | 500 | 750 | Charge capture and coding |
| **TECHNOLOGIST** | 300 | 450 | Exam documentation |
| **FRONT_DESK_ADMIN** | 200 | 300 | Patient registration and scheduling |
| **REFERRING_PHYSICIAN** | 100 | 150 | Order creation |

**Burst Allowance**: Temporary buffer for short traffic spikes (resets every 5 minutes)

### Rate Limit Headers

All API responses include rate limit headers:

```
X-RateLimit-Limit: 1000
X-RateLimit-Remaining: 856
X-RateLimit-Reset: 1714493400
X-RateLimit-Window: 60
```

| Header | Type | Description |
|--------|------|-------------|
| `X-RateLimit-Limit` | integer | Maximum requests allowed per window |
| `X-RateLimit-Remaining` | integer | Requests remaining in current window |
| `X-RateLimit-Reset` | integer | Unix timestamp when limit resets |
| `X-RateLimit-Window` | integer | Window size in seconds (always 60) |

### 429 Response When Exceeded

When rate limit is exceeded, the API returns:

```json
{
  "error": "RateLimitExceeded",
  "message": "Rate limit exceeded. Maximum 1000 requests per minute.",
  "details": {
    "limit": 1000,
    "window": "60 seconds",
    "reset_at": "2026-04-30T14:31:00Z",
    "retry_after": 45
  },
  "timestamp": "2026-04-30T14:30:15Z"
}
```

**Response Headers:**
```
HTTP/1.1 429 Too Many Requests
X-RateLimit-Limit: 1000
X-RateLimit-Remaining: 0
X-RateLimit-Reset: 1714493460
Retry-After: 45
```

### Exemptions

The following endpoints are exempt from rate limiting:

- `GET /health` - Health check endpoint
- `GET /metrics` - Prometheus metrics endpoint
- `GET /api/v1/status` - System status endpoint

---

## 10. HIPAA Compliance & Security

### PHI Field Encryption

Protected Health Information (PHI) fields are encrypted at rest using Fernet AES-256:

**Encrypted Fields:**

| Field | Table | Reason | Displayed As |
|-------|-------|--------|--------------|
| `ssn` | patients | Highly sensitive identifier | `***-**-1234` (last 4 digits) |
| `policy_number` | insurance | Insurance identifier | `****3456` (last 4 digits) |
| `drivers_license` | patients | Government ID | `****5678` (last 4 digits) |
| `credit_card` | payments | Payment method | `****4567` (last 4 digits) |

**Encryption Method:**
- **Algorithm**: Fernet (symmetric encryption)
- **Key Size**: AES-256
- **Key Rotation**: Quarterly (automated)
- **Key Storage**: AWS KMS (production), local keyfile (development)

### Audit Logging

All PHI access and modifications are logged for HIPAA compliance:

**Audit Log Schema:**
```sql
CREATE TABLE audit_logs (
    log_id UUID PRIMARY KEY,
    user_id UUID REFERENCES users(user_id),
    action VARCHAR(50) NOT NULL,
    resource_type VARCHAR(50) NOT NULL,
    resource_id UUID NOT NULL,
    phi_flag BOOLEAN DEFAULT FALSE,
    ip_address VARCHAR(45),
    user_agent TEXT,
    request_id UUID,
    changes JSONB,
    timestamp TIMESTAMP DEFAULT NOW()
);
```

**Logged Actions:**

| Action | Resource Type | PHI Flag | Retention |
|--------|---------------|----------|-----------|
| `CREATE` | ORDER, PATIENT, REPORT | Yes | 6 years |
| `READ` | ORDER, PATIENT, REPORT, EXAM | Yes | 6 years |
| `UPDATE` | ORDER, PATIENT, REPORT | Yes | 6 years |
| `DELETE` | ORDER, PATIENT, REPORT | Yes | 6 years |
| `SIGN` | REPORT | Yes | 6 years |
| `LOGIN` | USER | No | 1 year |
| `LOGOUT` | USER | No | 1 year |
| `EXPORT` | REPORT, STUDY | Yes | 6 years |

**Retention Policy:**
- **PHI Access Logs**: 6 years (HIPAA requirement)
- **Authentication Logs**: 1 year
- **System Logs**: 90 days
- **Archive**: S3 Glacier for long-term storage

### TLS 1.3 for All Communications

All API communications must use TLS 1.3:

**TLS Configuration:**
- **Minimum Version**: TLS 1.3
- **Cipher Suites**: 
  - `TLS_AES_256_GCM_SHA384`
  - `TLS_CHACHA20_POLY1305_SHA256`
  - `TLS_AES_128_GCM_SHA256`
- **Certificate**: Let's Encrypt (auto-renewal)
- **HSTS**: Enabled (max-age=31536000)

### Data Masking in API Responses

Sensitive fields are masked in API responses:

| Field | Original | Masked | When Unmasked |
|-------|----------|--------|---------------|
| SSN | `123-45-6789` | `***-**-6789` | Never via API |
| Policy Number | `ABC12345678` | `****5678` | Never via API |
| Credit Card | `4111-1111-1111-1111` | `****1111` | Never via API |
| Phone | `555-1234-5678` | `***-****-5678` | With `patients:phi` permission |
| Email | `john.doe@example.com` | `j***@example.com` | With `patients:phi` permission |

### Session Timeout

Sessions automatically expire based on user role and activity:

| User Type | Inactivity Timeout | Absolute Timeout | Action |
|-----------|-------------------|------------------|--------|
| **Privileged** (RADIOLOGIST, PRACTICE_MANAGER, SYSTEM_ADMINISTRATOR) | 15 minutes | 8 hours | Force logout |
| **Standard** (All others) | 30 minutes | 12 hours | Force logout |
| **API Token** | N/A | 60 minutes | Token expires |

### Password Complexity Requirements

Passwords must meet the following criteria:

- **Minimum Length**: 12 characters
- **Maximum Length**: 128 characters
- **Required Character Types**:
  - At least 1 uppercase letter (A-Z)
  - At least 1 lowercase letter (a-z)
  - At least 1 digit (0-9)
  - At least 1 special character (!@#$%^&*)
- **Prohibited**:
  - Common passwords (checked against list of 10,000 common passwords)
  - User's name, email, or username
  - Sequential characters (e.g., '123456', 'abcdef')
  - Repeated characters (e.g., 'aaaa', '1111')
- **Password History**: Cannot reuse last 5 passwords
- **Expiration**: 90 days for privileged users, 180 days for standard users

### MFA for Privileged Roles

Multi-Factor Authentication is required for:

- **RADIOLOGIST**: Report signing is legally binding
- **PRACTICE_MANAGER**: Access to financial and administrative data
- **SYSTEM_ADMINISTRATOR**: System-wide access and configuration

**MFA Methods:**
1. **TOTP (Preferred)**: Time-based One-Time Password (Google Authenticator, Authy)
2. **SMS**: Fallback method (less secure, US phone numbers only)
3. **Email**: Fallback method (less secure)

### Security Headers

All API responses include security headers:

```
Strict-Transport-Security: max-age=31536000; includeSubDomains; preload
Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'
X-Frame-Options: DENY
X-Content-Type-Options: nosniff
X-XSS-Protection: 1; mode=block
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: geolocation=(), microphone=(), camera=()
```

### HIPAA Compliance Checklist

✅ **Technical Safeguards:**
- Unique user identification (user_id UUID)
- Emergency access procedure (break-glass accounts)
- Automatic logoff (15-30 minute timeout)
- Encryption and decryption (Fernet AES-256)

✅ **Physical Safeguards:**
- Facility access controls (AWS data center)
- Workstation security (role-based access)
- Device and media controls (encrypted backups)

✅ **Administrative Safeguards:**
- Security management process (audit logs)
- Workforce security (role-based training)
- Information access management (RBAC)
- Security awareness and training (annual certification)
- Security incident procedures (incident response plan)
- Contingency plan (disaster recovery)
- Business associate agreements (vendor contracts)

✅ **Documentation:**
- Policies and procedures (security policy document)
- Action, activity, or assessment documentation (audit logs)
- 6-year retention (automated archival)

---

## End of Document

**Document Statistics:**
- **Total Services**: 10 (7 core + 3 AI)
- **Total Endpoints**: 43 REST + 1 WebSocket
- **HL7 Messages**: 4 message types
- **DICOM Protocols**: 4 integration methods
- **Environment Variables**: 100+ configuration parameters
- **Security Controls**: HIPAA compliant with PHI encryption

**Revision History:**
- **v1.0** (2026-04-30): Initial comprehensive specification consolidation

**Contact:**
- **System Architect**: Bob (bob@example.com)
- **Project Manager**: Sarah (sarah@example.com)
- **Security Officer**: Mike (mike@example.com)
