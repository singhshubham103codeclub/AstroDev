export const ASTROLOGER_TIMEZONE = 'Asia/Kolkata';
const IST_OFFSET_MS = 330 * 60_000;

export function getIstDateString(now: Date = new Date()): string {
  const shifted = new Date(now.getTime() + IST_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(shifted.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addDaysToIsoDate(dateStr: string, offsetDays: number): string {
  const [yStr, mStr, dStr] = dateStr.split('-');
  const d = new Date(Date.UTC(Number(yStr), Number(mStr) - 1, Number(dStr) + offsetDays));
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatIstDateLabel(dateStr: string): string {
  const anchor = new Date(`${dateStr}T12:00:00+05:30`);
  return anchor.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: ASTROLOGER_TIMEZONE,
  });
}

export function buildIstDayStrip(
  now: Date = new Date(),
  days = 7,
): Array<{ iso: string; label: string }> {
  const todayIst = getIstDateString(now);
  return Array.from({ length: days }, (_, i) => {
    const iso = addDaysToIsoDate(todayIst, i);
    const label = i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : formatIstDateLabel(iso);
    return { iso, label };
  });
}

export function formatSlotTimeLocal(slotStartIso: string, locale?: string): string {
  const date = new Date(slotStartIso);
  if (Number.isNaN(date.getTime())) return slotStartIso;
  return new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}
