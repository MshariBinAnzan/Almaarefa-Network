import crypto from 'crypto';
import type { Response } from 'express';
import { env } from '../../config/env.js';
import {
  DEFAULT_ESCALATION_MESSAGE,
  DEFAULT_ESCALATION_MESSAGE_AR,
  isArabicText,
  LLMProviderError,
  RAGConfigurationError,
  ragEngine,
} from './rag-engine.service.js';
import { supportDb } from './support-db.service.js';
import type { SupportMessage, SupportSession } from '../../../../shared/types/index.js';

export const MAX_SUPPORT_MESSAGE_LENGTH = 4000;

export class SupportIpRateLimiter {
  private hits = new Map<string, number[]>();

  public allow(clientIp: string): { allowed: boolean; retryAfter: number } {
    if (env.nodeEnv === 'test') {
      return { allowed: true, retryAfter: 0 };
    }
    const maxRequests = Math.max(1, env.supportRateLimitRequests);
    const windowMs = Math.max(1, env.supportRateLimitWindowSeconds) * 1000;
    const key = (clientIp || 'unknown').trim() || 'unknown';
    const now = Date.now();
    const cutoff = now - windowMs;

    const bucket = (this.hits.get(key) || []).filter((ts) => ts > cutoff);
    if (bucket.length >= maxRequests) {
      this.hits.set(key, bucket);
      const retryAfter = Math.max(
        1,
        Math.ceil((windowMs - (now - bucket[0])) / 1000)
      );
      return { allowed: false, retryAfter };
    }

    bucket.push(now);
    this.hits.set(key, bucket);

    if (this.hits.size > 5000) {
      for (const [ip, timestamps] of this.hits.entries()) {
        if (
          timestamps.length === 0 ||
          timestamps[timestamps.length - 1] <= cutoff
        ) {
          this.hits.delete(ip);
        }
      }
    }

    return { allowed: true, retryAfter: 0 };
  }
}

class SupportCoordinatorService {
  public readonly rateLimiter = new SupportIpRateLimiter();

  private visitorStreams = new Map<string, Set<Response>>();
  private adminStreams = new Set<Response>();
  private inFlightAiControllers = new Map<string, AbortController>();
  private sessionLocks = new Map<string, Promise<void>>();

  public isVisitorOnline(sessionId: string): boolean {
    const set = this.visitorStreams.get(sessionId);
    return Boolean(set && set.size > 0);
  }

  public get activeVisitorCount(): number {
    let count = 0;
    for (const set of this.visitorStreams.values()) {
      if (set.size > 0) count += 1;
    }
    return count;
  }

  public get activeAdminCount(): number {
    return this.adminStreams.size;
  }

  public enrichSession(session: SupportSession): SupportSession {
    return {
      ...session,
      visitorOnline: this.isVisitorOnline(session.sessionId),
    };
  }

  private async getEnrichedSession(
    sessionId: string
  ): Promise<SupportSession | null> {
    const raw = await supportDb.getSession(sessionId);
    return raw ? this.enrichSession(raw) : null;
  }

  private async withSessionLock<T>(
    sessionId: string,
    fn: () => Promise<T>
  ): Promise<T> {
    const prev = this.sessionLocks.get(sessionId) || Promise.resolve();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const chained = prev.then(() => gate);
    this.sessionLocks.set(sessionId, chained);

    await prev;
    try {
      return await fn();
    } finally {
      release();
      if (this.sessionLocks.get(sessionId) === chained) {
        this.sessionLocks.delete(sessionId);
      }
    }
  }

  private cancelAiTask(sessionId: string): boolean {
    const controller = this.inFlightAiControllers.get(sessionId);
    if (controller) {
      this.inFlightAiControllers.delete(sessionId);
      controller.abort();
      return true;
    }
    return false;
  }

