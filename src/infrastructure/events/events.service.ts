import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import type { Response } from 'express';
import type Redis from 'ioredis';
import { env } from '../../config/env';
import { RedisService } from '../redis/redis.service';

const CHANNEL = 'pintara:events';

interface Client {
  id: number;
  res: Response;
}

export interface ServerEvent {
  event: 'notification' | 'invalidate';
  data: Record<string, unknown>;
}

/**
 * Temuan #51: server push (SSE) per pengguna.
 *
 * Setiap instance menyimpan koneksi miliknya sendiri. Saat BE berjalan lebih
 * dari satu proses, event diterbitkan lewat Redis pub/sub sehingga semua
 * instance ikut meneruskannya ke klien yang tersambung di sana.
 */
@Injectable()
export class EventsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(EventsService.name);
  private readonly clients = new Map<string, Map<number, Client>>();
  private subscriber: Redis | null = null;
  private subscribing = false;
  private sequence = 0;
  private retry?: NodeJS.Timeout;

  constructor(private readonly redis: RedisService) {}

  onModuleInit() {
    this.ensureSubscriber();
    // Redis bisa baru tersedia setelah boot; coba lagi berkala tanpa menahan
    // proses tetap hidup.
    this.retry = setInterval(() => this.ensureSubscriber(), 30_000);
    this.retry.unref?.();
  }

  onModuleDestroy() {
    if (this.retry) clearInterval(this.retry);
    void this.subscriber?.quit().catch(() => this.subscriber?.disconnect());
    for (const connections of this.clients.values()) {
      for (const client of connections.values()) client.res.end();
    }
    this.clients.clear();
  }

  private ensureSubscriber() {
    if (this.subscriber || this.subscribing || !this.redis.isReady) return;
    const subscriber = this.redis.createSubscriber();
    if (!subscriber) return;
    this.subscribing = true;
    subscriber.on('message', (channel, raw) => {
      if (channel !== CHANNEL) return;
      try {
        const parsed = JSON.parse(raw) as {
          userId: string;
          event: ServerEvent;
        };
        this.deliver(parsed.userId, parsed.event);
      } catch {
        /* abaikan payload rusak */
      }
    });
    const reset = () => {
      if (this.subscriber === subscriber) this.subscriber = null;
      this.subscribing = false;
    };
    subscriber.on('error', reset);
    subscriber.on('close', reset);
    subscriber.on('end', reset);

    // BUG-12: `subscribe` hanya boleh dipanggil setelah koneksi `ready`.
    // Sebelumnya perintah ditolak (offline queue mati) dan errornya ditelan,
    // sehingga `this.subscriber` terisi tetapi tidak ada yang mendengar.
    const subscribe = () => {
      subscriber
        .subscribe(CHANNEL)
        .then(() => {
          this.subscriber = subscriber;
          this.logger.log('SSE memakai Redis pub/sub');
        })
        .catch(() => {
          subscriber.disconnect();
          reset();
        })
        .finally(() => {
          this.subscribing = false;
        });
    };
    if (subscriber.status === 'ready') subscribe();
    else subscriber.once('ready', subscribe);
  }

  /** Kirim satu event ke semua tab milik pengguna tersebut. */
  emit(userId: string, event: ServerEvent) {
    if (this.redis.isReady) {
      this.ensureSubscriber();
      if (this.subscriber) {
        void this.redis.publish(CHANNEL, JSON.stringify({ userId, event }));
        return;
      }
    }
    this.deliver(userId, event);
  }

  private deliver(userId: string, event: ServerEvent) {
    const connections = this.clients.get(userId);
    if (!connections?.size) return;
    for (const client of connections.values()) {
      this.write(client.res, event);
    }
  }

  private write(res: Response, event: ServerEvent) {
    try {
      res.write(`event: ${event.event}\n`);
      res.write(`data: ${JSON.stringify(event.data)}\n\n`);
    } catch {
      /* koneksi sudah tertutup; pembersihan lewat handler close */
    }
  }

  /** Buka stream untuk satu pengguna dan kembalikan fungsi penutup. */
  open(userId: string, res: Response) {
    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const id = ++this.sequence;
    let connections = this.clients.get(userId);
    if (!connections) {
      connections = new Map();
      this.clients.set(userId, connections);
    }
    connections.set(id, { id, res });

    // Komentar pembuka supaya klien tahu stream sudah hidup.
    res.write(': connected\n\n');
    const ping = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        /* ditutup di handler close */
      }
    }, env.ssePingIntervalMs);
    ping.unref?.();

    const cleanup = () => {
      clearInterval(ping);
      const current = this.clients.get(userId);
      current?.delete(id);
      if (current && current.size === 0) this.clients.delete(userId);
    };
    res.on('close', cleanup);
    res.on('error', cleanup);
    return cleanup;
  }

  connectionCount(userId?: string) {
    if (userId) return this.clients.get(userId)?.size ?? 0;
    let total = 0;
    for (const connections of this.clients.values()) total += connections.size;
    return total;
  }
}
