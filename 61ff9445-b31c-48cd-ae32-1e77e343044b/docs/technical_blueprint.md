# Technical Blueprint - Section 1: HIPAA-Compliant Data Layer

## 1.1 Overview

### Summary

The HIPAA-Compliant Data Layer implements a comprehensive security architecture that ensures Protected Health Information (PHI) is safeguarded at every level of the system. This multi-layered approach combines encryption, audit logging, access control, and data retention policies to meet and exceed HIPAA Security Rule requirements.

### Key Security Principles

**1. Defense in Depth**
- Multiple layers of security controls (application, database, network, storage)
- No single point of failure in security architecture
- Redundant protection mechanisms for critical data

**2. Encryption Everywhere**
- TLS 1.3 for all data in transit
- AES-256 encryption for data at rest (database, S3, backups)
- Field-level Fernet encryption for highly sensitive PII/PHI
- End-to-end encryption for HL7 and DICOM transmissions

**3. Comprehensive Audit Logging**
- All PHI access logged with immutable audit trail
- SHA-256 hash chain for tamper detection
- 7-year retention with tiered storage strategy
- Real-time alerting for security anomalies

**4. Granular Access Control**
- 7 RBAC roles with principle of least privilege
- PostgreSQL Row-Level Security (RLS) for data isolation
- Session-based context enforcement
- Automatic PHI access flagging

### Compliance Requirements

**HIPAA Security Rule Compliance:**
- § 164.312(a)(2)(iv) - Encryption and Decryption (addressable)
- § 164.312(e)(1) - Transmission Security (required)
- § 164.312(b) - Audit Controls (required)
- § 164.308(a)(4) - Information Access Management (required)
- § 164.312(d) - Person or Entity Authentication (required)

**Data Retention Requirements:**
- **PHI Access Logs**: 6 years minimum (HIPAA) + 1 year grace = 7 years total
- **Clinical Records**: Follow state-specific requirements (typically 6-10 years)
- **Authentication Logs**: 1 year minimum
- **Financial Records**: 7 years (IRS requirement)

**Industry Standards:**
- NIST SP 800-52 Rev. 2 - Guidelines for TLS Implementations
- NIST SP 800-57 - Recommendation for Key Management
- NIST SP 800-66 - HIPAA Security Rule Implementation Guide

---

## 1.2 Audit Trail System

### Architecture Overview

The audit trail system employs a **multi-layered capture approach** to ensure comprehensive logging of all PHI access and system actions with guaranteed immutability and tamper detection.

#### Multi-Layered Capture Strategy

**1. Application Layer Capture**

**Middleware Pipeline:**
```python
# AuditMiddleware intercepts all HTTP requests/responses
class AuditMiddleware:
    async def dispatch(self, request: Request, call_next):
        # Extract user context from JWT
        user_id = extract_user_from_jwt(request)
        user_role = extract_role_from_jwt(request)
        
        # Generate correlation ID
        request_id = str(uuid.uuid4())
        request.state.request_id = request_id
        
        # Process request
        start_time = time.time()
        response = await call_next(request)
        duration = time.time() - start_time
        
        # Determine resource type and PHI flag
        resource_type = self._get_resource_type(request.url.path)
        phi_flag = resource_type in ['ORDER', 'PATIENT', 'REPORT', 'EXAM']
        
        # Log action asynchronously (non-blocking)
        await self._log_audit_entry(
            user_id=user_id,
            action=self._get_action(request.method),
            resource_type=resource_type,
            resource_id=self._extract_resource_id(request.url.path),
            phi_flag=phi_flag,
            ip_address=request.client.host,
            user_agent=request.headers.get('user-agent'),
            request_id=request_id,
            duration_ms=duration * 1000,
            status_code=response.status_code
        )
        
        return response
```

**Service Layer Decorators:**
```python
# @audit_action decorator for service methods
def audit_action(action: str, resource_type: str):
    def decorator(func):
        @wraps(func)
        async def wrapper(*args, **kwargs):
            # Extract resource_id from method arguments
            resource_id = kwargs.get('id') or (args[0] if args else None)
            
            # Capture before state for UPDATE actions
            before_state = None
            if action == 'UPDATE' and resource_id:
                before_state = await get_resource_snapshot(resource_type, resource_id)
            
            # Execute business logic
            result = await func(*args, **kwargs)
            
            # Capture after state for UPDATE actions
            changes = None
            if action == 'UPDATE' and before_state:
                after_state = await get_resource_snapshot(resource_type, resource_id)
                changes = compute_diff(before_state, after_state)
            
            # Log audit entry
            await create_audit_log(
                user_id=get_current_user_id(),
                action=action,
                resource_type=resource_type,
                resource_id=resource_id or result.id,
                phi_flag=(resource_type in ['ORDER', 'PATIENT', 'REPORT', 'EXAM']),
                changes=changes
            )
            
            return result
        return wrapper
    return decorator

# Example usage
@audit_action(action="READ", resource_type="PATIENT")
async def get_patient(patient_id: UUID, current_user: User):
    return await patient_repository.get(patient_id)
```

**Authentication Event Handlers:**
```python
# Login/Logout tracking
async def handle_login(user_id: UUID, success: bool, ip_address: str, user_agent: str):
    await create_audit_log(
        user_id=user_id,
        action='LOGIN',
        resource_type='USER',
        resource_id=user_id,
        phi_flag=False,
        ip_address=ip_address,
        user_agent=user_agent,
        changes={'status': 'success' if success else 'failed'}
    )
    
    # Track failed login attempts in Redis
    if not success:
        await increment_failed_login_counter(user_id)
```

**2. Database Layer Capture (Defense in Depth)**

PostgreSQL triggers provide backup logging even if application layer fails:

```sql
-- Trigger function for patient table
CREATE OR REPLACE FUNCTION log_patient_audit()
RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO audit_logs_backup (
        user_id,
        action,
        resource_type,
        resource_id,
        phi_flag,
        changes,
        timestamp
    ) VALUES (
        current_setting('app.current_user_id', true)::UUID,
        TG_OP,  -- INSERT, UPDATE, DELETE
        'PATIENT',
        COALESCE(NEW.patient_id, OLD.patient_id),
        true,
        jsonb_build_object(
            'old', row_to_json(OLD),
            'new', row_to_json(NEW)
        ),
        NOW()
    );
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Apply trigger to patient table
CREATE TRIGGER audit_patient_changes
AFTER INSERT OR UPDATE OR DELETE ON patients
FOR EACH ROW EXECUTE FUNCTION log_patient_audit();
```

### SHA-256 Hash Chain Implementation

The audit log implements a **blockchain-inspired hash chain** where each entry cryptographically links to the previous entry, creating a tamper-evident audit trail.

#### Hash Chain Structure

```
Entry 1: previous_hash = NULL (genesis), current_hash = SHA256(entry1_data)
Entry 2: previous_hash = Entry1.current_hash, current_hash = SHA256(entry2_data + Entry1.current_hash)
Entry 3: previous_hash = Entry2.current_hash, current_hash = SHA256(entry3_data + Entry2.current_hash)
```

Any modification to Entry 2 would:
1. Change Entry 2's current_hash
2. Break the link to Entry 3 (Entry3.previous_hash ≠ Entry2.current_hash)
3. Invalidate all subsequent entries in the chain

#### Hash Calculation Algorithm

```python
import hashlib
import json
from datetime import datetime
from typing import Optional

def calculate_hash(log_entry: AuditLog, previous_hash: Optional[str] = None) -> str:
    """
    Calculate SHA-256 hash for audit log entry.
    
    Fields included (in order):
    - log_id, user_id, action, resource_type, resource_id
    - phi_flag, ip_address, user_agent, request_id
    - changes (JSON serialized), timestamp, previous_hash
    """
    
    hash_input = "|".join([
        str(log_entry.log_id),
        str(log_entry.user_id),
        log_entry.action,
        log_entry.resource_type,
        str(log_entry.resource_id),
        str(log_entry.phi_flag),
        log_entry.ip_address or "",
        log_entry.user_agent or "",
        str(log_entry.request_id) if log_entry.request_id else "",
        json.dumps(log_entry.changes, sort_keys=True) if log_entry.changes else "",
        log_entry.timestamp.isoformat(),
        previous_hash or ""
    ])
    
    return hashlib.sha256(hash_input.encode('utf-8')).hexdigest()

async def create_audit_log(log_data: dict) -> AuditLog:
    """Create new audit log with hash chain validation."""
    
    # Get previous log entry (last by timestamp)
    previous_log = await db.query(AuditLog).order_by(
        AuditLog.timestamp.desc()
    ).first()
    
    # Calculate hash for new entry
    new_log = AuditLog(**log_data)
    new_log.previous_hash = previous_log.current_hash if previous_log else None
    new_log.current_hash = calculate_hash(new_log, new_log.previous_hash)
    
    # Insert with transaction (atomic)
    async with db.transaction():
        await db.insert(new_log)
    
    return new_log
```

#### Tamper Detection and Verification

```python
async def verify_audit_chain(start_date: datetime, end_date: datetime) -> VerificationReport:
    """
    Verify integrity of audit log chain for a date range.
    
    Returns:
    - total_entries: int
    - verified_entries: int
    - broken_chains: List[dict] (log_id, expected_hash, actual_hash)
    - tampered_entries: List[dict] (log_id, reason)
    """
    
    logs = await db.query(AuditLog).filter(
        AuditLog.timestamp.between(start_date, end_date)
    ).order_by(AuditLog.timestamp.asc()).all()
    
    broken_chains = []
    tampered_entries = []
    
    for i, log in enumerate(logs):
        # Verify hash chain link
        if i > 0:
            expected_previous_hash = logs[i-1].current_hash
            if log.previous_hash != expected_previous_hash:
                broken_chains.append({
                    "log_id": log.log_id,
                    "timestamp": log.timestamp,
                    "expected_previous_hash": expected_previous_hash,
                    "actual_previous_hash": log.previous_hash
                })
        
        # Verify current hash
        recalculated_hash = calculate_hash(log, log.previous_hash)
        if log.current_hash != recalculated_hash:
            tampered_entries.append({
                "log_id": log.log_id,
                "timestamp": log.timestamp,
                "stored_hash": log.current_hash,
                "calculated_hash": recalculated_hash
            })
    
    return VerificationReport(
        total_entries=len(logs),
        verified_entries=len(logs) - len(broken_chains) - len(tampered_entries),
        broken_chains=broken_chains,
        tampered_entries=tampered_entries
    )
```

### Retention Strategy (3-Tier Storage)

The audit trail system implements a **tiered storage strategy** aligned with HIPAA's 6-year minimum retention requirement and cost optimization:

