/**
 * Strips private administrator moderation metadata (`isFlagged`, `moderatorNote`)
 * from ConsultationSession payloads before returning to non-admin callers or
 * emitting over Socket.IO rooms.
 */
export function stripSessionModerationFields<T>(
  session: T,
): T extends Record<string, unknown> ? Omit<T, 'isFlagged' | 'moderatorNote'> : T {
  if (!session || typeof session !== 'object' || Array.isArray(session)) {
    return session as T extends Record<string, unknown>
      ? Omit<T, 'isFlagged' | 'moderatorNote'>
      : T;
  }
  const {
    isFlagged: _isFlagged,
    moderatorNote: _moderatorNote,
    ...safe
  } = session as Record<string, unknown>;
  return safe as T extends Record<string, unknown>
    ? Omit<T, 'isFlagged' | 'moderatorNote'>
    : T;
}

/**
 * Strips private moderation metadata from a nested `session` property on a booking payload.
 */
export function stripBookingSessionModerationFields<T extends { session?: unknown } | null>(
  booking: T,
): T {
  if (!booking || typeof booking !== 'object' || !booking.session) {
    return booking;
  }
  return {
    ...booking,
    session: stripSessionModerationFields(booking.session),
  };
}
