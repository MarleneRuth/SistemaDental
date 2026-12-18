import { randomUUID } from 'node:crypto';
import { todayInClinicTimeZone } from '@sistema-dental/contracts';
import type { LlmMessage } from './llm/llm-provider';

/**
 * Conversaciones y presupuesto diario EN MEMORIA del proceso (V-34, prototipo). Limitación
 * aceptada para una sola instancia de la API: al reiniciar se pierden, y con varias instancias
 * cada una tendría las suyas (y su propio presupuesto). Para más de un proceso haría falta un
 * almacén compartido.
 */
export interface ChatSession {
  id: string;
  messages: LlmMessage[];
  userTurns: number;
  lastSeenAt: number;
}

export interface SessionLimits {
  ttlMs: number;
  maxSessions: number;
}

export class SessionStore {
  private readonly sessions = new Map<string, ChatSession>();

  constructor(
    private readonly limits: SessionLimits,
    private readonly now: () => number = Date.now,
  ) {}

  get size(): number {
    return this.sessions.size;
  }

  /** La conversación, o null si no existe o venció por inactividad. */
  find(id: string): ChatSession | null {
    const session = this.sessions.get(id);
    if (!session) {
      return null;
    }
    if (this.now() - session.lastSeenAt > this.limits.ttlMs) {
      this.sessions.delete(id);
      return null;
    }
    session.lastSeenAt = this.now();
    return session;
  }

  create(): ChatSession {
    this.sweep();
    if (this.sessions.size >= this.limits.maxSessions) {
      // Expulsa la menos reciente (el Map conserva el orden de inserción; se reinserta al usar).
      let oldest: ChatSession | undefined;
      for (const s of this.sessions.values()) {
        if (!oldest || s.lastSeenAt < oldest.lastSeenAt) {
          oldest = s;
        }
      }
      if (oldest) {
        this.sessions.delete(oldest.id);
      }
    }
    const session: ChatSession = {
      id: randomUUID(),
      messages: [],
      userTurns: 0,
      lastSeenAt: this.now(),
    };
    this.sessions.set(session.id, session);
    return session;
  }

  private sweep(): void {
    const t = this.now();
    for (const [id, s] of this.sessions) {
      if (t - s.lastSeenAt > this.limits.ttlMs) {
        this.sessions.delete(id);
      }
    }
  }
}

/** Tokens (entrada + salida) gastados por día de La Paz; al agotarse, responde el chat por reglas. */
export class DailyTokenBudget {
  private day = '';
  private used = 0;

  constructor(
    private readonly limit: number,
    private readonly now: () => number = Date.now,
  ) {}

  private roll(): void {
    const today = todayInClinicTimeZone(new Date(this.now()));
    if (today !== this.day) {
      this.day = today;
      this.used = 0;
    }
  }

  exhausted(): boolean {
    this.roll();
    return this.used >= this.limit;
  }

  add(tokens: number): void {
    this.roll();
    this.used += Math.max(0, tokens);
  }

  get spent(): number {
    this.roll();
    return this.used;
  }
}
