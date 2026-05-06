package com.ris.model;

import java.util.UUID;
import java.time.Instant;
import jakarta.persistence.*;
import lombok.Data;
import lombok.NoArgsConstructor;
import lombok.AllArgsConstructor;

@Entity
@Table(name = "patients")
@Data
@NoArgsConstructor
@AllArgsConstructor
public class Patients {
    
    @Id
    @GeneratedValue(strategy = GenerationType.AUTO)
    private UUID patientId;
    
    @Column(unique = true)
    private String mrn;
    
    @Column(columnDefinition = "JSONB")
    private String demographics;
    
    private Instant createdAt;
    
    private String createdBy;
    
    private Instant updatedAt;
    
    private String updatedBy;
}