```
┌─────────────────────────────────────────────────────────────────┐
│ Audit Log Lifecycle (7-year retention: 6 years + 1 year grace)│
└─────────────────────────────────────────────────────────────────┘

Month 0-12:   Hot Storage (PostgreSQL)
              ├─ Active queries, real-time search
              ├─ Monthly partitions
              └─ Daily backup to S3

Month 12-72:  Warm Storage (S3 + Glacier Instant Retrieval)
              ├─ Compressed Parquet format
              ├─ S3 Object Lock (compliance mode)
              ├─ Query via AWS Athena
              └─ Retrieval: milliseconds

Month 72-84:  Cold Storage (S3 Glacier Deep Archive)
              ├─ Compressed archives by year
              ├─ S3 Object Lock (compliance mode)
              ├─ Legal hold capability
              └─ Retrieval: 12-48 hours

Month 84+:    Deletion (after grace period)
              ├─ Automated deletion job
              ├─ Compliance review required
              └─ Deletion logs retained permanently
```

#### Hot Storage (0-12 Months) - PostgreSQL

**Database Schema:**
```sql
CREATE TABLE audit_logs (
    log_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL,
    action VARCHAR(50) NOT NULL CHECK (action IN ('CREATE', 'READ', 'UPDATE', 'DELETE', 'SIGN', 'LOGIN', 'LOGOUT', 'EXPORT')),
    resource_type VARCHAR(50) NOT NULL CHECK (resource_type IN ('ORDER', 'PATIENT', 'REPORT', 'EXAM', 'USER')),
    resource_id UUID NOT NULL,
    phi_flag BOOLEAN NOT NULL DEFAULT FALSE,
    ip_address VARCHAR(45),
    user_agent TEXT,
    request_id UUID,
    changes JSONB,
    timestamp TIMESTAMP NOT NULL DEFAULT NOW(),
    previous_hash VARCHAR(64), -- SHA-256 hash of previous log entry
    current_hash VARCHAR(64) NOT NULL -- SHA-256 hash of current log entry
) PARTITION BY RANGE (timestamp);

-- Create partition for current month
CREATE TABLE audit_logs_2026_05 PARTITION OF audit_logs
FOR VALUES FROM ('2026-05-01') TO ('2026-06-01');

-- Indexes for common query patterns
CREATE INDEX idx_audit_logs_2026_05_user_timestamp 
    ON audit_logs_2026_05(user_id, timestamp DESC);
CREATE INDEX idx_audit_logs_2026_05_resource 
    ON audit_logs_2026_05(resource_type, resource_id);
CREATE INDEX idx_audit_logs_2026_05_phi_timestamp 
    ON audit_logs_2026_05(phi_flag, timestamp DESC) WHERE phi_flag = true;
```

#### Warm Archive (12-72 Months) - S3 + Glacier

**Archive Process:**
```python
async def archive_partition(partition_name: str, month_date: date):
    """Archive PostgreSQL partition to S3 after 12 months."""
    
    # 1. Export partition to compressed Parquet format
    logs = await db.query(AuditLog).from_partition(partition_name).all()
    
    parquet_buffer = convert_to_parquet(logs, compression='snappy')
    
    # 2. Calculate archive integrity hash
    archive_hash = hashlib.sha256(parquet_buffer).hexdigest()
    
    # 3. Upload to S3 with Object Lock
    s3_key = f"audit-logs/warm/{month_date.year}/{month_date.month:02d}/audit_logs_{partition_name}.parquet"
    
    s3_client.put_object(
        Bucket='ris-audit-archive',
        Key=s3_key,
        Body=parquet_buffer,
        ObjectLockMode='COMPLIANCE',
        ObjectLockRetainUntilDate=month_date + relativedelta(years=6),
        Metadata={
            'partition_name': partition_name,
            'archive_hash': archive_hash,
            'record_count': str(len(logs)),
            'archived_date': datetime.utcnow().isoformat()
        }
    )
    
    # 4. Verify upload
    verify_s3_archive(s3_key, archive_hash, len(logs))
    
    # 5. Record archive metadata
    await db.insert(ArchiveMetadata(
        partition_name=partition_name,
        s3_key=s3_key,
        archive_hash=archive_hash,
        record_count=len(logs),
        archived_at=datetime.utcnow(),
        retention_until=month_date + relativedelta(years=6),
        storage_tier='WARM'
    ))
    
    # 6. Drop PostgreSQL partition (after verification)
    await db.execute(f"DROP TABLE {partition_name}")
```

**Query Access via AWS Athena:**
```sql
-- Create external table for Athena
CREATE EXTERNAL TABLE audit_logs_archived (
    log_id STRING,
    user_id STRING,
    action STRING,
    resource_type STRING,
    resource_id STRING,
    phi_flag BOOLEAN,
    ip_address STRING,
    user_agent STRING,
    request_id STRING,
    changes STRING,
    timestamp TIMESTAMP,
    previous_hash STRING,
    current_hash STRING
)
STORED AS PARQUET
LOCATION 's3://ris-audit-archive/audit-logs/warm/'
PARTITIONED BY (year INT, month INT);

-- Example query
SELECT user_id, action, resource_type, timestamp
FROM audit_logs_archived
WHERE year = 2025 AND month = 6
  AND user_id = 'abc-123-def'
  AND phi_flag = true
ORDER BY timestamp DESC
LIMIT 100;
```

### Alerting Rules

#### 1. Failed Login Detection

**Rule Definition:**
- **Trigger:** >3 failed login attempts from same user within 15 minutes
- **Severity:** HIGH
- **Actions:** Alert security team, lock user account (30 minutes), log to security incident table

**Implementation:**
```python
class FailedLoginDetector:
    """Detect and respond to failed login attempts."""
    
    THRESHOLD = 3
    WINDOW_MINUTES = 15
    LOCKOUT_MINUTES = 30
    
    async def process_login_event(self, audit_log: AuditLog):
        """Process LOGIN action and detect failures."""
        
        if audit_log.action != 'LOGIN':
            return
        
        # Failed login indicated by changes field
        is_failed = audit_log.changes and audit_log.changes.get('status') == 'failed'
        
        if not is_failed:
            # Successful login: clear failed attempts counter
            await redis.delete(f"failed_logins:{audit_log.user_id}")
            return
        
        # Track failed attempt
        key = f"failed_logins:{audit_log.user_id}"
        pipe = redis.pipeline()
        pipe.zadd(key, {str(audit_log.log_id): audit_log.timestamp.timestamp()})
        pipe.expire(key, self.WINDOW_MINUTES * 60)
        await pipe.execute()
        
        # Count recent failures
        window_start = (datetime.utcnow() - timedelta(minutes=self.WINDOW_MINUTES)).timestamp()
        failed_count = await redis.zcount(key, window_start, '+inf')
        
        if failed_count > self.THRESHOLD:
            await self._trigger_alert(audit_log, failed_count)
            await self._lock_account(audit_log.user_id)
    
    async def _trigger_alert(self, audit_log: AuditLog, failed_count: int):
        """Send alert for excessive failed logins."""
        
        user = await db.query(User).get(audit_log.user_id)
        
        alert = Alert(
            alert_type='FAILED_LOGIN_THRESHOLD',
            severity='HIGH',
            user_id=audit_log.user_id,
            username=user.username,
            ip_address=audit_log.ip_address,
            failed_count=failed_count,
            window_minutes=self.WINDOW_MINUTES,
            timestamp=audit_log.timestamp,
            details={
                'user_agent': audit_log.user_agent,
                'recent_ips': await self._get_recent_ips(audit_log.user_id)
            }
        )
        
        # Send notifications
        await notification_service.send_alert(
            channels=['slack', 'email'],
            recipients=['security-team@hospital.com'],
            alert=alert,
            template='failed_login_threshold'
        )
```

#### 2. After-Hours Access Detection

**Rule Definition:**
- **Trigger:** PHI access (phi_flag=true) outside business hours (7am-7pm) on weekdays
- **Severity:** MEDIUM (HIGH if VIP patient)
- **Exceptions:** On-call radiologists, emergency department users, scheduled reports

**Implementation:**
```python
class AfterHoursAccessDetector:
    """Detect and alert on after-hours PHI access."""
    
    BUSINESS_HOURS_START = 7  # 7 AM
    BUSINESS_HOURS_END = 19   # 7 PM
    
    async def process_audit_log(self, audit_log: AuditLog):
        """Check for after-hours access."""
        
        # Only check PHI access
        if not audit_log.phi_flag:
            return
        
        # Skip LOGIN/LOGOUT actions
        if audit_log.action in ['LOGIN', 'LOGOUT']:
            return
        
        # Check if after hours
        hour = audit_log.timestamp.hour
        is_weekend = audit_log.timestamp.weekday() >= 5  # Saturday=5, Sunday=6
        
        is_after_hours = (
            is_weekend or 
            hour < self.BUSINESS_HOURS_START or 
            hour >= self.BUSINESS_HOURS_END
        )
        
        if not is_after_hours:
            return
        
        # Check for exceptions
        if await self._is_exception(audit_log):
            return
        
        # Determine severity (HIGH if VIP patient)
        severity = await self._determine_severity(audit_log)
        
        await self._trigger_alert(audit_log, severity)
```

#### 3. VIP Patient Access

**Rule Definition:**
- **Trigger:** Any access to patient record with is_vip=true
- **Severity:** HIGH
- **Actions:** Log to special VIP access table, alert compliance officer

#### 4. Bulk Export Detection

**Rule Definition:**
- **Trigger:** >50 patient records exported within 1 hour
- **Severity:** CRITICAL
- **Actions:** Block export, alert security team, require justification

### Search Optimization

**Indexes for Common Query Patterns:**
```sql
-- User activity search
CREATE INDEX idx_audit_logs_user_timestamp 
    ON audit_logs(user_id, timestamp DESC);

-- PHI access queries
CREATE INDEX idx_audit_logs_phi_timestamp 
    ON audit_logs(phi_flag, timestamp DESC) WHERE phi_flag = true;

-- Resource access tracking
CREATE INDEX idx_audit_logs_resource 
    ON audit_logs(resource_type, resource_id, timestamp DESC);

-- Failed login queries
CREATE INDEX idx_audit_logs_failed_login 
    ON audit_logs(action, timestamp DESC) 
    WHERE action = 'LOGIN' AND (changes->>'status') = 'failed';
```

---

## 1.3 Encryption Strategy

### TLS 1.3 Strategy

TLS 1.3 provides enhanced security over TLS 1.2 by removing legacy cryptographic algorithms, reducing handshake latency, and encrypting more of the handshake process. **All data in transit must be protected with TLS 1.3.**

#### Enforcement Points

**1. API Gateway (AWS ALB)**

```yaml
# ALB Listener Configuration
Listener:
  Protocol: HTTPS
  Port: 443
  SslPolicy: ELBSecurityPolicy-TLS13-1-2-2021-06
  Certificates:
    - CertificateArn: arn:aws:acm:region:account:certificate/cert-id
  DefaultActions:
    - Type: forward
      TargetGroupArn: arn:aws:elasticloadbalancing:region:account:targetgroup/target
```

**Configuration:**
- TLS 1.3 only, no fallback to TLS 1.2
- Certificate Source: AWS Certificate Manager (ACM)
- HSTS header enforced: `Strict-Transport-Security: max-age=31536000; includeSubDomains; preload`

**2. PostgreSQL Database Connections**

