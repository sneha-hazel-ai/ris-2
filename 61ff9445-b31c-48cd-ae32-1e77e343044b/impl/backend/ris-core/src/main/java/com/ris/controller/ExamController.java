package com.ris.controller;

import org.springframework.web.bind.annotation.*;
import org.springframework.http.ResponseEntity;
import java.util.*;

@RestController
@RequestMapping("/api/exams")
public class ExamController {

    @GetMapping
    public ResponseEntity<List<Object>> getAllExams() {
        return ResponseEntity.ok(Collections.emptyList());
    }

    @PostMapping
    public ResponseEntity<Map<String, Object>> createExam() {
        return ResponseEntity.ok(Map.of(
            "exam_id", UUID.randomUUID().toString(),
            "schedule_id", "stub-schedule-id",
            "status", "in_progress"
        ));
    }

    @GetMapping("/{id}")
    public ResponseEntity<Map<String, Object>> getExamById(@PathVariable String id) {
        return ResponseEntity.ok(Map.of(
            "exam_id", id,
            "schedule_id", "stub-schedule-id",
            "technologist_id", "stub-tech-id",
            "status", "completed"
        ));
    }
}
