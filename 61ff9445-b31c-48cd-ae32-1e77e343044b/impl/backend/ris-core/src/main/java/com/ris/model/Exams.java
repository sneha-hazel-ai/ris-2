package com.ris.model;

import java.util.UUID;
import java.time.Instant;
import jakarta.persistence.*;
import lombok.Data;
import lombok.NoArgsConstructor;
import lombok.AllArgsConstructor;

@Entity
@Table(name = "exams")
@Data
@NoArgsConstructor
@AllArgsConstructor
public class Exams {
    
    @Id
    @GeneratedValue(strategy = GenerationType.AUTO)
    private UUID examId;
    
    private UUID scheduleId;
    
    private UUID technologistId;
    
    private Boolean contrastUsed;
    
    private String injectionSite;
    
    private String dicomStudyUid;
    
    private Boolean pacsArchived;
    
    private Instant completedAt;
    
    private Instant createdAt;
    
    private String createdBy;
    
    private Instant updatedAt;
    
    private String updatedBy;
}
