package com.ris.model;

import java.util.UUID;
import java.time.Instant;
import jakarta.persistence.*;
import lombok.Data;
import lombok.NoArgsConstructor;
import lombok.AllArgsConstructor;

@Entity
@Table(name = "providers")
@Data
@NoArgsConstructor
@AllArgsConstructor
public class Providers {
    
    @Id
    @GeneratedValue(strategy = GenerationType.AUTO)
    private UUID providerId;
    
    private String name;
    
    private String licenseNumber;
    
    private Instant createdAt;
    
    private String createdBy;
    
    private Instant updatedAt;
    
    private String updatedBy;
}
