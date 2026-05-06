package com.ris.model;

import java.util.UUID;
import java.time.Instant;
import jakarta.persistence.*;
import lombok.Data;
import lombok.NoArgsConstructor;
import lombok.AllArgsConstructor;

@Entity
@Table(name = "insurance")
@Data
@NoArgsConstructor
@AllArgsConstructor
public class Insurance {
    
    @Id
    @GeneratedValue(strategy = GenerationType.AUTO)
    private UUID insuranceId;
    
    private UUID patientId;
    
    private String policyNumber;
    
    private String payerId;
    
    private Instant createdAt;
    
    private String createdBy;
    
    private Instant updatedAt;
    
    private String updatedBy;
}
