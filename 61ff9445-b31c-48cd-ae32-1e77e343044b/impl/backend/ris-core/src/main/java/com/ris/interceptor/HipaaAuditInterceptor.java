package com.ris.interceptor;

import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;

/**
 * HIPAA Audit Interceptor for logging all API requests.
 * Captures user_id, action, resource_type, timestamp, and IP address for compliance.
 * Current implementation logs to console; future phase will persist to audit database.
 */
@Component
public class HipaaAuditInterceptor implements HandlerInterceptor {
    
    private static final Logger logger = LoggerFactory.getLogger(HipaaAuditInterceptor.class);
    
    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) throws Exception {
        // Extract user_id from header, default to "anonymous" if not present
        String userId = request.getHeader("X-User-Id");
        if (userId == null || userId.isEmpty()) {
            userId = "anonymous";
        }
        
        // Extract action (HTTP method)
        String action = request.getMethod();
        
        // Extract resource_type from URI
        String uri = request.getRequestURI();
        String resourceType = extractResourceType(uri);
        
        // Get current timestamp in ISO 8601 format
        String timestamp = LocalDateTime.now().format(DateTimeFormatter.ISO_DATE_TIME);
        
        // Extract IP address
        String ipAddress = request.getRemoteAddr();
        
        // Log HIPAA audit information
        logger.info("HIPAA Audit: user_id={}, action={}, resource_type={}, timestamp={}, ip_address={}", 
                    userId, action, resourceType, timestamp, ipAddress);
        
        // Always return true to allow request to proceed
        return true;
    }
    
    /**
     * Extract resource type from URI path.
     * Example: "/api/v1/orders/123" -> "orders"
     * Example: "/health" -> "health"
     */
    private String extractResourceType(String uri) {
        if (uri == null || uri.isEmpty()) {
            return "unknown";
        }
        
        // Remove leading slash and split by "/"
        String[] parts = uri.split("/");
        
        // Find the last non-empty, non-numeric part as resource type
        for (int i = parts.length - 1; i >= 0; i--) {
            if (!parts[i].isEmpty() && !parts[i].matches("\\d+")) {
                return parts[i];
            }
        }
        
        return "unknown";
    }
}
