package com.ris.model;

import java.util.UUID;
import java.time.Instant;
import jakarta.persistence.*;
import lombok.Data;
import lombok.NoArgsConstructor;
import lombok.AllArgsConstructor;

@Entity
@Table(name = "roles")
@Data
@NoArgsConstructor
@AllArgsConstructor
public class Roles {
    
    @Id
    @GeneratedValue(strategy = GenerationType.AUTO)
    private UUID roleId;
    
    @Column(unique = true)
    private String roleName;
    
    @Column(columnDefinition = "JSONB")
    private String permissions;
    
    private Instant createdAt;
    
    private String createdBy;
    
    private Instant updatedAt;
    
    private String updatedBy;
}
