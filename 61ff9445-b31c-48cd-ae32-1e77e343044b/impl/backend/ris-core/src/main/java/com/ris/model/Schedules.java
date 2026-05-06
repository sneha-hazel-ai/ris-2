package com.ris.model;

import java.util.UUID;
import java.time.Instant;
import jakarta.persistence.*;
import lombok.Data;
import lombok.NoArgsConstructor;
import lombok.AllArgsConstructor;

@Entity
@Table(name = "schedules")
@Data
@NoArgsConstructor
@AllArgsConstructor
public class Schedules {
    
    @Id
    @GeneratedValue(strategy = GenerationType.AUTO)
    private UUID scheduleId;
    
    private UUID orderId;
    
    private String modality;
    
    private Instant scheduledTime;
    
    private String conflictFlags;
    
    private Boolean insuranceVerified;
    
    private Instant checkedInAt;
    
    private Instant createdAt;
    
    private String createdBy;
    
    private Instant updatedAt;
    
    private String updatedBy;
}
