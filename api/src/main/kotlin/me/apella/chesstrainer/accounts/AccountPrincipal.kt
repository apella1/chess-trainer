package me.apella.chesstrainer.accounts

import org.springframework.security.core.GrantedAuthority
import org.springframework.security.core.authority.SimpleGrantedAuthority
import org.springframework.security.core.userdetails.UserDetails
import org.springframework.security.core.userdetails.UserDetailsService
import org.springframework.security.core.userdetails.UsernameNotFoundException
import org.springframework.stereotype.Service
import java.io.Serializable
import java.util.UUID

/**
 * The signed-in account, stored in the login session (Spring Session JDBC serializes it, so it
 * must stay small and Serializable). The principal name is the account id, so it does not change
 * if the email ever does. The password hash is erased after authentication.
 */
class AccountPrincipal(
    val accountId: UUID,
    val email: String,
    private var passwordHash: String?,
) : UserDetails,
    Serializable {
    override fun getUsername(): String = accountId.toString()

    override fun getPassword(): String? = passwordHash

    override fun getAuthorities(): Collection<GrantedAuthority> = listOf(SimpleGrantedAuthority("ROLE_USER"))

    fun eraseCredentials() {
        passwordHash = null
    }

    override fun toString() = "AccountPrincipal(accountId=$accountId)"

    companion object {
        private const val serialVersionUID = 1L
    }
}

/** Loads an account by email for login. */
@Service
class AccountUserDetailsService(
    private val accountRepository: AccountRepository,
) : UserDetailsService {
    override fun loadUserByUsername(email: String): UserDetails {
        val account =
            accountRepository.findByEmailIgnoreCase(email.trim())
                ?: throw UsernameNotFoundException("Bad credentials")
        return AccountPrincipal(account.id!!, account.email, account.passwordHash)
    }
}