```python
# Database Connection String
DATABASE_URL = (
    "postgresql://user:password@rds-endpoint:5432/dbname"
    "?sslmode=verify-full"
    "&sslrootcert=/path/to/rds-ca-bundle.pem"
    "&ssl_min_protocol_version=TLSv1.3"
)
```

**Configuration:**
- `sslmode=verify-full` (verifies both encryption and certificate)
- `ssl_min_protocol_version = 'TLSv1.3'`
- Force SSL: `rds.force_ssl = 1` parameter group setting

**3. Redis Cache Connections**

```python
import redis

redis_client = redis.Redis(
    host='elasticache-endpoint',
    port=6379,
    ssl=True,
    ssl_cert_reqs='required',
    ssl_ca_certs='/path/to/redis-ca-bundle.pem',
    password=get_secret('redis-auth-token'),
    decode_responses=True
)
```

**Configuration:**
- Transit encryption enabled at cluster creation
- TLS 1.3 enforced via `tls-min-version=1.3` parameter
- AUTH token required (stored in AWS Secrets Manager)

**4. HL7 Message Transmission (MLLP over TLS)**

```xml
<!-- Mirth Connect Channel Configuration -->
<channel>
  <properties>
    <sourceConnectorProperties>
      <secure>true</secure>
      <tlsVersion>TLSv1.3</tlsVersion>
      <cipherSuites>TLS_AES_256_GCM_SHA384</cipherSuites>
      <verifyHostname>true</verifyHostname>
      <requireClientAuth>true</requireClientAuth>
      <keyStore>/path/to/keystore.jks</keyStore>
      <trustStore>/path/to/truststore.jks</trustStore>
    </sourceConnectorProperties>
  </properties>
</channel>
```

**Configuration:**
- Mutual TLS (mTLS) authentication between Mirth and external systems
- Client certificates issued by AWS Private CA
- Certificate validation enforced on both sender and receiver

**5. DICOM Transmission**

```json
// Orthanc Configuration (orthanc.json)
{
  "DicomTlsEnabled": true,
  "DicomTlsCertificate": "/path/to/orthanc-cert.pem",
  "DicomTlsPrivateKey": "/path/to/orthanc-key.pem",
  "DicomTlsTrustedCertificates": "/path/to/trusted-certs.pem",
  "DicomTlsMinimumProtocolVersion": "TLSv1.3",
  "DicomTlsCiphers": "TLS_AES_256_GCM_SHA384",
  "DicomTlsRemoteCertificateRequired": true
}
```

#### Approved Cipher Suite

**`TLS_AES_256_GCM_SHA384` only**

**Rationale:**
- **AES-256:** Meets HIPAA requirement for 256-bit encryption
- **GCM (Galois/Counter Mode):** Authenticated encryption (AEAD)
- **SHA-384:** Strong hash function for HMAC
- **Forward Secrecy:** Ensures past session keys cannot be compromised

**Explicitly Disabled:**
- All TLS 1.2 and earlier protocols
- CBC-mode ciphers (vulnerable to padding oracle attacks)
- RC4, 3DES, and other legacy algorithms
- Non-AEAD cipher suites

#### Certificate Management

