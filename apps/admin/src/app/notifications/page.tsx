'use client';

import React, { useState } from 'react';
import {
  Badge,
  Button,
  Card,
  Input,
  MaterialIcon,
  Select,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  Textarea,
  useToast,
} from '@astrodev/ui';
import { formatIstDateTime } from '@astrodev/utils';
import { AdminShell } from '@/components/AdminShell';
import { useAdminAuth } from '@/components/AdminProviders';
import {
  appendLocalAuditLog,
  readAdapterJson,
  writeAdapterJson,
  type AdminBroadcastItem,
} from '@/lib/admin-api';

const BROADCASTS_KEY = 'astrodev_admin_broadcasts';

const SEED_BROADCASTS: AdminBroadcastItem[] = [
  {
    id: 'MSG-901',
    title: 'Kartik Purnima Rudrabhishek Muhurat Slots Open',
    audience: 'SEEKERS',
    channel: 'IN_APP',
    body: 'Acharya Dev Sharma will host Kashi Rudrabhishek Sankalp this Friday evening. Pre-book before 5 PM IST.',
    sentAt: new Date(Date.now() - 48 * 3600 * 1000).toISOString(),
    recipientCount: 1240,
  },
];

export default function AdminNotificationsPage() {
  const { user } = useAdminAuth();
  const toast = useToast();

  const [history, setHistory] = useState<AdminBroadcastItem[]>(() =>
    readAdapterJson(BROADCASTS_KEY, SEED_BROADCASTS),
  );
  const [title, setTitle] = useState('');
  const [audience, setAudience] = useState<AdminBroadcastItem['audience']>('ALL');
  const [channel, setChannel] = useState<AdminBroadcastItem['channel']>('IN_APP');
  const [body, setBody] = useState('');

  function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !body.trim()) {
      toast.error('Enter both broadcast title and announcement body.');
      return;
    }
    const item: AdminBroadcastItem = {
      id: `MSG-${Date.now().toString().slice(-4)}`,
      title: title.trim(),
      audience,
      channel,
      body: body.trim(),
      sentAt: new Date().toISOString(),
      recipientCount: audience === 'ASTROLOGER' ? 1 : audience === 'SEEKERS' ? 1280 : 1284,
    };
    const next = [item, ...history];
    setHistory(next);
    writeAdapterJson(BROADCASTS_KEY, next);
    appendLocalAuditLog({
      action: 'NOTIFICATION_BROADCAST_SENT',
      entityType: 'NOTIFICATION',
      entityId: item.id,
      afterJson: item,
      actor: { fullName: user?.fullName ?? 'Admin', email: user?.email },
    });
    setTitle('');
    setBody('');
    toast.success(`Announcement queued for ${item.recipientCount} recipient(s).`);
  }

  return (
    <AdminShell
      title="Notifications & Sansthan Broadcasts"
      subtitle="Dispatch Muhurat alerts, festival Pooja windows, and system maintenance notices."
    >
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        <Card elevated className="lg:col-span-2 space-y-4">
          <h2 className="font-display text-title font-bold text-on-surface">
            Compose Broadcast Alert
          </h2>
          <form onSubmit={handleSend} className="space-y-4">
            <Input
              label="Notification Title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Solar Transit & Ekadashi Sankalp..."
              required
            />

            <div className="grid grid-cols-2 gap-3">
              <Select
                label="Audience"
                value={audience}
                onChange={(e) => setAudience(e.target.value as AdminBroadcastItem['audience'])}
              >
                <option value="ALL">All Platform Users</option>
                <option value="SEEKERS">Seekers Only</option>
                <option value="ASTROLOGER">Acharya Console</option>
              </Select>
              <Select
                label="Channel"
                value={channel}
                onChange={(e) => setChannel(e.target.value as AdminBroadcastItem['channel'])}
              >
                <option value="IN_APP">In-App Inbox</option>
                <option value="PUSH">Mobile / Web Push</option>
                <option value="EMAIL">Email Digest</option>
              </Select>
            </div>

            <Textarea
              label="Message Content"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={4}
              maxLength={400}
              showCount
              required
            />

            <Button type="submit" className="w-full">
              <MaterialIcon name="send" className="text-[18px]" />
              Dispatch Announcement
            </Button>
          </form>
        </Card>

        <div className="lg:col-span-3 space-y-3">
          <h2 className="font-display text-title font-bold text-on-surface">
            Dispatch History ({history.length})
          </h2>
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Broadcast</TableHeaderCell>
                <TableHeaderCell>Audience & Channel</TableHeaderCell>
                <TableHeaderCell>Recipients</TableHeaderCell>
                <TableHeaderCell>Sent (IST)</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {history.map((item) => (
                <TableRow key={item.id}>
                  <TableCell>
                    <div className="font-semibold text-on-surface">{item.title}</div>
                    <div className="text-xs text-on-surface-variant line-clamp-2">{item.body}</div>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      <Badge tone="gold">{item.audience}</Badge>
                      <Badge tone="neutral">{item.channel}</Badge>
                    </div>
                  </TableCell>
                  <TableCell className="font-semibold">{item.recipientCount}</TableCell>
                  <TableCell className="text-xs text-on-surface-variant">
                    {formatIstDateTime(item.sentAt)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>
    </AdminShell>
  );
}
