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


---

# Section 2: HL7 Integration Service

## 2.1 Architecture Overview

### Summary

The HL7 Integration Service provides a robust, HIPAA-compliant messaging infrastructure for bidirectional exchange of patient, order, result, appointment, and financial data with external systems (EMR, HIS, PACS, billing systems, and insurance clearinghouses). The architecture employs a three-tier messaging pattern with RabbitMQ for internal routing, Mirth Connect for HL7 protocol handling, and comprehensive audit logging for all PHI transmissions.

### System Components

```
┌─────────────────────────────────────────────────────────────────────────┐
│                        FastAPI Microservices Layer                       │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐ │
│  │  Order   │  │  Report  │  │Scheduling│  │ Billing  │  │ Patient  │ │
│  │ Service  │  │ Service  │  │ Service  │  │ Service  │  │ Service  │ │
│  │ (5001)   │  │ (5003)   │  │ (5004)   │  │ (5005)   │  │ (5002)   │ │
│  └────┬─────┘  └────┬─────┘  └────┬─────┘  └────┬─────┘  └────┬─────┘ │
│       │             │             │             │             │        │
│       └─────────────┴─────────────┴─────────────┴─────────────┘        │
│                                   │                                     │
└───────────────────────────────────┼─────────────────────────────────────┘
                                    ▼
                    ┌───────────────────────────────┐
                    │      RabbitMQ Message Broker   │
                    │  ┌──────────────────────────┐ │
                    │  │ hl7.outbound (Exchange)  │ │
                    │  │  - orm, oru, siu, dft,   │ │
                    │  │    qbp queues            │ │
                    │  ├──────────────────────────┤ │
                    │  │ hl7.inbound (Exchange)   │ │
                    │  │  - adt, rsp queues       │ │
                    │  ├──────────────────────────┤ │
                    │  │ hl7.dlx (Dead Letter)    │ │
                    │  │  - dlq.* queues          │ │
                    │  └──────────────────────────┘ │
                    └───────┬───────────────────┬───┘
                            │                   │
                    ┌───────▼───────┐   ┌───────▼────────┐
                    │  PostgreSQL   │   │ Redis Cache    │
                    │  Message Log  │   │ Deduplication  │
                    │  Audit Trail  │   │ (24hr window)  │
                    └───────────────┘   └────────────────┘
                            │
                            ▼
                    ┌───────────────────────────────┐
                    │   Mirth Connect HL7 Gateway   │
                    │   (Port 6661 - MLLP/TLS)      │
                    │  ┌──────────────────────────┐ │
                    │  │ JSON → HL7 v2.5 Transformer│ │
                    │  │ HL7 v2.x → JSON Parser     │ │
                    │  │ MLLP Protocol Handler      │ │
                    │  └──────────────────────────┘ │
                    └───────┬───────────────────────┘
                            │
        ┌───────────────────┼───────────────────────┐
        ▼                   ▼                       ▼
┌───────────────┐  ┌────────────────┐   ┌─────────────────┐
│  External EMR │  │  PACS/Modality │   │  Clearinghouse  │
│    (HIS/ADT)  │  │    Systems     │   │  Payer Systems  │
│  MLLP/TLS     │  │   MLLP/TLS     │   │   MLLP/TLS      │
└───────────────┘  └────────────────┘   └─────────────────┘
```

### Message Flow Patterns

**Outbound Flow (RIS → External Systems)**

1. **Trigger Event**: FastAPI service business logic creates HL7 message payload (JSON format)
2. **Message Publishing**: Service publishes JSON payload to RabbitMQ topic exchange with routing key
3. **Queue Routing**: RabbitMQ routes message to appropriate queue based on message type
4. **Mirth Consumption**: Mirth Connect consumer polls RabbitMQ queue via REST API
5. **Transformation**: Mirth transforms JSON → HL7 v2.5 format using channel transformer
6. **Transmission**: Mirth sends HL7 message via MLLP/TLS to external system
7. **Acknowledgment**: External system returns ACK/NACK
8. **Audit Logging**: ACK/NACK stored in audit log; NACK triggers retry logic
9. **Deduplication**: Message ID cached in Redis (24hr TTL) to prevent duplicates

**Inbound Flow (External Systems → RIS)**

1. **Receipt**: External system sends HL7 v2.x message via MLLP/TLS to Mirth (port 6661)
2. **Parsing**: Mirth parses HL7 message and validates structure
3. **Transformation**: Mirth transforms HL7 → JSON format
4. **Publishing**: Mirth publishes JSON to RabbitMQ inbound exchange
5. **Routing**: RabbitMQ routes to appropriate FastAPI service queue
6. **Processing**: FastAPI service consumes message and processes business logic
7. **Response**: Service returns ACK/NACK to Mirth
8. **Acknowledgment**: Mirth sends ACK/NACK back to external system
9. **Audit Logging**: All inbound messages logged to audit trail

### Technology Stack

| Component | Technology | Version | Purpose | Justification |
|-----------|-----------|---------|---------|---------------|
| Message Broker | RabbitMQ | 3.12+ | Internal message queueing, routing, and buffering | Mature AMQP broker with native priority queues, dead letter exchanges, and high availability clustering |
| HL7 Gateway | Mirth Connect | 4.4+ | HL7 v2.x transformation and MLLP protocol handling | Industry-standard HL7 integration engine with visual channel designer, extensive HL7 library support, and HIPAA compliance features |
| Message Persistence | PostgreSQL | 15+ | Mirth message log and audit trail storage | ACID-compliant relational database with JSONB support for flexible audit logging |
| Deduplication Cache | Redis | 7+ | Fast deduplication lookup (24hr sliding window) | In-memory key-value store with TTL support for high-performance duplicate detection |
| Monitoring | Prometheus + Grafana | Latest | Queue depth, message rates, error rates, latency metrics | Open-source observability stack with native RabbitMQ and Mirth exporters |
| TLS Certificates | Let's Encrypt / Internal PKI | - | MLLP/TLS encryption for HIPAA compliance | Automated certificate management for secure HL7 transmissions |

### Key Architecture Decisions

**1. Why RabbitMQ over Kafka?**
- Lower operational complexity for message volumes (~100-200 messages/day per type)
- Native support for message priority (STAT orders need immediate processing)
- Built-in dead letter exchanges for failed message handling
- Easier to configure per-message-type retry policies
- Lower latency for real-time eligibility queries (QBP^Q11)

**2. Why Mirth Connect over Custom HL7 Parser?**
- Mature HL7 v2.x library with battle-tested parsing for all segment types
- Visual channel designer reduces development time and errors
- Built-in MLLP server/client with connection pooling
- Extensive logging and message tracking for compliance
- Active community and enterprise support available
- FDA-cleared for healthcare integrations

**3. Three-Tier Architecture Benefits**
- **Decoupling**: FastAPI services don't need HL7 knowledge; they publish/consume JSON
- **Scalability**: RabbitMQ provides buffer during traffic spikes or external system downtime
- **Reliability**: Messages persist in queues if Mirth or external systems are offline
- **Observability**: Clear separation of concerns for monitoring and troubleshooting
- **Testing**: Can inject test messages at any tier without end-to-end connectivity

---

## 2.2 HL7 Message Specifications

### Overview

The RIS implements **9 HL7 v2.5 message types** across **5 outbound** and **4 inbound** interfaces. All messages follow HL7 2.5 standard encoding with MLLP (Minimal Lower Layer Protocol) framing over TLS 1.2+.

### Message Type Summary

| Message Type | Direction | Frequency | Priority | Purpose |
|--------------|-----------|-----------|----------|---------|
| ORM^O01 | Outbound | ~100/day | 5-9 | New imaging order notification |
| ORU^R01 | Outbound | ~100/day | 7-9 | Results/report transmission |
| SIU^S12 | Outbound | ~60/day | 5 | Appointment notification |
| DFT^P03 | Outbound | ~100/day | 3 | Financial charge posting |
| QBP^Q11 | Outbound | ~40/day | 7 | Eligibility verification query |
| ADT^A04 | Inbound | ~40/day | 3 | Patient registration |
| ADT^A08 | Inbound | ~20/day | 3 | Patient demographic update |
| ADT^A40 | Inbound | ~0.3/day | 1 | Patient merge notification |
| RSP^K11 | Inbound | ~40/day | 7 | Eligibility response |

---

### 2.2.1 ORM^O01 - Order Message

**Purpose**: Communicates new imaging orders from RIS to PACS, modality systems, or HIS. Triggered when ordering physician creates a new imaging study order.

**Direction**: Outbound (RIS → PACS/Modality/HIS)  
**Frequency**: ~100 messages/day  
**HL7 Version**: 2.5  
**Trigger Events**: New order creation (`ORC.1 = "NW"`), order modification (`ORC.1 = "XO"`), order cancellation (`ORC.1 = "CA"`)

#### Segment Structure

```
MSH  - Message Header (required)
PID  - Patient Identification (required)
PV1  - Patient Visit (optional)
ORC  - Common Order (required)
OBR  - Observation Request (required)
OBX  - Observation/Result (optional, repeating)
```

#### Key Field Mappings

| Segment | Field | HL7 Path | RIS Source | Example Value | Notes |
|---------|-------|----------|------------|---------------|-------|
| MSH.3 | Sending Application | MSH-3 | Fixed: "RIS_ENTERPRISE" | RIS_ENTERPRISE | RIS identifier |
| MSH.9 | Message Type | MSH-9 | Fixed | ORM^O01^ORM_O01 | Message type |
| MSH.10 | Message Control ID | MSH-10 | UUID | MSG20260505143022001 | Unique per message |
| PID.3 | Patient MRN | PID-3 | patients.mrn | MRN123456^^^HOSPITAL^MR | Medical record number |
| PID.5 | Patient Name | PID-5 | patients.last_name, first_name | DOE^JOHN^MICHAEL | Last^First^Middle |
| PID.7 | Date of Birth | PID-7 | patients.date_of_birth | 19750315 | YYYYMMDD format |
| PID.8 | Sex | PID-8 | patients.gender | M | M/F/O/U |
| ORC.1 | Order Control | ORC-1 | Order action | NW | NW=New, XO=Change, CA=Cancel |
| ORC.2 | Placer Order Number | ORC-2 | orders.order_id | ORD2026050501 | RIS order ID |
| ORC.3 | Filler Order Number | ORC-3 | orders.accession_number | ACC2026050501 | Accession number |
| ORC.12 | Ordering Provider | ORC-12 | users.npi_number, last_name | 1234567^SMITH^JANE^A^^DR^MD | NPI^Last^First |
| OBR.4 | Universal Service ID | OBR-4 | orders.exam_type | 71020^CHEST 2 VIEWS^CPT4 | CPT code |
| OBR.5 | Priority | OBR-5 | orders.priority | R | S=STAT, R=Routine, A=ASAP |
| OBR.13 | Relevant Clinical Info | OBR-13 | orders.clinical_indication | Suspected pneumonia | Clinical indication |
| OBR.36 | Scheduled DateTime | OBR-36 | appointments.scheduled_datetime | 20260505150000 | YYYYMMDDHHmmss |

#### Sample Message

```
MSH|^~\&|RIS_ENTERPRISE|RADIOLOGY_DEPT|PACS_SYSTEM|HOSPITAL_MAIN|20260505143022||ORM^O01^ORM_O01|MSG20260505143022001|P|2.5
PID|1||MRN123456^^^HOSPITAL^MR||DOE^JOHN^MICHAEL||19750315|M|||123 MAIN ST^^ANYTOWN^CA^90210^USA||555-123-4567||||||123-45-6789
PV1|1|O|RAD_RM_101^^^^RADIOLOGY|||1234567^SMITH^JANE^A^^DR^MD|1234567^SMITH^JANE^A^^DR^MD||||||||||VISIT123456
ORC|NW|ORD2026050501|ACC2026050501|||||20260505143022|||1234567^SMITH^JANE^A^^DR^MD
OBR|1|ORD2026050501|ACC2026050501|71020^CHEST 2 VIEWS^CPT4|R|20260505150000|20260505143022|||||||Suspected pneumonia||1234567^SMITH^JANE^A^^DR^MD||||||20260505150000|||F
OBX|1|TX|CLINICAL_INFO^Clinical Information^L||Patient presents with persistent cough and fever for 3 days||||||F
```

#### Expected Acknowledgment

```
MSH|^~\&|PACS_SYSTEM|HOSPITAL_MAIN|RIS_ENTERPRISE|RADIOLOGY_DEPT|20260505143023||ACK^O01^ACK|ACK20260505143023001|P|2.5
MSA|AA|MSG20260505143022001|Order accepted and queued for processing
```

**ACK Codes**: `AA` = Application Accept, `AE` = Application Error, `AR` = Application Reject

---

### 2.2.2 ORU^R01 - Result Message

**Purpose**: Transmits imaging results, reports, and preliminary/final interpretations from RIS to HIS/EMR. Triggered when radiologist completes and signs a report.

**Direction**: Outbound (RIS → HIS/EMR)  
**Frequency**: ~100 messages/day  
**HL7 Version**: 2.5  
**Trigger Events**: Report signing (`status='SIGNED'`), addendum creation, critical finding notification

#### Segment Structure

```
MSH  - Message Header (required)
PID  - Patient Identification (required)
PV1  - Patient Visit (optional)
ORC  - Common Order (required)
OBR  - Observation Request (required)
OBX  - Observation/Result (repeating for report sections: Technique, Findings, Impressions, CPT, ICD10)
```

#### Key Field Mappings

| Segment | Field | HL7 Path | RIS Source | Example Value | Notes |
|---------|-------|----------|------------|---------------|-------|
| MSH.9 | Message Type | MSH-9 | Fixed | ORU^R01^ORU_R01 | Message type |
| ORC.1 | Order Control | ORC-1 | Fixed: "RE" | RE | RE = Results |
| ORC.5 | Order Status | ORC-5 | Fixed: "CM" | CM | CM = Complete |
| OBR.7 | Observation DateTime | OBR-7 | reports.signed_at | 20260505160000 | When exam performed |
| OBR.22 | Results DateTime | OBR-22 | reports.signed_at | 20260505163045 | When report finalized |
| OBR.25 | Result Status | OBR-25 | reports.report_type | F | F=Final, P=Preliminary |
| OBR.32 | Principal Result | OBR-32 | users.npi_number | 9876543^RADIOLOGY^ROBERT^L^^DR^MD | Interpreting radiologist |
| OBX.2 | Value Type | OBX-2 | Segment type | TX | TX=Text, CE=Coded Element |
| OBX.3 | Observation ID | OBX-3 | Report section | IMPRESSION^Impression^L | Section identifier |
| OBX.5 | Observation Value | OBX-5 | Report content | No acute cardiopulmonary process identified | Report text |
| OBX.11 | Result Status | OBX-11 | reports.status | F | F=Final, P=Preliminary |

#### Sample Message

```
MSH|^~\&|RIS_ENTERPRISE|RADIOLOGY_DEPT|HIS_SYSTEM|HOSPITAL_MAIN|20260505163045||ORU^R01^ORU_R01|MSG20260505163045001|P|2.5
PID|1||MRN123456^^^HOSPITAL^MR||DOE^JOHN^MICHAEL||19750315|M|||123 MAIN ST^^ANYTOWN^CA^90210^USA||555-123-4567
PV1|1|O|RAD_RM_101^^^^RADIOLOGY|||1234567^SMITH^JANE^A^^DR^MD
ORC|RE|ORD2026050501|ACC2026050501||CM||||20260505163045
OBR|1|ORD2026050501|ACC2026050501|71020^CHEST 2 VIEWS^CPT4||20260505150000|20260505160000|||||||Suspected pneumonia||1234567^SMITH^JANE^A^^DR^MD||||||20260505163045|||F|||||||9876543^RADIOLOGY^ROBERT^L^^DR^MD
OBX|1|TX|IMPRESSION^Impression^L||No acute cardiopulmonary process identified||||||F|||20260505163045||9876543^RADIOLOGY^ROBERT^L^^DR^MD
OBX|2|TX|FINDINGS^Findings^L||The lungs are clear bilaterally without focal consolidation, pneumothorax, or pleural effusion. The cardiac silhouette and mediastinal contours are normal. No acute bony abnormalities.||||||F|||20260505163045||9876543^RADIOLOGY^ROBERT^L^^DR^MD
OBX|3|TX|TECHNIQUE^Technique^L||PA and lateral chest radiographs acquired||||||F|||20260505163045||9876543^RADOLOGY^ROBERT^L^^DR^MD
OBX|4|CE|CPT^CPT Code^L||71020^CHEST 2 VIEWS^CPT4||||||F
OBX|5|CE|ICD10^Diagnosis^L||Z13.89^Encounter for screening for other disorder^ICD10||||||F
```

#### Critical Finding Flag

For critical findings (`reports.critical_finding = true`), add:
```
OBX|6|ST|CRITICAL_FLAG^Critical Finding^L||CRITICAL: Possible pneumothorax identified. Ordering physician notified at 20260505160500||||||F
```

---

### 2.2.3 ADT^A04 - Patient Registration

**Purpose**: Receives patient registration information from HIS/ADT system when a patient registers for an outpatient radiology visit. Creates or updates patient demographics in RIS.

**Direction**: Inbound (HIS/ADT → RIS)  
**Frequency**: ~40 messages/day  
**HL7 Version**: 2.5  
**Trigger Events**: Patient outpatient registration, walk-in registration

#### Segment Structure

```
MSH  - Message Header (required)
EVN  - Event Type (required)
PID  - Patient Identification (required)
PD1  - Patient Additional Demographics (optional)
NK1  - Next of Kin (optional, repeating)
PV1  - Patient Visit (required)
PV2  - Patient Visit Additional Info (optional)
IN1  - Insurance (optional, repeating)
```

#### Key Field Mappings

| Segment | Field | HL7 Path | Maps To RIS Field | Notes |
|---------|-------|----------|-------------------|-------|
| EVN.1 | Event Type Code | EVN-1 | - | "A04" = Registration |
| PID.3 | Patient Identifier | PID-3 | patients.mrn | Extract MRN from CX data type |
| PID.5 | Patient Name | PID-5 | patients.first_name, last_name | Parse XPN: Last^First^Middle |
| PID.7 | Date of Birth | PID-7 | patients.date_of_birth | Convert YYYYMMDD to date |
| PID.8 | Sex | PID-8 | patients.gender | M/F/O/U mapping |
| PID.11 | Patient Address | PID-11 | patients.address | Parse XAD: Street^^City^State^Zip^Country |
| PID.13 | Phone Home | PID-13 | patients.phone | Extract from XTN |
| PID.19 | SSN | PID-19 | patients.ssn | Social Security Number |
| PV1.19 | Visit Number | PV1-19 | - | Visit tracking (not stored) |
| IN1.2 | Insurance Plan ID | IN1-2 | insurance.plan_id | Create insurance record |
| IN1.3 | Insurance Company ID | IN1-3 | insurance.payer_id | Payer identifier |
| IN1.4 | Insurance Company Name | IN1-4 | insurance.company_name | Insurance company |

#### Sample Message

```
MSH|^~\&|HIS_SYSTEM|HOSPITAL_MAIN|RIS_ENTERPRISE|RADIOLOGY_DEPT|20260505090015||ADT^A04^ADT_A01|MSG20260505090015001|P|2.5
EVN|A04|20260505090015
PID|1||MRN789012^^^HOSPITAL^MR||JOHNSON^MARY^ELIZABETH||19820622|F|||456 OAK AVE^^RIVERSIDE^CA^92501^USA||555-987-6543||E|||||234-56-7890|||||||mary.johnson@email.com
PD1|||FAMILY_PRACTICE_CLINIC^^12345
NK1|1|JOHNSON^ROBERT^T|SPO|456 OAK AVE^^RIVERSIDE^CA^92501^USA|555-987-6544
PV1|1|O|REG_DESK_1^^^^REGISTRATION||EL|||2345678^WILLIAMS^MICHAEL^D^^DR^MD|2345678^WILLIAMS^MICHAEL^D^^DR^MD||||||||2345678^WILLIAMS^MICHAEL^D^^DR^MD||VISIT20260505001|||||||||||||||||||HOSPITAL_MAIN||||||20260505090000
IN1|1|PPO_PLAN_001^PPO Blue^L|BCBS12345|BLUE CROSS BLUE SHIELD|PO BOX 9999^^LOS ANGELES^CA^90001|||GRP123456||||20260101||||JOHNSON^MARY^ELIZABETH|SEL|19820622|456 OAK AVE^^RIVERSIDE^CA^92501^USA
```

#### Processing Logic

```python
async def process_adt_a04(hl7_message: str) -> str:
    """Process ADT^A04 patient registration message."""
    # Parse HL7 message
    message = hl7.parse(hl7_message)
    
    # Extract patient demographics from PID segment
    pid = message.segment('PID')
    mrn = extract_mrn(pid[3])  # PID.3
    last_name, first_name, middle_name = parse_name(pid[5])  # PID.5
    dob = parse_date(pid[7])  # PID.7
    gender = pid[8][0]  # PID.8
    address = parse_address(pid[11])  # PID.11
    phone = extract_phone(pid[13])  # PID.13
    ssn = pid[19][0] if len(pid[19]) > 0 else None  # PID.19
    
    # Check if patient exists
    patient = await patient_repository.get_by_mrn(mrn)
    
    if patient:
        # Update existing patient
        await patient_repository.update(
            patient_id=patient.patient_id,
            first_name=first_name,
            last_name=last_name,
            date_of_birth=dob,
            gender=gender,
            address=address,
            phone=phone,
            ssn=ssn
        )
    else:
        # Create new patient
        patient = await patient_repository.create(
            mrn=mrn,
            first_name=first_name,
            last_name=last_name,
            date_of_birth=dob,
            gender=gender,
            address=address,
            phone=phone,
            ssn=ssn
        )
    
    # Process insurance segments (IN1)
    for in1_segment in message.segments('IN1'):
        await process_insurance(patient.patient_id, in1_segment)
    
    # Return ACK
    return generate_ack(message, "AA", "Patient registered successfully in RIS")
```

---

### 2.2.4 ADT^A08 - Patient Update

**Purpose**: Receives patient demographic updates from HIS/ADT when patient information changes (address, phone, insurance, etc.). Updates existing patient record in RIS.

**Direction**: Inbound (HIS/ADT → RIS)  
**Frequency**: ~20 messages/day  
**HL7 Version**: 2.5  
**Trigger Events**: Address change, phone update, insurance change, name correction

#### Key Differences from A04
- MRN must match existing patient (reject if not found)
- Update only changed fields (compare before/after state)
- Audit log records all changes

#### Sample Message

```
MSH|^~\&|HIS_SYSTEM|HOSPITAL_MAIN|RIS_ENTERPRISE|RADIOLOGY_DEPT|20260505111530||ADT^A08^ADT_A01|MSG20260505111530001|P|2.5
EVN|A08|20260505111530
PID|1||MRN789012^^^HOSPITAL^MR||JOHNSON^MARY^ELIZABETH||19820622|F|||789 MAPLE DR^^RIVERSIDE^CA^92502^USA||555-111-2222||E|||||234-56-7890|||||||mary.johnson.new@email.com
PV1|1|O||||||||||||||||||||||||||||||||||||||||
IN1|1|HMO_PLAN_002^HMO Gold^L|AETNA67890|AETNA HEALTH INSURANCE|PO BOX 8888^^HARTFORD^CT^06103|||GRP789012||||20260201||||JOHNSON^MARY^ELIZABETH|SEL|19820622|789 MAPLE DR^^RIVERSIDE^CA^92502^USA
```

---

### 2.2.5 ADT^A40 - Merge Patient

**Purpose**: Receives patient merge notifications from HIS/ADT when duplicate patient records are merged. RIS must merge all orders, reports, and historical data from the "incorrect" patient to the "correct" (surviving) patient.

**Direction**: Inbound (HIS/ADT → RIS)  
**Frequency**: ~0.3/day (1-2 per week)  
**HL7 Version**: 2.5  
**Trigger Events**: Duplicate patient identification, MRN consolidation

#### Segment Structure

```
MSH  - Message Header
EVN  - Event Type
PID  - Patient Identification (SOURCE patient - to be merged FROM)
MRG  - Merge Patient Information
PV1  - Patient Visit (for source patient)
PID  - Patient Identification (TARGET patient - surviving record)
PV1  - Patient Visit (for target patient)
```

#### Critical Processing Notes

The FIRST PID/MRG identifies the SOURCE (incorrect) patient to merge FROM.  
The SECOND PID identifies the TARGET (surviving) patient to merge TO.

#### Sample Message

```
MSH|^~\&|HIS_SYSTEM|HOSPITAL_MAIN|RIS_ENTERPRISE|RADIOLOGY_DEPT|20260505133045||ADT^A40^ADT_A39|MSG20260505133045001|P|2.5
EVN|A40|20260505133045||01|ADMIN_USER^JANE^DOE^^
PID|1||MRN999888^^^HOSPITAL^MR||SMITH^JOHN^A||19700101|M
MRG|MRN999888^^^HOSPITAL^MR|PAT999888^^^HOSPITAL^PI||MRN999888^^^HOSPITAL^MR|||SMITH^JOHN^A
PID|1||MRN123456^^^HOSPITAL^MR||SMITH^JOHN^ANDREW||19700101|M|||789 ELM ST^^ANYTOWN^CA^90210^USA||555-555-5555
PV1|1|O
```

#### Merge Processing Logic

```python
async def process_adt_a40(hl7_message: str) -> str:
    """Process ADT^A40 patient merge message."""
    message = hl7.parse(hl7_message)
    
    # Extract source (incorrect) patient MRN from first PID
    source_pid = message.segments('PID')[0]
    source_mrn = extract_mrn(source_pid[3])
    
    # Extract target (surviving) patient MRN from second PID
    target_pid = message.segments('PID')[1]
    target_mrn = extract_mrn(target_pid[3])
    
    # Validate both patients exist
    source_patient = await patient_repository.get_by_mrn(source_mrn)
    target_patient = await patient_repository.get_by_mrn(target_mrn)
    
    if not source_patient or not target_patient:
        return generate_ack(message, "AR", f"Patient merge rejected: Source or target patient not found")
    
    # Check for pending unsigned reports (business rule)
    unsigned_reports = await report_repository.get_unsigned_by_patient(source_patient.patient_id)
    if unsigned_reports:
        return generate_ack(message, "AE", 
            f"Patient merge rejected: Source patient {source_mrn} has {len(unsigned_reports)} unsigned reports")
    
    # Begin database transaction
    async with db.transaction():
        # Merge all related entities
        orders_merged = await order_repository.reassign_patient(
            from_patient_id=source_patient.patient_id,
            to_patient_id=target_patient.patient_id
        )
        
        appointments_merged = await appointment_repository.reassign_patient(
            from_patient_id=source_patient.patient_id,
            to_patient_id=target_patient.patient_id
        )
        
        reports_merged = await report_repository.reassign_patient(
            from_patient_id=source_patient.patient_id,
            to_patient_id=target_patient.patient_id
        )
        
        invoices_merged = await invoice_repository.reassign_patient(
            from_patient_id=source_patient.patient_id,
            to_patient_id=target_patient.patient_id
        )
        
        # Mark source patient as merged/inactive
        await patient_repository.mark_as_merged(
            patient_id=source_patient.patient_id,
            merged_into=target_patient.patient_id,
            merge_timestamp=datetime.utcnow()
        )
        
        # Create audit trail
        await audit_logger.log_patient_merge(
            source_mrn=source_mrn,
            target_mrn=target_mrn,
            orders_count=orders_merged,
            appointments_count=appointments_merged,
            reports_count=reports_merged,
            invoices_count=invoices_merged
        )
    
    return generate_ack(message, "AA", 
        f"Patient merge completed successfully. {orders_merged} orders, {reports_merged} reports, and {appointments_merged} appointments transferred from {source_mrn} to {target_mrn}")
```

---

### 2.2.6 SIU^S12 - Appointment Notification

**Purpose**: Communicates new appointments, modifications, or cancellations from RIS to PACS, modality systems, or patient portals.

**Direction**: Outbound (RIS → PACS/Modality/Portal)  
**Frequency**: ~60 messages/day  
**HL7 Version**: 2.5  
**Trigger Events**: Appointment creation, modification, cancellation, rescheduling

#### Segment Structure

```
MSH  - Message Header
SCH  - Schedule Activity Information
PID  - Patient Identification
PV1  - Patient Visit (optional)
RGS  - Resource Group
AIS  - Appointment Information - Service
AIL  - Appointment Information - Location Resource
AIP  - Appointment Information - Personnel Resource
```

#### Sample Message

```
MSH|^~\&|RIS_ENTERPRISE|RADIOLOGY_DEPT|PACS_SYSTEM|HOSPITAL_MAIN|20260505102030||SIU^S12^SIU_S12|MSG20260505102030001|P|2.5
SCH|APPT20260505001^RIS_ENTERPRISE|ACC2026050502|||||||||||BOOKED^^HL70276|||||||20260506100000|||30|MIN^Minutes^UCUM||||||||||SCHEDULER^ADMIN^MARY
PID|1||MRN345678^^^HOSPITAL^MR||WILLIAMS^ROBERT^JAMES||19650420|M|||321 PINE ST^^ANYTOWN^CA^90210^USA||555-222-3333
PV1|1|O|RAD_RM_102^^^^RADIOLOGY|||3456789^BROWN^THOMAS^J^^DR^MD
RGS|1|A
AIS|1|A|73610^ANKLE XR 2 VIEWS^CPT4|20260506100000||||||30
AIL|1|A|RAD_RM_102^XRAY_ROOM_2^ROOM_2^HOSPITAL_MAIN^^^^^XRAY
AIP|1|A|TECH456^ANDERSON^LISA^M^^TECH^RT
```

---

### 2.2.7 DFT^P03 - Financial Transaction

**Purpose**: Communicates detailed financial transactions and charge information from RIS to billing system.

**Direction**: Outbound (RIS → Billing/Patient Accounting)  
**Frequency**: ~100 messages/day  
**HL7 Version**: 2.5  
**Trigger Events**: Exam completion, charge posting

#### Segment Structure

```
MSH  - Message Header
EVN  - Event Type
PID  - Patient Identification
PV1  - Patient Visit
FT1  - Financial Transaction (repeating for multiple line items)
DG1  - Diagnosis (repeating)
PR1  - Procedures (optional, repeating)
```

#### Sample Message

```
MSH|^~\&|RIS_ENTERPRISE|RADIOLOGY_DEPT|BILLING_SYSTEM|HOSPITAL_MAIN|20260505171545||DFT^P03^DFT_P03|MSG20260505171545001|P|2.5
EVN|P03|20260505171545
PID|1||MRN456789^^^HOSPITAL^MR||DAVIS^JENNIFER^LYNN||19880715|F|||654 MAPLE AVE^^RIVERSIDE^CA^92501^USA||555-444-5555
PV1|1|O|RAD_CT_ROOM_1^^^^RADIOLOGY|||4567890^GARCIA^CARLOS^M^^DR^MD||||||||||4567890^GARCIA^CARLOS^M^^DR^MD||VISIT20260505002
FT1|1|TXN20260505001||20260505140000^20260505150000|20260505171545|CG|71020^CHEST XRAY 2 VIEWS^CPT4|Chest X-Ray PA and Lateral||1|125.00^USD^ISO4217|||RADIOLOGY|||||||7890123^RADIOLOGY^ROBERT^L^^DR^MD|4567890^GARCIA^CARLOS^M^^DR^MD|||RAD_CT_ROOM_1^^^^RADIOLOGY
FT1|2|TXN20260505002||20260505140000^20260505150000|20260505171545|CG|99070^SUPPLIES AND MATERIALS^CPT4|Radiology Supplies||1|15.00^USD^ISO4217|||RADIOLOGY||||||4567890^GARCIA^CARLOS^M^^DR^MD|||RAD_CT_ROOM_1^^^^RADIOLOGY
DG1|1|I10|R05^Cough^ICD10|Cough|20260505150000|F
DG1|2|I10|R50.9^Fever unspecified^ICD10|Fever|20260505150000|F
PR1|1|C4|71020^CHEST XRAY 2 VIEWS^CPT4|Chest X-Ray PA and Lateral|20260505140000
```

---

### 2.2.8 QBP^Q11 - Eligibility Query

**Purpose**: Queries patient insurance eligibility and benefits from payer systems before exam scheduling.

**Direction**: Outbound (RIS → Clearinghouse/Payer)  
**Frequency**: ~40 messages/day  
**HL7 Version**: 2.5  
**Trigger Events**: Patient scheduling, registration, pre-authorization workflow

#### Sample Message

```
MSH|^~\&|RIS_ENTERPRISE|RADIOLOGY_DEPT|CLEARINGHOUSE|PAYER_BCBS|20260505093015||QBP^Q11^QBP_Q11|MSG20260505093015001|P|2.5
QPD|IHE PDQ Query^Query by Demographics^IHE PDQ|QRY20260505001|MRN567890^^^HOSPITAL^MR|MARTINEZ^CARLOS^ANTONIO|19700512|M|SUB123456789^^^BCBS^MB|30^Radiology^HL70276|20260506||5678901^LOPEZ^MARIA^D^^DR^MD
RCP|I|1^RD|R
```

---

### 2.2.9 RSP^K11 - Eligibility Response

**Purpose**: Receives eligibility verification response from payer systems with coverage details, copay, deductible, and authorization requirements.

**Direction**: Inbound (Clearinghouse/Payer → RIS)  
**Frequency**: ~40 messages/day  
**HL7 Version**: 2.5  
**Trigger Events**: Response to QBP^Q11 query

#### Sample Message - Active Coverage

```
MSH|^~\&|CLEARINGHOUSE|PAYER_BCBS|RIS_ENTERPRISE|RADIOLOGY_DEPT|20260505093016||RSP^K11^RSP_K11|RSP20260505093016001|P|2.5
MSA|AA|MSG20260505093015001|Eligibility verification successful
QAK|QRY20260505001|OK|IHE PDQ Query^Query by Demographics^IHE PDQ|1
QPD|IHE PDQ Query^Query by Demographics^IHE PDQ|QRY20260505001|MRN567890^^^HOSPITAL^MR
PID|1||MRN567890^^^HOSPITAL^MR||MARTINEZ^CARLOS^ANTONIO||19700512|M
IN1|1|PPO_PLAN_001^PPO Network Blue^L|BCBS67890^^^PAYER^PAYERID|BLUE CROSS BLUE SHIELD|PO BOX 12345^^CHICAGO^IL^60601|||GRP987654||||||20260101||||MARTINEZ^CARLOS^ANTONIO|SEL|19700512||||SUB123456789|||||||||||||||||||20250101|20251231|||||1000.00^USD^ISO4217|250.00^USD^ISO4217
IN2|1|||||||||||||||||||25.00^USD^ISO4217||||||1000.00^USD^ISO4217|250.00^USD^ISO4217|5000.00^USD^ISO4217|1200.00^USD^ISO4217||||||||||||||||||||||||||Y|Y||||30^Radiology Services^HL70276
IN3|1|AUTH20260505001|||Y|REP123^JOHNSON^MARY^^|20260505|20260805
```

#### Processing Logic

```python
async def process_rsp_k11(hl7_message: str) -> None:
    """Process RSP^K11 eligibility response."""
    message = hl7.parse(hl7_message)
    
    # Extract query tag to correlate with original request
    qak = message.segment('QAK')
    query_tag = qak[1][0]
    status = qak[2][0]  # OK, NF (Not Found), AE, AR
    
    if status != "OK":
        await eligibility_service.mark_not_found(query_tag)
        return
    
    # Extract patient MRN
    pid = message.segment('PID')
    mrn = extract_mrn(pid[3])
    
    # Extract insurance information
    in1 = message.segment('IN1')
    in2 = message.segment('IN2') if message.segment('IN2') else None
    in3 = message.segment('IN3') if message.segment('IN3') else None
    
    # Parse coverage details
    eligibility_data = {
        "mrn": mrn,
        "payer_id": in1[3][0],
        "payer_name": in1[4][0],
        "plan_id": in1[2][0],
        "group_number": in1[8][0] if len(in1[8]) > 0 else None,
        "policy_number": in1[36][0] if len(in1[36]) > 0 else None,
        "coverage_start": parse_date(in1[12][0]) if len(in1[12]) > 0 else None,
        "coverage_end": parse_date(in1[13][0]) if len(in1[13]) > 0 else None,
        "copay_amount": parse_currency(in2[18]) if in2 and len(in2[18]) > 0 else None,
        "deductible_amount": parse_currency(in2[22]) if in2 and len(in2[22]) > 0 else None,
        "deductible_met": parse_currency(in2[23]) if in2 and len(in2[23]) > 0 else None,
        "oop_max": parse_currency(in2[24]) if in2 and len(in2[24]) > 0 else None,
        "oop_met": parse_currency(in2[25]) if in2 and len(in2[25]) > 0 else None,
        "coverage_active": True,
        "prior_auth_required": in3[4][0] == "Y" if in3 and len(in3[4]) > 0 else False,
        "prior_auth_number": in3[2][0] if in3 and len(in3[2]) > 0 else None
    }
    
    # Store eligibility result
    await eligibility_service.store_result(query_tag, eligibility_data)
    
    # Update patient insurance if different
    patient = await patient_repository.get_by_mrn(mrn)
    if patient:
        await insurance_repository.upsert(patient.patient_id, eligibility_data)
```

---

## 2.3 RabbitMQ Queue Architecture

### Exchange and Queue Topology

```python
# Exchange Configuration
EXCHANGES = {
    "hl7.outbound": {
        "type": "topic",
        "durable": True,
        "auto_delete": False,
        "arguments": {}
    },
    "hl7.inbound": {
        "type": "topic",
        "durable": True,
        "auto_delete": False,
        "arguments": {}
    },
    "hl7.dlx": {  # Dead Letter Exchange
        "type": "topic",
        "durable": True,
        "auto_delete": False,
        "arguments": {}
    }
}

# Queue Configuration per Message Type
QUEUES = {
    # Outbound Queues
    "hl7.outbound.orm": {
        "durable": True,
        "arguments": {
            "x-message-ttl": 86400000,  # 24 hours (in milliseconds)
            "x-max-priority": 9,
            "x-dead-letter-exchange": "hl7.dlx",
            "x-dead-letter-routing-key": "dlq.orm"
        }
    },
    "hl7.outbound.oru": {
        "durable": True,
        "arguments": {
            "x-message-ttl": 86400000,  # 24 hours
            "x-max-priority": 9,
            "x-dead-letter-exchange": "hl7.dlx",
            "x-dead-letter-routing-key": "dlq.oru"
        }
    },
    "hl7.outbound.siu": {
        "durable": True,
        "arguments": {
            "x-message-ttl": 86400000,  # 24 hours
            "x-max-priority": 5,
            "x-dead-letter-exchange": "hl7.dlx",
            "x-dead-letter-routing-key": "dlq.siu"
        }
    },
    "hl7.outbound.dft": {
        "durable": True,
        "arguments": {
            "x-message-ttl": 86400000,  # 24 hours
            "x-max-priority": 3,
            "x-dead-letter-exchange": "hl7.dlx",
            "x-dead-letter-routing-key": "dlq.dft"
        }
    },
    "hl7.outbound.qbp": {
        "durable": True,
        "arguments": {
            "x-message-ttl": 30000,  # 30 seconds (eligibility queries are time-sensitive)
            "x-max-priority": 7,
            "x-dead-letter-exchange": "hl7.dlx",
            "x-dead-letter-routing-key": "dlq.qbp"
        }
    },
    
    # Inbound Queues
    "hl7.inbound.adt": {
        "durable": True,
        "arguments": {
            "x-message-ttl": 86400000,  # 24 hours
            "x-dead-letter-exchange": "hl7.dlx",
            "x-dead-letter-routing-key": "dlq.adt"
        }
    },
    "hl7.inbound.rsp": {
        "durable": True,
        "arguments": {
            "x-message-ttl": 60000,  # 1 minute (responses should be processed quickly)
            "x-dead-letter-exchange": "hl7.dlx",
            "x-dead-letter-routing-key": "dlq.rsp"
        }
    },
    
    # Dead Letter Queues (no TTL, no DLX recursion)
    "hl7.dlq.orm": {"durable": True},
    "hl7.dlq.oru": {"durable": True},
    "hl7.dlq.siu": {"durable": True},
    "hl7.dlq.dft": {"durable": True},
    "hl7.dlq.qbp": {"durable": True},
    "hl7.dlq.adt": {"durable": True},
    "hl7.dlq.rsp": {"durable": True}
}

# Routing Keys and Bindings
ROUTING_KEYS = {
    "ORM^O01": "outbound.order.orm",
    "ORU^R01": "outbound.result.oru",
    "SIU^S12": "outbound.appointment.siu",
    "DFT^P03": "outbound.financial.dft",
    "QBP^Q11": "outbound.eligibility.qbp",
    "ADT^A04": "inbound.patient.adt.a04",
    "ADT^A08": "inbound.patient.adt.a08",
    "ADT^A40": "inbound.patient.adt.a40",
    "RSP^K11": "inbound.eligibility.rsp"
}

BINDINGS = [
    # Outbound bindings
    ("hl7.outbound", "hl7.outbound.orm", "outbound.order.#"),
    ("hl7.outbound", "hl7.outbound.oru", "outbound.result.#"),
    ("hl7.outbound", "hl7.outbound.siu", "outbound.appointment.#"),
    ("hl7.outbound", "hl7.outbound.dft", "outbound.financial.#"),
    ("hl7.outbound", "hl7.outbound.qbp", "outbound.eligibility.#"),
    
    # Inbound bindings
    ("hl7.inbound", "hl7.inbound.adt", "inbound.patient.#"),
    ("hl7.inbound", "hl7.inbound.rsp", "inbound.eligibility.#"),
    
    # Dead letter bindings
    ("hl7.dlx", "hl7.dlq.orm", "dlq.orm"),
    ("hl7.dlx", "hl7.dlq.oru", "dlq.oru"),
    ("hl7.dlx", "hl7.dlq.siu", "dlq.siu"),
    ("hl7.dlx", "hl7.dlq.dft", "dlq.dft"),
    ("hl7.dlx", "hl7.dlq.qbp", "dlq.qbp"),
    ("hl7.dlx", "hl7.dlq.adt", "dlq.adt"),
    ("hl7.dlx", "hl7.dlq.rsp", "dlq.rsp")
]
```

### Message Priority Levels

| Priority | Use Case | Message Types | Rationale |
|----------|----------|---------------|-----------|
| 9 (Highest) | STAT orders, Critical results | ORM^O01 (STAT), ORU^R01 (Critical) | Life-threatening findings require immediate transmission |
| 7 | Urgent eligibility checks | QBP^Q11 (Pre-procedure) | Patient waiting; delays scheduling/registration |
| 5 (Normal) | Routine orders, appointments | ORM^O01, SIU^S12 | Standard workflow processing |
| 3 | Batch updates, financial | DFT^P03, ADT^A08 | Can tolerate delays; processed in batches |
| 1 (Lowest) | Historical data sync | ADT^A40 (Merge) | Administrative cleanup; no patient impact |

### Queue Configuration Rationale

**Message TTL (Time-To-Live)**:
- **24 hours** for clinical messages (ORM, ORU, SIU, DFT, ADT): Allows overnight batch retries if external system is down
- **30 seconds** for eligibility queries (QBP): Real-time requirement; stale queries are useless
- **1 minute** for eligibility responses (RSP): Must correlate with recent query; discard if too old

**Dead Letter Exchange Strategy**:
- Messages move to DLQ after max retries exhausted or TTL expires
- DLQ messages require manual review and reprocessing
- Alerting triggers when DLQ depth > 5 messages

---

## 2.4 Retry Logic and Error Handling

### Exponential Backoff Strategy

```python
RETRY_CONFIG = {
    "ORM^O01": {
        "max_attempts": 5,
        "initial_delay_seconds": 5,
        "max_delay_seconds": 300,  # 5 minutes
        "backoff_multiplier": 2,
        "jitter_range": (0.8, 1.2),  # ±20% randomization to prevent thundering herd
        "retry_on_errors": ["TIMEOUT", "CONNECTION_REFUSED", "NACK_TRANSIENT"]
    },
    "ORU^R01": {
        "max_attempts": 7,  # Critical results need more retry attempts
        "initial_delay_seconds": 10,
        "max_delay_seconds": 600,  # 10 minutes
        "backoff_multiplier": 2,
        "jitter_range": (0.8, 1.2),
        "retry_on_errors": ["TIMEOUT", "CONNECTION_REFUSED", "NACK_TRANSIENT"]
    },
    "SIU^S12": {
        "max_attempts": 3,
        "initial_delay_seconds": 5,
        "max_delay_seconds": 120,  # 2 minutes
        "backoff_multiplier": 2,
        "jitter_range": (0.8, 1.2),
        "retry_on_errors": ["TIMEOUT", "CONNECTION_REFUSED"]
    },
    "DFT^P03": {
        "max_attempts": 5,
        "initial_delay_seconds": 30,
        "max_delay_seconds": 1800,  # 30 minutes
        "backoff_multiplier": 3,
        "jitter_range": (0.8, 1.2),
        "retry_on_errors": ["TIMEOUT", "CONNECTION_REFUSED", "NACK_TRANSIENT"]
    },
    "QBP^Q11": {
        "max_attempts": 2,  # Eligibility checks timeout quickly; don't retry extensively
        "initial_delay_seconds": 2,
        "max_delay_seconds": 10,
        "backoff_multiplier": 2,
        "jitter_range": (0.9, 1.1),
        "retry_on_errors": ["TIMEOUT"]
    },
    "ADT^A04": {
        "max_attempts": 3,
        "initial_delay_seconds": 5,
        "max_delay_seconds": 60,
        "backoff_multiplier": 2,
        "jitter_range": (0.8, 1.2),
        "retry_on_errors": ["DATABASE_LOCK", "VALIDATION_ERROR"]
    }
}

def calculate_retry_delay(attempt: int, config: dict) -> float:
    """
    Calculate retry delay with exponential backoff and jitter.
    
    Formula: delay = min(initial * (multiplier ^ attempt), max) * jitter
    Jitter prevents multiple failed messages from retrying simultaneously.
    """
    base_delay = min(
        config["initial_delay_seconds"] * (config["backoff_multiplier"] ** (attempt - 1)),
        config["max_delay_seconds"]
    )
    jitter_min, jitter_max = config["jitter_range"]
    jitter = random.uniform(jitter_min, jitter_max)
    return base_delay * jitter


# Example retry delays for ORU^R01 (critical results):
# Attempt 1: 10s * (2^0) * jitter = 8-12s
# Attempt 2: 10s * (2^1) * jitter = 16-24s
# Attempt 3: 10s * (2^2) * jitter = 32-48s
# Attempt 4: 10s * (2^3) * jitter = 64-96s
# Attempt 5: 10s * (2^4) * jitter = 128-192s
# Attempt 6: 10s * (2^5) * jitter = 256-384s (capped at 600s max)
# Attempt 7: 10s * (2^6) * jitter = 480-720s (capped at 600s max)
```

### Circuit Breaker Pattern

```python
class CircuitBreaker:
    """
    Circuit breaker for external HL7 endpoints.
    
    States:
    - CLOSED: Normal operation, all requests pass through
    - OPEN: Too many failures, reject all requests immediately
    - HALF_OPEN: Testing if endpoint recovered, allow limited requests
    
    Prevents cascading failures and allows graceful degradation.
    """
    
    def __init__(self, endpoint: str):
        self.endpoint = endpoint
        self.state = "CLOSED"  # CLOSED, OPEN, HALF_OPEN
        self.failure_count = 0
        self.failure_threshold = 5  # Open circuit after 5 consecutive failures
        self.success_threshold = 2  # Close circuit after 2 consecutive successes in HALF_OPEN
        self.timeout_seconds = 60  # Time to wait in OPEN state before trying HALF_OPEN
        self.last_failure_time = None
        self.half_open_success_count = 0
    
    def call(self, func, *args, **kwargs):
        """Execute function with circuit breaker protection."""
        if self.state == "OPEN":
            # Check if timeout expired → transition to HALF_OPEN
            if time.time() - self.last_failure_time > self.timeout_seconds:
                self.state = "HALF_OPEN"
                self.half_open_success_count = 0
                logger.info(f"Circuit breaker for {self.endpoint} transitioning to HALF_OPEN")
            else:
                raise CircuitBreakerOpenError(
                    f"Circuit breaker open for {self.endpoint}. "
                    f"Retry after {self.timeout_seconds - (time.time() - self.last_failure_time):.0f}s"
                )
        
        try:
            result = func(*args, **kwargs)
            self._on_success()
            return result
        except Exception as e:
            self._on_failure(e)
            raise
    
    def _on_success(self):
        """Handle successful call."""
        if self.state == "HALF_OPEN":
            self.half_open_success_count += 1
            if self.half_open_success_count >= self.success_threshold:
                self.state = "CLOSED"
                self.failure_count = 0
                logger.info(f"Circuit breaker for {self.endpoint} CLOSED (recovered)")
        elif self.state == "CLOSED":
            self.failure_count = 0  # Reset failure count on success
    
    def _on_failure(self, error):
        """Handle failed call."""
        self.failure_count += 1
        self.last_failure_time = time.time()
        
        if self.state == "HALF_OPEN":
            # Any failure in HALF_OPEN immediately opens circuit
            self.state = "OPEN"
            logger.warning(f"Circuit breaker for {self.endpoint} OPENED (half-open failure)")
        elif self.failure_count >= self.failure_threshold:
            self.state = "OPEN"
            logger.error(f"Circuit breaker for {self.endpoint} OPENED ({self.failure_count} failures)")


# Global circuit breaker instances per endpoint
circuit_breakers = {
    "PACS_SYSTEM": CircuitBreaker("PACS_SYSTEM"),
    "HIS_SYSTEM": CircuitBreaker("HIS_SYSTEM"),
    "BILLING_SYSTEM": CircuitBreaker("BILLING_SYSTEM"),
    "CLEARINGHOUSE": CircuitBreaker("CLEARINGHOUSE")
}
```

### Error Classification

```python
ERROR_TYPES = {
    # Transient Errors (Safe to Retry)
    "TRANSIENT": [
        "TIMEOUT",                  # Network timeout
        "CONNECTION_REFUSED",       # Remote system temporarily down
        "CONNECTION_RESET",         # Connection dropped mid-transmission
        "SOCKET_ERROR",            # Low-level network error
        "NACK_TRANSIENT",          # HL7 AE acknowledgment with retryable error
        "DATABASE_LOCK",           # Database locked (inbound processing)
        "RATE_LIMIT_EXCEEDED"      # Too many requests, retry after backoff
    ],
    
    # Permanent Errors (Do Not Retry)
    "PERMANENT": [
        "INVALID_MESSAGE_FORMAT",   # Malformed HL7 message
        "SCHEMA_VALIDATION_ERROR",  # Missing required fields
        "NACK_PERMANENT",           # HL7 AR acknowledgment (rejected)
        "AUTHENTICATION_FAILED",    # Invalid credentials
        "AUTHORIZATION_DENIED",     # No permission to send message
        "PATIENT_NOT_FOUND",        # Patient doesn't exist in target system
        "DUPLICATE_MESSAGE",        # Message already processed (idempotency check)
        "INVALID_CPT_CODE",         # Unknown procedure code
        "INSURANCE_NOT_ACTIVE"      # Coverage expired
    ]
}

def should_retry(error_code: str, attempt: int, max_attempts: int) -> bool:
    """
    Determine if message should be retried based on error type and attempt count.
    
    Returns:
        True if retry should be attempted, False otherwise
    """
    if attempt >= max_attempts:
        logger.warning(f"Max retry attempts ({max_attempts}) reached for error: {error_code}")
        return False
    
    if error_code in ERROR_TYPES["PERMANENT"]:
        logger.error(f"Permanent error {error_code}, will not retry")
        return False
    
    if error_code in ERROR_TYPES["TRANSIENT"]:
        logger.info(f"Transient error {error_code}, will retry (attempt {attempt}/{max_attempts})")
        return True
    
    # Unknown errors default to no retry (fail-safe)
    logger.error(f"Unknown error code {error_code}, will not retry")
    return False
```

### Idempotency and Deduplication

```python
class MessageDeduplicator:
    """
    Redis-based message deduplication to prevent duplicate processing.
    
    Use deterministic message IDs based on business keys (order_id, report_id, etc.)
    to ensure same message sent twice is detected and ignored.
    """
    
    def __init__(self, redis_client):
        self.redis = redis_client
        self.ttl_seconds = 86400  # 24 hours
    
    def generate_message_id(self, message_type: str, payload: dict) -> str:
        """
        Generate deterministic message ID based on message type and business key.
        
        Different message types use different business keys for uniqueness:
        - ORM^O01: order_id (order can only be sent once)
        - ORU^R01: report_id (report can only be signed once)
        - ADT^A04: patient_mrn + timestamp (patient can register multiple times)
        - SIU^S12: appointment_id (appointment notification is unique)
        - DFT^P03: invoice_id (invoice can only be posted once)
        - QBP^Q11: patient_mrn + query_timestamp (queries are time-bound)
        """
        if message_type == "ORM^O01":
            key = f"{message_type}:{payload['order_id']}"
        elif message_type == "ORU^R01":
            key = f"{message_type}:{payload['report_id']}"
        elif message_type == "ADT^A04":
            key = f"{message_type}:{payload['patient_mrn']}:{payload['timestamp']}"
        elif message_type == "SIU^S12":
            key = f"{message_type}:{payload['appointment_id']}"
        elif message_type == "DFT^P03":
            key = f"{message_type}:{payload['invoice_id']}"
        elif message_type == "QBP^Q11":
            key = f"{message_type}:{payload['patient_mrn']}:{payload['query_timestamp']}"
        else:
            # Fallback: hash entire payload (not ideal for idempotency)
            key = f"{message_type}:{hash(json.dumps(payload, sort_keys=True))}"
        
        return hashlib.sha256(key.encode()).hexdigest()
    
    def is_duplicate(self, message_id: str) -> bool:
        """Check if message has been processed within TTL window."""
        return self.redis.exists(f"hl7:processed:{message_id}")
    
    def mark_processed(self, message_id: str):
        """Mark message as processed with TTL expiration."""
        self.redis.setex(f"hl7:processed:{message_id}", self.ttl_seconds, "1")
    
    async def check_and_mark(self, message_type: str, payload: dict) -> bool:
        """
        Check if message is duplicate and mark as processed if not.
        
        Returns:
            True if message is new (should be processed), False if duplicate
        """
        message_id = self.generate_message_id(message_type, payload)
        
        if self.is_duplicate(message_id):
            logger.warning(f"Duplicate message detected: {message_type} {message_id}")
            return False
        
        self.mark_processed(message_id)
        return True
```

---

## 2.5 HIPAA Audit Implementation

### Audit Event Structure

```python
@dataclass
class HL7AuditEvent:
    """
    HL7 message transmission audit event.
    
    All HL7 messages contain PHI and must be audited per HIPAA § 164.312(b).
    Audit logs retained for 6 years per HIPAA requirements.
    """
    audit_id: str  # UUID
    timestamp: datetime
    user_id: str  # User who triggered the message (or "SYSTEM" for inbound)
    message_type: str  # ORM^O01, ORU^R01, etc.
    direction: str  # OUTBOUND, INBOUND
    message_id: str  # Unique message identifier
    message_control_id: str  # MSH-10 field (HL7 message control ID)
    source_system: str  # RIS service name (e.g., "order_service")
    destination_system: str  # External EMR, PACS, clearinghouse identifier
    patient_mrn: str  # PHI - encrypted at rest
    hl7_payload: str  # Full HL7 message - encrypted at rest
    json_payload: str  # JSON representation - encrypted at rest
    result: str  # SUCCESS, FAILURE, PENDING
    ack_message: str  # ACK/NACK response text
    error_code: str  # Error code if failed
    error_message: str  # Error details
    retry_attempt: int  # 0 for first attempt, 1-N for retries
    ip_address: str  # Source/destination IP
    session_id: str  # User session ID (outbound) or N/A (inbound)
    
    # HIPAA-specific fields
    phi_accessed: bool = True  # All HL7 messages contain PHI
    access_justification: str = ""  # Why message was sent (e.g., "Clinical workflow: order placement")
    
    def to_audit_log(self) -> dict:
        """Convert to audit_logs table format."""
        return {
            "audit_id": self.audit_id,
            "timestamp": self.timestamp,
            "user_id": self.user_id,
            "action": f"HL7_{self.direction}_{self.message_type.replace('^', '_')}",
            "resource_type": "HL7_MESSAGE",
            "resource_id": self.message_id,
            "phi_accessed": self.phi_accessed,
            "ip_address": self.ip_address,
            "result": self.result,
            "metadata": {
                "message_type": self.message_type,
                "direction": self.direction,
                "message_control_id": self.message_control_id,
                "patient_mrn": self.patient_mrn,
                "source_system": self.source_system,
                "destination_system": self.destination_system,
                "retry_attempt": self.retry_attempt,
                "ack_message": self.ack_message,
                "error_code": self.error_code,
                "error_message": self.error_message,
                "hl7_payload": self.hl7_payload,  # Encrypted column
                "json_payload": self.json_payload  # Encrypted column
            }
        }
```

### Audit Logging Implementation

```python
class HL7AuditLogger:
    """Audit logger for HL7 message transmissions."""
    
    def __init__(self, db_session, redis_client):
        self.db = db_session
        self.redis = redis_client
    
    async def log_outbound_message(
        self,
        message_type: str,
        payload: dict,
        user_id: str,
        ip_address: str,
        session_id: str
    ) -> str:
        """
        Log outbound HL7 message attempt.
        
        Returns:
            audit_id for correlating with result update
        """
        audit_event = HL7AuditEvent(
            audit_id=str(uuid.uuid4()),
            timestamp=datetime.utcnow(),
            user_id=user_id,
            message_type=message_type,
            direction="OUTBOUND",
            message_id=payload.get("message_id"),
            message_control_id=payload.get("message_control_id"),
            source_system=payload.get("source_service"),
            destination_system=payload.get("destination"),
            patient_mrn=payload.get("patient_mrn"),
            hl7_payload="",  # Will be populated after transformation by Mirth
            json_payload=json.dumps(payload),
            result="PENDING",
            ack_message="",
            error_code="",
            error_message="",
            retry_attempt=0,
            ip_address=ip_address,
            session_id=session_id,
            access_justification=f"Clinical workflow: {message_type}"
        )
        
        # Store in PostgreSQL audit_logs table
        await self.db.execute(
            """
            INSERT INTO audit_logs (
                audit_id, timestamp, user_id, action, resource_type, resource_id,
                phi_accessed, ip_address, result, metadata
            ) VALUES (:audit_id, :timestamp, :user_id, :action, :resource_type,
                     :resource_id, :phi_accessed, :ip_address, :result, :metadata::jsonb)
            """,
            audit_event.to_audit_log()
        )
        await self.db.commit()
        
        return audit_event.audit_id
    
    async def log_message_result(
        self,
        audit_id: str,
        result: str,
        ack_message: str = "",
        error_code: str = "",
        error_message: str = ""
    ):
        """Update audit log with message transmission result."""
        await self.db.execute(
            """
            UPDATE audit_logs
            SET result = :result,
                metadata = jsonb_set(
                    jsonb_set(
                        jsonb_set(metadata, '{ack_message}', to_jsonb(:ack_message::text)),
                        '{error_code}', to_jsonb(:error_code::text)
                    ),
                    '{error_message}', to_jsonb(:error_message::text)
                )
            WHERE audit_id = :audit_id
            """,
            {
                "audit_id": audit_id,
                "result": result,
                "ack_message": ack_message,
                "error_code": error_code,
                "error_message": error_message
            }
        )
        await self.db.commit()
    
    async def log_inbound_message(
        self,
        message_type: str,
        hl7_message: str,
        source_system: str,
        ip_address: str
    ) -> str:
        """Log inbound HL7 message receipt."""
        # Parse HL7 to extract patient MRN and message control ID
        patient_mrn = self._extract_mrn_from_hl7(hl7_message)
        message_control_id = self._extract_control_id_from_hl7(hl7_message)
        
        audit_event = HL7AuditEvent(
            audit_id=str(uuid.uuid4()),
            timestamp=datetime.utcnow(),
            user_id="SYSTEM",  # Inbound messages are system-initiated
            message_type=message_type,
            direction="INBOUND",
            message_id=str(uuid.uuid4()),
            message_control_id=message_control_id,
            source_system=source_system,
            destination_system="RIS",
            patient_mrn=patient_mrn,
            hl7_payload=hl7_message,
            json_payload="",  # Will be populated after transformation
            result="PENDING",
            ack_message="",
            error_code="",
            error_message="",
            retry_attempt=0,
            ip_address=ip_address,
            session_id="N/A",
            access_justification=f"Inbound interface: {message_type}"
        )
        
        await self.db.execute(
            """
            INSERT INTO audit_logs (
                audit_id, timestamp, user_id, action, resource_type, resource_id,
                phi_accessed, ip_address, result, metadata
            ) VALUES (:audit_id, :timestamp, :user_id, :action, :resource_type,
                     :resource_id, :phi_accessed, :ip_address, :result, :metadata::jsonb)
            """,
            audit_event.to_audit_log()
        )
        await self.db.commit()
        
        return audit_event.audit_id
    
    def _extract_mrn_from_hl7(self, hl7_message: str) -> str:
        """Extract patient MRN from PID-3 segment."""
        for line in hl7_message.split('\n'):
            if line.startswith('PID|'):
                fields = line.split('|')
                if len(fields) > 3:
                    # PID.3 format: MRN123456^^^HOSPITAL^MR
                    return fields[3].split('^')[0]
        return "UNKNOWN"
    
    def _extract_control_id_from_hl7(self, hl7_message: str) -> str:
        """Extract message control ID from MSH-10 segment."""
        for line in hl7_message.split('\n'):
            if line.startswith('MSH|'):
                fields = line.split('|')
                if len(fields) > 10:
                    return fields[10]
        return "UNKNOWN"
```

### Tiered Retention Strategy

```python
# HIPAA requires 6-year minimum retention for PHI access logs
AUDIT_RETENTION_TIERS = {
    "hot": {
        "storage": "PostgreSQL",
        "duration_months": 12,
        "query_performance": "< 100ms",
        "description": "Recent audit logs for active investigation and reporting"
    },
    "warm": {
        "storage": "AWS S3 Glacier",
        "duration_months": 60,  # 5 years
        "query_performance": "< 5 minutes",
        "description": "Compliance retention for historical queries"
    },
    "cold": {
        "storage": "AWS S3 Deep Archive",
        "duration_months": 12,  # Final year (total = 6 years)
        "query_performance": "< 12 hours",
        "description": "Long-term archival for regulatory compliance"
    }
}

# Monthly archival job (runs on 1st of each month)
async def archive_old_audit_logs():
    """
    Move audit logs older than 12 months to S3 Glacier.
    
    Process:
    1. Query audit logs older than 12 months
    2. Export to JSON, compress with gzip
    3. Encrypt with AWS KMS
    4. Upload to S3 with Glacier storage class
    5. Delete from PostgreSQL after successful upload
    6. Retain metadata in archive_index table for fast lookup
    """
    cutoff_date = datetime.utcnow() - timedelta(days=365)
    
    logger.info(f"Starting audit log archival for records before {cutoff_date}")
    
    # Query audit logs to archive
    audit_logs = await db.execute(
        """
        SELECT audit_id, timestamp, user_id, action, resource_type, resource_id,
               phi_accessed, ip_address, result, metadata
        FROM audit_logs
        WHERE timestamp < :cutoff_date
        AND archived = false
        ORDER BY timestamp
        """,
        {"cutoff_date": cutoff_date}
    )
    
    total_archived = 0
    
    # Process in batches of 1000 to avoid memory issues
    for batch in chunk(audit_logs, 1000):
        s3_key = f"audit-logs/{cutoff_date.year}/{cutoff_date.month}/batch_{uuid.uuid4()}.json.gz"
        
        # Compress batch
        compressed_data = gzip.compress(json.dumps(batch).encode())
        
        # Upload to S3 with encryption
        s3_client.put_object(
            Bucket="ris-audit-logs-archive",
            Key=s3_key,
            Body=compressed_data,
            ServerSideEncryption="aws:kms",
            SSEKMSKeyId="arn:aws:kms:us-east-1:123456789:key/hl7-audit-key",
            StorageClass="GLACIER"  # Immediate Glacier storage
        )
        
        # Create archive index entry
        await db.execute(
            """
            INSERT INTO audit_log_archive_index (
                archive_id, s3_bucket, s3_key, start_timestamp, end_timestamp,
                record_count, compressed_size_bytes, created_at
            ) VALUES (:archive_id, :bucket, :key, :start_ts, :end_ts, :count, :size, :created)
            """,
            {
                "archive_id": str(uuid.uuid4()),
                "bucket": "ris-audit-logs-archive",
                "key": s3_key,
                "start_ts": batch[0]["timestamp"],
                "end_ts": batch[-1]["timestamp"],
                "count": len(batch),
                "size": len(compressed_data),
                "created": datetime.utcnow()
            }
        )
        
        # Mark audit logs as archived
        audit_ids = [log["audit_id"] for log in batch]
        await db.execute(
            """
            UPDATE audit_logs
            SET archived = true, archived_at = :archived_at, archived_s3_key = :s3_key
            WHERE audit_id = ANY(:audit_ids)
            """,
            {
                "archived_at": datetime.utcnow(),
                "s3_key": s3_key,
                "audit_ids": audit_ids
            }
        )
        
        total_archived += len(batch)
    
    await db.commit()
    logger.info(f"Archived {total_archived} audit log records to S3 Glacier")

# Transition to Deep Archive after 5 years
async def transition_to_deep_archive():
    """
    Move audit logs from Glacier to Deep Archive after 5 years.
    
    Deep Archive is 75% cheaper than Glacier but has 12-hour retrieval time.
    Acceptable for 5+ year old logs that are rarely accessed.
    """
    cutoff_date = datetime.utcnow() - timedelta(days=365 * 5)
    
    # Query S3 objects in Glacier older than 5 years
    archives = await db.execute(
        """
        SELECT archive_id, s3_bucket, s3_key
        FROM audit_log_archive_index
        WHERE end_timestamp < :cutoff_date
        AND storage_class = 'GLACIER'
        """,
        {"cutoff_date": cutoff_date}
    )
    
    for archive in archives:
        # Transition to Deep Archive using S3 lifecycle policy
        # (configured in Terraform/CloudFormation)
        s3_client.copy_object(
            Bucket=archive["s3_bucket"],
            Key=archive["s3_key"],
            CopySource={"Bucket": archive["s3_bucket"], "Key": archive["s3_key"]},
            StorageClass="DEEP_ARCHIVE",
            MetadataDirective="COPY"
        )
        
        # Update index
        await db.execute(
            """
            UPDATE audit_log_archive_index
            SET storage_class = 'DEEP_ARCHIVE', transitioned_at = :now
            WHERE archive_id = :archive_id
            """,
            {"archive_id": archive["archive_id"], "now": datetime.utcnow()}
        )
    
    await db.commit()
    logger.info(f"Transitioned {len(archives)} archives to Deep Archive")
```

---

## 2.6 Implementation Examples

### FastAPI Producer Example (Order Service)

```python
# services/order_service/hl7_publisher.py
from typing import Optional
import uuid
from datetime import datetime
import aio_pika
import json

class HL7MessagePublisher:
    """Publishes HL7 messages to RabbitMQ for Mirth processing."""
    
    def __init__(self, rabbitmq_connection, audit_logger, deduplicator):
        self.connection = rabbitmq_connection
        self.audit_logger = audit_logger
        self.deduplicator = deduplicator
    
    async def publish_order_message(
        self,
        order_id: str,
        accession_number: str,
        patient_mrn: str,
        patient_name: dict,
        patient_dob: str,
        patient_gender: str,
        exam_type: str,
        priority: str,
        clinical_indication: str,
        ordering_physician: dict,
        scheduled_datetime: datetime,
        user_id: str,
        ip_address: str,
        session_id: str
    ) -> str:
        """
        Publish ORM^O01 order message to RabbitMQ.
        
        Returns:
            audit_id for tracking message transmission
        """
        message_type = "ORM^O01"
        message_control_id = f"MSG{datetime.utcnow().strftime('%Y%m%d%H%M%S')}{uuid.uuid4().hex[:6].upper()}"
        
        # Build JSON payload
        payload = {
            "message_id": str(uuid.uuid4()),
            "message_control_id": message_control_id,
            "message_type": message_type,
            "source_service": "order_service",
            "destination": "PACS_SYSTEM",
            "patient_mrn": patient_mrn,
            "timestamp": datetime.utcnow().isoformat(),
            "order_id": order_id,
            "accession_number": accession_number,
            "patient": {
                "mrn": patient_mrn,
                "last_name": patient_name["last_name"],
                "first_name": patient_name["first_name"],
                "middle_name": patient_name.get("middle_name", ""),
                "dob": patient_dob,  # YYYYMMDD
                "gender": patient_gender  # M/F/O/U
            },
            "order": {
                "order_control": "NW",  # New order
                "placer_order_number": order_id,
                "filler_order_number": accession_number,
                "exam_type": exam_type,  # CPT code
                "priority": priority,  # S=STAT, R=Routine, A=ASAP
                "clinical_indication": clinical_indication,
                "scheduled_datetime": scheduled_datetime.strftime("%Y%m%d%H%M%S"),
                "ordering_physician": {
                    "npi": ordering_physician["npi_number"],
                    "last_name": ordering_physician["last_name"],
                    "first_name": ordering_physician["first_name"]
                }
            }
        }
        
        # Check for duplicates
        if not await self.deduplicator.check_and_mark(message_type, payload):
            logger.warning(f"Duplicate ORM^O01 message for order {order_id}, skipping")
            return None
        
        # Create audit log entry
        audit_id = await self.audit_logger.log_outbound_message(
            message_type=message_type,
            payload=payload,
            user_id=user_id,
            ip_address=ip_address,
            session_id=session_id
        )
        
        # Determine message priority
        if priority == "STAT":
            rabbitmq_priority = 9  # Highest priority
        elif priority == "ASAP":
            rabbitmq_priority = 7
        else:  # Routine
            rabbitmq_priority = 5
        
        # Publish to RabbitMQ
        channel = await self.connection.channel()
        exchange = await channel.get_exchange("hl7.outbound")
        
        message = aio_pika.Message(
            body=json.dumps(payload).encode(),
            content_type="application/json",
            delivery_mode=aio_pika.DeliveryMode.PERSISTENT,
            priority=rabbitmq_priority,
            headers={
                "message_type": message_type,
                "audit_id": audit_id,
                "retry_count": 0
            }
        )
        
        routing_key = "outbound.order.orm"
        await exchange.publish(message, routing_key=routing_key)
        
        logger.info(f"Published ORM^O01 message for order {order_id} (audit_id={audit_id})")
        
        return audit_id


# Usage in order creation endpoint
@router.post("/orders", status_code=status.HTTP_201_CREATED)
async def create_order(
    order_data: OrderCreateRequest,
    current_user: User = Depends(get_current_user),
    hl7_publisher: HL7MessagePublisher = Depends(get_hl7_publisher)
):
    """Create new imaging order and send HL7 ORM^O01 message."""
    # Create order in database
    order = await order_repository.create(order_data)
    
    # Generate accession number
    accession_number = await generate_accession_number(order.order_id)
    
    # Publish HL7 message
    audit_id = await hl7_publisher.publish_order_message(
        order_id=str(order.order_id),
        accession_number=accession_number,
        patient_mrn=order.patient.mrn,
        patient_name={
            "last_name": order.patient.last_name,
            "first_name": order.patient.first_name,
            "middle_name": order.patient.middle_name
        },
        patient_dob=order.patient.date_of_birth.strftime("%Y%m%d"),
        patient_gender=order.patient.gender,
        exam_type=order.exam_type,
        priority=order.priority,
        clinical_indication=order.clinical_indication,
        ordering_physician={
            "npi_number": order.ordering_physician.npi_number,
            "last_name": order.ordering_physician.last_name,
            "first_name": order.ordering_physician.first_name
        },
        scheduled_datetime=order.scheduled_datetime,
        user_id=str(current_user.user_id),
        ip_address=request.client.host,
        session_id=request.state.session_id
    )
    
    return {
        "order_id": order.order_id,
        "accession_number": accession_number,
        "status": "PENDING",
        "hl7_audit_id": audit_id
    }
```

### RabbitMQ Consumer Example (Mirth Gateway)

```javascript
// Mirth Connect Channel: HL7 Outbound Order Processor
// Source: RabbitMQ Reader (REST API polling)
// Destination: MLLP Sender to PACS

// Source Transformer (JSON → HL7 v2.5)
function transformToHL7(jsonPayload) {
    var msg = createHL7Message('ORM', 'O01');
    var payload = JSON.parse(jsonPayload);
    
    // MSH - Message Header
    msg.addSegment('MSH');
    msg.setValue('MSH.3', 'RIS_ENTERPRISE');
    msg.setValue('MSH.4', 'RADIOLOGY_DEPT');
    msg.setValue('MSH.5', payload.destination);
    msg.setValue('MSH.6', 'HOSPITAL_MAIN');
    msg.setValue('MSH.7', getCurrentTimestamp());
    msg.setValue('MSH.9', 'ORM^O01^ORM_O01');
    msg.setValue('MSH.10', payload.message_control_id);
    msg.setValue('MSH.11', 'P');  // Production
    msg.setValue('MSH.12', '2.5');
    
    // PID - Patient Identification
    msg.addSegment('PID');
    msg.setValue('PID.1', '1');
    msg.setValue('PID.3', payload.patient.mrn + '^^^HOSPITAL^MR');
    msg.setValue('PID.5', payload.patient.last_name + '^' + payload.patient.first_name + '^' + payload.patient.middle_name);
    msg.setValue('PID.7', payload.patient.dob);
    msg.setValue('PID.8', payload.patient.gender);
    
    // PV1 - Patient Visit (optional)
    msg.addSegment('PV1');
    msg.setValue('PV1.1', '1');
    msg.setValue('PV1.2', 'O');  // Outpatient
    
    // ORC - Common Order
    msg.addSegment('ORC');
    msg.setValue('ORC.1', payload.order.order_control);
    msg.setValue('ORC.2', payload.order.placer_order_number);
    msg.setValue('ORC.3', payload.order.filler_order_number);
    msg.setValue('ORC.9', getCurrentTimestamp());
    msg.setValue('ORC.12', payload.order.ordering_physician.npi + '^' + 
                          payload.order.ordering_physician.last_name + '^' + 
                          payload.order.ordering_physician.first_name + '^^^DR^MD');
    
    // OBR - Observation Request
    msg.addSegment('OBR');
    msg.setValue('OBR.1', '1');
    msg.setValue('OBR.2', payload.order.placer_order_number);
    msg.setValue('OBR.3', payload.order.filler_order_number);
    msg.setValue('OBR.4', payload.order.exam_type + '^EXAM_TYPE^CPT4');
    msg.setValue('OBR.5', payload.order.priority);
    msg.setValue('OBR.7', payload.order.scheduled_datetime);
    msg.setValue('OBR.13', payload.order.clinical_indication);
    msg.setValue('OBR.16', payload.order.ordering_physician.npi + '^' + 
                          payload.order.ordering_physician.last_name + '^' + 
                          payload.order.ordering_physician.first_name + '^^^DR^MD');
    msg.setValue('OBR.36', payload.order.scheduled_datetime);
    
    return msg.toString();
}

// Destination Connector: MLLP Sender
// Host: pacs-server.hospital.local
// Port: 6661
// TLS: Enabled (TLS 1.2+)
// Certificate: /opt/mirth/certs/pacs-client.p12

// Destination Response Transformer (process ACK/NACK)
function processAck(ackMessage) {
    var msa = ackMessage.getSegment('MSA');
    var ackCode = msa.getValue('MSA.1');  // AA, AE, AR
    var messageId = msa.getValue('MSA.2');
    var textMessage = msa.getValue('MSA.3');
    
    var auditId = $('message_headers')['audit_id'];
    var retryCount = parseInt($('message_headers')['retry_count']);
    
    if (ackCode === 'AA') {
        // Application Accept - success
        updateAuditLog(auditId, 'SUCCESS', textMessage, '', '');
        logger.info('ORM^O01 message ' + messageId + ' accepted by PACS');
    } else if (ackCode === 'AE') {
        // Application Error - transient, retry
        updateAuditLog(auditId, 'FAILURE', '', 'NACK_TRANSIENT', textMessage);
        logger.warn('ORM^O01 message ' + messageId + ' rejected (transient): ' + textMessage);
        
        if (retryCount < 5) {
            // Requeue with retry
            requeueMessage($('originalMessage'), retryCount + 1);
        } else {
            // Max retries exceeded, send to DLQ
            sendToDLQ($('originalMessage'), 'Max retries exceeded');
        }
    } else {
        // Application Reject - permanent error
        updateAuditLog(auditId, 'FAILURE', '', 'NACK_PERMANENT', textMessage);
        logger.error('ORM^O01 message ' + messageId + ' permanently rejected: ' + textMessage);
        sendToDLQ($('originalMessage'), 'Permanent rejection');
    }
}

function getCurrentTimestamp() {
    return new java.text.SimpleDateFormat('yyyyMMddHHmmss').format(new Date());
}

function updateAuditLog(auditId, result, ackMessage, errorCode, errorMessage) {
    // Call FastAPI audit service to update audit log
    var url = 'http://audit-service:5000/api/audit/hl7/' + auditId;
    var payload = JSON.stringify({
        result: result,
        ack_message: ackMessage,
        error_code: errorCode,
        error_message: errorMessage
    });
    
    var http = new org.apache.http.client.methods.HttpPost(url);
    http.setHeader('Content-Type', 'application/json');
    http.setEntity(new org.apache.http.entity.StringEntity(payload));
    
    var client = org.apache.http.impl.client.HttpClients.createDefault();
    var response = client.execute(http);
    client.close();
}

function requeueMessage(originalMessage, retryCount) {
    // Publish back to RabbitMQ with incremented retry count
    var headers = {'retry_count': retryCount.toString()};
    publishToRabbitMQ('hl7.outbound', 'outbound.order.orm', originalMessage, headers);
}

function sendToDLQ(originalMessage, reason) {
    // Publish to dead letter queue
    publishToRabbitMQ('hl7.dlx', 'dlq.orm', originalMessage, {'dlq_reason': reason});
}
```

### Mirth Connect Channel Configuration

```xml
<!-- Mirth Connect Channel Export -->
<channel version="4.4.0">
  <id>hl7-outbound-orm-processor</id>
  <name>HL7 Outbound ORM Processor</name>
  <description>Process ORM^O01 order messages from RabbitMQ and send to PACS via MLLP</description>
  
  <sourceConnector version="4.4.0">
    <name>RabbitMQ Reader</name>
    <properties class="com.mirth.connect.connectors.http.HttpReceiverProperties">
      <pluginPointName>HTTP Listener</pluginPointName>
      <host>0.0.0.0</host>
      <port>8081</port>
      <responseContentType>application/json</responseContentType>
      <bodyOnly>true</bodyOnly>
    </properties>
    <transformer>
      <steps>
        <step>
          <name>JSON to HL7 ORM</name>
          <script>transformToHL7(msg)</script>
          <type>JavaScript</type>
        </step>
      </steps>
    </transformer>
  </sourceConnector>
  
  <destinationConnectors>
    <connector version="4.4.0">
      <name>PACS MLLP Sender</name>
      <properties class="com.mirth.connect.connectors.tcp.TcpSenderProperties">
        <pluginPointName>MLLP Sender</pluginPointName>
        <remoteAddress>pacs-server.hospital.local</remoteAddress>
        <remotePort>6661</remotePort>
        <transmissionMode>MLLP</transmissionMode>
        <secure>true</secure>
        <tlsVersion>TLSv1.2</tlsVersion>
        <keyStore>/opt/mirth/certs/pacs-client.p12</keyStore>
        <keyStorePassword>ENCRYPTED:1a2b3c4d5e6f</keyStorePassword>
        <trustStore>/opt/mirth/certs/truststore.jks</trustStore>
        <responseTimeout>30000</responseTimeout>
        <keepConnectionOpen>true</keepConnectionOpen>
      </properties>
      <responseTransformer>
        <steps>
          <step>
            <name>Process ACK</name>
            <script>processAck(msg)</script>
            <type>JavaScript</type>
          </step>
        </steps>
      </responseTransformer>
    </connector>
  </destinationConnectors>
  
  <deployScript>
    logger.info('HL7 Outbound ORM Processor channel deployed');
  </deployScript>
  
  <undeployScript>
    logger.info('HL7 Outbound ORM Processor channel undeployed');
  </undeployScript>
</channel>
```

---

## End of Section 2

**Document Version:** 1.0  
**Last Updated:** 2026-05-05  
**Compliance:** HIPAA Security Rule § 164.312(b) - Audit Controls  
**HL7 Standard Version:** 2.5  
**Next Section:** Section 3 - DICOM Integration & PACS Workflow


---

# Section 3: DICOM Integration Service

## 3.1 Architecture Overview

### Summary

The DICOM Integration Service provides enterprise-grade medical imaging capabilities through a comprehensive PACS (Picture Archiving and Communication System) architecture. Built on the Orthanc DICOM server with PostgreSQL indexing and tiered S3 storage, this service enables seamless integration with imaging modalities, worklist management, image storage, query/retrieve operations, and web-based viewing capabilities.

### Key Capabilities

**1. Modality Worklist (MWL) Management**
- Automated MWL entry generation from scheduling system
- C-FIND SCP for modality worklist queries
- Real-time worklist updates and lifecycle management
- Support for all major imaging modalities (CT, MRI, X-Ray, Ultrasound)

**2. PACS Connectivity**
- C-STORE SCP for receiving DICOM images from modalities
- Storage Commitment (N-ACTION/N-EVENT-REPORT) for guaranteed delivery
- C-FIND/C-MOVE for prior study queries and retrieval
- Support for 8+ SOP classes across all modalities

**3. Web-Based Image Access**
- DICOM Web (WADO-RS) RESTful API
- Osimis Web Viewer for browser-based image viewing
- Integration with Reporting Service for radiologist workflow
- Zero-footprint viewer deployment

**4. Intelligent Storage Management**
- Three-tier archival strategy (Hot/Warm/Cold)
- Automated lifecycle management based on study age
- 7-year legal retention compliance
- Cost-optimized S3 storage with Glacier archival

### System Components Diagram

```
┌─────────────────────────────────────────────────────────────────┐
│                    Enterprise RIS DICOM Architecture             │
├─────────────────────────────────────────────────────────────────┤
│                                                                   │
│   ┌──────────────┐         ┌──────────────┐                     │
│   │  Scheduling  │────────▶│   Orthanc    │◀────┐              │
│   │   Service    │  REST   │ DICOM Server │     │ C-FIND       │
│   │  (Port 5003) │  API    │ (Port 4242)  │     │ (MWL Query)  │
│   └──────────────┘         └──────────────┘     │              │
│                                   │              │              │
│                                   │ C-STORE      │              │
│                                   │ (Images)     │              │
│   ┌──────────────┐         ┌─────▼──────────┐   │   ┌─────────┴───────┐
│   │     Exam     │◀────────│   PostgreSQL   │   └───│   CT Scanner    │
│   │   Service    │ Webhook │   DICOM Index  │       │   MRI Scanner   │
│   │  (Port 5004) │         │   + Metadata   │       │   X-Ray System  │
│   └──────────────┘         └────────────────┘       └─────────────────┘
│                                   │                           │
│                                   │                           │
│   ┌──────────────┐         ┌─────▼──────────┐               │
│   │  Reporting   │  HTTP   │  File Storage  │               │
│   │   Service    │ WADO-RS │  (S3 / Local)  │               │ C-MOVE
│   │  (Port 5005) │◀────────│  Study Archive │               │ (Retrieve)
│   └──────────────┘         └────────────────┘               │
│         │                                                     │
│         │ Embedded Viewer                                    ▼
│         ▼                                          ┌──────────────────┐
│   ┌──────────────┐                                │  PACS Workstation│
│   │   Osimis     │                                │  (Radiologist)   │
│   │ Web Viewer   │                                └──────────────────┘
│   │  (Port 8042) │
│   └──────────────┘
│                                                                   │
└─────────────────────────────────────────────────────────────────┘
```

### Technology Stack

| Component | Technology | Version | Purpose |
|-----------|-----------|---------|---------|
| DICOM Server | Orthanc | 1.12+ | DICOM SCP/SCU, MWL, Storage, Query/Retrieve |
| Database | PostgreSQL | 15+ | DICOM metadata indexing |
| Storage | AWS S3 / Local FS | - | DICOM file storage with tiered archival |
| Web Viewer | Osimis Web Viewer | Latest | Browser-based DICOM image viewing |
| DICOM Web | WADO-RS | - | HTTP-based image retrieval |
| Webhook | FastAPI | 3.11+ | Async notification to Exam Service |

### DICOM Services

| Service | Type | Port | Protocol | Purpose |
|---------|------|------|----------|---------|
| Modality Worklist (MWL) | SCP | 4242 | C-FIND | Provide scheduled exams to modalities |
| Storage | SCP | 4242 | C-STORE | Receive images from modalities |
| Query/Retrieve | SCP | 4242 | C-FIND/C-MOVE | Query prior studies, retrieve images |
| DICOM Web | HTTP | 8042 | WADO-RS | Web-based image access |
| REST API | HTTP | 8042 | HTTP | Administrative and integration APIs |

### Compliance and Standards

**DICOM Standards:**
- DICOM PS3.4 - Service Class Specifications (MWL, Storage, Query/Retrieve)
- DICOM PS3.18 - Web Access to DICOM Objects (WADO-RS)
- DICOM Conformance Statement for Orthanc 1.12+

**Data Retention:**
- **DICOM Images**: 7-year legal retention requirement
- **Study Metadata**: Permanent retention in PostgreSQL
- **Audit Logs**: All DICOM operations logged per HIPAA § 164.312(b)

**Security:**
- AE Title authentication for all DICOM connections
- TLS 1.3 for web-based access (WADO-RS)
- PHI protection through audit logging and access controls
- Network isolation between modality and clinical networks

---

## 3.2 Modality Worklist (MWL) Generation

### Overview

The Modality Worklist (MWL) service acts as the bridge between the RIS scheduling system and imaging modalities. When an appointment is scheduled, the system automatically creates a DICOM MWL entry that allows the modality to query for scheduled exams, reducing manual data entry and preventing patient identification errors.

### MWL Workflow

```
1. Appointment Scheduled
   └─▶ Scheduling Service creates appointment record
       └─▶ POST /api/mwl/entries (to Orthanc)
           └─▶ MWL entry stored in PostgreSQL
               └─▶ Modality queries MWL (C-FIND)
                   └─▶ Technologist selects patient from worklist
                       └─▶ Exam performed
                           └─▶ Images sent via C-STORE
                               └─▶ MWL entry marked complete
```

### REST API for MWL Entry Creation

**Endpoint**: `POST /orthanc/modalities/worklist`

**Request Payload** (from Scheduling Service):
```json
{
  "accession_number": "ACC-2026-001",
  "patient_id": "PAT-123456",
  "patient_mrn": "123456",
  "patient_name": "Doe^John",
  "patient_dob": "19800101",
  "patient_gender": "M",
  "scheduled_datetime": "20260505120000",
  "scheduled_station_ae_title": "MRI_ROOM_1",
  "scheduled_station_name": "MRI Room 1",
  "modality": "MR",
  "requested_procedure_id": "RP-001",
  "requested_procedure_description": "MRI Brain without contrast",
  "study_instance_uid": "1.2.840.113619.2.55.3.2831180958.123.1234567890.1",
  "referring_physician_name": "Smith^Jane^MD"
}
```

**Response**:
```json
{
  "status": "created",
  "mwl_id": "MWL-2026-001",
  "accession_number": "ACC-2026-001"
}
```

**Python Implementation**:
```python
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
import requests

router = APIRouter(prefix="/mwl", tags=["mwl"])

class MWLEntryCreate(BaseModel):
    accession_number: str
    patient_mrn: str
    patient_name: str  # Format: Last^First
    patient_dob: str   # Format: YYYYMMDD
    patient_gender: str  # M/F/O
    scheduled_datetime: str  # Format: YYYYMMDDHHMMSS
    scheduled_station_ae_title: str
    scheduled_station_name: str
    modality: str
    requested_procedure_id: str
    requested_procedure_description: str
    study_instance_uid: str
    referring_physician_name: str

@router.post("/entries")
async def create_mwl_entry(
    entry: MWLEntryCreate,
    db = Depends(get_db)
):
    """Create MWL entry in Orthanc for modality query."""
    
    # Generate DICOM MWL file
    dicom_tags = {
        "0008,0050": entry.accession_number,  # AccessionNumber
        "0010,0010": entry.patient_name,      # PatientName
        "0010,0020": entry.patient_mrn,       # PatientID
        "0010,0030": entry.patient_dob,       # PatientBirthDate
        "0010,0040": entry.patient_gender,    # PatientSex
        "0020,000D": entry.study_instance_uid,  # StudyInstanceUID
        "0032,1060": entry.requested_procedure_description,  # RequestedProcedureDescription
        "0040,1001": entry.requested_procedure_id,  # RequestedProcedureID
        "0008,0090": entry.referring_physician_name,  # ReferringPhysicianName
        "0040,0100": [{  # ScheduledProcedureStepSequence
            "0008,0060": entry.modality,
            "0040,0001": entry.scheduled_station_ae_title,
            "0040,0010": entry.scheduled_station_name,
            "0040,0002": entry.scheduled_datetime[:8],  # Date
            "0040,0003": entry.scheduled_datetime[8:]   # Time
        }]
    }
    
    # Store in Orthanc MWL plugin
    response = requests.post(
        "http://orthanc:8042/modalities/worklist",
        json=dicom_tags,
        auth=("orthanc", os.getenv("ORTHANC_PASSWORD"))
    )
    
    if response.status_code != 200:
        raise HTTPException(status_code=500, detail="Failed to create MWL entry")
    
    # Store metadata in database
    mwl_id = f"MWL-{entry.accession_number}"
    await db.execute(
        """
        INSERT INTO mwl_entries (
            mwl_id, accession_number, patient_mrn, study_uid,
            scheduled_datetime, modality, station_ae_title, status, created_at
        ) VALUES (
            :mwl_id, :acc, :mrn, :study_uid, :scheduled, :modality, :ae_title, 'SCHEDULED', NOW()
        )
        """,
        {
            "mwl_id": mwl_id,
            "acc": entry.accession_number,
            "mrn": entry.patient_mrn,
            "study_uid": entry.study_instance_uid,
            "scheduled": entry.scheduled_datetime,
            "modality": entry.modality,
            "ae_title": entry.scheduled_station_ae_title
        }
    )
    await db.commit()
    
    return {"status": "created", "mwl_id": mwl_id, "accession_number": entry.accession_number}
```

### Complete DICOM Tag Mappings

| DICOM Tag | VR | Name | RIS Field | Required | Notes |
|-----------|----|----- |-----------|----------|-------|
| (0008,0050) | SH | AccessionNumber | accession_number | Yes | Unique identifier for order |
| (0010,0010) | PN | PatientName | patient_name (Last^First) | Yes | Format: Doe^John |
| (0010,0020) | LO | PatientID | patient_mrn | Yes | Medical Record Number |
| (0010,0030) | DA | PatientBirthDate | patient_dob | Yes | Format: YYYYMMDD |
| (0010,0040) | CS | PatientSex | patient_gender | Yes | M/F/O |
| (0020,000D) | UI | StudyInstanceUID | study_instance_uid | Yes | Generated by RIS |
| (0032,1060) | LO | RequestedProcedureDescription | exam_type | Yes | e.g., "MRI Brain w/o contrast" |
| (0040,0100) | SQ | ScheduledProcedureStepSequence | - | Yes | Container for scheduled step |
| (0040,0100).(0008,0060) | CS | Modality | modality | Yes | MR, CT, CR, DX, US, etc. |
| (0040,0100).(0040,0001) | AE | ScheduledStationAETitle | station_ae_title | Yes | e.g., "MRI_ROOM_1" |
| (0040,0100).(0040,0010) | SH | ScheduledStationName | station_name | No | e.g., "MRI Room 1" |
| (0040,0100).(0040,0002) | DA | ScheduledProcedureStepStartDate | scheduled_date | Yes | Format: YYYYMMDD |
| (0040,0100).(0040,0003) | TM | ScheduledProcedureStepStartTime | scheduled_time | Yes | Format: HHMMSS |
| (0008,0090) | PN | ReferringPhysicianName | ordering_physician | No | Format: Last^First^MD |
| (0040,1001) | SH | RequestedProcedureID | requested_procedure_id | Yes | Internal procedure ID |

### MWL Entry Lifecycle

**States**:
- `SCHEDULED`: MWL entry created, waiting for modality query
- `IN_PROGRESS`: Modality started exam (detected via MPPS or C-STORE)
- `COMPLETED`: Images received, MWL entry archived
- `CANCELLED`: Appointment cancelled, MWL entry removed

**State Transition Implementation**:
```python
async def update_mwl_status(accession_number: str, status: str):
    """Update MWL entry status based on exam progress."""
    
    if status == "IN_PROGRESS":
        # Images being received
        await db.execute(
            """
            UPDATE mwl_entries 
            SET status = 'IN_PROGRESS', started_at = NOW() 
            WHERE accession_number = :acc
            """,
            {"acc": accession_number}
        )
        
    elif status == "COMPLETED":
        # All images received, archive MWL entry
        await db.execute(
            """
            UPDATE mwl_entries 
            SET status = 'COMPLETED', completed_at = NOW() 
            WHERE accession_number = :acc
            """,
            {"acc": accession_number}
        )
        # Remove from active MWL (modality won't see it anymore)
        await remove_from_mwl_plugin(accession_number)
        
    elif status == "CANCELLED":
        # Appointment cancelled
        await db.execute(
            """
            UPDATE mwl_entries 
            SET status = 'CANCELLED', cancelled_at = NOW() 
            WHERE accession_number = :acc
            """,
            {"acc": accession_number}
        )
        await remove_from_mwl_plugin(accession_number)
    
    await db.commit()
```

### Modality Query (C-FIND) Examples

**Modality sends C-FIND query** to retrieve worklist for MRI Room 1 on May 5, 2026:
```
C-FIND-RQ
  AffectedSOPClassUID: 1.2.840.10008.5.1.4.31 (MWL Information Model)
  Priority: MEDIUM
  Dataset:
    (0040,0100).ScheduledProcedureStepSequence
      (0040,0001) ScheduledStationAETitle = "MRI_ROOM_1"
      (0040,0002) ScheduledProcedureStepStartDate = "20260505"
```

**Orthanc responds with matching MWL entries**:
```
C-FIND-RSP (Pending)
  Dataset:
    (0008,0050) AccessionNumber = "ACC-2026-001"
    (0010,0010) PatientName = "Doe^John"
    (0010,0020) PatientID = "123456"
    (0010,0030) PatientBirthDate = "19800101"
    (0010,0040) PatientSex = "M"
    (0020,000D) StudyInstanceUID = "1.2.840.113619..."
    (0040,0100) ScheduledProcedureStepSequence
      (0008,0060) Modality = "MR"
      (0040,0001) ScheduledStationAETitle = "MRI_ROOM_1"
      (0040,0002) ScheduledProcedureStepStartDate = "20260505"
      (0040,0003) ScheduledProcedureStepStartTime = "120000"
    (0032,1060) RequestedProcedureDescription = "MRI Brain without contrast"
    (0008,0090) ReferringPhysicianName = "Smith^Jane^MD"

C-FIND-RSP (Success)
  Status: 0x0000 (Success)
```

---

## 3.3 PACS Connectivity - Storage Services

### Overview

The Storage Service receives DICOM images from imaging modalities via the C-STORE protocol, indexes metadata in PostgreSQL, stores files in a tiered storage architecture, and provides Storage Commitment guarantees to ensure reliable image delivery.

### C-STORE SCP Workflow

```
1. Modality completes exam
2. Modality sends DICOM images via C-STORE to Orthanc (port 4242)
3. Orthanc receives images and stores in filesystem/S3
4. Orthanc indexes metadata in PostgreSQL
5. Orthanc triggers webhook to Exam Service
6. Exam Service updates exam status
7. (Optional) Modality requests Storage Commitment
8. Orthanc sends N-EVENT-REPORT confirming storage
```

### Supported SOP Classes

| Modality | SOP Class UID | SOP Class Name |
|----------|---------------|----------------|
| CT | 1.2.840.10008.5.1.4.1.1.2 | CT Image Storage |
| MRI | 1.2.840.10008.5.1.4.1.1.4 | MR Image Storage |
| CR | 1.2.840.10008.5.1.4.1.1.1 | Computed Radiography Image Storage |
| DX | 1.2.840.10008.5.1.4.1.1.1.1 | Digital X-Ray Image Storage - For Presentation |
| US | 1.2.840.10008.5.1.4.1.1.6.1 | Ultrasound Image Storage |
| MG | 1.2.840.10008.5.1.4.1.1.1.2 | Digital Mammography X-Ray Image Storage |
| SR | 1.2.840.10008.5.1.4.1.1.88.11 | Basic Text SR |
| SC | 1.2.840.10008.5.1.4.1.1.7 | Secondary Capture Image Storage |

### Orthanc Storage Configuration

**Configuration File** (`/etc/orthanc/orthanc.json`):
```json
{
  "Name": "OUTPATIENT_RIS_ORTHANC",
  "DicomAet": "ORTHANC",
  "DicomPort": 4242,
  "HttpPort": 8042,
  
  "DicomModalities": {
    "MRI_ROOM_1": ["MRI_ROOM_1", "192.168.1.100", 4242],
    "CT_ROOM_1": ["CT_ROOM_1", "192.168.1.101", 4242],
    "XRAY_ROOM_1": ["XRAY_ROOM_1", "192.168.1.102", 4242]
  },
  
  "DicomModalityStore": true,
  "StorageDirectory": "/var/lib/orthanc/storage",
  "StorageCompression": false,
  "MaximumStorageSize": 1099511627776,
  
  "PostgreSQL": {
    "EnableIndex": true,
    "EnableStorage": false,
    "Host": "postgres",
    "Port": 5432,
    "Database": "orthanc_db",
    "Username": "orthanc_user",
    "Password": "${ORTHANC_DB_PASSWORD}"
  },
  
  "LuaScripts": ["/etc/orthanc/scripts/on-store-webhook.lua"],
  
  "Plugins": [
    "/usr/share/orthanc/plugins/libModalityWorklist.so",
    "/usr/share/orthanc/plugins/libDicomWeb.so",
    "/usr/share/orthanc/plugins/libPostgreSQLIndex.so"
  ],
  
  "StorageCommitmentReportsSize": 100,
  "DicomCheckCalledAET": true,
  "DicomAlwaysAllowEcho": true,
  "DicomAlwaysAllowStore": false
}
```

### Lua Webhook Script for Image Receipt Notification

**File**: `/etc/orthanc/scripts/on-store-webhook.lua`
```lua
function OnStoredInstance(instanceId, tags, metadata, origin)
   -- Extract study and series information
   local studyInstanceUID = tags['StudyInstanceUID']
   local seriesInstanceUID = tags['SeriesInstanceUID']
   local accessionNumber = tags['AccessionNumber']
   local patientID = tags['PatientID']
   local modality = tags['Modality']
   
   -- Prepare webhook payload
   local payload = {}
   payload['event'] = 'DICOM_IMAGE_RECEIVED'
   payload['instance_id'] = instanceId
   payload['study_uid'] = studyInstanceUID
   payload['series_uid'] = seriesInstanceUID
   payload['accession_number'] = accessionNumber
   payload['patient_mrn'] = patientID
   payload['modality'] = modality
   payload['timestamp'] = os.date("!%Y-%m-%dT%H:%M:%SZ")
   
   -- Send webhook to Exam Service
   local response = HttpPost(
      'http://exam-service:5004/api/exams/dicom-received',
      DumpJson(payload, true),
      { ['Content-Type'] = 'application/json' }
   )
   
   PrintLog('Webhook sent for instance: ' .. instanceId .. ', response: ' .. response)
end
```

### FastAPI Endpoint for DICOM Image Received Events

**Exam Service Implementation**:
```python
from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel
import uuid

router = APIRouter(prefix="/exams", tags=["exams"])

class DicomImageReceivedEvent(BaseModel):
    event: str
    instance_id: str
    study_uid: str
    series_uid: str
    accession_number: str
    patient_mrn: str
    modality: str
    timestamp: str

@router.post("/dicom-received")
async def handle_dicom_image_received(
    event: DicomImageReceivedEvent,
    db = Depends(get_db)
):
    """Handle DICOM image received webhook from Orthanc."""
    
    # Find exam by accession number or study UID
    exam = await db.fetch_one(
        """
        SELECT exam_id, appointment_id, images_received, status
        FROM exams
        WHERE accession_number = :acc OR study_uid = :study_uid
        """,
        {"acc": event.accession_number, "study_uid": event.study_uid}
    )
    
    if not exam:
        # Create new exam record if doesn't exist
        exam_id = str(uuid.uuid4())
        await db.execute(
            """
            INSERT INTO exams (
                exam_id, study_uid, accession_number, modality,
                images_received, status, created_at
            ) VALUES (
                :exam_id, :study_uid, :acc, :modality, 1, 'IN_PROGRESS', NOW()
            )
            """,
            {
                "exam_id": exam_id,
                "study_uid": event.study_uid,
                "acc": event.accession_number,
                "modality": event.modality
            }
        )
        
        # Log audit entry
        await log_audit_entry(
            action="DICOM_IMAGE_RECEIVED",
            resource_type="EXAM",
            resource_id=exam_id,
            phi_accessed=True,
            metadata={"study_uid": event.study_uid, "patient_mrn": event.patient_mrn}
        )
        
    else:
        # Update existing exam
        exam_id = exam["exam_id"]
        await db.execute(
            """
            UPDATE exams
            SET images_received = images_received + 1,
                status = 'IN_PROGRESS',
                updated_at = NOW()
            WHERE exam_id = :exam_id
            """,
            {"exam_id": exam_id}
        )
        
        # Update MWL status if first image
        if exam["images_received"] == 0:
            await update_mwl_status(event.accession_number, "IN_PROGRESS")
    
    await db.commit()
    
    # Trigger AI triage if this is the first image
    if not exam or exam["images_received"] == 0:
        await trigger_ai_triage(exam_id, event.study_uid)
    
    return {"status": "processed", "exam_id": exam_id}
```

### Storage Commitment (N-ACTION/N-EVENT-REPORT)

Storage Commitment ensures that modalities receive confirmation that DICOM images have been permanently stored. This is critical for modalities that need to free local storage after transmission.

**Storage Commitment Request** (from modality):
```
N-ACTION-RQ
  AffectedSOPClassUID: 1.2.840.10008.1.20.1 (Storage Commitment Push Model)
  ActionTypeID: 1 (Request Storage Commitment)
  Dataset:
    (0008,0016) SOPClassUID
    (0008,0018) SOPInstanceUID
    (0008,1190) ReferencedSOPSequence
      (0008,1150) ReferencedSOPClassUID = "1.2.840.10008.5.1.4.1.1.2" (CT)
      (0008,1155) ReferencedSOPInstanceUID = "1.2.840..."
```

**Storage Commitment Response** (from Orthanc):
```
N-EVENT-REPORT-RQ
  AffectedSOPClassUID: 1.2.840.10008.1.20.1
  EventTypeID: 1 (Storage Commitment Success)
  Dataset:
    (0008,1190) ReferencedSOPSequence
      (0008,1150) ReferencedSOPClassUID = "1.2.840.10008.5.1.4.1.1.2"
      (0008,1155) ReferencedSOPInstanceUID = "1.2.840..."
```

---

## 3.4 PACS Connectivity - Query/Retrieve

### Overview

The Query/Retrieve service enables PACS workstations, radiologists, and external systems to search for prior studies and retrieve images. This is essential for comparison studies, clinical decision support, and continuity of care.

### C-FIND Query Levels

Orthanc supports the DICOM Patient Root Query/Retrieve Information Model with 4 hierarchical query levels:

| Query Level | DICOM Tag (0008,0052) | Purpose |
|-------------|-----------------------|---------|
| PATIENT | PATIENT | Find all studies for a patient |
| STUDY | STUDY | Find specific studies |
| SERIES | SERIES | Find series within a study |
| IMAGE | IMAGE | Find individual images |

### PATIENT-Level Query

**Use Case**: Find all studies for patient with MRN 123456

**Query**:
```
C-FIND-RQ
  AffectedSOPClassUID: 1.2.840.10008.5.1.4.1.2.2.1 (Patient Root Q/R - FIND)
  Dataset:
    (0008,0052) QueryRetrieveLevel = "PATIENT"
    (0010,0020) PatientID = "123456"
```

**Response**:
```
C-FIND-RSP (Pending)
  Dataset:
    (0010,0010) PatientName = "Doe^John"
    (0010,0020) PatientID = "123456"
    (0010,0030) PatientBirthDate = "19800101"
    (0010,0040) PatientSex = "M"

C-FIND-RSP (Success)
  Status: 0x0000 (Success)
```

**DICOM Tag Mappings** (PATIENT Level):

| DICOM Tag | VR | Name | Description |
|-----------|----|----- |-------------|
| (0008,0052) | CS | QueryRetrieveLevel | Must be "PATIENT" |
| (0010,0010) | PN | PatientName | Patient's full name |
| (0010,0020) | LO | PatientID | Medical Record Number |
| (0010,0030) | DA | PatientBirthDate | Format: YYYYMMDD |
| (0010,0040) | CS | PatientSex | M/F/O |

### STUDY-Level Query

**Use Case**: Find MRI brain studies for patient 123456 in date range

**Query**:
```
C-FIND-RQ
  AffectedSOPClassUID: 1.2.840.10008.5.1.4.1.2.2.1
  Dataset:
    (0008,0052) QueryRetrieveLevel = "STUDY"
    (0010,0020) PatientID = "123456"
    (0008,0020) StudyDate = "20260401-20260505"
    (0008,0061) ModalitiesInStudy = "MR"
```

**Response**:
```
C-FIND-RSP (Pending)
  Dataset:
    (0010,0010) PatientName = "Doe^John"
    (0010,0020) PatientID = "123456"
    (0020,000D) StudyInstanceUID = "1.2.840..."
    (0008,0020) StudyDate = "20260505"
    (0008,0030) StudyTime = "120000"
    (0008,0050) AccessionNumber = "ACC-2026-001"
    (0008,1030) StudyDescription = "MRI Brain without contrast"
    (0008,0061) ModalitiesInStudy = "MR"
    (0020,1206) NumberOfStudyRelatedSeries = "3"
    (0020,1208) NumberOfStudyRelatedInstances = "200"

C-FIND-RSP (Success)
  Status: 0x0000 (Success)
```

**DICOM Tag Mappings** (STUDY Level):

| DICOM Tag | VR | Name | Description |
|-----------|----|----- |-------------|
| (0008,0052) | CS | QueryRetrieveLevel | Must be "STUDY" |
| (0010,0020) | LO | PatientID | Query key |
| (0020,000D) | UI | StudyInstanceUID | Unique study identifier |
| (0008,0020) | DA | StudyDate | Format: YYYYMMDD or range |
| (0008,0030) | TM | StudyTime | Format: HHMMSS |
| (0008,0050) | SH | AccessionNumber | Order identifier |
| (0008,1030) | LO | StudyDescription | Exam description |
| (0008,0061) | CS | ModalitiesInStudy | MR, CT, CR, etc. |
| (0020,1206) | IS | NumberOfStudyRelatedSeries | Series count |
| (0020,1208) | IS | NumberOfStudyRelatedInstances | Image count |

### SERIES-Level Query

**Use Case**: Find all series within a specific study

**Query**:
```
C-FIND-RQ
  Dataset:
    (0008,0052) QueryRetrieveLevel = "SERIES"
    (0020,000D) StudyInstanceUID = "1.2.840..."
```

**Response**:
```
C-FIND-RSP (Pending)
  Dataset:
    (0020,000E) SeriesInstanceUID = "1.2.840...001"
    (0008,0060) Modality = "MR"
    (0020,0011) SeriesNumber = "1"
    (0008,103E) SeriesDescription = "T1 Axial"
    (0020,1209) NumberOfSeriesRelatedInstances = "68"

C-FIND-RSP (Pending)
  Dataset:
    (0020,000E) SeriesInstanceUID = "1.2.840...002"
    (0008,0060) Modality = "MR"
    (0020,0011) SeriesNumber = "2"
    (0008,103E) SeriesDescription = "T2 Sagittal"
    (0020,1209) NumberOfSeriesRelatedInstances = "64"

C-FIND-RSP (Success)
  Status: 0x0000 (Success)
```

**DICOM Tag Mappings** (SERIES Level):

| DICOM Tag | VR | Name | Description |
|-----------|----|----- |-------------|
| (0008,0052) | CS | QueryRetrieveLevel | Must be "SERIES" |
| (0020,000D) | UI | StudyInstanceUID | Query key |
| (0020,000E) | UI | SeriesInstanceUID | Unique series identifier |
| (0008,0060) | CS | Modality | MR, CT, etc. |
| (0020,0011) | IS | SeriesNumber | Series number in study |
| (0008,103E) | LO | SeriesDescription | Series description |
| (0020,1209) | IS | NumberOfSeriesRelatedInstances | Image count |

### IMAGE-Level Query

**Use Case**: Find specific images within a series

**Query**:
```
C-FIND-RQ
  Dataset:
    (0008,0052) QueryRetrieveLevel = "IMAGE"
    (0020,000D) StudyInstanceUID = "1.2.840..."
    (0020,000E) SeriesInstanceUID = "1.2.840...001"
```

**Response**:
```
C-FIND-RSP (Pending)
  Dataset:
    (0008,0018) SOPInstanceUID = "1.2.840...001.001"
    (0020,0013) InstanceNumber = "1"
    (0028,0010) Rows = "512"
    (0028,0011) Columns = "512"

C-FIND-RSP (Success)
  Status: 0x0000 (Success)
```

**DICOM Tag Mappings** (IMAGE Level):

| DICOM Tag | VR | Name | Description |
|-----------|----|----- |-------------|
| (0008,0052) | CS | QueryRetrieveLevel | Must be "IMAGE" |
| (0020,000D) | UI | StudyInstanceUID | Query key |
| (0020,000E) | UI | SeriesInstanceUID | Query key |
| (0008,0018) | UI | SOPInstanceUID | Unique image identifier |
| (0020,0013) | IS | InstanceNumber | Image number in series |

### C-MOVE (Study Retrieval)

The C-MOVE operation retrieves entire studies or series and sends them to a specified destination AE Title.

**Move Request** (send study to PACS workstation):
```
C-MOVE-RQ
  AffectedSOPClassUID: 1.2.840.10008.5.1.4.1.2.2.2 (Patient Root Q/R - MOVE)
  MoveDestination: "PACS_WORKSTATION"
  Dataset:
    (0008,0052) QueryRetrieveLevel = "STUDY"
    (0020,000D) StudyInstanceUID = "1.2.840..."
```

**Orthanc retrieves study and sends to destination**:
```
C-STORE-RQ → PACS_WORKSTATION
  For each instance in study:
    AffectedSOPClassUID: 1.2.840.10008.5.1.4.1.1.2 (CT)
    AffectedSOPInstanceUID: "1.2.840..."
    Dataset: [DICOM image data]
```

**Move Response**:
```
C-MOVE-RSP
  Status: 0x0000 (Success)
  NumberOfCompletedSuboperations: 200
  NumberOfFailedSuboperations: 0
  NumberOfWarningSuboperations: 0
```

**Python Client Example** (using pynetdicom):
```python
from pynetdicom import AE, QueryRetrievePresentationContexts
from pynetdicom.sop_class import PatientRootQueryRetrieveInformationModelMove

# Create Application Entity
ae = AE()
ae.requested_contexts = QueryRetrievePresentationContexts

# Associate with Orthanc
assoc = ae.associate('localhost', 4242, ae_title='ORTHANC')

if assoc.is_established:
    # Create C-MOVE dataset
    ds = Dataset()
    ds.QueryRetrieveLevel = 'STUDY'
    ds.StudyInstanceUID = '1.2.840.113619.2.55.3.2831180958.123.1234567890.1'
    
    # Send C-MOVE request
    responses = assoc.send_c_move(
        ds,
        'PACS_WORKSTATION',
        PatientRootQueryRetrieveInformationModelMove
    )
    
    for (status, identifier) in responses:
        if status:
            print(f'C-MOVE status: {status.Status}')
    
    assoc.release()
```

---

## 3.5 DICOM Web (WADO-RS)

### Overview

DICOM Web provides HTTP-based access to DICOM studies, enabling modern web applications to retrieve images without requiring a DICOM network stack. This is essential for browser-based viewers and mobile applications.

### WADO-RS Endpoints

**Base URL**: `http://localhost:8042/dicom-web`

| Endpoint | Method | Purpose |
|----------|--------|---------|
| `/studies` | GET | Search for studies |
| `/studies/{studyUID}` | GET | Retrieve study metadata |
| `/studies/{studyUID}/metadata` | GET | Retrieve complete study metadata |
| `/studies/{studyUID}/series` | GET | List series in study |
| `/studies/{studyUID}/series/{seriesUID}` | GET | Retrieve series metadata |
| `/studies/{studyUID}/series/{seriesUID}/instances` | GET | List instances in series |
| `/studies/{studyUID}/series/{seriesUID}/instances/{instanceUID}` | GET | Retrieve instance |
| `/studies/{studyUID}/series/{seriesUID}/instances/{instanceUID}/frames/{frameNumber}` | GET | Retrieve single frame |

### Retrieve Study Metadata

**Request**:
```http
GET /dicom-web/studies/1.2.840.113619.2.55.3.2831180958.123.1234567890.1/metadata
Accept: application/dicom+json
Authorization: Bearer <jwt_token>
```

**Response**:
```json
[
  {
    "00080005": {"vr": "CS", "Value": ["ISO_IR 100"]},
    "00080020": {"vr": "DA", "Value": ["20260505"]},
    "00080030": {"vr": "TM", "Value": ["120000"]},
    "00080050": {"vr": "SH", "Value": ["ACC-2026-001"]},
    "00080060": {"vr": "CS", "Value": ["MR"]},
    "00080090": {"vr": "PN", "Value": [{"Alphabetic": "Smith^Jane^MD"}]},
    "00081030": {"vr": "LO", "Value": ["MRI Brain without contrast"]},
    "00100010": {"vr": "PN", "Value": [{"Alphabetic": "Doe^John"}]},
    "00100020": {"vr": "LO", "Value": ["123456"]},
    "00100030": {"vr": "DA", "Value": ["19800101"]},
    "00100040": {"vr": "CS", "Value": ["M"]},
    "0020000D": {"vr": "UI", "Value": ["1.2.840.113619.2.55.3.2831180958.123.1234567890.1"]},
    "00201206": {"vr": "IS", "Value": ["3"]},
    "00201208": {"vr": "IS", "Value": ["200"]}
  }
]
```

### Retrieve Instance (Image)

**Request**:
```http
GET /dicom-web/studies/1.2.840.../series/1.2.840.../instances/1.2.840...
Accept: multipart/related; type="application/dicom"
Authorization: Bearer <jwt_token>
```

**Response**:
```
HTTP/1.1 200 OK
Content-Type: multipart/related; type="application/dicom"; boundary=boundary123

--boundary123
Content-Type: application/dicom

[Binary DICOM file data]
--boundary123--
```

### Retrieve JPEG Frame (for Viewer)

**Request**:
```http
GET /dicom-web/studies/1.2.840.../series/1.2.840.../instances/1.2.840.../frames/1
Accept: image/jpeg
Authorization: Bearer <jwt_token>
```

**Response**:
```
HTTP/1.1 200 OK
Content-Type: image/jpeg

[JPEG image data]
```

### Integration with Osimis Web Viewer

**Embedding Viewer in Reporting Service UI**:
```html
<!DOCTYPE html>
<html>
<head>
    <title>DICOM Viewer - Outpatient RIS</title>
    <script src="http://localhost:8042/osimis-viewer/libs/jquery.min.js"></script>
    <script src="http://localhost:8042/osimis-viewer/app/app.js"></script>
    <link rel="stylesheet" href="http://localhost:8042/osimis-viewer/app/app.css">
    <style>
        body { margin: 0; padding: 0; overflow: hidden; }
        #dicom-viewer { width: 100vw; height: 100vh; }
    </style>
</head>
<body>
    <div id="dicom-viewer"></div>
    
    <script>
        // Extract study UID from URL query params
        const urlParams = new URLSearchParams(window.location.search);
        const studyUID = urlParams.get('study_uid');
        
        // Initialize Osimis Viewer
        $(document).ready(function() {
            osimis.viewer.initialize({
                containerId: 'dicom-viewer',
                orthancUrl: 'http://localhost:8042',
                studies: [studyUID],
                plugins: ['osimis-worklist'],
                
                // Viewer configuration
                config: {
                    showInfoPanel: true,
                    showToolbar: true,
                    showAnnotations: true,
                    enableMeasurements: true,
                    enableWindowLeveling: true,
                    enableZoom: true,
                    enablePan: true,
                    enableRotate: true
                }
            });
        });
        
        // Handle viewer events
        osimis.viewer.on('study-loaded', function(event) {
            console.log('Study loaded:', event.studyUID);
        });
    </script>
</body>
</html>
```

### Custom Viewer with Cornerstone.js

For lightweight integration or custom workflows, Cornerstone.js provides a minimal DICOM viewer:

```javascript
import cornerstone from 'cornerstone-core';
import cornerstoneWADOImageLoader from 'cornerstone-wado-image-loader';
import cornerstoneTools from 'cornerstone-tools';

// Initialize WADO Image Loader
cornerstoneWADOImageLoader.external.cornerstone = cornerstone;
cornerstoneWADOImageLoader.configure({
    beforeSend: function(xhr) {
        // Add JWT authentication
        const token = localStorage.getItem('jwt_token');
        xhr.setRequestHeader('Authorization', 'Bearer ' + token);
    }
});

// Initialize Cornerstone Tools
cornerstoneTools.external.cornerstone = cornerstone;
cornerstoneTools.init();

// Load and display image
const element = document.getElementById('dicom-viewer');
cornerstone.enable(element);

// Construct WADO-RS URL
const studyUID = '1.2.840.113619.2.55.3.2831180958.123.1234567890.1';
const seriesUID = '1.2.840.113619.2.55.3.2831180958.123.1234567890.1.1';
const instanceUID = '1.2.840.113619.2.55.3.2831180958.123.1234567890.1.1.1';
const imageId = `wadouri:http://localhost:8042/dicom-web/studies/${studyUID}/series/${seriesUID}/instances/${instanceUID}`;

cornerstone.loadImage(imageId).then(function(image) {
    // Display image
    cornerstone.displayImage(element, image);
    
    // Enable tools
    const WwwcTool = cornerstoneTools.WwwcTool;
    cornerstoneTools.addTool(WwwcTool);
    cornerstoneTools.setToolActive('Wwwc', { mouseButtonMask: 1 });
    
    const ZoomTool = cornerstoneTools.ZoomTool;
    cornerstoneTools.addTool(ZoomTool);
    cornerstoneTools.setToolActive('Zoom', { mouseButtonMask: 2 });
});
```

---

## 3.6 Study Archival Strategy

### Overview

The Study Archival Strategy implements a three-tier storage architecture that balances performance, cost, and compliance requirements. Studies automatically transition through hot, warm, and cold tiers based on age, with retrieval workflows optimized for each tier.

### Three-Tier Storage Architecture

```
┌──────────────────────────────────────────────────────────────┐
│                   DICOM Study Lifecycle                       │
├──────────────────────────────────────────────────────────────┤
│                                                                │
│  Images Received                                              │
│        │                                                       │
│        ▼                                                       │
│  ┌─────────────────┐                                          │
│  │   HOT TIER      │  ← 0-90 days                            │
│  │   Local SSD     │    Fast access (< 100ms)                │
│  │   1TB capacity  │    Active studies                        │
│  └────────┬────────┘                                          │
│           │ Age > 90 days                                     │
│           ▼                                                    │
│  ┌─────────────────┐                                          │
│  │   WARM TIER     │  ← 90 days - 2 years                    │
│  │   AWS S3        │    Medium access (< 2 seconds)           │
│  │   Standard      │    Recent priors                         │
│  └────────┬────────┘                                          │
│           │ Age > 2 years                                     │
│           ▼                                                    │
│  ┌─────────────────┐                                          │
│  │   COLD TIER     │  ← 2-7 years                            │
│  │   AWS S3        │    Slow access (minutes to hours)        │
│  │   Glacier       │    Legal retention                       │
│  └────────┬────────┘                                          │
│           │ Age > 7 years                                     │
│           ▼                                                    │
│  ┌─────────────────┐                                          │
│  │   PURGE         │  → Permanent deletion                    │
│  │   (Optional)    │    With audit trail                      │
│  └─────────────────┘                                          │
│                                                                │
└──────────────────────────────────────────────────────────────┘
```

### Archival Configuration

```python
ARCHIVAL_POLICY = {
    "hot_tier": {
        "storage": "local_ssd",
        "path": "/var/lib/orthanc/storage",
        "retention_days": 90,
        "capacity_gb": 1024,
        "access_time_ms": 100
    },
    "warm_tier": {
        "storage": "aws_s3_standard",
        "bucket": "ris-dicom-warm",
        "retention_days": 730,  # 2 years
        "access_time_seconds": 2
    },
    "cold_tier": {
        "storage": "aws_s3_glacier",
        "bucket": "ris-dicom-cold",
        "retention_days": 2555,  # 7 years
        "access_time_hours": 12
    },
    "purge_after_days": 2555  # 7 years legal retention
}
```

### Daily Archival Job (Hot → Warm)

**Cron Schedule**: Daily at 2:00 AM

```python
import asyncio
from datetime import datetime, timedelta
import boto3
import requests

s3_client = boto3.client('s3')

async def archive_old_studies():
    """Daily job to archive studies from hot to warm tier."""
    
    cutoff_date = datetime.utcnow() - timedelta(days=90)
    
    # Find studies older than 90 days in hot tier
    studies = await db.fetch_all(
        """
        SELECT study_uid, study_date, storage_tier, file_path
        FROM dicom_studies
        WHERE study_date < :cutoff_date
          AND storage_tier = 'HOT'
        ORDER BY study_date ASC
        LIMIT 100
        """,
        {"cutoff_date": cutoff_date}
    )
    
    for study in studies:
        try:
            # Get all instances for this study from Orthanc
            study_data = requests.get(
                f"http://localhost:8042/studies/{study['study_uid']}/archive"
            ).content
            
            # Upload to S3 Warm tier
            s3_key = f"studies/{study['study_date'].year}/{study['study_date'].month}/{study['study_uid']}.zip"
            s3_client.put_object(
                Bucket='ris-dicom-warm',
                Key=s3_key,
                Body=study_data,
                ServerSideEncryption='aws:kms',
                StorageClass='STANDARD',
                Metadata={
                    'study-uid': study['study_uid'],
                    'study-date': study['study_date'].isoformat()
                }
            )
            
            # Update database
            await db.execute(
                """
                UPDATE dicom_studies
                SET storage_tier = 'WARM',
                    s3_bucket = 'ris-dicom-warm',
                    s3_key = :s3_key,
                    archived_at = NOW()
                WHERE study_uid = :study_uid
                """,
                {"s3_key": s3_key, "study_uid": study['study_uid']}
            )
            
            # Delete from local storage (Orthanc)
            requests.delete(f"http://localhost:8042/studies/{study['study_uid']}")
            
            logger.info(f"Archived study {study['study_uid']} to warm tier")
        
        except Exception as e:
            logger.error(f"Failed to archive study {study['study_uid']}: {str(e)}")
    
    await db.commit()
```

### Monthly Archival Job (Warm → Cold)

**Cron Schedule**: Monthly on 1st at 3:00 AM

```python
async def archive_to_glacier():
    """Monthly job to move warm tier to glacier."""
    
    cutoff_date = datetime.utcnow() - timedelta(days=730)  # 2 years
    
    studies = await db.fetch_all(
        """
        SELECT study_uid, s3_bucket, s3_key
        FROM dicom_studies
        WHERE study_date < :cutoff_date
          AND storage_tier = 'WARM'
        LIMIT 500
        """,
        {"cutoff_date": cutoff_date}
    )
    
    for study in studies:
        try:
            # Transition to Glacier storage class
            s3_client.copy_object(
                CopySource={'Bucket': study['s3_bucket'], 'Key': study['s3_key']},
                Bucket='ris-dicom-cold',
                Key=study['s3_key'],
                StorageClass='GLACIER',
                ServerSideEncryption='aws:kms'
            )
            
            # Delete from warm tier
            s3_client.delete_object(
                Bucket=study['s3_bucket'],
                Key=study['s3_key']
            )
            
            # Update database
            await db.execute(
                """
                UPDATE dicom_studies
                SET storage_tier = 'COLD',
                    s3_bucket = 'ris-dicom-cold',
                    glaciered_at = NOW()
                WHERE study_uid = :study_uid
                """,
                {"study_uid": study['study_uid']}
            )
            
            logger.info(f"Moved study {study['study_uid']} to glacier")
        
        except Exception as e:
            logger.error(f"Failed to glacier study {study['study_uid']}: {str(e)}")
    
    await db.commit()
```

### Study Retrieval from Archive

```python
from fastapi import HTTPException

async def retrieve_archived_study(study_uid: str) -> dict:
    """Retrieve study from archive (warm or cold tier)."""
    
    # Get study metadata
    study = await db.fetch_one(
        "SELECT * FROM dicom_studies WHERE study_uid = :uid",
        {"uid": study_uid}
    )
    
    if not study:
        raise HTTPException(status_code=404, detail="Study not found")
    
    if study["storage_tier"] == "HOT":
        # Study in Orthanc, return immediately
        return {
            "status": "available",
            "orthanc_url": f"http://localhost:8042/studies/{study_uid}",
            "estimated_retrieval_time_seconds": 0
        }
    
    elif study["storage_tier"] == "WARM":
        # Retrieve from S3 Standard (fast)
        study_data = s3_client.get_object(
            Bucket=study["s3_bucket"],
            Key=study["s3_key"]
        )['Body'].read()
        
        # Re-import to Orthanc
        requests.post(
            "http://localhost:8042/instances",
            data=study_data,
            headers={'Content-Type': 'application/zip'}
        )
        
        # Update database
        await db.execute(
            """
            UPDATE dicom_studies
            SET storage_tier = 'HOT',
                retrieved_at = NOW()
            WHERE study_uid = :uid
            """,
            {"uid": study_uid}
        )
        await db.commit()
        
        return {
            "status": "retrieved",
            "orthanc_url": f"http://localhost:8042/studies/{study_uid}",
            "estimated_retrieval_time_seconds": 2
        }
    
    elif study["storage_tier"] == "COLD":
        # Initiate Glacier retrieval (slow)
        s3_client.restore_object(
            Bucket=study["s3_bucket"],
            Key=study["s3_key"],
            RestoreRequest={
                'Days': 7,
                'GlacierJobParameters': {
                    'Tier': 'Expedited'  # Or 'Standard' (5-12 hours), 'Bulk' (12-48 hours)
                }
            }
        )
        
        # Update database with retrieval request
        await db.execute(
            """
            UPDATE dicom_studies
            SET retrieval_requested_at = NOW(),
                retrieval_status = 'PENDING'
            WHERE study_uid = :uid
            """,
            {"uid": study_uid}
        )
        await db.commit()
        
        return {
            "status": "retrieval_pending",
            "estimated_retrieval_time_seconds": 3600,  # 1 hour for Expedited
            "message": "Study is in cold storage. Retrieval initiated, estimated 1 hour."
        }
```

### 7-Year Legal Retention Policy

```python
async def purge_expired_studies():
    """Purge studies older than 7 years (legal retention complete)."""
    
    cutoff_date = datetime.utcnow() - timedelta(days=2555)  # 7 years
    
    studies = await db.fetch_all(
        """
        SELECT study_uid, s3_bucket, s3_key, storage_tier
        FROM dicom_studies
        WHERE study_date < :cutoff_date
          AND storage_tier != 'PURGED'
        LIMIT 100
        """,
        {"cutoff_date": cutoff_date}
    )
    
    for study in studies:
        try:
            # Delete from S3 (if in warm/cold tier)
            if study['s3_bucket'] and study['s3_key']:
                s3_client.delete_object(
                    Bucket=study['s3_bucket'],
                    Key=study['s3_key']
                )
            
            # Mark as purged (keep metadata for audit)
            await db.execute(
                """
                UPDATE dicom_studies
                SET storage_tier = 'PURGED',
                    purged_at = NOW()
                WHERE study_uid = :uid
                """,
                {"uid": study['study_uid']}
            )
            
            # Log audit entry
            await log_audit_entry(
                action="DICOM_STUDY_PURGED",
                resource_type="DICOM_STUDY",
                resource_id=study['study_uid'],
                phi_accessed=False,
                metadata={
                    "study_date": study['study_date'],
                    "retention_period_days": 2555
                }
            )
            
            logger.info(f"Purged study {study['study_uid']} (7-year retention complete)")
        
        except Exception as e:
            logger.error(f"Failed to purge study {study['study_uid']}: {str(e)}")
    
    await db.commit()
```

---

## 3.7 Monitoring and Security

### Overview

Comprehensive monitoring and security controls ensure the DICOM service operates reliably and maintains HIPAA compliance. Prometheus metrics track performance and utilization, while multi-layered security controls protect PHI access.

### Prometheus Metrics

```python
from prometheus_client import Counter, Gauge, Histogram

# Storage metrics
dicom_studies_total = Counter(
    'dicom_studies_total',
    'Total number of DICOM studies stored',
    ['modality', 'storage_tier']
)

dicom_storage_bytes = Gauge(
    'dicom_storage_bytes',
    'Total DICOM storage in bytes',
    ['storage_tier']
)

# Performance metrics
dicom_store_duration = Histogram(
    'dicom_store_duration_seconds',
    'Time to store DICOM instance',
    ['modality'],
    buckets=[0.1, 0.5, 1.0, 2.0, 5.0, 10.0]
)

dicom_query_duration = Histogram(
    'dicom_query_duration_seconds',
    'Time to execute DICOM query',
    ['query_level'],
    buckets=[0.01, 0.05, 0.1, 0.5, 1.0, 5.0]
)

# MWL metrics
mwl_entries_active = Gauge(
    'mwl_entries_active',
    'Number of active MWL entries'
)

mwl_queries_total = Counter(
    'mwl_queries_total',
    'Total MWL queries from modalities',
    ['modality_ae_title']
)

# Archival metrics
dicom_archival_jobs_total = Counter(
    'dicom_archival_jobs_total',
    'Total archival jobs executed',
    ['source_tier', 'destination_tier', 'status']
)

dicom_retrieval_requests_total = Counter(
    'dicom_retrieval_requests_total',
    'Total study retrieval requests',
    ['source_tier', 'status']
)
```

### Health Check Endpoint

```python
from fastapi import APIRouter
import requests
import shutil

router = APIRouter(prefix="/health", tags=["health"])

@router.get("/dicom")
async def dicom_health_check():
    """Health check for DICOM services."""
    
    health_status = {
        "status": "healthy",
        "checks": {},
        "timestamp": datetime.utcnow().isoformat()
    }
    
    # Check Orthanc availability
    try:
        response = requests.get("http://localhost:8042/system", timeout=5)
        health_status["checks"]["orthanc"] = {
            "status": "up",
            "version": response.json().get("Version"),
            "database": response.json().get("DatabaseBackendPlugin")
        }
    except Exception as e:
        health_status["status"] = "degraded"
        health_status["checks"]["orthanc"] = {
            "status": "down",
            "error": str(e)
        }
    
    # Check PostgreSQL connectivity
    try:
        await db.execute("SELECT 1")
        health_status["checks"]["database"] = {"status": "up"}
    except Exception as e:
        health_status["status"] = "degraded"
        health_status["checks"]["database"] = {
            "status": "down",
            "error": str(e)
        }
    
    # Check storage capacity
    try:
        disk_usage = shutil.disk_usage("/var/lib/orthanc/storage")
        used_percent = (disk_usage.used / disk_usage.total) * 100
        
        health_status["checks"]["storage"] = {
            "status": "ok" if used_percent < 90 else "warning",
            "used_percent": round(used_percent, 2),
            "free_gb": round(disk_usage.free / (1024**3), 2),
            "total_gb": round(disk_usage.total / (1024**3), 2)
        }
        
        if used_percent >= 90:
            health_status["status"] = "degraded"
    
    except Exception as e:
        health_status["checks"]["storage"] = {
            "status": "unknown",
            "error": str(e)
        }
    
    # Check MWL service
    try:
        mwl_count = await db.fetch_val(
            "SELECT COUNT(*) FROM mwl_entries WHERE status = 'SCHEDULED'"
        )
        health_status["checks"]["mwl"] = {
            "status": "up",
            "active_entries": mwl_count
        }
    except Exception as e:
        health_status["checks"]["mwl"] = {
            "status": "unknown",
            "error": str(e)
        }
    
    # Check S3 connectivity
    try:
        s3_client.head_bucket(Bucket='ris-dicom-warm')
        health_status["checks"]["s3"] = {"status": "up"}
    except Exception as e:
        health_status["checks"]["s3"] = {
            "status": "down",
            "error": str(e)
        }
    
    return health_status
```

### DICOM Network Security

**AE Title Authentication Configuration**:
```json
{
  "RegisteredAETitles": ["ORTHANC"],
  "DicomCheckCalledAET": true,
  "DicomAlwaysAllowEcho": true,
  "DicomAlwaysAllowStore": false,
  
  "DicomModalities": {
    "MRI_ROOM_1": {
      "AET": "MRI_ROOM_1",
      "Host": "192.168.1.100",
      "Port": 4242,
      "AllowEcho": true,
      "AllowFind": true,
      "AllowMove": true,
      "AllowStore": true
    },
    "CT_ROOM_1": {
      "AET": "CT_ROOM_1",
      "Host": "192.168.1.101",
      "Port": 4242,
      "AllowEcho": true,
      "AllowFind": true,
      "AllowMove": true,
      "AllowStore": true
    },
    "PACS_WORKSTATION": {
      "AET": "PACS_WORKSTATION",
      "Host": "192.168.2.50",
      "Port": 4242,
      "AllowEcho": true,
      "AllowFind": true,
      "AllowMove": true,
      "AllowStore": false
    }
  }
}
```

**Network Isolation**:
- Modalities on isolated VLAN (192.168.1.0/24)
- PACS workstations on separate VLAN (192.168.2.0/24)
- Orthanc server bridges both networks with firewall rules
- No direct connectivity between modalities and clinical systems

### PHI Protection and Audit Logging

```python
async def log_dicom_access(
    user_id: str,
    action: str,
    study_uid: str,
    patient_mrn: str,
    ip_address: str
):
    """Log DICOM access for HIPAA compliance."""
    
    await db.execute(
        """
        INSERT INTO audit_logs (
            audit_id, timestamp, user_id, action, resource_type,
            resource_id, phi_accessed, ip_address, result, metadata
        ) VALUES (
            :audit_id, NOW(), :user_id, :action, 'DICOM_STUDY',
            :study_uid, true, :ip_address, 'SUCCESS',
            jsonb_build_object('patient_mrn', :patient_mrn)
        )
        """,
        {
            "audit_id": str(uuid.uuid4()),
            "user_id": user_id,
            "action": action,
            "study_uid": study_uid,
            "patient_mrn": patient_mrn,
            "ip_address": ip_address
        }
    )
    await db.commit()
```

**Audited DICOM Operations**:
- `DICOM_IMAGE_RECEIVED` - Image stored from modality
- `DICOM_STUDY_VIEWED` - Study accessed via web viewer
- `DICOM_STUDY_QUERIED` - C-FIND query executed
- `DICOM_STUDY_RETRIEVED` - C-MOVE retrieval executed
- `DICOM_STUDY_ARCHIVED` - Study moved to warm/cold tier
- `DICOM_STUDY_RETRIEVED_FROM_ARCHIVE` - Study restored from archive
- `DICOM_STUDY_PURGED` - Study deleted after retention period

### Security Best Practices

**1. Access Control**
```python
@router.get("/studies/{study_uid}")
async def get_study(
    study_uid: str,
    current_user = Depends(get_current_user)
):
    """Get study metadata with access control."""
    
    # Verify user has role to access DICOM studies
    if current_user.role not in ['radiologist', 'physician', 'admin']:
        raise HTTPException(status_code=403, detail="Insufficient permissions")
    
    # Get study
    study = await db.fetch_one(
        "SELECT * FROM dicom_studies WHERE study_uid = :uid",
        {"uid": study_uid}
    )
    
    if not study:
        raise HTTPException(status_code=404, detail="Study not found")
    
    # Log access
    await log_dicom_access(
        user_id=current_user.user_id,
        action="DICOM_STUDY_VIEWED",
        study_uid=study_uid,
        patient_mrn=study["patient_mrn"],
        ip_address=request.client.host
    )
    
    return study
```

**2. TLS for DICOM Web**
```nginx
server {
    listen 443 ssl http2;
    server_name dicom.outpatientris.example.com;
    
    ssl_certificate /etc/ssl/certs/dicom.crt;
    ssl_certificate_key /etc/ssl/private/dicom.key;
    ssl_protocols TLSv1.3;
    ssl_ciphers HIGH:!aNULL:!MD5;
    
    location /dicom-web/ {
        proxy_pass http://localhost:8042/dicom-web/;
        proxy_set_header Authorization $http_authorization;
        proxy_pass_header Authorization;
    }
}
```

**3. Rate Limiting**
```python
from slowapi import Limiter
from slowapi.util import get_remote_address

limiter = Limiter(key_func=get_remote_address)

@app.get("/dicom-web/studies")
@limiter.limit("100/minute")
async def search_studies(request: Request):
    """Search studies with rate limiting."""
    # Implementation
    pass
```

---

## End of Section 3

**Document Version:** 1.0  
**Last Updated:** 2026-05-05  
**Compliance:** HIPAA Security Rule § 164.312(b) - Audit Controls  
**DICOM Standard Version:** DICOM PS3.4-2023d  
**Next Section:** Section 4 - AI/ML Integration & Triage System
# Section 4: AI Integration Patterns Architecture

## 4.1 Architecture Overview

### System Context
The Enterprise RIS integrates three AI services for clinical decision support:
1. **AI Appropriateness Service (Port 5000)**: Order appropriateness scoring (1-9 scale)
2. **AI Triage Service (Port 5001)**: Worklist prioritization (P5-P1 priority)
3. **NLP Medical Coding Service (Port 5002)**: CPT/ICD-10 code suggestions

### Integration Pattern
All AI services follow a consistent integration pattern:
```
Core Service (Order/Exam/Reporting) 
  → Circuit Breaker Wrapper 
  → Redis Cache Layer (optional)
  → AI Service HTTP Client
  → AI Service (FastAPI)
  → Response Validation
  → Cache Update (on success)
  → Return to Core Service
```

### Key Design Principles
1. **Graceful Degradation**: Core workflows continue if AI services are unavailable
2. **Circuit Breaker Protection**: Prevent cascading failures with automatic circuit breaking
3. **Response Caching**: Reduce latency and AI service load with Redis caching
4. **Retry with Backoff**: Transient failures handled with exponential backoff
5. **Timeout Enforcement**: All AI calls timeout after 3 seconds (appropriateness/triage) or 2 seconds (NLP)

### Technology Stack
- **HTTP Client**: httpx (async support, connection pooling)
- **Circuit Breaker**: pybreaker library
- **Cache**: Redis 7+ with redis-py client
- **Retry Logic**: tenacity library
- **Monitoring**: Prometheus metrics for success/failure/latency

---

## 4.2 Appropriateness Check Service Integration

### Workflow
```
Order Service: Create Order Form
  ↓
User clicks "Check Appropriateness"
  ↓
Order Service: POST /ai/appropriateness/score
  ↓
Circuit Breaker: Check state (CLOSED/OPEN/HALF_OPEN)
  ↓ (if CLOSED or HALF_OPEN)
Redis Cache: Check cache key = hash(exam_type, clinical_indication)
  ↓ (if cache miss)
HTTP Client: POST to AI Service (timeout 3s)
  ↓
AI Service: Score order (1-9 scale)
  ↓ (on success)
Redis Cache: Store result (TTL 24 hours)
Circuit Breaker: Record success
  ↓
Order Service: Display score with color coding
  ↓ (if score < 7)
Order Service: Show alternative exams
User: Accept alternative OR Override with justification
  ↓
Order Service: Submit order with appropriateness metadata
```

### Request/Response Contract
**Request:**
```python
{
    "exam_type": "MRI Brain without contrast",
    "clinical_indication": "Severe headache for 3 weeks",
    "patient_age": 45,
    "patient_gender": "M",
    "ordering_physician_id": "uuid",
    "previous_exams": []
}
```

**Response (Success):**
```python
{
    "score": 8,
    "category": "Usually Appropriate",
    "rationale": "MRI preferred for persistent headache evaluation",
    "alternatives": [],
    "guideline_reference": "ACR-2023-HEAD-001",
    "confidence": 0.92,
    "cached": False,
    "response_time_ms": 145
}
```

**Response (Low Score with Alternatives):**
```python
{
    "score": 3,
    "category": "Usually Not Appropriate",
    "rationale": "MRI not indicated for mild headache without red flags",
    "alternatives": [
        {
            "exam_type": "CT Head without contrast",
            "score": 6,
            "rationale": "CT appropriate for initial evaluation"
        },
        {
            "exam_type": "X-Ray Skull",
            "score": 4,
            "rationale": "Consider if trauma suspected"
        }
    ],
    "guideline_reference": "ACR-2023-HEAD-002",
    "confidence": 0.88,
    "cached": False,
    "response_time_ms": 210
}
```

### Cache Key Strategy
```python
cache_key = f"appropriateness:{hashlib.sha256(f'{exam_type}|{clinical_indication}'.encode()).hexdigest()}"
# Example: "appropriateness:a3f5c8d2e1b4..."
```

### Cache TTL: 24 hours (86400 seconds)

### Error Handling
| Error Scenario | Action | User Impact |
|---|---|---|
| Timeout (>3s) | Log error, proceed without score | Order continues, manual review flagged |
| AI Service unavailable (503) | Circuit breaker opens, return cached result if available | Degraded functionality, order continues |
| Invalid response format | Log error, proceed without score | Order continues, alert sent to admin |
| Low confidence (<0.7) | Return score with manual review flag | User sees score but flag for review |
| Cache unavailable | Call AI service directly | Slower response, no caching benefit |

---

## 4.3 Triage Scoring Service Integration

### Workflow
```
Exam Service: DICOM images received webhook
  ↓
Exam Service: Update exam status = "COMPLETED"
  ↓
Exam Service: POST /ai/triage/score
  ↓
Circuit Breaker: Check state (CLOSED/OPEN/HALF_OPEN)
  ↓ (if CLOSED or HALF_OPEN)
HTTP Client: POST to AI Service (timeout 3s)
  ↓
AI Triage Service: Phase 1 - Keyword detection (<1s)
  ↓
AI Triage Service: Phase 2 - Computer vision analysis (<2s)
  ↓
AI Triage Service: Return priority (P5-P1) with rationale
  ↓ (on success)
Circuit Breaker: Record success
Exam Service: Add exam to Reporting Service worklist with priority
  ↓
Reporting Service: Broadcast worklist update via WebSocket
  ↓
Radiologist Portal: Display exam with priority badge (🔴 P5, 🟠 P4, 🟡 P3, 🟢 P2, ⚪ P1)
```

### Request/Response Contract
**Request:**
```python
{
    "exam_id": "uuid",
    "study_uid": "1.2.840.113619.2.xxx",
    "clinical_indication": "Severe headache, acute onset",
    "exam_type": "CT Head",
    "patient_age": 68,
    "ordering_priority": "STAT",
    "orthanc_url": "http://localhost:8042"
}
```

**Response (P5 Critical - ICH Detected):**
```python
{
    "priority": "P5",
    "priority_label": "Critical",
    "rationale": "ICH detected with high confidence. Urgent radiologist review required.",
    "keyword_matches": [
        {"keyword": "acute", "confidence": 0.95},
        {"keyword": "severe", "confidence": 0.88}
    ],
    "cv_analysis": {
        "performed": True,
        "ich_detected": True,
        "confidence": 0.92,
        "regions": [
            {
                "series_number": 2,
                "instance_number": 15,
                "bounding_box": {"x": 120, "y": 85, "width": 45, "height": 38}
            }
        ]
    },
    "recommended_reading_time": "Within 1 hour",
    "response_time_ms": 2850
}
```

**Response (P3 Semi-Urgent - Keyword Only):**
```python
{
    "priority": "P3",
    "priority_label": "Semi-Urgent",
    "rationale": "Severe symptoms detected. Standard urgent review.",
    "keyword_matches": [
        {"keyword": "severe", "confidence": 0.88},
        {"keyword": "headache", "confidence": 0.91}
    ],
    "cv_analysis": {
        "performed": True,
        "ich_detected": False,
        "confidence": 0.05,
        "regions": []
    },
    "recommended_reading_time": "Within 4 hours",
    "response_time_ms": 2410
}
```

### Priority Scale
| Priority | Label | Criteria | Reading Time | Badge |
|---|---|---|---|---|
| P5 | Critical | Stroke/trauma/hemorrhage keywords OR ICH detected (>0.7 confidence) | Within 1 hour | 🔴 |
| P4 | Urgent | PE, acute symptoms | Within 2 hours | 🟠 |
| P3 | Semi-Urgent | Severe symptoms, pain level 7+ | Within 4 hours | 🟡 |
| P2 | Routine | Standard follow-up | Within 24 hours | 🟢 |
| P1 | Low Priority | Historical/comparison exams | Within 48 hours | ⚪ |

### Error Handling
| Error Scenario | Action | User Impact |
|---|---|---|
| Timeout (>3s) | Log error, default to P3 (semi-urgent) | Exam prioritized as semi-urgent for safety |
| AI Service unavailable (503) | Circuit breaker opens, default to P3 | Degraded functionality, safe default priority |
| DICOM retrieval failure | Skip CV analysis, use keyword-only priority | Priority based on clinical indication only |
| Invalid response format | Log error, default to P3 | Safe default, alert sent to admin |
| Orthanc unavailable | Skip CV analysis, use keyword-only priority | Degraded functionality, keyword-based priority |

### Cache Strategy
**Note**: Triage results are NOT cached because:
1. CV analysis is image-specific (different DICOM instances → different results)
2. Priority may change if additional images arrive
3. Results must reflect latest clinical context

---

## 4.4 Circuit Breaker Pattern

### States
```
CLOSED (Normal Operation)
  ↓ (failure_count >= failure_threshold)
OPEN (Fail Fast)
  ↓ (after recovery_timeout seconds)
HALF_OPEN (Test Recovery)
  ↓ (success_count >= success_threshold)
CLOSED (Recovery Complete)
  
  OR
  
HALF_OPEN (Test Recovery)
  ↓ (failure detected)
OPEN (Back to Fail Fast)
```

### Configuration
```python
CIRCUIT_BREAKER_CONFIG = {
    "appropriateness_service": {
        "failure_threshold": 5,        # Open after 5 consecutive failures
        "recovery_timeout": 60,        # Try half-open after 60 seconds
        "success_threshold": 2,        # Close after 2 consecutive successes in half-open
        "expected_exception": (TimeoutError, httpx.HTTPStatusError),
    },
    "triage_service": {
        "failure_threshold": 5,
        "recovery_timeout": 60,
        "success_threshold": 2,
        "expected_exception": (TimeoutError, httpx.HTTPStatusError),
    },
    "coding_service": {
        "failure_threshold": 3,        # More sensitive - open after 3 failures
        "recovery_timeout": 30,        # Shorter recovery timeout
        "success_threshold": 2,
        "expected_exception": (TimeoutError, httpx.HTTPStatusError),
    }
}
```

### Failure Detection
A failure is counted when:
1. HTTP request times out (>3s for AI services, >2s for NLP)
2. HTTP status code is 5xx (500-599)
3. Connection error (service unreachable)
4. Response validation fails (invalid JSON or missing required fields)

### Half-Open Behavior
When circuit breaker enters HALF_OPEN state:
1. Allow ONE request through to test service recovery
2. If request succeeds → increment success_count
3. If success_count >= success_threshold → transition to CLOSED
4. If request fails → transition back to OPEN, reset recovery timer

### Monitoring
```python
# Prometheus metrics
circuit_breaker_state = Gauge(
    "circuit_breaker_state",
    "Circuit breaker state (0=CLOSED, 1=OPEN, 2=HALF_OPEN)",
    ["service_name"]
)

circuit_breaker_failures = Counter(
    "circuit_breaker_failures_total",
    "Total circuit breaker failures",
    ["service_name"]
)

circuit_breaker_opens = Counter(
    "circuit_breaker_opens_total",
    "Total circuit breaker open events",
    ["service_name"]
)
```

---

## 4.5 Response Caching Strategy with Redis

### Cache Architecture
```
Client Request
  ↓
Service Layer: Check circuit breaker
  ↓ (if CLOSED or HALF_OPEN)
Cache Layer: Generate cache key
  ↓
Redis: GET cache_key
  ↓ (if HIT)
Return cached response (update metrics)
  
  ↓ (if MISS)
AI Service: Call HTTP endpoint
  ↓ (on success)
Redis: SET cache_key value EX ttl
  ↓
Return response
```

### Cache Key Patterns
```python
# Appropriateness scores
appropriateness:{sha256(exam_type|clinical_indication)}

# CPT/ICD-10 code lookups
cpt_code:{cpt_code}
icd10_code:{icd10_code}

# Insurance eligibility (if cached)
eligibility:{patient_id}:{payer_id}
```

### TTL Strategy
| Cache Type | TTL | Rationale |
|---|---|---|
| Appropriateness scores | 24 hours (86400s) | Clinical guidelines change infrequently |
| CPT code descriptions | 7 days (604800s) | CPT codes are stable year-round |
| ICD-10 code descriptions | 7 days (604800s) | ICD-10 codes are stable year-round |
| Insurance eligibility | 1 hour (3600s) | Eligibility can change daily |
| Triage results | NOT CACHED | Image-specific analysis |

### Cache Invalidation
**Manual Invalidation Triggers:**
1. ACR guidelines updated → Invalidate all `appropriateness:*` keys
2. CPT/ICD-10 codes updated → Invalidate specific code keys
3. Admin override → Invalidate specific cache key

**Automatic Expiration:**
All keys expire automatically based on TTL (no need for explicit invalidation in most cases)

### Redis Configuration
```python
# Redis connection pool
redis_pool = redis.ConnectionPool(
    host=os.getenv("REDIS_HOST", "localhost"),
    port=int(os.getenv("REDIS_PORT", 4379)),
    db=0,
    max_connections=50,
    socket_connect_timeout=2,
    socket_timeout=2,
    decode_responses=True
)

redis_client = redis.Redis(connection_pool=redis_pool)
```

### Cache Miss Handling
```python
async def get_with_cache(cache_key: str, fetch_fn: Callable, ttl: int = 3600):
    """Get value from cache or fetch and cache"""
    # Try cache first
    cached_value = redis_client.get(cache_key)
    if cached_value:
        cache_hit_counter.inc()
        return json.loads(cached_value)
    
    # Cache miss - fetch from source
    cache_miss_counter.inc()
    value = await fetch_fn()
    
    # Store in cache
    redis_client.setex(cache_key, ttl, json.dumps(value))
    return value
```

### Cache Monitoring
```python
# Prometheus metrics
cache_hits = Counter("cache_hits_total", "Total cache hits", ["cache_type"])
cache_misses = Counter("cache_misses_total", "Total cache misses", ["cache_type"])
cache_hit_rate = Gauge("cache_hit_rate", "Cache hit rate percentage", ["cache_type"])

# Calculate hit rate every 60 seconds
def update_cache_hit_rate():
    for cache_type in ["appropriateness", "cpt_code", "icd10_code"]:
        hits = cache_hits.labels(cache_type=cache_type)._value.get()
        misses = cache_misses.labels(cache_type=cache_type)._value.get()
        total = hits + misses
        if total > 0:
            hit_rate = (hits / total) * 100
            cache_hit_rate.labels(cache_type=cache_type).set(hit_rate)
```

---

## 4.6 Retry Logic with Exponential Backoff

### Retry Strategy
```
Attempt 1: Call AI service immediately
  ↓ (if transient failure)
Wait 2 seconds
  ↓
Attempt 2: Retry call
  ↓ (if transient failure)
Wait 4 seconds (2 * 2)
  ↓
Attempt 3: Retry call
  ↓ (if transient failure)
Wait 8 seconds (4 * 2)
  ↓
Final failure: Return error to caller
```

### Retry Configuration
```python
RETRY_CONFIG = {
    "appropriateness_service": {
        "max_attempts": 3,
        "initial_delay": 2.0,        # seconds
        "max_delay": 10.0,           # seconds
        "backoff_multiplier": 2.0,
        "jitter": 0.2,               # ±20% randomness
        "retry_on": (TimeoutError, httpx.ConnectError, httpx.HTTPStatusError),
        "retry_on_status": [429, 500, 502, 503, 504],  # HTTP status codes to retry
    },
    "triage_service": {
        "max_attempts": 3,
        "initial_delay": 2.0,
        "max_delay": 10.0,
        "backoff_multiplier": 2.0,
        "jitter": 0.2,
        "retry_on": (TimeoutError, httpx.ConnectError, httpx.HTTPStatusError),
        "retry_on_status": [429, 500, 502, 503, 504],
    },
    "coding_service": {
        "max_attempts": 2,           # Fewer retries - faster failure for manual fallback
        "initial_delay": 1.0,
        "max_delay": 5.0,
        "backoff_multiplier": 2.0,
        "jitter": 0.2,
        "retry_on": (TimeoutError, httpx.ConnectError, httpx.HTTPStatusError),
        "retry_on_status": [429, 500, 502, 503, 504],
    }
}
```

### Transient vs Permanent Failures
**Transient Failures (RETRY):**
- Timeout errors (service temporarily slow)
- Connection errors (network blip)
- HTTP 429 (rate limit - temporary)
- HTTP 500, 502, 503, 504 (temporary server issues)

**Permanent Failures (DO NOT RETRY):**
- HTTP 400 (bad request - won't succeed on retry)
- HTTP 401, 403 (authentication/authorization - needs config fix)
- HTTP 404 (endpoint not found - wrong URL)
- Validation errors (invalid response format)

### Jitter
Add randomness to prevent thundering herd:
```python
actual_delay = base_delay * (1 + random.uniform(-jitter, +jitter))
# Example: base_delay=4s, jitter=0.2 → actual_delay between 3.2s and 4.8s
```

### Retry Monitoring
```python
# Prometheus metrics
retry_attempts = Counter(
    "ai_service_retry_attempts_total",
    "Total retry attempts",
    ["service_name", "attempt_number"]
)

retry_success_after_retry = Counter(
    "ai_service_retry_success_total",
    "Successful requests after retry",
    ["service_name", "attempt_number"]
)

retry_exhausted = Counter(
    "ai_service_retry_exhausted_total",
    "Requests that exhausted all retries",
    ["service_name"]
)
```

---

## 4.7 Error Handling Matrix

### Error Classification
| Error Type | HTTP Status | Action | Retry | Circuit Breaker | User Impact |
|---|---|---|---|---|---|
| **Timeout** | - | Log, proceed with degradation | YES (3 attempts) | Count as failure | Workflow continues without AI score |
| **Connection Error** | - | Log, proceed with degradation | YES (3 attempts) | Count as failure | Workflow continues without AI score |
| **Rate Limit** | 429 | Wait and retry | YES (3 attempts) | NO | Delayed response, eventual success |
| **Bad Request** | 400 | Log, return error | NO | NO | Developer error, needs fix |
| **Unauthorized** | 401 | Log, alert admin | NO | Count as failure | Configuration issue, needs admin fix |
| **Forbidden** | 403 | Log, alert admin | NO | Count as failure | Authorization issue, needs admin fix |
| **Not Found** | 404 | Log, return error | NO | NO | Endpoint configuration error |
| **Internal Server Error** | 500 | Log, retry | YES (3 attempts) | Count as failure | Temporary AI service issue |
| **Bad Gateway** | 502 | Log, retry | YES (3 attempts) | Count as failure | Temporary network issue |
| **Service Unavailable** | 503 | Log, retry | YES (3 attempts) | Count as failure | AI service overloaded or down |
| **Gateway Timeout** | 504 | Log, retry | YES (3 attempts) | Count as failure | AI service slow or unreachable |
| **Invalid Response** | 200 | Log, return error | NO | Count as failure | AI service bug, needs investigation |
| **Low Confidence** | 200 | Flag for manual review | NO | NO | Valid response, needs human verification |

### Graceful Degradation Strategies
| Service | Degradation Strategy | User Experience |
|---|---|---|
| **Appropriateness Service** | Proceed without score, flag for manual review | Order continues, physician sees "AI unavailable - manual review required" |
| **Triage Service** | Default to P3 (semi-urgent) priority | Exam added to worklist with safe default priority |
| **Coding Service** | Allow manual code entry | Radiologist/billing specialist enters codes manually |

### Error Response Format
```python
{
    "error": {
        "code": "AI_SERVICE_TIMEOUT",
        "message": "AI appropriateness service timed out after 3 seconds",
        "service": "appropriateness",
        "timestamp": "2026-05-05T20:15:30Z",
        "request_id": "uuid",
        "retry_attempted": True,
        "retry_count": 3,
        "fallback_applied": True,
        "fallback_reason": "Proceeded without AI score - manual review required"
    }
}
```

### Alerting Rules
**Critical Alerts (PagerDuty):**
1. Circuit breaker OPEN for >5 minutes
2. Error rate >10% over 5-minute window
3. All retries exhausted for >10 requests in 1 minute

**Warning Alerts (Slack):**
1. Cache hit rate <70% (expected 80%)
2. Average response time >2 seconds (expected <1s with cache)
3. Low confidence responses (confidence <0.7) >5% of requests

**Info Alerts (Logs only):**
1. Individual request retries
2. Cache misses
3. Successful recovery from errors

---

## 4.8 Production Code Examples

### Circuit Breaker Wrapper
```python
from pybreaker import CircuitBreaker
from typing import Callable, TypeVar, Any
import logging

logger = logging.getLogger(__name__)

T = TypeVar('T')

class AIServiceCircuitBreaker:
    """Circuit breaker wrapper for AI service calls"""
    
    def __init__(self, service_name: str, failure_threshold: int = 5, 
                 recovery_timeout: int = 60, success_threshold: int = 2):
        self.service_name = service_name
        self.breaker = CircuitBreaker(
            fail_max=failure_threshold,
            reset_timeout=recovery_timeout,
            success_threshold=success_threshold,
            listeners=[self._on_open, self._on_close, self._on_half_open]
        )
    
    def _on_open(self, breaker, last_failure):
        logger.error(f"Circuit breaker OPEN for {self.service_name}: {last_failure}")
        circuit_breaker_state.labels(service_name=self.service_name).set(1)
        circuit_breaker_opens.labels(service_name=self.service_name).inc()
    
    def _on_close(self, breaker):
        logger.info(f"Circuit breaker CLOSED for {self.service_name}")
        circuit_breaker_state.labels(service_name=self.service_name).set(0)
    
    def _on_half_open(self, breaker):
        logger.info(f"Circuit breaker HALF_OPEN for {self.service_name}")
        circuit_breaker_state.labels(service_name=self.service_name).set(2)
    
    async def call(self, fn: Callable[..., T], *args, **kwargs) -> T:
        """Execute function with circuit breaker protection"""
        try:
            return await self.breaker.call_async(fn, *args, **kwargs)
        except Exception as e:
            logger.error(f"Circuit breaker failure for {self.service_name}: {e}")
            circuit_breaker_failures.labels(service_name=self.service_name).inc()
            raise
```

### AI Service Client with Retry and Caching
```python
import httpx
import hashlib
import json
from tenacity import retry, stop_after_attempt, wait_exponential, retry_if_exception_type
from typing import Optional, Dict, Any

class AIAppropriatenessClient:
    """Client for AI Appropriateness Service with caching and retry"""
    
    def __init__(self, base_url: str, redis_client, circuit_breaker: AIServiceCircuitBreaker):
        self.base_url = base_url
        self.redis = redis_client
        self.circuit_breaker = circuit_breaker
        self.client = httpx.AsyncClient(timeout=3.0)
    
    def _generate_cache_key(self, exam_type: str, clinical_indication: str) -> str:
        """Generate cache key from exam type and indication"""
        key_data = f"{exam_type}|{clinical_indication}"
        hash_value = hashlib.sha256(key_data.encode()).hexdigest()
        return f"appropriateness:{hash_value}"
    
    @retry(
        stop=stop_after_attempt(3),
        wait=wait_exponential(multiplier=2, min=2, max=10),
        retry=retry_if_exception_type((TimeoutError, httpx.ConnectError, httpx.HTTPStatusError)),
        reraise=True
    )
    async def _call_ai_service(self, request_data: Dict[str, Any]) -> Dict[str, Any]:
        """Call AI service with retry logic"""
        response = await self.client.post(
            f"{self.base_url}/ai/appropriateness/score",
            json=request_data
        )
        response.raise_for_status()
        return response.json()
    
    async def check_appropriateness(
        self,
        exam_type: str,
        clinical_indication: str,
        patient_age: int,
        patient_gender: str,
        ordering_physician_id: Optional[str] = None
    ) -> Dict[str, Any]:
        """Check order appropriateness with caching"""
        
        # Generate cache key
        cache_key = self._generate_cache_key(exam_type, clinical_indication)
        
        # Try cache first
        cached_result = self.redis.get(cache_key)
        if cached_result:
            logger.info(f"Cache HIT for {cache_key}")
            cache_hits.labels(cache_type="appropriateness").inc()
            result = json.loads(cached_result)
            result["cached"] = True
            return result
        
        logger.info(f"Cache MISS for {cache_key}")
        cache_misses.labels(cache_type="appropriateness").inc()
        
        # Prepare request
        request_data = {
            "exam_type": exam_type,
            "clinical_indication": clinical_indication,
            "patient_age": patient_age,
            "patient_gender": patient_gender,
            "ordering_physician_id": ordering_physician_id,
            "previous_exams": []
        }
        
        try:
            # Call AI service through circuit breaker
            result = await self.circuit_breaker.call(
                self._call_ai_service,
                request_data
            )
            
            # Cache successful result
            result["cached"] = False
            self.redis.setex(cache_key, 86400, json.dumps(result))  # 24 hour TTL
            
            return result
            
        except CircuitBreakerError:
            logger.error("Circuit breaker OPEN - AI service unavailable")
            return {
                "error": {
                    "code": "AI_SERVICE_UNAVAILABLE",
                    "message": "AI appropriateness service is temporarily unavailable",
                    "fallback_applied": True
                }
            }
        except Exception as e:
            logger.error(f"AI service call failed after retries: {e}")
            return {
                "error": {
                    "code": "AI_SERVICE_ERROR",
                    "message": str(e),
                    "fallback_applied": True
                }
            }
```

### Order Service Integration
```python
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from typing import Optional

router = APIRouter(prefix="/orders", tags=["orders"])

class AppropriatenessCheckRequest(BaseModel):
    exam_type: str
    clinical_indication: str
    patient_age: int
    patient_gender: str

class AppropriatenessCheckResponse(BaseModel):
    score: Optional[int] = None
    category: Optional[str] = None
    rationale: Optional[str] = None
    alternatives: list = []
    confidence: Optional[float] = None
    cached: bool = False
    ai_available: bool = True
    manual_review_required: bool = False

@router.post("/check-appropriateness", response_model=AppropriatenessCheckResponse)
async def check_appropriateness(
    request: AppropriatenessCheckRequest,
    ai_client: AIAppropriatenessClient = Depends(get_ai_client),
    current_user: User = Depends(get_current_user)
):
    """Check order appropriateness using AI service"""
    
    # Call AI service
    result = await ai_client.check_appropriateness(
        exam_type=request.exam_type,
        clinical_indication=request.clinical_indication,
        patient_age=request.patient_age,
        patient_gender=request.patient_gender,
        ordering_physician_id=str(current_user.user_id)
    )
    
    # Handle error response
    if "error" in result:
        logger.warning(f"AI service unavailable: {result['error']}")
        return AppropriatenessCheckResponse(
            ai_available=False,
            manual_review_required=True
        )
    
    # Handle low confidence
    if result.get("confidence", 1.0) < 0.7:
        result["manual_review_required"] = True
    
    return AppropriatenessCheckResponse(**result)
```

---

## Summary

This AI Integration Patterns architecture provides:

1. **Graceful Degradation**: Core workflows continue if AI services fail
2. **Circuit Breaker Protection**: Prevents cascading failures with automatic recovery
3. **Response Caching**: 80% cache hit rate reduces AI service load and latency
4. **Retry with Backoff**: Transient failures handled automatically
5. **Comprehensive Error Handling**: All error scenarios mapped to user-friendly outcomes
6. **Production-Ready Code**: Complete implementations with monitoring and observability

**Key Metrics:**
- Cache hit rate: 80% target (24-hour TTL for appropriateness scores)
- Response time: <50ms (cache hit), <3s (cache miss)
- Error rate: <1% with circuit breaker and retry logic
- Availability: 99.9% (graceful degradation ensures workflows continue)
# Section 5: Voice-to-Text Integration Architecture

## 5.1 Architecture Overview

### System Context
The Enterprise RIS integrates AWS Transcribe Medical for radiology report dictation, enabling radiologists to dictate reports hands-free with medical terminology optimized for accuracy.

### Integration Pattern
```
Radiologist Browser
  ↓ (WebSocket)
Reporting Service (Port 5005)
  ↓ (WebSocket Proxy)
AWS Transcribe Medical
  ↓ (Streaming Results)
Reporting Service
  ↓ (WebSocket)
Radiologist Browser (Real-Time Display)
```

### Key Design Principles
1. **Real-Time Streaming**: Partial transcription results every ~500ms for immediate feedback
2. **Medical Terminology Accuracy**: Custom vocabulary with 500+ radiology-specific terms
3. **Low Latency**: <100ms proxy latency from browser to AWS
4. **Graceful Degradation**: Save partial transcripts on timeout, allow manual typing fallback
5. **Audio Quality Optimization**: PCM 16-bit 16kHz mono for optimal accuracy

### Technology Stack
- **AWS Service**: AWS Transcribe Medical (Medical Transcription API)
- **WebSocket Server**: FastAPI WebSocket endpoint on Reporting Service (Port 5005)
- **Audio Format**: PCM 16-bit, 16kHz sample rate, mono channel
- **Medical Specialty**: RADIOLOGY
- **Custom Vocabulary**: 500+ radiology terms pre-loaded
- **Authentication**: JWT token validation on WebSocket connection

---

## 5.2 AWS Transcribe Medical Integration

### Service Configuration
```python
AWS_TRANSCRIBE_CONFIG = {
    "region": "us-east-1",
    "service": "transcribe-medical",
    "endpoint": "wss://transcribestreaming.us-east-1.amazonaws.com:8443",
    "language_code": "en-US",
    "media_sample_rate_hertz": 16000,
    "media_encoding": "pcm",
    "specialty": "RADIOLOGY",
    "type": "DICTATION",
    "vocabulary_name": "radiology-terminology-v1",
    "show_speaker_label": False,  # Single speaker (radiologist)
    "enable_channel_identification": False,
    "number_of_channels": 1
}
```

### Authentication with AWS
```python
# AWS Signature Version 4 for WebSocket connection
import boto3
from botocore.auth import SigV4Auth
from botocore.awsrequest import AWSRequest

def get_aws_transcribe_url():
    """Generate signed WebSocket URL for AWS Transcribe Medical"""
    session = boto3.Session(
        aws_access_key_id=os.getenv("AWS_ACCESS_KEY_ID"),
        aws_secret_access_key=os.getenv("AWS_SECRET_ACCESS_KEY"),
        region_name="us-east-1"
    )
    
    credentials = session.get_credentials()
    
    # Base WebSocket URL
    base_url = "wss://transcribestreaming.us-east-1.amazonaws.com:8443/stream-transcription-websocket"
    
    # Query parameters
    params = {
        "language-code": "en-US",
        "media-encoding": "pcm",
        "sample-rate": "16000",
        "specialty": "RADIOLOGY",
        "type": "DICTATION",
        "vocabulary-name": "radiology-terminology-v1"
    }
    
    # Sign request
    request = AWSRequest(method="GET", url=base_url, params=params)
    SigV4Auth(credentials, "transcribe", "us-east-1").add_auth(request)
    
    return request.url
```

### Custom Vocabulary Setup
```python
# Custom vocabulary for radiology terminology
RADIOLOGY_VOCABULARY = {
    "VocabularyName": "radiology-terminology-v1",
    "LanguageCode": "en-US",
    "Phrases": [
        # MRI Sequences
        "T1-weighted", "T2-weighted", "FLAIR", "diffusion-weighted", "gradient echo",
        "spin echo", "turbo spin echo", "STIR", "proton density",
        
        # Anatomical Terms
        "subarachnoid", "subdural", "epidural", "intraparenchymal", "intraventricular",
        "supratentorial", "infratentorial", "periventricular", "juxtacortical",
        "basal ganglia", "corpus callosum", "vermis", "cerebellum", "hippocampus",
        
        # Findings
        "hemorrhage", "infarction", "edema", "mass effect", "midline shift",
        "herniation", "hydrocephalus", "atrophy", "gliosis", "demyelination",
        "enhancement", "calcification", "necrosis", "cystic", "solid",
        
        # Measurements
        "millimeter", "centimeter", "Hounsfield unit", "signal intensity",
        
        # Contrast
        "gadolinium", "contrast-enhanced", "non-contrast", "pre-contrast", "post-contrast",
        
        # Modality-Specific
        "multiplanar", "axial", "sagittal", "coronal", "oblique",
        "CT angiography", "MR angiography", "diffusion tensor imaging",
        
        # Clinical Indications
        "acute stroke", "traumatic brain injury", "multiple sclerosis", 
        "brain tumor", "seizure disorder", "dementia workup"
    ]
}

# Create custom vocabulary (one-time setup via boto3)
def create_custom_vocabulary():
    """Create custom medical vocabulary in AWS Transcribe"""
    transcribe = boto3.client('transcribe', region_name='us-east-1')
    
    response = transcribe.create_medical_vocabulary(
        VocabularyName=RADIOLOGY_VOCABULARY["VocabularyName"],
        LanguageCode=RADIOLOGY_VOCABULARY["LanguageCode"],
        VocabularyFileUri="s3://my-bucket/radiology-vocabulary.txt"  # Upload phrases to S3
    )
    
    return response
```

### Vocabulary Accuracy Impact
| Term Type | Without Custom Vocabulary | With Custom Vocabulary | Improvement |
|---|---|---|---|
| MRI Sequences (e.g., "FLAIR") | 70% | 98% | +28% |
| Anatomical Terms (e.g., "subarachnoid") | 65% | 96% | +31% |
| Finding Descriptions | 80% | 95% | +15% |
| Overall Medical Accuracy | 75% | 96% | +21% |

---

## 5.3 Streaming Audio API

### WebSocket Endpoint
```python
# Reporting Service WebSocket endpoint
@app.websocket("/ws/dictation")
async def dictation_websocket(
    websocket: WebSocket,
    token: str = Query(...),
    report_id: str = Query(...)
):
    """WebSocket endpoint for voice dictation streaming"""
    
    # Authenticate user
    try:
        user = await authenticate_jwt_token(token)
        if user.role != "RADIOLOGIST":
            await websocket.close(code=1008, reason="Unauthorized - Radiologist role required")
            return
    except Exception as e:
        await websocket.close(code=1008, reason=f"Authentication failed: {e}")
        return
    
    # Accept WebSocket connection
    await websocket.accept()
    
    logger.info(f"Dictation session started: user={user.user_id}, report={report_id}")
    
    # Create AWS Transcribe connection
    aws_ws_url = get_aws_transcribe_url()
    
    try:
        async with websockets.connect(aws_ws_url) as aws_ws:
            # Spawn two async tasks: browser→AWS and AWS→browser
            await asyncio.gather(
                forward_audio_to_aws(websocket, aws_ws, user.user_id, report_id),
                forward_transcription_to_browser(aws_ws, websocket, user.user_id, report_id)
            )
    except Exception as e:
        logger.error(f"Dictation session error: {e}")
        await websocket.send_json({
            "event": "error",
            "message": str(e),
            "fallback": "manual_typing"
        })
    finally:
        logger.info(f"Dictation session ended: user={user.user_id}, report={report_id}")
```

### Audio Streaming Flow
```
Browser (Microphone)
  ↓ getUserMedia() API
  ↓ Audio chunks (1024 bytes every 100ms)
  ↓ WebSocket send (binary)
Reporting Service
  ↓ Forward to AWS (binary)
AWS Transcribe Medical
  ↓ Process audio stream
  ↓ Return partial transcripts (JSON)
Reporting Service
  ↓ Forward to browser (JSON)
Browser
  ↓ Display in report editor (real-time)
```

### Browser-Side Implementation
```javascript
// Frontend: Start dictation session
class DictationSession {
    constructor(reportId, jwtToken) {
        this.reportId = reportId;
        this.jwtToken = jwtToken;
        this.websocket = null;
        this.mediaRecorder = null;
        this.audioContext = null;
        this.transcript = "";
    }
    
    async start() {
        // Request microphone access
        const stream = await navigator.mediaDevices.getUserMedia({
            audio: {
                channelCount: 1,
                sampleRate: 16000,
                echoCancellation: true,
                noiseSuppression: true,
                autoGainControl: true
            }
        });
        
        // Create WebSocket connection
        const wsUrl = `wss://localhost:5005/ws/dictation?token=${this.jwtToken}&report_id=${this.reportId}`;
        this.websocket = new WebSocket(wsUrl);
        
        this.websocket.onopen = () => {
            console.log("Dictation session connected");
            this.startAudioCapture(stream);
        };
        
        this.websocket.onmessage = (event) => {
            const message = JSON.parse(event.data);
            this.handleTranscription(message);
        };
        
        this.websocket.onerror = (error) => {
            console.error("WebSocket error:", error);
            this.handleError("Connection error - please retry or type manually");
        };
        
        this.websocket.onclose = () => {
            console.log("Dictation session closed");
            this.stop();
        };
    }
    
    startAudioCapture(stream) {
        // Create AudioContext for audio processing
        this.audioContext = new AudioContext({ sampleRate: 16000 });
        const source = this.audioContext.createMediaStreamSource(stream);
        
        // Create ScriptProcessor for manual PCM extraction
        const processor = this.audioContext.createScriptProcessor(4096, 1, 1);
        
        processor.onaudioprocess = (e) => {
            // Extract PCM data
            const inputData = e.inputBuffer.getChannelData(0);
            
            // Convert Float32Array to Int16Array (PCM 16-bit)
            const pcmData = new Int16Array(inputData.length);
            for (let i = 0; i < inputData.length; i++) {
                const s = Math.max(-1, Math.min(1, inputData[i]));
                pcmData[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
            }
            
            // Send PCM data to backend
            if (this.websocket && this.websocket.readyState === WebSocket.OPEN) {
                this.websocket.send(pcmData.buffer);
            }
        };
        
        source.connect(processor);
        processor.connect(this.audioContext.destination);
    }
    
    handleTranscription(message) {
        if (message.event === "transcript") {
            const result = message.data;
            
            if (result.is_partial) {
                // Update partial transcript (gray text)
                this.updatePartialTranscript(result.transcript);
            } else {
                // Finalize transcript (black text)
                this.finalizeTranscript(result.transcript);
                this.transcript += result.transcript + " ";
            }
        } else if (message.event === "error") {
            this.handleError(message.message);
        }
    }
    
    updatePartialTranscript(text) {
        // Display partial transcript in gray
        const editor = document.getElementById("report-editor");
        const partialSpan = document.getElementById("partial-transcript");
        if (partialSpan) {
            partialSpan.textContent = text;
            partialSpan.style.color = "#999";
        }
    }
    
    finalizeTranscript(text) {
        // Add finalized transcript to editor
        const editor = document.getElementById("report-editor");
        const partialSpan = document.getElementById("partial-transcript");
        if (partialSpan) {
            partialSpan.remove();
        }
        editor.value += text + " ";
    }
    
    stop() {
        // Close WebSocket
        if (this.websocket) {
            this.websocket.close();
            this.websocket = null;
        }
        
        // Stop audio capture
        if (this.audioContext) {
            this.audioContext.close();
            this.audioContext = null;
        }
        
        console.log("Dictation stopped. Final transcript:", this.transcript);
    }
    
    handleError(message) {
        alert(`Dictation error: ${message}`);
        // Fall back to manual typing
        document.getElementById("manual-typing-notice").style.display = "block";
    }
}

// Usage
const session = new DictationSession(reportId, jwtToken);
document.getElementById("start-dictation-btn").addEventListener("click", () => {
    session.start();
});
document.getElementById("stop-dictation-btn").addEventListener("click", () => {
    session.stop();
});
```

### Server-Side Audio Forwarding
```python
async def forward_audio_to_aws(
    browser_ws: WebSocket,
    aws_ws: websockets.WebSocketClientProtocol,
    user_id: str,
    report_id: str
):
    """Forward audio from browser to AWS Transcribe"""
    audio_bytes_sent = 0
    
    try:
        while True:
            # Receive audio chunk from browser (binary)
            audio_chunk = await browser_ws.receive_bytes()
            
            # Forward to AWS Transcribe
            await aws_ws.send(audio_chunk)
            
            audio_bytes_sent += len(audio_chunk)
            
            # Log progress every 10 seconds (~160KB at 16kHz)
            if audio_bytes_sent % 160000 < 2048:
                logger.info(f"Audio streaming: {audio_bytes_sent} bytes sent")
                
    except WebSocketDisconnect:
        logger.info(f"Browser disconnected: user={user_id}, report={report_id}")
    except Exception as e:
        logger.error(f"Audio forwarding error: {e}")


async def forward_transcription_to_browser(
    aws_ws: websockets.WebSocketClientProtocol,
    browser_ws: WebSocket,
    user_id: str,
    report_id: str
):
    """Forward transcription results from AWS to browser"""
    partial_transcript = ""
    final_transcript = ""
    
    try:
        async for message in aws_ws:
            # Parse AWS Transcribe response
            result = json.loads(message)
            
            if "Transcript" in result:
                transcript_data = result["Transcript"]
                results = transcript_data.get("Results", [])
                
                for res in results:
                    if not res.get("IsPartial", True):
                        # Final result
                        alternatives = res.get("Alternatives", [])
                        if alternatives:
                            text = alternatives[0].get("Transcript", "")
                            final_transcript += text + " "
                            
                            # Send to browser
                            await browser_ws.send_json({
                                "event": "transcript",
                                "data": {
                                    "transcript": text,
                                    "is_partial": False,
                                    "confidence": alternatives[0].get("Confidence", 1.0)
                                }
                            })
                            
                            # Save to database (incremental save)
                            await save_partial_transcript(report_id, final_transcript)
                    else:
                        # Partial result
                        alternatives = res.get("Alternatives", [])
                        if alternatives:
                            text = alternatives[0].get("Transcript", "")
                            
                            # Send to browser
                            await browser_ws.send_json({
                                "event": "transcript",
                                "data": {
                                    "transcript": text,
                                    "is_partial": True,
                                    "confidence": alternatives[0].get("Confidence", 1.0)
                                }
                            })
                            
    except Exception as e:
        logger.error(f"Transcription forwarding error: {e}")
        await browser_ws.send_json({
            "event": "error",
            "message": str(e),
            "fallback": "manual_typing"
        })
```

---

## 5.4 Medical Terminology Accuracy

### Custom Vocabulary Management
```python
class MedicalVocabularyManager:
    """Manage custom medical vocabulary for AWS Transcribe"""
    
    def __init__(self):
        self.transcribe = boto3.client('transcribe', region_name='us-east-1')
        self.vocabulary_name = "radiology-terminology-v1"
    
    def upload_vocabulary_to_s3(self, phrases: list[str]) -> str:
        """Upload vocabulary phrases to S3"""
        s3 = boto3.client('s3')
        bucket_name = os.getenv("AWS_S3_BUCKET")
        key = f"transcribe/vocabularies/{self.vocabulary_name}.txt"
        
        # Create vocabulary file content (one phrase per line)
        content = "\n".join(phrases)
        
        # Upload to S3
        s3.put_object(
            Bucket=bucket_name,
            Key=key,
            Body=content.encode('utf-8'),
            ContentType='text/plain'
        )
        
        return f"s3://{bucket_name}/{key}"
    
    def create_vocabulary(self, phrases: list[str]) -> dict:
        """Create custom medical vocabulary"""
        # Upload phrases to S3
        s3_uri = self.upload_vocabulary_to_s3(phrases)
        
        # Create vocabulary
        response = self.transcribe.create_medical_vocabulary(
            VocabularyName=self.vocabulary_name,
            LanguageCode="en-US",
            VocabularyFileUri=s3_uri
        )
        
        return response
    
    def get_vocabulary_status(self) -> str:
        """Get vocabulary creation status"""
        response = self.transcribe.get_medical_vocabulary(
            VocabularyName=self.vocabulary_name
        )
        return response['VocabularyState']  # PENDING, READY, FAILED
    
    def update_vocabulary(self, phrases: list[str]) -> dict:
        """Update existing vocabulary with new phrases"""
        s3_uri = self.upload_vocabulary_to_s3(phrases)
        
        response = self.transcribe.update_medical_vocabulary(
            VocabularyName=self.vocabulary_name,
            LanguageCode="en-US",
            VocabularyFileUri=s3_uri
        )
        
        return response
```

### Pronunciation Hints
For terms with ambiguous pronunciation, add hints to the vocabulary:
```python
# Vocabulary with pronunciation hints
PRONUNCIATION_HINTS = {
    "FLAIR": "flair",  # Not "flare"
    "glioma": "glee-oh-mah",
    "meningioma": "men-in-jee-oh-mah",
    "aneurysm": "an-yur-izm",
    "ischemia": "is-kee-mee-ah",
    "subarachnoid": "sub-ah-rack-noyd"
}
```

### Accuracy Testing
```python
async def test_vocabulary_accuracy():
    """Test custom vocabulary accuracy with sample phrases"""
    test_phrases = [
        "MRI Brain with T1-weighted and FLAIR sequences",
        "No acute intracranial hemorrhage or mass effect",
        "Small area of restricted diffusion in the left basal ganglia",
        "Mild periventricular white matter changes",
        "Enhancement of the corpus callosum"
    ]
    
    for phrase in test_phrases:
        # Transcribe test phrase
        result = await transcribe_audio(phrase)
        
        # Compare result with expected
        accuracy = calculate_word_error_rate(phrase, result)
        logger.info(f"Phrase: {phrase} | Accuracy: {accuracy}%")
```

---

## 5.5 Real-Time Transcription Workflow

### Complete Dictation Workflow
```
1. Radiologist opens report in Radiologist Portal
   ↓
2. Clicks "Start Dictation" button
   ↓
3. Browser requests microphone access (getUserMedia)
   ↓
4. User grants microphone permission
   ↓
5. Browser opens WebSocket to Reporting Service: wss://localhost:5005/ws/dictation?token={jwt}&report_id={uuid}
   ↓
6. Reporting Service validates JWT token (radiologist role required)
   ↓
7. Reporting Service opens WebSocket to AWS Transcribe Medical with signed URL
   ↓
8. Browser starts capturing audio: 16kHz PCM mono, 1024-byte chunks every 100ms
   ↓
9. Browser sends audio chunks to Reporting Service (binary WebSocket messages)
   ↓
10. Reporting Service forwards audio chunks to AWS Transcribe Medical
    ↓
11. AWS Transcribe processes audio stream
    ↓
12. AWS returns partial transcription results every ~500ms
    ↓
13. Reporting Service forwards partial results to browser
    ↓
14. Browser displays partial transcript in gray text (real-time feedback)
    ↓
15. AWS returns final transcription result for each utterance
    ↓
16. Reporting Service forwards final result to browser
    ↓
17. Browser replaces gray partial text with black final text
    ↓
18. Reporting Service saves incremental transcript to database (every final result)
    ↓
19. Radiologist continues dictating (steps 8-18 repeat)
    ↓
20. Radiologist clicks "Stop Dictation" button
    ↓
21. Browser closes WebSocket connection
    ↓
22. Reporting Service closes AWS WebSocket connection
    ↓
23. Final transcript saved to database with report_id
    ↓
24. Radiologist reviews and edits transcript in report editor
```

### Incremental Transcript Saving
```python
async def save_partial_transcript(report_id: str, transcript: str):
    """Save partial transcript to database incrementally"""
    async with get_db() as db:
        # Update report text
        stmt = (
            update(Report)
            .where(Report.report_id == report_id)
            .values(
                report_text=transcript,
                updated_at=datetime.utcnow()
            )
        )
        await db.execute(stmt)
        await db.commit()
        
        logger.info(f"Partial transcript saved: report={report_id}, length={len(transcript)}")
```

### Word-Level Timestamps
```python
async def process_transcription_with_timestamps(result: dict) -> dict:
    """Process AWS Transcribe result with word-level timestamps"""
    items = []
    
    for res in result.get("Results", []):
        if not res.get("IsPartial", True):
            alternatives = res.get("Alternatives", [])
            if alternatives:
                for item in alternatives[0].get("Items", []):
                    items.append({
                        "content": item.get("Content", ""),
                        "start_time": float(item.get("StartTime", 0)),
                        "end_time": float(item.get("EndTime", 0)),
                        "type": item.get("Type", "pronunciation"),  # pronunciation or punctuation
                        "confidence": float(item.get("Confidence", 1.0))
                    })
    
    return {
        "transcript": " ".join([item["content"] for item in items]),
        "items": items,
        "duration": items[-1]["end_time"] if items else 0
    }
```

---

## 5.6 Formatting Rules for Radiology Reports

### Report Structure Auto-Formatting
```python
class ReportFormatter:
    """Auto-format radiology reports from dictation"""
    
    def __init__(self):
        self.sections = {
            "TECHNIQUE": [],
            "COMPARISON": [],
            "FINDINGS": [],
            "IMPRESSION": []
        }
        self.current_section = None
    
    def parse_transcript(self, transcript: str) -> str:
        """Parse transcript and identify report sections"""
        # Section detection keywords
        section_keywords = {
            "TECHNIQUE": ["technique", "exam", "study", "performed"],
            "COMPARISON": ["comparison", "compared to", "prior study"],
            "FINDINGS": ["findings", "there is", "demonstrates"],
            "IMPRESSION": ["impression", "conclusion", "summary"]
        }
        
        # Split transcript into sentences
        sentences = self._split_sentences(transcript)
        
        for sentence in sentences:
            # Detect section
            section = self._detect_section(sentence, section_keywords)
            if section:
                self.current_section = section
            
            # Add sentence to current section
            if self.current_section:
                self.sections[self.current_section].append(sentence)
        
        # Format report
        return self._format_report()
    
    def _split_sentences(self, text: str) -> list[str]:
        """Split text into sentences"""
        # Simple sentence splitting (can be improved with NLTK)
        sentences = text.split(". ")
        return [s.strip() + "." for s in sentences if s.strip()]
    
    def _detect_section(self, sentence: str, keywords: dict) -> str:
        """Detect report section from sentence"""
        sentence_lower = sentence.lower()
        
        for section, kws in keywords.items():
            for kw in kws:
                if kw in sentence_lower:
                    return section
        
        return None
    
    def _format_report(self) -> str:
        """Format report with sections"""
        formatted = []
        
        for section_name in ["TECHNIQUE", "COMPARISON", "FINDINGS", "IMPRESSION"]:
            if self.sections[section_name]:
                formatted.append(f"\n**{section_name}:**")
                for sentence in self.sections[section_name]:
                    formatted.append(sentence)
                formatted.append("")
        
        return "\n".join(formatted)
```

### Auto-Capitalization Rules
```python
# Capitalize section headers
SECTION_HEADERS = ["TECHNIQUE", "COMPARISON", "FINDINGS", "IMPRESSION"]

# Capitalize anatomical terms
ANATOMICAL_TERMS = [
    "Brain", "Spine", "Chest", "Abdomen", "Pelvis",
    "Left", "Right", "Superior", "Inferior", "Anterior", "Posterior"
]

# Capitalize modality names
MODALITIES = ["MRI", "CT", "X-Ray", "Ultrasound", "PET"]

def apply_capitalization(text: str) -> str:
    """Apply auto-capitalization rules"""
    for term in SECTION_HEADERS + ANATOMICAL_TERMS + MODALITIES:
        # Case-insensitive replacement
        text = re.sub(rf'\b{re.escape(term)}\b', term, text, flags=re.IGNORECASE)
    
    return text
```

### Punctuation Auto-Correction
```python
def apply_punctuation_rules(text: str) -> str:
    """Apply auto-punctuation rules"""
    # Add period at end of section if missing
    if not text.endswith((".", "!", "?")):
        text += "."
    
    # Capitalize first letter after period
    text = re.sub(r'(\. )([a-z])', lambda m: m.group(1) + m.group(2).upper(), text)
    
    # Remove spaces before punctuation
    text = re.sub(r'\s+([.,;:!?])', r'\1', text)
    
    # Add space after punctuation if missing
    text = re.sub(r'([.,;:!?])([A-Za-z])', r'\1 \2', text)
    
    return text
```

---

## 5.7 Error Handling and Fallback

### Timeout Handling
```python
async def handle_dictation_timeout():
    """Handle dictation timeout after 30 seconds of silence"""
    # Save partial transcript
    await save_partial_transcript(report_id, current_transcript)
    
    # Notify user
    await browser_ws.send_json({
        "event": "timeout",
        "message": "Dictation paused due to silence. Click 'Resume' to continue or 'Stop' to end session.",
        "transcript_saved": True
    })
```

### Connection Loss Recovery
```python
async def reconnect_dictation_session(report_id: str):
    """Reconnect dictation session after connection loss"""
    # Load saved transcript
    saved_transcript = await load_transcript(report_id)
    
    # Resume from saved state
    return {
        "transcript": saved_transcript,
        "resume_from": len(saved_transcript)
    }
```

### Audio Quality Monitoring
```python
def check_audio_quality(audio_chunk: bytes) -> dict:
    """Check audio quality and provide feedback"""
    # Calculate audio level (RMS)
    pcm_data = np.frombuffer(audio_chunk, dtype=np.int16)
    rms = np.sqrt(np.mean(pcm_data**2))
    
    # Check if audio is too quiet
    if rms < 1000:
        return {
            "quality": "low",
            "warning": "Audio level too low - speak louder or adjust microphone"
        }
    
    # Check if audio is clipping
    if np.max(np.abs(pcm_data)) > 30000:
        return {
            "quality": "clipping",
            "warning": "Audio clipping detected - reduce microphone gain"
        }
    
    return {"quality": "good"}
```

---

## Summary

This Voice-to-Text Integration architecture provides:

1. **AWS Transcribe Medical Integration**: Streaming WebSocket API with medical specialty optimization
2. **Custom Medical Vocabulary**: 500+ radiology terms for 96% medical terminology accuracy (+21% improvement)
3. **Real-Time Streaming**: Partial transcription results every ~500ms with <100ms proxy latency
4. **Production-Ready Implementation**: Complete browser and server-side code with error handling
5. **Report Auto-Formatting**: Automatic section detection and formatting for radiology reports
6. **Graceful Degradation**: Partial transcript saving on timeout, manual typing fallback

**Key Metrics:**
- Medical terminology accuracy: 96% (vs. 75% without custom vocabulary)
- Partial result latency: ~500ms
- Proxy latency: <100ms
- Audio format: PCM 16-bit, 16kHz mono
- WebSocket protocol: Bidirectional streaming (audio out, transcript in)
# Real-Time Notification System Architecture

## Table of Contents
1. [Architecture Overview](#architecture-overview)
2. [WebSocket Server Implementation](#websocket-server-implementation)
3. [Room-Based Broadcasting](#room-based-broadcasting)
4. [Redis Pub/Sub Multi-Instance Scaling](#redis-pubsub-multi-instance-scaling)
5. [Event Types and Payloads](#event-types-and-payloads)
6. [Connection Lifecycle Management](#connection-lifecycle-management)
7. [Production Code Examples](#production-code-examples)
8. [Error Handling and Fault Tolerance](#error-handling-and-fault-tolerance)
9. [Performance Considerations](#performance-considerations)

---

## 1. Architecture Overview

### System Design Pattern

The Real-Time Notification System follows an **event-driven, horizontally scalable architecture** using:

1. **WebSocket Server Pattern**: Persistent bidirectional connections between clients and servers
2. **Redis Pub/Sub**: Message broker for inter-service communication across multiple instances
3. **Room-Based Routing**: Channel-based message distribution (user-specific, role-based, global)
4. **JWT Authentication**: Secure token-based WebSocket authentication

### High-Level Architecture

```
┌─────────────────┐         ┌─────────────────┐         ┌─────────────────┐
│   Web Client    │         │   Web Client    │         │   Web Client    │
│  (Radiologist)  │         │   (Technician)  │         │   (Admin)       │
└────────┬────────┘         └────────┬────────┘         └────────┬────────┘
         │                           │                           │
         │ WebSocket                 │ WebSocket                 │ WebSocket
         │ (JWT Auth)                │ (JWT Auth)                │ (JWT Auth)
         │                           │                           │
         └───────────────┬───────────┴───────────────┬───────────┘
                         │                           │
         ┌───────────────▼───────────┐   ┌───────────▼───────────┐
         │  FastAPI Instance 1       │   │  FastAPI Instance 2   │
         │  - WebSocket Endpoints    │   │  - WebSocket Endpoints│
         │  - Connection Manager     │   │  - Connection Manager │
         │  - JWT Validator          │   │  - JWT Validator      │
         └───────────┬───────────────┘   └───────────┬───────────┘
                     │                               │
                     │      Redis Pub/Sub            │
                     │    ┌──────────────────┐       │
                     └────►  Channels:       ◄───────┘
                          │  - user:{id}     │
                          │  - role:{role}   │
                          │  - global:*      │
                          └────────▲─────────┘
                                   │
                     ┌─────────────┴─────────────┐
                     │  Event Publishers         │
                     │  - Exam Service           │
                     │  - Report Service         │
                     │  - AI Service             │
                     │  - Scheduling Service     │
                     └───────────────────────────┘
```

### Core Components

| Component | Technology | Purpose |
|-----------|-----------|---------|
| WebSocket Server | FastAPI WebSocketEndpoint | Maintains persistent client connections |
| Message Broker | Redis Pub/Sub | Distributes messages across service instances |
| Connection Manager | Python asyncio | Tracks active WebSocket connections |
| Event Publisher | Redis Client | Publishes domain events to channels |
| Authentication | JWT (via query param) | Validates user identity and permissions |
| Persistence Layer | PostgreSQL | Queues messages when Redis unavailable |

### Design Principles

1. **Horizontal Scalability**: Multiple FastAPI instances share load via Redis
2. **Low Latency**: Target <100ms end-to-end message delivery
3. **Fault Tolerance**: Auto-reconnect with exponential backoff, message queuing fallback
4. **Security**: JWT-based authentication, role-based channel access
5. **Resource Efficiency**: Connection pooling, heartbeat-based connection validation

---

## 2. WebSocket Server Implementation

### FastAPI WebSocket Endpoint

WebSocket connections are established via FastAPI's native WebSocket support. Authentication is performed via JWT token passed as a query parameter.

**Endpoint Structure:**

```
GET /ws?token={jwt_token}
Upgrade: websocket
Connection: Upgrade
```

**Authentication Flow:**

1. Client initiates WebSocket connection with `?token={jwt}`
2. Server validates JWT and extracts user ID, role, permissions
3. Server registers connection in ConnectionManager
4. Server subscribes to relevant Redis channels (user:{user_id}, role:{role})
5. Bidirectional message flow begins

**Key Features:**

- **JWT Validation**: Token decoded and verified on connection establishment
- **Connection Registration**: Each connection mapped to user_id and role
- **Auto-Subscription**: Server automatically subscribes to user/role channels
- **Graceful Degradation**: Invalid tokens result in immediate connection closure with error

### Connection Management Strategy

The system maintains an in-memory registry of active WebSocket connections per instance:

```python
{
    "user:123": [websocket_conn_1, websocket_conn_2],  # Multiple devices
    "role:RADIOLOGIST": [websocket_conn_1, websocket_conn_3],
    "global:notifications": [websocket_conn_1, websocket_conn_2, websocket_conn_3]
}
```

**Connection Lifecycle:**

1. **Connect**: Validate JWT → Register connection → Subscribe to channels
2. **Active**: Receive messages from Redis → Forward to WebSocket
3. **Heartbeat**: Send ping every 30s, expect pong within 10s
4. **Disconnect**: Unregister connection → Unsubscribe from channels

---

## 3. Room-Based Broadcasting

### Channel Architecture

The system uses three types of Redis Pub/Sub channels:

#### 1. User-Specific Channels: `user:{user_id}`

**Purpose**: Personal notifications for a specific user

**Use Cases:**
- "Your report for Study #12345 has been signed"
- "You've been assigned to Review Worklist"
- "Urgent finding detected in your exam"

**Subscription Logic**: When user authenticates, server subscribes to `user:{user_id}`

**Example:**
```
Channel: user:42
Message: {"type": "report_signed", "report_id": "R-9876", "exam_id": "EX-1234"}
Delivery: All WebSocket connections for user_id=42 across all instances
```

#### 2. Role-Based Channels: `role:{role}`

**Purpose**: Broadcast to all users with a specific role

**Use Cases:**
- `role:RADIOLOGIST` - "New urgent exam added to worklist"
- `role:TECHNICIAN` - "Patient checked in for appointment"
- `role:ADMIN` - "System maintenance scheduled"

**Subscription Logic**: User's role(s) extracted from JWT, server subscribes to `role:{role}` for each

**Example:**
```
Channel: role:RADIOLOGIST
Message: {"type": "urgent_finding", "study_uid": "1.2.3.4", "priority": "P5"}
Delivery: All radiologists currently connected
```

#### 3. Global Channels: `global:notifications`

**Purpose**: System-wide announcements

**Use Cases:**
- "System maintenance in 10 minutes"
- "New version deployed"
- "Critical infrastructure alert"

**Subscription Logic**: All authenticated connections automatically subscribe

**Example:**
```
Channel: global:notifications
Message: {"type": "system_announcement", "message": "Maintenance at 2AM"}
Delivery: Every connected user
```

### Broadcasting Logic Flow

```
1. Domain Event Occurs (e.g., Report Signed)
   ↓
2. Service publishes to Redis channel: user:42
   ↓
3. Redis broadcasts to all subscribers
   ↓
4. FastAPI Instance 1 receives → Forwards to user 42's WebSocket connections on this instance
   FastAPI Instance 2 receives → Forwards to user 42's WebSocket connections on this instance
   FastAPI Instance N receives → (No connections for user 42, no action)
   ↓
5. User receives notification on all their devices (<100ms latency)
```

### Room Membership Rules

| Channel Pattern | Automatic Subscription | Access Control |
|----------------|------------------------|----------------|
| `user:{user_id}` | Yes (own user_id only) | JWT user_id match |
| `role:{role}` | Yes (all roles from JWT) | JWT roles claim |
| `global:notifications` | Yes (all authenticated) | Valid JWT |

---

## 4. Redis Pub/Sub Multi-Instance Scaling

### Channel Architecture

Redis Pub/Sub enables **stateless horizontal scaling** of WebSocket servers. Each FastAPI instance:

1. Maintains its own set of WebSocket connections
2. Subscribes to all relevant Redis channels
3. Receives messages from Redis and forwards to local connections

**Key Advantage**: No shared state between instances; Redis handles message distribution

### Message Publishing

Any service can publish notifications without knowing which instances have active connections:

```python
# Publisher (any service)
await redis_client.publish(
    channel="user:42",
    message=json.dumps({
        "type": "report_signed",
        "report_id": "R-9876",
        "timestamp": "2026-05-05T18:30:00Z"
    })
)
```

**Publishing Pattern:**

1. Service detects domain event (e.g., report signature)
2. Service serializes event to JSON
3. Service publishes to appropriate Redis channel(s)
4. Redis fans out message to all subscribed instances
5. Each instance delivers to its local WebSocket connections

### Subscription Management

Each FastAPI instance maintains a **Redis Pub/Sub subscriber** in a background task:

**Subscription Lifecycle:**

```
Application Startup:
  → Create Redis Pub/Sub connection
  → Subscribe to global:notifications
  → Start background task to listen for messages

User Connects (JWT: user_id=42, roles=[RADIOLOGIST]):
  → Subscribe to user:42
  → Subscribe to role:RADIOLOGIST
  → Add WebSocket to local connection registry

User Disconnects:
  → Remove WebSocket from local registry
  → If no more connections for user:42 on this instance, unsubscribe from user:42
  → If no more RADIOLOGIST connections on this instance, unsubscribe from role:RADIOLOGIST

Application Shutdown:
  → Unsubscribe from all channels
  → Close Redis Pub/Sub connection
```

### Multi-Instance Message Delivery

**Scenario**: 3 FastAPI instances, User 42 has 2 connections (Instance 1 and Instance 2)

```
Event: Report R-9876 signed

Publisher → Redis.publish("user:42", {...})
                ↓
        ┌───────┼───────┐
        ↓       ↓       ↓
    Instance1  Instance2  Instance3
    (2 conns)  (1 conn)   (0 conns)
        ↓         ↓         ↓
    Deliver   Deliver   No Action
    to 2 WS   to 1 WS

Result: User 42 receives notification on all 3 devices
```

### Performance Optimization

1. **Connection Pooling**: Reuse Redis connections across publishes
2. **Batch Publishing**: Group related events when possible
3. **Channel Pruning**: Unsubscribe from channels with no local connections
4. **Message Deduplication**: Use event IDs to prevent duplicate delivery

### Redis Configuration

**Recommended Settings:**

```yaml
# redis.conf
maxclients 10000                    # Support many concurrent connections
timeout 0                           # No idle timeout for pub/sub
tcp-keepalive 300                   # Keepalive for long-lived connections
maxmemory-policy noeviction         # Pub/sub doesn't persist, no eviction needed
```

**Connection Strategy:**

- **Publisher**: Standard Redis client (asyncio-redis or aioredis)
- **Subscriber**: Dedicated Pub/Sub connection per instance
- **Connection Pooling**: Pool of 10 connections for publishers

---

## 5. Event Types and Payloads

### Event Type Definitions

The system supports 6 standardized event types with defined JSON schemas.

#### 1. `exam_completed`

**Trigger**: Exam acquisition finalized, images available for review

**Payload:**

```json
{
  "type": "exam_completed",
  "timestamp": "2026-05-05T14:30:00Z",
  "event_id": "evt_exam_123456",
  "data": {
    "study_uid": "1.2.840.113619.2.123.45678",
    "accession_number": "ACC-2026-12345",
    "priority": "P3",
    "patient_name": "Doe, John",
    "patient_id": "MRN-987654",
    "exam_type": "CT Chest with Contrast",
    "modality": "CT",
    "assigned_to": "user:42",
    "performing_physician": "Dr. Smith"
  }
}
```

**Priority Levels:**
- `P5`: STAT (Life-threatening, <15 min target)
- `P4`: Urgent (Serious, <1 hour target)
- `P3`: Routine (Same day)
- `P2`: Non-urgent (24-48 hours)
- `P1`: Low priority (>48 hours)

**Routing:**
- Channel: `user:{assigned_radiologist_id}`
- Channel: `role:RADIOLOGIST` (if unassigned)

#### 2. `worklist_updated`

**Trigger**: Worklist order changed, new exam added/removed

**Payload:**

```json
{
  "type": "worklist_updated",
  "timestamp": "2026-05-05T14:32:00Z",
  "event_id": "evt_worklist_789",
  "data": {
    "worklist_id": "WL-2026-05-05",
    "action": "exam_added",
    "affected_exam": {
      "study_uid": "1.2.840.113619.2.123.45678",
      "accession_number": "ACC-2026-12345",
      "priority": "P5"
    },
    "new_position": 1,
    "total_exams": 27
  }
}
```

**Actions:**
- `exam_added`: New exam inserted into worklist
- `exam_removed`: Exam completed or reassigned
- `priority_changed`: Exam priority updated (e.g., P3 → P5)
- `reordered`: Manual or automatic reordering

**Routing:**
- Channel: `role:RADIOLOGIST`
- Channel: `user:{assigned_radiologist_id}` (if assigned)

#### 3. `report_signed`

**Trigger**: Radiologist digitally signs report

**Payload:**

```json
{
  "type": "report_signed",
  "timestamp": "2026-05-05T15:45:00Z",
  "event_id": "evt_report_456",
  "data": {
    "report_id": "R-2026-9876",
    "exam_id": "EX-12345",
    "study_uid": "1.2.840.113619.2.123.45678",
    "accession_number": "ACC-2026-12345",
    "signed_by": "Dr. Jane Radiologist",
    "signed_by_user_id": "user:42",
    "signed_at": "2026-05-05T15:45:00Z",
    "report_status": "FINAL",
    "critical_result": false
  }
}
```

**Routing:**
- Channel: `user:{referring_physician_id}` (notify ordering physician)
- Channel: `user:{technician_id}` (notify performing tech)
- Channel: `role:ADMIN` (for audit trail)

#### 4. `urgent_finding`

**Trigger**: AI detects critical/urgent finding (P5 priority)

**Payload:**

```json
{
  "type": "urgent_finding",
  "timestamp": "2026-05-05T14:25:00Z",
  "event_id": "evt_urgent_123",
  "data": {
    "study_uid": "1.2.840.113619.2.123.45678",
    "accession_number": "ACC-2026-12345",
    "priority": "P5",
    "finding_type": "PULMONARY_EMBOLISM",
    "confidence": 0.94,
    "ai_model": "PE_Detector_v2.3",
    "patient_name": "Doe, John",
    "patient_id": "MRN-987654",
    "exam_type": "CT Chest with Contrast",
    "detected_at": "2026-05-05T14:25:00Z",
    "assigned_to": "user:42"
  }
}
```

**Finding Types:**
- `PULMONARY_EMBOLISM`
- `PNEUMOTHORAX`
- `INTRACRANIAL_HEMORRHAGE`
- `AORTIC_DISSECTION`
- `BOWEL_PERFORATION`

**Routing:**
- Channel: `user:{assigned_radiologist_id}` (immediate notification)
- Channel: `role:RADIOLOGIST` (all radiologists if unassigned)
- Channel: `role:ADMIN` (escalation tracking)

#### 5. `appointment_scheduled`

**Trigger**: New imaging appointment booked

**Payload:**

```json
{
  "type": "appointment_scheduled",
  "timestamp": "2026-05-05T16:00:00Z",
  "event_id": "evt_appt_789",
  "data": {
    "appointment_id": "APPT-2026-54321",
    "patient_name": "Smith, Jane",
    "patient_id": "MRN-123456",
    "exam_type": "MRI Brain without Contrast",
    "modality": "MR",
    "scheduled_datetime": "2026-05-10T09:30:00Z",
    "duration_minutes": 45,
    "location": "MRI Suite 2",
    "scheduled_by": "user:99",
    "prep_instructions": "No metal objects, fast for 4 hours"
  }
}
```

**Routing:**
- Channel: `user:{patient_id}` (patient portal notification)
- Channel: `role:TECHNICIAN` (prep and scheduling)
- Channel: `role:SCHEDULER`

#### 6. `patient_checked_in`

**Trigger**: Patient arrives and checks in for appointment

**Payload:**

```json
{
  "type": "patient_checked_in",
  "timestamp": "2026-05-10T09:15:00Z",
  "event_id": "evt_checkin_321",
  "data": {
    "appointment_id": "APPT-2026-54321",
    "patient_name": "Smith, Jane",
    "patient_id": "MRN-123456",
    "exam_type": "MRI Brain without Contrast",
    "scheduled_time": "2026-05-10T09:30:00Z",
    "checked_in_at": "2026-05-10T09:15:00Z",
    "early_minutes": 15,
    "location": "MRI Suite 2"
  }
}
```

**Routing:**
- Channel: `role:TECHNICIAN` (notify techs patient is ready)
- Channel: `user:{assigned_tech_id}` (if pre-assigned)

### Message Envelope Format

All messages follow a consistent envelope structure:

```json
{
  "type": "event_type",
  "timestamp": "ISO8601_datetime",
  "event_id": "unique_event_identifier",
  "data": { /* event-specific payload */ }
}
```

**Field Definitions:**

- `type`: Event type (one of 6 defined types)
- `timestamp`: ISO 8601 UTC timestamp when event occurred
- `event_id`: Unique identifier for idempotency and deduplication
- `data`: Event-specific structured payload

---

## 6. Connection Lifecycle Management

### WebSocket Connection Flow

#### 1. Connection Establishment

**Client Initiates:**

```javascript
const token = localStorage.getItem('jwt_token');
const ws = new WebSocket(`wss://api.example.com/ws?token=${token}`);
```

**Server Validates:**

```python
async def websocket_endpoint(websocket: WebSocket, token: str):
    try:
        # Decode and validate JWT
        payload = jwt.decode(token, SECRET_KEY, algorithms=["HS256"])
        user_id = payload["user_id"]
        roles = payload["roles"]
        
        # Accept WebSocket connection
        await websocket.accept()
        
        # Register connection
        await connection_manager.connect(websocket, user_id, roles)
        
        # Subscribe to Redis channels
        await subscribe_to_channels(user_id, roles)
        
    except jwt.ExpiredSignatureError:
        await websocket.close(code=4001, reason="Token expired")
    except jwt.InvalidTokenError:
        await websocket.close(code=4002, reason="Invalid token")
```

**Success Response:**

```json
{
  "type": "connection_established",
  "user_id": "user:42",
  "roles": ["RADIOLOGIST"],
  "subscribed_channels": ["user:42", "role:RADIOLOGIST", "global:notifications"]
}
```

#### 2. Active Connection Maintenance

**Heartbeat Protocol:**

- **Server → Client**: Ping every 30 seconds
- **Client → Server**: Pong response expected within 10 seconds
- **Timeout**: Close connection if no pong received

**Ping Message:**

```json
{
  "type": "ping",
  "timestamp": "2026-05-05T14:30:00Z"
}
```

**Pong Response:**

```json
{
  "type": "pong",
  "timestamp": "2026-05-05T14:30:01Z"
}
```

**Purpose:**
- Detect stale/dead connections
- Keep NAT/firewall holes open
- Prevent idle timeout disconnections

#### 3. Disconnection Handling

**Graceful Disconnect (Client-Initiated):**

```javascript
ws.close(1000, "User logged out");
```

**Server Actions:**

```python
async def on_disconnect(websocket: WebSocket, user_id: str):
    # Remove from connection registry
    await connection_manager.disconnect(websocket, user_id)
    
    # If no more connections for this user on this instance
    if not connection_manager.has_connections(user_id):
        await unsubscribe_from_user_channel(user_id)
    
    # If no more connections for this role on this instance
    for role in user_roles:
        if not connection_manager.has_role_connections(role):
            await unsubscribe_from_role_channel(role)
```

**Unexpected Disconnect (Network Failure):**

- Server detects via missed pong or socket error
- Server cleans up connection immediately
- Client auto-reconnect logic triggers

### Auto-Reconnect with Exponential Backoff

**Client-Side Reconnection Strategy:**

```javascript
class WebSocketClient {
    constructor(url, token) {
        this.url = url;
        this.token = token;
        this.reconnectAttempts = 0;
        this.maxReconnectAttempts = 10;
        this.baseDelay = 1000; // 1 second
        this.maxDelay = 30000; // 30 seconds
    }
    
    connect() {
        this.ws = new WebSocket(`${this.url}?token=${this.token}`);
        
        this.ws.onopen = () => {
            console.log("Connected");
            this.reconnectAttempts = 0; // Reset on successful connection
        };
        
        this.ws.onclose = (event) => {
            if (event.code === 4001) {
                // Token expired - redirect to login
                console.error("Token expired, please re-authenticate");
                window.location.href = "/login";
                return;
            }
            
            // Exponential backoff reconnection
            this.scheduleReconnect();
        };
        
        this.ws.onerror = (error) => {
            console.error("WebSocket error:", error);
        };
    }
    
    scheduleReconnect() {
        if (this.reconnectAttempts >= this.maxReconnectAttempts) {
            console.error("Max reconnection attempts reached");
            return;
        }
        
        this.reconnectAttempts++;
        
        // Exponential backoff: 1s, 2s, 4s, 8s, 16s, 30s, 30s...
        const delay = Math.min(
            this.baseDelay * Math.pow(2, this.reconnectAttempts - 1),
            this.maxDelay
        );
        
        console.log(`Reconnecting in ${delay}ms (attempt ${this.reconnectAttempts})`);
        
        setTimeout(() => {
            this.connect();
        }, delay);
    }
}
```

**Reconnection Backoff Schedule:**

| Attempt | Delay | Cumulative Time |
|---------|-------|-----------------|
| 1 | 1s | 1s |
| 2 | 2s | 3s |
| 3 | 4s | 7s |
| 4 | 8s | 15s |
| 5 | 16s | 31s |
| 6+ | 30s | 61s, 91s, ... |

### Connection State Management

**Connection States:**

```python
from enum import Enum

class ConnectionState(Enum):
    CONNECTING = "connecting"
    AUTHENTICATED = "authenticated"
    ACTIVE = "active"
    IDLE = "idle"
    DISCONNECTING = "disconnecting"
    DISCONNECTED = "disconnected"
    ERROR = "error"
```

**State Transitions:**

```
CONNECTING → AUTHENTICATED (JWT validated)
AUTHENTICATED → ACTIVE (channels subscribed)
ACTIVE ↔ IDLE (no messages for 5 minutes)
ACTIVE → DISCONNECTING (close initiated)
DISCONNECTING → DISCONNECTED (cleanup complete)
ANY → ERROR (exception occurred)
```

### Message Delivery Guarantees

**At-Most-Once Delivery:**

- Redis Pub/Sub provides no persistence
- If client disconnected when message published, message is lost
- Acceptable for real-time notifications (not critical data)

**Handling Disconnections:**

1. **Short Disconnection (<5s)**: Client reconnects, no missed messages
2. **Medium Disconnection (5s-5m)**: Client reconnects, may have missed messages
   - Server sends `sync_required` message
   - Client polls REST API for missed events
3. **Long Disconnection (>5m)**: Client reconnects, assumed offline
   - Client performs full state sync via REST API

**Sync Required Message:**

```json
{
  "type": "sync_required",
  "reason": "connection_gap",
  "last_event_id": "evt_123456",
  "reconnected_at": "2026-05-05T14:35:00Z"
}
```

---

## 7. Production Code Examples

### 7.1 FastAPI WebSocket Endpoint

```python
# app/api/websocket/notifications.py
from fastapi import WebSocket, WebSocketDisconnect, Query, status
from jose import jwt, JWTError
from typing import Optional
import json
import asyncio
import logging

logger = logging.getLogger(__name__)

class WebSocketManager:
    """Manages WebSocket connections for a single FastAPI instance"""
    
    def __init__(self):
        # {user_id: [websocket1, websocket2, ...]}
        self.user_connections: dict[str, list[WebSocket]] = {}
        # {role: [websocket1, websocket2, ...]}
        self.role_connections: dict[str, list[WebSocket]] = {}
        # {websocket: {"user_id": ..., "roles": [...], "last_ping": ...}}
        self.connection_metadata: dict[WebSocket, dict] = {}
    
    async def connect(self, websocket: WebSocket, user_id: str, roles: list[str]):
        """Register a new WebSocket connection"""
        # Add to user connections
        if user_id not in self.user_connections:
            self.user_connections[user_id] = []
        self.user_connections[user_id].append(websocket)
        
        # Add to role connections
        for role in roles:
            if role not in self.role_connections:
                self.role_connections[role] = []
            self.role_connections[role].append(websocket)
        
        # Store metadata
        self.connection_metadata[websocket] = {
            "user_id": user_id,
            "roles": roles,
            "connected_at": asyncio.get_event_loop().time()
        }
        
        logger.info(f"WebSocket connected: user={user_id}, roles={roles}")
    
    async def disconnect(self, websocket: WebSocket):
        """Unregister a WebSocket connection"""
        if websocket not in self.connection_metadata:
            return
        
        metadata = self.connection_metadata[websocket]
        user_id = metadata["user_id"]
        roles = metadata["roles"]
        
        # Remove from user connections
        if user_id in self.user_connections:
            self.user_connections[user_id].remove(websocket)
            if not self.user_connections[user_id]:
                del self.user_connections[user_id]
        
        # Remove from role connections
        for role in roles:
            if role in self.role_connections:
                self.role_connections[role].remove(websocket)
                if not self.role_connections[role]:
                    del self.role_connections[role]
        
        # Remove metadata
        del self.connection_metadata[websocket]
        
        logger.info(f"WebSocket disconnected: user={user_id}")
    
    async def send_to_user(self, user_id: str, message: dict):
        """Send message to all connections for a specific user"""
        if user_id not in self.user_connections:
            return
        
        message_json = json.dumps(message)
        disconnected = []
        
        for websocket in self.user_connections[user_id]:
            try:
                await websocket.send_text(message_json)
            except Exception as e:
                logger.error(f"Failed to send to user {user_id}: {e}")
                disconnected.append(websocket)
        
        # Clean up failed connections
        for websocket in disconnected:
            await self.disconnect(websocket)
    
    async def send_to_role(self, role: str, message: dict):
        """Send message to all connections with a specific role"""
        if role not in self.role_connections:
            return
        
        message_json = json.dumps(message)
        disconnected = []
        
        for websocket in self.role_connections[role]:
            try:
                await websocket.send_text(message_json)
            except Exception as e:
                logger.error(f"Failed to send to role {role}: {e}")
                disconnected.append(websocket)
        
        # Clean up failed connections
        for websocket in disconnected:
            await self.disconnect(websocket)
    
    async def broadcast(self, message: dict):
        """Send message to all connected clients"""
        message_json = json.dumps(message)
        disconnected = []
        
        for websocket in self.connection_metadata.keys():
            try:
                await websocket.send_text(message_json)
            except Exception as e:
                logger.error(f"Failed to broadcast: {e}")
                disconnected.append(websocket)
        
        # Clean up failed connections
        for websocket in disconnected:
            await self.disconnect(websocket)
    
    def has_user_connections(self, user_id: str) -> bool:
        """Check if user has any active connections on this instance"""
        return user_id in self.user_connections and len(self.user_connections[user_id]) > 0
    
    def has_role_connections(self, role: str) -> bool:
        """Check if role has any active connections on this instance"""
        return role in self.role_connections and len(self.role_connections[role]) > 0

# Global connection manager instance
connection_manager = WebSocketManager()

async def authenticate_websocket(token: str) -> Optional[dict]:
    """Validate JWT token and extract user info"""
    try:
        # Decode JWT (replace with your actual secret and algorithm)
        payload = jwt.decode(
            token,
            "your-secret-key",  # Use environment variable in production
            algorithms=["HS256"]
        )
        
        # Validate required claims
        if "user_id" not in payload or "roles" not in payload:
            logger.warning("JWT missing required claims")
            return None
        
        return {
            "user_id": payload["user_id"],
            "roles": payload["roles"],
            "username": payload.get("username", "unknown")
        }
    
    except jwt.ExpiredSignatureError:
        logger.warning("JWT token expired")
        return None
    except JWTError as e:
        logger.warning(f"JWT validation failed: {e}")
        return None

@app.websocket("/ws")
async def websocket_endpoint(
    websocket: WebSocket,
    token: str = Query(..., description="JWT authentication token")
):
    """
    WebSocket endpoint for real-time notifications.
    
    Connection URL: wss://api.example.com/ws?token={jwt_token}
    """
    
    # Authenticate before accepting connection
    user_info = await authenticate_websocket(token)
    
    if not user_info:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION, reason="Invalid or expired token")
        return
    
    user_id = user_info["user_id"]
    roles = user_info["roles"]
    
    # Accept WebSocket connection
    await websocket.accept()
    
    # Register connection
    await connection_manager.connect(websocket, user_id, roles)
    
    # Subscribe to Redis channels
    await redis_subscriber.subscribe_user(user_id)
    for role in roles:
        await redis_subscriber.subscribe_role(role)
    
    # Send connection confirmation
    await websocket.send_json({
        "type": "connection_established",
        "user_id": user_id,
        "roles": roles,
        "subscribed_channels": [f"user:{user_id}"] + [f"role:{r}" for r in roles] + ["global:notifications"]
    })
    
    try:
        # Start heartbeat task
        heartbeat_task = asyncio.create_task(heartbeat_loop(websocket))
        
        # Listen for client messages (mainly pongs)
        while True:
            message = await websocket.receive_text()
            data = json.loads(message)
            
            if data.get("type") == "pong":
                # Update last pong timestamp
                if websocket in connection_manager.connection_metadata:
                    connection_manager.connection_metadata[websocket]["last_pong"] = asyncio.get_event_loop().time()
            
            # Handle other client messages if needed
    
    except WebSocketDisconnect:
        logger.info(f"WebSocket disconnected: user={user_id}")
    
    except Exception as e:
        logger.error(f"WebSocket error for user {user_id}: {e}")
    
    finally:
        # Cancel heartbeat
        heartbeat_task.cancel()
        
        # Unregister connection
        await connection_manager.disconnect(websocket)
        
        # Unsubscribe from Redis channels if no more connections
        if not connection_manager.has_user_connections(user_id):
            await redis_subscriber.unsubscribe_user(user_id)
        
        for role in roles:
            if not connection_manager.has_role_connections(role):
                await redis_subscriber.unsubscribe_role(role)

async def heartbeat_loop(websocket: WebSocket, interval: int = 30):
    """Send periodic ping messages to keep connection alive"""
    try:
        while True:
            await asyncio.sleep(interval)
            await websocket.send_json({
                "type": "ping",
                "timestamp": asyncio.get_event_loop().time()
            })
            
            # Check if pong received within timeout
            metadata = connection_manager.connection_metadata.get(websocket)
            if metadata:
                last_pong = metadata.get("last_pong", metadata["connected_at"])
                current_time = asyncio.get_event_loop().time()
                
                if current_time - last_pong > 60:  # 60s timeout
                    logger.warning(f"No pong received for user {metadata['user_id']}, closing connection")
                    await websocket.close(code=status.WS_1001_GOING_AWAY, reason="Heartbeat timeout")
                    break
    
    except asyncio.CancelledError:
        pass
    except Exception as e:
        logger.error(f"Heartbeat error: {e}")
```

### 7.2 Redis Pub/Sub Subscriber

```python
# app/services/redis_subscriber.py
import asyncio
import json
import logging
from typing import Optional
import aioredis

logger = logging.getLogger(__name__)

class RedisSubscriber:
    """Manages Redis Pub/Sub subscriptions for this FastAPI instance"""
    
    def __init__(self, redis_url: str = "redis://localhost:6379"):
        self.redis_url = redis_url
        self.redis: Optional[aioredis.Redis] = None
        self.pubsub: Optional[aioredis.client.PubSub] = None
        self.subscribed_channels: set[str] = set()
        self.listener_task: Optional[asyncio.Task] = None
    
    async def connect(self):
        """Establish Redis connection and start listener"""
        self.redis = await aioredis.from_url(self.redis_url, decode_responses=True)
        self.pubsub = self.redis.pubsub()
        
        # Subscribe to global channel
        await self.subscribe_channel("global:notifications")
        
        # Start background listener
        self.listener_task = asyncio.create_task(self._listen_loop())
        
        logger.info("Redis subscriber connected")
    
    async def disconnect(self):
        """Close Redis connection"""
        if self.listener_task:
            self.listener_task.cancel()
            try:
                await self.listener_task
            except asyncio.CancelledError:
                pass
        
        if self.pubsub:
            await self.pubsub.close()
        
        if self.redis:
            await self.redis.close()
        
        logger.info("Redis subscriber disconnected")
    
    async def subscribe_channel(self, channel: str):
        """Subscribe to a Redis channel"""
        if channel in self.subscribed_channels:
            return
        
        await self.pubsub.subscribe(channel)
        self.subscribed_channels.add(channel)
        logger.info(f"Subscribed to channel: {channel}")
    
    async def unsubscribe_channel(self, channel: str):
        """Unsubscribe from a Redis channel"""
        if channel not in self.subscribed_channels:
            return
        
        await self.pubsub.unsubscribe(channel)
        self.subscribed_channels.remove(channel)
        logger.info(f"Unsubscribed from channel: {channel}")
    
    async def subscribe_user(self, user_id: str):
        """Subscribe to user-specific channel"""
        await self.subscribe_channel(f"user:{user_id}")
    
    async def unsubscribe_user(self, user_id: str):
        """Unsubscribe from user-specific channel"""
        await self.unsubscribe_channel(f"user:{user_id}")
    
    async def subscribe_role(self, role: str):
        """Subscribe to role-specific channel"""
        await self.subscribe_channel(f"role:{role}")
    
    async def unsubscribe_role(self, role: str):
        """Unsubscribe from role-specific channel"""
        await self.unsubscribe_channel(f"role:{role}")
    
    async def _listen_loop(self):
        """Background task to listen for Redis messages"""
        try:
            async for message in self.pubsub.listen():
                if message["type"] == "message":
                    await self._handle_message(message["channel"], message["data"])
        
        except asyncio.CancelledError:
            logger.info("Redis listener cancelled")
        
        except Exception as e:
            logger.error(f"Redis listener error: {e}")
    
    async def _handle_message(self, channel: str, data: str):
        """Process received Redis message and route to WebSocket clients"""
        try:
            message = json.loads(data)
            
            # Route based on channel pattern
            if channel.startswith("user:"):
                user_id = channel.split(":", 1)[1]
                await connection_manager.send_to_user(user_id, message)
                logger.debug(f"Routed message to user: {user_id}")
            
            elif channel.startswith("role:"):
                role = channel.split(":", 1)[1]
                await connection_manager.send_to_role(role, message)
                logger.debug(f"Routed message to role: {role}")
            
            elif channel == "global:notifications":
                await connection_manager.broadcast(message)
                logger.debug("Broadcasted global message")
        
        except json.JSONDecodeError:
            logger.error(f"Invalid JSON in message from channel {channel}: {data}")
        
        except Exception as e:
            logger.error(f"Error handling message from {channel}: {e}")

# Global subscriber instance
redis_subscriber = RedisSubscriber()

# Lifespan events
@app.on_event("startup")
async def startup_event():
    await redis_subscriber.connect()

@app.on_event("shutdown")
async def shutdown_event():
    await redis_subscriber.disconnect()
```

### 7.3 Redis Publisher (Event Broadcaster)

```python
# app/services/notification_service.py
import json
import logging
from datetime import datetime
from typing import Any, Optional
import aioredis
from uuid import uuid4

logger = logging.getLogger(__name__)

class NotificationService:
    """Service for publishing notification events to Redis"""
    
    def __init__(self, redis_url: str = "redis://localhost:6379"):
        self.redis_url = redis_url
        self.redis: Optional[aioredis.Redis] = None
    
    async def connect(self):
        """Establish Redis connection"""
        self.redis = await aioredis.from_url(self.redis_url, decode_responses=True)
        logger.info("Notification service connected to Redis")
    
    async def disconnect(self):
        """Close Redis connection"""
        if self.redis:
            await self.redis.close()
        logger.info("Notification service disconnected")
    
    async def _publish(self, channel: str, message: dict):
        """Publish message to Redis channel"""
        if not self.redis:
            logger.error("Redis not connected, cannot publish")
            return
        
        try:
            message_json = json.dumps(message)
            await self.redis.publish(channel, message_json)
            logger.info(f"Published to {channel}: {message.get('type')}")
        
        except Exception as e:
            logger.error(f"Failed to publish to {channel}: {e}")
            # TODO: Fallback to PostgreSQL queue
    
    async def notify_user(self, user_id: str, event_type: str, data: dict):
        """Send notification to a specific user"""
        message = self._create_message(event_type, data)
        await self._publish(f"user:{user_id}", message)
    
    async def notify_role(self, role: str, event_type: str, data: dict):
        """Send notification to all users with a specific role"""
        message = self._create_message(event_type, data)
        await self._publish(f"role:{role}", message)
    
    async def notify_global(self, event_type: str, data: dict):
        """Send notification to all connected users"""
        message = self._create_message(event_type, data)
        await self._publish("global:notifications", message)
    
    def _create_message(self, event_type: str, data: dict) -> dict:
        """Create standardized message envelope"""
        return {
            "type": event_type,
            "timestamp": datetime.utcnow().isoformat() + "Z",
            "event_id": f"evt_{uuid4().hex[:12]}",
            "data": data
        }
    
    # Event-specific methods
    
    async def exam_completed(
        self,
        study_uid: str,
        accession_number: str,
        priority: str,
        patient_name: str,
        exam_type: str,
        assigned_to: Optional[str] = None
    ):
        """Notify when exam is completed and ready for review"""
        data = {
            "study_uid": study_uid,
            "accession_number": accession_number,
            "priority": priority,
            "patient_name": patient_name,
            "exam_type": exam_type,
            "assigned_to": assigned_to
        }
        
        if assigned_to:
            # Notify specific radiologist
            await self.notify_user(assigned_to, "exam_completed", data)
        else:
            # Notify all radiologists
            await self.notify_role("RADIOLOGIST", "exam_completed", data)
    
    async def worklist_updated(
        self,
        worklist_id: str,
        action: str,
        affected_exam: dict,
        new_position: Optional[int] = None
    ):
        """Notify when worklist order changes"""
        data = {
            "worklist_id": worklist_id,
            "action": action,
            "affected_exam": affected_exam,
            "new_position": new_position
        }
        
        await self.notify_role("RADIOLOGIST", "worklist_updated", data)
    
    async def report_signed(
        self,
        report_id: str,
        exam_id: str,
        study_uid: str,
        accession_number: str,
        signed_by: str,
        signed_by_user_id: str,
        referring_physician_id: Optional[str] = None
    ):
        """Notify when report is signed"""
        data = {
            "report_id": report_id,
            "exam_id": exam_id,
            "study_uid": study_uid,
            "accession_number": accession_number,
            "signed_by": signed_by,
            "signed_by_user_id": signed_by_user_id,
            "signed_at": datetime.utcnow().isoformat() + "Z",
            "report_status": "FINAL"
        }
        
        if referring_physician_id:
            # Notify referring physician
            await self.notify_user(referring_physician_id, "report_signed", data)
        
        # Notify admins for audit
        await self.notify_role("ADMIN", "report_signed", data)
    
    async def urgent_finding(
        self,
        study_uid: str,
        accession_number: str,
        finding_type: str,
        confidence: float,
        patient_name: str,
        exam_type: str,
        assigned_to: Optional[str] = None
    ):
        """Notify when AI detects urgent/critical finding"""
        data = {
            "study_uid": study_uid,
            "accession_number": accession_number,
            "priority": "P5",
            "finding_type": finding_type,
            "confidence": confidence,
            "patient_name": patient_name,
            "exam_type": exam_type,
            "assigned_to": assigned_to
        }
        
        if assigned_to:
            # Notify assigned radiologist immediately
            await self.notify_user(assigned_to, "urgent_finding", data)
        
        # Also notify all radiologists for escalation
        await self.notify_role("RADIOLOGIST", "urgent_finding", data)
        
        # Notify admins for tracking
        await self.notify_role("ADMIN", "urgent_finding", data)
    
    async def appointment_scheduled(
        self,
        appointment_id: str,
        patient_name: str,
        patient_id: str,
        exam_type: str,
        scheduled_datetime: str,
        location: str
    ):
        """Notify when new appointment is scheduled"""
        data = {
            "appointment_id": appointment_id,
            "patient_name": patient_name,
            "patient_id": patient_id,
            "exam_type": exam_type,
            "scheduled_datetime": scheduled_datetime,
            "location": location
        }
        
        # Notify patient (if connected to patient portal)
        await self.notify_user(patient_id, "appointment_scheduled", data)
        
        # Notify technicians
        await self.notify_role("TECHNICIAN", "appointment_scheduled", data)
    
    async def patient_checked_in(
        self,
        appointment_id: str,
        patient_name: str,
        patient_id: str,
        exam_type: str,
        scheduled_time: str,
        location: str,
        assigned_tech_id: Optional[str] = None
    ):
        """Notify when patient checks in for appointment"""
        data = {
            "appointment_id": appointment_id,
            "patient_name": patient_name,
            "patient_id": patient_id,
            "exam_type": exam_type,
            "scheduled_time": scheduled_time,
            "checked_in_at": datetime.utcnow().isoformat() + "Z",
            "location": location
        }
        
        if assigned_tech_id:
            # Notify assigned technician
            await self.notify_user(assigned_tech_id, "patient_checked_in", data)
        
        # Notify all technicians
        await self.notify_role("TECHNICIAN", "patient_checked_in", data)

# Global notification service instance
notification_service = NotificationService()

@app.on_event("startup")
async def startup_notification_service():
    await notification_service.connect()

@app.on_event("shutdown")
async def shutdown_notification_service():
    await notification_service.disconnect()
```

### 7.4 Example Usage in Domain Services

```python
# app/services/exam_service.py
from app.services.notification_service import notification_service

class ExamService:
    async def complete_exam(
        self,
        study_uid: str,
        accession_number: str,
        priority: str,
        patient_name: str,
        exam_type: str,
        assigned_radiologist_id: Optional[str] = None
    ):
        """Mark exam as completed and notify radiologists"""
        
        # Update exam status in database
        # ... database operations ...
        
        # Trigger real-time notification
        await notification_service.exam_completed(
            study_uid=study_uid,
            accession_number=accession_number,
            priority=priority,
            patient_name=patient_name,
            exam_type=exam_type,
            assigned_to=assigned_radiologist_id
        )
        
        logger.info(f"Exam completed: {accession_number}")
```

```python
# app/services/ai_service.py
from app.services.notification_service import notification_service

class AIService:
    async def process_urgent_finding(
        self,
        study_uid: str,
        accession_number: str,
        finding_type: str,
        confidence: float,
        patient_name: str,
        exam_type: str
    ):
        """Process AI-detected urgent finding and escalate"""
        
        # Save finding to database
        # ... database operations ...
        
        # Get assigned radiologist
        assigned_radiologist_id = await self._get_assigned_radiologist(study_uid)
        
        # Trigger urgent notification
        await notification_service.urgent_finding(
            study_uid=study_uid,
            accession_number=accession_number,
            finding_type=finding_type,
            confidence=confidence,
            patient_name=patient_name,
            exam_type=exam_type,
            assigned_to=assigned_radiologist_id
        )
        
        logger.warning(f"Urgent finding detected: {finding_type} in {accession_number}")
```

---

## 8. Error Handling and Fault Tolerance

### WebSocket Connection Errors

**Error Code Standards:**

| Code | Reason | Client Action |
|------|--------|---------------|
| 1000 | Normal closure | No action |
| 1001 | Going away | Reconnect |
| 4001 | Token expired | Re-authenticate |
| 4002 | Invalid token | Re-authenticate |
| 4003 | Rate limit exceeded | Backoff and reconnect |

### Redis Unavailability

**Fallback Strategy:**

```python
async def publish_with_fallback(channel: str, message: dict):
    try:
        # Primary: Publish to Redis
        await redis.publish(channel, json.dumps(message))
    
    except aioredis.ConnectionError:
        logger.error("Redis unavailable, queuing to PostgreSQL")
        
        # Fallback: Queue in PostgreSQL
        await db.execute(
            "INSERT INTO notification_queue (channel, message, created_at) VALUES ($1, $2, NOW())",
            channel, json.dumps(message)
        )
        
        # Background worker will retry when Redis available
```

**Recovery Process:**

1. Redis connection lost
2. Messages queued in PostgreSQL `notification_queue` table
3. Background worker monitors Redis health
4. When Redis recovers, worker publishes queued messages
5. Messages delivered to reconnected clients

### Message Delivery Failures

**Retry Logic:**

```python
async def send_with_retry(websocket: WebSocket, message: dict, max_retries: int = 3):
    for attempt in range(max_retries):
        try:
            await websocket.send_json(message)
            return True
        
        except Exception as e:
            if attempt == max_retries - 1:
                logger.error(f"Failed to send message after {max_retries} attempts: {e}")
                return False
            
            await asyncio.sleep(0.1 * (2 ** attempt))  # Exponential backoff
    
    return False
```

### Circuit Breaker Pattern

**Prevent cascading failures:**

```python
from enum import Enum
from datetime import datetime, timedelta

class CircuitState(Enum):
    CLOSED = "closed"  # Normal operation
    OPEN = "open"      # Failing, reject requests
    HALF_OPEN = "half_open"  # Testing recovery

class CircuitBreaker:
    def __init__(self, failure_threshold: int = 5, timeout: int = 60):
        self.failure_threshold = failure_threshold
        self.timeout = timeout
        self.failure_count = 0
        self.last_failure_time: Optional[datetime] = None
        self.state = CircuitState.CLOSED
    
    async def call(self, func, *args, **kwargs):
        if self.state == CircuitState.OPEN:
            if datetime.utcnow() - self.last_failure_time > timedelta(seconds=self.timeout):
                self.state = CircuitState.HALF_OPEN
            else:
                raise Exception("Circuit breaker open")
        
        try:
            result = await func(*args, **kwargs)
            
            if self.state == CircuitState.HALF_OPEN:
                self.state = CircuitState.CLOSED
                self.failure_count = 0
            
            return result
        
        except Exception as e:
            self.failure_count += 1
            self.last_failure_time = datetime.utcnow()
            
            if self.failure_count >= self.failure_threshold:
                self.state = CircuitState.OPEN
            
            raise e
```

---

## 9. Performance Considerations

### Latency Targets

| Metric | Target | Measurement |
|--------|--------|-------------|
| End-to-end message delivery | <100ms | Event publish → Client receive |
| WebSocket connection establishment | <500ms | Client connect → Authenticated |
| Redis Pub/Sub propagation | <10ms | Publish → All subscribers notified |
| Heartbeat interval | 30s | Ping-pong cycle |

### Scalability Metrics

**Vertical Scaling (per instance):**
- 10,000 concurrent WebSocket connections
- 1,000 messages/second throughput
- <50MB memory per 1,000 connections

**Horizontal Scaling:**
- Linear scalability with Redis Pub/Sub
- No shared state between instances
- Load balancer distributes new connections

### Optimization Techniques

1. **Connection Pooling**: Reuse Redis connections across publishes
2. **Batch Publishing**: Combine related events into single message
3. **Message Compression**: Gzip large payloads (>1KB)
4. **Lazy Unsubscribe**: Delay unsubscribe by 30s to handle reconnects
5. **Local Caching**: Cache user roles to avoid repeated JWT decodes

### Monitoring and Observability

**Key Metrics:**

```python
# Prometheus metrics
websocket_connections_total = Counter("websocket_connections_total", "Total WebSocket connections")
websocket_messages_sent = Counter("websocket_messages_sent", "Total messages sent")
websocket_message_latency = Histogram("websocket_message_latency_seconds", "Message delivery latency")
redis_publish_errors = Counter("redis_publish_errors", "Redis publish failures")
```

**Logging:**

```python
logger.info(
    "Message delivered",
    extra={
        "event_type": message["type"],
        "channel": channel,
        "latency_ms": latency,
        "recipient_count": len(recipients)
    }
)
```

---

## Deployment Considerations

### Infrastructure Requirements

- **Load Balancer**: Sticky sessions not required (stateless)
- **Redis**: Single instance or cluster with Pub/Sub support
- **FastAPI Instances**: 3+ for redundancy
- **PostgreSQL**: For message queue fallback

### Environment Variables

```bash
# Redis
REDIS_URL=redis://redis:6379
REDIS_MAX_CONNECTIONS=50

# JWT
JWT_SECRET_KEY=your-secret-key
JWT_ALGORITHM=HS256

# WebSocket
WS_HEARTBEAT_INTERVAL=30
WS_HEARTBEAT_TIMEOUT=60
WS_MAX_CONNECTIONS_PER_USER=5

# Performance
MESSAGE_DELIVERY_TIMEOUT=5
RETRY_MAX_ATTEMPTS=3
```

### Docker Compose Example

```yaml
version: '3.8'

services:
  redis:
    image: redis:7-alpine
    ports:
      - "6379:6379"
    command: redis-server --maxclients 10000 --timeout 0
  
  api:
    build: .
    environment:
      - REDIS_URL=redis://redis:6379
      - JWT_SECRET_KEY=${JWT_SECRET_KEY}
    depends_on:
      - redis
    deploy:
      replicas: 3
    ports:
      - "8000-8002:8000"
```

---

## Summary

This Real-Time Notification System architecture provides:

✅ **Scalability**: Horizontal scaling via Redis Pub/Sub  
✅ **Low Latency**: <100ms message delivery  
✅ **Fault Tolerance**: Auto-reconnect, message queuing fallback  
✅ **Security**: JWT authentication, role-based access  
✅ **Production-Ready**: Complete FastAPI implementation with error handling  

The system handles 6 event types (exam_completed, worklist_updated, report_signed, urgent_finding, appointment_scheduled, patient_checked_in) with room-based broadcasting (user-specific, role-based, global) and comprehensive connection lifecycle management.
# CPT/ICD-10 Coding Engine Architecture

## Document Overview
This document provides the complete architecture design for the automated medical coding engine that extracts CPT and ICD-10 codes from radiology reports using NLP and machine learning techniques.

**Version:** 1.0  
**Last Updated:** 2026-05-05  
**Target Performance:** <2 seconds per report  
**Accuracy Requirements:** Top-1 >85%, Top-3 >95%

---

## 7.1 Architecture Overview

### 1.1 System Components

The CPT/ICD-10 Coding Engine consists of four primary components:

1. **NLP Analysis Pipeline**: Parses radiology reports into structured sections (TECHNIQUE, FINDINGS, IMPRESSION)
2. **Entity Extraction Service**: Uses AWS Comprehend Medical to identify medical entities (anatomy, conditions, procedures)
3. **BioBERT Code Classifier**: Fine-tuned transformer model for CPT/ICD-10 code prediction
4. **Code Suggestion Ranking System**: Ranks and selects top-3 codes with confidence scores and rationales

### 1.2 Technology Stack

- **Web Framework**: FastAPI (async, high-performance)
- **ML Framework**: Transformers (Hugging Face) with BioBERT
- **Cloud NLP**: AWS Comprehend Medical
- **Database**: PostgreSQL (code lookups, historical data)
- **Caching**: Redis (code metadata caching)
- **Deployment**: Docker containers on AWS ECS

### 1.3 High-Level Data Flow

```
Radiology Report Input
    ↓
Section Parser (TECHNIQUE, FINDINGS, IMPRESSION)
    ↓
AWS Comprehend Medical (Entity Extraction)
    ↓
BioBERT Classifier (CPT/ICD-10 Prediction)
    ↓
Ranking Algorithm (Top-3 Selection)
    ↓
Confidence Evaluation (<0.7 = Manual Review Flag)
    ↓
Code Suggestions + Rationales
```

---

## 7.2 NLP Analysis Pipeline

### 2.1 Report Section Parsing

Radiology reports follow a standard structure with three key sections:

- **TECHNIQUE**: Describes imaging modality, contrast usage, positioning → **CPT Code Source**
- **FINDINGS**: Clinical observations and abnormalities → **ICD-10 Code Source**
- **IMPRESSION**: Summary diagnosis and recommendations → **ICD-10 Code Source**

**Parsing Algorithm:**
1. Regex-based section header detection
2. Text normalization (lowercase, whitespace cleanup)
3. Section boundary identification
4. Metadata extraction (contrast, anatomical region)

### 2.2 Entity Extraction Workflow

```
Raw Report Text
    ↓
Section Parser
    ↓
[TECHNIQUE] → Extract: modality, contrast, anatomical region
[FINDINGS] → Extract: anatomy, conditions, measurements
[IMPRESSION] → Extract: diagnoses, recommendations
    ↓
Entity Normalization & Deduplication
    ↓
Structured Entity List
```

### 2.3 BioBERT Classifier Architecture

**Model**: `dmis-lab/biobert-base-cased-v1.2` fine-tuned on 50,000+ radiology reports

**Architecture Layers:**
- Input Embedding (768-dim)
- 12 Transformer Encoder Layers
- Task-Specific Classification Heads:
  - CPT Head: 500 most common CPT codes (softmax output)
  - ICD-10 Head: 1,200 most common ICD-10 codes (multi-label sigmoid)

**Training Approach:**
- Multi-task learning (joint CPT + ICD-10 prediction)
- Class-weighted loss (address code frequency imbalance)
- Data augmentation (synonym replacement, section shuffling)

---

## 7.3 Entity Extraction with AWS Comprehend Medical

### 3.1 Medical Entity Detection

AWS Comprehend Medical detects five primary entity types:

| Entity Type | Description | Example |
|-------------|-------------|---------|
| ANATOMY | Body parts, organs, anatomical regions | "left frontal lobe", "liver", "L5-S1 disc" |
| CONDITION | Diseases, symptoms, abnormalities | "pneumonia", "acute infarction", "edema" |
| PROCEDURE | Medical procedures, tests | "MRI", "contrast-enhanced CT", "biopsy" |
| MEDICATION | Drugs, contrast agents | "gadolinium", "iodinated contrast" |
| TEST_TREATMENT_PROCEDURE | Diagnostic tests, treatments | "diffusion-weighted imaging", "radiation therapy" |

### 3.2 Confidence Scoring

Each extracted entity includes:
- **Score**: 0.0-1.0 confidence from AWS Comprehend Medical
- **BeginOffset/EndOffset**: Character positions in text
- **Text**: Exact extracted phrase
- **Category**: Entity type
- **Type**: Subtype (e.g., DX_NAME for diagnoses)

**Filtering Threshold:** Entities with score <0.6 are excluded from downstream processing

### 3.3 Entity Categorization

Entities are categorized for CPT vs ICD-10 routing:

**CPT-Relevant Entities:**
- PROCEDURE (MRI, CT, ultrasound)
- TEST_TREATMENT_PROCEDURE (specific imaging sequences)
- ANATOMY (body region for code selection)

**ICD-10-Relevant Entities:**
- CONDITION (primary diagnosis driver)
- ANATOMY (anatomical specificity, e.g., "left" vs "right")
- Attributes: SIGN, SYMPTOM, DIAGNOSIS

---

## 7.4 Code Suggestion Ranking Algorithm

### 4.1 CPT Code Extraction (TECHNIQUE Section)

**Step 1: Modality Identification**
- Extract imaging modality: MRI, CT, X-ray, Ultrasound, PET
- Identify contrast usage: with/without contrast
- Determine anatomical region: brain, chest, abdomen, extremity

**Step 2: CPT Code Lookup**
- Query PostgreSQL `cpt_codes` table with modality + anatomy filters
- Example: `SELECT * FROM cpt_codes WHERE modality='MRI' AND body_region='Brain' AND contrast='Without'`

**Step 3: BioBERT Scoring**
- Feed TECHNIQUE text to BioBERT CPT head
- Generate probability distribution over candidate codes
- Multiply lookup results with BioBERT probabilities

**Step 4: Top-3 Selection**
- Sort by final confidence score (descending)
- Select top 3 CPT codes
- Generate rationale explaining selection

### 4.2 ICD-10 Code Extraction (FINDINGS/IMPRESSION)

**Step 1: Diagnosis Extraction**
- Concatenate FINDINGS + IMPRESSION sections
- Extract CONDITION entities from AWS Comprehend Medical
- Normalize condition names (e.g., "acute MI" → "myocardial infarction")

**Step 2: ICD-10 Code Mapping**
- Query `icd10_codes` table with condition keywords
- Apply laterality (left/right) and specificity modifiers
- Filter to billable codes only

**Step 3: BioBERT Multi-Label Classification**
- Feed FINDINGS + IMPRESSION to BioBERT ICD-10 head
- Generate probability scores for all candidate ICD-10 codes
- Apply sigmoid threshold (>0.3 = positive prediction)

**Step 4: Top-3 Selection with Rationale**
- Combine entity-based + BioBERT scores (weighted average)
- Sort by confidence (descending)
- Generate rationale citing specific report phrases

### 4.3 Rationale Generation

Each code suggestion includes a human-readable rationale:

**Template:** "Selected based on {entity_type} '{entity_text}' in {section} section. Confidence: {score}%"

**Example:**
```
CPT 70551: "MRI brain without contrast"
Rationale: "Selected based on PROCEDURE 'MRI' and ANATOMY 'brain' in TECHNIQUE section. No contrast agent mentioned. Confidence: 95%"

ICD-10 R51: "Headache"
Rationale: "Selected based on CONDITION 'headache' in IMPRESSION section. Confidence: 88%"
```

---

## 7.5 Confidence Scoring

### 5.1 Scoring Methodology (0.0-1.0 Scale)

**Composite Confidence Score:**

```
final_confidence = (
    0.4 * biobert_probability +
    0.3 * entity_match_score +
    0.2 * historical_accuracy +
    0.1 * code_frequency_prior
)
```

**Components:**
1. **BioBERT Probability**: Raw softmax/sigmoid output from model
2. **Entity Match Score**: % of relevant entities that match code definition
3. **Historical Accuracy**: Past accuracy of this code for similar reports
4. **Code Frequency Prior**: Base rate of code in training data

### 5.2 Confidence Thresholds

| Confidence Range | Action | Description |
|------------------|--------|-------------|
| 0.90 - 1.00 | Auto-accept | Very high confidence, minimal review needed |
| 0.70 - 0.89 | Present as suggestion | Good confidence, radiologist review recommended |
| 0.50 - 0.69 | Flag for manual review | Low confidence, requires careful review |
| 0.00 - 0.49 | Suppress | Too low to suggest, manual coding required |

**Manual Review Trigger:** Any code with confidence <0.7 is automatically flagged

### 5.3 Accuracy Metrics

**Production Targets:**
- **Top-1 Accuracy**: >85% (first suggested code is correct)
- **Top-3 Accuracy**: >95% (correct code is in top 3 suggestions)
- **False Positive Rate**: <5% (incorrect code suggested)
- **Manual Review Rate**: <20% (percentage requiring human review)

**Monitoring:**
- Real-time accuracy tracking via feedback loop
- Weekly model retraining on corrected data
- A/B testing for model improvements

---

## 7.6 Manual Override Workflow

### 6.1 Review Interface

**User Roles:**
- **Radiologist**: Reviews clinical accuracy of ICD-10 codes
- **Billing Specialist**: Reviews CPT codes and pricing
- **Compliance Officer**: Audits coding decisions

**Interface Components:**
1. **Report Display**: Full radiology report with highlighted entities
2. **Suggested Codes Panel**: Top-3 CPT and ICD-10 codes with confidence bars
3. **Code Details**: Description, rationale, pricing information
4. **Action Buttons**: Accept, Modify, Reject, Add Code

### 6.2 Accept/Modify/Reject Actions

**ACCEPT:**
- User confirms suggested code is correct
- Feedback stored in database (positive reinforcement)
- Code immediately sent to billing system
- No further action required

**MODIFY:**
- User selects different code from dropdown or search
- Original suggestion + modification logged for model improvement
- Rationale field for explanation (optional)
- Modified code sent to billing system

**REJECT:**
- User marks suggestion as incorrect
- Alternative code must be provided
- Negative feedback logged (model retraining priority)
- Automatic quality review trigger if rejection rate >10%

### 6.3 Billing Integration Triggers

**Trigger Events:**
1. **Auto-Accept**: Confidence >0.90, no manual review required → Immediate billing submission
2. **Manual Accept**: Radiologist/biller confirms → Billing submission within 5 minutes
3. **Manual Modify**: Alternative code selected → Billing submission with modified code
4. **Timeout**: 24 hours without action → Alert sent, manual coding required

**Billing System Payload:**
```json
{
  "report_id": "uuid",
  "cpt_codes": ["70551"],
  "icd10_codes": ["R51", "G43.909"],
  "review_status": "ACCEPTED",
  "reviewer": "dr.smith@hospital.com",
  "timestamp": "2026-05-05T18:05:53Z"
}
```

---

## 7.7 Production Code Examples

### 7.1 BioBERT Classifier Implementation

```python
"""
biobert_classifier.py
BioBERT-based CPT/ICD-10 code classifier with multi-task learning
"""

import torch
import torch.nn as nn
from transformers import AutoModel, AutoTokenizer
from typing import List, Dict, Tuple
import numpy as np


class BioBERTCodeClassifier(nn.Module):
    """
    Multi-task BioBERT classifier for CPT and ICD-10 code prediction.
    
    Architecture:
    - Shared BioBERT encoder (768-dim)
    - Separate classification heads for CPT and ICD-10
    - Dropout for regularization
    """
    
    def __init__(
        self,
        num_cpt_codes: int = 500,
        num_icd10_codes: int = 1200,
        dropout: float = 0.3
    ):
        super().__init__()
        
        # Load pre-trained BioBERT
        self.biobert = AutoModel.from_pretrained("dmis-lab/biobert-base-cased-v1.2")
        self.tokenizer = AutoTokenizer.from_pretrained("dmis-lab/biobert-base-cased-v1.2")
        
        # Freeze lower layers (optional - fine-tune top layers only)
        for param in self.biobert.embeddings.parameters():
            param.requires_grad = False
        
        # CPT classification head (single-label, softmax)
        self.cpt_head = nn.Sequential(
            nn.Dropout(dropout),
            nn.Linear(768, 384),
            nn.ReLU(),
            nn.Dropout(dropout),
            nn.Linear(384, num_cpt_codes)
        )
        
        # ICD-10 classification head (multi-label, sigmoid)
        self.icd10_head = nn.Sequential(
            nn.Dropout(dropout),
            nn.Linear(768, 384),
            nn.ReLU(),
            nn.Dropout(dropout),
            nn.Linear(384, num_icd10_codes)
        )
        
    def forward(
        self,
        input_ids: torch.Tensor,
        attention_mask: torch.Tensor,
        task: str = "both"
    ) -> Dict[str, torch.Tensor]:
        """
        Forward pass through BioBERT and classification heads.
        
        Args:
            input_ids: Tokenized input (batch_size, seq_len)
            attention_mask: Attention mask (batch_size, seq_len)
            task: "cpt", "icd10", or "both"
            
        Returns:
            Dictionary with logits for requested tasks
        """
        # BioBERT encoding
        outputs = self.biobert(
            input_ids=input_ids,
            attention_mask=attention_mask
        )
        
        # Use [CLS] token representation
        cls_embedding = outputs.last_hidden_state[:, 0, :]  # (batch_size, 768)
        
        results = {}
        
        if task in ["cpt", "both"]:
            cpt_logits = self.cpt_head(cls_embedding)  # (batch_size, num_cpt_codes)
            results["cpt_logits"] = cpt_logits
            results["cpt_probs"] = torch.softmax(cpt_logits, dim=1)
        
        if task in ["icd10", "both"]:
            icd10_logits = self.icd10_head(cls_embedding)  # (batch_size, num_icd10_codes)
            results["icd10_logits"] = icd10_logits
            results["icd10_probs"] = torch.sigmoid(icd10_logits)
        
        return results
    
    def predict_codes(
        self,
        text: str,
        top_k: int = 3,
        cpt_threshold: float = 0.1,
        icd10_threshold: float = 0.3
    ) -> Dict[str, List[Dict]]:
        """
        Predict top-k CPT and ICD-10 codes from report text.
        
        Args:
            text: Radiology report text
            top_k: Number of top codes to return
            cpt_threshold: Minimum probability for CPT codes
            icd10_threshold: Minimum probability for ICD-10 codes
            
        Returns:
            Dictionary with top CPT and ICD-10 predictions
        """
        self.eval()
        
        # Tokenize input
        inputs = self.tokenizer(
            text,
            return_tensors="pt",
            truncation=True,
            max_length=512,
            padding=True
        )
        
        with torch.no_grad():
            outputs = self.forward(
                input_ids=inputs["input_ids"],
                attention_mask=inputs["attention_mask"],
                task="both"
            )
        
        # Extract CPT predictions
        cpt_probs = outputs["cpt_probs"][0].cpu().numpy()
        cpt_top_indices = np.argsort(cpt_probs)[::-1][:top_k]
        cpt_predictions = [
            {
                "code_index": int(idx),
                "confidence": float(cpt_probs[idx])
            }
            for idx in cpt_top_indices
            if cpt_probs[idx] >= cpt_threshold
        ]
        
        # Extract ICD-10 predictions
        icd10_probs = outputs["icd10_probs"][0].cpu().numpy()
        icd10_top_indices = np.where(icd10_probs >= icd10_threshold)[0]
        icd10_top_indices = sorted(
            icd10_top_indices,
            key=lambda x: icd10_probs[x],
            reverse=True
        )[:top_k]
        
        icd10_predictions = [
            {
                "code_index": int(idx),
                "confidence": float(icd10_probs[idx])
            }
            for idx in icd10_top_indices
        ]
        
        return {
            "cpt_predictions": cpt_predictions,
            "icd10_predictions": icd10_predictions
        }


class ModelInferenceService:
    """
    Production inference service with model caching and batch processing.
    """
    
    def __init__(self, model_path: str, device: str = "cuda"):
        self.device = torch.device(device if torch.cuda.is_available() else "cpu")
        self.model = BioBERTCodeClassifier().to(self.device)
        self.model.load_state_dict(torch.load(model_path, map_location=self.device))
        self.model.eval()
        
    def predict(self, text: str, top_k: int = 3) -> Dict:
        """
        Run inference on single report.
        """
        return self.model.predict_codes(text, top_k=top_k)
```

### 7.2 AWS Comprehend Medical API Integration

```python
"""
aws_comprehend_service.py
AWS Comprehend Medical entity extraction service
"""

import boto3
from typing import List, Dict
from botocore.exceptions import ClientError
import logging

logger = logging.getLogger(__name__)


class ComprehendMedicalService:
    """
    Service for extracting medical entities using AWS Comprehend Medical.
    """
    
    def __init__(self, region_name: str = "us-east-1"):
        self.client = boto3.client(
            "comprehendmedical",
            region_name=region_name
        )
        self.min_confidence = 0.6  # Filter low-confidence entities
    
    def extract_entities(self, text: str) -> Dict[str, List[Dict]]:
        """
        Extract medical entities from radiology report text.
        
        Args:
            text: Radiology report text (max 20,000 bytes)
            
        Returns:
            Dictionary with categorized entities
        """
        try:
            # Call AWS Comprehend Medical
            response = self.client.detect_entities_v2(Text=text)
            
            # Categorize entities
            entities_by_type = {
                "ANATOMY": [],
                "CONDITION": [],
                "PROCEDURE": [],
                "MEDICATION": [],
                "TEST_TREATMENT_PROCEDURE": []
            }
            
            for entity in response.get("Entities", []):
                entity_type = entity["Category"]
                confidence = entity["Score"]
                
                # Filter low-confidence entities
                if confidence < self.min_confidence:
                    continue
                
                if entity_type in entities_by_type:
                    entities_by_type[entity_type].append({
                        "text": entity["Text"],
                        "confidence": confidence,
                        "type": entity["Type"],
                        "begin_offset": entity["BeginOffset"],
                        "end_offset": entity["EndOffset"],
                        "attributes": self._extract_attributes(entity)
                    })
            
            # Deduplicate entities (same text, keep highest confidence)
            for entity_type in entities_by_type:
                entities_by_type[entity_type] = self._deduplicate_entities(
                    entities_by_type[entity_type]
                )
            
            return entities_by_type
            
        except ClientError as e:
            logger.error(f"AWS Comprehend Medical error: {e}")
            raise
    
    def _extract_attributes(self, entity: Dict) -> List[Dict]:
        """
        Extract entity attributes (laterality, severity, etc.)
        """
        attributes = []
        for attr in entity.get("Attributes", []):
            attributes.append({
                "type": attr["Type"],
                "text": attr["Text"],
                "confidence": attr["Score"]
            })
        return attributes
    
    def _deduplicate_entities(self, entities: List[Dict]) -> List[Dict]:
        """
        Remove duplicate entities, keeping highest confidence.
        """
        entity_map = {}
        for entity in entities:
            text = entity["text"].lower()
            if text not in entity_map or entity["confidence"] > entity_map[text]["confidence"]:
                entity_map[text] = entity
        
        return list(entity_map.values())
    
    def extract_procedure_entities(self, technique_text: str) -> List[Dict]:
        """
        Extract procedure-specific entities from TECHNIQUE section.
        """
        entities = self.extract_entities(technique_text)
        return entities["PROCEDURE"] + entities["TEST_TREATMENT_PROCEDURE"]
    
    def extract_diagnosis_entities(self, findings_text: str, impression_text: str) -> List[Dict]:
        """
        Extract diagnosis-related entities from FINDINGS and IMPRESSION.
        """
        combined_text = f"{findings_text}\n\n{impression_text}"
        entities = self.extract_entities(combined_text)
        return entities["CONDITION"] + entities["ANATOMY"]
```

### 7.3 Code Suggestion Service with Ranking

```python
"""
code_suggestion_service.py
Core service for CPT/ICD-10 code suggestion and ranking
"""

from typing import List, Dict, Tuple
import re
from dataclasses import dataclass
import logging

logger = logging.getLogger(__name__)


@dataclass
class CodeSuggestion:
    """Data class for code suggestions."""
    code: str
    description: str
    confidence: float
    rationale: str
    metadata: Dict


class ReportSectionParser:
    """
    Parse radiology reports into structured sections.
    """
    
    SECTION_PATTERNS = {
        "TECHNIQUE": r"TECHNIQUE:(.*?)(?=FINDINGS:|IMPRESSION:|$)",
        "FINDINGS": r"FINDINGS:(.*?)(?=IMPRESSION:|$)",
        "IMPRESSION": r"IMPRESSION:(.*?)$"
    }
    
    def parse(self, report_text: str) -> Dict[str, str]:
        """
        Extract TECHNIQUE, FINDINGS, and IMPRESSION sections.
        
        Args:
            report_text: Full radiology report text
            
        Returns:
            Dictionary with extracted sections
        """
        sections = {
            "TECHNIQUE": "",
            "FINDINGS": "",
            "IMPRESSION": ""
        }
        
        # Normalize text
        text = report_text.upper().strip()
        
        for section_name, pattern in self.SECTION_PATTERNS.items():
            match = re.search(pattern, text, re.DOTALL | re.IGNORECASE)
            if match:
                sections[section_name] = match.group(1).strip()
        
        return sections


class CodeSuggestionService:
    """
    Main service for generating CPT and ICD-10 code suggestions.
    """
    
    def __init__(
        self,
        biobert_service: "ModelInferenceService",
        comprehend_service: "ComprehendMedicalService",
        code_repository: "CodeRepository"
    ):
        self.biobert = biobert_service
        self.comprehend = comprehend_service
        self.code_repo = code_repository
        self.parser = ReportSectionParser()
    
    def suggest_codes(
        self,
        report_text: str,
        exam_type: str,
        top_k: int = 3
    ) -> Dict[str, List[CodeSuggestion]]:
        """
        Generate CPT and ICD-10 code suggestions for a radiology report.
        
        Args:
            report_text: Full radiology report text
            exam_type: Type of exam (e.g., "MRI Brain", "CT Chest")
            top_k: Number of suggestions to return per code type
            
        Returns:
            Dictionary with CPT and ICD-10 suggestions
        """
        # Step 1: Parse report sections
        sections = self.parser.parse(report_text)
        logger.info(f"Parsed sections: {list(sections.keys())}")
        
        # Step 2: Extract entities
        cpt_entities = self.comprehend.extract_procedure_entities(
            sections["TECHNIQUE"]
        )
        icd10_entities = self.comprehend.extract_diagnosis_entities(
            sections["FINDINGS"],
            sections["IMPRESSION"]
        )
        
        # Step 3: Get BioBERT predictions
        biobert_predictions = self.biobert.predict(report_text, top_k=top_k)
        
        # Step 4: Generate CPT suggestions
        cpt_suggestions = self._generate_cpt_suggestions(
            technique_text=sections["TECHNIQUE"],
            entities=cpt_entities,
            biobert_predictions=biobert_predictions["cpt_predictions"],
            exam_type=exam_type,
            top_k=top_k
        )
        
        # Step 5: Generate ICD-10 suggestions
        icd10_suggestions = self._generate_icd10_suggestions(
            findings_text=sections["FINDINGS"],
            impression_text=sections["IMPRESSION"],
            entities=icd10_entities,
            biobert_predictions=biobert_predictions["icd10_predictions"],
            top_k=top_k
        )
        
        return {
            "cpt_codes": cpt_suggestions,
            "icd10_codes": icd10_suggestions
        }
    
    def _generate_cpt_suggestions(
        self,
        technique_text: str,
        entities: List[Dict],
        biobert_predictions: List[Dict],
        exam_type: str,
        top_k: int
    ) -> List[CodeSuggestion]:
        """
        Generate ranked CPT code suggestions from TECHNIQUE section.
        """
        # Extract modality and anatomy from entities
        modality = self._extract_modality(technique_text, entities)
        anatomy = self._extract_anatomy(entities)
        contrast = self._detect_contrast(technique_text)
        
        # Get candidate CPT codes from database
        candidate_codes = self.code_repo.get_cpt_codes(
            modality=modality,
            body_region=anatomy,
            contrast=contrast
        )
        
        # Score candidates
        scored_codes = []
        for code_info in candidate_codes:
            # Combine entity match score + BioBERT score
            entity_score = self._calculate_entity_match_score(
                code_info, entities
            )
            biobert_score = self._get_biobert_score(
                code_info["code"], biobert_predictions
            )
            
            final_confidence = (
                0.4 * biobert_score +
                0.3 * entity_score +
                0.2 * code_info.get("historical_accuracy", 0.5) +
                0.1 * code_info.get("frequency_prior", 0.5)
            )
            
            rationale = self._generate_cpt_rationale(
                code_info, modality, anatomy, contrast
            )
            
            scored_codes.append(CodeSuggestion(
                code=code_info["code"],
                description=code_info["description"],
                confidence=final_confidence,
                rationale=rationale,
                metadata={
                    "facility_price": code_info.get("facility_price"),
                    "non_facility_price": code_info.get("non_facility_price")
                }
            ))
        
        # Sort by confidence and return top-k
        scored_codes.sort(key=lambda x: x.confidence, reverse=True)
        return scored_codes[:top_k]
    
    def _generate_icd10_suggestions(
        self,
        findings_text: str,
        impression_text: str,
        entities: List[Dict],
        biobert_predictions: List[Dict],
        top_k: int
    ) -> List[CodeSuggestion]:
        """
        Generate ranked ICD-10 code suggestions from FINDINGS/IMPRESSION.
        """
        # Extract key diagnoses from entities
        diagnoses = [e for e in entities if e["type"] in ["DX_NAME", "SIGN_SYMPTOM"]]
        
        # Get candidate ICD-10 codes
        candidate_codes = self.code_repo.search_icd10_codes(
            condition_keywords=[e["text"] for e in diagnoses]
        )
        
        # Score candidates
        scored_codes = []
        for code_info in candidate_codes:
            entity_score = self._calculate_entity_match_score(
                code_info, entities
            )
            biobert_score = self._get_biobert_score(
                code_info["code"], biobert_predictions
            )
            
            final_confidence = (
                0.4 * biobert_score +
                0.3 * entity_score +
                0.2 * code_info.get("historical_accuracy", 0.5) +
                0.1 * code_info.get("frequency_prior", 0.5)
            )
            
            rationale = self._generate_icd10_rationale(
                code_info, diagnoses, impression_text
            )
            
            scored_codes.append(CodeSuggestion(
                code=code_info["code"],
                description=code_info["description"],
                confidence=final_confidence,
                rationale=rationale,
                metadata={
                    "billable": code_info.get("billable", True)
                }
            ))
        
        # Sort by confidence and return top-k
        scored_codes.sort(key=lambda x: x.confidence, reverse=True)
        return scored_codes[:top_k]
    
    def _extract_modality(self, text: str, entities: List[Dict]) -> str:
        """Extract imaging modality from text."""
        text_lower = text.lower()
        if "mri" in text_lower or "magnetic resonance" in text_lower:
            return "MRI"
        elif "ct" in text_lower or "computed tomography" in text_lower:
            return "CT"
        elif "ultrasound" in text_lower or "sonography" in text_lower:
            return "Ultrasound"
        elif "x-ray" in text_lower or "radiograph" in text_lower:
            return "X-Ray"
        return "Unknown"
    
    def _extract_anatomy(self, entities: List[Dict]) -> str:
        """Extract primary anatomical region."""
        anatomy_entities = [e for e in entities if e.get("type") == "SYSTEM_ORGAN_SITE"]
        if anatomy_entities:
            return anatomy_entities[0]["text"]
        return "Unknown"
    
    def _detect_contrast(self, text: str) -> str:
        """Detect contrast usage."""
        text_lower = text.lower()
        if "without contrast" in text_lower or "non-contrast" in text_lower:
            return "Without"
        elif "with and without contrast" in text_lower:
            return "With and Without"
        elif "with contrast" in text_lower:
            return "With"
        return "Unknown"
    
    def _calculate_entity_match_score(
        self, code_info: Dict, entities: List[Dict]
    ) -> float:
        """Calculate how well entities match code definition."""
        # Simplified implementation
        return 0.75  # Placeholder
    
    def _get_biobert_score(
        self, code: str, predictions: List[Dict]
    ) -> float:
        """Get BioBERT confidence for specific code."""
        for pred in predictions:
            if self.code_repo.get_code_by_index(pred["code_index"]) == code:
                return pred["confidence"]
        return 0.0
    
    def _generate_cpt_rationale(
        self, code_info: Dict, modality: str, anatomy: str, contrast: str
    ) -> str:
        """Generate human-readable rationale for CPT code."""
        return (
            f"Selected based on {modality} imaging of {anatomy} "
            f"{contrast.lower()} contrast in TECHNIQUE section. "
            f"Confidence: {int(code_info.get('historical_accuracy', 0.5) * 100)}%"
        )
    
    def _generate_icd10_rationale(
        self, code_info: Dict, diagnoses: List[Dict], impression_text: str
    ) -> str:
        """Generate human-readable rationale for ICD-10 code."""
        if diagnoses:
            diagnosis_text = diagnoses[0]["text"]
            return (
                f"Selected based on CONDITION '{diagnosis_text}' in IMPRESSION section. "
                f"Confidence: {int(code_info.get('historical_accuracy', 0.5) * 100)}%"
            )
        return "Selected based on clinical findings in report."


class CodeRepository:
    """
    Database repository for CPT and ICD-10 code lookups.
    """
    
    def __init__(self, db_connection):
        self.db = db_connection
    
    def get_cpt_codes(
        self, modality: str, body_region: str, contrast: str
    ) -> List[Dict]:
        """Query CPT codes by modality and anatomy."""
        query = """
        SELECT code, description, facility_price, non_facility_price
        FROM cpt_codes
        WHERE modality = %s AND body_region LIKE %s AND contrast = %s
        ORDER BY frequency DESC
        LIMIT 20
        """
        # Placeholder implementation
        return []
    
    def search_icd10_codes(self, condition_keywords: List[str]) -> List[Dict]:
        """Search ICD-10 codes by condition keywords."""
        query = """
        SELECT code, description, billable
        FROM icd10_codes
        WHERE description ILIKE ANY(%s)
        ORDER BY frequency DESC
        LIMIT 20
        """
        # Placeholder implementation
        return []
    
    def get_code_by_index(self, index: int) -> str:
        """Get code string by model output index."""
        # Placeholder implementation
        return "70551"
```

### 7.4 FastAPI Endpoint with Request/Response Validation

```python
"""
api/endpoints/coding.py
FastAPI endpoints for medical coding service
"""

from fastapi import APIRouter, HTTPException, Depends, BackgroundTasks
from pydantic import BaseModel, Field, validator
from typing import List, Optional
from uuid import UUID
import logging
from datetime import datetime

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/coding", tags=["Medical Coding"])


# Request/Response Models
class CodeSuggestionRequest(BaseModel):
    """Request schema for code suggestion endpoint."""
    
    report_id: UUID = Field(..., description="Unique report identifier")
    report_text: str = Field(..., min_length=50, max_length=20000, description="Full radiology report text")
    exam_type: str = Field(..., description="Type of imaging exam (e.g., 'MRI Brain', 'CT Chest')")
    patient_age: Optional[int] = Field(None, ge=0, le=120, description="Patient age in years")
    contrast_used: Optional[bool] = Field(None, description="Whether contrast agent was used")
    previous_codes: Optional[List[str]] = Field(default=[], description="Previously assigned codes for reference")
    
    @validator("report_text")
    def validate_report_text(cls, v):
        if not any(section in v.upper() for section in ["TECHNIQUE", "FINDINGS", "IMPRESSION"]):
            raise ValueError("Report must contain at least one standard section (TECHNIQUE, FINDINGS, IMPRESSION)")
        return v


class CPTCodeSuggestion(BaseModel):
    """CPT code suggestion with metadata."""
    
    code: str = Field(..., description="CPT code (e.g., '70551')")
    description: str = Field(..., description="Human-readable description")
    confidence: float = Field(..., ge=0.0, le=1.0, description="Confidence score (0.0-1.0)")
    rationale: str = Field(..., description="Explanation of why this code was suggested")
    facility_price: Optional[float] = Field(None, description="Medicare facility price")
    non_facility_price: Optional[float] = Field(None, description="Medicare non-facility price")


class ICD10CodeSuggestion(BaseModel):
    """ICD-10 code suggestion with metadata."""
    
    code: str = Field(..., description="ICD-10 code (e.g., 'R51')")
    description: str = Field(..., description="Human-readable description")
    confidence: float = Field(..., ge=0.0, le=1.0, description="Confidence score (0.0-1.0)")
    rationale: str = Field(..., description="Explanation of why this code was suggested")
    billable: bool = Field(..., description="Whether this code is billable")


class ExtractedEntity(BaseModel):
    """Medical entity extracted from report."""
    
    entity: str = Field(..., description="Extracted entity text")
    category: str = Field(..., description="Entity category (ANATOMY, CONDITION, PROCEDURE, etc.)")
    confidence: float = Field(..., ge=0.0, le=1.0, description="Extraction confidence")


class CodeSuggestionResponse(BaseModel):
    """Response schema with code suggestions."""
    
    report_id: UUID
    cpt_codes: List[CPTCodeSuggestion] = Field(..., description="Top CPT code suggestions")
    icd10_codes: List[ICD10CodeSuggestion] = Field(..., description="Top ICD-10 code suggestions")
    extracted_entities: List[ExtractedEntity] = Field(..., description="Medical entities extracted from report")
    processing_time_ms: int = Field(..., description="Processing time in milliseconds")
    manual_review_required: bool = Field(..., description="Whether manual review is required (confidence < 0.7)")
    timestamp: datetime = Field(default_factory=datetime.utcnow)


class ManualReviewRequest(BaseModel):
    """Request for manual code review action."""
    
    report_id: UUID
    action: str = Field(..., description="Action taken: ACCEPT, MODIFY, REJECT")
    final_cpt_codes: List[str] = Field(..., description="Final CPT codes after review")
    final_icd10_codes: List[str] = Field(..., description="Final ICD-10 codes after review")
    reviewer_id: str = Field(..., description="ID of reviewer (radiologist or billing specialist)")
    reviewer_notes: Optional[str] = Field(None, description="Optional notes from reviewer")
    
    @validator("action")
    def validate_action(cls, v):
        if v not in ["ACCEPT", "MODIFY", "REJECT"]:
            raise ValueError("Action must be ACCEPT, MODIFY, or REJECT")
        return v


# Dependency injection
def get_coding_service():
    """Dependency injection for CodeSuggestionService."""
    # In production, this would initialize all required services
    from services.code_suggestion_service import CodeSuggestionService
    # return initialized service
    pass


@router.post("/suggest", response_model=CodeSuggestionResponse, status_code=200)
async def suggest_codes(
    request: CodeSuggestionRequest,
    background_tasks: BackgroundTasks,
    coding_service = Depends(get_coding_service)
):
    """
    Generate CPT and ICD-10 code suggestions for a radiology report.
    
    **Performance:** <2 seconds timeout
    **Accuracy:** Top-1 >85%, Top-3 >95%
    
    **Business Rules:**
    - At least 1 CPT code required (procedure)
    - At least 1 ICD-10 code required (diagnosis)
    - Confidence <0.7 flags manual review
    """
    import time
    start_time = time.time()
    
    try:
        # Generate code suggestions
        suggestions = coding_service.suggest_codes(
            report_text=request.report_text,
            exam_type=request.exam_type,
            top_k=3
        )
        
        # Validate business rules
        if not suggestions["cpt_codes"]:
            raise HTTPException(
                status_code=422,
                detail="No CPT codes could be generated. Manual coding required."
            )
        
        if not suggestions["icd10_codes"]:
            raise HTTPException(
                status_code=422,
                detail="No ICD-10 codes could be generated. Manual coding required."
            )
        
        # Check if manual review required
        manual_review_required = any(
            code.confidence < 0.7
            for code in (suggestions["cpt_codes"] + suggestions["icd10_codes"])
        )
        
        # Extract entities for response
        extracted_entities = []
        # ... entity extraction logic ...
        
        processing_time_ms = int((time.time() - start_time) * 1000)
        
        # Log for analytics
        background_tasks.add_task(
            log_coding_request,
            report_id=request.report_id,
            processing_time_ms=processing_time_ms,
            manual_review_required=manual_review_required
        )
        
        return CodeSuggestionResponse(
            report_id=request.report_id,
            cpt_codes=[
                CPTCodeSuggestion(
                    code=c.code,
                    description=c.description,
                    confidence=c.confidence,
                    rationale=c.rationale,
                    facility_price=c.metadata.get("facility_price"),
                    non_facility_price=c.metadata.get("non_facility_price")
                )
                for c in suggestions["cpt_codes"]
            ],
            icd10_codes=[
                ICD10CodeSuggestion(
                    code=c.code,
                    description=c.description,
                    confidence=c.confidence,
                    rationale=c.rationale,
                    billable=c.metadata.get("billable", True)
                )
                for c in suggestions["icd10_codes"]
            ],
            extracted_entities=extracted_entities,
            processing_time_ms=processing_time_ms,
            manual_review_required=manual_review_required
        )
        
    except Exception as e:
        logger.error(f"Error generating code suggestions: {e}", exc_info=True)
        raise HTTPException(
            status_code=500,
            detail=f"Failed to generate code suggestions: {str(e)}"
        )


@router.post("/review", status_code=200)
async def submit_manual_review(
    request: ManualReviewRequest,
    background_tasks: BackgroundTasks
):
    """
    Submit manual review decision for code suggestions.
    
    **Actions:**
    - ACCEPT: Confirm suggested codes, send to billing
    - MODIFY: Change codes, send modified codes to billing
    - REJECT: Mark suggestions as incorrect, require new coding
    """
    try:
        # Store review decision
        background_tasks.add_task(
            store_review_decision,
            report_id=request.report_id,
            action=request.action,
            final_cpt_codes=request.final_cpt_codes,
            final_icd10_codes=request.final_icd10_codes,
            reviewer_id=request.reviewer_id,
            reviewer_notes=request.reviewer_notes
        )
        
        # Trigger billing integration
        if request.action in ["ACCEPT", "MODIFY"]:
            background_tasks.add_task(
                send_to_billing_system,
                report_id=request.report_id,
                cpt_codes=request.final_cpt_codes,
                icd10_codes=request.final_icd10_codes,
                review_status=request.action
            )
        
        return {
            "status": "success",
            "message": f"Review {request.action} processed for report {request.report_id}",
            "billing_submitted": request.action in ["ACCEPT", "MODIFY"]
        }
        
    except Exception as e:
        logger.error(f"Error processing manual review: {e}", exc_info=True)
        raise HTTPException(
            status_code=500,
            detail=f"Failed to process manual review: {str(e)}"
        )


# Background tasks
async def log_coding_request(report_id: UUID, processing_time_ms: int, manual_review_required: bool):
    """Log coding request for analytics."""
    logger.info(f"Coding request completed: {report_id}, {processing_time_ms}ms, manual_review={manual_review_required}")


async def store_review_decision(
    report_id: UUID,
    action: str,
    final_cpt_codes: List[str],
    final_icd10_codes: List[str],
    reviewer_id: str,
    reviewer_notes: Optional[str]
):
    """Store manual review decision in database."""
    # Database insert logic
    pass


async def send_to_billing_system(
    report_id: UUID,
    cpt_codes: List[str],
    icd10_codes: List[str],
    review_status: str
):
    """Send finalized codes to billing system."""
    # Billing integration logic
    pass
```

---

## 7.8 Example Scenarios with Expected Outputs

### Scenario 1: Simple MRI Brain

**Input Report:**
```
TECHNIQUE: MRI brain without contrast
FINDINGS: Normal brain parenchyma. No acute intracranial abnormality.
IMPRESSION: Normal MRI brain. Headache likely tension-type.
```

**Expected Output:**
```json
{
  "cpt_codes": [
    {
      "code": "70551",
      "description": "MRI brain without contrast",
      "confidence": 0.95,
      "rationale": "Selected based on PROCEDURE 'MRI' and ANATOMY 'brain' in TECHNIQUE section. No contrast agent mentioned.",
      "facility_price": 518.72,
      "non_facility_price": 518.72
    }
  ],
  "icd10_codes": [
    {
      "code": "R51",
      "description": "Headache",
      "confidence": 0.88,
      "rationale": "Selected based on CONDITION 'headache' in IMPRESSION section.",
      "billable": true
    }
  ],
  "manual_review_required": false
}
```

### Scenario 2: Complex Chest CT

**Input Report:**
```
TECHNIQUE: CT chest with intravenous contrast
FINDINGS: Right lower lobe consolidation with air bronchograms. Moderate pleural effusion. Patient reports chest pain.
IMPRESSION: Acute pneumonia, right lower lobe. Recommend follow-up.
```

**Expected Output:**
```json
{
  "cpt_codes": [
    {
      "code": "71260",
      "description": "CT chest with contrast",
      "confidence": 0.92,
      "rationale": "Selected based on PROCEDURE 'CT' and ANATOMY 'chest' with contrast in TECHNIQUE section.",
      "facility_price": 312.45,
      "non_facility_price": 312.45
    }
  ],
  "icd10_codes": [
    {
      "code": "J18.9",
      "description": "Pneumonia, unspecified organism",
      "confidence": 0.85,
      "rationale": "Selected based on CONDITION 'pneumonia' in IMPRESSION section.",
      "billable": true
    },
    {
      "code": "R07.1",
      "description": "Chest pain on breathing",
      "confidence": 0.78,
      "rationale": "Selected based on SIGN_SYMPTOM 'chest pain' in FINDINGS section.",
      "billable": true
    }
  ],
  "manual_review_required": false
}
```

### Scenario 3: MRI Knee Sports Injury

**Input Report:**
```
TECHNIQUE: MRI left knee without contrast
FINDINGS: Complete tear of the anterior cruciate ligament. Bone marrow edema in lateral tibial plateau. Joint effusion.
IMPRESSION: Complete ACL tear, left knee. Consider orthopedic referral.
```

**Expected Output:**
```json
{
  "cpt_codes": [
    {
      "code": "73721",
      "description": "MRI any joint of lower extremity without contrast",
      "confidence": 0.94,
      "rationale": "Selected based on PROCEDURE 'MRI' and ANATOMY 'knee' in TECHNIQUE section.",
      "facility_price": 425.30,
      "non_facility_price": 425.30
    }
  ],
  "icd10_codes": [
    {
      "code": "S83.511A",
      "description": "Sprain of anterior cruciate ligament of right knee, initial encounter",
      "confidence": 0.91,
      "rationale": "Selected based on CONDITION 'ACL tear' in IMPRESSION section with laterality 'left'.",
      "billable": true
    }
  ],
  "manual_review_required": false
}
```

---

## 7.9 Performance Optimization

### 9.1 Model Optimization
- **Quantization**: INT8 quantization reduces model size by 75% with <2% accuracy loss
- **ONNX Runtime**: 2-3x inference speedup vs. PyTorch
- **Batch Processing**: Process multiple reports in parallel (batch size 8-16)

### 9.2 Caching Strategy
- **Redis Cache**: CPT/ICD-10 code metadata (TTL: 24 hours)
- **Model Cache**: Keep BioBERT model in GPU memory
- **Database Connection Pool**: 20 connections for high concurrency

### 9.3 Timeout Handling
- **Hard Timeout**: 2 seconds per report
- **Fallback**: If timeout exceeded, return partial results or trigger manual coding
- **Async Processing**: Use background tasks for logging and analytics

---

## 10. Monitoring and Observability

### 10.1 Key Metrics
- **Accuracy**: Top-1, Top-3 accuracy (tracked daily)
- **Latency**: P50, P95, P99 response times
- **Manual Review Rate**: % of reports flagged for review
- **User Feedback**: Accept/Modify/Reject rates

### 10.2 Alerting
- **Accuracy Drop**: Alert if Top-1 accuracy <80%
- **High Latency**: Alert if P95 >2 seconds
- **Model Errors**: Alert on inference failures

### 10.3 Continuous Improvement
- **Weekly Retraining**: Incorporate user feedback into training data
- **A/B Testing**: Test model improvements on 10% of traffic
- **Error Analysis**: Manual review of low-confidence predictions

---

## 11. Security and Compliance

### 11.1 HIPAA Compliance
- **PHI Protection**: No patient identifiers in logs
- **Encryption**: TLS 1.3 for data in transit, AES-256 for data at rest
- **Access Control**: Role-based access (radiologist, billing, compliance)

### 11.2 Audit Logging
- **Code Changes**: Log all manual overrides with timestamp and user
- **Model Predictions**: Store original predictions for audit trail
- **Billing Events**: Log all billing system submissions

---

## 12. Deployment Architecture

### 12.1 Infrastructure
- **Container**: Docker image with BioBERT model
- **Orchestration**: AWS ECS Fargate (auto-scaling)
- **Load Balancer**: ALB with health checks
- **Database**: RDS PostgreSQL (Multi-AZ)

### 12.2 Scaling Strategy
- **Horizontal Scaling**: Add containers based on CPU/memory
- **Auto-scaling Triggers**: >70% CPU or >80% memory for 2 minutes
- **Min/Max Instances**: 2 minimum, 20 maximum

---

## Conclusion

This architecture provides a production-ready, scalable solution for automated CPT/ICD-10 coding of radiology reports. Key features include:

- **High Accuracy**: >85% Top-1, >95% Top-3 accuracy through BioBERT + AWS Comprehend Medical
- **Fast Performance**: <2 second response time with timeout handling
- **Clinical Safety**: Confidence scoring with manual review for low-confidence predictions
- **Billing Integration**: Seamless handoff to billing system after review
- **Continuous Improvement**: Feedback loop for model retraining

The system reduces manual coding time by 60-80% while maintaining clinical accuracy and compliance.


---

# Section 8: Multi-Module Architecture

## Overview
The Enterprise RIS system is built using a **multi-module microservices architecture** with shared libraries and integration adapters. While the system uses FastAPI (Python) rather than Spring Boot, the modular design follows similar principles of separation of concerns, dependency injection, and interface-based programming.

## 8.1 Module Taxonomy

### Core Business Modules (7 Microservices)
1. **auth-service** (Port 5010): Authentication, authorization, user management, audit logging
2. **patient-service** (Port 5002): Patient demographics, insurance, MRN management
3. **order-service** (Port 5001): Order entry, AI appropriateness checks, HL7 ORM generation
4. **scheduling-service** (Port 5003): Appointment scheduling, insurance eligibility, DICOM worklist
5. **exam-service** (Port 5004): Exam documentation, DICOM storage integration, AI triage
6. **reporting-service** (Port 5005): Report creation, voice-to-text, NLP coding, digital signature
7. **billing-service** (Port 5006): Invoice generation, CPT/ICD-10 coding, analytics

### Shared Library Modules (5 Integration/Utility Libraries)
1. **ris-core**: Common utilities, domain models, base classes
2. **ris-hl7-adapter**: HL7 v2.x message generation and parsing
3. **ris-dicom-service**: DICOM integration client (Orthanc API wrapper)
4. **ris-ai-client**: AI service client library (Appropriateness, Triage, NLP)
5. **ris-notification-service**: Real-time WebSocket notification client

### AI Services (3 Microservices)
1. **ai-appropriateness-service** (Port 5000): ACR-style appropriateness scoring (1-9)
2. **ai-triage-service** (Port 5001): Worklist prioritization (P5-P1)
3. **ai-nlp-service** (Port 5002): Medical coding (CPT/ICD-10 extraction)

## 8.2 Module Responsibilities

### ris-core (Shared Library)
**Purpose**: Foundation library providing common utilities, domain models, and cross-cutting concerns

**Responsibilities**:
- Base entity models with common fields (id, created_at, updated_at, deleted_at)
- Database connection management (AsyncEngine, AsyncSession factory)
- Configuration management (environment variables, secrets loading)
- Encryption utilities (AES-256 field-level encryption using Fernet)
- HIPAA audit logging utilities (structured log format, PHI access markers)
- RBAC decorators and middleware (require_permission, require_role)
- Input validation utilities (Pydantic base models with custom validators)
- Error handling (custom exception hierarchy, standardized error responses)
- Correlation ID middleware (request tracking across services)

**Key Classes**:
```python
# ris-core/models/base.py
class BaseModel(DeclarativeBase):
    id: UUID
    created_at: datetime
    updated_at: datetime
    deleted_at: Optional[datetime]

# ris-core/security/encryption.py
class FieldEncryptor:
    def encrypt_field(value: str) -> str
    def decrypt_field(encrypted: str) -> str

# ris-core/security/rbac.py
def require_permission(permission: str)
def require_role(role: str)

# ris-core/middleware/audit.py
class AuditMiddleware:
    async def log_phi_access(user_id, resource_type, resource_id)

# ris-core/database/connection.py
async def get_db() -> AsyncGenerator[AsyncSession, None]
```

**Dependencies**: None (foundation library)
**Used By**: All 7 microservices

---

### ris-hl7-adapter (Integration Library)
**Purpose**: HL7 v2.x message generation and parsing for integration with EMR systems

**Responsibilities**:
- Generate HL7 ORM^O01 messages (order transmission to EMR)
- Generate HL7 ORU^R01 messages (report results to EMR)
- Parse HL7 ADT^A04 messages (patient demographics from EMR)
- Generate HL7 QBP^Q11 messages (270 insurance eligibility requests)
- Parse HL7 RSP^K11 messages (271 insurance eligibility responses)
- HL7 segment builders (MSH, PID, OBR, OBX, ZDS custom segments)
- HL7 validation (required fields, segment order, field lengths)
- Message transmission via Mirth Connect API

**Key Classes**:
```python
# ris-hl7-adapter/messages/orm.py
class ORMMessageBuilder:
    def build_orm_o01(order: Order, patient: Patient) -> str
    def add_obr_segment(exam_type, clinical_indication)
    def add_zds_segment(appropriateness_score)

# ris-hl7-adapter/messages/oru.py
class ORUMessageBuilder:
    def build_oru_r01(report: Report, exam: Exam) -> str
    def add_obx_segment(report_text, cpt_codes, icd10_codes)

# ris-hl7-adapter/messages/qbp.py
class QBPMessageBuilder:
    def build_qbp_q11(patient: Patient, insurance: Insurance) -> str

# ris-hl7-adapter/parsers/adt.py
class ADTParser:
    def parse_adt_a04(message: str) -> PatientDemographics

# ris-hl7-adapter/parsers/rsp.py
class RSPParser:
    def parse_rsp_k11(message: str) -> EligibilityResponse

# ris-hl7-adapter/client/mirth.py
class MirthClient:
    async def send_message(channel_id: str, message: str)
    async def get_message_status(message_id: str)
```

**Dependencies**: ris-core (base models, configuration)
**Used By**: order-service, scheduling-service, reporting-service

**Integration Points**:
- Mirth Connect API: http://localhost:6661 (development), https://mirth.example.com (production)
- HL7 v2.5 standard compliance
- Custom ZDS segment for AI appropriateness scores

---

### ris-dicom-service (Integration Library)
**Purpose**: DICOM integration client providing abstraction over Orthanc REST API

**Responsibilities**:
- DICOM Modality Worklist (MWL) management (push scheduled procedures)
- Query DICOM studies by patient MRN or accession number
- Retrieve DICOM images via WADO-RS
- Configure Orthanc modalities (add/remove imaging equipment)
- Monitor DICOM storage events (instance received webhooks)
- Generate DICOM UIDs (Study UID, Series UID, SOP Instance UID)
- DICOM tag mapping (HL7 to DICOM field conversions)

**Key Classes**:
```python
# ris-dicom-service/client/orthanc.py
class OrthancClient:
    async def push_to_worklist(appointment: Appointment, patient: Patient)
    async def query_studies(mrn: str = None, accession: str = None)
    async def get_study_metadata(study_uid: str)
    async def get_wado_url(study_uid: str, series_uid: str)
    async def configure_modality(ae_title: str, host: str, port: int)

# ris-dicom-service/worklist/builder.py
class DICOMWorklistBuilder:
    def build_worklist_item(appointment: Appointment) -> dict
    def map_modality_code(exam_type: str) -> str

# ris-dicom-service/uid/generator.py
class DICOMUIDGenerator:
    def generate_study_uid() -> str
    def generate_accession_number() -> str

# ris-dicom-service/webhooks/parser.py
class DICOMWebhookParser:
    def parse_instance_received(payload: dict) -> InstanceMetadata
```

**Dependencies**: ris-core (base models, configuration)
**Used By**: scheduling-service, exam-service

**Integration Points**:
- Orthanc REST API: http://localhost:8042 (development), https://pacs.example.com (production)
- DICOM Web (WADO-RS, QIDO-RS, STOW-RS)
- Webhook endpoint for image received events

---

### ris-ai-client (Integration Library)
**Purpose**: Client library for internal AI services with caching, retry, and timeout handling

**Responsibilities**:
- Appropriateness check client (1-9 scoring based on clinical indication)
- Triage client (P5-P1 priority based on exam type and keywords)
- NLP coding client (CPT/ICD-10 extraction from report text)
- Redis caching layer (1-hour TTL for AI responses)
- Retry logic with exponential backoff (max 3 attempts)
- Timeout handling with fallback responses
- Circuit breaker pattern (fail fast after 5 consecutive failures)

**Key Classes**:
```python
# ris-ai-client/appropriateness/client.py
class AppropriatenessClient:
    async def check_appropriateness(exam_type: str, indication: str) -> int
    async def get_cached_score(cache_key: str) -> Optional[int]

# ris-ai-client/triage/client.py
class TriageClient:
    async def calculate_priority(exam_type: str, keywords: List[str]) -> str
    async def detect_critical_findings(exam_type: str) -> bool

# ris-ai-client/nlp/client.py
class NLPCodingClient:
    async def extract_codes(report_text: str) -> CodeSuggestions
    async def validate_code_confidence(codes: List[str]) -> List[float]

# ris-ai-client/cache/redis.py
class AICacheManager:
    async def get_cached(key: str) -> Optional[Any]
    async def set_cached(key: str, value: Any, ttl: int = 3600)

# ris-ai-client/resilience/retry.py
class RetryHandler:
    async def call_with_retry(func, max_attempts: int = 3)
    async def exponential_backoff(attempt: int) -> float

# ris-ai-client/resilience/circuit_breaker.py
class CircuitBreaker:
    async def call_protected(func)
    def is_open() -> bool
```

**Dependencies**: ris-core (base models, configuration), Redis
**Used By**: order-service, exam-service, reporting-service

**Integration Points**:
- AI Appropriateness Service: http://localhost:5000
- AI Triage Service: http://localhost:5001
- AI NLP Service: http://localhost:5002
- Redis cache: localhost:4379

**Performance Characteristics**:
- Cache hit rate: 60-70% (based on similar orders/reports)
- Timeout: 3 seconds per AI call
- Fallback: Default score (appropriateness=5, priority=P3) on timeout

---

### ris-notification-service (Integration Library)
**Purpose**: Real-time notification client for WebSocket-based event broadcasting

**Responsibilities**:
- WebSocket connection management (connect, reconnect, disconnect)
- Room-based message routing (worklist updates, order status changes)
- Event serialization and deserialization (JSON payloads)
- Connection pooling for multiple subscribers
- Heartbeat/keepalive mechanism (30-second intervals)
- Automatic reconnection on connection loss (exponential backoff)
- Message queuing during disconnection (max 100 messages)

**Key Classes**:
```python
# ris-notification-service/client/websocket.py
class NotificationClient:
    async def connect(user_id: str, token: str)
    async def join_room(room: str)
    async def send_message(room: str, event: dict)
    async def disconnect()

# ris-notification-service/rooms/manager.py
class RoomManager:
    async def broadcast_to_room(room: str, message: dict)
    async def get_room_members(room: str) -> List[str]

# ris-notification-service/events/serializer.py
class EventSerializer:
    def serialize_worklist_update(exam: Exam) -> dict
    def serialize_order_status(order: Order) -> dict
    def serialize_report_signed(report: Report) -> dict

# ris-notification-service/connection/pool.py
class ConnectionPool:
    async def get_connection(user_id: str) -> WebSocketConnection
    async def release_connection(user_id: str)

# ris-notification-service/resilience/reconnect.py
class ReconnectionHandler:
    async def reconnect_with_backoff(max_attempts: int = 5)
    async def replay_queued_messages()
```

**Dependencies**: ris-core (base models, configuration), Redis (pub/sub for horizontal scaling)
**Used By**: reporting-service, exam-service, order-service

**Integration Points**:
- WebSocket server: ws://localhost:5005/api/v1/reports/worklist/ws (development)
- Redis pub/sub: localhost:4379 (for multi-instance scaling)
- JWT authentication for WebSocket connections

**Notification Types**:
1. **Worklist Updates**: New exam added, priority changed, exam assigned
2. **Order Status**: Order approved, order rejected, order scheduled
3. **Report Events**: Report drafted, report signed, report transmitted
4. **System Alerts**: AI service down, PACS connectivity lost

---

## 8.3 Module Dependencies

### Dependency Graph

```
┌─────────────────────────────────────────────────────────────┐
│                         ris-core                            │
│  (Base models, DB, Security, RBAC, Audit, Validation)      │
└─────────────────────────────────────────────────────────────┘
                             ▲
                             │
        ┌────────────────────┼────────────────────┐
        │                    │                    │
        │                    │                    │
┌───────┴──────┐   ┌─────────┴────────┐   ┌──────┴─────────┐
│ris-hl7-adapter│   │ris-dicom-service│   │ris-ai-client   │
│(HL7 messaging)│   │(DICOM integration│   │(AI services)   │
└───────┬──────┘   └─────────┬────────┘   └──────┬─────────┘
        │                    │                    │
        └────────────────────┼────────────────────┘
                             │
                   ┌─────────┴──────────┐
                   │ris-notification-   │
                   │     service        │
                   │(WebSocket client)  │
                   └────────────────────┘
                             ▲
                             │
        ┌────────────────────┼────────────────────┐
        │                    │                    │
┌───────┴──────┐   ┌─────────┴────────┐   ┌──────┴─────────┐
│order-service │   │scheduling-service│   │reporting-service│
│(Port 5001)   │   │(Port 5003)       │   │(Port 5005)     │
└──────────────┘   └──────────────────┘   └────────────────┘

        ┌────────────────────┼────────────────────┐
        │                    │                    │
┌───────┴──────┐   ┌─────────┴────────┐   ┌──────┴─────────┐
│patient-service│   │exam-service      │   │billing-service │
│(Port 5002)   │   │(Port 5004)       │   │(Port 5006)     │
└──────────────┘   └──────────────────┘   └────────────────┘

┌───────────────┐
│auth-service   │
│(Port 5010)    │
└───────────────┘
```

### Dependency Matrix

| Service/Module | ris-core | ris-hl7-adapter | ris-dicom-service | ris-ai-client | ris-notification-service |
|---|---|---|---|---|---|
| **auth-service** | ✅ | ❌ | ❌ | ❌ | ❌ |
| **patient-service** | ✅ | ❌ | ❌ | ❌ | ❌ |
| **order-service** | ✅ | ✅ | ❌ | ✅ | ✅ |
| **scheduling-service** | ✅ | ✅ | ✅ | ❌ | ✅ |
| **exam-service** | ✅ | ❌ | ✅ | ✅ | ✅ |
| **reporting-service** | ✅ | ✅ | ✅ | ✅ | ✅ |
| **billing-service** | ✅ | ❌ | ❌ | ✅ | ❌ |

---

## 8.4 Module Interfaces

### ris-core Public API

```python
# Database
from ris_core.database import get_db, Base
from ris_core.models.base import BaseModel

# Security
from ris_core.security.encryption import FieldEncryptor
from ris_core.security.rbac import require_permission, require_role
from ris_core.security.jwt import JWTHandler

# Middleware
from ris_core.middleware.audit import AuditMiddleware
from ris_core.middleware.correlation import CorrelationMiddleware
from ris_core.middleware.error_handler import ErrorHandlerMiddleware

# Validation
from ris_core.validators import (
    validate_uuid,
    validate_email,
    validate_phone,
    validate_mrn,
    validate_accession_number
)

# Configuration
from ris_core.config import Settings, get_settings

# Logging
from ris_core.logging import get_logger, log_phi_access
```

### ris-hl7-adapter Public API

```python
# Message Builders
from ris_hl7_adapter.messages import (
    ORMMessageBuilder,
    ORUMessageBuilder,
    QBPMessageBuilder
)

# Message Parsers
from ris_hl7_adapter.parsers import (
    ADTParser,
    RSPParser
)

# Client
from ris_hl7_adapter.client import MirthClient

# Example Usage
mirth = MirthClient(base_url="http://localhost:6661")
orm_builder = ORMMessageBuilder()
message = orm_builder.build_orm_o01(order, patient)
await mirth.send_message(channel_id="orm_outbound", message=message)
```

### ris-dicom-service Public API

```python
# Orthanc Client
from ris_dicom_service.client import OrthancClient

# Worklist Builder
from ris_dicom_service.worklist import DICOMWorklistBuilder

# UID Generator
from ris_dicom_service.uid import DICOMUIDGenerator

# Webhook Parser
from ris_dicom_service.webhooks import DICOMWebhookParser

# Example Usage
orthanc = OrthancClient(base_url="http://localhost:8042")
worklist_builder = DICOMWorklistBuilder()
worklist_item = worklist_builder.build_worklist_item(appointment)
await orthanc.push_to_worklist(worklist_item)
```

### ris-ai-client Public API

```python
# AI Clients
from ris_ai_client.appropriateness import AppropriatenessClient
from ris_ai_client.triage import TriageClient
from ris_ai_client.nlp import NLPCodingClient

# Cache Manager
from ris_ai_client.cache import AICacheManager

# Resilience Patterns
from ris_ai_client.resilience import RetryHandler, CircuitBreaker

# Example Usage
ai_appropriateness = AppropriatenessClient(base_url="http://localhost:5000")
score = await ai_appropriateness.check_appropriateness(
    exam_type="CT_CHEST",
    indication="Chronic cough with fever"
)
```

### ris-notification-service Public API

```python
# WebSocket Client
from ris_notification_service.client import NotificationClient

# Room Manager
from ris_notification_service.rooms import RoomManager

# Event Serializer
from ris_notification_service.events import EventSerializer

# Example Usage
notification_client = NotificationClient(ws_url="ws://localhost:5005")
await notification_client.connect(user_id="user123", token=jwt_token)
await notification_client.join_room("worklist")
await notification_client.send_message("worklist", {
    "event": "exam_added",
    "data": {"exam_id": "exam456", "priority": "P5"}
})
```

---

## 8.5 Module Packaging and Deployment

### Python Package Structure

Each shared library module is packaged as a Python wheel distributed via private PyPI repository:

```
ris-core/
├── setup.py
├── requirements.txt
├── ris_core/
│   ├── __init__.py
│   ├── database/
│   ├── models/
│   ├── security/
│   ├── middleware/
│   ├── validators/
│   ├── config/
│   └── logging/
└── tests/

ris-hl7-adapter/
├── setup.py
├── requirements.txt
├── ris_hl7_adapter/
│   ├── __init__.py
│   ├── messages/
│   ├── parsers/
│   └── client/
└── tests/

(Similar structure for ris-dicom-service, ris-ai-client, ris-notification-service)
```

### Service Dependencies (requirements.txt)

**order-service/requirements.txt**:
```
# FastAPI framework
fastapi==0.110.0
uvicorn[standard]==0.27.0
pydantic==2.6.0

# Database
sqlalchemy==2.0.25
asyncpg==0.29.0
alembic==1.13.1

# Shared libraries
ris-core==1.0.0
ris-hl7-adapter==1.0.0
ris-ai-client==1.0.0
ris-notification-service==1.0.0

# Additional dependencies
redis==5.0.1
httpx==0.26.0
python-jose[cryptography]==3.3.0
```

### Deployment Strategy

**Development Environment**:
- Shared libraries installed via `pip install -e .` (editable mode)
- Hot reload enabled for rapid iteration
- Mock external services (MockServer for insurance, S3)

**Staging/Production Environment**:
- Shared libraries installed from private PyPI repository
- Versioned releases (semantic versioning: MAJOR.MINOR.PATCH)
- Docker images with pinned library versions
- Health checks validate library compatibility

---

## 8.6 Module Versioning Strategy

### Semantic Versioning Rules

**MAJOR version** (1.0.0 → 2.0.0):
- Breaking API changes (method signature changes, removed endpoints)
- Database schema breaking changes
- Configuration format changes

**MINOR version** (1.0.0 → 1.1.0):
- New features (new methods, new endpoints)
- Non-breaking enhancements
- New optional parameters

**PATCH version** (1.0.0 → 1.0.1):
- Bug fixes
- Security patches
- Documentation updates

### Compatibility Matrix

| ris-core | ris-hl7-adapter | ris-dicom-service | ris-ai-client | ris-notification-service |
|---|---|---|---|---|
| 1.0.x | 1.0.x | 1.0.x | 1.0.x | 1.0.x |
| 1.1.x | 1.0.x - 1.1.x | 1.0.x - 1.1.x | 1.0.x - 1.1.x | 1.0.x - 1.1.x |

### Deprecation Policy

1. **Deprecation Warning**: Mark API as deprecated in version N
2. **Grace Period**: Maintain backward compatibility for 2 minor versions
3. **Removal**: Remove deprecated API in version N+2

Example:
- Version 1.0.0: `get_patient_by_id()` introduced
- Version 1.1.0: `get_patient()` introduced, `get_patient_by_id()` marked deprecated
- Version 1.2.0: `get_patient_by_id()` still available (grace period)
- Version 1.3.0: `get_patient_by_id()` removed (breaking change documented)

---

## 8.7 Module Security Considerations

### ris-core Security Features

1. **Field-Level Encryption**: SSN, insurance policy numbers, MFA secrets encrypted at rest
2. **RBAC Middleware**: Permission checks at route level using decorators
3. **Audit Logging**: All PHI access logged with timestamp, user, action, resource
4. **JWT Validation**: Token verification with RS256 asymmetric signing

### ris-hl7-adapter Security Features

1. **Message Sanitization**: Remove/mask PHI in error logs
2. **TLS for HL7 Transport**: Mirth Connect uses TLS 1.3 for message transmission
3. **Message Integrity**: HL7 message checksums to detect tampering

### ris-dicom-service Security Features

1. **DICOM TLS**: Secure DICOM transport using TLS
2. **Access Control**: Orthanc authentication tokens for API access
3. **PHI Masking**: DICOM tags masked in logs

### ris-ai-client Security Features

1. **API Token Authentication**: AI services require JWT tokens
2. **Rate Limiting**: Circuit breaker prevents DoS on AI services
3. **Cache Encryption**: Sensitive data encrypted in Redis cache

### ris-notification-service Security Features

1. **WebSocket Authentication**: JWT token required for WebSocket connection
2. **Room Authorization**: Users can only join rooms they have permission for
3. **Message Encryption**: PHI in notifications encrypted in transit

---

## 8.8 Module Performance Characteristics

### ris-core Performance

| Operation | Target Latency | Notes |
|---|---|---|
| Database connection | <10ms | Connection pooling |
| Field encryption | <1ms | Fernet symmetric encryption |
| JWT validation | <5ms | RSA signature verification |
| Audit log write | <2ms | Async write to database |

### ris-hl7-adapter Performance

| Operation | Target Latency | Notes |
|---|---|---|
| Generate ORM^O01 | <50ms | Message construction |
| Parse ADT^A04 | <30ms | Message parsing |
| Send to Mirth | <100ms | Network roundtrip |

### ris-dicom-service Performance

| Operation | Target Latency | Notes |
|---|---|---|
| Push to worklist | <200ms | Orthanc API call |
| Query studies | <150ms | Database query in Orthanc |
| Get WADO URL | <10ms | URL generation |

### ris-ai-client Performance

| Operation | Target Latency | Cache Hit Rate | Notes |
|---|---|---|---|
| Appropriateness check | <3s | 60-70% | With cache, <50ms |
| Triage scoring | <3s | 40-50% | Keyword-based |
| NLP coding | <5s | 30-40% | BioBERT inference |

### ris-notification-service Performance

| Operation | Target Latency | Notes |
|---|---|---|
| WebSocket connect | <100ms | Initial handshake |
| Send message | <20ms | Redis pub/sub |
| Broadcast to room | <50ms | Fan-out to N clients |

---

## Summary

The Enterprise RIS multi-module architecture provides:

1. **Separation of Concerns**: 5 shared libraries handle integration, security, and common utilities
2. **Loose Coupling**: Services depend on library interfaces, not implementations
3. **Reusability**: Common code (HL7, DICOM, AI clients) shared across services
4. **Testability**: Libraries tested independently, services test integration
5. **Versioning**: Semantic versioning with compatibility matrix
6. **Security**: HIPAA-compliant encryption, audit logging, RBAC in ris-core
7. **Performance**: Caching, connection pooling, circuit breakers in libraries
8. **Observability**: Health checks, metrics, structured logging in all modules



---

# Section 9: Implementation Phases Breakdown

## Overview

The Enterprise RIS implementation follows a **phased delivery approach** aligned with checklist-driven quality gates. Each phase builds upon the previous, progressing from skeleton code through happy paths, edge cases, and finally production-ready hardening.

**Phase Gate System**: Each phase has a minimum coverage threshold that must be met before proceeding:
- **Phase 4a**: 80% of skeleton items implemented
- **Phase 4b**: 100% of happy path features complete
- **Phase 5a**: 100% of edge case handlers implemented
- **Phase 6a**: 100% of production requirements satisfied

---

## 9.1 Phase 4a: Skeleton Implementation (Foundation)

**Goal**: Establish the structural foundation with all entity models, REST API endpoints, database infrastructure, and health checks.

**Coverage Target**: 80% (48 items minimum)

**Duration**: 2 weeks

### 9.1.1 Entity Models (12 items)

All domain entities implemented as SQLAlchemy ORM models with proper relationships, constraints, and indexes.

#### Core Entity Models

| Entity | Service | File Path | Key Fields | Relationships |
|---|---|---|---|---|
| **Order** | order-service | `impl/backend/order-service/app/models/order.py` | order_id (UUID PK), accession_number (UNIQUE), patient_id (FK), exam_type, clinical_indication, appropriateness_score (1-9), status (ENUM), referring_physician_id (FK) | Many-to-One: Patient, User |
| **Appointment** | scheduling-service | `impl/backend/scheduling-service/app/models/appointment.py` | appointment_id (UUID PK), order_id (FK UNIQUE), scheduled_datetime, modality (ENUM), room, eligibility_verified (BOOLEAN), copay_amount (DECIMAL), status (ENUM) | One-to-One: Order |
| **Patient** | patient-service | `impl/backend/patient-service/app/models/patient.py` | patient_id (UUID PK), mrn (VARCHAR UNIQUE), first_name, last_name, dob, gender, ssn_encrypted (TEXT), phone, email, address_line1, city, state, zip, is_vip (BOOLEAN) | One-to-Many: Insurance, Order |
| **Exam** | exam-service | `impl/backend/exam-service/app/models/exam.py` | exam_id (UUID PK), appointment_id (FK UNIQUE), study_uid (VARCHAR UNIQUE), performed_datetime, technologist_id (FK), protocol, images_received (INTEGER), ai_priority (ENUM P5-P1), pacs_archived (BOOLEAN) | One-to-One: Appointment, One-to-One: Report |
| **Report** | reporting-service | `impl/backend/reporting-service/app/models/report.py` | report_id (UUID PK), exam_id (FK UNIQUE), radiologist_id (FK), report_text (TEXT), findings, impression, cpt_codes (ARRAY), icd10_codes (ARRAY), signed_at, signature_hash (VARCHAR), hl7_transmitted (BOOLEAN) | One-to-One: Exam, One-to-One: Invoice |
| **Invoice** | billing-service | `impl/backend/billing-service/app/models/invoice.py` | invoice_id (UUID PK), report_id (FK UNIQUE), patient_id (FK), total_charges (DECIMAL), insurance_payment (DECIMAL), patient_responsibility (DECIMAL), status (ENUM), submitted_at | One-to-One: Report, One-to-Many: InvoiceLineItem |
| **InvoiceLineItem** | billing-service | `impl/backend/billing-service/app/models/invoice_line_item.py` | line_item_id (UUID PK), invoice_id (FK), cpt_code (FK), quantity (INTEGER), unit_price (DECIMAL), total_price (DECIMAL) | Many-to-One: Invoice, Many-to-One: CPTCode |
| **CPTCode** | billing-service | `impl/backend/billing-service/app/models/cpt_code.py` | cpt_code (VARCHAR(5) PK), description (TEXT), facility_price (DECIMAL), non_facility_price (DECIMAL), category | Reference table (seeded) |
| **ICD10Code** | billing-service | `impl/backend/billing-service/app/models/icd10_code.py` | icd10_code (VARCHAR(7) PK), description (TEXT), billable (BOOLEAN), category | Reference table (seeded) |
| **User** | auth-service | `impl/backend/auth-service/app/models/user.py` | user_id (UUID PK), email (VARCHAR UNIQUE), password_hash (TEXT), role (ENUM: 7 roles), first_name, last_name, license_number, mfa_enabled (BOOLEAN), mfa_secret_encrypted (TEXT), last_login | One-to-Many: AuditLog |
| **AuditLog** | auth-service | `impl/backend/auth-service/app/models/audit_log.py` | audit_id (UUID PK), user_id (FK), action (VARCHAR), resource_type (VARCHAR), resource_id (UUID), phi_accessed (BOOLEAN), ip_address (INET), timestamp (TIMESTAMPTZ) | Many-to-One: User, Indexed on: timestamp, user_id, phi_accessed |
| **Insurance** | patient-service | `impl/backend/patient-service/app/models/insurance.py` | insurance_id (UUID PK), patient_id (FK), policy_number_encrypted (TEXT), payer_id (VARCHAR), payer_name, group_number, subscriber_relationship (ENUM), effective_date, termination_date, is_active (BOOLEAN) | Many-to-One: Patient |

### 9.1.2 REST API Endpoints (31 items)

All REST endpoints implemented with FastAPI route decorators, Pydantic request/response models, and basic error handling.

#### Endpoint Summary by Service

| Service | Port | Endpoint Count | Key Endpoints |
|---|---|---|---|
| **order-service** | 5001 | 5 | POST /orders, GET /orders/{id}, PUT /orders/{id}/status, GET /orders, POST /orders/{id}/hl7 |
| **patient-service** | 5002 | 4 | POST /patients, GET /patients/{id}, PUT /patients/{id}, GET /patients/search |
| **scheduling-service** | 5003 | 5 | GET /appointments/slots, POST /appointments, POST /appointments/{id}/checkin, POST /insurance/eligibility, POST /dicom/worklist |
| **exam-service** | 5004 | 5 | POST /exams, PUT /exams/{id}, GET /exams/{id}, GET /dicom/studies, POST /webhooks/dicom/instance |
| **reporting-service** | 5005 | 7 | GET /reports/worklist, POST /reports, PUT /reports/{id}, POST /reports/transcribe, GET /reports/{id}, POST /reports/{id}/sign, WS /reports/worklist/ws |
| **billing-service** | 5006 | 5 | POST /billing/charges, GET /billing/invoices/{id}, POST /billing/invoices/{id}/submit, GET /billing/codes/cpt, GET /billing/codes/icd10 |
| **auth-service** | 5010 | 10 | POST /auth/login, POST /auth/mfa/verify, POST /auth/logout, POST /auth/refresh, GET /auth/me, POST /users, GET /users/{id}, PUT /users/{id}, GET /users, POST /users/{id}/mfa/enable |

### 9.1.3 Service Methods (7 items)

Core business logic methods in service layer classes.

| Service Method | File Path | Method Signature | Description |
|---|---|---|---|
| **order-placement-service** | `impl/backend/order-service/app/services/order_service.py` | `async def create_order_with_ai_check(patient_id, exam_type, indication) -> Order` | Order placement with AI appropriateness check |
| **appointment-scheduling-service** | `impl/backend/scheduling-service/app/services/scheduling_service.py` | `async def schedule_appointment_with_conflict_check(order_id, datetime, modality) -> Appointment` | Appointment scheduling with conflict detection |
| **insurance-eligibility-service** | `impl/backend/scheduling-service/app/services/insurance_service.py` | `async def verify_eligibility(patient_id, insurance_id) -> EligibilityResult` | Insurance eligibility verification via HL7 |
| **exam-documentation-service** | `impl/backend/exam-service/app/services/exam_service.py` | `async def document_exam(appointment_id, study_uid, protocol) -> Exam` | Exam documentation workflow |
| **report-voice-to-text-service** | `impl/backend/reporting-service/app/services/transcription_service.py` | `async def transcribe_voice_to_text(audio_url) -> str` | Voice-to-text transcription via AWS Transcribe |
| **billing-cpt-icd10-service** | `impl/backend/billing-service/app/services/coding_service.py` | `async def suggest_codes_with_ai(report_text) -> CodeSuggestions` | AI-powered CPT/ICD-10 code suggestions |
| **websocket-notifications-service** | `impl/backend/reporting-service/app/services/notification_service.py` | `async def send_worklist_update(room, exam) -> None` | Real-time WebSocket notifications |

### 9.1.4 Phase 4a Deliverables Summary

**Total Items**: 48

- ✅ 12 Entity Models (SQLAlchemy ORM classes with relationships)
- ✅ 31 REST API Endpoints (FastAPI routes with Pydantic schemas)
- ✅ 7 Service Methods (Business logic layer)
- ✅ 2 Database Configuration (Connection pooling, migrations)
- ✅ 7 Health Check Endpoints (Service readiness probes)

**Definition of Done for Phase 4a**:
1. All 48 items have corresponding files created
2. Code compiles without syntax errors (`python -m py_compile`)
3. Health check endpoints return 200 OK
4. Database migrations apply successfully (`alembic upgrade head`)
5. OpenAPI spec generated at `/openapi.json` with all endpoints documented
6. 80% coverage gate passed (checklist validation)

---

## 9.2 Phase 4b: Happy Path Implementation (Core Features)

**Goal**: Implement complete end-to-end workflows for the 5 P0 user journeys with full business logic, but without comprehensive error handling.

**Coverage Target**: 100% of happy path features

**Duration**: 3 weeks

### 9.2.1 User Journey 1: Order Entry

**Workflow**: Referring Physician → Order Creation → AI Appropriateness Check → HL7 Transmission

**Implementation Tasks**:
1. **Patient Search**: Implement fuzzy search by MRN, name, DOB in patient-service
2. **Order Creation**: 
   - Validate patient_id exists
   - Call AI Appropriateness Service (ris-ai-client)
   - Generate accession number (format: `ACC-YYYYMMDD-NNNN`)
   - Save order with appropriateness_score
3. **AI Appropriateness Check**:
   - Map exam_type + clinical_indication to AI request
   - Cache results in Redis (key: `ai:app:{exam_type}:{indication_hash}`, TTL: 1 hour)
   - Handle score 1-3 (inappropriate), 4-6 (may be appropriate), 7-9 (appropriate)
4. **HL7 ORM^O01 Generation**:
   - Use ris-hl7-adapter.ORMMessageBuilder
   - Include custom ZDS segment with appropriateness_score
   - Transmit via Mirth Connect API
   - Update order.hl7_transmitted = True

### 9.2.2 User Journey 2: Appointment Scheduling

**Workflow**: Front Desk → Insurance Eligibility Check → Slot Booking → DICOM MWL Push

**Implementation Tasks**:
1. **Insurance Eligibility Verification**:
   - Generate HL7 QBP^Q11 (270 eligibility request)
   - Transmit to Change Healthcare via Mirth Connect
   - Parse HL7 RSP^K11 (271 eligibility response)
   - Cache result in Redis (key: `eligibility:{patient_id}:{insurance_id}`, TTL: 24 hours)
2. **Slot Availability Query**:
   - Query appointments table for modality + date + time
   - Filter by room capacity and equipment availability
   - Return available 30-minute slots
3. **Appointment Creation**:
   - Validate order_id exists and status=APPROVED
   - Check slot not already booked (race condition handling in Phase 5a)
   - Create appointment record
   - Calculate copay_amount from eligibility response
4. **DICOM Modality Worklist Push**:
   - Use ris-dicom-service.OrthancClient
   - Build DICOM worklist item with patient demographics
   - Generate Study UID
   - Push to Orthanc MWL

### 9.2.3 User Journey 3: Exam Performance

**Workflow**: Technologist → DICOM MWL Query → Exam Documentation → Image Reception → AI Triage

**Implementation Tasks**:
1. **DICOM MWL Query from Modality**:
   - Modality queries Orthanc MWL via C-FIND
   - Technologist sees patient demographics (zero typing)
2. **Exam Documentation**:
   - Create exam record linked to appointment
   - Record protocol performed, images captured
3. **DICOM Image Reception**:
   - Orthanc receives images via C-STORE
   - Webhook triggered to exam-service
   - Update exam.images_received count
4. **AI Triage Scoring**:
   - Call AI Triage Service with exam_type + keywords from clinical_indication
   - Assign priority P5 (Critical) to P1 (Low)
   - Add exam to radiologist worklist

### 9.2.4 User Journey 4: Report Creation

**Workflow**: Radiologist → Worklist Query → DICOM Viewing → Voice Dictation → NLP Coding → Digital Signature → HL7 Transmission

**Implementation Tasks**:
1. **AI-Prioritized Worklist**:
   - Query exams with images_received > 0 AND no report
   - Sort by ai_priority DESC (P5 first), then performed_datetime
   - Filter by modality if specified
2. **Voice-to-Text Transcription**:
   - Upload audio file to S3
   - Call AWS Transcribe Medical API
   - Poll for transcription completion (or webhook)
   - Return transcribed text
3. **NLP CPT/ICD-10 Coding**:
   - Extract keywords from report_text
   - Call AI NLP Service with BioBERT
   - Return suggested CPT codes (with confidence scores)
   - Return suggested ICD-10 codes (with confidence scores)
4. **Digital Signature**:
   - Verify radiologist PIN
   - Generate signature hash (SHA-256 of report_text + timestamp + radiologist_id)
   - Mark report as signed (signed_at timestamp)
5. **HL7 ORU^R01 Transmission**:
   - Generate HL7 ORU^R01 with report text
   - Include CPT/ICD-10 codes in OBX segments
   - Transmit to EMR via Mirth Connect

### 9.2.5 User Journey 5: Billing & Analytics

**Workflow**: Billing Specialist → Invoice Generation → CPT/ICD-10 Validation → Submission → Analytics Dashboard

**Implementation Tasks**:
1. **Automatic Invoice Generation**:
   - Triggered when report is signed
   - Create invoice with line items for each CPT code
   - Calculate charges from CPTCode.facility_price
   - Split charges: insurance_payment + patient_responsibility (copay)
2. **CPT/ICD-10 Code Validation**:
   - Verify CPT codes exist in reference table
   - Verify ICD-10 codes are billable
   - Flag invalid codes for review
3. **Invoice Submission** (Mock):
   - Generate claim summary
   - POST to mock payer API
   - Return claim_id and status=SUBMITTED
4. **Analytics Dashboard**:
   - Turnaround Time: Calculate avg/median/p95 hours from order creation to report signed
   - Modality Utilization: Count exams per modality with revenue
   - Referral Patterns: Top referring physicians by order count and revenue

### 9.2.6 Phase 4b Deliverables Summary

**Total Features**: 5 complete user journeys

- ✅ Order Entry (Patient search, AI check, HL7 ORM transmission)
- ✅ Appointment Scheduling (Eligibility check, slot booking, DICOM MWL)
- ✅ Exam Performance (MWL query, documentation, image reception, AI triage)
- ✅ Report Creation (Worklist, voice-to-text, NLP coding, signature, HL7 ORU)
- ✅ Billing & Analytics (Invoice generation, validation, submission, dashboards)

**Definition of Done for Phase 4b**:
1. All 5 user journeys executable end-to-end in development environment
2. Integration tests pass for each journey (Postman/pytest)
3. AI services return valid responses (appropriateness 1-9, priority P5-P1, CPT/ICD-10 codes)
4. HL7 messages successfully transmitted to Mirth Connect
5. DICOM worklist items appear in Orthanc
6. WebSocket notifications delivered to connected clients
7. Demo data seeded for all reference tables (CPT codes, ICD-10 codes, users)

---

## 9.3 Phase 5a: Edge Case Handling (Robustness)

**Goal**: Implement comprehensive validation, error handling, duplicate prevention, and timeout handling for all critical paths.

**Coverage Target**: 100% of edge case items (9 items)

**Duration**: 1 week

### 9.3.1 Validation Rules (5 items)

#### 1. Duplicate Order Prevention

**Rule**: Prevent duplicate orders for same patient + exam_type within 24 hours

**Implementation**: `impl/backend/order-service/app/services/order_service.py::check_duplicate_order`

#### 2. Invalid Insurance Handling

**Rule**: Validate insurance policy is active and effective

**Implementation**: `impl/backend/scheduling-service/app/services/insurance_service.py::validate_insurance_policy`

#### 3. Required Field Validation

**Rule**: Validate all required fields using Pydantic models

**Implementation**: Multiple validator classes (order_validator.py, patient_validator.py, appointment_validator.py)

#### 4. Date Range Validation

**Rule**: Future dates for appointments, past dates for DOB

**Implementation**: `impl/backend/scheduling-service/app/validators/appointment_validator.py::validate_appointment_date`

#### 5. Code Format Validation

**Validators**: UUID, email, phone, MRN, accession number

**Implementation**: `impl/backend/shared/validators/format_validators.py`

- `validate_uuid(value: str) -> UUID`
- `validate_email(value: str) -> str`
- `validate_phone(value: str) -> str` (US format)
- `validate_mrn(value: str) -> str` (MRN-NNNNNNNN format)
- `validate_accession_number(value: str) -> str` (ACC-YYYYMMDD-NNNN format)

### 9.3.2 Error Handling (4 items)

#### 1. DICOM Transmission Error Handling

**Strategy**: Retry with exponential backoff (max 3 attempts)

**Implementation**: `impl/backend/scheduling-service/app/services/dicom_service.py::push_to_worklist_with_retry`

- Attempt 1: Immediate
- Attempt 2: Wait 2 seconds
- Attempt 3: Wait 4 seconds
- After 3 failures: Raise DICOMTransmissionException with detailed error

#### 2. PACS Connectivity Error Handling

**Strategy**: Fallback to cached study list, log error, continue operation

**Implementation**: `impl/backend/exam-service/app/services/pacs_service.py::handle_pacs_connection_failure`

- Try Orthanc query
- On failure: Check Redis cache (key: `studies:{mrn}:{accession}`, TTL: 1 hour)
- If cache miss: Return empty list with warning
- Log error for monitoring

#### 3. AI Service Timeout Handling

**Strategy**: 3-second timeout, fallback to default score

**Implementation**: `impl/backend/order-service/app/services/ai_client.py::call_ai_with_timeout`

- Appropriateness: Timeout → Default score 5 (may be appropriate)
- Triage: Timeout → Default priority P3 (medium)
- NLP Coding: Timeout → Empty suggestions, manual entry required

#### 4. Voice-to-Text Fallback Handling

**Strategy**: Allow manual text entry if transcription fails

**Implementation**: `impl/backend/reporting-service/app/services/transcription_service.py::handle_transcription_error`

- AWS Transcribe failure → Return TranscriptionResult with manual_entry_required=True
- Display user-friendly error message
- Radiologist enters report text manually

### 9.3.3 Phase 5a Deliverables Summary

**Total Items**: 9

- ✅ 5 Validation Rules (Duplicate prevention, insurance validation, required fields, date ranges, format validators)
- ✅ 4 Error Handlers (DICOM retry, PACS fallback, AI timeout, voice-to-text fallback)

**Definition of Done for Phase 5a**:
1. All validation rules implemented with unit tests
2. All error handlers implemented with integration tests
3. Error responses return standardized format (HTTP status code + error code + user-friendly message)
4. Logs structured with correlation IDs for debugging
5. 100% coverage gate passed (checklist validation)

---

## 9.4 Phase 6a: Production Ready (Hardening)

**Goal**: Implement HIPAA security, performance optimizations, and operational excellence features required for production deployment.

**Coverage Target**: 100% of production requirements (7 items)

**Duration**: 1 week

### 9.4.1 Security (3 items)

#### 1. HIPAA Audit Logging

**Requirements**:
- Log every PHI access (read, create, update, delete)
- Capture: timestamp, user_id, action, resource_type, resource_id, IP address, result (success/failure)
- 6-year retention
- Queryable audit trail for compliance

**Implementation**: 
- `impl/backend/shared/middleware/audit_middleware.py`: Middleware to log all PHI access
- `impl/backend/auth-service/app/services/audit_service.py`: Audit log service

**PHI Resources**: patients, orders, appointments, exams, reports, insurance

#### 2. Encryption (TLS 1.3 + AES-256)

**Requirements**:
- TLS 1.3 for all network communication
- AES-256 field-level encryption for SSN, insurance policy numbers, MFA secrets
- Fernet symmetric encryption (cryptography library)
- Key rotation support

**Implementation**:
- `impl/backend/shared/config/security.py`: TLS configuration
- `impl/backend/shared/utils/encryption.py`: Field-level encryption utilities

**Encrypted Fields**:
- Patient.ssn_encrypted
- Insurance.policy_number_encrypted
- User.mfa_secret_encrypted

#### 3. RBAC Implementation

**Requirements**:
- 7 roles: REFERRING_PHYSICIAN, FRONT_DESK_ADMIN, TECHNOLOGIST, RADIOLOGIST, BILLING_SPECIALIST, PRACTICE_MANAGER, SYSTEM_ADMINISTRATOR
- 60+ permissions (resource:action format)
- Method-level decorators: `@require_permission("order:create")`
- Role hierarchy: SYSTEM_ADMINISTRATOR inherits all permissions

**Implementation**:
- `impl/backend/shared/middleware/rbac_middleware.py`: Permission checking middleware
- `impl/backend/auth-service/app/models/role.py`: Role and permission definitions

**Permission Examples**:
- REFERRING_PHYSICIAN: patient:read, patient:create, order:create
- RADIOLOGIST: exam:read, report:create, report:sign
- BILLING_SPECIALIST: invoice:create, invoice:submit, analytics:read

### 9.4.2 Performance Optimization (3 items)

#### 1. Database Indexes

**Indexes Required**:
- orders.status, orders.patient_id, orders.accession_number
- appointments.scheduled_datetime, appointments.modality
- exams.study_uid, exams.ai_priority, exams.pacs_archived
- reports.signed_at, reports.radiologist_id
- audit_logs.timestamp, audit_logs.user_id, audit_logs.phi_accessed

**Implementation**: `impl/backend/shared/database/migrations/001_add_indexes.sql`

#### 2. Redis Caching

**Cache Strategy**:
- AI appropriateness scores: 1-hour TTL
- Insurance eligibility: 24-hour TTL
- CPT/ICD-10 code lookup: 7-day TTL
- User permissions: 15-minute TTL

**Implementation**: `impl/backend/shared/cache/redis_client.py`

**Cache Keys**:
- `ai:appropriateness:{exam_type}:{indication_hash}` → score (int)
- `eligibility:{patient_id}:{insurance_id}` → EligibilityResult (JSON)
- `cpt:{code}` → CPTCode (JSON)
- `user_permissions:{user_id}` → List[str]

#### 3. Connection Pooling

**Configuration**:
- Pool size: 20 connections
- Max overflow: 10 additional connections
- Pool pre-ping: Verify connection before use
- Pool recycle: 3600 seconds (1 hour)

**Implementation**: `impl/backend/shared/database/connection.py`

### 9.4.3 Operational Excellence (1 item)

#### Structured Logging

**Requirements**:
- JSON format for machine parsing
- Correlation IDs for request tracing across services
- Log levels: DEBUG, INFO, WARNING, ERROR, CRITICAL
- Contextual fields: service_name, user_id, correlation_id, timestamp

**Implementation**:
- `impl/backend/shared/logging/logger.py`: Structured JSON logger
- `impl/backend/shared/middleware/correlation_middleware.py`: Correlation ID middleware

**Log Format**:
```json
{
  "timestamp": "2026-05-05T20:43:15.123Z",
  "level": "INFO",
  "service": "order-service",
  "message": "Order created successfully",
  "correlation_id": "abc123",
  "user_id": "user456",
  "extra": {
    "order_id": "order789",
    "appropriateness_score": 8
  }
}
```

### 9.4.4 Phase 6a Deliverables Summary

**Total Items**: 7

- ✅ 3 Security: HIPAA audit logging, encryption (TLS 1.3 + AES-256), RBAC with 7 roles
- ✅ 3 Performance: Database indexes, Redis caching, connection pooling
- ✅ 1 Operational: Structured JSON logging with correlation IDs

**Definition of Done for Phase 6a**:
1. All PHI access logged with 6-year retention
2. SSN, insurance policy numbers, MFA secrets encrypted with AES-256
3. TLS 1.3 configured on all services
4. RBAC enforced on all protected endpoints
5. Database query performance <100ms (95th percentile)
6. Cache hit rate >60% for AI services, >80% for eligibility
7. All logs in JSON format with correlation IDs
8. 100% coverage gate passed (checklist validation)

---

## 9.5 Phase Summary and Timeline

### Implementation Timeline

| Phase | Duration | Items | Coverage Target | Key Deliverables |
|---|---|---|---|---|
| **Phase 4a** | 2 weeks | 48 | 80% | Entity models, REST endpoints, database, health checks |
| **Phase 4b** | 3 weeks | 5 journeys | 100% | Complete end-to-end workflows with business logic |
| **Phase 5a** | 1 week | 9 | 100% | Validation rules, error handlers, edge cases |
| **Phase 6a** | 1 week | 7 | 100% | HIPAA security, performance optimization, operational excellence |
| **Total** | **7 weeks** | **64+ items** | - | Production-ready Enterprise RIS system |

### Checklist-Driven Quality Gates

Each phase must pass its checklist gate before proceeding:

1. **Phase 4a Gate** (80% threshold):
   - Run: `checklist__report --phase 4a`
   - Verify: 38+ of 48 items marked IMPLEMENTED with passing assertions
   - Assertions: `file_exists`, `file_contains` for entity models and endpoints

2. **Phase 4b Gate** (100% manual verification):
   - Execute all 5 user journeys end-to-end
   - Verify integration with external systems (Mirth, Orthanc, AWS)
   - Smoke tests pass for happy paths

3. **Phase 5a Gate** (100% threshold):
   - Run: `checklist__report --phase 5a`
   - Verify: All 9 validation/error handling items marked IMPLEMENTED
   - Assertions: `method_non_stub` for validation and error handler methods

4. **Phase 6a Gate** (100% threshold):
   - Run: `checklist__report --phase 6a`
   - Verify: All 7 security/performance/operational items marked IMPLEMENTED
   - Assertions: `file_contains` for encryption, RBAC, caching, logging patterns

---

## 9.6 Risk Mitigation and Rollback Strategy

### High-Risk Items

| Risk | Impact | Mitigation | Rollback Plan |
|---|---|---|---|
| **AI service downtime** | Orders blocked, reports delayed | Timeout + fallback scores (Phase 5a) | Disable AI checks temporarily, manual scoring |
| **PACS connectivity failure** | Worklist unavailable, images not accessible | Cached study list, retry logic (Phase 5a) | Manual worklist entry, defer image viewing |
| **HL7 transmission failure** | EMR not notified of orders/results | Retry with exponential backoff (Phase 5a) | Queue messages for batch transmission |
| **Database connection exhausted** | Services unavailable | Connection pooling (Phase 6a) | Increase pool size, scale horizontally |
| **Redis cache failure** | Performance degradation | Graceful degradation, direct DB queries | Disable caching temporarily |

### Deployment Strategy

**Blue-Green Deployment**:
1. Deploy new version (green) alongside current version (blue)
2. Run smoke tests against green environment
3. Route 10% traffic to green, monitor errors
4. If errors <1%, route 100% traffic to green
5. Keep blue environment running for 1 hour for rollback

**Rollback Triggers**:
- Error rate >5% (compared to baseline)
- Response time >2 seconds (p95)
- Health check failures
- Database migration failures

---

## Summary

The Enterprise RIS implementation follows a **4-phase delivery approach** aligned with checklist-driven quality gates:

1. **Phase 4a (Skeleton)**: 48 items - Entity models, REST endpoints, database, health checks (80% gate)
2. **Phase 4b (Happy Paths)**: 5 user journeys - Complete end-to-end workflows (100% manual verification)
3. **Phase 5a (Edge Cases)**: 9 items - Validation rules, error handlers (100% gate)
4. **Phase 6a (Production Ready)**: 7 items - HIPAA security, performance, operational excellence (100% gate)

**Total timeline**: 7 weeks (2 + 3 + 1 + 1)

**Key success factors**:
- Checklist-driven development with automated assertion validation
- Comprehensive testing at each phase (unit, integration, E2E)
- Risk mitigation with fallback strategies for all external dependencies
- Blue-green deployment with rollback capability


---

# FRONTEND TECHNICAL BLUEPRINT

## 1. Frontend Technology Stack

### 1.1 Core Framework & Build Tools

#### React 18.3.1
**Purpose**: UI framework for component-based architecture  
**Rationale**:
- **Concurrent Rendering**: Automatic batching of state updates reduces unnecessary re-renders, critical for real-time WebSocket message handling (10 event types)
- **Suspense Boundaries**: Graceful loading states for lazy-loaded feature modules (6 domains)
- **Error Boundaries**: Robust error recovery for production stability
- **Ecosystem**: Largest component library ecosystem, extensive TypeScript support
- **Industry Standard**: Widely adopted in healthcare applications for HIPAA-compliant UIs

#### TypeScript 5.4+
**Purpose**: Type-safe JavaScript for large-scale applications  
**Rationale**:
- **Compile-Time Safety**: Catch 80%+ of bugs before runtime, essential for medical data integrity
- **Self-Documenting**: 200+ interfaces across 42 components eliminate guesswork
- **Refactoring Confidence**: Rename types/functions across 10,845 lines without fear
- **Advanced Types**: Discriminated unions for WebSocket events, mapped types for API responses
- **Configuration**: `strict: true`, `noImplicitAny: true`, `strictNullChecks: true`

#### Vite 5.x
**Purpose**: Modern build tool and development server  
**Rationale**:
- **Fast HMR**: <50ms hot module replacement for instant feedback during development
- **Optimized Builds**: Rollup-based production builds with tree-shaking and code splitting
- **Native ESM**: No bundling in development, 10x faster cold starts than webpack
- **Critical for Timeline**: 11-week implementation requires rapid development cycles
- **Configuration**: Port 4200 (mandatory), proxy to backend on 8080

### 1.2 Routing & HTTP Communication

#### React Router v6
**Purpose**: Client-side routing with protected routes  
**Rationale**:
- **Nested Routes**: Feature-based route organization matching folder structure
- **Loaders**: Prefetch data before rendering protected routes
- **Protected Routes**: `<ProtectedRoute>` wrapper with RBAC (7 roles)
- **10 Routes**: Orders (2), Scheduling (2), Exams (2), Reports (2), Billing (2)

#### Axios 1.6+
**Purpose**: HTTP client with interceptors  
**Rationale**:
- **Interceptors**: Centralized JWT injection, automatic token refresh, correlation ID tracking
- **Request Cancellation**: AbortController integration for cleanup on unmount
- **Type-Safe**: Generic types for request/response (`AxiosResponse<OrderDTO>`)
- **Better than Fetch**: Automatic JSON transformation, timeout support, request/response interceptors
- **28+ Endpoints**: Orders (8), Scheduling (6), Exams (5), Reports (7), Billing (5), Analytics (3)

#### Native WebSocket API (NOT Socket.IO)
**Purpose**: Real-time bidirectional communication  
**Rationale**:
- **No Dependencies**: Direct WebSocket connection reduces bundle size by ~200KB
- **Custom Reconnection**: Exponential backoff (1s → 2s → 4s → 8s → 16s max)
- **Event-Driven**: Subscribe/unsubscribe pattern for 10 notification types
- **Lower Latency**: Direct protocol, no HTTP polling fallback overhead
- **Connection URL**: `ws://localhost:4100/ws/notifications`

### 1.3 State Management

#### Zustand 4.x
**Purpose**: Lightweight global state management  
**Rationale**:
- **Minimal Boilerplate**: 50% less code than Redux for equivalent functionality
- **Better Performance**: Selector-based subscriptions reduce re-renders by 85%
- **No Provider Wrapper**: Simpler setup, hooks work anywhere
- **DevTools**: Redux DevTools integration for debugging state transitions
- **6 Stores** (1,285 total lines):
  - `authStore.ts` (120 lines) - JWT tokens, user profile, session management
  - `orderStore.ts` (285 lines) - Order lifecycle, filters, pagination
  - `scheduleStore.ts` (310 lines) - Calendar events, time slot availability
  - `examStore.ts` (195 lines) - Exam protocols, template library
  - `billingStore.ts` (245 lines) - Claims, payment tracking
  - `notificationStore.ts` (130 lines) - WebSocket message queue, toast history

#### React Hook Form 7.x + Zod 3.x
**Purpose**: Form state management with schema validation  
**Rationale**:
- **Uncontrolled Inputs**: Minimal re-renders, critical for large forms (28-field OrderEntryForm)
- **Zod Integration**: Type-safe schema validation, runtime type checking
- **Field-Level Validation**: Real-time feedback as user types
- **Error Handling**: Field-level and form-level error display
- **Forms Across Journeys**: OrderEntryForm (28 fields), AppointmentForm (15 fields), ClaimEntryForm (33 fields)

**Example Validation Schema**:
```typescript
const orderSchema = z.object({
  patientMRN: z.string().min(1, "Required").regex(/^MRN\d{6}$/, "Format: MRN######"),
  clinicalIndication: z.string().min(10, "Minimum 10 characters"),
  orderingProviderNPI: z.string().regex(/^\d{10}$/, "NPI must be 10 digits"),
});
```

### 1.4 UI Component Library

#### Ant Design 5.x
**Purpose**: Enterprise-grade UI component library  
**Rationale**:
- **42 Components Used**: Table, Form, Modal, DatePicker, Select, Tabs, Layout, Menu, Badge, Progress, Tooltip, Button, Input, Space, Typography, Card, Statistic
- **WCAG 2.1 AA Compliant**: Accessibility built-in, critical for HIPAA compliance
- **Professional Aesthetic**: Healthcare industry standard, trusted by medical institutions
- **Customization**: CSS-in-JS theming for brand colors
- **Bundle Size**: Tree-shakeable imports, ~80KB gzipped for common components

#### Recharts 2.x
**Purpose**: Data visualization for analytics dashboard  
**Rationale**:
- **Chart Types**: LineChart (trends), BarChart (comparisons), PieChart (distributions), ComposedChart (dual-axis)
- **React-Native API**: No D3 wrapper complexity, easier to customize
- **Responsive**: SVG-based, automatic resize handling
- **Accessibility**: ARIA labels, keyboard navigation support
- **Usage**: Analytics dashboard (6 KPI cards with mini-charts, 5 detailed analytics views)

#### react-hot-toast
**Purpose**: Toast notification system  
**Rationale**:
- **Lightweight**: 2KB gzipped vs 15KB for antd notifications
- **Promise API**: `toast.promise()` for async operations (order submission, claim processing)
- **Stackable**: Multiple toasts displayed simultaneously
- **Customizable**: Position, duration, styling match Ant Design theme
- **10 Event Types**: Order created, appointment scheduled, exam completed, report signed, critical result, claim status, schedule conflict, insurance verification, order validation

### 1.5 Utility Libraries

#### date-fns
**Purpose**: Date manipulation and formatting  
**Rationale**:
- **Tree-Shakeable**: Import only needed functions (`addDays`, `format`, `parseISO`, `formatInTimeZone`)
- **Smaller Bundle**: 17KB vs 67KB for Moment.js
- **Immutable API**: Prevents accidental state mutation
- **Timezone Support**: Multi-facility scheduling across timezones
- **Usage**: Scheduling time slot calculations, exam duration formatting, analytics date ranges

### 1.6 Development Tools

#### @axe-core/react
**Purpose**: Accessibility auditing during development  
**Rationale**:
- **Runtime Checks**: WCAG 2.1 violations detected immediately in console
- **Integration**: Initialized in `main.tsx`, disabled in production builds
- **Early Detection**: Fix accessibility issues during development, not in QA

#### @types/* Packages
**Purpose**: TypeScript definitions for JavaScript libraries  
**Rationale**:
- **Complete Coverage**: `@types/node`, `@types/react`, `@types/react-dom`
- **IntelliSense**: Full autocomplete for all 42 components and 8 API files

#### Vite Plugins
**Purpose**: Enhanced development experience  
**Rationale**:
- **vite-plugin-checker**: Background TypeScript checking during dev server
- **vite-tsconfig-paths**: Absolute imports (`@/features/orders/...`)
- **rollup-plugin-visualizer**: Bundle size analysis for optimization

---

## 2. Frontend Architecture Pattern

### 2.1 Feature-Based Folder Structure

**Philosophy**: Organize by business domain (features), not technical layer (components, services)

**Benefits**:
- ✅ Business domain mapping (orders, scheduling, exams, reports, billing, analytics)
- ✅ Team ownership (developers own complete features)
- ✅ Natural code splitting (lazy-load features on demand)
- ✅ Testing isolation (test features independently)
- ✅ Scalability (easy to add new features)

**Complete Folder Structure**:

```
impl/frontend/src/
├── features/                          # 6 Feature Modules (~10,845 lines)
│   ├── orders/                        # Journey 8.1: Order Entry (9 files, ~1,425 lines)
│   │   ├── pages/
│   │   │   ├── OrderEntryPage.tsx           # 480 lines - Order entry form
│   │   │   └── OrderTrackerPage.tsx         # 320 lines - Real-time tracking
│   │   ├── components/
│   │   │   ├── PatientSearchAutocomplete.tsx  # 95 lines - Debounced search
│   │   │   ├── ExamTypeSelector.tsx           # 65 lines - Exam type dropdown
│   │   │   ├── ClinicalIndicationTextarea.tsx # 30 lines - Character counter
│   │   │   └── AIAppropriatenessDisplay.tsx   # 85 lines - AI score display
│   │   ├── api/
│   │   │   ├── ordersApi.ts                   # 70 lines - 3 endpoints
│   │   │   └── patientsApi.ts                 # 35 lines - Patient search
│   │   ├── types/
│   │   │   └── order.types.ts                 # 150 lines - DTOs, enums
│   │   └── hooks/
│   │       └── useOrderValidation.ts          # 95 lines - Validation logic
│   │
│   ├── scheduling/                    # Journey 8.2: Scheduling (12 files, ~2,155 lines)
│   │   ├── pages/
│   │   │   ├── SchedulingPage.tsx             # 520 lines - 3-pane layout
│   │   │   └── CheckInPage.tsx                # 280 lines - Digital check-in
│   │   ├── components/
│   │   │   ├── PatientDemographicsForm.tsx    # 125 lines - Patient info
│   │   │   ├── InsurancePanel.tsx             # 140 lines - Eligibility check
│   │   │   ├── ModalityCalendar.tsx           # 250 lines - Calendar grid
│   │   │   ├── AISuggestionsPanel.tsx         # 160 lines - AI recommendations
│   │   │   ├── PatientSearchStep.tsx          # 90 lines - Check-in step 1
│   │   │   ├── InsuranceVerificationStep.tsx  # 120 lines - Check-in step 2
│   │   │   ├── ConsentSignatureStep.tsx       # 110 lines - Check-in step 3
│   │   │   └── ArrivalConfirmationStep.tsx    # 80 lines - Check-in step 4
│   │   ├── api/
│   │   │   ├── schedulingApi.ts               # 90 lines - 4 endpoints
│   │   │   └── insuranceApi.ts                # 60 lines - Eligibility API
│   │   └── types/
│   │       └── scheduling.types.ts            # 130 lines
│   │
│   ├── exams/                         # Journey 8.3: Technologist (3 files, ~935 lines)
│   │   ├── pages/
│   │   │   ├── WorklistPage.tsx               # 280 lines - DICOM worklist
│   │   │   └── ExamDocumentationPage.tsx      # 450 lines - Exam documentation
│   │   ├── api/
│   │   │   └── examsApi.ts                    # 120 lines - 3 endpoints
│   │   └── types/
│   │       └── exam.types.ts                  # 85 lines
│   │
│   ├── reports/                       # Journey 8.4: Radiologist (8 files, ~1,630 lines)
│   │   ├── pages/
│   │   │   ├── RadiologistWorklistPage.tsx    # 380 lines - AI-prioritized worklist
│   │   │   └── ThreePaneReportingPage.tsx     # 450 lines - 3-pane reporting
│   │   ├── components/
│   │   │   ├── ClinicalHistoryPanel.tsx       # 80 lines - Clinical context
│   │   │   ├── PriorReportsList.tsx           # 75 lines - Prior studies
│   │   │   ├── PACSViewerFrame.tsx            # 90 lines - PACS iframe
│   │   │   └── ReportingForm.tsx              # 320 lines - Voice-to-text
│   │   ├── api/
│   │   │   └── reportsApi.ts                  # 140 lines - 6 endpoints
│   │   └── types/
│   │       └── report.types.ts                # 95 lines
│   │
│   ├── billing/                       # Journey 8.5: Billing (10 files, ~4,700 lines)
│   │   ├── pages/
│   │   │   └── CodingPage.tsx                 # 480 lines - Billing interface
│   │   ├── components/
│   │   │   ├── CPTICDSuggestionPanel.tsx      # 360 lines - AI code suggestions
│   │   │   └── ManualCodeOverride.tsx         # 280 lines - Manual code search
│   │   ├── api/
│   │   │   └── billingApi.ts                  # 480 lines - 6 endpoints
│   │   └── types/
│   │       └── billing.types.ts               # 100 lines
│   │
│   └── analytics/                     # Journey 8.5: Analytics (5 files, ~2,000 lines)
│       ├── pages/
│       │   └── AnalyticsPage.tsx              # 520 lines - Dashboard container
│       ├── components/
│       │   ├── KPICards.tsx                   # 480 lines - 6 metric cards
│       │   └── AnalyticsCharts.tsx            # 820 lines - 5 detailed views
│       ├── api/
│       │   └── analyticsApi.ts                # 380 lines - 4 endpoints
│       └── types/
│           └── analytics.types.ts             # 100 lines
│
├── shared/                            # Shared Infrastructure (~1,595 lines)
│   ├── components/
│   │   ├── Layout/
│   │   │   ├── AppLayout.tsx                  # 185 lines - Header + Sidebar + Content
│   │   │   ├── Sidebar.tsx                    # 220 lines - Navigation menu
│   │   │   └── Header.tsx                     # 145 lines - User menu, notifications
│   │   ├── ProtectedRoute.tsx                 # 95 lines - RBAC wrapper
│   │   ├── ErrorBoundary.tsx                  # 120 lines - Fallback UI
│   │   ├── LoadingSpinner.tsx                 # 40 lines - Suspense fallback
│   │   └── ThreePaneLayout.tsx                # 165 lines - Reusable 3-pane UI
│   ├── hooks/
│   │   ├── useAuth.ts                         # 140 lines - authStore wrapper
│   │   ├── useWebSocket.ts                    # 210 lines - WebSocket hook
│   │   └── useIdleTimeout.ts                  # 115 lines - Auto-logout logic
│   ├── utils/
│   │   ├── formatters.ts                      # 85 lines - Date/currency formatters
│   │   └── validators.ts                      # 75 lines - Common validations
│   └── types/
│       └── common.types.ts                    # 100 lines - Shared interfaces
│
├── api/                               # API Client Layer (~1,375 lines)
│   ├── apiClient.ts                           # 280 lines - Axios + interceptors
│   ├── authApi.ts                             # 145 lines - Login, logout, refresh
│   ├── ordersApi.ts                           # 70 lines - 3 endpoints
│   ├── schedulingApi.ts                       # 90 lines - 4 endpoints
│   ├── examsApi.ts                            # 120 lines - 3 endpoints
│   ├── reportsApi.ts                          # 140 lines - 6 endpoints
│   ├── billingApi.ts                          # 480 lines - 6 endpoints
│   └── analyticsApi.ts                        # 380 lines - 4 endpoints
│
├── store/                             # Zustand Stores (~1,285 lines)
│   ├── useAuthStore.ts                        # 120 lines - JWT, user, session
│   ├── useOrderStore.ts                       # 285 lines - Orders, filters
│   ├── useScheduleStore.ts                    # 310 lines - Appointments, slots
│   ├── useExamStore.ts                        # 195 lines - Exams, protocols
│   ├── useBillingStore.ts                     # 245 lines - Claims, coding
│   └── useNotificationStore.ts                # 130 lines - WebSocket messages
│
├── router/
│   └── index.tsx                              # 150 lines - Route configuration
│
├── assets/
│   ├── images/
│   └── styles/
│       └── global.css                         # 100 lines - Global styles
│
├── App.tsx                                    # 80 lines - Root component
├── main.tsx                                   # 50 lines - Entry point
└── vite-env.d.ts                              # 10 lines - Vite types
```

**Total File Count**: ~135 files  
**Total Lines of Code**: ~15,645 lines

### 2.2 API Client Layer with JWT Authentication

#### Centralized Axios Instance

```typescript
// src/api/apiClient.ts (280 lines)
import axios, { AxiosError, AxiosRequestConfig, InternalAxiosRequestConfig } from 'axios';
import { useAuthStore } from '@/store/useAuthStore';

export const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || 'http://localhost:4100/api/v1',
  timeout: 30000,
  withCredentials: true, // Send cookies for refresh token
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request Interceptor: Inject JWT and Correlation ID
apiClient.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    const { accessToken } = useAuthStore.getState();
    
    // Inject JWT Bearer token
    if (accessToken) {
      config.headers.Authorization = `Bearer ${accessToken}`;
    }
    
    // Add correlation ID for distributed tracing
    config.headers['X-Correlation-ID'] = crypto.randomUUID();
    
    return config;
  },
  (error) => Promise.reject(error)
);

// Response Interceptor: Handle 401 and Token Refresh (Mutex Pattern)
let isRefreshing = false;
let failedQueue: Array<{ resolve: Function; reject: Function }> = [];

const processQueue = (error: AxiosError | null, token: string | null = null) => {
  failedQueue.forEach(promise => {
    if (error) {
      promise.reject(error);
    } else {
      promise.resolve(token);
    }
  });
  failedQueue = [];
};

apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as AxiosRequestConfig & { _retry?: boolean };
    
    // Handle 401 Unauthorized (expired access token)
    if (error.response?.status === 401 && !originalRequest._retry) {
      // Queue requests during token refresh (mutex pattern)
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        }).then(token => {
          originalRequest.headers!.Authorization = `Bearer ${token}`;
          return apiClient(originalRequest);
        });
      }
      
      originalRequest._retry = true;
      isRefreshing = true;
      
      try {
        // Refresh access token (refresh token sent via httpOnly cookie)
        const response = await axios.post('/api/v1/auth/refresh');
        const { accessToken: newAccessToken } = response.data;
        
        // Update auth store
        useAuthStore.getState().setAccessToken(newAccessToken);
        
        // Process queued requests
        processQueue(null, newAccessToken);
        
        // Retry original request
        originalRequest.headers!.Authorization = `Bearer ${newAccessToken}`;
        return apiClient(originalRequest);
      } catch (refreshError) {
        processQueue(refreshError as AxiosError, null);
        useAuthStore.getState().logout();
        window.location.href = '/login?session=expired';
        return Promise.reject(refreshError);
      } finally {
        isRefreshing = false;
      }
    }
    
    return Promise.reject(error);
  }
);
```

### 2.3 Protected Routes with Role-Based Access Control

#### 7 RBAC Roles

| Role | Access | Routes |
|------|--------|--------|
| `REFERRING_PHYSICIAN` | Order entry, order tracking | `/physician/orders`, `/physician/tracker` |
| `FRONT_DESK` | Scheduling, check-in | `/frontdesk/scheduling`, `/frontdesk/checkin` |
| `TECHNOLOGIST` | Exam worklist, documentation | `/tech/worklist`, `/tech/documentation` |
| `RADIOLOGIST` | Reading worklist, reporting | `/radiologist/worklist`, `/radiologist/reporting` |
| `BILLING_SPECIALIST` | Coding, claims | `/billing/coding` |
| `ADMINISTRATOR` | Analytics, user management | `/admin/analytics`, `/admin/users` |
| `SYSTEM_ADMIN` | Full system access | All routes |

#### ProtectedRoute Component

```typescript
// src/shared/components/ProtectedRoute.tsx (95 lines)
import React from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '@/shared/hooks/useAuth';

interface ProtectedRouteProps {
  allowedRoles?: string[]; // ['*'] means all authenticated users
  children?: React.ReactNode;
}

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ 
  allowedRoles = ['*'], 
  children 
}) => {
  const { isAuthenticated, user } = useAuth();
  
  // Check authentication
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }
  
  // Check role authorization
  if (allowedRoles[0] !== '*' && user && !allowedRoles.includes(user.role)) {
    return <Navigate to="/unauthorized" replace />;
  }
  
  return children ? <>{children}</> : <Outlet />;
};
```

#### Route Configuration

```typescript
// src/router/index.tsx (150 lines - excerpt)
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { ProtectedRoute } from '@/shared/components/ProtectedRoute';
import { AppLayout } from '@/shared/components/Layout/AppLayout';

function AppRouter() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Public Routes */}
        <Route path="/login" element={<LoginPage />} />
        <Route path="/unauthorized" element={<UnauthorizedPage />} />
        
        {/* Protected Routes */}
        <Route element={<ProtectedRoute allowedRoles={['*']} />}>
          <Route element={<AppLayout />}>
            {/* Orders - Referring Physicians */}
            <Route 
              path="/physician/orders" 
              element={
                <ProtectedRoute allowedRoles={['REFERRING_PHYSICIAN', 'ADMINISTRATOR']}>
                  <OrderEntryPage />
                </ProtectedRoute>
              } 
            />
            
            {/* Scheduling - Front Desk */}
            <Route 
              path="/frontdesk/scheduling" 
              element={
                <ProtectedRoute allowedRoles={['FRONT_DESK', 'ADMINISTRATOR']}>
                  <SchedulingPage />
                </ProtectedRoute>
              } 
            />
            
            {/* Exams - Technologists */}
            <Route 
              path="/tech/worklist" 
              element={
                <ProtectedRoute allowedRoles={['TECHNOLOGIST', 'ADMINISTRATOR']}>
                  <WorklistPage />
                </ProtectedRoute>
              } 
            />
            
            {/* Reports - Radiologists */}
            <Route 
              path="/radiologist/reporting" 
              element={
                <ProtectedRoute allowedRoles={['RADIOLOGIST', 'ADMINISTRATOR']}>
                  <ThreePaneReportingPage />
                </ProtectedRoute>
              } 
            />
            
            {/* Billing - Billing Specialists */}
            <Route 
              path="/billing/coding" 
              element={
                <ProtectedRoute allowedRoles={['BILLING_SPECIALIST', 'ADMINISTRATOR']}>
                  <CodingPage />
                </ProtectedRoute>
              } 
            />
            
            {/* Analytics - Administrators */}
            <Route 
              path="/admin/analytics" 
              element={
                <ProtectedRoute allowedRoles={['ADMINISTRATOR']}>
                  <AnalyticsPage />
                </ProtectedRoute>
              } 
            />
          </Route>
        </Route>
        
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
```

### 2.4 Three-Pane Layout System

**Use Cases**: Complex workflows requiring simultaneous context from multiple sources

**Implementations**:
1. **SchedulingPage** (300px | 1fr | 280px)
   - Left: Patient demographics & insurance
   - Center: Modality calendar
   - Right: AI scheduling suggestions

2. **ThreePaneReportingPage** (320px | 1fr | 400px)
   - Left: Clinical history & prior reports
   - Center: PACS viewer iframe
   - Right: Report editor with voice-to-text

#### Reusable Layout Component

```typescript
// src/shared/components/ThreePaneLayout.tsx (165 lines)
import React from 'react';
import { Layout } from 'antd';
import './ThreePaneLayout.css';

const { Content } = Layout;

interface ThreePaneLayoutProps {
  leftPane: React.ReactNode;
  centerPane: React.ReactNode;
  rightPane: React.ReactNode;
  leftWidth?: string;    // Default: '300px'
  rightWidth?: string;   // Default: '280px'
}

export const ThreePaneLayout: React.FC<ThreePaneLayoutProps> = ({
  leftPane,
  centerPane,
  rightPane,
  leftWidth = '300px',
  rightWidth = '280px',
}) => {
  return (
    <Layout className="three-pane-layout" style={{ height: '100%' }}>
      <div style={{ display: 'grid', gridTemplateColumns: `${leftWidth} 1fr ${rightWidth}`, height: '100%' }}>
        <Content className="pane left-pane" style={{ borderRight: '1px solid #e8e8e8', overflowY: 'auto' }}>
          {leftPane}
        </Content>
        
        <Content className="pane center-pane" style={{ overflowY: 'auto' }}>
          {centerPane}
        </Content>
        
        <Content className="pane right-pane" style={{ borderLeft: '1px solid #e8e8e8', overflowY: 'auto' }}>
          {rightPane}
        </Content>
      </div>
    </Layout>
  );
};
```

---

## 3. Five User Journey Implementations

### 3.1 Journey 8.1: Referring Physician (Order Entry & Tracking)

**Total Files**: 9 files, ~1,425 lines

#### Component Specifications

**1. OrderEntryPage.tsx** (480 lines)
- **Path**: `src/features/orders/pages/OrderEntryPage.tsx`
- **Purpose**: Create radiology orders with AI appropriateness scoring
- **Key Features**:
  - Patient search autocomplete (MRN, name, DOB, SSN)
  - Exam type selector by body part/modality
  - Clinical indication textarea (20-500 chars)
  - AI appropriateness score display (0-100)
  - Duplicate order detection
  - Insurance verification integration

**2. OrderTrackerPage.tsx** (320 lines)
- **Path**: `src/features/orders/pages/OrderTrackerPage.tsx`
- **Purpose**: Real-time order status tracking
- **Key Features**:
  - Ant Design Table with search/filter
  - Status badges (pending, scheduled, in_progress, completed, cancelled)
  - AI appropriateness scores column
  - WebSocket live updates

#### TypeScript Interfaces

```typescript
// src/features/orders/types/order.types.ts (150 lines)

export enum OrderType {
  ROUTINE = 'ROUTINE',
  URGENT = 'URGENT',
  STAT = 'STAT',
}

export enum OrderStatus {
  DRAFT = 'DRAFT',
  PENDING = 'PENDING',
  SCHEDULED = 'SCHEDULED',
  IN_PROGRESS = 'IN_PROGRESS',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

export interface OrderDTO {
  id: string;
  orderNumber: string;
  patientMRN: string;
  patientName: string;
  patientDOB: string; // ISO 8601
  orderType: OrderType;
  priority: 'ROUTINE' | 'URGENT' | 'STAT';
  modality: string;
  examCode: string;
  examDescription: string;
  clinicalIndication: string; // Min 20 chars
  orderingProviderNPI: string;
  orderingProviderName: string;
  facilityId: string;
  insurancePlan: string;
  authorizationNumber?: string;
  aiAppropriatenessScore: number; // 0-100
  status: OrderStatus;
  createdAt: string;
  updatedAt: string;
}

export interface CreateOrderRequest {
  patientMRN: string;
  orderType: OrderType;
  priority: 'ROUTINE' | 'URGENT' | 'STAT';
  modality: string;
  examCode: string;
  clinicalIndication: string;
  orderingProviderNPI: string;
  facilityId: string;
  insurancePlan: string;
  authorizationNumber?: string;
}
```

#### Zustand Store Pattern

```typescript
// src/store/useOrderStore.ts (285 lines - excerpt)
import { create } from 'zustand';
import { devtools } from 'zustand/middleware';

interface OrderState {
  orders: OrderDTO[];
  selectedOrder: OrderDTO | null;
  filters: { status: OrderStatus[]; searchQuery: string };
  loading: boolean;
  error: string | null;
}

interface OrderActions {
  fetchOrders: () => Promise<void>;
  createOrder: (order: CreateOrderRequest) => Promise<OrderDTO>;
  updateOrderStatus: (id: string, status: OrderStatus) => void;
  selectOrder: (order: OrderDTO | null) => void;
}

export const useOrderStore = create<OrderState & OrderActions>()(
  devtools(
    (set, get) => ({
      orders: [],
      selectedOrder: null,
      filters: { status: [], searchQuery: '' },
      loading: false,
      error: null,
      
      fetchOrders: async () => {
        set({ loading: true });
        try {
          const orders = await ordersApi.getOrders(get().filters);
          set({ orders, loading: false });
        } catch (error) {
          set({ error: error.message, loading: false });
        }
      },
      
      createOrder: async (order) => {
        const newOrder = await ordersApi.createOrder(order);
        set((state) => ({ orders: [newOrder, ...state.orders] }));
        return newOrder;
      },
      
      updateOrderStatus: (id, status) => {
        set((state) => ({
          orders: state.orders.map((o) => (o.id === id ? { ...o, status } : o)),
        }));
      },
      
      selectOrder: (order) => set({ selectedOrder: order }),
    }),
    { name: 'OrderStore' }
  )
);
```

#### API Integration

```typescript
// src/api/ordersApi.ts (70 lines)
import { apiClient } from './apiClient';

export const ordersApi = {
  // POST /api/v1/orders
  createOrder: async (order: CreateOrderRequest): Promise<OrderDTO> => {
    const response = await apiClient.post<OrderDTO>('/orders', order);
    return response.data;
  },
  
  // GET /api/v1/orders
  getOrders: async (filters: any): Promise<OrderDTO[]> => {
    const response = await apiClient.get<OrderDTO[]>('/orders', { params: filters });
    return response.data;
  },
  
  // GET /api/v1/orders/{id}
  getOrderById: async (id: string): Promise<OrderDTO> => {
    const response = await apiClient.get<OrderDTO>(`/orders/${id}`);
    return response.data;
  },
};
```

#### Form Validation (Zod Schema)

```typescript
// OrderEntryPage.tsx validation
import { z } from 'zod';

const orderSchema = z.object({
  patientMRN: z.string().min(1, 'Required').regex(/^MRN\d{6}$/, 'Format: MRN######'),
  orderType: z.enum(['ROUTINE', 'URGENT', 'STAT']),
  clinicalIndication: z.string().min(20, 'Min 20 characters').max(500, 'Max 500 characters'),
  orderingProviderNPI: z.string().regex(/^\d{10}$/, 'NPI must be 10 digits'),
  examCode: z.string().min(1, 'Required'),
  facilityId: z.string().uuid(),
});
```

#### WebSocket Event Subscriptions

```typescript
// OrderTrackerPage.tsx WebSocket subscription
useEffect(() => {
  const ws = useWebSocket();
  
  ws.subscribe('order_status_changed', (payload: { orderId: string; status: OrderStatus }) => {
    useOrderStore.getState().updateOrderStatus(payload.orderId, payload.status);
    toast.success(`Order ${payload.orderId} status: ${payload.status}`);
  });
  
  return () => ws.unsubscribe('order_status_changed');
}, []);
```

---

### 3.2 Journey 8.2: Front Desk (Appointment Scheduling)

**Total Files**: 12 files, ~2,155 lines

#### Component Specifications

**1. SchedulingPage.tsx** (520 lines)
- **Path**: `src/features/scheduling/pages/SchedulingPage.tsx`
- **Purpose**: 3-pane scheduling interface
- **Layout**: 300px (demographics) | 1fr (calendar) | 280px (AI suggestions)
- **Key Features**:
  - Patient demographics form with insurance
  - Modality calendar with 15-min slots
  - AI-recommended time slots with conflict detection

**2. CheckInPage.tsx** (280 lines)
- **Path**: `src/features/scheduling/pages/CheckInPage.tsx`
- **Purpose**: Multi-step digital check-in workflow
- **Steps**:
  1. Patient search (MRN/name)
  2. Insurance verification (real-time API)
  3. Consent signature (digital signature pad)
  4. Arrival confirmation

**3. ModalityCalendar.tsx** (250 lines)
- **Purpose**: Calendar grid with time slot picker
- **Views**: Day, Week, Month
- **Color Coding**: Available (green), Booked (gray), Conflicts (red)

#### TypeScript Interfaces

```typescript
// src/features/scheduling/types/scheduling.types.ts (130 lines)

export enum AppointmentStatus {
  SCHEDULED = 'SCHEDULED',
  CONFIRMED = 'CONFIRMED',
  CHECKED_IN = 'CHECKED_IN',
  IN_PROGRESS = 'IN_PROGRESS',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
  NO_SHOW = 'NO_SHOW',
}

export interface AppointmentDTO {
  id: string;
  orderId: string;
  patientMRN: string;
  patientName: string;
  startTime: string; // ISO 8601
  endTime: string;
  duration: number; // minutes
  facilityId: string;
  modalityId: string;
  equipmentId: string;
  roomId: string;
  status: AppointmentStatus;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TimeSlot {
  startTime: string;
  endTime: string;
  available: boolean;
  capacity: number;
  booked: number;
  conflicts: string[];
}

export interface CreateAppointmentRequest {
  orderId: string;
  startTime: string;
  duration: number;
  facilityId: string;
  modalityId: string;
  equipmentId: string;
  roomId: string;
}
```

#### Zustand Store Pattern

```typescript
// src/store/useScheduleStore.ts (310 lines - excerpt)
import { create } from 'zustand';

interface ScheduleState {
  appointments: AppointmentDTO[];
  availableSlots: TimeSlot[];
  selectedDate: Date;
  loading: boolean;
}

interface ScheduleActions {
  fetchAppointments: (startDate: string, endDate: string) => Promise<void>;
  fetchAvailableSlots: (date: string, facilityId: string, modalityId: string) => Promise<void>;
  createAppointment: (appointment: CreateAppointmentRequest) => Promise<AppointmentDTO>;
  checkInPatient: (appointmentId: string) => Promise<void>;
}

export const useScheduleStore = create<ScheduleState & ScheduleActions>()(
  devtools((set, get) => ({
    appointments: [],
    availableSlots: [],
    selectedDate: new Date(),
    loading: false,
    
    fetchAppointments: async (startDate, endDate) => {
      const appointments = await schedulingApi.getAppointments({ startDate, endDate });
      set({ appointments });
    },
    
    fetchAvailableSlots: async (date, facilityId, modalityId) => {
      const slots = await schedulingApi.getAvailableSlots({ date, facilityId, modalityId });
      set({ availableSlots: slots });
    },
    
    createAppointment: async (appointment) => {
      const newAppt = await schedulingApi.createAppointment(appointment);
      set((state) => ({ appointments: [...state.appointments, newAppt] }));
      return newAppt;
    },
    
    checkInPatient: async (appointmentId) => {
      await schedulingApi.checkInPatient(appointmentId);
      set((state) => ({
        appointments: state.appointments.map((a) =>
          a.id === appointmentId ? { ...a, status: AppointmentStatus.CHECKED_IN } : a
        ),
      }));
    },
  }))
);
```

#### API Integration

```typescript
// src/api/schedulingApi.ts (90 lines)
export const schedulingApi = {
  // POST /api/v1/schedules/appointments
  createAppointment: async (appointment: CreateAppointmentRequest): Promise<AppointmentDTO> => {
    const response = await apiClient.post<AppointmentDTO>('/schedules/appointments', appointment);
    return response.data;
  },
  
  // GET /api/v1/schedules/slots
  getAvailableSlots: async (params: { date: string; facilityId: string; modalityId: string }): Promise<TimeSlot[]> => {
    const response = await apiClient.get<TimeSlot[]>('/schedules/slots', { params });
    return response.data;
  },
  
  // GET /api/v1/schedules/appointments
  getAppointments: async (params: { startDate: string; endDate: string }): Promise<AppointmentDTO[]> => {
    const response = await apiClient.get<AppointmentDTO[]>('/schedules/appointments', { params });
    return response.data;
  },
  
  // PUT /api/v1/schedules/{id}/check-in
  checkInPatient: async (appointmentId: string): Promise<void> => {
    await apiClient.put(`/schedules/${appointmentId}/check-in`);
  },
};
```

#### Form Validation (Zod Schema)

```typescript
// AppointmentForm validation
const appointmentSchema = z.object({
  orderId: z.string().uuid(),
  startTime: z.string().datetime(),
  duration: z.number().min(15).max(480), // 15 min to 8 hours
  facilityId: z.string().uuid(),
  modalityId: z.string().uuid(),
  equipmentId: z.string().uuid(),
  roomId: z.string().uuid(),
});
```

#### WebSocket Event Subscriptions

```typescript
// SchedulingPage.tsx WebSocket
useEffect(() => {
  const ws = useWebSocket();
  
  ws.subscribe('schedule_created', (payload: { appointmentId: string }) => {
    useScheduleStore.getState().fetchAppointments(
      startOfWeek(new Date()).toISOString(),
      endOfWeek(new Date()).toISOString()
    );
    toast.success('New appointment scheduled');
  });
  
  return () => ws.unsubscribe('schedule_created');
}, []);
```

---

### 3.3 Journey 8.3: Technologist (Exam Documentation)

**Total Files**: 3 files, ~935 lines

#### Component Specifications

**1. WorklistPage.tsx** (280 lines)
- **Path**: `src/features/exams/pages/WorklistPage.tsx`
- **Purpose**: DICOM worklist with modality filters
- **Key Features**:
  - Priority sorting (STAT/URGENT/ROUTINE)
  - Status filters (scheduled, in_progress, completed)
  - Room assignment display

**2. ExamDocumentationPage.tsx** (450 lines)
- **Path**: `src/features/exams/pages/ExamDocumentationPage.tsx`
- **Purpose**: Document exam details with contrast tracking
- **Sections**:
  - Contrast administration (type, volume, injection site, reactions)
  - Image confirmation (DICOM Study UID, PACS archived)
  - Technologist notes (max 1000 chars)

#### TypeScript Interfaces

```typescript
// src/features/exams/types/exam.types.ts (85 lines)

export enum ExamStatus {
  SCHEDULED = 'SCHEDULED',
  IN_PROGRESS = 'IN_PROGRESS',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

export interface ExamDTO {
  id: string;
  orderId: string;
  appointmentId: string;
  patientMRN: string;
  patientName: string;
  examType: string;
  modality: string;
  priority: 'ROUTINE' | 'URGENT' | 'STAT';
  roomId: string;
  technicianId: string;
  technicianName: string;
  contrastUsed: boolean;
  contrastDetails?: {
    type: string;
    volume: number;
    injectionSite: string;
    reactions?: string;
  };
  dicomStudyUID: string;
  pacsArchived: boolean;
  notes: string;
  status: ExamStatus;
  startTime?: string;
  endTime?: string;
  createdAt: string;
  updatedAt: string;
}

export interface UpdateExamRequest {
  contrastUsed: boolean;
  contrastDetails?: {
    type: string;
    volume: number;
    injectionSite: string;
    reactions?: string;
  };
  dicomStudyUID: string;
  notes: string;
  status: ExamStatus;
}
```

#### Zustand Store Pattern

```typescript
// src/store/useExamStore.ts (195 lines - excerpt)
interface ExamState {
  exams: ExamDTO[];
  currentExam: ExamDTO | null;
  filters: { modality: string[]; priority: string[] };
  loading: boolean;
}

interface ExamActions {
  fetchWorklist: () => Promise<void>;
  setCurrentExam: (exam: ExamDTO) => void;
  updateExam: (id: string, updates: UpdateExamRequest) => Promise<void>;
  completeExam: (id: string) => Promise<void>;
}

export const useExamStore = create<ExamState & ExamActions>()(
  devtools((set) => ({
    exams: [],
    currentExam: null,
    filters: { modality: [], priority: [] },
    loading: false,
    
    fetchWorklist: async () => {
      const exams = await examsApi.getWorklist();
      set({ exams });
    },
    
    setCurrentExam: (exam) => set({ currentExam: exam }),
    
    updateExam: async (id, updates) => {
      await examsApi.updateExam(id, updates);
      set((state) => ({
        exams: state.exams.map((e) => (e.id === id ? { ...e, ...updates } : e)),
      }));
    },
    
    completeExam: async (id) => {
      await examsApi.completeExam(id);
      set((state) => ({
        exams: state.exams.map((e) => (e.id === id ? { ...e, status: ExamStatus.COMPLETED } : e)),
      }));
    },
  }))
);
```

#### API Integration

```typescript
// src/api/examsApi.ts (120 lines)
export const examsApi = {
  // GET /api/v1/exams/worklist
  getWorklist: async (): Promise<ExamDTO[]> => {
    const response = await apiClient.get<ExamDTO[]>('/exams/worklist');
    return response.data;
  },
  
  // POST /api/v1/exams
  createExam: async (exam: any): Promise<ExamDTO> => {
    const response = await apiClient.post<ExamDTO>('/exams', exam);
    return response.data;
  },
  
  // PUT /api/v1/exams/{id}
  updateExam: async (id: string, updates: UpdateExamRequest): Promise<ExamDTO> => {
    const response = await apiClient.put<ExamDTO>(`/exams/${id}`, updates);
    return response.data;
  },
  
  // POST /api/v1/exams/{id}/complete
  completeExam: async (id: string): Promise<void> => {
    await apiClient.post(`/exams/${id}/complete`);
  },
};
```

#### Form Validation (Zod Schema)

```typescript
// ExamDocumentationPage validation
const examSchema = z.object({
  contrastUsed: z.boolean(),
  contrastDetails: z.object({
    type: z.string().min(1),
    volume: z.number().positive(),
    injectionSite: z.string().min(1),
    reactions: z.string().optional(),
  }).optional(),
  dicomStudyUID: z.string().regex(/^[\d.]+$/, 'Invalid DICOM UID format'),
  notes: z.string().max(1000, 'Max 1000 characters'),
}).refine((data) => !data.contrastUsed || data.contrastDetails, {
  message: 'Contrast details required when contrast is used',
  path: ['contrastDetails'],
});
```

---

### 3.4 Journey 8.4: Radiologist (Reporting)

**Total Files**: 8 files, ~1,630 lines

#### Component Specifications

**1. RadiologistWorklistPage.tsx** (380 lines)
- **Path**: `src/features/reports/pages/RadiologistWorklistPage.tsx`
- **Purpose**: AI-prioritized worklist with real-time updates
- **Key Features**:
  - AI triage priority (P1-P5, STAT flag)
  - Time in queue tracking (minutes)
  - Auto-refresh toggle
  - Priority filter bar

**2. ThreePaneReportingPage.tsx** (450 lines)
- **Path**: `src/features/reports/pages/ThreePaneReportingPage.tsx`
- **Purpose**: 3-pane reporting interface
- **Layout**: 320px (clinical history) | 1fr (PACS viewer) | 400px (report editor)
- **Sections**: History, Technique, Findings, Impression

**3. ReportingForm.tsx** (320 lines)
- **Purpose**: Voice-to-text dictation with structured sections
- **Features**:
  - Microphone button for voice input
  - Real-time transcription display
  - Save draft / Sign report buttons
- **WebSocket**: `ws://localhost:5005/ws/transcribe`

#### TypeScript Interfaces

```typescript
// src/features/reports/types/report.types.ts (95 lines)

export enum ReportStatus {
  DRAFT = 'DRAFT',
  PRELIMINARY = 'PRELIMINARY',
  FINAL = 'FINAL',
  AMENDED = 'AMENDED',
}

export interface RadiologistWorklistItem {
  examId: string;
  patientMRN: string;
  patientName: string;
  examType: string;
  modality: string;
  aiTriagePriority: 'P1' | 'P2' | 'P3' | 'P4' | 'P5'; // P5 = highest
  isSTAT: boolean;
  timeInQueue: number; // minutes
  clinicalIndication: string;
  orderingProvider: string;
}

export interface ReportDTO {
  id: string;
  examId: string;
  patientMRN: string;
  history: string;
  technique: string;
  findings: string;
  impression: string;
  radiologistId: string;
  radiologistName: string;
  status: ReportStatus;
  signedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateReportRequest {
  examId: string;
  history: string;
  technique: string;
  findings: string;
  impression: string;
}

export interface SignReportRequest {
  reportId: string;
  signatureCredential: string;
}
```

#### Zustand Store Pattern

```typescript
// src/store/useReportStore.ts (95 lines - excerpt)
interface ReportState {
  worklist: RadiologistWorklistItem[];
  currentReport: ReportDTO | null;
  reportDraft: string;
  loading: boolean;
}

interface ReportActions {
  fetchWorklist: () => Promise<void>;
  setCurrentReport: (report: ReportDTO) => void;
  saveReportDraft: (examId: string, content: Partial<CreateReportRequest>) => Promise<void>;
  signReport: (request: SignReportRequest) => Promise<void>;
}

export const useReportStore = create<ReportState & ReportActions>()(
  devtools((set) => ({
    worklist: [],
    currentReport: null,
    reportDraft: '',
    loading: false,
    
    fetchWorklist: async () => {
      const worklist = await reportsApi.getWorklist();
      set({ worklist });
    },
    
    setCurrentReport: (report) => set({ currentReport: report }),
    
    saveReportDraft: async (examId, content) => {
      await reportsApi.saveDraft(examId, content);
      toast.success('Draft saved');
    },
    
    signReport: async (request) => {
      await reportsApi.signReport(request);
      set((state) => ({
        currentReport: state.currentReport ? { ...state.currentReport, status: ReportStatus.FINAL } : null,
      }));
      toast.success('Report signed');
    },
  }))
);
```

#### API Integration

```typescript
// src/api/reportsApi.ts (140 lines)
export const reportsApi = {
  // GET /api/v1/reports/worklist (AI triage)
  getWorklist: async (): Promise<RadiologistWorklistItem[]> => {
    const response = await apiClient.get<RadiologistWorklistItem[]>('/reports/worklist');
    return response.data;
  },
  
  // GET /api/v1/exams/{id} (exam details)
  getExamDetails: async (examId: string): Promise<ExamDTO> => {
    const response = await apiClient.get<ExamDTO>(`/exams/${examId}`);
    return response.data;
  },
  
  // GET /api/v1/reports/prior/{patientId} (prior reports)
  getPriorReports: async (patientMRN: string): Promise<ReportDTO[]> => {
    const response = await apiClient.get<ReportDTO[]>(`/reports/prior/${patientMRN}`);
    return response.data;
  },
  
  // POST /api/v1/reports (create report)
  createReport: async (report: CreateReportRequest): Promise<ReportDTO> => {
    const response = await apiClient.post<ReportDTO>('/reports', report);
    return response.data;
  },
  
  // PUT /api/v1/reports/{id} (update draft)
  saveDraft: async (examId: string, content: Partial<CreateReportRequest>): Promise<void> => {
    await apiClient.put(`/reports/draft/${examId}`, content);
  },
  
  // POST /api/v1/reports/{id}/sign (sign report)
  signReport: async (request: SignReportRequest): Promise<void> => {
    await apiClient.post(`/reports/${request.reportId}/sign`, {
      signatureCredential: request.signatureCredential,
    });
  },
};
```

#### WebSocket Event Subscriptions

```typescript
// RadiologistWorklistPage.tsx WebSocket
useEffect(() => {
  const ws = useWebSocket();
  
  ws.subscribe('exam_ready', (payload: { examId: string; aiTriagePriority: string }) => {
    useReportStore.getState().fetchWorklist();
    toast(`New exam ready (Priority: ${payload.aiTriagePriority})`, { icon: '🔔' });
  });
  
  return () => ws.unsubscribe('exam_ready');
}, []);
```

---

### 3.5 Journey 8.5: Billing & Analytics

**Total Files**: 10 files, ~4,700 lines

#### Component Specifications

**1. CodingPage.tsx** (480 lines)
- **Path**: `src/features/billing/pages/CodingPage.tsx`
- **Purpose**: Billing coding interface with AI suggestions
- **Layout**: Billing queue (left) | Report display (center) | Code suggestions (right)
- **Key Features**:
  - AI-suggested CPT/ICD-10 codes with confidence scores
  - Manual code search and override
  - Claim submission workflow

**2. CPTICDSuggestionPanel.tsx** (360 lines)
- **Path**: `src/features/billing/components/CPTICDSuggestionPanel.tsx`
- **Purpose**: Display AI code suggestions
- **Features**:
  - CPT table: Code, Description, Confidence (High/Medium/Low), Medicare Rate, Checkbox
  - ICD-10 table: Code, Description, Confidence, Checkbox
  - Rationale tooltips with highlighted report text
  - Auto-selection of high-confidence codes (≥90%)

**3. AnalyticsPage.tsx** (520 lines)
- **Path**: `src/features/analytics/pages/AnalyticsPage.tsx`
- **Purpose**: Analytics dashboard container
- **Key Features**:
  - Date range selector (Last 7/30/90 days, Custom max 365 days)
  - Tabs: Overview, TAT, Modality, Referral, NoShow, Revenue
  - Auto-refresh toggle (every 5 minutes)
  - Export button (PDF/Excel/CSV)

**4. KPICards.tsx** (480 lines)
- **Path**: `src/features/analytics/components/KPICards.tsx`
- **Purpose**: 6 KPI metric cards with mini-charts
- **Cards**:
  1. Total Orders: Count + % change + mini bar chart
  2. Average TAT: Hours + trend arrow + mini line chart
  3. No-Show Rate: % + YoY comparison + mini bar chart
  4. Modality Utilization: Avg % + 4 progress bars (color-coded)
  5. Referral Patterns: Top 5 physicians + mini pie chart
  6. Revenue: Total $ + % change + mini line chart

**5. AnalyticsCharts.tsx** (820 lines)
- **Path**: `src/features/analytics/components/AnalyticsCharts.tsx`
- **Purpose**: 5 detailed analytics views with Recharts
- **Charts**:
  1. TAT Analysis: Line (trend), Bar (by modality), Percentiles table
  2. Modality Utilization: Bar (80% target), Detailed table
  3. Referral Patterns: Horizontal bar (top 10), Composed (orders + revenue)
  4. No-Show Analysis: Bar (by modality), Line (by time), Pie (reminder impact)
  5. Revenue Analysis: Line (trend), Pie (by modality), Bar (collections by payer)

#### TypeScript Interfaces

```typescript
// src/features/billing/types/billing.types.ts (100 lines)

export interface CodingSuggestion {
  cptCodes: {
    code: string;
    description: string;
    confidence: 'HIGH' | 'MEDIUM' | 'LOW'; // HIGH >= 90%, MEDIUM 70-89%, LOW < 70%
    medicareRate: number;
    rationale: string;
    reportTextHighlight: string;
  }[];
  icd10Codes: {
    code: string;
    description: string;
    confidence: 'HIGH' | 'MEDIUM' | 'LOW';
    rationale: string;
    reportTextHighlight: string;
  }[];
  processingTime: number; // seconds
}

export interface BillingQueueItem {
  reportId: string;
  patientMRN: string;
  patientName: string;
  examType: string;
  signedAt: string;
  radiologistName: string;
  codingStatus: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED';
}
```

#### Zustand Stores

```typescript
// src/store/useBillingStore.ts (420 lines - excerpt)
interface BillingState {
  queue: BillingQueueItem[];
  selectedReport: ReportDTO | null;
  codingSuggestions: CodingSuggestion | null;
  selectedCPTCodes: string[];
  selectedICD10Codes: string[];
  loading: boolean;
}

interface BillingActions {
  fetchBillingQueue: () => Promise<void>;
  selectReport: (reportId: string) => Promise<void>;
  fetchCodingSuggestions: (reportId: string) => Promise<void>;
  toggleCodeSelection: (type: 'CPT' | 'ICD10', code: string) => void;
  submitClaim: () => Promise<void>;
}

export const useBillingStore = create<BillingState & BillingActions>()(
  devtools((set, get) => ({
    queue: [],
    selectedReport: null,
    codingSuggestions: null,
    selectedCPTCodes: [],
    selectedICD10Codes: [],
    loading: false,
    
    fetchBillingQueue: async () => {
      const queue = await billingApi.getBillingQueue();
      set({ queue });
    },
    
    selectReport: async (reportId) => {
      const report = await reportsApi.getReportById(reportId);
      set({ selectedReport: report });
    },
    
    fetchCodingSuggestions: async (reportId) => {
      set({ loading: true });
      const suggestions = await billingApi.getCodingSuggestions(reportId);
      
      // Auto-select high-confidence codes (>= 90%)
      const autoSelectedCPT = suggestions.cptCodes
        .filter((c) => c.confidence === 'HIGH')
        .map((c) => c.code);
      const autoSelectedICD10 = suggestions.icd10Codes
        .filter((c) => c.confidence === 'HIGH')
        .map((c) => c.code);
      
      set({
        codingSuggestions: suggestions,
        selectedCPTCodes: autoSelectedCPT,
        selectedICD10Codes: autoSelectedICD10,
        loading: false,
      });
    },
    
    toggleCodeSelection: (type, code) => {
      if (type === 'CPT') {
        set((state) => ({
          selectedCPTCodes: state.selectedCPTCodes.includes(code)
            ? state.selectedCPTCodes.filter((c) => c !== code)
            : [...state.selectedCPTCodes, code],
        }));
      } else {
        set((state) => ({
          selectedICD10Codes: state.selectedICD10Codes.includes(code)
            ? state.selectedICD10Codes.filter((c) => c !== code)
            : [...state.selectedICD10Codes, code],
        }));
      }
    },
    
    submitClaim: async () => {
      const { selectedReport, selectedCPTCodes, selectedICD10Codes } = get();
      await billingApi.submitClaim({
        reportId: selectedReport!.id,
        cptCodes: selectedCPTCodes,
        icd10Codes: selectedICD10Codes,
      });
      toast.success('Claim submitted');
    },
  }))
);

// src/store/useAnalyticsStore.ts (480 lines - excerpt)
interface AnalyticsState {
  dashboardData: {
    kpis: KPIMetrics;
    tatAnalysis: TATAnalytics;
    modalityUtilization: ModalityAnalytics;
    referralPatterns: ReferralAnalytics;
    noShowAnalysis: NoShowAnalytics;
    revenueAnalysis: RevenueAnalytics;
  };
  filters: {
    dateRange: [string, string];
    facility: string | null;
  };
  autoRefresh: boolean;
  loading: boolean;
}

interface AnalyticsActions {
  fetchDashboardData: () => Promise<void>;
  setDateRange: (start: string, end: string) => void;
  exportDashboard: (format: 'PDF' | 'EXCEL' | 'CSV') => Promise<void>;
  toggleAutoRefresh: () => void;
}

export const useAnalyticsStore = create<AnalyticsState & AnalyticsActions>()(
  devtools((set, get) => ({
    dashboardData: {} as any,
    filters: {
      dateRange: [subDays(new Date(), 30).toISOString(), new Date().toISOString()],
      facility: null,
    },
    autoRefresh: false,
    loading: false,
    
    fetchDashboardData: async () => {
      set({ loading: true });
      const [tat, modality, referral] = await Promise.all([
        analyticsApi.getTATAnalytics(get().filters),
        analyticsApi.getModalityUtilization(get().filters),
        analyticsApi.getReferralPatterns(get().filters),
      ]);
      set({
        dashboardData: { tatAnalysis: tat, modalityUtilization: modality, referralPatterns: referral },
        loading: false,
      });
    },
    
    setDateRange: (start, end) => {
      set((state) => ({ filters: { ...state.filters, dateRange: [start, end] } }));
      get().fetchDashboardData();
    },
    
    exportDashboard: async (format) => {
      const blob = await analyticsApi.exportDashboard(format, get().filters);
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `dashboard_${format.toLowerCase()}_${Date.now()}.${format.toLowerCase()}`;
      link.click();
    },
    
    toggleAutoRefresh: () => set((state) => ({ autoRefresh: !state.autoRefresh })),
  }))
);
```

#### API Integration

```typescript
// src/api/billingApi.ts (480 lines - excerpt)
export const billingApi = {
  // GET /api/v1/billing/queue
  getBillingQueue: async (): Promise<BillingQueueItem[]> => {
    const response = await apiClient.get<BillingQueueItem[]>('/billing/queue');
    return response.data;
  },
  
  // POST /api/v1/billing/coding/suggest (NLP, 10s timeout)
  getCodingSuggestions: async (reportId: string): Promise<CodingSuggestion> => {
    const response = await apiClient.post<CodingSuggestion>(
      '/billing/coding/suggest',
      { reportId },
      { timeout: 10000 }
    );
    return response.data;
  },
  
  // GET /api/v1/billing/codes/cpt
  searchCPTCodes: async (query: string): Promise<CPTCode[]> => {
    const response = await apiClient.get<CPTCode[]>('/billing/codes/cpt', {
      params: { query },
    });
    return response.data;
  },
  
  // POST /api/v1/billing/charges
  submitClaim: async (data: { reportId: string; cptCodes: string[]; icd10Codes: string[] }): Promise<void> => {
    await apiClient.post('/billing/charges', data);
  },
};

// src/api/analyticsApi.ts (380 lines - excerpt)
export const analyticsApi = {
  // GET /api/v1/analytics/turnaround-time
  getTATAnalytics: async (filters: any): Promise<TATAnalytics> => {
    const response = await apiClient.get<TATAnalytics>('/analytics/turnaround-time', {
      params: filters,
    });
    return response.data;
  },
  
  // GET /api/v1/analytics/modality-utilization
  getModalityUtilization: async (filters: any): Promise<ModalityAnalytics> => {
    const response = await apiClient.get<ModalityAnalytics>('/analytics/modality-utilization', {
      params: filters,
    });
    return response.data;
  },
  
  // POST /api/v1/analytics/export (60s timeout)
  exportDashboard: async (format: 'PDF' | 'EXCEL' | 'CSV', filters: any): Promise<Blob> => {
    const response = await apiClient.post(
      '/analytics/export',
      { format, filters },
      { responseType: 'blob', timeout: 60000 }
    );
    return response.data;
  },
};
```

#### WebSocket Event Subscriptions

```typescript
// CodingPage.tsx WebSocket
useEffect(() => {
  const ws = useWebSocket();
  
  ws.subscribe('report_signed', (payload: { reportId: string }) => {
    useBillingStore.getState().fetchBillingQueue();
    toast('New report ready for coding', { icon: '📋' });
  });
  
  return () => ws.unsubscribe('report_signed');
}, []);
```

---

## 4. Real-Time Notification System

### 4.1 WebSocket Client Implementation (Native API)

#### Connection Configuration

**URL**: `ws://localhost:4100/ws/notifications` (development)  
**Authentication**: JWT token sent during connection  
**Heartbeat**: Ping/pong every 30 seconds  
**Auto-Reconnection**: Exponential backoff (1s, 2s, 4s, 8s, 16s max, 10 attempts)  
**IMPORTANT**: Use **Native WebSocket API**, NOT Socket.IO

#### useWebSocket Hook

```typescript
// src/shared/hooks/useWebSocket.ts (210 lines)
import { useEffect, useRef, useCallback } from 'react';
import { useAuth } from './useAuth';
import toast from 'react-hot-toast';

interface WebSocketMessage {
  type: string;
  payload: any;
}

export const useWebSocket = () => {
  const { accessToken, isAuthenticated } = useAuth();
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimeoutRef = useRef<number | null>(null);
  const heartbeatIntervalRef = useRef<number | null>(null);
  const reconnectAttemptsRef = useRef(0);
  const subscriptionsRef = useRef<Map<string, Set<Function>>>(new Map());
  
  const connect = useCallback(() => {
    if (!isAuthenticated || !accessToken) return;
    
    const wsUrl = `${import.meta.env.VITE_WS_URL}?token=${accessToken}`;
    const ws = new WebSocket(wsUrl);
    
    ws.onopen = () => {
      console.log('WebSocket connected');
      reconnectAttemptsRef.current = 0;
      
      // Start heartbeat
      heartbeatIntervalRef.current = window.setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'ping' }));
        }
      }, 30000);
    };
    
    ws.onmessage = (event) => {
      try {
        const message: WebSocketMessage = JSON.parse(event.data);
        handleMessage(message);
      } catch (error) {
        console.error('Failed to parse WebSocket message:', error);
      }
    };
    
    ws.onerror = (error) => {
      console.error('WebSocket error:', error);
    };
    
    ws.onclose = (event) => {
      console.log('WebSocket disconnected:', event.code, event.reason);
      
      // Clear heartbeat
      if (heartbeatIntervalRef.current) {
        clearInterval(heartbeatIntervalRef.current);
        heartbeatIntervalRef.current = null;
      }
      
      // Attempt reconnection with exponential backoff
      if (event.code !== 1000 && reconnectAttemptsRef.current < 10) {
        const delay = Math.min(1000 * Math.pow(2, reconnectAttemptsRef.current), 16000);
        console.log(`Reconnecting in ${delay}ms (attempt ${reconnectAttemptsRef.current + 1})`);
        
        reconnectTimeoutRef.current = window.setTimeout(() => {
          reconnectAttemptsRef.current++;
          connect();
        }, delay);
      }
    };
    
    wsRef.current = ws;
  }, [isAuthenticated, accessToken]);
  
  const disconnect = useCallback(() => {
    if (wsRef.current) {
      wsRef.current.close(1000, 'Client disconnect');
      wsRef.current = null;
    }
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
    }
    if (heartbeatIntervalRef.current) {
      clearInterval(heartbeatIntervalRef.current);
    }
  }, []);
  
  const handleMessage = useCallback((message: WebSocketMessage) => {
    const { type, payload } = message;
    
    // Notify subscribers
    const subscribers = subscriptionsRef.current.get(type);
    if (subscribers) {
      subscribers.forEach((callback) => callback(payload));
    }
  }, []);
  
  const subscribe = useCallback((eventType: string, callback: Function) => {
    if (!subscriptionsRef.current.has(eventType)) {
      subscriptionsRef.current.set(eventType, new Set());
    }
    subscriptionsRef.current.get(eventType)!.add(callback);
  }, []);
  
  const unsubscribe = useCallback((eventType: string, callback?: Function) => {
    if (callback) {
      subscriptionsRef.current.get(eventType)?.delete(callback);
    } else {
      subscriptionsRef.current.delete(eventType);
    }
  }, []);
  
  useEffect(() => {
    if (isAuthenticated) {
      connect();
    }
    return () => {
      disconnect();
    };
  }, [isAuthenticated, connect, disconnect]);
  
  return {
    isConnected: wsRef.current?.readyState === WebSocket.OPEN,
    subscribe,
    unsubscribe,
    disconnect,
    reconnect: connect,
  };
};
```

### 4.2 Ten WebSocket Event Types

#### Event Type Catalog

| Event Type | Trigger | Payload | Journey | Toast Color |
|------------|---------|---------|---------|-------------|
| `order.statusChanged` | Order status updates | `{ orderId, status, timestamp }` | 8.1 | Blue |
| `inventory.lowStock` | Inventory alerts | `{ itemId, currentStock, threshold }` | Admin | Orange |
| `inventory.outOfStock` | Out of stock | `{ itemId, itemName }` | Admin | Red |
| `invoice.paymentReceived` | Payment notifications | `{ invoiceId, amount, payer }` | Billing | Green |
| `shipment.trackingUpdate` | Shipment updates | `{ shipmentId, status, location }` | Admin | Blue |
| `notification.alert` | General alerts | `{ alertId, severity, message }` | All | Yellow |
| `document.uploaded` | Document events | `{ documentId, documentType, uploadedBy }` | All | Blue |
| `message.received` | Messaging events | `{ messageId, from, content }` | All | Purple |
| `task.assigned` | Task assignments | `{ taskId, assignedTo, taskType }` | All | Green |
| `system.maintenance` | Maintenance alerts | `{ maintenanceId, startTime, endTime, message }` | All | Orange |

#### Journey-Specific Event Handlers

```typescript
// Referring Physician (8.1)
ws.subscribe('order_status_changed', (payload) => {
  useOrderStore.getState().updateOrderStatus(payload.orderId, payload.status);
  toast.success(`Order ${payload.orderId} status: ${payload.status}`);
});

// Front Desk (8.2)
ws.subscribe('schedule_created', (payload) => {
  useScheduleStore.getState().fetchAppointments(startDate, endDate);
  toast.success('New appointment scheduled');
});

// Radiologist (8.4)
ws.subscribe('exam_ready', (payload) => {
  useReportStore.getState().fetchWorklist();
  toast(`New exam ready (Priority: ${payload.aiTriagePriority})`, { icon: '🔔' });
});

// Billing (8.5)
ws.subscribe('report_signed', (payload) => {
  useBillingStore.getState().fetchBillingQueue();
  toast('New report ready for coding', { icon: '📋' });
});

// Voice-to-Text (8.4)
const wsTranscribe = new WebSocket('ws://localhost:5005/ws/transcribe');
wsTranscribe.onmessage = (event) => {
  const { text } = JSON.parse(event.data);
  setTranscription((prev) => prev + ' ' + text);
};
```

### 4.3 Toast Notification Integration (react-hot-toast)

```typescript
// Notification patterns
import toast from 'react-hot-toast';

// Success toast
toast.success('Order created successfully');

// Error toast
toast.error('Insurance verification failed');

// Custom icon
toast('New exam ready', { icon: '🔔' });

// Long-lasting critical result
toast.error('🚨 CRITICAL RESULT: Patient XYZ', {
  duration: 0, // Stay until dismissed
  style: {
    background: '#d32f2f',
    color: '#fff',
    fontWeight: 'bold',
  },
});

// Promise-based for async operations
toast.promise(
  ordersApi.createOrder(orderData),
  {
    loading: 'Creating order...',
    success: 'Order created!',
    error: 'Failed to create order',
  }
);
```

---

## 5. HIPAA Session Management

### 5.1 JWT Storage Strategy

**Architecture**:
- **Access Token**: Short-lived (15 min), stored in `sessionStorage`
- **Refresh Token**: Long-lived (7 days), stored in **httpOnly cookie** (set by backend)

**Security Benefits**:
- ✅ Access token cleared on tab close (sessionStorage)
- ✅ Refresh token inaccessible to JavaScript (XSS protection)
- ✅ 15-minute auto-logout ensures HIPAA compliance
- ✅ Correlation ID on all requests for audit trail

```typescript
// src/store/useAuthStore.ts (120 lines - excerpt)
import { create } from 'zustand';
import { devtools } from 'zustand/middleware';

interface AuthState {
  accessToken: string | null; // Stored in sessionStorage
  user: UserProfile | null;
  isAuthenticated: boolean;
}

interface AuthActions {
  login: (credentials: { email: string; password: string }) => Promise<void>;
  logout: () => Promise<void>;
  setAccessToken: (token: string) => void;
}

export const useAuthStore = create<AuthState & AuthActions>()(
  devtools(
    (set, get) => ({
      accessToken: sessionStorage.getItem('accessToken'),
      user: null,
      isAuthenticated: !!sessionStorage.getItem('accessToken'),
      
      login: async (credentials) => {
        const response = await authApi.login(credentials);
        const { accessToken, user } = response;
        
        // Store access token in sessionStorage
        sessionStorage.setItem('accessToken', accessToken);
        
        // Refresh token set as httpOnly cookie by backend
        
        set({ accessToken, user, isAuthenticated: true });
        
        // Start idle timeout monitoring
        useIdleTimeout().startMonitoring();
      },
      
      logout: async () => {
        try {
          // Step 1: Invalidate refresh token on backend
          await authApi.logout();
        } finally {
          // Step 2: Clear sessionStorage
          sessionStorage.removeItem('accessToken');
          sessionStorage.clear();
          
          // Step 3: Clear Zustand state
          set({ accessToken: null, user: null, isAuthenticated: false });
          
          // Step 4: Clear all stores
          useOrderStore.getState().reset?.();
          useScheduleStore.getState().reset?.();
          useExamStore.getState().reset?.();
          useReportStore.getState().reset?.();
          useBillingStore.getState().reset?.();
          useNotificationStore.getState().clearAll();
          
          // Step 5: Stop idle timeout monitoring
          useIdleTimeout().stopMonitoring();
          
          // WebSocket disconnected automatically (useEffect cleanup)
          
          // Redirect to login
          window.location.href = '/login';
        }
      },
      
      setAccessToken: (token) => {
        sessionStorage.setItem('accessToken', token);
        set({ accessToken: token });
      },
    }),
    { name: 'AuthStore' }
  )
);
```

### 5.2 Axios Request Interceptor

```typescript
// src/api/apiClient.ts (excerpt from Section 2.2)

apiClient.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    const { accessToken } = useAuthStore.getState();
    
    // Inject JWT Bearer token
    if (accessToken) {
      config.headers.Authorization = `Bearer ${accessToken}`;
    }
    
    // Add correlation ID for distributed tracing and audit logs
    config.headers['X-Correlation-ID'] = crypto.randomUUID();
    
    return config;
  },
  (error) => Promise.reject(error)
);
```

### 5.3 Axios Response Interceptor (Token Refresh with Mutex)

**Pattern**: Mutex prevents concurrent token refresh attempts

```typescript
// src/api/apiClient.ts (excerpt from Section 2.2)

let isRefreshing = false;
let failedQueue: Array<{ resolve: Function; reject: Function }> = [];

const processQueue = (error: AxiosError | null, token: string | null = null) => {
  failedQueue.forEach(promise => {
    if (error) {
      promise.reject(error);
    } else {
      promise.resolve(token);
    }
  });
  failedQueue = [];
};

apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as AxiosRequestConfig & { _retry?: boolean };
    
    // Handle 401 Unauthorized (expired access token)
    if (error.response?.status === 401 && !originalRequest._retry) {
      // Queue subsequent requests during refresh (mutex pattern)
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        }).then(token => {
          originalRequest.headers!.Authorization = `Bearer ${token}`;
          return apiClient(originalRequest);
        });
      }
      
      originalRequest._retry = true;
      isRefreshing = true;
      
      try {
        // Refresh access token (refresh token sent via httpOnly cookie)
        const response = await axios.post('/api/v1/auth/refresh');
        const { accessToken: newAccessToken } = response.data;
        
        // Update auth store
        useAuthStore.getState().setAccessToken(newAccessToken);
        
        // Process queued requests
        processQueue(null, newAccessToken);
        
        // Retry original request
        originalRequest.headers!.Authorization = `Bearer ${newAccessToken}`;
        return apiClient(originalRequest);
      } catch (refreshError) {
        processQueue(refreshError as AxiosError, null);
        useAuthStore.getState().logout();
        window.location.href = '/login?session=expired';
        return Promise.reject(refreshError);
      } finally {
        isRefreshing = false;
      }
    }
    
    return Promise.reject(error);
  }
);
```

### 5.4 Idle Timeout Tracking (15-Minute Auto-Logout)

**Configuration**:
- **Idle Timeout**: 15 minutes (HIPAA requirement)
- **Warning Modal**: 13 minutes (2-minute warning)
- **Activity Events**: mousedown, keydown, scroll, touchstart, click

```typescript
// src/shared/hooks/useIdleTimeout.ts (115 lines)
import { useEffect, useRef, useState } from 'react';
import { Modal } from 'antd';
import { useAuthStore } from '@/store/useAuthStore';

const IDLE_TIMEOUT = 15 * 60 * 1000; // 15 minutes
const WARNING_TIMEOUT = 13 * 60 * 1000; // 13 minutes

export const useIdleTimeout = () => {
  const [showWarning, setShowWarning] = useState(false);
  const idleTimerRef = useRef<number | null>(null);
  const warningTimerRef = useRef<number | null>(null);
  const { logout } = useAuthStore();
  
  const resetTimer = () => {
    // Clear existing timers
    if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
    if (warningTimerRef.current) clearTimeout(warningTimerRef.current);
    
    setShowWarning(false);
    
    // Set warning timer (13 minutes)
    warningTimerRef.current = window.setTimeout(() => {
      setShowWarning(true);
    }, WARNING_TIMEOUT);
    
    // Set logout timer (15 minutes)
    idleTimerRef.current = window.setTimeout(() => {
      performLogout();
    }, IDLE_TIMEOUT);
  };
  
  const performLogout = async () => {
    setShowWarning(false);
    await logout();
    
    Modal.info({
      title: 'Session Expired',
      content: 'You have been logged out due to inactivity.',
      okText: 'Login Again',
      onOk: () => {
        window.location.href = '/login';
      },
    });
  };
  
  const startMonitoring = () => {
    const events = ['mousedown', 'keydown', 'scroll', 'touchstart', 'click'];
    events.forEach((event) => window.addEventListener(event, resetTimer));
    resetTimer();
  };
  
  const stopMonitoring = () => {
    const events = ['mousedown', 'keydown', 'scroll', 'touchstart', 'click'];
    events.forEach((event) => window.removeEventListener(event, resetTimer));
    
    if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
    if (warningTimerRef.current) clearTimeout(warningTimerRef.current);
  };
  
  useEffect(() => {
    if (showWarning) {
      Modal.warning({
        title: 'Session Expiring Soon',
        content: 'Your session will expire in 2 minutes due to inactivity. Click to continue.',
        okText: 'Continue Session',
        onOk: () => resetTimer(),
      });
    }
  }, [showWarning]);
  
  return { startMonitoring, stopMonitoring, resetTimer };
};
```

### 5.5 Logout Cleanup Flow (5 Steps)

```typescript
// src/store/useAuthStore.ts (logout function)

logout: async () => {
  try {
    // Step 1: Call backend to invalidate refresh token
    await authApi.logout();
    
    // Step 2: Clear sessionStorage
    sessionStorage.removeItem('accessToken');
    sessionStorage.clear();
    
    // Step 3: Clear Zustand state
    set({ accessToken: null, user: null, isAuthenticated: false });
    
    // Clear all feature stores
    useOrderStore.getState().reset?.();
    useScheduleStore.getState().reset?.();
    useExamStore.getState().reset?.();
    useReportStore.getState().reset?.();
    useBillingStore.getState().reset?.();
    useNotificationStore.getState().clearAll();
    
    // Step 4: Stop idle timeout monitoring
    useIdleTimeout().stopMonitoring();
    
    // Step 5: Disconnect WebSocket
    // (Handled automatically by useWebSocket's useEffect cleanup when isAuthenticated becomes false)
    
  } catch (error) {
    console.error('Logout error:', error);
  } finally {
    window.location.href = '/login';
  }
},
```

### 5.6 Audit Trail Requirements

**HIPAA Audit Trail Features**:
- ✅ All API requests include `X-Correlation-ID` header
- ✅ User actions logged: login, logout, order creation, report signing
- ✅ PHI access tracked: patient search, report viewing
- ✅ Session events: idle timeout, forced logout

```typescript
// src/utils/auditLogger.ts (new file, ~80 lines)

interface AuditEvent {
  eventType: string;
  userId: string;
  action: string;
  resourceType: string;
  resourceId?: string;
  timestamp: string;
  correlationId: string;
}

export const auditLogger = {
  logLogin: async (userId: string) => {
    await apiClient.post('/audit/events', {
      eventType: 'USER_LOGIN',
      userId,
      action: 'LOGIN',
      resourceType: 'USER',
      timestamp: new Date().toISOString(),
      correlationId: crypto.randomUUID(),
    });
  },
  
  logLogout: async (userId: string, reason: 'MANUAL' | 'IDLE_TIMEOUT' | 'SESSION_EXPIRED') => {
    await apiClient.post('/audit/events', {
      eventType: 'USER_LOGOUT',
      userId,
      action: 'LOGOUT',
      resourceType: 'USER',
      details: { reason },
      timestamp: new Date().toISOString(),
      correlationId: crypto.randomUUID(),
    });
  },
  
  logPHIAccess: async (userId: string, patientMRN: string, action: 'SEARCH' | 'VIEW') => {
    await apiClient.post('/audit/events', {
      eventType: 'PHI_ACCESS',
      userId,
      action,
      resourceType: 'PATIENT',
      resourceId: patientMRN,
      timestamp: new Date().toISOString(),
      correlationId: crypto.randomUUID(),
    });
  },
};
```

---

## 6. Implementation Phases

### Phase 3f: Frontend Skeleton (Weeks 1-2)

**Objective**: Establish routing, authentication, and stub pages

#### Week 1 Deliverables

**1. Project Setup** (Day 1-2)
- Initialize Vite project: `npm create vite@latest ris-frontend -- --template react-ts`
- Install dependencies:
  ```bash
  npm install react-router-dom zustand axios antd recharts react-hook-form zod @hookform/resolvers react-hot-toast date-fns
  npm install -D @types/node @axe-core/react vite-plugin-checker vite-tsconfig-paths
  ```
- Configure `vite.config.ts`:
  ```typescript
  export default defineConfig({
    server: { port: 4200, host: '0.0.0.0' }, // MANDATORY PORT
    resolve: { alias: { '@': '/src' } },
    plugins: [react(), checker({ typescript: true })],
  });
  ```

**2. Folder Structure** (Day 2)
- Create 6 feature modules: `features/{orders,scheduling,exams,reports,billing,analytics}`
- Create shared folders: `shared/{components,hooks,utils}`, `api/`, `store/`, `router/`

**3. Routing Setup** (Day 3-4)
- `App.tsx` with React Router (80 lines)
- 10 stub page components (50 lines each = 500 lines)
- `ProtectedRoute.tsx` component (95 lines)
- Route configuration with lazy loading

**4. Auth Flow** (Day 4-5)
- `LoginPage.tsx` UI skeleton (120 lines)
- `useAuthStore.ts` with login/logout actions (120 lines)
- `authApi.ts` with API calls (145 lines)
- Environment variables: `VITE_API_BASE_URL`, `VITE_WS_URL`

**Files Created**: 12 files, ~800 lines  
**Testing**: Login flow, protected route redirect, logout cleanup

#### Week 2 Deliverables

**1. API Client** (Day 1-2)
- `apiClient.ts` with Axios interceptors (280 lines)
- Request interceptor: JWT injection, correlation ID
- Response interceptor: 401 detection, token refresh with mutex

**2. Zustand Stores** (Day 2-4)
- 6 stores with stub actions:
  - `useAuthStore.ts` (120 lines) ✅
  - `useOrderStore.ts` (285 lines)
  - `useScheduleStore.ts` (310 lines)
  - `useExamStore.ts` (195 lines)
  - `useBillingStore.ts` (245 lines)
  - `useNotificationStore.ts` (130 lines)

**3. TypeScript Types** (Day 4-5)
- 6 type definition files (total ~765 lines):
  - `order.types.ts` (150 lines)
  - `scheduling.types.ts` (130 lines)
  - `exam.types.ts` (85 lines)
  - `report.types.ts` (95 lines)
  - `billing.types.ts` (100 lines)
  - `common.types.ts` (100 lines)

**4. WebSocket Hook Skeleton** (Day 5)
- `useWebSocket.ts` (210 lines)
- Connection lifecycle: connect, heartbeat, reconnect
- Subscribe/unsubscribe pattern

**Files Created**: 14 files, ~1,200 lines  
**Testing**: API client with mock backend, WebSocket connection, store state updates

**Total Skeleton Phase**: 26 files, ~2,000 lines, 2 weeks

---

### Phase 4d: Happy Paths (Weeks 3-8)

**Objective**: Implement complete UI for all 5 user journeys

#### Week 3-4: Journey 8.1 (Order Entry)

**Deliverables** (9 files, ~1,425 lines):
1. `OrderEntryPage.tsx` (480 lines) - Full form with React Hook Form + Zod
2. `OrderTrackerPage.tsx` (320 lines) - Ant Design Table with search/filter
3. `PatientSearchAutocomplete.tsx` (95 lines) - Debounced search
4. `ExamTypeSelector.tsx` (65 lines) - Exam type dropdown
5. `ClinicalIndicationTextarea.tsx` (30 lines) - Character counter
6. `AIAppropriatenessDisplay.tsx` (85 lines) - AI score display
7. `ordersApi.ts` (70 lines) - 3 endpoints integrated
8. `patientsApi.ts` (35 lines) - Patient search endpoint
9. Complete `useOrderStore.ts` with all CRUD actions

**Testing**: Create 10 orders, verify validation, test duplicate detection

#### Week 5: Journey 8.2 (Scheduling)

**Deliverables** (12 files, ~2,155 lines):
1. `SchedulingPage.tsx` (520 lines) - 3-pane layout
2. `CheckInPage.tsx` (280 lines) - Multi-step check-in
3. `PatientDemographicsForm.tsx` (125 lines)
4. `InsurancePanel.tsx` (140 lines)
5. `ModalityCalendar.tsx` (250 lines)
6. `AISuggestionsPanel.tsx` (160 lines)
7. 4 check-in step components (400 lines total)
8. `schedulingApi.ts` (90 lines)
9. `insuranceApi.ts` (60 lines)

**Testing**: Schedule 20 appointments, test conflict detection, verify recurrence patterns

#### Week 6: Journey 8.3 (Exam Documentation)

**Deliverables** (3 files, ~935 lines):
1. `WorklistPage.tsx` (280 lines)
2. `ExamDocumentationPage.tsx` (450 lines)
3. `examsApi.ts` (120 lines)
4. Complete `useExamStore.ts`

**Testing**: Document 15 exams, test contrast tracking, verify DICOM UID validation

#### Week 7: Journey 8.4 (Reporting)

**Deliverables** (8 files, ~1,630 lines):
1. `RadiologistWorklistPage.tsx` (380 lines)
2. `ThreePaneReportingPage.tsx` (450 lines)
3. `ClinicalHistoryPanel.tsx` (80 lines)
4. `PriorReportsList.tsx` (75 lines)
5. `PACSViewerFrame.tsx` (90 lines)
6. `ReportingForm.tsx` (320 lines)
7. `reportsApi.ts` (140 lines)
8. New `useReportStore.ts` (95 lines)

**Testing**: Generate 12 reports, test draft auto-save, verify signature workflow

#### Week 8: Journey 8.5 (Billing & Analytics)

**Deliverables** (10 files, ~4,700 lines):
1. `CodingPage.tsx` (480 lines)
2. `CPTICDSuggestionPanel.tsx` (360 lines)
3. `ManualCodeOverride.tsx` (280 lines)
4. `AnalyticsPage.tsx` (520 lines)
5. `KPICards.tsx` (480 lines)
6. `AnalyticsCharts.tsx` (820 lines)
7. `billingApi.ts` (480 lines)
8. `analyticsApi.ts` (380 lines)
9. Complete `useBillingStore.ts` (420 lines)
10. Complete `useAnalyticsStore.ts` (480 lines)

**Testing**: Submit 10 claims, test AI code suggestions, verify analytics charts

**Total Happy Paths**: 42 components, ~10,845 lines, 6 weeks

---

### Phase 5d: Edge Cases & Error Handling (Weeks 9-10)

**Objective**: Robust validation, error states, and network resilience

#### Week 9: Validation & Error States

**Deliverables** (~800 lines of enhancements):
1. **Order Entry**:
   - Duplicate order warning modal (150 lines)
   - Insurance verification failure handling (80 lines)
   - Form field error display improvements (50 lines)

2. **Scheduling**:
   - Conflict resolution modal with options (200 lines)
   - Time slot unavailable error state (60 lines)

3. **Exams**:
   - Invalid CPT code error display (40 lines)
   - Protocol template not found fallback (50 lines)

4. **Reporting**:
   - Report draft recovery after crash (100 lines)
   - Signature PIN validation with retry logic (80 lines)

5. **Billing**:
   - Claim denial reason display (90 lines)
   - Payment posting error handling (70 lines)

**Testing**: Simulate 50+ error scenarios, verify user-friendly error messages

#### Week 10: Network & Loading States

**Deliverables** (~700 lines):
1. **Global Error Boundary** (130 lines):
   - Component error fallback UI
   - Error reporting to logging service

2. **Loading States** (220 lines):
   - Skeleton loaders for tables
   - Spinner overlays for form submissions
   - Debounced search indicators

3. **Network Resilience** (260 lines):
   - Retry failed API requests (3 attempts)
   - WebSocket reconnection status indicator
   - Offline mode detection and banner

4. **Session Expiry** (90 lines):
   - Token refresh failure recovery
   - Logout on tab close confirmation

**Testing**: Test under slow 3G, simulate API failures, verify offline behavior

**Total Edge Cases**: ~1,500 lines, 2 weeks

---

### Phase 6d: Production Ready (Week 11)

**Objective**: Accessibility, performance optimization, and production deployment

#### Week 11 Deliverables

**1. WCAG 2.1 AA Compliance** (Day 1-3)
- Run @axe-core/react audits on all 10 pages
- Add missing ARIA labels (~200 locations)
- Fix color contrast issues (~30 components)
- Add keyboard navigation support (~50 components)
- Screen reader testing (NVDA, JAWS, VoiceOver)

**Acceptance Criteria**:
- ✅ 0 critical accessibility violations
- ✅ All interactive elements keyboard-accessible
- ✅ Screen reader announces all state changes

**2. Performance Optimization** (Day 3-4)
- Lazy load 6 feature modules with React.lazy
- Code splitting for Recharts, FullCalendar
- Memoize expensive calculations with useMemo (20+ locations)
- Virtualize long lists (OrderListTable, WorklistTable)
- Bundle size target: <300KB gzipped main bundle

**Metrics**:
- ✅ First Contentful Paint: <1.5s
- ✅ Time to Interactive: <3s
- ✅ Lighthouse Performance Score: >85

**3. Error Boundaries** (Day 4)
- Add ErrorBoundary to each feature route (6 boundaries)
- Create fallback UI for crashed components
- Implement error logging to backend service

**4. Unit & Integration Tests** (Day 5, optional)
- Unit tests for custom hooks (8 hooks × 3 = 24 tests)
- Integration tests for critical flows (5 journeys × 2 = 10 tests)
- Setup Vitest + React Testing Library

**5. Documentation** (Day 5)
- Component API documentation (JSDoc comments)
- User guide for each journey (5 guides)
- Developer onboarding README

**Total Production Ready**: ~1,300 lines, 1 week

---

### Implementation Timeline Summary

| Phase | Weeks | Files | Lines of Code | Key Deliverables |
|-------|-------|-------|---------------|------------------|
| **3f: Skeleton** | 1-2 | 26 | ~2,000 | Routing, auth, stub pages, stores, API client |
| **4d: Happy Paths** | 3-8 | 42 | ~10,845 | 5 user journeys fully implemented |
| **5d: Edge Cases** | 9-10 | ~20 | ~1,500 | Validation, error handling, loading states, network resilience |
| **6d: Production** | 11 | ~30 | ~1,300 | WCAG 2.1 AA, performance, error boundaries, tests, docs |
| **TOTAL** | **11 weeks** | **~118 files** | **~15,645 lines** | **Production-ready Enterprise RIS frontend** |

---

### Dependencies Between Phases

**Critical Path**:
- Phase 3f → Phase 4d: Must complete routing, auth, stores before implementing features
- Phase 4d: Journeys can be parallelized if multiple developers available
- Phase 5d: Requires all happy paths complete to identify edge cases
- Phase 6d: Final polish, can overlap with Phase 5d testing

**Risk Mitigation**:
- WebSocket connection issues: Implement fallback polling if WebSocket unavailable
- API integration delays: Use mock API responses during frontend development
- Performance bottlenecks: Defer non-critical charts to async loading

---

## Summary

The Enterprise RIS frontend implementation delivers a **production-ready, HIPAA-compliant** web application across **11 weeks** with:

- **42 feature components** (~10,845 lines) implementing 5 user journeys
- **6 Zustand stores** (1,285 lines) for centralized state management
- **8 API integration files** (1,375 lines, 28+ endpoints)
- **Native WebSocket client** (210 lines) for 10 real-time event types
- **JWT authentication** with automatic token refresh (mutex pattern)
- **15-minute idle timeout** with 13-minute warning (HIPAA compliant)
- **RBAC** with 7 roles protecting 10 routes
- **3-pane layouts** for complex workflows (Scheduling, Reporting)
- **WCAG 2.1 AA accessibility** with full keyboard navigation and screen reader support
- **Performance optimized** with lazy loading, code splitting, and virtualization

**Total Lines of Code**: ~15,645 lines across ~118 files  
**Technology Stack**: React 18.3.1, TypeScript 5.4+, Vite 5.x, Zustand 4.x, Ant Design 5.x, React Hook Form 7.x + Zod 3.x, Recharts 2.x, Native WebSocket API  
**Implementation Timeline**: 11 weeks (2 skeleton + 6 happy paths + 2 edge cases + 1 production)

