-- Additive Migration (Phase 2A.3): UserSession lineage and reuse detection
ALTER TABLE "user_sessions" ADD COLUMN "family_id" TEXT;
UPDATE "user_sessions" SET "family_id" = "id" WHERE "family_id" IS NULL;
ALTER TABLE "user_sessions" ALTER COLUMN "family_id" SET NOT NULL;

ALTER TABLE "user_sessions" ADD COLUMN "parent_session_id" TEXT;
ALTER TABLE "user_sessions" ADD COLUMN "replaced_by_session_id" TEXT;
ALTER TABLE "user_sessions" ADD COLUMN "rotated_at" TIMESTAMP(3);
ALTER TABLE "user_sessions" ADD COLUMN "revoked_reason" TEXT;
ALTER TABLE "user_sessions" ADD COLUMN "reuse_attempts" INTEGER NOT NULL DEFAULT 0;

CREATE INDEX "user_sessions_family_id_revoked_at_idx" ON "user_sessions"("family_id", "revoked_at");