| Component | Certificate Authority | Type | Renewal Period |
|-----------|----------------------|------|----------------|
| Public API Endpoints | AWS ACM (or Let's Encrypt) | DV SSL | 90 days (auto) |
| Internal Services | AWS Private CA | Internal | 365 days |
| RDS Database | AWS RDS CA | Managed | AWS-managed |
| HL7/DICOM (mTLS) | AWS Private CA | Client + Server | 365 days |

**Rotation Schedule:**
- **ACM Certificates:** Auto-renewed 60 days before expiration
- **Private CA Certificates:** Rotate every 365 days
- **Client Certificates (mTLS):** Rotate every 180 days
- **Emergency Rotation (Compromise):** Within 4 hours

### Database Encryption at Rest

#### AWS RDS Encryption Configuration

Amazon RDS provides transparent data encryption (TDE) at the storage layer, encrypting database volumes, automated backups, read replicas, and snapshots using AES-256.

**Terraform Configuration:**
```terraform
resource "aws_db_instance" "ris_postgres" {
  identifier                = "ris-postgres-prod"
  engine                    = "postgres"
  engine_version            = "15.4"
  instance_class            = "db.r6g.xlarge"
  allocated_storage         = 500
  storage_type              = "gp3"
  storage_encrypted         = true
  kms_key_id                = aws_kms_key.rds_encryption_key.arn
  
  # Force SSL connections
  parameter_group_name      = aws_db_parameter_group.postgres_ssl.name
  
  # Encrypted backups
  backup_retention_period   = 30
  backup_window             = "03:00-04:00"
  copy_tags_to_snapshot     = true
  
  # Multi-AZ for high availability
  multi_az                  = true
  
  # Enable deletion protection
  deletion_protection       = true
  
  tags = {
    Environment = "production"
    Compliance  = "HIPAA"
  }
}

resource "aws_kms_key" "rds_encryption_key" {
  description             = "RDS encryption key for RIS database"
  deletion_window_in_days = 30
  enable_key_rotation     = true
  
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "Enable IAM User Permissions"
        Effect = "Allow"
        Principal = {
          AWS = "arn:aws:iam::${data.aws_caller_identity.current.account_id}:root"
        }
        Action   = "kms:*"
        Resource = "*"
      },
      {
        Sid    = "Allow RDS to use the key"
        Effect = "Allow"
        Principal = {
          Service = "rds.amazonaws.com"
        }
        Action = [
          "kms:Decrypt",
          "kms:GenerateDataKey",
          "kms:CreateGrant"
        ]
        Resource = "*"
      }
    ]
  })
}
```

**Key Features:**
- **AES-256 Encryption:** Industry-standard encryption algorithm
- **Transparent Encryption:** No application changes required
- **Automatic Key Rotation:** KMS key rotated annually
- **Encrypted Backups:** All automated and manual snapshots encrypted
- **Encrypted Read Replicas:** Read replicas inherit encryption from primary

### Field-Level Fernet Encryption

For highly sensitive PII/PHI fields (SSN, policy numbers, MFA secrets), we implement **field-level encryption** using Fernet (symmetric encryption based on AES-128-CBC + HMAC).

#### Encrypted Fields

1. **Patient Entity:**
   - `ssn` → stored as `ssn_encrypted`, displayed as `ssn_masked`

2. **Insurance Entity:**
   - `policy_number` → stored as `policy_number_encrypted`, displayed as `policy_number_masked`
   - `group_number` → stored as `group_number_encrypted`, displayed as `group_number_masked`

3. **User Entity:**
   - `mfa_secret` → stored as `mfa_secret_encrypted`

#### Implementation

```python
from cryptography.fernet import Fernet
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2
import base64
import os

class EncryptionService:
    """Service for field-level encryption using Fernet."""
    
    def __init__(self, master_key: bytes):
        """Initialize with master key from AWS KMS."""
        self.fernet = Fernet(master_key)
    
    def encrypt(self, plaintext: str) -> str:
        """
        Encrypt plaintext string and return base64-encoded token.
        
        Returns: Fernet token (base64 string)
        """
        if not plaintext:
            return None
        
        return self.fernet.encrypt(plaintext.encode()).decode()
    
    def decrypt(self, token: str) -> str:
        """
        Decrypt Fernet token and return plaintext.
        
        Returns: Original plaintext string
        """
        if not token:
            return None
        
        return self.fernet.decrypt(token.encode()).decode()
    
    def mask_ssn(self, ssn: str) -> str:
        """Mask SSN to show only last 4 digits."""
        if not ssn or len(ssn) < 4:
            return "XXX-XX-XXXX"
        
        last4 = ssn[-4:]
        return f"XXX-XX-{last4}"
    
    def mask_policy_number(self, policy_number: str) -> str:
        """Mask policy number to show only last 4 characters."""
        if not policy_number or len(policy_number) < 4:
            return "XXXX" + policy_number if policy_number else "XXXX"
        
        last4 = policy_number[-4:]
        return "X" * (len(policy_number) - 4) + last4

# Initialize encryption service with KMS-derived key
async def get_encryption_service() -> EncryptionService:
    """Get encryption service with master key from AWS KMS."""
    
    # Get data encryption key from KMS
    kms_client = boto3.client('kms')
    response = kms_client.generate_data_key(
        KeyId='alias/ris-field-encryption',
        KeySpec='AES_256'
    )
    
    # Use plaintext data key for Fernet (envelope encryption)
    plaintext_key = response['Plaintext']
    
    # Derive Fernet-compatible key (32 bytes, base64-encoded)
    kdf = PBKDF2(
        algorithm=hashes.SHA256(),
        length=32,
        salt=b'ris-field-encryption-salt',  # Stored securely
        iterations=100000,
    )
    fernet_key = base64.urlsafe_b64encode(kdf.derive(plaintext_key))
    
    return EncryptionService(fernet_key)

# Usage in repository layer
class PatientRepository:
    def __init__(self, db: Database, encryption_service: EncryptionService):
        self.db = db
        self.encryption = encryption_service
    
    async def create(self, patient_data: dict) -> Patient:
        """Create patient with encrypted SSN."""
        
        # Encrypt SSN before storage
        if patient_data.get('ssn'):
            patient_data['ssn_encrypted'] = self.encryption.encrypt(patient_data['ssn'])
            patient_data['ssn_masked'] = self.encryption.mask_ssn(patient_data['ssn'])
            del patient_data['ssn']  # Don't store plaintext
        
        patient = await self.db.insert(Patient(**patient_data))
        return patient
    
    async def get(self, patient_id: UUID) -> Patient:
        """Get patient with masked SSN."""
        
        patient = await self.db.query(Patient).get(patient_id)
        
        # Return masked SSN by default
        # Full decryption only for authorized operations
        return patient
```

### S3 Encryption

**Configuration for audit log archives and DICOM images:**

```terraform
resource "aws_s3_bucket" "ris_data" {
  bucket = "ris-audit-archive"
  
  # Enable versioning
  versioning {
    enabled = true
  }
  
  # Object Lock for compliance
  object_lock_configuration {
    object_lock_enabled = "Enabled"
    rule {
      default_retention {
        mode = "COMPLIANCE"
        years = 6
      }
    }
  }
  
  tags = {
    Compliance = "HIPAA"
    Purpose    = "AuditLogArchive"
  }
}

# Server-side encryption with KMS
resource "aws_s3_bucket_server_side_encryption_configuration" "ris_data" {
  bucket = aws_s3_bucket.ris_data.id
  
  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm     = "aws:kms"
      kms_master_key_id = aws_kms_key.s3_encryption_key.arn
    }
    bucket_key_enabled = true
  }
}

# Block public access
resource "aws_s3_bucket_public_access_block" "ris_data" {
  bucket = aws_s3_bucket.ris_data.id
  
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

# Lifecycle policy for Glacier transition
resource "aws_s3_bucket_lifecycle_configuration" "ris_data" {
  bucket = aws_s3_bucket.ris_data.id
  
  rule {
    id     = "TransitionToGlacier"
    status = "Enabled"
    
    transition {
      days          = 30
      storage_class = "GLACIER_IR"  # Glacier Instant Retrieval
    }
    
    transition {
      days          = 2190  # 6 years
      storage_class = "DEEP_ARCHIVE"
    }
  }
}
```

**Key Features:**
- **SSE-KMS:** Server-side encryption with AWS KMS
- **Object Lock (Compliance Mode):** Immutable objects for HIPAA compliance
- **Versioning:** Track all object versions
- **Lifecycle Policies:** Automatic transition to Glacier
- **Bucket Keys:** Reduce KMS API calls and costs

### Key Management

#### KMS Key Hierarchy

```
Master Keys (AWS KMS)
├── ris-rds-encryption-key (RDS database encryption)
├── ris-s3-encryption-key (S3 bucket encryption)
├── ris-field-encryption-key (Field-level encryption - generates DEKs)
└── ris-backup-encryption-key (Backup encryption)
```

**Key Rotation Policy:**
- **Automatic Rotation:** Enabled for all KMS keys (annual)
- **Manual Rotation:** On security incident or compliance requirement
- **DEK Rotation:** Field-level encryption keys rotated every 90 days

#### Envelope Encryption Pattern

```python
import boto3
import base64
from cryptography.fernet import Fernet

def encrypt_sensitive_field(plaintext: str, kms_key_id: str) -> dict:
    """
    Encrypt sensitive field using envelope encryption.
    
    Returns:
    - ciphertext: Encrypted data
    - encrypted_dek: Encrypted data encryption key
    """
    
    kms = boto3.client('kms')
    
    # 1. Generate data encryption key (DEK) from KMS
    response = kms.generate_data_key(
        KeyId=kms_key_id,
        KeySpec='AES_256'
    )
    
    plaintext_dek = response['Plaintext']
    encrypted_dek = response['CiphertextBlob']
    
    # 2. Use DEK to encrypt sensitive data
    fernet = Fernet(base64.urlsafe_b64encode(plaintext_dek[:32]))
    ciphertext = fernet.encrypt(plaintext.encode())
    
    # 3. Return ciphertext and encrypted DEK
    return {
        'ciphertext': ciphertext.decode(),
        'encrypted_dek': base64.b64encode(encrypted_dek).decode()
    }

def decrypt_sensitive_field(ciphertext: str, encrypted_dek: str, kms_key_id: str) -> str:
    """Decrypt sensitive field using envelope encryption."""
    
    kms = boto3.client('kms')
    
    # 1. Decrypt DEK using KMS
    response = kms.decrypt(
        CiphertextBlob=base64.b64decode(encrypted_dek)
    )
    
    plaintext_dek = response['Plaintext']
    
    # 2. Use DEK to decrypt data
    fernet = Fernet(base64.urlsafe_b64encode(plaintext_dek[:32]))
    plaintext = fernet.decrypt(ciphertext.encode())
    
    return plaintext.decode()
```

---

## 1.4 Row-Level Security Policies

### PostgreSQL RLS Architecture

Row-Level Security (RLS) in PostgreSQL provides **fine-grained access control at the row level**. When enabled, all queries are automatically filtered based on policies that reference session variables set by the application.

#### Enabling RLS on Tables

```sql
-- Enable RLS on each table
ALTER TABLE patients ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE exams ENABLE ROW LEVEL SECURITY;
ALTER TABLE reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

-- Force RLS even for table owners (important for security)
ALTER TABLE patients FORCE ROW LEVEL SECURITY;
ALTER TABLE orders FORCE ROW LEVEL SECURITY;
ALTER TABLE appointments FORCE ROW LEVEL SECURITY;
ALTER TABLE exams FORCE ROW LEVEL SECURITY;
ALTER TABLE reports FORCE ROW LEVEL SECURITY;
ALTER TABLE invoices FORCE ROW LEVEL SECURITY;
ALTER TABLE audit_logs FORCE ROW LEVEL SECURITY;
```

#### Setting Application Context

PostgreSQL custom session variables track the current user and role:

```sql
-- Set session variables (must be done at the start of each session/transaction)
SET app.current_user_id = '12345';
SET app.current_user_role = 'RADIOLOGIST';
SET app.bypass_rls = 'false';

-- Read session variables in policies
current_setting('app.current_user_id', true)
current_setting('app.current_user_role', true)
current_setting('app.bypass_rls', true)
```

#### RBAC Roles Definition

**7 Roles with Hierarchical Permissions:**

1. **SYSTEM_ADMINISTRATOR** - Full access to all data
2. **RADIOLOGIST** - Access to assigned exams and reports
3. **REFERRING_PHYSICIAN** - Access to own orders and their reports
4. **TECHNOLOGIST** - Access to scheduled exams
5. **SCHEDULER** - Access to scheduling data
6. **BILLING_SPECIALIST** - Access to billing data
7. **PRACTICE_MANAGER** - Read-only access to operational data

### Policies by Table

#### 1. Patients Table

**Access Requirements:**

| Role | SELECT | INSERT | UPDATE | DELETE | Conditions |
|------|--------|--------|--------|--------|------------|
| SYSTEM_ADMINISTRATOR | ✓ | ✓ | ✓ | ✓ | All rows |
| SCHEDULER | ✓ | ✓ | ✓ | ✗ | All rows |
| BILLING_SPECIALIST | ✓ | ✗ | ✗ | ✗ | All rows |
| PRACTICE_MANAGER | ✓ | ✗ | ✗ | ✗ | All rows |
| RADIOLOGIST | ✓ | ✗ | ✗ | ✗ | Patients with assigned exams |
| REFERRING_PHYSICIAN | ✓ | ✗ | ✗ | ✗ | Patients with their orders |
| TECHNOLOGIST | ✓ | ✗ | ✗ | ✗ | Patients with scheduled exams |

**SQL Policies:**

```sql
-- SELECT: System administrator sees all
CREATE POLICY patients_select_admin ON patients
  FOR SELECT
  USING (current_setting('app.current_user_role', true) = 'SYSTEM_ADMINISTRATOR');

-- SELECT: Scheduler, billing, practice manager see all
CREATE POLICY patients_select_operational ON patients
  FOR SELECT
  USING (current_setting('app.current_user_role', true) IN 
    ('SCHEDULER', 'BILLING_SPECIALIST', 'PRACTICE_MANAGER'));

-- SELECT: Radiologists see patients with assigned exams
CREATE POLICY patients_select_radiologist ON patients
  FOR SELECT
  USING (
    current_setting('app.current_user_role', true) = 'RADIOLOGIST'
    AND EXISTS (
      SELECT 1 FROM exams
      WHERE exams.patient_id = patients.patient_id
        AND exams.assigned_radiologist_id = current_setting('app.current_user_id', true)::UUID
    )
  );

-- SELECT: Referring physicians see patients with their orders
CREATE POLICY patients_select_referring_physician ON patients
  FOR SELECT
  USING (
    current_setting('app.current_user_role', true) = 'REFERRING_PHYSICIAN'
    AND EXISTS (
      SELECT 1 FROM orders
      WHERE orders.patient_id = patients.patient_id
        AND orders.ordering_physician_id = current_setting('app.current_user_id', true)::UUID
    )
  );

-- SELECT: Technologists see patients with scheduled exams
CREATE POLICY patients_select_technologist ON patients
  FOR SELECT
  USING (
    current_setting('app.current_user_role', true) = 'TECHNOLOGIST'
    AND EXISTS (
      SELECT 1 FROM exams
      WHERE exams.patient_id = patients.patient_id
        AND exams.assigned_technologist_id = current_setting('app.current_user_id', true)::UUID
    )
  );

-- INSERT/UPDATE: System administrator and scheduler only
CREATE POLICY patients_insert ON patients
  FOR INSERT
  WITH CHECK (current_setting('app.current_user_role', true) IN 
    ('SYSTEM_ADMINISTRATOR', 'SCHEDULER'));

CREATE POLICY patients_update ON patients
  FOR UPDATE
  USING (current_setting('app.current_user_role', true) IN 
    ('SYSTEM_ADMINISTRATOR', 'SCHEDULER'));
```

#### 2. Orders Table

**Access Requirements:**

| Role | SELECT | INSERT | UPDATE | DELETE | Conditions |
|------|--------|--------|--------|--------|------------|
| SYSTEM_ADMINISTRATOR | ✓ | ✓ | ✓ | ✓ | All rows |
| SCHEDULER | ✓ | ✓ | ✓ | ✗ | All rows |
| BILLING_SPECIALIST | ✓ | ✗ | ✗ | ✗ | All rows |
| PRACTICE_MANAGER | ✓ | ✗ | ✗ | ✗ | All rows |
| REFERRING_PHYSICIAN | ✓ | ✓ | ✓ | ✗ | Own orders only |
| RADIOLOGIST | ✓ | ✗ | ✗ | ✗ | Orders linked to assigned exams |
| TECHNOLOGIST | ✓ | ✗ | ✗ | ✗ | Orders linked to scheduled exams |

**SQL Policies:**

```sql
-- SELECT: Referring physicians see only their orders
CREATE POLICY orders_select_referring_physician ON orders
  FOR SELECT
  USING (
    current_setting('app.current_user_role', true) = 'REFERRING_PHYSICIAN'
    AND ordering_physician_id = current_setting('app.current_user_id', true)::UUID
  );

-- UPDATE: Referring physicians update only their own orders
CREATE POLICY orders_update_referring_physician ON orders
  FOR UPDATE
  USING (
    current_setting('app.current_user_role', true) = 'REFERRING_PHYSICIAN'
    AND ordering_physician_id = current_setting('app.current_user_id', true)::UUID
  );

-- SELECT: Radiologists see orders linked to their exams
CREATE POLICY orders_select_radiologist ON orders
  FOR SELECT
  USING (
    current_setting('app.current_user_role', true) = 'RADIOLOGIST'
    AND EXISTS (
      SELECT 1 FROM exams
      WHERE exams.order_id = orders.order_id
        AND exams.assigned_radiologist_id = current_setting('app.current_user_id', true)::UUID
    )
  );
```

#### 3. Exams Table

**Access Requirements:**

| Role | SELECT | INSERT | UPDATE | DELETE | Conditions |
|------|--------|--------|--------|--------|------------|
| SYSTEM_ADMINISTRATOR | ✓ | ✓ | ✓ | ✓ | All rows |
| SCHEDULER | ✓ | ✓ | ✗ | ✗ | All rows |
| PRACTICE_MANAGER | ✓ | ✗ | ✗ | ✗ | All rows |
| RADIOLOGIST | ✓ | ✗ | ✓ | ✗ | Assigned exams only |
| TECHNOLOGIST | ✓ | ✓ | ✓ | ✗ | Scheduled exams (within 48 hours) |
| BILLING_SPECIALIST | ✓ | ✗ | ✗ | ✗ | Completed exams only |
| REFERRING_PHYSICIAN | ✓ | ✗ | ✗ | ✗ | Exams from their orders |

**SQL Policies:**

```sql
-- SELECT: Radiologists see assigned exams
CREATE POLICY exams_select_radiologist ON exams
  FOR SELECT
  USING (
    current_setting('app.current_user_role', true) = 'RADIOLOGIST'
    AND assigned_radiologist_id = current_setting('app.current_user_id', true)::UUID
  );

-- SELECT: Technologists see exams scheduled within 48 hours
CREATE POLICY exams_select_technologist ON exams
  FOR SELECT
  USING (
    current_setting('app.current_user_role', true) = 'TECHNOLOGIST'
    AND assigned_technologist_id = current_setting('app.current_user_id', true)::UUID
    AND scheduled_time <= CURRENT_TIMESTAMP + INTERVAL '48 hours'
  );

-- UPDATE: Radiologists update assigned exams
CREATE POLICY exams_update_radiologist ON exams
  FOR UPDATE
  USING (
    current_setting('app.current_user_role', true) = 'RADIOLOGIST'
    AND assigned_radiologist_id = current_setting('app.current_user_id', true)::UUID
  );

-- UPDATE: Technologists update scheduled exams
CREATE POLICY exams_update_technologist ON exams
  FOR UPDATE
  USING (
    current_setting('app.current_user_role', true) = 'TECHNOLOGIST'
    AND assigned_technologist_id = current_setting('app.current_user_id', true)::UUID
  );
```

#### 4. Reports Table

**Access Requirements:**

| Role | SELECT | INSERT | UPDATE | DELETE | Conditions |
|------|--------|--------|--------|--------|------------|
| SYSTEM_ADMINISTRATOR | ✓ | ✓ | ✓ | ✓ | All rows |
| RADIOLOGIST | ✓ | ✓ | ✓ | ✗ | Own reports only (drafts editable) |
| REFERRING_PHYSICIAN | ✓ | ✗ | ✗ | ✗ | Reports for their orders |
| BILLING_SPECIALIST | ✓ | ✗ | ✗ | ✗ | Finalized reports only |
| PRACTICE_MANAGER | ✓ | ✗ | ✗ | ✗ | Finalized reports only |

**SQL Policies:**

```sql
-- SELECT: Radiologists see only their own reports
CREATE POLICY reports_select_radiologist ON reports
  FOR SELECT
  USING (
    current_setting('app.current_user_role', true) = 'RADIOLOGIST'
    AND radiologist_id = current_setting('app.current_user_id', true)::UUID
  );

-- SELECT: Referring physicians see reports for their orders
CREATE POLICY reports_select_referring_physician ON reports
  FOR SELECT
  USING (
    current_setting('app.current_user_role', true) = 'REFERRING_PHYSICIAN'
    AND EXISTS (
      SELECT 1 FROM orders o
      JOIN exams e ON e.order_id = o.order_id
      WHERE e.exam_id = reports.exam_id
        AND o.ordering_physician_id = current_setting('app.current_user_id', true)::UUID
    )
  );

-- SELECT: Billing specialists see all finalized reports
CREATE POLICY reports_select_billing ON reports
  FOR SELECT
  USING (
    current_setting('app.current_user_role', true) = 'BILLING_SPECIALIST'
    AND status = 'FINALIZED'
  );

-- UPDATE: Radiologists update only their own draft reports
CREATE POLICY reports_update_radiologist ON reports
  FOR UPDATE
  USING (
    current_setting('app.current_user_role', true) = 'RADIOLOGIST'
    AND radiologist_id = current_setting('app.current_user_id', true)::UUID
    AND status = 'DRAFT'
  );
```

#### 5. Audit Logs Table

**Access Requirements:**

| Role | SELECT | INSERT | UPDATE | DELETE | Conditions |
|------|--------|--------|--------|--------|------------|
| SYSTEM_ADMINISTRATOR | ✓ | ✗ | ✗ | ✗ | All rows (read-only) |
| All other roles | ✗ | ✓ | ✗ | ✗ | Via triggers only |

**SQL Policies:**

```sql
-- SELECT: System administrator only
CREATE POLICY audit_logs_select_admin ON audit_logs
  FOR SELECT
  USING (current_setting('app.current_user_role', true) = 'SYSTEM_ADMINISTRATOR');

-- INSERT: All authenticated users (via triggers)
CREATE POLICY audit_logs_insert_all ON audit_logs
  FOR INSERT
  WITH CHECK (true);

-- No UPDATE or DELETE policies (immutable)
```

### Application Integration

#### FastAPI Middleware

```python
from fastapi import Request
from starlette.middleware.base import BaseHTTPMiddleware

class RLSContextMiddleware(BaseHTTPMiddleware):
    """Set PostgreSQL session variables for RLS policies."""
    
    async def dispatch(self, request: Request, call_next):
        # Extract user from JWT token
        user = await get_current_user(request)
        
        if user:
            # Set session variables for this request
            async with request.app.state.db_pool.acquire() as conn:
                await conn.execute(
                    f"SET LOCAL app.current_user_id = '{user.user_id}'"
                )
                await conn.execute(
                    f"SET LOCAL app.current_user_role = '{user.role}'"
                )
                await conn.execute(
                    f"SET LOCAL app.bypass_rls = 'false'"
                )
                
                # Store connection in request state
                request.state.db_conn = conn
                
                # Process request
                response = await call_next(request)
                
                return response
        else:
            # No user context (unauthenticated)
            return await call_next(request)
```

### Bypass Procedures for System Operations

For system operations (backups, migrations, batch jobs) that need to bypass RLS:

```sql
-- Create bypass role
CREATE ROLE ris_system_role;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO ris_system_role;

-- Disable RLS for system role
ALTER TABLE patients DISABLE ROW LEVEL SECURITY FOR ris_system_role;
ALTER TABLE orders DISABLE ROW LEVEL SECURITY FOR ris_system_role;
-- ... repeat for all tables

-- Or use session variable
SET app.bypass_rls = 'true';
```

```python
# In application code
async def system_operation_with_bypass():
    """Execute system operation bypassing RLS."""
    
    async with db.transaction():
        # Set bypass flag
        await db.execute("SET LOCAL app.bypass_rls = 'true'")
        
        # Perform system operation
        await perform_batch_update()
        
        # Flag automatically resets at transaction end
```

---

## 1.5 Entity Models

### Overview

The system comprises **11 core entities** that model the complete radiology workflow from patient registration through billing. These entities are designed with HIPAA compliance as a primary concern, implementing field-level encryption, audit logging, and access control.

**Entity Summary:**

| # | Entity | Table Name | Primary Key | PHI Fields | Key Relationships |
|---|--------|------------|-------------|------------|-------------------|
| 1 | Patient | patients | patient_id (UUID) | 13 of 17 | → Insurance, Orders, Appointments, Exams |
| 2 | Insurance | insurance | insurance_id (UUID) | 3 of 14 | ← Patient |
| 3 | Order | orders | order_id (UUID) | 4 of 13 | ← Patient, User; → Appointments |
| 4 | Appointment | appointments | appointment_id (UUID) | 3 of 12 | ← Order, Patient, User |
| 5 | Exam | exams | exam_id (UUID) | 7 of 30 | ← Order, Appointment, Patient; → Reports |
| 6 | Report | reports | report_id (UUID) | 6 of 26 | ← Exam, User; → Invoices |
| 7 | Invoice | invoices | invoice_id (UUID) | 3 of 9 | ← Report, Patient, Insurance |
| 8 | User | users | user_id (UUID) | 1 of 14 | → Orders, Exams, Reports, AuditLogs |
| 9 | AuditLog | audit_logs | log_id (UUID) | Conditional | ← User |
| 10 | CPTCode | cpt_codes | cpt_code (VARCHAR) | 0 of 7 | → InvoiceLineItems, Reports |
| 11 | ICD10Code | icd10_codes | icd10_code (VARCHAR) | 0 of 4 | → Reports |

### 1. Patient Entity

**Table Name:** `patients`  
**Primary Key:** `patient_id` (UUID)  
**PHI Fields:** 13 of 17 fields contain PHI

#### Fields

| Field Name | Data Type | Constraints | Default | PHI | Notes |
|------------|-----------|-------------|---------|-----|-------|
| patient_id | UUID | PRIMARY KEY | gen_random_uuid() | No | Unique patient identifier |
| mrn | VARCHAR(50) | UNIQUE, NOT NULL | Auto-generated | Yes | Medical Record Number (MRN-{YEAR}-{SEQUENCE}) |
| first_name | VARCHAR(100) | NOT NULL | - | Yes | Patient first name |
| last_name | VARCHAR(100) | NOT NULL | - | Yes | Patient last name |
| date_of_birth | DATE | NOT NULL | - | Yes | Patient date of birth (YYYY-MM-DD) |
| gender | VARCHAR(1) | CHECK | - | Yes | M, F, O, U |
| ssn | VARCHAR(11) | - | - | Yes | Social Security Number (XXX-XX-XXXX) |
| ssn_encrypted | TEXT | - | - | Yes | Encrypted SSN (Fernet token) |
| ssn_masked | VARCHAR(11) | - | - | Yes | Masked SSN (XXX-XX-{last4}) |
| phone | VARCHAR(20) | - | - | Yes | Contact phone number |
| email | VARCHAR(255) | UNIQUE | - | Yes | Email address |
| address_line1 | VARCHAR(255) | - | - | Yes | Street address line 1 |
| address_line2 | VARCHAR(255) | - | - | Yes | Street address line 2 |
| city | VARCHAR(100) | - | - | Yes | City |
| state | VARCHAR(2) | - | - | Yes | State code (US) |
| zip_code | VARCHAR(10) | - | - | Yes | ZIP/Postal code |
| is_vip | BOOLEAN | NOT NULL | FALSE | No | VIP status flag |
| created_at | TIMESTAMP | NOT NULL | NOW() | No | Record creation timestamp |
| updated_at | TIMESTAMP | NOT NULL | NOW() | No | Last update timestamp |

#### Relationships

- **One-to-Many with Insurance:** `insurance.patient_id` → `patients.patient_id`
- **One-to-Many with Orders:** `orders.patient_id` → `patients.patient_id`
- **One-to-Many with Appointments:** `appointments.patient_id` → `patients.patient_id`
- **One-to-Many with Exams:** `exams.patient_id` → `patients.patient_id`

#### Business Rules

- **MRN Generation:** Auto-generated format: `MRN-{YEAR}-{SEQUENCE}` (e.g., MRN-2026-00123)
- **Immutable Fields:** Cannot update `mrn`, `patient_id`, `date_of_birth`, or `ssn` after creation
- **Email Uniqueness:** Email must be unique if provided
- **VIP Status:** VIP flag triggers immediate audit log entry and alerts compliance team
- **Audit Logging:** All CREATE, READ, UPDATE operations trigger audit log with `phi_flag=true`
- **Search Capabilities:** Name search uses fuzzy matching (Levenshtein distance); MRN and DOB are exact matches

#### Encryption

- **SSN Field:** Encrypted using Fernet AES-256 before storage
  - Plain text SSN accepted on create/update
  - Stored as `ssn_encrypted` (Fernet token)
  - Returned as `ssn_masked` on GET operations (XXX-XX-{last4})

### 2. Insurance Entity

**Table Name:** `insurance`  
**Primary Key:** `insurance_id` (UUID)  
**PHI Fields:** 3 of 14 fields contain PHI

#### Fields

| Field Name | Data Type | Constraints | Default | PHI | Notes |
|------------|-----------|-------------|---------|-----|-------|
| insurance_id | UUID | PRIMARY KEY | gen_random_uuid() | No | Unique insurance record identifier |
| patient_id | UUID | FOREIGN KEY, NOT NULL | - | No | References patients.patient_id |
| payer_id | VARCHAR(50) | - | - | No | Insurance payer identifier code |
| payer_name | VARCHAR(255) | - | - | No | Insurance payer/company name |
| policy_number | VARCHAR(100) | - | - | Yes | Policy number (encrypted) |
| policy_number_encrypted | TEXT | - | - | Yes | Encrypted policy number (Fernet token) |
| policy_number_masked | VARCHAR(100) | - | - | Yes | Masked policy number (XXXX3456) |
| group_number | VARCHAR(100) | - | - | Yes | Group number (encrypted) |
| group_number_encrypted | TEXT | - | - | Yes | Encrypted group number (Fernet token) |
| group_number_masked | VARCHAR(100) | - | - | Yes | Masked group number (XXX789) |
| subscriber_name | VARCHAR(255) | - | - | Yes | Primary subscriber name |
| relationship_to_subscriber | VARCHAR(20) | CHECK | - | No | SELF, SPOUSE, CHILD, OTHER |
| effective_date | DATE | - | - | No | Coverage effective date |
| termination_date | DATE | - | NULL | No | Coverage termination date |
| is_primary | BOOLEAN | NOT NULL | FALSE | No | Primary insurance flag |
| created_at | TIMESTAMP | NOT NULL | NOW() | No | Record creation timestamp |
| updated_at | TIMESTAMP | NOT NULL | NOW() | No | Last update timestamp |

#### Relationships

- **Many-to-One with Patient:** `insurance.patient_id` → `patients.patient_id`

#### Business Rules

- **Nested Creation:** Insurance can be created as nested object during patient creation
- **Primary Insurance:** `is_primary` flag indicates primary insurance record
- **Active Status:** Records with `termination_date = NULL` are active
- **Relationship Validation:** Must be one of: SELF, SPOUSE, CHILD, OTHER

#### Encryption

- **Policy Number:** Encrypted using Fernet AES-256 (stored as `policy_number_encrypted`, displayed as `policy_number_masked`)
- **Group Number:** Encrypted using Fernet AES-256 (stored as `group_number_encrypted`, displayed as `group_number_masked`)

### 3. Order Entity

**Table Name:** `orders`  
**Primary Key:** `order_id` (UUID)  
**PHI Fields:** 4 of 13 fields contain PHI

#### Fields

| Field Name | Data Type | Constraints | Default | PHI | Notes |
|------------|-----------|-------------|---------|-----|-------|
| order_id | UUID | PRIMARY KEY | gen_random_uuid() | No | Unique order identifier |
| accession_number | VARCHAR(50) | UNIQUE, NOT NULL | Auto-generated | No | ORD-{YEAR}-{SEQUENCE} |
| patient_id | UUID | FOREIGN KEY, NOT NULL | - | Yes | References patients.patient_id |
| ordering_physician_id | UUID | FOREIGN KEY, NOT NULL | - | No | References users.user_id |
| exam_type | VARCHAR(100) | NOT NULL | - | No | Exam description |
| clinical_indication | TEXT | NOT NULL | - | Yes | Clinical reason for exam (max 2000 chars) |
| appropriateness_score | INTEGER | CHECK (1-9) | - | No | AI score 1-9 (null if timeout) |
| appropriateness_rationale | TEXT | - | - | Yes | AI explanation for score |
| override_justification | TEXT | - | - | Yes | Required if score < 7 |
| status | VARCHAR(50) | NOT NULL, CHECK | 'PENDING' | No | PENDING, SCHEDULED, COMPLETED, CANCELLED |
| priority | VARCHAR(10) | NOT NULL, CHECK | 'ROUTINE' | No | ROUTINE, URGENT, STAT |
| created_at | TIMESTAMP | NOT NULL | NOW() | No | Record creation timestamp |
| updated_at | TIMESTAMP | NOT NULL | NOW() | No | Last update timestamp |

#### Relationships

- **Many-to-One with Patient:** `orders.patient_id` → `patients.patient_id`
- **Many-to-One with User:** `orders.ordering_physician_id` → `users.user_id`
- **One-to-Many with Appointments:** `appointments.order_id` → `orders.order_id`

#### Business Rules

- **Accession Number:** Auto-generated format: `ORD-{YEAR}-{SEQUENCE}`
- **Physician Validation:** Ordering physician must have REFERRING_PHYSICIAN role
- **Appropriateness Score:** If score < 7, `override_justification` is required
- **Status Transitions:** PENDING → SCHEDULED → COMPLETED or CANCELLED
- **Audit Logging:** All PHI access triggers audit log with `phi_flag=true`

### 4. Appointment Entity

**Table Name:** `appointments`  
**Primary Key:** `appointment_id` (UUID)  
**PHI Fields:** 3 of 12 fields contain PHI

#### Fields

| Field Name | Data Type | Constraints | Default | PHI | Notes |
|------------|-----------|-------------|---------|-----|-------|
| appointment_id | UUID | PRIMARY KEY | gen_random_uuid() | No | Unique appointment identifier |
| order_id | UUID | FOREIGN KEY, NOT NULL | - | No | References orders.order_id |
| patient_id | UUID | FOREIGN KEY, NOT NULL | - | Yes | References patients.patient_id |
| scheduled_datetime | TIMESTAMP | NOT NULL | - | Yes | Scheduled appointment time |
| modality | VARCHAR(50) | NOT NULL, CHECK | - | No | MRI, CT, XRAY, US, FLUORO |
| room | VARCHAR(50) | - | - | No | Exam room identifier |
| assigned_technologist_id | UUID | FOREIGN KEY | - | No | References users.user_id |
| status | VARCHAR(50) | NOT NULL, CHECK | 'SCHEDULED' | No | SCHEDULED, CHECKED_IN, IN_PROGRESS, COMPLETED, NO_SHOW, CANCELLED |
| check_in_time | TIMESTAMP | - | - | Yes | Time patient checked in |
| eligibility_verified | BOOLEAN | NOT NULL | FALSE | No | Insurance eligibility status |
| copay_amount | DECIMAL(10,2) | - | - | No | Copay amount collected |
| created_at | TIMESTAMP | NOT NULL | NOW() | No | Record creation timestamp |
| updated_at | TIMESTAMP | NOT NULL | NOW() | No | Last update timestamp |

#### Relationships

- **Many-to-One with Order:** `appointments.order_id` → `orders.order_id`
- **Many-to-One with Patient:** `appointments.patient_id` → `patients.patient_id`
- **Many-to-One with User:** `appointments.assigned_technologist_id` → `users.user_id`

#### Business Rules

- **Prerequisites:** Order and patient must exist before scheduling
- **Eligibility Verification:** Must verify with insurance payer before appointment
- **Copay Collection:** Collected at check-in
- **Status Transitions:** SCHEDULED → CHECKED_IN → IN_PROGRESS → COMPLETED
- **NO_SHOW Logic:** NO_SHOW status if patient doesn't arrive within 30 minutes

### 5. Exam Entity

**Table Name:** `exams`  
**Primary Key:** `exam_id` (UUID)  
**PHI Fields:** 7 of 30 fields contain PHI

#### Fields

| Field Name | Data Type | Constraints | Default | PHI | Notes |
|------------|-----------|-------------|---------|-----|-------|
| exam_id | UUID | PRIMARY KEY | gen_random_uuid() | No | Unique exam identifier |
| accession_number | VARCHAR(50) | UNIQUE, NOT NULL | Auto-generated | No | ACC-{YEAR}-{SEQUENCE} |
| study_uid | VARCHAR(255) | UNIQUE, NOT NULL | Auto-generated | No | DICOM Study Instance UID |
| order_id | UUID | FOREIGN KEY, NOT NULL | - | Yes | References orders.order_id |
| appointment_id | UUID | FOREIGN KEY, NOT NULL | - | Yes | References appointments.appointment_id |
| patient_id | UUID | FOREIGN KEY, NOT NULL | - | Yes | References patients.patient_id |
| modality | VARCHAR(50) | NOT NULL, CHECK | - | No | MRI, CT, XRAY, US, FLUORO |
| scheduled_time | TIMESTAMP | NOT NULL | - | No | Scheduled exam time |
| room_id | VARCHAR(50) | - | - | No | Exam room identifier |
| status | VARCHAR(50) | NOT NULL, CHECK | 'SCHEDULED' | No | SCHEDULED, IN_PROGRESS, COMPLETED, CANCELLED |
| series_count | INTEGER | - | NULL | No | Number of DICOM series |
| instance_count | INTEGER | - | NULL | No | Number of DICOM instances |
| images_received | BOOLEAN | NOT NULL | FALSE | No | DICOM images received status |
| contrast_used | BOOLEAN | - | NULL | No | Contrast used during exam |
| contrast_type | VARCHAR(100) | - | NULL | No | Type of contrast |
| contrast_dose_ml | DECIMAL(10,2) | - | NULL | No | Contrast dose in milliliters |
| injection_site | VARCHAR(100) | - | NULL | Yes | Injection site |
| patient_reactions | JSONB | - | NULL | Yes | Array of patient reactions |
| image_quality | VARCHAR(20) | CHECK | NULL | No | EXCELLENT, GOOD, ACCEPTABLE, POOR |
| tech_notes | TEXT | - | NULL | Yes | Technologist notes (max 2000 chars) |
| complications | VARCHAR(1000) | - | NULL | Yes | Complications during exam |
| documented_by | UUID | FOREIGN KEY | NULL | No | References users.user_id |
| documented_at | TIMESTAMP | - | NULL | No | Documentation timestamp |
| completed_by | UUID | FOREIGN KEY | NULL | No | References users.user_id |
| completed_at | TIMESTAMP | - | NULL | No | Completion timestamp |
| completion_notes | VARCHAR(1000) | - | NULL | No | Final notes about exam |
| quality_check_passed | BOOLEAN | - | NULL | No | Quality check status |
| created_at | TIMESTAMP | NOT NULL | NOW() | No | Record creation timestamp |
| updated_at | TIMESTAMP | NOT NULL | NOW() | No | Last update timestamp |

#### Relationships

- **Many-to-One with Order:** `exams.order_id` → `orders.order_id`
- **Many-to-One with Appointment:** `exams.appointment_id` → `appointments.appointment_id`
- **Many-to-One with Patient:** `exams.patient_id` → `patients.patient_id`
- **Many-to-One with User (Documented By):** `exams.documented_by` → `users.user_id`
- **Many-to-One with User (Completed By):** `exams.completed_by` → `users.user_id`
- **One-to-Many with Reports:** `reports.exam_id` → `exams.exam_id`

#### Business Rules

- **Accession Number:** Auto-generated format: `ACC-{YEAR}-{SEQUENCE}`
- **Study UID:** Generated using DICOM UID format
- **Prerequisites:** Order must be SCHEDULED; appointment must be CHECKED_IN or IN_PROGRESS
- **Contrast Requirements:** If `contrast_used=true`, then `contrast_type`, `contrast_dose_ml`, and `injection_site` are mandatory
- **Patient Reactions:** Trigger immediate alert to radiologist and ordering physician
- **Image Quality:** POOR quality flags exam for review before worklist addition
- **Completion Requirements:** Images must be received (`images_received=true`) before exam can be completed
- **Post-Completion Workflow:** Triggers AI triage scoring, creates worklist entry, sends notification to PACS, updates order status
- **Status Transitions:** SCHEDULED → IN_PROGRESS → COMPLETED or CANCELLED

### 6. Report Entity

**Table Name:** `reports`  
**Primary Key:** `report_id` (UUID)  
**PHI Fields:** 6 of 26 fields contain PHI

#### Fields

| Field Name | Data Type | Constraints | Default | PHI | Notes |
|------------|-----------|-------------|---------|-----|-------|
| report_id | UUID | PRIMARY KEY | gen_random_uuid() | No | Unique report identifier |
| exam_id | UUID | FOREIGN KEY, NOT NULL, UNIQUE (where status='DRAFT') | - | Yes | References exams.exam_id |
| radiologist_id | UUID | FOREIGN KEY, NOT NULL | - | No | References users.user_id |
| template_id | UUID | FOREIGN KEY | - | No | References templates.template_id |
| report_type | VARCHAR(50) | NOT NULL, CHECK | - | No | PRELIMINARY, FINAL, ADDENDUM |
| status | VARCHAR(50) | NOT NULL, CHECK | 'DRAFT' | No | DRAFT, SIGNED |
| technique | TEXT | - | - | Yes | Technique section (max 5000 chars) |
| findings | TEXT | - | - | Yes | Findings section (max 10000 chars) |
| impressions | TEXT | - | - | Yes | Impressions section (max 5000 chars) |
| recommendations | TEXT | - | - | Yes | Recommendations section (max 2000 chars) |
| critical_finding | BOOLEAN | NOT NULL | FALSE | No | Critical finding flag |
| signed_at | TIMESTAMP | - | - | No | Signature timestamp |
| signed_by_id | UUID | FOREIGN KEY | - | No | References users.user_id |
| signature_hash | VARCHAR(64) | - | - | No | SHA-256 signature hash |
| hl7_message_id | VARCHAR(50) | - | - | No | HL7 ORU message ID |
| hl7_transmitted | BOOLEAN | NOT NULL | FALSE | No | HL7 transmission status |
| hl7_transmission_timestamp | TIMESTAMP | - | - | No | HL7 transmission timestamp |
| hl7_acknowledgment_received | BOOLEAN | NOT NULL | FALSE | No | HL7 acknowledgment status |
| hl7_acknowledgment_timestamp | TIMESTAMP | - | - | No | HL7 acknowledgment timestamp |
| hl7_acknowledgment_code | VARCHAR(10) | - | - | No | HL7 acknowledgment code |
| hl7_destination | VARCHAR(100) | - | - | No | HL7 destination identifier |
| auto_save_enabled | BOOLEAN | NOT NULL | TRUE | No | Auto-save feature status |
| word_count | INTEGER | - | - | No | Total word count |
| character_count | INTEGER | - | - | No | Total character count |
| created_at | TIMESTAMP | NOT NULL | NOW() | No | Report creation timestamp |
| last_modified_at | TIMESTAMP | NOT NULL | NOW() | No | Last modification timestamp |

#### Relationships

- **Many-to-One with Exam:** `reports.exam_id` → `exams.exam_id`
- **Many-to-One with User (Radiologist):** `reports.radiologist_id` → `users.user_id`
- **Many-to-One with User (Signed By):** `reports.signed_by_id` → `users.user_id`
- **Many-to-Many with CPTCode:** Via junction table `report_cpt_codes`
- **Many-to-Many with ICD10Code:** Via junction table `report_icd10_codes`
- **One-to-Many with Invoices:** `invoices.report_id` → `reports.report_id`

#### Business Rules

- **Draft Uniqueness:** Only one active draft report per exam (unique index on `exam_id` where `status='DRAFT'`)
- **Initial Status:** Always DRAFT
- **Auto-Save:** Occurs every 30 seconds when `auto_save_enabled=true`
- **Update Restrictions:** Report must be in DRAFT status to allow updates
- **Critical Finding Workflow:** Triggers immediate notification to ordering physician, emergency department, and specialists
- **Immutability:** Cannot update signed report (`status='SIGNED'`) - must create addendum instead
- **Signing Requirements:**
  - Report must be in DRAFT status
  - All required sections (technique, findings, impressions) must be non-empty
  - At least one CPT code and one ICD-10 code required
  - `signature_pin` must match radiologist's stored PIN
  - PIN validation: 3 attempts max, 15-minute lockout after failed attempts
- **Post-Signing Workflow:**
  - Report becomes immutable
  - Status changes to SIGNED
  - Signature hash calculated: SHA256(report_text + radiologist_id + signed_at)
  - Triggers HL7 ORU^R01 message generation and transmission
  - Triggers NLP coding extraction if codes not present
  - Creates invoice record
  - Sends notifications to ordering physician, patient portal, and billing

### 7. Invoice Entity

**Table Name:** `invoices`  
**Primary Key:** `invoice_id` (UUID)  
**PHI Fields:** 3 of 9 fields contain PHI (by association)

#### Fields

| Field Name | Data Type | Constraints | Default | PHI | Notes |
|------------|-----------|-------------|---------|-----|-------|
| invoice_id | UUID | PRIMARY KEY | gen_random_uuid() | No | Unique invoice identifier |
| report_id | UUID | FOREIGN KEY, NOT NULL | - | Yes | References reports.report_id |
| patient_id | UUID | FOREIGN KEY, NOT NULL | - | Yes | References patients.patient_id |
| insurance_id | UUID | FOREIGN KEY | - | Yes | References insurance.insurance_id |
| total_charges | DECIMAL(10,2) | NOT NULL | - | No | Total charges for all line items |
| insurance_payment | DECIMAL(10,2) | - | - | No | Amount paid by insurance |
| patient_responsibility | DECIMAL(10,2) | - | - | No | Amount owed by patient |
| status | VARCHAR(50) | NOT NULL, CHECK | 'PENDING' | No | PENDING, SUBMITTED, PAID, DENIED, APPEALED |
| created_at | TIMESTAMP | NOT NULL | NOW() | No | Record creation timestamp |

#### Relationships

- **Many-to-One with Report:** `invoices.report_id` → `reports.report_id`
- **Many-to-One with Patient:** `invoices.patient_id` → `patients.patient_id`
- **Many-to-One with Insurance:** `invoices.insurance_id` → `insurance.insurance_id`
- **One-to-Many with InvoiceLineItem:** `invoice_line_items.invoice_id` → `invoices.invoice_id`

#### Business Rules

- **Automatic Creation:** Invoice created automatically after report is signed
- **Total Charges:** `total_charges` = sum of all line item charge_amounts
- **Patient Responsibility:** `patient_responsibility` = `total_charges` - `insurance_payment`
- **Status Transitions:** PENDING → SUBMITTED → PAID or DENIED
- **Appeals:** If DENIED, can transition to APPEALED

### 8. User Entity

**Table Name:** `users`  
**Primary Key:** `user_id` (UUID)  
**PHI Fields:** 1 of 14 fields (mfa_secret_encrypted)

#### Fields

| Field Name | Data Type | Constraints | Default | PHI | Notes |
|------------|-----------|-------------|---------|-----|-------|
| user_id | UUID | PRIMARY KEY | gen_random_uuid() | No | Unique user identifier |
| email | VARCHAR(255) | UNIQUE, NOT NULL | - | No | User email address |
| password_hash | VARCHAR(255) | NOT NULL | - | No | bcrypt hashed password |
| first_name | VARCHAR(100) | NOT NULL | - | No | User first name |
| last_name | VARCHAR(100) | NOT NULL | - | No | User last name |
| role | VARCHAR(50) | NOT NULL, CHECK | - | No | RBAC role (7 roles) |
| phone | VARCHAR(20) | - | - | No | Contact phone number |
| license_number | VARCHAR(50) | - | - | No | For physicians/radiologists |
| npi_number | VARCHAR(10) | - | - | No | National Provider Identifier |
| mfa_enabled | BOOLEAN | NOT NULL | FALSE | No | MFA status |
| mfa_secret_encrypted | TEXT | - | - | No | TOTP secret (Fernet encrypted) |
| is_active | BOOLEAN | NOT NULL | TRUE | No | Account active status |
| last_login | TIMESTAMP | - | - | No | Last login timestamp |
| created_at | TIMESTAMP | NOT NULL | NOW() | No | Account creation timestamp |
| updated_at | TIMESTAMP | NOT NULL | NOW() | No | Last update timestamp |

#### Relationships

- **One-to-Many with Orders:** `orders.ordering_physician_id` → `users.user_id`
- **One-to-Many with Exams:** `exams.documented_by` / `exams.completed_by` → `users.user_id`
- **One-to-Many with Reports:** `reports.radiologist_id` / `reports.signed_by_id` → `users.user_id`
- **One-to-Many with AuditLog:** `audit_logs.user_id` → `users.user_id`

#### Business Rules

- **7 RBAC Roles:** SYSTEM_ADMINISTRATOR, RADIOLOGIST, REFERRING_PHYSICIAN, TECHNOLOGIST, SCHEDULER, BILLING_SPECIALIST, PRACTICE_MANAGER
- **Email Uniqueness:** Email must be unique
- **Password Requirements:** Min 12 chars, uppercase, lowercase, number, special char
- **MFA Requirements:** MFA required for SYSTEM_ADMINISTRATOR and RADIOLOGIST roles
- **License Requirements:** License number required for REFERRING_PHYSICIAN and RADIOLOGIST roles
- **Account Lockout:** Account locked after 5 failed login attempts
- **Session Timeout:** 30 minutes for privileged roles, 8 hours for others

#### Encryption

- **MFA Secret:** TOTP secret encrypted using Fernet AES-256 (stored as `mfa_secret_encrypted`)
- **Password:** Hashed using bcrypt (one-way hash, not encryption)

### 9. AuditLog Entity

**Table Name:** `audit_logs`  
**Primary Key:** `log_id` (UUID)  
**PHI Fields:** Conditional (resource_id when resource_type is patient-related, changes field)

#### Fields

| Field Name | Data Type | Constraints | Default | PHI | Notes |
|------------|-----------|-------------|---------|-----|-------|
| log_id | UUID | PRIMARY KEY | gen_random_uuid() | No | Unique log entry identifier |
| user_id | UUID | FOREIGN KEY, NOT NULL | - | No | References users.user_id |
| action | VARCHAR(50) | NOT NULL, CHECK | - | No | CREATE, READ, UPDATE, DELETE, SIGN, LOGIN, LOGOUT, EXPORT |
| resource_type | VARCHAR(50) | NOT NULL, CHECK | - | No | ORDER, PATIENT, REPORT, EXAM, USER |
| resource_id | UUID | NOT NULL | - | Maybe | ID of resource affected |
| phi_flag | BOOLEAN | NOT NULL | FALSE | No | Indicates PHI access/modification |
| ip_address | VARCHAR(45) | - | - | No | IP address (IPv4 or IPv6) |
| user_agent | TEXT | - | - | No | Browser/client user agent |
| request_id | UUID | - | - | No | Correlation ID for tracing |
| changes | JSONB | - | - | Maybe | JSON object of field changes |
| timestamp | TIMESTAMP | NOT NULL | NOW() | No | Timestamp of action |

#### Relationships

- **Many-to-One with User:** `audit_logs.user_id` → `users.user_id`

#### Business Rules

- **Comprehensive Logging:** All PHI access and modifications logged
- **PHI Flag Logic:** PHI flag set to true for ORDER, PATIENT, REPORT, EXAM resource types
- **Retention Policy:** PHI access logs 6 years, authentication logs 1 year
- **Changes Field:** Stores before/after values for UPDATE actions
- **Immutability:** Cannot be modified or deleted (immutable audit trail)

### 10. CPTCode Entity

**Table Name:** `cpt_codes`  
**Primary Key:** `cpt_code` (VARCHAR(10))  
**PHI Fields:** None (reference data)

#### Fields

| Field Name | Data Type | Constraints | Default | PHI | Notes |
|------------|-----------|-------------|---------|-----|-------|
| cpt_code | VARCHAR(10) | PRIMARY KEY | - | No | CPT procedure code (e.g., "70551") |
| description | TEXT | NOT NULL | - | No | Procedure description |
| relative_value_unit | DECIMAL(10,2) | - | - | No | RVU for reimbursement |
| facility_price | DECIMAL(10,2) | - | - | No | Price in facility setting |
| non_facility_price | DECIMAL(10,2) | - | - | No | Price in non-facility setting |
| category | VARCHAR(100) | - | - | No | Procedure category |
| is_active | BOOLEAN | NOT NULL | TRUE | No | Active status |

#### Relationships

- **Referenced by InvoiceLineItem:** `invoice_line_items.cpt_code` → `cpt_codes.cpt_code`
- **Many-to-Many with Report:** Via junction table `report_cpt_codes`

#### Business Rules

- **Standardized Codes:** CPT codes are standardized medical procedure codes
- **Price Updates:** Prices updated annually based on CMS fee schedule
- **Historical Records:** Inactive codes retained for historical billing

### 11. ICD10Code Entity

**Table Name:** `icd10_codes`  
**Primary Key:** `icd10_code` (VARCHAR(10))  
**PHI Fields:** None (reference data)

#### Fields

| Field Name | Data Type | Constraints | Default | PHI | Notes |
|------------|-----------|-------------|---------|-----|-------|
| icd10_code | VARCHAR(10) | PRIMARY KEY | - | No | ICD-10 diagnosis code (e.g., "R51.9") |
| description | TEXT | NOT NULL | - | No | Diagnosis description |
| category | VARCHAR(100) | - | - | No | Diagnosis category |
| is_active | BOOLEAN | NOT NULL | TRUE | No | Active status |

#### Relationships

- **Many-to-Many with Report:** Via junction table `report_icd10_codes`

#### Business Rules

- **Standardized Codes:** ICD-10 codes are standardized diagnosis codes
- **Code Updates:** Codes updated annually based on WHO/CMS updates
- **Historical Records:** Inactive codes retained for historical billing
- **Usage Limits:** Minimum 1 item per charge, maximum 20 items per charge

### Entity-Relationship Diagram (Text Format)

```
                                    ┌──────────────┐
                                    │    Patient   │
                                    │  patient_id  │
                                    └──────┬───────┘
                                           │
                   ┌───────────────────────┼───────────────────────┐
                   │                       │                       │
                   ▼                       ▼                       ▼
            ┌────────────┐         ┌────────────┐         ┌────────────┐
            │ Insurance  │         │   Order    │         │Appointment │
            │insurance_id│         │  order_id  │         │appointment │
            └────────────┘         └──────┬─────┘         └──────┬─────┘
                   │                      │                       │
                   │                      └───────────┬───────────┘
                   │                                  │
                   │                                  ▼
                   │                           ┌────────────┐
                   │                           │    Exam    │◄────┐
                   │                           │  exam_id   │     │
                   │                           └──────┬─────┘     │
                   │                                  │           │
                   │                                  ▼           │
                   │                           ┌────────────┐     │
                   │                           │   Report   │     │
                   │                           │ report_id  │     │
                   │                           └──────┬─────┘     │
                   │                                  │           │
                   └──────────────────────────────────┼───────┐   │
                                                      │       │   │
                                                      ▼       ▼   │
                                               ┌────────────┐     │
                                               │  Invoice   │     │
                                               │invoice_id  │     │
                                               └────────────┘     │
                                                                  │
┌──────────────┐                                                  │
│     User     │──────────────────────────────────────────────────┘
│   user_id    │         (ordering_physician_id, assigned_technologist_id,
└──────┬───────┘          radiologist_id, signed_by_id, documented_by, completed_by)
       │
       │
       ▼
┌──────────────┐
│  AuditLog    │
│   log_id     │
└──────────────┘

┌──────────────┐         ┌──────────────┐
│   CPTCode    │◄────────│  ICD10Code   │
│   cpt_code   │         │ icd10_code   │
└──────────────┘         └──────────────┘
       ▲                        ▲
       │                        │
       └────────────┬───────────┘
                    │
             (Many-to-Many via
          report_cpt_codes and
         report_icd10_codes junction tables)
```

### Database Schema Recommendations

#### Indexes

**Performance-Critical Indexes:**

```sql
-- Patient indexes
CREATE UNIQUE INDEX idx_patients_mrn ON patients(mrn);
CREATE UNIQUE INDEX idx_patients_email ON patients(email) WHERE email IS NOT NULL;
CREATE INDEX idx_patients_dob ON patients(date_of_birth);
CREATE INDEX idx_patients_created ON patients(created_at DESC);

-- Insurance indexes
CREATE INDEX idx_insurance_patient ON insurance(patient_id);
CREATE INDEX idx_insurance_primary ON insurance(patient_id, is_primary) WHERE is_primary = true;

-- Order indexes
CREATE UNIQUE INDEX idx_orders_accession ON orders(accession_number);
CREATE INDEX idx_orders_patient ON orders(patient_id);
CREATE INDEX idx_orders_physician ON orders(ordering_physician_id);
CREATE INDEX idx_orders_status ON orders(status, created_at DESC);

-- Appointment indexes
CREATE INDEX idx_appointments_order ON appointments(order_id);
CREATE INDEX idx_appointments_patient ON appointments(patient_id);
CREATE INDEX idx_appointments_scheduled ON appointments(scheduled_datetime);
CREATE INDEX idx_appointments_tech ON appointments(assigned_technologist_id, scheduled_datetime);

-- Exam indexes
CREATE UNIQUE INDEX idx_exams_accession ON exams(accession_number);
CREATE UNIQUE INDEX idx_exams_study_uid ON exams(study_uid);
CREATE INDEX idx_exams_order ON exams(order_id);
CREATE INDEX idx_exams_patient ON exams(patient_id);
CREATE INDEX idx_exams_radiologist ON exams(assigned_radiologist_id, status);
CREATE INDEX idx_exams_tech ON exams(assigned_technologist_id, scheduled_time);

-- Report indexes
CREATE UNIQUE INDEX idx_reports_exam_draft ON reports(exam_id) WHERE status = 'DRAFT';
CREATE INDEX idx_reports_radiologist ON reports(radiologist_id, status);
CREATE INDEX idx_reports_critical ON reports(critical_finding, created_at DESC) WHERE critical_finding = true;

-- Invoice indexes
CREATE INDEX idx_invoices_report ON invoices(report_id);
CREATE INDEX idx_invoices_patient ON invoices(patient_id);
CREATE INDEX idx_invoices_status ON invoices(status, created_at DESC);

-- AuditLog indexes (see Section 1.2)
CREATE INDEX idx_audit_logs_user_timestamp ON audit_logs(user_id, timestamp DESC);
CREATE INDEX idx_audit_logs_phi_timestamp ON audit_logs(phi_flag, timestamp DESC) WHERE phi_flag = true;
CREATE INDEX idx_audit_logs_resource ON audit_logs(resource_type, resource_id, timestamp DESC);
```

#### Constraints

```sql
-- Check constraints for enums
ALTER TABLE patients ADD CONSTRAINT chk_patients_gender 
  CHECK (gender IN ('M', 'F', 'O', 'U'));

ALTER TABLE orders ADD CONSTRAINT chk_orders_status 
  CHECK (status IN ('PENDING', 'SCHEDULED', 'COMPLETED', 'CANCELLED'));

ALTER TABLE orders ADD CONSTRAINT chk_orders_priority 
  CHECK (priority IN ('ROUTINE', 'URGENT', 'STAT'));

ALTER TABLE appointments ADD CONSTRAINT chk_appointments_modality 
  CHECK (modality IN ('MRI', 'CT', 'XRAY', 'US', 'FLUORO'));

ALTER TABLE appointments ADD CONSTRAINT chk_appointments_status 
  CHECK (status IN ('SCHEDULED', 'CHECKED_IN', 'IN_PROGRESS', 'COMPLETED', 'NO_SHOW', 'CANCELLED'));

ALTER TABLE exams ADD CONSTRAINT chk_exams_status 
  CHECK (status IN ('SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'));

ALTER TABLE exams ADD CONSTRAINT chk_exams_image_quality 
  CHECK (image_quality IN ('EXCELLENT', 'GOOD', 'ACCEPTABLE', 'POOR'));

ALTER TABLE reports ADD CONSTRAINT chk_reports_type 
  CHECK (report_type IN ('PRELIMINARY', 'FINAL', 'ADDENDUM'));

ALTER TABLE reports ADD CONSTRAINT chk_reports_status 
  CHECK (status IN ('DRAFT', 'SIGNED'));

ALTER TABLE invoices ADD CONSTRAINT chk_invoices_status 
  CHECK (status IN ('PENDING', 'SUBMITTED', 'PAID', 'DENIED', 'APPEALED'));

-- Foreign key constraints
ALTER TABLE insurance ADD CONSTRAINT fk_insurance_patient 
  FOREIGN KEY (patient_id) REFERENCES patients(patient_id) ON DELETE CASCADE;

ALTER TABLE orders ADD CONSTRAINT fk_orders_patient 
  FOREIGN KEY (patient_id) REFERENCES patients(patient_id) ON DELETE RESTRICT;

ALTER TABLE orders ADD CONSTRAINT fk_orders_physician 
  FOREIGN KEY (ordering_physician_id) REFERENCES users(user_id) ON DELETE RESTRICT;

-- ... (similar FK constraints for all relationships)
```

---

## End of Section 1

**Document Version:** 1.0  
**Last Updated:** 2026-05-05  
**Compliance:** HIPAA Security Rule § 164.312  
**Next Section:** Section 2 - Application Architecture & APIs
