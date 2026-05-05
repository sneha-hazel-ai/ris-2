# API Specification: Enterprise Radiology Information System (RIS)

**Document Version:** 1.0  
**Date:** May 5, 2026  
**Author:** Bob (System Architect)  
**Status:** Draft  
**Project:** Enterprise RIS - AI-Native, Cloud-First Radiology Information System

---

## Table of Contents

1. [API Contracts](#1-api-contracts)
2. [Data Models & Database Schema](#2-data-models--database-schema)
3. [External Dependencies & Integrations](#3-external-dependencies--integrations)
4. [Environment Variables](#4-environment-variables)
5. [Open Questions](#5-open-questions)

---

## 1. API Contracts

### 1.1 Authentication & Authorization

All REST API endpoints require OAuth 2.0 JWT authentication unless specified otherwise.

**Authentication Flow:**
```
POST /api/auth/login
Request: { "username": "string", "password": "string", "mfa_code": "string" }
Response: { "access_token": "string", "refresh_token": "string", "expires_in": 900 }
```

**Token Refresh:**
```
POST /api/auth/refresh
Request: { "refresh_token": "string" }
Response: { "access_token": "string", "expires_in": 900 }
```

**Headers Required:**
- `Authorization: Bearer {access_token}`
- `Content-Type: application/json`
- `X-Organization-ID: {organization_id}` (for multi-tenant isolation)

**Rate Limiting:**
- 100 requests per minute per API key for authenticated endpoints
- 10 requests per minute for authentication endpoints

### 1.2 Journey 1: Order Entry (Referring Physician Portal)

#### POST /api/orders
Create new imaging order with AI appropriateness check.

**Request:**
```json
{
  "patient_id": "uuid",
  "ordering_physician_id": "uuid",
  "ordering_physician_npi": "string",
  "exam_code": "string",
  "exam_type": "CT_HEAD|MRI_SPINE|XRAY_CHEST|US_ABDOMEN|...",
  "clinical_indication": "string",
  "priority_level": "ROUTINE|URGENT|STAT",
  "scheduled_date": "2026-05-10T14:00:00Z",
  "patient_age": 45,
  "patient_sex": "M|F|O"
}
```

**Response 201 Created:**
```json
{
  "order_id": "uuid",
  "accession_number": "string",
  "patient_id": "uuid",
  "exam_type": "string",
  "clinical_indication": "string",
  "appropriateness_score": 7,
  "appropriateness_rationale": "CT Head without contrast is appropriate for evaluation of headache with focal neurological findings. Score: 7 (Usually Appropriate).",
  "alternative_exams": ["MRI_HEAD", "CT_HEAD_WITH_CONTRAST"],
  "order_status": "NEW",
  "order_date": "2026-05-05T10:30:00Z",
  "scheduled_date": "2026-05-10T14:00:00Z",
  "created_at": "2026-05-05T10:30:00Z"
}
```

**Response 400 Bad Request:**
```json
{
  "error": "VALIDATION_ERROR",
  "message": "Invalid exam_type or missing required fields",
  "details": ["exam_code is required", "clinical_indication must be at least 10 characters"]
}
```

**Response 503 Service Unavailable:**
```json
{
  "error": "AI_SERVICE_UNAVAILABLE",
  "message": "Appropriateness check service unavailable. Order created without AI scoring.",
  "order_id": "uuid",
  "appropriateness_score": null
}
```

#### GET /api/orders/{id}
Get order details.

**Response 200 OK:**
```json
{
  "order_id": "uuid",
  "accession_number": "string",
  "patient": {
    "patient_id": "uuid",
    "mrn": "string",
    "first_name": "string",
    "last_name": "string",
    "date_of_birth": "1980-03-15",
    "sex": "M"
  },
  "ordering_physician": {
    "provider_id": "uuid",
    "npi": "string",
    "first_name": "string",
    "last_name": "string",
    "specialty": "string"
  },
  "exam_type": "string",
  "exam_code": "string",
  "clinical_indication": "string",
  "priority_level": "ROUTINE",
  "appropriateness_score": 7,
  "appropriateness_rationale": "string",
  "order_status": "SCHEDULED",
  "order_date": "2026-05-05T10:30:00Z",
  "scheduled_date": "2026-05-10T14:00:00Z",
  "hl7_orm_message": "base64_encoded_hl7_message",
  "created_at": "2026-05-05T10:30:00Z",
  "updated_at": "2026-05-05T11:00:00Z"
}
```

#### GET /api/orders/{id}/status
Get order status with timeline.

**Response 200 OK:**
```json
{
  "order_id": "uuid",
  "accession_number": "string",
  "current_status": "IN_PROGRESS",
  "status_timeline": [
    {
      "status": "NEW",
      "timestamp": "2026-05-05T10:30:00Z",
      "user": "Dr. Smith"
    },
    {
      "status": "SCHEDULED",
      "timestamp": "2026-05-05T11:00:00Z",
      "user": "Front Desk"
    },
    {
      "status": "IN_PROGRESS",
      "timestamp": "2026-05-10T14:05:00Z",
      "user": "Tech Johnson"
    }
  ],
  "scheduled_exam": {
    "scheduled_exam_id": "uuid",
    "scheduled_datetime": "2026-05-10T14:00:00Z",
    "room": "CT1",
    "technologist": "Johnson, Mike"
  }
}
```

#### PUT /api/orders/{id}
Update order details.

**Request:**
```json
{
  "clinical_indication": "string (optional)",
  "priority_level": "ROUTINE|URGENT|STAT (optional)",
  "scheduled_date": "2026-05-15T09:00:00Z (optional)"
}
```

**Response 200 OK:** (same as GET /api/orders/{id})

#### GET /api/orders
List orders with filters.

**Query Parameters:**
- `patient_id` (optional) - Filter by patient
- `status` (optional) - Filter by order status (NEW, SCHEDULED, IN_PROGRESS, COMPLETED, CANCELLED)
- `from_date` (optional) - Filter orders from date (ISO 8601)
- `to_date` (optional) - Filter orders to date (ISO 8601)
- `ordering_physician_id` (optional) - Filter by physician
- `page` (default: 1) - Page number
- `page_size` (default: 20, max: 100) - Results per page

**Response 200 OK:**
```json
{
  "orders": [
    {
      "order_id": "uuid",
      "accession_number": "string",
      "patient_name": "string",
      "patient_mrn": "string",
      "exam_type": "string",
      "order_status": "SCHEDULED",
      "order_date": "2026-05-05T10:30:00Z",
      "scheduled_date": "2026-05-10T14:00:00Z"
    }
  ],
  "pagination": {
    "page": 1,
    "page_size": 20,
    "total_pages": 5,
    "total_count": 98
  }
}
```

### 1.3 Journey 2: Scheduling (Front Desk)

#### POST /api/schedules
Schedule exam with AI optimization and conflict detection.

**Request:**
```json
{
  "order_id": "uuid",
  "patient_id": "uuid",
  "room_id": "uuid",
  "scheduled_datetime": "2026-05-10T14:00:00Z",
  "duration_minutes": 30,
  "technologist_id": "uuid (optional)",
  "notes": "string (optional)"
}
```

**Response 201 Created:**
```json
{
  "scheduled_exam_id": "uuid",
  "order_id": "uuid",
  "patient_id": "uuid",
  "room": {
    "room_id": "uuid",
    "room_name": "CT1",
    "modality_type": "CT",
    "dicom_ae_title": "CT1_AE"
  },
  "scheduled_datetime": "2026-05-10T14:00:00Z",
  "duration_minutes": 30,
  "technologist": {
    "user_id": "uuid",
    "name": "Johnson, Mike"
  },
  "exam_status": "SCHEDULED",
  "ai_optimization_applied": true,
  "ai_suggestions": {
    "optimal_time": "2026-05-10T14:00:00Z",
    "alternative_slots": ["2026-05-10T15:00:00Z", "2026-05-10T16:00:00Z"],
    "utilization_score": 0.85
  },
  "hl7_siu_sent": true,
  "created_at": "2026-05-05T11:00:00Z"
}
```

**Response 409 Conflict:**
```json
{
  "error": "SCHEDULING_CONFLICT",
  "message": "Time slot already booked or technologist unavailable",
  "conflicts": [
    {
      "type": "ROOM_CONFLICT",
      "room_id": "uuid",
      "conflicting_exam_id": "uuid",
      "time_range": "2026-05-10T14:00:00Z to 2026-05-10T14:30:00Z"
    }
  ],
  "suggested_alternatives": ["2026-05-10T15:00:00Z", "2026-05-10T16:00:00Z"]
}
```

#### GET /api/schedules
Get scheduling calendar with availability.

**Query Parameters:**
- `date` (required) - Date to view (YYYY-MM-DD)
- `room_id` (optional) - Filter by specific room
- `modality_type` (optional) - Filter by modality (CT, MRI, XRAY, US)
- `view_type` (optional) - day|week|month (default: day)

**Response 200 OK:**
```json
{
  "date": "2026-05-10",
  "rooms": [
    {
      "room_id": "uuid",
      "room_name": "CT1",
      "modality_type": "CT",
      "scheduled_exams": [
        {
          "scheduled_exam_id": "uuid",
          "patient_name": "Doe, John",
          "patient_mrn": "MRN12345",
          "exam_type": "CT Head",
          "scheduled_datetime": "2026-05-10T14:00:00Z",
          "duration_minutes": 30,
          "exam_status": "SCHEDULED"
        }
      ],
      "available_slots": [
        {
          "start_time": "2026-05-10T08:00:00Z",
          "end_time": "2026-05-10T08:30:00Z",
          "duration_minutes": 30
        },
        {
          "start_time": "2026-05-10T09:00:00Z",
          "end_time": "2026-05-10T09:30:00Z",
          "duration_minutes": 30
        }
      ],
      "utilization_percentage": 75
    }
  ]
}
```

#### PUT /api/schedules/{id}
Update scheduled exam.

**Request:**
```json
{
  "scheduled_datetime": "2026-05-10T15:00:00Z (optional)",
  "room_id": "uuid (optional)",
  "technologist_id": "uuid (optional)",
  "notes": "string (optional)"
}
```

**Response 200 OK:** (same as POST /api/schedules)

#### PUT /api/schedules/{id}/checkin
Patient check-in.

**Request:**
```json
{
  "checkin_datetime": "2026-05-10T13:50:00Z",
  "consent_signed": true,
  "insurance_verified": true,
  "notes": "string (optional)"
}
```

**Response 200 OK:**
```json
{
  "scheduled_exam_id": "uuid",
  "exam_status": "CHECKED_IN",
  "checkin_datetime": "2026-05-10T13:50:00Z",
  "consent_signed": true,
  "insurance_verified": true,
  "ready_for_exam": true
}
```

#### DELETE /api/schedules/{id}
Cancel appointment.

**Request:**
```json
{
  "cancellation_reason": "string",
  "notify_patient": true,
  "notify_physician": true
}
```

**Response 200 OK:**
```json
{
  "scheduled_exam_id": "uuid",
  "exam_status": "CANCELLED",
  "cancellation_reason": "string",
  "cancelled_at": "2026-05-09T10:00:00Z",
  "cancelled_by": "uuid",
  "notifications_sent": {
    "patient": true,
    "physician": true,
    "hl7_siu_cancellation_sent": true
  }
}
```

#### GET /api/insurance/eligibility
Insurance eligibility check (HL7 270/271).

**Query Parameters:**
- `patient_id` (required) - Patient UUID
- `insurance_id` (required) - Insurance UUID
- `service_date` (required) - Date of service (YYYY-MM-DD)

**Response 200 OK:**
```json
{
  "eligible": true,
  "insurance": {
    "insurance_id": "uuid",
    "payer_name": "Blue Cross Blue Shield",
    "policy_number": "string",
    "group_number": "string"
  },
  "coverage": {
    "active": true,
    "effective_date": "2026-01-01",
    "termination_date": null,
    "copay_amount": 50.00,
    "deductible_remaining": 500.00,
    "out_of_pocket_max": 3000.00
  },
  "benefits": [
    {
      "service_type": "DIAGNOSTIC_IMAGING",
      "coverage_level": "IN_NETWORK",
      "authorization_required": false,
      "coverage_percentage": 80
    }
  ],
  "hl7_271_message": "base64_encoded_hl7_message",
  "verified_at": "2026-05-05T11:00:00Z"
}
```

**Response 400 Bad Request:**
```json
{
  "error": "ELIGIBILITY_CHECK_FAILED",
  "message": "Insurance not found or inactive",
  "eligible": false
}
```

### 1.4 Journey 3: Exam Workflow (Technologist)

#### GET /api/exams/worklist
Technologist worklist from DICOM MWL.

**Query Parameters:**
- `date` (optional) - Filter by date (default: today)
- `room_id` (optional) - Filter by room
- `status` (optional) - Filter by status (SCHEDULED, CHECKED_IN, IN_PROGRESS)

**Response 200 OK:**
```json
{
  "worklist": [
    {
      "scheduled_exam_id": "uuid",
      "accession_number": "string",
      "patient": {
        "patient_id": "uuid",
        "mrn": "string",
        "first_name": "string",
        "last_name": "string",
        "date_of_birth": "1980-03-15",
        "sex": "M"
      },
      "exam_type": "CT Head",
      "exam_code": "string",
      "scheduled_datetime": "2026-05-10T14:00:00Z",
      "room": {
        "room_id": "uuid",
        "room_name": "CT1",
        "dicom_ae_title": "CT1_AE"
      },
      "exam_status": "CHECKED_IN",
      "clinical_indication": "string",
      "priority_level": "ROUTINE",
      "checkin_datetime": "2026-05-10T13:50:00Z"
    }
  ],
  "total_count": 12
}
```

#### POST /api/exams
Create exam record (tech worksheet).

**Request:**
```json
{
  "scheduled_exam_id": "uuid",
  "exam_start_datetime": "2026-05-10T14:05:00Z",
  "contrast_used": false,
  "contrast_type": "string (optional)",
  "contrast_volume_ml": 0,
  "technical_notes": "string",
  "complications": "string (optional)",
  "images_sent_to_pacs": false
}
```

**Response 201 Created:**
```json
{
  "exam_id": "uuid",
  "scheduled_exam_id": "uuid",
  "accession_number": "string",
  "exam_status": "IN_PROGRESS",
  "exam_start_datetime": "2026-05-10T14:05:00Z",
  "technologist": {
    "user_id": "uuid",
    "name": "Johnson, Mike"
  },
  "contrast_used": false,
  "technical_notes": "string",
  "mpps_n_create_sent": true,
  "created_at": "2026-05-10T14:05:00Z"
}
```

#### PUT /api/exams/{id}
Update exam documentation.

**Request:**
```json
{
  "technical_notes": "string (optional)",
  "complications": "string (optional)",
  "images_sent_to_pacs": true,
  "image_count": 150,
  "study_instance_uid": "string (DICOM UID)"
}
```

**Response 200 OK:** (same as POST /api/exams)

#### PUT /api/exams/{id}/complete
Mark exam complete.

**Request:**
```json
{
  "exam_end_datetime": "2026-05-10T14:25:00Z",
  "images_sent_to_pacs": true,
  "image_count": 150,
  "study_instance_uid": "string",
  "technical_notes": "string (optional)"
}
```

**Response 200 OK:**
```json
{
  "exam_id": "uuid",
  "scheduled_exam_id": "uuid",
  "accession_number": "string",
  "exam_status": "COMPLETED",
  "exam_start_datetime": "2026-05-10T14:05:00Z",
  "exam_end_datetime": "2026-05-10T14:25:00Z",
  "duration_minutes": 20,
  "images_sent_to_pacs": true,
  "image_count": 150,
  "study_instance_uid": "string",
  "storage_commitment_status": "PENDING",
  "mpps_n_set_sent": true,
  "pacs_storage_confirmed": false,
  "ai_triage_priority": null,
  "completed_at": "2026-05-10T14:25:00Z"
}
```

#### GET /api/exams/{id}
Get exam details.

**Response 200 OK:**
```json
{
  "exam_id": "uuid",
  "scheduled_exam_id": "uuid",
  "accession_number": "string",
  "patient": {
    "patient_id": "uuid",
    "mrn": "string",
    "first_name": "string",
    "last_name": "string",
    "date_of_birth": "1980-03-15",
    "sex": "M"
  },
  "exam_type": "CT Head",
  "exam_status": "IMAGES_AVAILABLE",
  "exam_start_datetime": "2026-05-10T14:05:00Z",
  "exam_end_datetime": "2026-05-10T14:25:00Z",
  "technologist": {
    "user_id": "uuid",
    "name": "Johnson, Mike"
  },
  "room": {
    "room_id": "uuid",
    "room_name": "CT1"
  },
  "contrast_used": false,
  "technical_notes": "string",
  "images_sent_to_pacs": true,
  "image_count": 150,
  "study_instance_uid": "string",
  "storage_commitment_status": "CONFIRMED",
  "pacs_storage_confirmed": true,
  "pacs_storage_confirmed_at": "2026-05-10T14:30:00Z",
  "ai_triage_priority": 3,
  "ai_triage_urgency_factors": ["ROUTINE_EXAM", "NO_CRITICAL_FINDINGS_DETECTED"],
  "created_at": "2026-05-10T14:05:00Z",
  "updated_at": "2026-05-10T14:30:00Z"
}
```

### 1.5 Journey 4: Reporting (Radiologist)

#### GET /api/reports/worklist
AI-prioritized worklist.

**Query Parameters:**
- `priority` (optional) - Filter by priority (1-5, where 5=STAT critical)
- `modality` (optional) - Filter by modality (CT, MRI, XRAY, US)
- `assigned_to_me` (optional) - Boolean, show only assigned to current user
- `status` (optional) - Filter by status (PENDING, IN_PROGRESS, DRAFT, FINAL)

**Response 200 OK:**
```json
{
  "worklist": [
    {
      "scheduled_exam_id": "uuid",
      "accession_number": "string",
      "patient": {
        "patient_id": "uuid",
        "mrn": "string",
        "first_name": "string",
        "last_name": "string",
        "date_of_birth": "1980-03-15",
        "age": 46,
        "sex": "M"
      },
      "exam_type": "CT Head",
      "clinical_indication": "Headache with focal neurological findings",
      "priority_level": "URGENT",
      "ai_triage_priority": 4,
      "ai_triage_urgency_factors": ["STAT_ORDER", "FOCAL_NEUROLOGICAL_FINDINGS"],
      "exam_datetime": "2026-05-10T14:05:00Z",
      "images_available_at": "2026-05-10T14:30:00Z",
      "image_count": 150,
      "study_instance_uid": "string",
      "report_status": "PENDING",
      "assigned_radiologist": null,
      "ordering_physician": {
        "provider_id": "uuid",
        "name": "Dr. Smith",
        "specialty": "Neurology"
      },
      "prior_studies_count": 2,
      "wait_time_minutes": 15
    }
  ],
  "summary": {
    "total_pending": 25,
    "priority_5_count": 2,
    "priority_4_count": 5,
    "priority_3_count": 12,
    "priority_2_count": 4,
    "priority_1_count": 2
  }
}
```

#### POST /api/reports
Create draft report.

**Request:**
```json
{
  "scheduled_exam_id": "uuid",
  "patient_id": "uuid",
  "radiologist_id": "uuid",
  "report_text": "string",
  "history": "string (optional)",
  "technique": "string (optional)",
  "findings": "string (optional)",
  "impression": "string (optional)",
  "recommendations": "string (optional)",
  "critical_finding": false,
  "report_template_id": "uuid (optional)"
}
```

**Response 201 Created:**
```json
{
  "report_id": "uuid",
  "scheduled_exam_id": "uuid",
  "patient_id": "uuid",
  "accession_number": "string",
  "radiologist": {
    "user_id": "uuid",
    "name": "Dr. Singh",
    "credentials": "MD, DABR"
  },
  "report_status": "DRAFT",
  "report_text": "string",
  "history": "string",
  "technique": "string",
  "findings": "string",
  "impression": "string",
  "recommendations": "string",
  "critical_finding": false,
  "created_at": "2026-05-10T14:45:00Z",
  "updated_at": "2026-05-10T14:45:00Z"
}
```

#### PUT /api/reports/{id}
Update report.

**Request:**
```json
{
  "report_text": "string (optional)",
  "history": "string (optional)",
  "technique": "string (optional)",
  "findings": "string (optional)",
  "impression": "string (optional)",
  "recommendations": "string (optional)",
  "critical_finding": false
}
```

**Response 200 OK:** (same as POST /api/reports)

#### PUT /api/reports/{id}/sign
Digital signature.

**Request:**
```json
{
  "signature_pin": "string",
  "addendum": "string (optional)"
}
```

**Response 200 OK:**
```json
{
  "report_id": "uuid",
  "scheduled_exam_id": "uuid",
  "accession_number": "string",
  "report_status": "FINAL",
  "signed_at": "2026-05-10T15:00:00Z",
  "signed_by": {
    "user_id": "uuid",
    "name": "Dr. Singh",
    "credentials": "MD, DABR",
    "signature_image_url": "string"
  },
  "ai_coding_triggered": true,
  "ai_coding_suggestions": {
    "cpt_codes": [
      {
        "code": "70450",
        "description": "CT Head without contrast",
        "confidence": 0.95
      }
    ],
    "icd10_codes": [
      {
        "code": "R51.9",
        "description": "Headache, unspecified",
        "confidence": 0.88
      }
    ]
  },
  "hl7_oru_queued": true,
  "critical_result_notification_sent": false
}
```

**Response 403 Forbidden:**
```json
{
  "error": "INVALID_SIGNATURE_PIN",
  "message": "Signature PIN is incorrect"
}
```

#### GET /api/reports/{id}
Get report details.

**Response 200 OK:**
```json
{
  "report_id": "uuid",
  "scheduled_exam_id": "uuid",
  "patient": {
    "patient_id": "uuid",
    "mrn": "string",
    "first_name": "string",
    "last_name": "string",
    "date_of_birth": "1980-03-15",
    "age": 46,
    "sex": "M"
  },
  "accession_number": "string",
  "exam_type": "CT Head",
  "exam_datetime": "2026-05-10T14:05:00Z",
  "clinical_indication": "string",
  "radiologist": {
    "user_id": "uuid",
    "name": "Dr. Singh",
    "credentials": "MD, DABR"
  },
  "report_status": "FINAL",
  "report_text": "string",
  "history": "string",
  "technique": "string",
  "findings": "string",
  "impression": "string",
  "recommendations": "string",
  "critical_finding": false,
  "signed_at": "2026-05-10T15:00:00Z",
  "ai_coding_suggestions": {
    "cpt_codes": [...],
    "icd10_codes": [...]
  },
  "hl7_oru_sent": true,
  "hl7_oru_sent_at": "2026-05-10T15:02:00Z",
  "created_at": "2026-05-10T14:45:00Z",
  "updated_at": "2026-05-10T15:00:00Z"
}
```

#### POST /api/reports/{id}/transcription
Voice-to-text transcription callback.

**Request:**
```json
{
  "transcription_text": "string",
  "section": "HISTORY|TECHNIQUE|FINDINGS|IMPRESSION|RECOMMENDATIONS",
  "confidence": 0.95,
  "timestamp": "2026-05-10T14:50:00Z"
}
```

**Response 200 OK:**
```json
{
  "report_id": "uuid",
  "section_updated": "FINDINGS",
  "transcription_applied": true,
  "updated_at": "2026-05-10T14:50:00Z"
}
```

### 1.6 Journey 5: Billing (Billing Specialist)

#### GET /api/billing/{report_id}/suggestions
AI-suggested CPT/ICD-10 codes.

**Response 200 OK:**
```json
{
  "report_id": "uuid",
  "accession_number": "string",
  "ai_coding_suggestions": {
    "cpt_codes": [
      {
        "code": "70450",
        "description": "Computed tomography, head or brain; without contrast material",
        "confidence": 0.95,
        "auto_accept_eligible": true
      }
    ],
    "icd10_codes": [
      {
        "code": "R51.9",
        "description": "Headache, unspecified",
        "confidence": 0.88,
        "auto_accept_eligible": true
      },
      {
        "code": "G44.1",
        "description": "Vascular headache, not elsewhere classified",
        "confidence": 0.62,
        "auto_accept_eligible": false
      }
    ]
  },
  "report_text": "string",
  "generated_at": "2026-05-10T15:00:30Z"
}
```

#### POST /api/billing
Create billing record.

**Request:**
```json
{
  "order_id": "uuid",
  "report_id": "uuid",
  "patient_id": "uuid",
  "primary_insurance_id": "uuid",
  "secondary_insurance_id": "uuid (optional)",
  "cpt_codes": [
    {
      "code": "70450",
      "modifier": "string (optional)",
      "units": 1
    }
  ],
  "icd10_codes": [
    {
      "code": "R51.9",
      "is_primary": true
    },
    {
      "code": "G44.1",
      "is_primary": false
    }
  ],
  "charge_amount": 850.00,
  "billing_notes": "string (optional)"
}
```

**Response 201 Created:**
```json
{
  "billing_id": "uuid",
  "order_id": "uuid",
  "report_id": "uuid",
  "accession_number": "string",
  "patient": {
    "patient_id": "uuid",
    "mrn": "string",
    "name": "Doe, John"
  },
  "primary_insurance": {
    "insurance_id": "uuid",
    "payer_name": "Blue Cross Blue Shield",
    "policy_number": "string"
  },
  "cpt_codes": [...],
  "icd10_codes": [...],
  "charge_amount": 850.00,
  "billing_status": "PENDING",
  "claim_submission_status": "NOT_SUBMITTED",
  "created_at": "2026-05-10T15:15:00Z"
}
```

#### PUT /api/billing/{id}
Update billing record.

**Request:**
```json
{
  "cpt_codes": [...] (optional),
  "icd10_codes": [...] (optional),
  "charge_amount": 850.00 (optional),
  "billing_notes": "string (optional)"
}
```

**Response 200 OK:** (same as POST /api/billing)

#### POST /api/billing/submit
Submit billing charges (HL7 DFT^P03).

**Request:**
```json
{
  "billing_ids": ["uuid", "uuid"],
  "submission_method": "HL7_DFT|ELECTRONIC_CLAIM|PAPER_CLAIM"
}
```

**Response 200 OK:**
```json
{
  "submission_id": "uuid",
  "billing_ids": ["uuid", "uuid"],
  "submission_method": "HL7_DFT",
  "submitted_count": 2,
  "failed_count": 0,
  "submitted_at": "2026-05-10T15:20:00Z",
  "hl7_dft_messages_sent": true,
  "results": [
    {
      "billing_id": "uuid",
      "status": "SUBMITTED",
      "hl7_dft_message_id": "string",
      "ack_received": true
    }
  ]
}
```

#### GET /api/billing/dashboard
Operational dashboard with KPIs.

**Query Parameters:**
- `from_date` (required) - Start date (YYYY-MM-DD)
- `to_date` (required) - End date (YYYY-MM-DD)
- `organization_id` (optional) - Filter by organization

**Response 200 OK:**
```json
{
  "date_range": {
    "from": "2026-05-01",
    "to": "2026-05-31"
  },
  "kpis": {
    "clean_claims_rate": 0.96,
    "average_days_in_ar": 28.5,
    "denial_rate": 0.04,
    "total_charges": 125000.00,
    "total_collections": 110000.00,
    "collection_percentage": 0.88
  },
  "denial_breakdown": [
    {
      "payer_name": "Blue Cross",
      "denial_count": 5,
      "denial_rate": 0.05,
      "top_denial_reason": "Missing authorization"
    }
  ],
  "coding_accuracy": {
    "ai_accepted_percentage": 0.92,
    "manual_review_percentage": 0.08,
    "coding_time_avg_seconds": 45
  }
}
```

### 1.7 WebSocket Notifications (Real-Time Events)

**Connection Endpoint:** `ws://localhost:4100/ws` or `wss://api.domain.com/ws`

**Protocol:** STOMP over WebSocket with SockJS fallback

**Authentication:** JWT token in connection headers
```javascript
const headers = {
  'Authorization': 'Bearer {access_token}',
  'X-Organization-ID': '{organization_id}'
};
```

**Subscription Topics:**
- `/topic/orders/{organization_id}` - Order events
- `/topic/exams/{organization_id}` - Exam events
- `/topic/reports/{organization_id}` - Report events
- `/topic/billing/{organization_id}` - Billing events
- `/user/queue/notifications` - User-specific notifications

**Event Types:**

#### ORDER_STATUS_CHANGED
```json
{
  "event_type": "ORDER_STATUS_CHANGED",
  "timestamp": "2026-05-10T14:00:00Z",
  "organization_id": "uuid",
  "data": {
    "order_id": "uuid",
    "accession_number": "string",
    "patient_name": "Doe, John",
    "previous_status": "NEW",
    "current_status": "SCHEDULED",
    "changed_by": "Front Desk User"
  }
}
```

#### PATIENT_REGISTERED
```json
{
  "event_type": "PATIENT_REGISTERED",
  "timestamp": "2026-05-10T10:00:00Z",
  "organization_id": "uuid",
  "data": {
    "patient_id": "uuid",
    "mrn": "string",
    "patient_name": "Doe, John",
    "registered_by": "Registration Staff"
  }
}
```

#### EXAM_SCHEDULED
```json
{
  "event_type": "EXAM_SCHEDULED",
  "timestamp": "2026-05-10T11:00:00Z",
  "organization_id": "uuid",
  "data": {
    "scheduled_exam_id": "uuid",
    "order_id": "uuid",
    "accession_number": "string",
    "patient_name": "Doe, John",
    "exam_type": "CT Head",
    "scheduled_datetime": "2026-05-10T14:00:00Z",
    "room_name": "CT1"
  }
}
```

#### EXAM_IN_PROGRESS
```json
{
  "event_type": "EXAM_IN_PROGRESS",
  "timestamp": "2026-05-10T14:05:00Z",
  "organization_id": "uuid",
  "data": {
    "scheduled_exam_id": "uuid",
    "accession_number": "string",
    "patient_name": "Doe, John",
    "exam_type": "CT Head",
    "technologist_name": "Johnson, Mike",
    "room_name": "CT1"
  }
}
```

#### IMAGES_AVAILABLE
```json
{
  "event_type": "IMAGES_AVAILABLE",
  "timestamp": "2026-05-10T14:30:00Z",
  "organization_id": "uuid",
  "data": {
    "scheduled_exam_id": "uuid",
    "accession_number": "string",
    "patient_name": "Doe, John",
    "exam_type": "CT Head",
    "image_count": 150,
    "study_instance_uid": "string",
    "ai_triage_priority": 3,
    "pacs_url": "string"
  }
}
```

#### REPORT_SIGNED
```json
{
  "event_type": "REPORT_SIGNED",
  "timestamp": "2026-05-10T15:00:00Z",
  "organization_id": "uuid",
  "data": {
    "report_id": "uuid",
    "scheduled_exam_id": "uuid",
    "accession_number": "string",
    "patient_name": "Doe, John",
    "exam_type": "CT Head",
    "radiologist_name": "Dr. Singh",
    "critical_finding": false,
    "signed_at": "2026-05-10T15:00:00Z"
  }
}
```

#### BILLING_UPDATED
```json
{
  "event_type": "BILLING_UPDATED",
  "timestamp": "2026-05-10T15:20:00Z",
  "organization_id": "uuid",
  "data": {
    "billing_id": "uuid",
    "accession_number": "string",
    "patient_name": "Doe, John",
    "billing_status": "SUBMITTED",
    "charge_amount": 850.00,
    "claim_submission_status": "SUBMITTED"
  }
}
```

**RBAC Filtering:**
Events are automatically filtered based on user role:
- Radiologists only receive IMAGES_AVAILABLE for assigned exams
- Billing specialists only receive REPORT_SIGNED and BILLING_UPDATED
- Front desk receives all ORDER and EXAM events
- Referring physicians receive only their own orders

---

## 2. Data Models & Database Schema

### 2.1 Multi-Tenant Isolation Strategy

All tables include `organization_id` foreign key for multi-tenant isolation. PostgreSQL Row-Level Security (RLS) policies enforce automatic filtering at the database level.

**RLS Policy Template:**
```sql
CREATE POLICY org_isolation_policy ON {table_name}
  USING (organization_id = current_setting('app.current_organization_id')::uuid);
```

**Application-Level:**
Every database connection sets the organization context:
```sql
SET app.current_organization_id = '{organization_id}';
```

### 2.2 Audit Trail Pattern

All entities implement audit trail via:
- `created_at TIMESTAMP NOT NULL DEFAULT NOW()`
- `updated_at TIMESTAMP NOT NULL DEFAULT NOW()`
- `created_by UUID REFERENCES users(user_id)`
- `updated_by UUID REFERENCES users(user_id)`
- `deleted_at TIMESTAMP NULL` (soft delete)

### 2.3 Encryption Strategy

**PHI Fields Requiring AES-256 Encryption:**
- `patients.ssn_encrypted` - Social Security Number
- `insurance.policy_number_encrypted` - Insurance policy number
- `insurance.group_number_encrypted` - Insurance group number

**Encryption Functions:**
```sql
-- Encrypt
INSERT INTO patients (ssn_encrypted, ...)
VALUES (pgp_sym_encrypt('123-45-6789', current_setting('app.db_encryption_key')), ...);

-- Decrypt
SELECT pgp_sym_decrypt(ssn_encrypted, current_setting('app.db_encryption_key'))
FROM patients
WHERE patient_id = ?;
```

### 2.4 Database Schema (Flyway Migrations)

#### V1__create_organizations_users_tables.sql

```sql
-- Organizations Table (Multi-Tenant Root)
CREATE TABLE organizations (
  organization_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_name VARCHAR(255) NOT NULL,
  organization_type VARCHAR(50) NOT NULL, -- SINGLE_LOCATION, MULTI_LOCATION, HOSPITAL
  npi VARCHAR(10) UNIQUE,
  address_line1 VARCHAR(255),
  city VARCHAR(100),
  state VARCHAR(2),
  zip_code VARCHAR(10),
  phone VARCHAR(20),
  email VARCHAR(255),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  subscription_tier VARCHAR(50), -- BASIC, PROFESSIONAL, ENTERPRISE
  subscription_status VARCHAR(50), -- ACTIVE, SUSPENDED, CANCELLED
  max_users INTEGER DEFAULT 10,
  max_locations INTEGER DEFAULT 1,
  features_enabled JSONB DEFAULT '{}',
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
  created_by UUID,
  updated_by UUID,
  deleted_at TIMESTAMP
);

CREATE INDEX idx_organizations_active ON organizations(active) WHERE deleted_at IS NULL;

-- Users Table (RBAC)
CREATE TABLE users (
  user_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(organization_id),
  username VARCHAR(100) UNIQUE NOT NULL,
  email VARCHAR(255) UNIQUE NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  first_name VARCHAR(100) NOT NULL,
  last_name VARCHAR(100) NOT NULL,
  role VARCHAR(50) NOT NULL, -- ADMIN, RADIOLOGIST, TECHNOLOGIST, FRONT_DESK, BILLING_SPECIALIST, PHYSICIAN, VIEWER
  credentials VARCHAR(100), -- MD, DABR, RT(R), etc.
  npi VARCHAR(10),
  signature_image_url TEXT,
  mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  mfa_secret VARCHAR(32),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  last_login_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
  created_by UUID,
  updated_by UUID,
  deleted_at TIMESTAMP
);

CREATE INDEX idx_users_org ON users(organization_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_users_role ON users(role) WHERE deleted_at IS NULL AND active = TRUE;
CREATE INDEX idx_users_email ON users(email) WHERE deleted_at IS NULL;

-- Enable RLS
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
CREATE POLICY org_isolation_policy ON users
  USING (organization_id = current_setting('app.current_organization_id')::uuid);
```

#### V2__create_patients_orders_tables.sql

```sql
-- Patients Table
CREATE TABLE patients (
  patient_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(organization_id),
  mrn VARCHAR(50) NOT NULL,
  first_name VARCHAR(100) NOT NULL,
  middle_name VARCHAR(100),
  last_name VARCHAR(100) NOT NULL,
  date_of_birth DATE NOT NULL,
  sex VARCHAR(1) NOT NULL CHECK (sex IN ('M', 'F', 'O')),
  phone VARCHAR(20),
  email VARCHAR(255),
  address_line1 VARCHAR(255),
  city VARCHAR(100),
  state VARCHAR(2),
  zip_code VARCHAR(10),
  ssn_encrypted BYTEA, -- AES-256 encrypted
  primary_insurance_id UUID,
  secondary_insurance_id UUID,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES users(user_id),
  updated_by UUID REFERENCES users(user_id),
  deleted_at TIMESTAMP,
  UNIQUE (organization_id, mrn)
);

CREATE INDEX idx_patients_org ON patients(organization_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_patients_mrn ON patients(organization_id, mrn) WHERE deleted_at IS NULL;
CREATE INDEX idx_patients_name ON patients(organization_id, last_name, first_name) WHERE deleted_at IS NULL;
CREATE INDEX idx_patients_dob ON patients(date_of_birth) WHERE deleted_at IS NULL;

ALTER TABLE patients ENABLE ROW LEVEL SECURITY;
CREATE POLICY org_isolation_policy ON patients
  USING (organization_id = current_setting('app.current_organization_id')::uuid);

-- Providers Table (Referring Physicians)
CREATE TABLE providers (
  provider_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(organization_id),
  npi VARCHAR(10) UNIQUE NOT NULL,
  first_name VARCHAR(100) NOT NULL,
  last_name VARCHAR(100) NOT NULL,
  credentials VARCHAR(100),
  specialty VARCHAR(100),
  phone VARCHAR(20),
  fax VARCHAR(20),
  email VARCHAR(255),
  address_line1 VARCHAR(255),
  city VARCHAR(100),
  state VARCHAR(2),
  zip_code VARCHAR(10),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES users(user_id),
  updated_by UUID REFERENCES users(user_id),
  deleted_at TIMESTAMP
);

CREATE INDEX idx_providers_org ON providers(organization_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_providers_npi ON providers(npi) WHERE deleted_at IS NULL;
CREATE INDEX idx_providers_name ON providers(organization_id, last_name, first_name) WHERE deleted_at IS NULL;

ALTER TABLE providers ENABLE ROW LEVEL SECURITY;
CREATE POLICY org_isolation_policy ON providers
  USING (organization_id = current_setting('app.current_organization_id')::uuid);

-- Orders Table
CREATE TABLE orders (
  order_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(organization_id),
  accession_number VARCHAR(50) UNIQUE NOT NULL,
  patient_id UUID NOT NULL REFERENCES patients(patient_id),
  ordering_physician_id UUID NOT NULL REFERENCES providers(provider_id),
  ordering_physician_npi VARCHAR(10),
  exam_code VARCHAR(50) NOT NULL,
  exam_type VARCHAR(100) NOT NULL,
  clinical_indication TEXT NOT NULL,
  priority_level VARCHAR(20) NOT NULL CHECK (priority_level IN ('ROUTINE', 'URGENT', 'STAT')),
  appropriateness_score INTEGER CHECK (appropriateness_score BETWEEN 1 AND 9),
  appropriateness_rationale TEXT,
  order_status VARCHAR(50) NOT NULL DEFAULT 'NEW' CHECK (order_status IN ('NEW', 'SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED')),
  order_date TIMESTAMP NOT NULL DEFAULT NOW(),
  scheduled_date TIMESTAMP,
  hl7_orm_message TEXT, -- Base64 encoded HL7 ORM^O01 message
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES users(user_id),
  updated_by UUID REFERENCES users(user_id),
  deleted_at TIMESTAMP
);

CREATE INDEX idx_orders_org ON orders(organization_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_orders_accession ON orders(accession_number) WHERE deleted_at IS NULL;
CREATE INDEX idx_orders_patient ON orders(patient_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_orders_status ON orders(organization_id, order_status) WHERE deleted_at IS NULL;
CREATE INDEX idx_orders_date ON orders(organization_id, order_date DESC) WHERE deleted_at IS NULL;
CREATE INDEX idx_orders_physician ON orders(ordering_physician_id) WHERE deleted_at IS NULL;

ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
CREATE POLICY org_isolation_policy ON orders
  USING (organization_id = current_setting('app.current_organization_id')::uuid);
```

#### V3__create_exams_reports_tables.sql

```sql
-- Rooms Table (Modality Rooms)
CREATE TABLE rooms (
  room_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(organization_id),
  room_name VARCHAR(50) NOT NULL,
  modality_type VARCHAR(20) NOT NULL CHECK (modality_type IN ('CT', 'MRI', 'XRAY', 'US', 'NM', 'PET', 'FLUORO', 'MAMMO')),
  dicom_ae_title VARCHAR(16) UNIQUE NOT NULL,
  dicom_ip_address VARCHAR(15),
  dicom_port INTEGER DEFAULT 11112,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES users(user_id),
  updated_by UUID REFERENCES users(user_id),
  deleted_at TIMESTAMP,
  UNIQUE (organization_id, room_name)
);

CREATE INDEX idx_rooms_org ON rooms(organization_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_rooms_modality ON rooms(organization_id, modality_type) WHERE deleted_at IS NULL AND active = TRUE;

ALTER TABLE rooms ENABLE ROW LEVEL SECURITY;
CREATE POLICY org_isolation_policy ON rooms
  USING (organization_id = current_setting('app.current_organization_id')::uuid);

-- Scheduled Exams Table
CREATE TABLE scheduled_exams (
  scheduled_exam_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(organization_id),
  order_id UUID NOT NULL REFERENCES orders(order_id),
  patient_id UUID NOT NULL REFERENCES patients(patient_id),
  room_id UUID NOT NULL REFERENCES rooms(room_id),
  scheduled_datetime TIMESTAMP NOT NULL,
  duration_minutes INTEGER NOT NULL DEFAULT 30,
  technologist_id UUID REFERENCES users(user_id),
  exam_status VARCHAR(50) NOT NULL DEFAULT 'SCHEDULED' CHECK (exam_status IN ('SCHEDULED', 'CHECKED_IN', 'IN_PROGRESS', 'COMPLETED', 'IMAGES_AVAILABLE', 'CANCELLED')),
  checkin_datetime TIMESTAMP,
  consent_signed BOOLEAN DEFAULT FALSE,
  insurance_verified BOOLEAN DEFAULT FALSE,
  exam_start_datetime TIMESTAMP,
  exam_end_datetime TIMESTAMP,
  contrast_used BOOLEAN DEFAULT FALSE,
  contrast_type VARCHAR(50),
  contrast_volume_ml NUMERIC(5,1),
  technical_notes TEXT,
  complications TEXT,
  images_sent_to_pacs BOOLEAN DEFAULT FALSE,
  image_count INTEGER,
  study_instance_uid VARCHAR(128), -- DICOM Study Instance UID
  storage_commitment_status VARCHAR(50) CHECK (storage_commitment_status IN ('PENDING', 'CONFIRMED', 'FAILED', 'TIMEOUT')),
  pacs_storage_confirmed BOOLEAN DEFAULT FALSE,
  pacs_storage_confirmed_at TIMESTAMP,
  ai_triage_priority INTEGER CHECK (ai_triage_priority BETWEEN 1 AND 5),
  ai_triage_urgency_factors JSONB,
  hl7_siu_sent BOOLEAN DEFAULT FALSE,
  mpps_n_create_sent BOOLEAN DEFAULT FALSE,
  mpps_n_set_sent BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES users(user_id),
  updated_by UUID REFERENCES users(user_id),
  deleted_at TIMESTAMP
);

CREATE INDEX idx_scheduled_exams_org ON scheduled_exams(organization_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_scheduled_exams_order ON scheduled_exams(order_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_scheduled_exams_patient ON scheduled_exams(patient_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_scheduled_exams_room ON scheduled_exams(room_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_scheduled_exams_datetime ON scheduled_exams(organization_id, scheduled_datetime) WHERE deleted_at IS NULL;
CREATE INDEX idx_scheduled_exams_status ON scheduled_exams(organization_id, exam_status) WHERE deleted_at IS NULL;
CREATE INDEX idx_scheduled_exams_tech ON scheduled_exams(technologist_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_scheduled_exams_triage ON scheduled_exams(organization_id, ai_triage_priority DESC) WHERE deleted_at IS NULL AND exam_status = 'IMAGES_AVAILABLE';

ALTER TABLE scheduled_exams ENABLE ROW LEVEL SECURITY;
CREATE POLICY org_isolation_policy ON scheduled_exams
  USING (organization_id = current_setting('app.current_organization_id')::uuid);

-- Reports Table
CREATE TABLE reports (
  report_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(organization_id),
  scheduled_exam_id UUID NOT NULL REFERENCES scheduled_exams(scheduled_exam_id),
  patient_id UUID NOT NULL REFERENCES patients(patient_id),
  radiologist_id UUID NOT NULL REFERENCES users(user_id),
  report_status VARCHAR(50) NOT NULL DEFAULT 'DRAFT' CHECK (report_status IN ('DRAFT', 'PENDING', 'IN_PROGRESS', 'FINAL', 'AMENDED')),
  report_text TEXT,
  history TEXT,
  technique TEXT,
  findings TEXT,
  impression TEXT,
  recommendations TEXT,
  critical_finding BOOLEAN DEFAULT FALSE,
  signed_at TIMESTAMP,
  signed_by UUID REFERENCES users(user_id),
  signature_image_url TEXT,
  addendum TEXT,
  report_template_id UUID,
  hl7_oru_message TEXT, -- Base64 encoded HL7 ORU^R01 message
  hl7_oru_sent BOOLEAN DEFAULT FALSE,
  hl7_oru_sent_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES users(user_id),
  updated_by UUID REFERENCES users(user_id),
  deleted_at TIMESTAMP
);

CREATE INDEX idx_reports_org ON reports(organization_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_reports_exam ON reports(scheduled_exam_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_reports_patient ON reports(patient_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_reports_radiologist ON reports(radiologist_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_reports_status ON reports(organization_id, report_status) WHERE deleted_at IS NULL;
CREATE INDEX idx_reports_signed ON reports(organization_id, signed_at DESC) WHERE deleted_at IS NULL AND report_status = 'FINAL';

ALTER TABLE reports ENABLE ROW LEVEL SECURITY;
CREATE POLICY org_isolation_policy ON reports
  USING (organization_id = current_setting('app.current_organization_id')::uuid);

-- AI Coding Suggestions Table
CREATE TABLE ai_coding_suggestions (
  suggestion_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(organization_id),
  report_id UUID NOT NULL REFERENCES reports(report_id),
  cpt_codes JSONB NOT NULL, -- [{"code": "70450", "description": "...", "confidence": 0.95}]
  icd10_codes JSONB NOT NULL, -- [{"code": "R51.9", "description": "...", "confidence": 0.88}]
  generated_at TIMESTAMP NOT NULL DEFAULT NOW(),
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_ai_coding_org ON ai_coding_suggestions(organization_id);
CREATE INDEX idx_ai_coding_report ON ai_coding_suggestions(report_id);

ALTER TABLE ai_coding_suggestions ENABLE ROW LEVEL SECURITY;
CREATE POLICY org_isolation_policy ON ai_coding_suggestions
  USING (organization_id = current_setting('app.current_organization_id')::uuid);
```

#### V4__create_billing_insurance_tables.sql

```sql
-- Insurance Table
CREATE TABLE insurance (
  insurance_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(organization_id),
  patient_id UUID NOT NULL REFERENCES patients(patient_id),
  payer_name VARCHAR(255) NOT NULL,
  payer_id VARCHAR(50),
  policy_number_encrypted BYTEA NOT NULL, -- AES-256 encrypted
  group_number_encrypted BYTEA,
  insurance_type VARCHAR(50) NOT NULL CHECK (insurance_type IN ('PRIMARY', 'SECONDARY', 'TERTIARY')),
  subscriber_name VARCHAR(255),
  subscriber_relationship VARCHAR(50) CHECK (subscriber_relationship IN ('SELF', 'SPOUSE', 'CHILD', 'OTHER')),
  effective_date DATE,
  termination_date DATE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES users(user_id),
  updated_by UUID REFERENCES users(user_id),
  deleted_at TIMESTAMP
);

CREATE INDEX idx_insurance_org ON insurance(organization_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_insurance_patient ON insurance(patient_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_insurance_payer ON insurance(payer_name) WHERE deleted_at IS NULL;

ALTER TABLE insurance ENABLE ROW LEVEL SECURITY;
CREATE POLICY org_isolation_policy ON insurance
  USING (organization_id = current_setting('app.current_organization_id')::uuid);

-- Add foreign key constraints to patients table
ALTER TABLE patients
  ADD CONSTRAINT fk_patients_primary_insurance FOREIGN KEY (primary_insurance_id) REFERENCES insurance(insurance_id),
  ADD CONSTRAINT fk_patients_secondary_insurance FOREIGN KEY (secondary_insurance_id) REFERENCES insurance(insurance_id);

-- Billing Table
CREATE TABLE billing (
  billing_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(organization_id),
  order_id UUID NOT NULL REFERENCES orders(order_id),
  report_id UUID NOT NULL REFERENCES reports(report_id),
  patient_id UUID NOT NULL REFERENCES patients(patient_id),
  primary_insurance_id UUID REFERENCES insurance(insurance_id),
  secondary_insurance_id UUID REFERENCES insurance(insurance_id),
  cpt_codes JSONB NOT NULL, -- [{"code": "70450", "modifier": "", "units": 1}]
  icd10_codes JSONB NOT NULL, -- [{"code": "R51.9", "is_primary": true}]
  charge_amount NUMERIC(10,2) NOT NULL,
  billing_status VARCHAR(50) NOT NULL DEFAULT 'PENDING' CHECK (billing_status IN ('PENDING', 'SUBMITTED', 'PAID', 'DENIED', 'APPEALED', 'WRITTEN_OFF')),
  claim_submission_status VARCHAR(50) DEFAULT 'NOT_SUBMITTED' CHECK (claim_submission_status IN ('NOT_SUBMITTED', 'SUBMITTED', 'ACCEPTED', 'REJECTED', 'RESUBMITTED')),
  claim_submission_date TIMESTAMP,
  payment_received_date TIMESTAMP,
  payment_amount NUMERIC(10,2),
  denial_reason TEXT,
  billing_notes TEXT,
  hl7_dft_message TEXT, -- Base64 encoded HL7 DFT^P03 message
  hl7_dft_sent BOOLEAN DEFAULT FALSE,
  hl7_dft_sent_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES users(user_id),
  updated_by UUID REFERENCES users(user_id),
  deleted_at TIMESTAMP
);

CREATE INDEX idx_billing_org ON billing(organization_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_billing_order ON billing(order_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_billing_report ON billing(report_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_billing_patient ON billing(patient_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_billing_status ON billing(organization_id, billing_status) WHERE deleted_at IS NULL;
CREATE INDEX idx_billing_submission ON billing(organization_id, claim_submission_status) WHERE deleted_at IS NULL;

ALTER TABLE billing ENABLE ROW LEVEL SECURITY;
CREATE POLICY org_isolation_policy ON billing
  USING (organization_id = current_setting('app.current_organization_id')::uuid);
```

#### V5__create_audit_logs_indexes.sql

```sql
-- Audit Logs Table (HIPAA Compliance - 7 Year Retention)
CREATE TABLE audit_logs (
  audit_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(organization_id),
  user_id UUID REFERENCES users(user_id),
  action VARCHAR(100) NOT NULL, -- LOGIN, LOGOUT, VIEW_PATIENT, UPDATE_ORDER, SIGN_REPORT, etc.
  resource_type VARCHAR(50), -- PATIENT, ORDER, EXAM, REPORT, BILLING
  resource_id UUID,
  resource_identifier VARCHAR(255), -- MRN, Accession Number, etc.
  ip_address VARCHAR(45),
  user_agent TEXT,
  request_method VARCHAR(10),
  request_url TEXT,
  response_status INTEGER,
  phi_accessed BOOLEAN DEFAULT FALSE,
  action_result VARCHAR(50) CHECK (action_result IN ('SUCCESS', 'FAILURE', 'DENIED')),
  error_message TEXT,
  metadata JSONB, -- Additional context
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

-- Partition by month for performance (7-year retention = 84 partitions)
CREATE INDEX idx_audit_logs_org_date ON audit_logs(organization_id, created_at DESC);
CREATE INDEX idx_audit_logs_user ON audit_logs(user_id, created_at DESC);
CREATE INDEX idx_audit_logs_action ON audit_logs(action, created_at DESC);
CREATE INDEX idx_audit_logs_resource ON audit_logs(resource_type, resource_id, created_at DESC);
CREATE INDEX idx_audit_logs_phi ON audit_logs(organization_id, created_at DESC) WHERE phi_accessed = TRUE;

ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY org_isolation_policy ON audit_logs
  USING (organization_id = current_setting('app.current_organization_id')::uuid);

-- Trigger to update updated_at timestamp
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
   NEW.updated_at = NOW();
   RETURN NEW;
END;
$$ language 'plpgsql';

-- Apply trigger to all tables with updated_at
CREATE TRIGGER update_organizations_updated_at BEFORE UPDATE ON organizations
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_users_updated_at BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_patients_updated_at BEFORE UPDATE ON patients
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_providers_updated_at BEFORE UPDATE ON providers
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_orders_updated_at BEFORE UPDATE ON orders
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_rooms_updated_at BEFORE UPDATE ON rooms
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_scheduled_exams_updated_at BEFORE UPDATE ON scheduled_exams
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_reports_updated_at BEFORE UPDATE ON reports
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_insurance_updated_at BEFORE UPDATE ON insurance
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_billing_updated_at BEFORE UPDATE ON billing
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
```

---

## 3. External Dependencies & Integrations

### 3.1 HL7 v2.x Integration

**Protocol:** MLLP (Minimal Lower Layer Protocol) over TCP with TLS 1.3

**Ports:**
- Production: 2575/2576 (hl7-adapter service)
- Development: 4533 (hl7-adapter mock)

**Library:** HAPI HL7 v2.x (Java)

#### 3.1.1 Inbound Messages (EMR → RIS)

**ADT^A04 - Patient Registration**
```
MSH|^~\&|EMR_SYSTEM|FACILITY|RIS|FACILITY|20260505103000||ADT^A04|MSG001|P|2.5.1
EVN|A04|20260505103000
PID|1||MRN12345^^^FACILITY^MRN||DOE^JOHN^M||19800315|M|||123 MAIN ST^^CITY^ST^12345||555-1234|||S||123456789
PV1|1|O|||||^SMITH^JOHN^MD^^DR|||||||||||REF123^^^^VN
```

**Field Mappings:**
- PID-3: Patient MRN (`patients.mrn`)
- PID-5: Patient Name (`patients.first_name`, `patients.last_name`)
- PID-7: Date of Birth (`patients.date_of_birth`)
- PID-8: Sex (`patients.sex`)
- PID-11: Address (`patients.address_line1`, `patients.city`, `patients.state`, `patients.zip_code`)
- PID-13: Phone (`patients.phone`)
- PID-19: SSN (`patients.ssn_encrypted` - encrypt before storing)

**ADT^A08 - Patient Demographics Update**
Similar structure to ADT^A04, updates existing patient record.

**ADT^A40 - Patient Merge**
```
MSH|^~\&|EMR_SYSTEM|FACILITY|RIS|FACILITY|20260505103000||ADT^A40|MSG002|P|2.5.1
EVN|A40|20260505103000
PID|1||MRN_OLD^^^FACILITY^MRN||DOE^JOHN^M||19800315|M
MRG|MRN_OLD^^^FACILITY^MRN|||||MRN_NEW
```

**Field Mappings:**
- MRG-1: Old MRN to be merged
- MRG-7: New MRN (surviving record)

**ORM^O01 - New Imaging Order**
```
MSH|^~\&|EMR_SYSTEM|FACILITY|RIS|FACILITY|20260505103000||ORM^O01|MSG003|P|2.5.1
PID|1||MRN12345^^^FACILITY^MRN||DOE^JOHN^M||19800315|M
ORC|NW|ORDER123|ACC456||SC||||202605051000|||^SMITH^JOHN^MD^^DR^1234567890
OBR|1|ORDER123|ACC456|CT_HEAD^CT Head without contrast^LOCAL||||||||||^SMITH^JOHN^MD^^DR^1234567890|||||||||||^202605101400||||||||||||Headache with focal neurological findings
```

**Field Mappings:**
- ORC-2: Placer Order Number (`orders.accession_number`)
- ORC-5: Order Status (NW=New, SC=Scheduled, IP=In Progress, CM=Complete, CA=Cancelled)
- ORC-12: Ordering Provider (`orders.ordering_physician_id`, NPI in component 9)
- OBR-2: Placer Order Number
- OBR-3: Filler Order Number (Accession Number)
- OBR-4: Exam Code and Description (`orders.exam_code`, `orders.exam_type`)
- OBR-13: Clinical Indication (`orders.clinical_indication`)
- OBR-27.4: Scheduled Date/Time (`orders.scheduled_date`)

**270 - Eligibility Inquiry**
```
MSH|^~\&|RIS|FACILITY|PAYER|PAYER|20260505110000||270^Q03|MSG004|P|2.5.1
IN1|1|POLICY123|BCBS|Blue Cross Blue Shield||||||||||GRP456
```

**Response: 271 - Eligibility Response**
```
MSH|^~\&|PAYER|PAYER|RIS|FACILITY|20260505110030||271^R03|MSG005|P|2.5.1
IN1|1|POLICY123|BCBS|Blue Cross Blue Shield||||||||||GRP456
IN2|1|123456789||20260101||||Y|||80|3000|500
```

#### 3.1.2 Outbound Messages (RIS → EMR)

**ACK - Acknowledgment (<500ms SLA)**
```
MSH|^~\&|RIS|FACILITY|EMR_SYSTEM|FACILITY|20260505103001||ACK^A04|MSG001_ACK|P|2.5.1
MSA|AA|MSG001|Message accepted successfully
```

**MSA-1 Codes:**
- AA: Application Accept
- AE: Application Error
- AR: Application Reject

**SIU^S12 - Appointment Notification**
```
MSH|^~\&|RIS|FACILITY|EMR_SYSTEM|FACILITY|20260505110000||SIU^S12|MSG006|P|2.5.1
SCH|ACC456|ACC456|||||CT_HEAD^CT Head without contrast||30|MIN||^^202605101400^^R|||||^JOHNSON^MIKE^RT||||||BOOKED
PID|1||MRN12345^^^FACILITY^MRN||DOE^JOHN^M||19800315|M
RGS|1|A
AIG|1||^CT1^MODALITY
```

**Field Mappings:**
- SCH-1: Accession Number
- SCH-11.4: Scheduled Date/Time
- SCH-11.6: Appointment Status (BOOKED, COMPLETE, CANCELLED)
- AIG-3: Resource (Room/Modality)

**ORU^R01 - Report Results (<5 min from signature)**
```
MSH|^~\&|RIS|FACILITY|EMR_SYSTEM|FACILITY|20260510150000||ORU^R01|MSG007|P|2.5.1
PID|1||MRN12345^^^FACILITY^MRN||DOE^JOHN^M||19800315|M
OBR|1||ACC456|CT_HEAD^CT Head without contrast||20260510140000|20260510143000||||||||^SMITH^JOHN^MD^^DR|||202605101500|||F||||||||||^SINGH^RAJESH^MD^^DR
OBX|1|TX|REPORT^RADIOLOGY REPORT||HISTORY: Headache with focal neurological findings.~TECHNIQUE: CT Head performed without intravenous contrast.~FINDINGS: Normal brain parenchyma...~IMPRESSION: No acute intracranial abnormality.||||||F|||202605101500
```

**Field Mappings:**
- OBR-2: Placer Order Number
- OBR-3: Filler Order Number (Accession Number)
- OBR-7: Observation Date/Time (Exam Start)
- OBR-8: Observation End Date/Time (Exam End)
- OBR-25: Report Status (F=Final, P=Preliminary, C=Corrected)
- OBR-32: Principal Result Interpreter (Radiologist)
- OBX-3: Observation Identifier
- OBX-5: Observation Value (Report Text with ~ as line separator)
- OBX-11: Observation Result Status (F=Final)

**DFT^P03 - Billing Charges**
```
MSH|^~\&|RIS|FACILITY|EMR_SYSTEM|FACILITY|20260510152000||DFT^P03|MSG008|P|2.5.1
PID|1||MRN12345^^^FACILITY^MRN||DOE^JOHN^M||19800315|M
FT1|1||ACC456||20260510|20260510|CG|70450^CT Head without contrast^CPT4||1|850.00||R51.9^Headache unspecified^ICD10
```

**Field Mappings:**
- FT1-1: Set ID
- FT1-3: Transaction ID (Accession Number)
- FT1-4: Transaction Date
- FT1-6: Transaction Type (CG=Charge)
- FT1-7: Transaction Code (CPT with description)
- FT1-10: Transaction Quantity
- FT1-11: Transaction Amount
- FT1-13: Diagnosis Code (ICD-10 with description)

#### 3.1.3 HL7 Configuration

**Message Processing:**
- Asynchronous via RabbitMQ queues (`hl7.inbound`, `hl7.outbound`)
- Retry logic: 3 attempts with exponential backoff (10s, 30s, 90s)
- Dead letter queue for failed messages
- Message archival: 7-year retention (HIPAA)

**Error Handling:**
- Invalid message format → AE (Application Error) acknowledgment
- Business rule violation → AR (Application Reject) acknowledgment
- System error → Retry with backoff, then dead letter queue

### 3.2 DICOM Integration

**Protocol:** DICOM 3.0 over TCP/IP with TLS

**Ports:**
- Production: 11112/11113 (dicom-service)
- Development: 4534 (dicom-service mock)

**Library:** dcm4che (Java)

#### 3.2.1 Modality Worklist (MWL) SCP

**Service:** C-FIND SCP on port 11112/4534

**Query Keys:**
- Scheduled Procedure Step Start Date (0040,0002)
- Scheduled Procedure Step Start Time (0040,0003)
- Scheduled Station AE Title (0040,0001)
- Patient ID (0010,0020) - MRN
- Patient Name (0010,0010)
- Accession Number (0008,0050)

**Response Attributes:**
```
(0008,0050) Accession Number: ACC456
(0010,0010) Patient Name: DOE^JOHN^M
(0010,0020) Patient ID: MRN12345
(0010,0030) Patient Birth Date: 19800315
(0010,0040) Patient Sex: M
(0020,000D) Study Instance UID: 1.2.840.xxxxx
(0032,1060) Requested Procedure Description: CT Head without contrast
(0040,0001) Scheduled Station AE Title: CT1_AE
(0040,0002) Scheduled Procedure Step Start Date: 20260510
(0040,0003) Scheduled Procedure Step Start Time: 140000
(0040,0100) Scheduled Procedure Step Sequence:
  (0008,0060) Modality: CT
  (0040,0007) Scheduled Procedure Step Description: CT Head
```

**Security:**
- AE Title validation (`rooms.dicom_ae_title`)
- IP address whitelist
- DICOM TLS encryption
- Optional mutual TLS (mTLS)

#### 3.2.2 Modality Performed Procedure Step (MPPS)

**N-CREATE (Exam Started)**
```
(0010,0020) Patient ID: MRN12345
(0020,000D) Study Instance UID: 1.2.840.xxxxx
(0040,0252) Performed Procedure Step Status: IN PROGRESS
(0040,0253) Performed Procedure Step ID: PPS001
(0040,0254) Performed Procedure Step Description: CT Head
(0040,0244) Performed Procedure Step Start Date: 20260510
(0040,0245) Performed Procedure Step Start Time: 140500
```

**Updates:** `scheduled_exams.exam_status = 'IN_PROGRESS'`

**N-SET (Exam Completed)**
```
(0040,0252) Performed Procedure Step Status: COMPLETED
(0040,0250) Performed Procedure Step End Date: 20260510
(0040,0251) Performed Procedure Step End Time: 142500
(0040,0340) Performed Series Sequence:
  (0020,000E) Series Instance UID: 1.2.840.xxxxx.1
  (0008,0060) Modality: CT
  (0020,0011) Series Number: 1
  (0008,0021) Series Date: 20260510
  (0008,0031) Series Time: 140500
```

**Updates:** `scheduled_exams.exam_status = 'COMPLETED'`

#### 3.2.3 Storage Commitment

**N-ACTION Request (from RIS to PACS)**
```
Transaction UID: 1.2.840.113619.2.xx
Referenced SOP Class UID: 1.2.840.10008.5.1.4.1.1.2 (CT Image Storage)
Referenced SOP Instance UID: 1.2.840.xxxxx.image1
```

**N-EVENT-REPORT Response (from PACS to RIS)**
```
Transaction UID: 1.2.840.113619.2.xx
Event Type ID: 1 (Storage Commitment Request Successful)
Referenced SOP Sequence:
  Referenced SOP Class UID: 1.2.840.10008.5.1.4.1.1.2
  Referenced SOP Instance UID: 1.2.840.xxxxx.image1
```

**Timeout:** 5 minutes, triggers alert if no response

**Updates:** `scheduled_exams.storage_commitment_status = 'CONFIRMED'`, `pacs_storage_confirmed = TRUE`

#### 3.2.4 Query/Retrieve (Prior Studies)

**C-FIND Query**
```
Query Level: STUDY
Patient ID: MRN12345
Study Date: 20250101-20260501
Modality: CT
```

**C-FIND Response**
```
Study Instance UID: 1.2.840.xxxxx.study1
Study Date: 20250315
Study Description: CT Chest
Number of Study Related Series: 3
Number of Study Related Instances: 150
```

**C-MOVE Retrieve**
```
Move Destination AE Title: RIS_VIEWER_AE
Study Instance UID: 1.2.840.xxxxx.study1
```

### 3.3 PACS Integration

**PACS Operations:**
- C-STORE: Modality → PACS (image storage)
- C-FIND: RIS → PACS (query prior studies)
- C-MOVE: PACS → RIS Viewer (retrieve prior studies)
- WADO-RS: PACS → Frontend (web-based image viewing)

**PACS Configuration:**
- PACS_AE_TITLE: PACS application entity title
- PACS_HOST: PACS server hostname/IP
- PACS_PORT: PACS DICOM port (typically 104 or 11112)
- PACS_URL: PACS web viewer URL (e.g., `https://pacs.facility.com/viewer?study={study_uid}`)
- PACS_USERNAME: Authentication username (if required)
- PACS_PASSWORD: Authentication password (if required)

**Integration Pattern:**
- RIS stores DICOM metadata only (Study Instance UID, Series UID, Image Count)
- PACS stores actual DICOM images
- Frontend embeds PACS viewer via iframe or WADO-RS

### 3.4 AI Service Integration

**Authentication:** API Key in `Authorization` header

**Circuit Breaker Configuration (Resilience4j):**
- Failure threshold: 50% failure rate over 10 requests
- Wait duration: 60 seconds in open state before half-open
- Permitted calls in half-open: 3 test calls
- Fallback: Cached response or null (triggers manual workflow)

#### 3.4.1 Appropriateness Check API

**Endpoint:** POST /ai/appropriateness

**Request:**
```json
{
  "exam_type": "CT_HEAD",
  "clinical_indication": "Headache with focal neurological findings",
  "patient_age": 46,
  "patient_sex": "M",
  "prior_imaging": ["CT_HEAD_20250315"],
  "relevant_history": ["Hypertension", "Diabetes"]
}
```

**Response (Success):**
```json
{
  "score": 7,
  "rating": "USUALLY_APPROPRIATE",
  "rationale": "CT Head without contrast is appropriate for evaluation of headache with focal neurological findings. Score: 7 (Usually Appropriate) per ACR Appropriateness Criteria.",
  "alternative_exams": [
    {
      "exam_type": "MRI_HEAD",
      "score": 8,
      "rationale": "MRI provides superior soft tissue contrast and is the preferred modality for focal neurological deficits."
    }
  ],
  "references": ["ACR Appropriateness Criteria - Headache"],
  "response_time_ms": 2500
}
```

**SLA:** 3 seconds  
**Caching:** 24-hour TTL by (exam_type, clinical_indication, patient_age) key  
**Fallback:** Return null, order proceeds without AI scoring

#### 3.4.2 Triage Priority API

**Endpoint:** POST /ai/triage

**Request:**
```json
{
  "exam_id": "uuid",
  "accession_number": "ACC456",
  "exam_type": "CT_HEAD",
  "clinical_indication": "Headache with focal neurological findings",
  "priority_level": "URGENT",
  "patient_age": 46,
  "exam_datetime": "2026-05-10T14:05:00Z",
  "image_count": 150,
  "study_instance_uid": "1.2.840.xxxxx"
}
```

**Response (Success):**
```json
{
  "priority": 4,
  "priority_label": "URGENT",
  "urgency_factors": [
    "STAT_ORDER",
    "FOCAL_NEUROLOGICAL_FINDINGS",
    "AGE_OVER_40"
  ],
  "estimated_complexity": "MODERATE",
  "recommended_radiologist_specialty": "NEURORADIOLOGY",
  "response_time_ms": 1800
}
```

**Priority Scale:**
- 5: STAT Critical (suspected stroke, hemorrhage, trauma)
- 4: Urgent (focal findings, severe symptoms)
- 3: Routine+ (non-specific symptoms, follow-up)
- 2: Routine (screening, chronic conditions)
- 1: Teaching cases (academic review)

**SLA:** 2 seconds  
**Caching:** None (exam-specific)  
**Fallback:** Default priority = 3 (Routine+)

#### 3.4.3 NLP Coding API

**Endpoint:** POST /ai/coding

**Request:**
```json
{
  "report_text": "HISTORY: Headache with focal neurological findings.\nTECHNIQUE: CT Head performed without intravenous contrast.\nFINDINGS: Normal brain parenchyma without hemorrhage, mass effect, or midline shift. Ventricles and sulci are normal in size and configuration. No acute fracture.\nIMPRESSION: No acute intracranial abnormality.",
  "exam_type": "CT_HEAD",
  "exam_code": "70450"
}
```

**Response (Success):**
```json
{
  "cpt_codes": [
    {
      "code": "70450",
      "description": "Computed tomography, head or brain; without contrast material",
      "confidence": 0.95,
      "rationale": "Report explicitly states 'CT Head performed without intravenous contrast'"
    }
  ],
  "icd10_codes": [
    {
      "code": "R51.9",
      "description": "Headache, unspecified",
      "confidence": 0.88,
      "rationale": "History section mentions 'Headache' without further specification"
    },
    {
      "code": "G44.1",
      "description": "Vascular headache, not elsewhere classified",
      "confidence": 0.62,
      "rationale": "Focal neurological findings may suggest vascular etiology"
    }
  ],
  "response_time_ms": 4200
}
```

**Confidence Thresholds:**
- >90%: Auto-accept eligible (green)
- 80-90%: Review recommended (yellow)
- <80%: Manual review required (red)

**SLA:** 5 seconds  
**Caching:** 1-hour TTL by report_text hash  
**Fallback:** Return empty arrays, billing specialist codes manually

#### 3.4.4 Voice-to-Text Streaming API

**Protocol:** WebSocket (WSS)

**Endpoint:** WSS /transcribe

**Connection:**
```javascript
const ws = new WebSocket('wss://voice-api.domain.com/transcribe', {
  headers: {
    'Authorization': 'Bearer {VOICE_API_KEY}'
  }
});
```

**Audio Format:**
- PCM 16-bit 16kHz mono
- Binary chunks (1-2 seconds each)
- Base64 encoded for WebSocket text frames

**Request (Audio Chunk):**
```json
{
  "audio_chunk": "base64_encoded_pcm_data",
  "chunk_index": 1,
  "session_id": "uuid",
  "language": "en-US",
  "medical_terminology_enabled": true
}
```

**Response (Transcription Chunk):**
```json
{
  "transcription_text": "CT head performed without intravenous contrast",
  "confidence": 0.95,
  "is_final": false,
  "section_detected": "TECHNIQUE",
  "timestamp": "2026-05-10T14:50:00.123Z",
  "latency_ms": 180
}
```

**Section Detection:**
- Auto-detects: HISTORY, TECHNIQUE, FINDINGS, IMPRESSION, RECOMMENDATIONS
- Inserts section headers automatically

**SLA:** <200ms latency per chunk  
**Fallback:** Frontend displays "Voice service offline, typing mode enabled"

### 3.5 FHIR R4 Integration

**Endpoint:** HTTP REST API on port 8081

**Authentication:** OAuth 2.0 with scopes (`read:patient`, `read:report`)

**Rate Limiting:** 100 requests/minute per API key

#### 3.5.1 Patient Resource

**GET /fhir/Patient/{id}**

**Response:**
```json
{
  "resourceType": "Patient",
  "id": "uuid",
  "identifier": [
    {
      "use": "usual",
      "type": {
        "coding": [
          {
            "system": "http://terminology.hl7.org/CodeSystem/v2-0203",
            "code": "MR"
          }
        ]
      },
      "system": "urn:oid:1.2.3.4.5",
      "value": "MRN12345"
    }
  ],
  "name": [
    {
      "use": "official",
      "family": "Doe",
      "given": ["John", "M"]
    }
  ],
  "gender": "male",
  "birthDate": "1980-03-15",
  "address": [
    {
      "line": ["123 Main St"],
      "city": "City",
      "state": "ST",
      "postalCode": "12345"
    }
  ],
  "telecom": [
    {
      "system": "phone",
      "value": "555-1234"
    }
  ]
}
```

#### 3.5.2 DiagnosticReport Resource

**GET /fhir/DiagnosticReport/{id}**

**Response:**
```json
{
  "resourceType": "DiagnosticReport",
  "id": "uuid",
  "status": "final",
  "code": {
    "coding": [
      {
        "system": "http://loinc.org",
        "code": "24627-2",
        "display": "CT Head"
      }
    ]
  },
  "subject": {
    "reference": "Patient/uuid"
  },
  "effectiveDateTime": "2026-05-10T14:05:00Z",
  "issued": "2026-05-10T15:00:00Z",
  "performer": [
    {
      "reference": "Practitioner/uuid",
      "display": "Dr. Rajesh Singh"
    }
  ],
  "conclusion": "No acute intracranial abnormality."
}
```

---

## 4. Environment Variables

| Variable Name | Description | Environment | Provider | Required | Example | Documentation URL |
|---------------|-------------|-------------|----------|----------|---------|-------------------|
| **Database & Cache** |
| DATABASE_URL | PostgreSQL connection string | Server | orchestrator | Yes | postgresql://user:pass@localhost:4532/ris_db | https://www.postgresql.org/docs/ |
| DB_ENCRYPTION_KEY | AES-256 key for PHI field encryption | Server | system_generated | Yes | base64_32_byte_key | N/A |
| COLUMN_ENCRYPTION_KEY | Column-level encryption key | Server | system_generated | Yes | base64_32_byte_key | N/A |
| REDIS_URL | Redis connection string | Server | orchestrator | Yes | redis://localhost:6379 | https://redis.io/docs/ |
| RABBITMQ_URL | RabbitMQ connection string | Server | orchestrator | Yes | amqp://user:pass@localhost:5672 | https://www.rabbitmq.com/docs |
| **HL7 Integration** |
| HL7_EMR_HOST | EMR system hostname/IP for HL7 | Server | user | Yes | emr.hospital.local | Vendor documentation |
| HL7_EMR_PORT | EMR HL7 port | Server | user | Yes | 2575 | Vendor documentation |
| HL7_LISTEN_PORT | RIS HL7 listen port | Server | orchestrator | Yes | 4533 (dev), 2575 (prod) | N/A |
| **DICOM Configuration** |
| DICOM_AE_TITLE | RIS DICOM application entity title | Server | user | Yes | RIS_AE | DICOM specification |
| DICOM_LISTEN_PORT | DICOM SCP listen port | Server | orchestrator | Yes | 4534 (dev), 11112 (prod) | N/A |
| PACS_AE_TITLE | PACS application entity title | Server | user | Yes | PACS_AE | PACS documentation |
| PACS_HOST | PACS server hostname/IP | Server | user | Yes | pacs.hospital.local | PACS documentation |
| PACS_PORT | PACS DICOM port | Server | user | Yes | 11112 | PACS documentation |
| PACS_URL | PACS web viewer URL | Server | user | No | https://pacs.hospital.com/viewer | PACS documentation |
| PACS_USERNAME | PACS authentication username | Server | user | No | ris_user | PACS documentation |
| PACS_PASSWORD | PACS authentication password | Server | user | No | encrypted_password | PACS documentation |
| **EMR FHIR Integration** |
| FHIR_BASE_URL | EMR FHIR server base URL | Server | user | No | https://emr.hospital.com/fhir/r4 | EMR FHIR documentation |
| FHIR_CLIENT_ID | OAuth 2.0 client ID for FHIR | Server | user | No | ris_fhir_client | EMR FHIR documentation |
| FHIR_CLIENT_SECRET | OAuth 2.0 client secret for FHIR | Server | user | No | encrypted_secret | EMR FHIR documentation |
| **AI Services** |
| AI_APPROPRIATENESS_API_KEY | ACR Select appropriateness API key | Server | user | Yes | sk_live_xxxxx | https://www.acr.org/Clinical-Resources/ACR-Appropriateness-Criteria |
| AI_APPROPRIATENESS_URL | Appropriateness API endpoint | Server | user | Yes | https://api.acr.org/appropriateness | https://www.acr.org/Clinical-Resources/ACR-Appropriateness-Criteria |
| AI_TRIAGE_API_KEY | Triage priority API key | Server | user | Yes | sk_live_xxxxx | Vendor documentation |
| AI_TRIAGE_URL | Triage API endpoint | Server | user | Yes | https://api.vendor.com/triage | Vendor documentation |
| AI_CODING_API_KEY | NLP coding API key | Server | user | Yes | sk_live_xxxxx | Vendor documentation |
| AI_CODING_URL | NLP coding API endpoint | Server | user | Yes | https://api.vendor.com/coding | Vendor documentation |
| VOICE_SERVICE_URL | Voice-to-text WebSocket URL | Server | user | Yes | wss://voice.vendor.com/transcribe | Vendor documentation |
| VOICE_API_KEY | Voice service API key | Server | user | Yes | sk_live_xxxxx | Vendor documentation |
| **Insurance Eligibility** |
| INSURANCE_API_URL | Insurance eligibility API endpoint | Server | user | No | https://api.clearinghouse.com/eligibility | Clearinghouse documentation |
| INSURANCE_API_KEY | Insurance API key | Server | user | No | api_key_xxxxx | Clearinghouse documentation |
| **Application Security** |
| JWT_SECRET | JWT token signing secret | Server | system_generated | Yes | base64_64_byte_key | N/A |
| JWT_EXPIRATION | JWT token expiration duration | Server | orchestrator | Yes | 15m | N/A |
| REFRESH_TOKEN_EXPIRATION | Refresh token expiration duration | Server | orchestrator | Yes | 7d | N/A |
| **Application Configuration** |
| APP_ENV | Application environment | Server | orchestrator | Yes | development, staging, production | N/A |
| SERVER_PORT | Application server port | Server | orchestrator | Yes | 4100 (dev), 8080 (prod) | N/A |

**Note:** All user-provided variables (marked "Provider: user") must be configured via Project Settings before deployment. System-generated variables are automatically created. Orchestrator variables are set by the deployment environment.

---

## 5. Open Questions

### 5.1 PACS Vendor Compatibility

**Question:** Which PACS vendor(s) are in scope for MVP integration testing?

**Impact:** Each PACS vendor requires validation for:
- DICOM Modality Worklist (C-FIND) compatibility
- Storage Commitment (N-ACTION) support
- Query/Retrieve (C-FIND/C-MOVE) for prior studies
- WADO-RS web viewer integration

**Recommendation:** Prioritize top 3 PACS vendors (Sectra, GE, Fujifilm) for initial support.

### 5.2 EMR Vendor Priority

**Question:** Which EMR systems are most common in the target market?

**Impact:** HL7 interface development effort varies by vendor:
- Epic: Custom Z-segments, requires Epic-specific adapter (~3 weeks)
- Cerner: Non-standard OBR field mappings, requires Cerner adapter (~2 weeks)
- Allscripts: Standard HL7 v2.5.1, minimal customization (~1 week)

**Recommendation:** Build adapters for top 2 EMR vendors in MVP, provide generic adapter for others.

### 5.3 AI Service Hosting Model

**Question:** Are cloud-hosted AI services acceptable, or must they be deployed on-premise?

**Impact:**
- **Cloud-hosted (current design):** Lower infrastructure cost, dependent on internet connectivity
- **On-premise:** Deploy AI service Docker containers locally, higher infrastructure cost (+4 servers @ 8 vCPU/32 GB RAM), better latency/reliability

**Recommendation:** Cloud-hosted for MVP, on-premise option for enterprise tier.

### 5.4 Voice-to-Text Medical Terminology

**Question:** What level of medical terminology accuracy is required? (Standard: 90%, Specialized: 95%, Expert: 98%)

**Impact:**
- Standard (90%): Generic voice-to-text model, lower cost
- Specialized (95%): Custom radiology vocabulary training, moderate cost
- Expert (98%): Custom model + user feedback loop, higher cost

**Recommendation:** Target 95% with custom radiology vocabulary (ACR RadLex ontology).

### 5.5 Disaster Recovery Requirements

**Question:** What are the RTO (Recovery Time Objective) and RPO (Recovery Point Objective) requirements?

**Impact on Backup Strategy:**
- **RTO 4 hours / RPO 1 hour (current design):** Multi-AZ failover, hourly snapshots
- **RTO 1 hour / RPO 15 minutes:** Multi-region active-active, continuous replication, higher cost (+50%)
- **RTO 24 hours / RPO 24 hours:** Daily backups only, lower cost (-30%)

**Recommendation:** RTO 4 hours / RPO 1 hour for MVP, provide RTO/RPO SLA options for enterprise tier.

---

**END OF API SPECIFICATION DOCUMENT**
