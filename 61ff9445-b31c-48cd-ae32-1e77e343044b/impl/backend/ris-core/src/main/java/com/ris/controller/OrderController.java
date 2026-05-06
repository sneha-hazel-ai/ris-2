package com.ris.controller;

import org.springframework.web.bind.annotation.*;
import org.springframework.http.ResponseEntity;
import java.util.*;

@RestController
@RequestMapping("/api/orders")
public class OrderController {

    @GetMapping
    public ResponseEntity<List<Object>> getAllOrders() {
        return ResponseEntity.ok(Collections.emptyList());
    }

    @PostMapping
    public ResponseEntity<Map<String, Object>> createOrder() {
        return ResponseEntity.ok(Map.of(
            "order_id", UUID.randomUUID().toString(),
            "status", "created"
        ));
    }

    @GetMapping("/{id}")
    public ResponseEntity<Map<String, Object>> getOrderById(@PathVariable String id) {
        return ResponseEntity.ok(Map.of(
            "order_id", id,
            "patient_id", "stub-patient-id",
            "exam_type", "CT Scan",
            "status", "pending"
        ));
    }
}
