package me.apella.chesstrainer.common

import jakarta.servlet.http.HttpServletRequest
import me.apella.chesstrainer.endgames.EngineUnavailableException
import org.slf4j.LoggerFactory
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.http.converter.HttpMessageNotReadableException
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.RestControllerAdvice
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException
import org.springframework.web.servlet.resource.NoResourceFoundException
import java.time.Instant

data class ApiError(
    val status: Int,
    val error: String,
    val message: String,
    val path: String,
    val timestamp: Instant = Instant.now(),
)

class NotFoundException(
    message: String,
) : RuntimeException(message)

/** Not signed in, or wrong credentials (HTTP 401). */
class UnauthorizedException(
    message: String,
) : RuntimeException(message)

/** The request conflicts with the resource's current state (HTTP 409). */
class ConflictException(
    message: String,
) : RuntimeException(message)

@RestControllerAdvice
class GlobalExceptionHandler {
    private val log = LoggerFactory.getLogger(GlobalExceptionHandler::class.java)

    @ExceptionHandler(NotFoundException::class)
    fun handleNotFound(
        ex: NotFoundException,
        request: HttpServletRequest,
    ): ResponseEntity<ApiError> =
        ResponseEntity.status(HttpStatus.NOT_FOUND).body(
            ApiError(
                status = 404,
                error = "Not Found",
                message = ex.message ?: "Resource not found",
                path = request.requestURI,
            ),
        )

    @ExceptionHandler(UnauthorizedException::class)
    fun handleUnauthorized(
        ex: UnauthorizedException,
        request: HttpServletRequest,
    ): ResponseEntity<ApiError> =
        ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(
            ApiError(
                status = 401,
                error = "Unauthorized",
                message = ex.message ?: "Unauthorized",
                path = request.requestURI,
            ),
        )

    @ExceptionHandler(ConflictException::class)
    fun handleConflict(
        ex: ConflictException,
        request: HttpServletRequest,
    ): ResponseEntity<ApiError> =
        ResponseEntity.status(HttpStatus.CONFLICT).body(
            ApiError(
                status = 409,
                error = "Conflict",
                message = ex.message ?: "Conflict with current state",
                path = request.requestURI,
            ),
        )

    @ExceptionHandler(EngineUnavailableException::class)
    fun handleEngineUnavailable(
        ex: EngineUnavailableException,
        request: HttpServletRequest,
    ): ResponseEntity<ApiError> =
        ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(
            ApiError(
                status = 503,
                error = "Service Unavailable",
                message = ex.message ?: "The engine service is unavailable",
                path = request.requestURI,
            ),
        )

    @ExceptionHandler(IllegalArgumentException::class)
    fun handleBadRequest(
        ex: IllegalArgumentException,
        request: HttpServletRequest,
    ): ResponseEntity<ApiError> =
        ResponseEntity.status(HttpStatus.BAD_REQUEST).body(
            ApiError(
                status = 400,
                error = "Bad Request",
                message = ex.message ?: "Invalid request",
                path = request.requestURI,
            ),
        )

    /** A path or query parameter that cannot be converted, for example a malformed UUID. */
    @ExceptionHandler(MethodArgumentTypeMismatchException::class)
    fun handleTypeMismatch(
        ex: MethodArgumentTypeMismatchException,
        request: HttpServletRequest,
    ): ResponseEntity<ApiError> =
        ResponseEntity.status(HttpStatus.BAD_REQUEST).body(
            ApiError(
                status = 400,
                error = "Bad Request",
                message = "Invalid value for parameter '${ex.name}'",
                path = request.requestURI,
            ),
        )

    /** An unknown route (for example the removed /api/users) is a 404, not a 500. */
    @ExceptionHandler(NoResourceFoundException::class)
    fun handleNoResource(
        ex: NoResourceFoundException,
        request: HttpServletRequest,
    ): ResponseEntity<ApiError> = handleNotFound(NotFoundException("Not found"), request)

    /** A missing or malformed JSON body (for example a registration without a password) is a 400. */
    @ExceptionHandler(HttpMessageNotReadableException::class)
    fun handleUnreadable(
        ex: HttpMessageNotReadableException,
        request: HttpServletRequest,
    ): ResponseEntity<ApiError> = handleBadRequest(IllegalArgumentException("Malformed request body"), request)

    @ExceptionHandler(Exception::class)
    fun handleGeneral(
        ex: Exception,
        request: HttpServletRequest,
    ): ResponseEntity<ApiError> {
        log.error("Unhandled exception on ${request.method} ${request.requestURI}", ex)
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(
            ApiError(
                status = 500,
                error = "Internal Server Error",
                message = "An unexpected error occurred",
                path = request.requestURI,
            ),
        )
    }
}
