import type {
  AstrologerAvailabilityRule,
  AstrologerBookingItem,
  AstrologerProfileSummary,
  AstrologerProfileUpdateRequest,
  AstrologerPayoutHistoryResponse,
  AstrologerPayoutRequest,
  AstrologerAvailabilityUpdateRequest,
} from '@astrodev/types';
import { apiRequest, apiRequestWithMeta } from '@/lib/api';

export interface PanelOverview {
  astrologer: AstrologerProfileSummary;
  canManage: boolean;
  completedSessions: number;
  liveOrUpcomingCount: number;
  availability: AstrologerAvailabilityRule[];
}

const base = '/astrologer-panel';
export function panelApi(token: string) {
  const write = (path: string, data: unknown, method = 'PATCH') =>
    apiRequest(base + path, { token, method, body: JSON.stringify(data) });
  return {
    overview: () => apiRequest<PanelOverview>(base + '/overview', { token }),
    bookings: async (page: number, statusGroup: string, format: string, search: string) => {
      const query = new URLSearchParams({ page: String(page), limit: '6', statusGroup });
      if (format !== 'ALL') query.set('format', format);
      if (search.trim()) query.set('search', search.trim());
      const { data, meta } = await apiRequestWithMeta<AstrologerBookingItem[]>(
        base + '/bookings?' + query,
        { token },
      );
      if (!meta) throw new Error('Queue pagination unavailable.');
      return { items: data, meta };
    },
    notifications: () =>
      apiRequest<{ id: string; title: string; body: string; readAt: string | null }[]>(
        '/users/me/notifications',
        { token },
      ),
    profile: (input: AstrologerProfileUpdateRequest) => write('/profile', input),
    online: (isOnline: boolean) => write('/status', { isOnline }),
    availability: (input: AstrologerAvailabilityUpdateRequest) => write('/availability', input),
    remedies: ({
      sessionId,
      remedies,
      note,
    }: {
      sessionId: string;
      remedies: string[];
      note: string;
    }) =>
      write(
        '/sessions/' + sessionId + '/remedies',
        { remedies, summaryNote: note.trim() || undefined },
        'POST',
      ),
    transition: ({ id, status }: { id: string; status: 'IN_PROGRESS' | 'COMPLETED' | 'NO_SHOW' }) =>
      write('/bookings/' + id + '/status', { status }),
    payouts: async (page: number): Promise<AstrologerPayoutHistoryResponse> => {
      const { data, meta } = await apiRequestWithMeta<
        Omit<AstrologerPayoutHistoryResponse, 'meta'>
      >(base + '/payouts?page=' + page + '&limit=5', { token });
      if (!meta || !data.summary) throw new Error('Payout history unavailable.');
      return { ...data, meta };
    },
    withdraw: (input: AstrologerPayoutRequest) => write('/payouts', input, 'POST'),
  };
}