  private safeWriteSse(
    res: Response,
    eventName: string,
    payload: Record<string, unknown>
  ): boolean {
    try {
      if (res.writableEnded || res.destroyed) return false;
      res.write(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`);
      return true;
    } catch {
      return false;
    }
  }

  public sendToVisitor(
    sessionId: string,
    payload: Record<string, unknown>
  ): void {
    const set = this.visitorStreams.get(sessionId);
    if (!set || set.size === 0) return;
    const eventName = String(payload.type || 'message');
    const dead: Response[] = [];
    for (const res of set) {
      if (!this.safeWriteSse(res, eventName, payload)) {
        dead.push(res);
      }
    }
    for (const res of dead) {
      set.delete(res);
    }
    if (set.size === 0) {
      this.visitorStreams.delete(sessionId);
    }
  }

  public broadcastToAdmins(payload: Record<string, unknown>): void {
    if (this.adminStreams.size === 0) return;
    const eventName = String(payload.type || 'message');
    const dead: Response[] = [];
    for (const res of this.adminStreams) {
      if (!this.safeWriteSse(res, eventName, payload)) {
        dead.push(res);
      }
    }
    for (const res of dead) {
      this.adminStreams.delete(res);
    }
  }

  public broadcastToSessionAndAdmins(
    sessionId: string,
    payload: Record<string, unknown>
  ): void {
    this.sendToVisitor(sessionId, payload);
    this.broadcastToAdmins(payload);
  }

  public async registerVisitorStream(
    res: Response,
    session: SupportSession
  ): Promise<void> {
    let set = this.visitorStreams.get(session.sessionId);
    if (!set) {
      set = new Set();
      this.visitorStreams.set(session.sessionId, set);
    }
    set.add(res);

    const messages = await supportDb.getMessages(session.sessionId, 200);
    const enriched = this.enrichSession(session);

    this.safeWriteSse(res, 'session_init', {
      type: 'session_init',
      session: enriched,
      messages,
    });

    this.broadcastToAdmins({
      type: 'session_updated',
      session: enriched,
    });
  }

  public unregisterVisitorStream(res: Response, sessionId: string): void {
    const set = this.visitorStreams.get(sessionId);
    if (set) {
      set.delete(res);
      if (set.size === 0) {
        this.visitorStreams.delete(sessionId);
      }
    }
    if (!this.isVisitorOnline(sessionId)) {
      this.broadcastToAdmins({
        type: 'presence',
        sessionId,
        visitorOnline: false,
      });
    }
  }

  public async registerAdminStream(
    res: Response,
    agentName: string
  ): Promise<void> {
    this.adminStreams.add(res);
    const [sessions, kbStats] = await Promise.all([
      supportDb.listSessions({ limit: 200, offset: 0 }),
      supportDb.getKbStats(),
    ]);
    const enrichedSessions = sessions.map((s) => this.enrichSession(s));
    this.safeWriteSse(res, 'dashboard_init', {
      type: 'dashboard_init',
      sessions: enrichedSessions,
      kbStats,
      aiInfo: ragEngine.healthInfo(),
      agentName,
    });
  }

  public unregisterAdminStream(res: Response): void {
    this.adminStreams.delete(res);
  }

  public async processVisitorMessage(
    sessionId: string,
    content: string
  ): Promise<SupportMessage | null> {
    const message = await supportDb.addMessage(sessionId, {
      sender: 'user',
      content,
    });
    const session = await this.getEnrichedSession(sessionId);
    if (!session) return null;

    this.broadcastToSessionAndAdmins(sessionId, {
      type: 'message',
      sessionId,
      message,
      session,
    });

    if (session.state !== 'BOT_ACTIVE') {
      return message;
    }

    this.cancelAiTask(sessionId);
    const controller = new AbortController();
    this.inFlightAiControllers.set(sessionId, controller);

    const runPromise = this.runAiReply(sessionId, content, controller);
    if (env.nodeEnv === 'test') {
      // Await in test mode so assertions observe completed bot reply / escalation deterministically
      await runPromise;
    } else {
      void runPromise;
    }

    return message;
  }

  private async sendEscalationWebhook(
    session: SupportSession,
    reason: string
  ): Promise<void> {
    if (!env.escalationWebhookUrl) return;
    const visitorLabel = session.visitorName || 'Visitor';
    const emailPart = session.visitorEmail ? ` (${session.visitorEmail})` : '';
    const text = `[Almaarefa Support Escalation] ${visitorLabel}${emailPart} [#${session.sessionId.slice(0, 8)}]: ${reason}`;
    try {
      await fetch(env.escalationWebhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event: 'escalation',
          text,
          content: text,
          sessionId: session.sessionId,
          visitorName: visitorLabel,
          visitorEmail: session.visitorEmail ?? null,
          reason,
        }),
        signal: AbortSignal.timeout(5000),
      });
    } catch {
      // Non-fatal webhook failure
    }
  }

