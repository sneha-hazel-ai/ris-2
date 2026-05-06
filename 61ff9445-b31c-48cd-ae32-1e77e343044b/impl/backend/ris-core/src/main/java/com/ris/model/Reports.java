package com.ris.model;

import java.util.UUID;
import java.time.Instant;
import jakarta.persistence.*;
import lombok.Data;
import lombok.NoArgsConstructor;
import lombok.AllArgsConstructor;

@Entity
@Table(name = "reports")
@Data
@NoArgsConstructor
@AllArgsConstructor
public class Reports {
    
    @Id
    @GeneratedValue(strategy = GenerationType.AUTO)
    private UUID reportId;
    
    private UUID examId;
    
    private UUID radiologistId;
    
    @Column(columnDefinition = "TEXT")
    private String dictationText;
    
    private String aiTriagePriority;
    
    @Column(columnDefinition = "JSONB")
    private String cptCodes;
    
    @Column(columnDefinition = "JSONB")
    private String icd10Codes;
    
    private Instant signedAt;
    
    private Instant createdAt;
    
    private String createdBy;
    
    private Instant updatedAt;
    
    private String updatedBy;
}
