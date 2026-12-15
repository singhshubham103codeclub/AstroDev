-- Additive Migration (Phase 2B.3): Free-trial continuation consent, end reason, and idempotent chat messages
ALTER TABLE "consultation_sessions" ADD COLUMN "paid_continuation_authorized_at" TIMESTAMP(3);
ALTER TABLE "consultation_sessions" ADD COLUMN "end_reason" TEXT;

ALTER TABLE "consultation_messages" ADD COLUMN "client_message_id" TEXT;
CREATE UNIQUE INDEX "consultation_messages_session_id_client_message_id_key" ON "consultation_messages"("session_id", "client_message_id");
