import crypto from 'node:crypto';
import type { Response } from 'express';

export interface SseEventPayload {
  id?: string;
  event: string;
  data: unknown;
}

interface SseClient {
  res: Response;
  citizenId: string;
  intervalId: NodeJS.Timeout;
}

const HEARTBEAT_INTERVAL_MS = 25_000;

export class SseManager {
  private clients = new Map<string, SseClient>();

  addClient(citizenId: string, res: Response): string {
    const clientId = crypto.randomUUID();

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const intervalId = setInterval(() => {
      if (!res.writableEnded) {
        res.write(': heartbeat\n\n');
      }
    }, HEARTBEAT_INTERVAL_MS);

    this.clients.set(clientId, { res, citizenId, intervalId });

    res.on('close', () => {
      this.removeClient(clientId);
    });

    this.pushEvent(clientId, {
      event: 'connected',
      data: {
        clientId,
        citizenId,
        timestamp: new Date().toISOString(),
      },
    });

    return clientId;
  }

  removeClient(clientId: string): void {
    const client = this.clients.get(clientId);
    if (!client) {
      return;
    }
    clearInterval(client.intervalId);
    this.clients.delete(clientId);
  }

  pushEvent(clientId: string, event: SseEventPayload): void {
    const client = this.clients.get(clientId);
    if (!client || client.res.writableEnded) {
      return;
    }

    const eventId = event.id ?? crypto.randomUUID();
    const payload =
      `id: ${eventId}\n` +
      `event: ${event.event}\n` +
      `data: ${JSON.stringify(event.data)}\n\n`;

    try {
      client.res.write(payload);
    } catch {
      this.removeClient(clientId);
    }
  }

  broadcast(event: SseEventPayload): void {
    for (const clientId of this.clients.keys()) {
      this.pushEvent(clientId, event);
    }
  }

  sendToUser(citizenId: string, event: SseEventPayload): void {
    for (const [clientId, client] of this.clients.entries()) {
      if (client.citizenId === citizenId) {
        this.pushEvent(clientId, event);
      }
    }
  }

  getClientCount(): number {
    return this.clients.size;
  }

  getOnlineCitizenIds(): string[] {
    const ids = new Set<string>();
    for (const client of this.clients.values()) {
      ids.add(client.citizenId);
    }
    return Array.from(ids);
  }
}

export const sseManager = new SseManager();
