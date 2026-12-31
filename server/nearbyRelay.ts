import crypto from 'node:crypto';
import express from 'express';
import type { Request, Response } from 'express';

/**
 * Self-contained local-network Nearby Sync relay (zero cloud services).
 *
 * Scopes every group mailbox strictly by a SHA-256 `pairGroupId` and requires
 * a Bearer auth proof matching the group's shared pairing secret (verified with
 * crypto.timingSafeEqual). Safe for Windows laptops, Android phones, and tablets
 * sharing a local LifeDesk host over Wi-Fi / LAN without internet access.
 */

const PRESENCE_TTL_MS = 60 * 1000; // 60s online heartbeat window
const PACKET_TTL_MS = 24 * 60 * 60 * 1000; // 24h mailbox retention
const MAX_GROUPS = 200;
const MAX_PEERS_PER_GROUP = 20;
const MAX_PACKETS_PER_GROUP = 120;
const ID_REGEX = /^[a-zA-Z0-9_-]{6,128}$/;
const ALLOWED_TYPES = new Set(['laptop', 'desktop', 'phone', 'tablet']);

interface RelayPeerEntry {
  deviceId: string;
  deviceName: string;
  deviceType: string;
  lastSeenAt: number;
}

interface RelayQueuedPacket {
  packetId: string;
  fromDeviceId: string;
  targetDeviceId: string;
  createdAt: number;
  packet: Record<string, unknown>;
}

interface RelayGroupState {
  authHashHex: string;
  peers: Map<string, RelayPeerEntry>;
  inbox: RelayQueuedPacket[];
  updatedAt: number;
}

const globalRelay = globalThis as typeof globalThis & {
  __lifedeskNearbyGroups?: Map<string, RelayGroupState>;
};

const groups: Map<string, RelayGroupState> = (globalRelay.__lifedeskNearbyGroups ??= new Map<string, RelayGroupState>());

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function timingSafeHexEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

function pruneRelayState(): void {
  const now = Date.now();
  for (const [groupId, group] of groups.entries()) {
    for (const [peerId, peer] of group.peers.entries()) {
      if (now - peer.lastSeenAt > PRESENCE_TTL_MS * 10) {
        group.peers.delete(peerId);
      }
    }
    group.inbox = group.inbox.filter((item: RelayQueuedPacket) => now - item.createdAt <= PACKET_TTL_MS);
    if (group.peers.size === 0 && group.inbox.length === 0 && now - group.updatedAt > PACKET_TTL_MS) {
      groups.delete(groupId);
    }
  }
  while (groups.size > MAX_GROUPS) {
    const oldestKey = groups.keys().next().value;
    if (!oldestKey) break;
    groups.delete(oldestKey);
  }
}

function authenticateGroup(
  req: Request,
  res: Response,
  pairGroupId: string
): RelayGroupState | null {
  if (!ID_REGEX.test(pairGroupId)) {
    res.status(400).json({ error: 'Invalid pair group identifier.' });
    return null;
  }
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing device pairing authorization.' });
    return null;
  }
  const proof = authHeader.slice('Bearer '.length).trim();
  if (proof.length < 16 || proof.length > 256) {
    res.status(401).json({ error: 'Invalid device pairing authorization.' });
    return null;
  }

  const incomingHash = sha256Hex(proof);
  let group = groups.get(pairGroupId);
  if (!group) {
    pruneRelayState();
    group = {
      authHashHex: incomingHash,
      peers: new Map(),
      inbox: [],
      updatedAt: Date.now(),
    };
    groups.set(pairGroupId, group);
    return group;
  }

  if (!timingSafeHexEqual(group.authHashHex, incomingHash)) {
    res.status(403).json({ error: 'Device authorization does not match trusted pair group.' });
    return null;
  }
  group.updatedAt = Date.now();
  return group;
}

export const nearbyRelayRouter = express.Router();
nearbyRelayRouter.use(express.json({ limit: '4mb' }));

