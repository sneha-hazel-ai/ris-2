package com.ris.config;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import com.ris.interceptor.HipaaAuditInterceptor;

/**
 * Web MVC configuration for registering interceptors.
 * Registers the HIPAA Audit Interceptor to capture all API requests.
 */
@Configuration
public class WebMvcConfig implements WebMvcConfigurer {

    private final HipaaAuditInterceptor hipaaAuditInterceptor;

    @Autowired
    public WebMvcConfig(HipaaAuditInterceptor hipaaAuditInterceptor) {
        this.hipaaAuditInterceptor = hipaaAuditInterceptor;
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(hipaaAuditInterceptor)
                .addPathPatterns("/**");
    }
}
