package com.ris.controller;

import org.springframework.web.bind.annotation.*;
import org.springframework.http.ResponseEntity;
import java.util.*;

@RestController
@RequestMapping("/api/billing")
public class BillingController {

    @GetMapping
    public ResponseEntity<List<Object>> getAllBilling() {
        return ResponseEntity.ok(Collections.emptyList());
    }

    @PostMapping
    public ResponseEntity<Map<String, Object>> createBilling() {
        return ResponseEntity.ok(Map.of(
            "billing_id", UUID.randomUUID().toString(),
            "report_id", "stub-report-id",
            "claim_status", "submitted"
        ));
    }

    @GetMapping("/{id}")
    public ResponseEntity<Map<String, Object>> getBillingById(@PathVariable String id) {
        return ResponseEntity.ok(Map.of(
            "billing_id", id,
            "report_id", "stub-report-id",
            "claim_status", "paid"
        ));
    }
}
