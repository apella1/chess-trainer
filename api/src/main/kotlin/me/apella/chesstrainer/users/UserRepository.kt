package me.apella.chesstrainer.users

import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.stereotype.Repository
import java.util.Optional
import java.util.UUID

@Repository
interface UserRepository : JpaRepository<UserEntity, UUID> {
    fun findByChesscomUsername(username: String): Optional<UserEntity>

    fun findByLichessUsername(username: String): UserEntity?
}
