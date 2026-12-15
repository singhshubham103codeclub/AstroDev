-- Additive Migration (Phase 2B.2): Persist promoCode on Payment for atomic redemption & idempotency enforcement
ALTER TABLE "payments" ADD COLUMN "promo_code" TEXT;

CREATE INDEX "payments_user_id_promo_code_status_idx" ON "payments"("user_id", "promo_code", "status");
CREATE INDEX "payments_promo_code_status_idx" ON "payments"("promo_code", "status");
