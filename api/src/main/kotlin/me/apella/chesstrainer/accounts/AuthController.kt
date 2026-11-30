package me.apella.chesstrainer.accounts

import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import me.apella.chesstrainer.common.UnauthorizedException
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.security.authentication.AuthenticationManager
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken
import org.springframework.security.core.AuthenticationException
import org.springframework.security.core.context.SecurityContextHolder
import org.springframework.security.web.context.SecurityContextRepository
import org.springframework.security.web.csrf.CsrfToken
import org.springframework.session.FindByIndexNameSessionRepository
import org.springframework.session.Session
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

/**
 * Registration, login, and the signed-in account (ADR 0017). Logout is Spring Security's
 * `POST /api/auth/logout` (SecurityConfig). Passwords are never logged or returned.
 */
@RestController
@RequestMapping("/api/auth")
class AuthController(
    private val authService: AuthService,
    private val authenticationManager: AuthenticationManager,
    private val securityContextRepository: SecurityContextRepository,
    private val sessions: FindByIndexNameSessionRepository<out Session>,
    private val access: PlayerAccess,
) {
    @PostMapping("/register")
    fun register(
        @RequestBody body: RegisterRequest,
        request: HttpServletRequest,
        response: HttpServletResponse,
    ): ResponseEntity<MeResponse> {
        val principal = authService.register(body)
        signIn(principal, request, response)
        return ResponseEntity.status(HttpStatus.CREATED).body(authService.me(principal.accountId))
    }

    @PostMapping("/login")
    fun login(
        @RequestBody body: LoginRequest,
        request: HttpServletRequest,
        response: HttpServletResponse,
    ): MeResponse {
        val principal =
            try {
                authenticationManager
                    .authenticate(UsernamePasswordAuthenticationToken.unauthenticated(body.email.trim(), body.password))
                    .principal as AccountPrincipal
            } catch (_: AuthenticationException) {
                throw UnauthorizedException("Invalid email or password")
            }
        signIn(principal, request, response)
        return authService.me(principal.accountId)
    }

    @GetMapping("/me")
    fun me(): MeResponse = authService.me(access.accountId())

    /** Change the password; every other session of the account is signed out. */
    @PostMapping("/password")
    fun changePassword(
        @RequestBody body: ChangePasswordRequest,
        request: HttpServletRequest,
    ): ResponseEntity<Void> {
        val accountId = access.accountId()
        if (!authService.changePassword(accountId, body)) throw UnauthorizedException("Current password is incorrect")
        val current = request.getSession(false)?.id
        sessions
            .findByPrincipalName(accountId.toString())
            .keys
            .filter { it != current }
            .forEach { sessions.deleteById(it) }
        return ResponseEntity.noContent().build()
    }

    /** Public: makes sure the XSRF-TOKEN cookie is set before the first POST (login, register). */
    @GetMapping("/csrf")
    fun csrf(token: CsrfToken): ResponseEntity<Void> {
        token.token // reading the token makes the repository write the cookie
        return ResponseEntity.noContent().build()
    }

    private fun signIn(
        principal: AccountPrincipal,
        request: HttpServletRequest,
        response: HttpServletResponse,
    ) {
        principal.eraseCredentials()
        val context = SecurityContextHolder.createEmptyContext()
        context.authentication = UsernamePasswordAuthenticationToken.authenticated(principal, null, principal.authorities)
        SecurityContextHolder.setContext(context)
        // A new session id on every sign-in (session fixation).
        if (request.getSession(false) != null) request.changeSessionId() else request.getSession(true)
        securityContextRepository.saveContext(context, request, response)
    }
}
