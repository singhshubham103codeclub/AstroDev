-- Zero represents an unrated profile in this existing non-nullable column.
BEGIN;
ALTER TABLE "astrologers" ALTER COLUMN "rating_avg" SET DEFAULT 0;

-- Preserve all legacy feedback. Only verified consultations affect a profile.
UPDATE astrologers a SET rating_avg = COALESCE((
  SELECT AVG(r.rating)
  FROM reviews r
  JOIN bookings b ON b.id = r.booking_id AND b.user_id = r.user_id
  JOIN consultation_sessions s ON s.booking_id = b.id
  WHERE b.astrologer_id = a.id AND s.astrologer_id = b.astrologer_id
    AND b.deleted_at IS NULL AND b.status = 'COMPLETED'
    AND s.status = 'COMPLETED' AND s.ended_at > s.started_at
    AND r.is_verified AND r.is_published AND r.moderation_status = 'VISIBLE'
), 0);
COMMIT;
