package me.apella.chesstrainer.config

import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.security.config.annotation.web.builders.HttpSecurity
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity
import org.springframework.security.web.SecurityFilterChain

/**
 * Security configuration until Phase 8 (multi-user auth, ADR 0007).
 *
 * All routes are open; requests identify the user with a `username` query parameter.
 * Phase 8 adds accounts, session- or JWT-based authentication, and per-user isolation.
 * The API must not be exposed publicly before then.
 *
 * CSRF is disabled for the API because it is a stateless JSON API consumed by the Vite frontend.
 */
@Configuration
@EnableWebSecurity
class SecurityConfig {
    @Bean
    fun filterChain(http: HttpSecurity): SecurityFilterChain {
        http
            .csrf { it.disable() }
            .authorizeHttpRequests { auth ->
                auth.anyRequest().permitAll()
            }.httpBasic { it.disable() }
            .formLogin { it.disable() }

        return http.build()
    }
}
