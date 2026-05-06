package com.ris.controller;

import org.springframework.web.bind.annotation.*;
import org.springframework.http.ResponseEntity;
import java.util.*;

@RestController
@RequestMapping("/api/reports")
public class ReportController {

    @GetMapping
    public ResponseEntity<List<Object>> getAllReports() {
        return ResponseEntity.ok(Collections.emptyList());
    }

    @PostMapping
    public ResponseEntity<Map<String, Object>> createReport() {
        return ResponseEntity.ok(Map.of(
            "report_id", UUID.randomUUID().toString(),
            "exam_id", "stub-exam-id",
            "status", "draft"
        ));
    }

    @GetMapping("/{id}")
    public ResponseEntity<Map<String, Object>> getReportById(@PathVariable String id) {
        return ResponseEntity.ok(Map.of(
            "report_id", id,
            "exam_id", "stub-exam-id",
            "radiologist_id", "stub-radiologist-id",
            "status", "signed"
        ));
    }
}
