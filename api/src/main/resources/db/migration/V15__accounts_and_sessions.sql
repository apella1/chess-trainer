-- V15: accounts, followed players, login sessions, and account-owned training (ADR 0017).
--
-- Additive only: new tables, and nullable account_id columns on the training tables. No existing
-- row is changed here. The first account registered claims the existing data in application code
-- (AuthService), inside one transaction, with WHERE-scoped updates.

-- A person who signs in. users stays "a chess.com player", shared by every account linking it.
CREATE TABLE accounts (
    id                  UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    email               TEXT        NOT NULL,
    password_hash       TEXT        NOT NULL,
    display_name        TEXT        NOT NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    password_changed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX idx_accounts_email ON accounts (lower(email));

-- Which players an account sees: its own (self) and the opponents it studies (following).
CREATE TABLE account_players (
    account_id UUID        NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    user_id    UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    relation   TEXT        NOT NULL CHECK (relation IN ('self', 'following')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (account_id, user_id)
);
CREATE INDEX idx_account_players_user ON account_players (user_id);
-- A chess.com player is "self" for at most one account, and each account has at most one self.
CREATE UNIQUE INDEX idx_account_players_one_owner ON account_players (user_id) WHERE relation = 'self';
CREATE UNIQUE INDEX idx_account_players_one_self ON account_players (account_id) WHERE relation = 'self';

-- Training belongs to the account. user_id keeps its meaning for existing rows; new rows set it
-- to the account's self player so (puzzle_id, user_id) stays unique per account.
ALTER TABLE puzzle_attempts   ADD COLUMN account_id UUID REFERENCES accounts(id) ON DELETE CASCADE;
ALTER TABLE review_schedule   ADD COLUMN account_id UUID REFERENCES accounts(id) ON DELETE CASCADE;
ALTER TABLE practice_sessions ADD COLUMN account_id UUID REFERENCES accounts(id) ON DELETE CASCADE;
CREATE INDEX idx_attempts_account ON puzzle_attempts (account_id, attempted_at DESC);
CREATE INDEX idx_review_schedule_account_due ON review_schedule (account_id, due_at);
CREATE UNIQUE INDEX idx_review_schedule_puzzle_account ON review_schedule (puzzle_id, account_id)
    WHERE account_id IS NOT NULL;
CREATE INDEX idx_sessions_account ON practice_sessions (account_id, started_at DESC);

-- Login sessions (Spring Session JDBC). Copied from spring-session-jdbc 4.1.1
-- org/springframework/session/jdbc/schema-postgresql.sql; Flyway owns all DDL (AGENTS rule 3).
CREATE TABLE SPRING_SESSION (
    PRIMARY_ID CHAR(36) NOT NULL,
    SESSION_ID CHAR(36) NOT NULL,
    CREATION_TIME BIGINT NOT NULL,
    LAST_ACCESS_TIME BIGINT NOT NULL,
    MAX_INACTIVE_INTERVAL INT NOT NULL,
    EXPIRY_TIME BIGINT NOT NULL,
    PRINCIPAL_NAME VARCHAR(100),
    CONSTRAINT SPRING_SESSION_PK PRIMARY KEY (PRIMARY_ID)
);
CREATE UNIQUE INDEX SPRING_SESSION_IX1 ON SPRING_SESSION (SESSION_ID);
CREATE INDEX SPRING_SESSION_IX2 ON SPRING_SESSION (EXPIRY_TIME);
CREATE INDEX SPRING_SESSION_IX3 ON SPRING_SESSION (PRINCIPAL_NAME);

CREATE TABLE SPRING_SESSION_ATTRIBUTES (
    SESSION_PRIMARY_ID CHAR(36) NOT NULL,
    ATTRIBUTE_NAME VARCHAR(200) NOT NULL,
    ATTRIBUTE_BYTES BYTEA NOT NULL,
    CONSTRAINT SPRING_SESSION_ATTRIBUTES_PK PRIMARY KEY (SESSION_PRIMARY_ID, ATTRIBUTE_NAME),
    CONSTRAINT SPRING_SESSION_ATTRIBUTES_FK FOREIGN KEY (SESSION_PRIMARY_ID) REFERENCES SPRING_SESSION(PRIMARY_ID) ON DELETE CASCADE
);