  private async runAiReply(
    sessionId: string,
    userText: string,
    controller: AbortController
  ): Promise<void> {
    const streamId = `stream-${crypto.randomBytes(6).toString('hex')}`;
    let streamedAny = false;

    this.broadcastToSessionAndAdmins(sessionId, {
      type: 'typing',
      sessionId,
      sender: 'bot',
      isTyping: true,
    });

    try {
      const stateBefore = await supportDb.getSessionState(sessionId);
      if (stateBefore !== 'BOT_ACTIVE' || controller.signal.aborted) {
        return;
      }

      const history = await supportDb.getRecentConversationHistory(sessionId, 8);

      let ragReplyText: string;
      let shouldEscalate: boolean;
      let escalationReason: string | null;
      let metadata: Record<string, unknown>;

      const onDelta = async (delta: string) => {
        if (
          this.inFlightAiControllers.get(sessionId) !== controller ||
          controller.signal.aborted
        ) {
          return;
        }
        const stateMid = await supportDb.getSessionState(sessionId);
        if (stateMid !== 'BOT_ACTIVE') return;
        streamedAny = true;
        this.sendToVisitor(sessionId, {
          type: 'message_stream',
          sessionId,
          streamId,
          delta,
        });
      };

      try {
        const ragRes = await ragEngine.generateReplyStream(
          userText,
          history,
          onDelta,
          controller.signal
        );
        ragReplyText = ragRes.reply;
        shouldEscalate = ragRes.shouldEscalate;
        escalationReason = ragRes.escalationReason;
        metadata = {
          sources: ragRes.sources,
          confidence: ragRes.confidence,
          provider: ragRes.provider,
          model: ragRes.model,
          escalated: ragRes.shouldEscalate,
        };
      } catch (err) {
        if (controller.signal.aborted) {
          if (streamedAny) {
            this.sendToVisitor(sessionId, {
              type: 'message_stream_abort',
              sessionId,
              streamId,
            });
          }
          return;
        }
        const preferArabic = isArabicText(userText);
        if (err instanceof RAGConfigurationError || err instanceof LLMProviderError) {
          ragReplyText = preferArabic
            ? 'المساعد الذكي غير متاح مؤقتاً في هذه اللحظة. قمت بإشعار مشرف الدعم الفني بالجامعة وسيساعدك قريباً.'
            : 'Our AI assistant is temporarily unavailable. I have alerted our Campus Technical Support administrator, who will assist you shortly.';
          shouldEscalate = true;
          escalationReason = `AI provider error: ${err.message}`;
          metadata = { error: err.message, escalated: true };
        } else {
          ragReplyText = preferArabic
            ? DEFAULT_ESCALATION_MESSAGE_AR
            : DEFAULT_ESCALATION_MESSAGE;
          shouldEscalate = true;
          escalationReason = 'Unexpected AI pipeline error';
          metadata = {
            error: err instanceof Error ? err.message : 'Unknown error',
            escalated: true,
          };
        }
      }

      if (controller.signal.aborted) {
        if (streamedAny) {
          this.sendToVisitor(sessionId, {
            type: 'message_stream_abort',
            sessionId,
            streamId,
          });
        }
        return;
      }

      // Critical Race-Condition Guard: per-session lock + atomic SQL transaction
      await this.withSessionLock(sessionId, async () => {
        const stateNow = await supportDb.getSessionState(sessionId);
        if (stateNow !== 'BOT_ACTIVE' || controller.signal.aborted) {
          if (streamedAny) {
            this.sendToVisitor(sessionId, {
              type: 'message_stream_abort',
              sessionId,
              streamId,
            });
          }
          return;
        }

        const botMsg = await supportDb.addBotMessageIfActive(sessionId, {
          content: ragReplyText,
          metadata,
          escalateToHuman: shouldEscalate,
          escalationReason,
        });

        if (!botMsg) {
          if (streamedAny) {
            this.sendToVisitor(sessionId, {
              type: 'message_stream_abort',
              sessionId,
              streamId,
            });
          }
          return;
        }

        const postState = await supportDb.getSessionState(sessionId);
        const expectedPostState = shouldEscalate
          ? 'WAITING_FOR_HUMAN'
          : 'BOT_ACTIVE';
        if (postState !== expectedPostState) {
          return;
        }

        const updatedSession = await this.getEnrichedSession(sessionId);
        this.broadcastToSessionAndAdmins(sessionId, {
          type: 'message',
          sessionId,
          streamId: streamedAny ? streamId : null,
          message: botMsg,
          session: updatedSession,
        });

        if (shouldEscalate && updatedSession) {
          this.broadcastToSessionAndAdmins(sessionId, {
            type: 'state_change',
            session: updatedSession,
          });
          const reasonText =
            escalationReason || 'Escalated to Campus Technical Support';
          this.broadcastToAdmins({
            type: 'escalation',
            session: updatedSession,
            reason: reasonText,
          });
          void this.sendEscalationWebhook(updatedSession, reasonText);
        }
      });
    } finally {
      if (this.inFlightAiControllers.get(sessionId) === controller) {
        this.inFlightAiControllers.delete(sessionId);
        this.broadcastToSessionAndAdmins(sessionId, {
          type: 'typing',
          sessionId,
          sender: 'bot',
          isTyping: false,
        });
      }
    }
  }

