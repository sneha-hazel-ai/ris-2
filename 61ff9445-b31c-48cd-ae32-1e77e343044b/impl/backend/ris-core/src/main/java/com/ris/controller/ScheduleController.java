package com.ris.controller;

import org.springframework.web.bind.annotation.*;
import org.springframework.http.ResponseEntity;
import java.util.*;

@RestController
@RequestMapping("/api/schedules")
public class ScheduleController {

    @GetMapping
    public ResponseEntity<List<Object>> getAllSchedules() {
        return ResponseEntity.ok(Collections.emptyList());
    }

    @PostMapping
    public ResponseEntity<Map<String, Object>> createSchedule() {
        return ResponseEntity.ok(Map.of(
            "schedule_id", UUID.randomUUID().toString(),
            "order_id", "stub-order-id",
            "scheduled_time", "2024-01-01T10:00:00Z",
            "modality", "CT"
        ));
    }

    @GetMapping("/{id}")
    public ResponseEntity<Map<String, Object>> getScheduleById(@PathVariable String id) {
        return ResponseEntity.ok(Map.of(
            "schedule_id", id,
            "order_id", "stub-order-id",
            "modality", "CT",
            "scheduled_time", "2024-01-01T10:00:00Z"
        ));
    }
}
