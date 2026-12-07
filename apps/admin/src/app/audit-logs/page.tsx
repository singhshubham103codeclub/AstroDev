'use client';

import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Badge,
  Button,
  EmptyState,
  Input,
  MaterialIcon,
  Modal,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@astrodev/ui';
import { formatIstDateTime } from '@astrodev/utils';
import { AdminShell } from '@/components/AdminShell';
import { useAdminAuth } from '@/components/AdminProviders';
import {
  adminRequest,
  readAdapterJson,
  SEED_AUDIT_LOGS,
  type AdminAnalyticsResponse,
  type AdminAuditLogItem,
} from '@/lib/admin-api';

export default function AdminAuditLogsPage() {
  const { token, isLiveBackend } = useAdminAuth();
  const [search, setSearch] = useState('');
  const [selectedLog, setSelectedLog] = useState<AdminAuditLogItem | null>(null);

  const logsQuery = useQuery({
    queryKey: ['admin-audit-logs', token, isLiveBackend],
    queryFn: async () => {
      if (!isLiveBackend || !token) return SEED_AUDIT_LOGS;
      try {
        const res = await adminRequest<AdminAnalyticsResponse>('/admin/analytics', token);
        return res.recentLogs;
      } catch {
        return SEED_AUDIT_LOGS;
      }
    },
  });

  const combinedLogs = useMemo(() => {
    const localLogs = readAdapterJson<AdminAuditLogItem[]>('astrodev_admin_local_logs', []);
    const serverLogs = logsQuery.data ?? SEED_AUDIT_LOGS;
    return [...localLogs, ...serverLogs];
  }, [logsQuery.data]);

  const filtered = useMemo(() => {
    if (!search.trim()) return combinedLogs;
    const q = search.trim().toLowerCase();
    return combinedLogs.filter((l) =>
      `${l.action} ${l.entityType} ${l.entityId} ${l.actor?.fullName ?? ''}`
        .toLowerCase()
        .includes(q),
    );
  }, [combinedLogs, search]);

  return (
    <AdminShell
      title="Immutable Admin Audit Logs"
      subtitle="Cryptographically ordered trail of refunds, service changes, wallet adjustments, and moderation actions."
    >
      <div className="flex justify-end">
        <div className="relative w-full sm:w-80">
          <MaterialIcon
            name="search"
            className="text-[18px] text-outline absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
          />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search action, entity, actor..."
            className="pl-10"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon="history"
          title="No audit events match filter"
          description="Clear search input to see all recorded governance actions."
        />
      ) : (
        <Table>
          <TableHead>
            <TableRow>
              <TableHeaderCell>Action</TableHeaderCell>
              <TableHeaderCell>Entity & ID</TableHeaderCell>
              <TableHeaderCell>Actor</TableHeaderCell>
              <TableHeaderCell>IP Address</TableHeaderCell>
              <TableHeaderCell>Timestamp (IST)</TableHeaderCell>
              <TableHeaderCell className="text-right">JSON Diff</TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {filtered.map((log) => (
              <TableRow key={log.id}>
                <TableCell>
                  <Badge tone={log.action.includes('REFUND') || log.action.includes('SUSPEND') ? 'saffron' : 'gold'}>
                    {log.action}
                  </Badge>
                </TableCell>
                <TableCell className="font-mono text-xs">
                  {log.entityType} • {log.entityId}
                </TableCell>
                <TableCell>{log.actor?.fullName ?? 'Admin'}</TableCell>
                <TableCell className="font-mono text-xs text-on-surface-variant">
                  {log.ipAddress ?? 'local-session'}
                </TableCell>
                <TableCell className="text-xs text-on-surface-variant">
                  {formatIstDateTime(log.createdAt)}
                </TableCell>
                <TableCell className="text-right">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setSelectedLog(log)}
                  >
                    Inspect
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      <Modal
        open={Boolean(selectedLog)}
        onClose={() => setSelectedLog(null)}
        size="lg"
        title={selectedLog ? `Audit Snapshot — ${selectedLog.action}` : 'Audit Diff'}
      >
        {selectedLog ? (
          <div className="space-y-4 text-xs">
            {selectedLog.beforeJson ? (
              <div>
                <div className="text-on-surface-variant font-semibold mb-1">Before Snapshot</div>
                <pre className="p-3 rounded-lg bg-surface-container-lowest border border-outline-variant overflow-x-auto">
                  {JSON.stringify(selectedLog.beforeJson, null, 2)}
                </pre>
              </div>
            ) : null}
            {selectedLog.afterJson ? (
              <div>
                <div className="text-on-surface-variant font-semibold mb-1">After Snapshot</div>
                <pre className="p-3 rounded-lg bg-surface-container-lowest border border-outline-variant overflow-x-auto text-tertiary">
                  {JSON.stringify(selectedLog.afterJson, null, 2)}
                </pre>
              </div>
            ) : (
              <div className="text-on-surface-variant">No JSON payload recorded on this entry.</div>
            )}
          </div>
        ) : null}
      </Modal>
    </AdminShell>
  );
}
