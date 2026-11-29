# ADR 0011: JSONB for List Columns Mapped by Hibernate

## Status
Accepted (2026-11-29, retroactive: records migrations V8 and V11).

## Context
V6 created `puzzles.solution_uci` and `puzzles.themes` as Postgres `text[]`. The API maps puzzles
with JPA and `ddl-auto: validate`. Mapping `text[]` to Kotlin `List<String>` caused type-validation
mismatches, while Hibernate maps `jsonb` cleanly with `@JdbcTypeCode(SqlTypes.JSON)`.

## Decision
- List-valued columns that the API reads or writes through JPA entities are **`jsonb` arrays**:
  `puzzles.solution_uci`, `puzzles.themes`, `puzzle_attempts.moves_tried`,
  `practice_sessions.focus_types`.
- V8 converted the existing puzzle columns without losing data (`USING to_json(...)`).
- Columns that only the worker and native SQL touch may stay `text[]`. Today that is
  `mistakes.tags`, which no JPA entity maps.

## Rationale
- No custom Hibernate types and no extra dependency.
- JSONB supports the queries we need (for example `jsonb_array_elements_text(themes)` for the
  theme list), and psycopg handles both types.

## Consequences
- The schema mixes two list representations. New list columns default to `jsonb`. Use `text[]`
  only when no JPA entity will ever map the column, and say so in the migration comment.
- Converting `mistakes.tags` later is possible with the same lossless `USING` cast, if an entity
  ever needs it.