nearbyRelayRouter.post('/presence', (req: Request, res: Response) => {
  pruneRelayState();
  const pairGroupId = typeof req.body?.pairGroupId === 'string' ? req.body.pairGroupId.trim() : '';
  const deviceId = typeof req.body?.deviceId === 'string' ? req.body.deviceId.trim() : '';
  const deviceName =
    typeof req.body?.deviceName === 'string'
      ? req.body.deviceName.trim().slice(0, 60)
      : 'LifeDesk Device';
  const rawType = typeof req.body?.deviceType === 'string' ? req.body.deviceType : 'laptop';
  const deviceType = ALLOWED_TYPES.has(rawType) ? rawType : 'laptop';

  if (!ID_REGEX.test(deviceId)) {
    res.status(400).json({ error: 'Invalid device ID.' });
    return;
  }
  const group = authenticateGroup(req, res, pairGroupId);
  if (!group) return;

  const now = Date.now();
  if (!group.peers.has(deviceId) && group.peers.size >= MAX_PEERS_PER_GROUP) {
    res.status(429).json({ error: 'Too many paired devices in this group.' });
    return;
  }

  group.peers.set(deviceId, {
    deviceId,
    deviceName: deviceName || 'LifeDesk Device',
    deviceType,
    lastSeenAt: now,
  });

  const activePeers = Array.from(group.peers.values())
    .filter((p) => p.deviceId !== deviceId && now - p.lastSeenAt <= PRESENCE_TTL_MS)
    .map((p) => ({
      deviceId: p.deviceId,
      deviceName: p.deviceName,
      deviceType: p.deviceType,
      lastSeenAt: new Date(p.lastSeenAt).toISOString(),
    }));

  res.json({ ok: true, peers: activePeers, serverTime: new Date(now).toISOString() });
});

nearbyRelayRouter.post('/push', (req: Request, res: Response) => {
  pruneRelayState();
  const pairGroupId = typeof req.body?.pairGroupId === 'string' ? req.body.pairGroupId.trim() : '';
  const targetDeviceId =
    typeof req.body?.targetDeviceId === 'string' ? req.body.targetDeviceId.trim() : '';
  const packet = req.body?.packet;

  if (!packet || typeof packet !== 'object' || Array.isArray(packet)) {
    res.status(400).json({ error: 'Missing sync packet payload.' });
    return;
  }
  const fromDeviceId = typeof packet.fromDeviceId === 'string' ? packet.fromDeviceId.trim() : '';
  const packetId = typeof packet.packetId === 'string' ? packet.packetId.trim() : '';
  if (!ID_REGEX.test(fromDeviceId) || !ID_REGEX.test(targetDeviceId) || !ID_REGEX.test(packetId)) {
    res.status(400).json({ error: 'Invalid sync packet identifiers.' });
    return;
  }
  if (packet.kind !== 'nearby-delta' || !Array.isArray(packet.records)) {
    res.status(400).json({ error: 'Malformed sync delta packet.' });
    return;
  }

  const group = authenticateGroup(req, res, pairGroupId);
  if (!group) return;

  // Deduplicate identical packet IDs for the same recipient
  const duplicate = group.inbox.some(
    (item) => item.packetId === packetId && item.targetDeviceId === targetDeviceId
  );
  if (!duplicate) {
    group.inbox.push({
      packetId,
      fromDeviceId,
      targetDeviceId,
      createdAt: Date.now(),
      packet: packet as Record<string, unknown>,
    });
    if (group.inbox.length > MAX_PACKETS_PER_GROUP) {
      group.inbox = group.inbox.slice(-MAX_PACKETS_PER_GROUP);
    }
  }

  res.json({ ok: true, queued: !duplicate, packetId });
});

nearbyRelayRouter.post('/pull', (req: Request, res: Response) => {
  pruneRelayState();
  const pairGroupId = typeof req.body?.pairGroupId === 'string' ? req.body.pairGroupId.trim() : '';
  const deviceId = typeof req.body?.deviceId === 'string' ? req.body.deviceId.trim() : '';
  const ackIds: string[] = Array.isArray(req.body?.ackIds)
    ? req.body.ackIds.filter((id: unknown): id is string => typeof id === 'string')
    : [];

  if (!ID_REGEX.test(deviceId)) {
    res.status(400).json({ error: 'Invalid device ID.' });
    return;
  }
  const group = authenticateGroup(req, res, pairGroupId);
  if (!group) return;

  if (ackIds.length > 0) {
    const ackSet = new Set(ackIds);
    group.inbox = group.inbox.filter(
      (item) => !(item.targetDeviceId === deviceId && ackSet.has(item.packetId))
    );
  }

  const packets = group.inbox
    .filter((item) => item.targetDeviceId === deviceId && item.fromDeviceId !== deviceId)
    .map((item) => item.packet);

  res.json({ ok: true, packets });
});

nearbyRelayRouter.post('/revoke', (req: Request, res: Response) => {
  const pairGroupId = typeof req.body?.pairGroupId === 'string' ? req.body.pairGroupId.trim() : '';
  const deviceId = typeof req.body?.deviceId === 'string' ? req.body.deviceId.trim() : '';
  if (!ID_REGEX.test(deviceId)) {
    res.status(400).json({ error: 'Invalid device ID.' });
    return;
  }
  const group = authenticateGroup(req, res, pairGroupId);
  if (!group) return;

  group.peers.delete(deviceId);
  group.inbox = group.inbox.filter(
    (item) => item.fromDeviceId !== deviceId && item.targetDeviceId !== deviceId
  );
  res.json({ ok: true });
});