  public async escalateByVisitor(
    sessionId: string,
    reason = "Student clicked 'Talk to a human'"
  ): Promise<SupportSession | null> {
    let sysMsg: SupportMessage | null = null;
    let enriched: SupportSession | null = null;

    await this.withSessionLock(sessionId, async () => {
      this.cancelAiTask(sessionId);
      const updated = await supportDb.updateSessionState(sessionId, {
        newState: 'WAITING_FOR_HUMAN',
        escalationReason: reason,
        expectedStates: ['BOT_ACTIVE'],
      });
      if (!updated) {
        enriched = await this.getEnrichedSession(sessionId);
        return;
      }

      sysMsg = await supportDb.addMessage(sessionId, {
        sender: 'system',
        content:
          'You requested live technical support. A Campus Administrator will join shortly.',
        metadata: { event: 'visitor_escalated' },
      });
      enriched = await this.getEnrichedSession(sessionId);
    });

    if (sysMsg && enriched) {
      this.broadcastToSessionAndAdmins(sessionId, {
        type: 'message',
        sessionId,
        message: sysMsg,
        session: enriched,
      });
      this.broadcastToSessionAndAdmins(sessionId, {
        type: 'state_change',
        session: enriched,
      });
      this.broadcastToAdmins({
        type: 'escalation',
        session: enriched,
        reason,
      });
      void this.sendEscalationWebhook(enriched, reason);
    }

    return enriched;
  }

  public async takeOverSession(
    sessionId: string,
    opts: { adminId?: string | null; adminName: string }
  ): Promise<SupportSession | null> {
    const cleanAgent =
      (opts.adminName || 'Campus Technical Support').trim().slice(0, 120) ||
      'Campus Technical Support';
    let sysMsg: SupportMessage | null = null;
    let enriched: SupportSession | null = null;

    await this.withSessionLock(sessionId, async () => {
      this.cancelAiTask(sessionId);
      const existing = await supportDb.getSession(sessionId);
      if (!existing) return;

      const alreadyHuman = existing.state === 'HUMAN_ACTIVE';
      const updated = await supportDb.updateSessionState(sessionId, {
        newState: 'HUMAN_ACTIVE',
        assignedAgentId: opts.adminId ?? null,
        assignedAgent: cleanAgent,
      });
      if (!updated) return;

      if (!alreadyHuman) {
        sysMsg = await supportDb.addMessage(sessionId, {
          sender: 'system',
          content: `${cleanAgent} (Technical Support) has joined the conversation.`,
          metadata: {
            event: 'take_over',
            agentName: cleanAgent,
            agentId: opts.adminId ?? null,
          },
        });
      }
      enriched = await this.getEnrichedSession(sessionId);
    });

    if (!enriched) return null;

    this.broadcastToSessionAndAdmins(sessionId, {
      type: 'typing',
      sessionId,
      sender: 'bot',
      isTyping: false,
    });
    if (sysMsg) {
      this.broadcastToSessionAndAdmins(sessionId, {
        type: 'message',
        sessionId,
        message: sysMsg,
        session: enriched,
      });
    }
    this.broadcastToSessionAndAdmins(sessionId, {
      type: 'state_change',
      session: enriched,
    });
    return enriched;
  }

