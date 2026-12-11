import { randomBytes, timingSafeEqual } from "node:crypto";
import type { ChirpStackUser } from "@bytecraft/chirpstack-client";

export type Session = {
  readonly id: string;
  readonly csrfToken: string;
  /** Upstream facade; the user's JWT stays inside its closure. */
  readonly user: ChirpStackUser;
  readonly userId: string;
  readonly email: string;
  readonly createdAt: number;
  readonly absoluteExpiresAt: number;
  lastSeenAt: number;
};

export type SessionOptions = {
  idleMs: number;
  maxMs: number;
  maxSessions: number;
  now?: () => number;
};

const ID_PATTERN = /^[A-Za-z0-9_-]{43}$/; // 32 random bytes, base64url

const token = () => randomBytes(32).toString("base64url");

/**
 * Single-process session map (ADR 011). Restarting the API logs everyone
 * out by design; nothing is persisted.
 */
export class SessionStore {
  private readonly sessions = new Map<string, Session>();
  private readonly ended = new Set<(id: string) => void>();
  private readonly now: () => number;

  constructor(private readonly options: SessionOptions) {
    this.now = options.now ?? Date.now;
  }

  get size() {
    return this.sessions.size;
  }

  /** Returns undefined when the store is full of live sessions. */
  create(input: {
    user: ChirpStackUser;
    userId: string;
    email: string;
  }): Session | undefined {
    if (this.sessions.size >= this.options.maxSessions) this.sweep();
    if (this.sessions.size >= this.options.maxSessions) return undefined;
    const now = this.now();
    const session: Session = {
      ...input,
      id: token(),
      csrfToken: token(),
      createdAt: now,
      lastSeenAt: now,
      absoluteExpiresAt: now + this.options.maxMs,
    };
    this.sessions.set(session.id, session);
    return session;
  }

  /** Looks up a live session and extends its idle window. */
  get(id: string | undefined): Session | undefined {
    if (!id || !ID_PATTERN.test(id)) return undefined;
    const session = this.sessions.get(id);
    if (!session) return undefined;
    const now = this.now();
    if (this.expired(session, now)) {
      this.sessions.delete(id);
      return undefined;
    }
    session.lastSeenAt = now;
    return session;
  }

  /**
   * Whether a session is still live, without extending its idle window: a
   * long-running stream must not keep an idle session alive (ADR 064).
   */
  isLive(id: string) {
    const session = this.sessions.get(id);
    return Boolean(session && !this.expired(session, this.now()));
  }

  /** Called with the ID of every session that is destroyed or cleared. */
  onEnd(listener: (id: string) => void) {
    this.ended.add(listener);
    return () => this.ended.delete(listener);
  }

  destroy(id: string | undefined) {
    if (id && this.sessions.delete(id)) {
      for (const listener of this.ended) listener(id);
    }
  }

  idleExpiresAt(session: Session) {
    return Math.min(
      session.lastSeenAt + this.options.idleMs,
      session.absoluteExpiresAt,
    );
  }

  sweep() {
    const now = this.now();
    let removed = 0;
    for (const [id, session] of this.sessions) {
      if (this.expired(session, now)) {
        this.sessions.delete(id);
        removed += 1;
      }
    }
    return removed;
  }

  clear() {
    const ids = [...this.sessions.keys()];
    this.sessions.clear();
    for (const id of ids) for (const listener of this.ended) listener(id);
  }

  private expired(session: Session, now: number) {
    return (
      now >= session.absoluteExpiresAt ||
      now >= session.lastSeenAt + this.options.idleMs
    );
  }
}

export function csrfMatches(session: Session, supplied: unknown) {
  if (typeof supplied !== "string") return false;
  const expected = Buffer.from(session.csrfToken);
  const actual = Buffer.from(supplied);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