  public async releaseSessionToBot(
    sessionId: string,
    opts: { adminId?: string | null; adminName: string }
  ): Promise<SupportSession | null> {
    const cleanAgent =
      (opts.adminName || 'Campus Technical Support').trim().slice(0, 120) ||
      'Campus Technical Support';
    let sysMsg: SupportMessage | null = null;
    let enriched: SupportSession | null = null;

    await this.withSessionLock(sessionId, async () => {
      const existing = await supportDb.getSession(sessionId);
      if (!existing) return;

      const alreadyBot = existing.state === 'BOT_ACTIVE';
      const updated = await supportDb.updateSessionState(sessionId, {
        newState: 'BOT_ACTIVE',
      });
      if (!updated) return;

      if (!alreadyBot) {
        sysMsg = await supportDb.addMessage(sessionId, {
          sender: 'system',
          content: 'Conversation has been handed back to the AI Assistant.',
          metadata: {
            event: 'release_to_bot',
            agentName: cleanAgent,
            agentId: opts.adminId ?? null,
          },
        });
      }
      enriched = await this.getEnrichedSession(sessionId);
    });

    if (!enriched) return null;

    if (sysMsg) {
      this.broadcastToSessionAndAdmins(sessionId, {
        type: 'message',
        sessionId,
        message: sysMsg,
        session: enriched,
      });
    }
    this.broadcastToSessionAndAdmins(sessionId, {
      type: 'state_change',
      session: enriched,
    });
    return enriched;
  }

  public async sendAgentMessage(
    sessionId: string,
    opts: { content: string; adminId?: string | null; adminName: string }
  ): Promise<SupportMessage | null> {
    const cleanAgent =
      (opts.adminName || 'Campus Technical Support').trim().slice(0, 120) ||
      'Campus Technical Support';
    const cleanContent = (opts.content || '').trim();
    if (!cleanContent) return null;

    let stateChanged = false;
    let msg: SupportMessage | null = null;
    let enriched: SupportSession | null = null;

    await this.withSessionLock(sessionId, async () => {
      const existing = await supportDb.getSession(sessionId);
      if (!existing) return;

      if (existing.state !== 'HUMAN_ACTIVE') {
        this.cancelAiTask(sessionId);
        await supportDb.updateSessionState(sessionId, {
          newState: 'HUMAN_ACTIVE',
          assignedAgentId: opts.adminId ?? null,
          assignedAgent: cleanAgent,
        });
        stateChanged = true;
      }

      msg = await supportDb.addMessage(sessionId, {
        sender: 'agent',
        content: cleanContent,
        metadata: {
          agentName: cleanAgent,
          agentId: opts.adminId ?? null,
        },
      });
      enriched = await this.getEnrichedSession(sessionId);
    });

    if (!msg || !enriched) return null;

    if (stateChanged) {
      this.broadcastToSessionAndAdmins(sessionId, {
        type: 'state_change',
        session: enriched,
      });
    }
    this.broadcastToSessionAndAdmins(sessionId, {
      type: 'message',
      sessionId,
      message: msg,
      session: enriched,
    });
    return msg;
  }

  public broadcastAgentTyping(
    sessionId: string,
    opts: { adminName: string; isTyping: boolean }
  ): void {
    this.sendToVisitor(sessionId, {
      type: 'typing',
      sessionId,
      sender: 'agent',
      agentName: opts.adminName,
      isTyping: opts.isTyping,
    });
  }

  public broadcastSessionUpdate(session: SupportSession): void {
    const enriched = this.enrichSession(session);
    this.broadcastToSessionAndAdmins(session.sessionId, {
      type: 'state_change',
      session: enriched,
    });
  }

  public async notifyKbUpdated(): Promise<void> {
    const kbStats = await supportDb.getKbStats();
    this.broadcastToAdmins({ type: 'kb_updated', kbStats });
  }

  public notifySessionDeleted(sessionId: string): void {
    this.cancelAiTask(sessionId);
    this.sendToVisitor(sessionId, {
      type: 'session_deleted',
      sessionId,
    });
    this.broadcastToAdmins({
      type: 'session_deleted',
      sessionId,
    });
  }

  public shutdown(): void {
    for (const controller of this.inFlightAiControllers.values()) {
      controller.abort();
    }
    this.inFlightAiControllers.clear();
  }
}

export const supportCoordinator = new SupportCoordinatorService();
