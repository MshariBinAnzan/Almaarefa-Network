import crypto from 'crypto';
import { db } from '../../config/db.js';
import type {
  SupportKbDocument,
  SupportKbStats,
  SupportMessage,
  SupportMessageSender,
  SupportSession,
  SupportSessionState,
  UserRole,
} from '../../../../shared/types/index.js';

export interface StoredKbChunk {
  chunkId: number;
  documentId: string;
  documentTitle: string;
  chunkIndex: number;
  content: string;
  embedding: Float32Array | null;
  embeddingDim: number;
  embeddingModel: string;
}

const VALID_SENDERS = new Set<SupportMessageSender>([
  'user',
  'bot',
  'agent',
  'system',
]);

function toIso(value: Date | string | null | undefined): string {
  if (!value) return new Date().toISOString();
  return new Date(value).toISOString();
}

function parseJsonObject(raw: unknown): Record<string, unknown> {
  if (!raw) return {};
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }
  return {};
}

function parseEmbeddingArray(raw: unknown): Float32Array | null {
  if (!raw) return null;
  let arr: unknown = raw;
  if (typeof raw === 'string') {
    try {
      arr = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!Array.isArray(arr) || arr.length === 0) return null;
  const floats = new Float32Array(arr.length);
  for (let i = 0; i < arr.length; i += 1) {
    floats[i] = Number(arr[i]) || 0;
  }
  return floats;
}

export function hashVisitorToken(token: string): string {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

export function normalizeVector(vec: number[] | Float32Array): Float32Array {
  const arr =
    vec instanceof Float32Array ? new Float32Array(vec) : Float32Array.from(vec);
  if (arr.length === 0) {
    throw new Error('Embedding vector cannot be empty.');
  }
  let sumSq = 0;
  for (let i = 0; i < arr.length; i += 1) {
    sumSq += arr[i] * arr[i];
  }
  const norm = Math.sqrt(sumSq);
  if (norm > 0) {
    for (let i = 0; i < arr.length; i += 1) {
      arr[i] /= norm;
    }
  }
  return arr;
}

interface RawSessionRow {
  session_id: string;
  user_id: string | null;
  student_username?: string | null;
  student_role?: UserRole | null;
  student_avatar_url?: string | null;
  state: SupportSessionState;
  visitor_name: string;
  visitor_email: string | null;
  visitor_token_hash?: string | null;
  origin: string | null;
  client_ip: string | null;
  assigned_agent_id: string | null;
  assigned_agent: string | null;
  escalation_reason: string | null;
  message_count?: string | number | null;
  last_message_preview?: string | null;
  last_message_sender?: SupportMessageSender | null;
  created_at: Date | string;
  updated_at: Date | string;
  last_message_at: Date | string;
}

interface RawMessageRow {
  message_id: string | number;
  session_id: string;
  sender: SupportMessageSender;
  content: string;
  metadata: unknown;
  created_at: Date | string;
}

function mapSessionRow(row: RawSessionRow, visitorOnline = false): SupportSession {
  return {
    sessionId: row.session_id,
    userId: row.user_id ?? null,
    studentUsername: row.student_username ?? null,
    studentRole: row.student_role ?? null,
    studentAvatarUrl: row.student_avatar_url ?? null,
    state: row.state,
    visitorName: row.visitor_name || 'Visitor',
    visitorEmail: row.visitor_email ?? null,
    origin: row.origin ?? null,
    clientIp: row.client_ip ?? null,
    assignedAgentId: row.assigned_agent_id ?? null,
    assignedAgent: row.assigned_agent ?? null,
    escalationReason: row.escalation_reason ?? null,
    messageCount:
      row.message_count !== undefined && row.message_count !== null
        ? Number(row.message_count)
        : undefined,
    lastMessagePreview: row.last_message_preview ?? null,
    lastMessageSender: row.last_message_sender ?? null,
    visitorOnline,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
    lastMessageAt: toIso(row.last_message_at),
  };
}

function mapMessageRow(row: RawMessageRow): SupportMessage {
  return {
    messageId: Number(row.message_id),
    sessionId: row.session_id,
    sender: row.sender,
    content: row.content,
    metadata: parseJsonObject(row.metadata),
    createdAt: toIso(row.created_at),
  };
}

const SESSION_SELECT_SQL = `
  SELECT
    s.session_id,
    s.user_id,
    p.username AS student_username,
    u.role AS student_role,
    p.avatar_url AS student_avatar_url,
    s.state,
    s.visitor_name,
    s.visitor_email,
    s.origin,
    s.client_ip,
    s.assigned_agent_id,
    s.assigned_agent,
    s.escalation_reason,
    s.created_at,
    s.updated_at,
    s.last_message_at,
    (
      SELECT COUNT(*)::int
      FROM support_messages m
      WHERE m.session_id = s.session_id
    ) AS message_count,
    (
      SELECT m.content
      FROM support_messages m
      WHERE m.session_id = s.session_id
      ORDER BY m.message_id DESC
      LIMIT 1
    ) AS last_message_preview,
    (
      SELECT m.sender
      FROM support_messages m
      WHERE m.session_id = s.session_id
      ORDER BY m.message_id DESC
      LIMIT 1
    ) AS last_message_sender
  FROM support_sessions s
  LEFT JOIN users u ON u.user_id = s.user_id
  LEFT JOIN profiles p ON p.user_id = s.user_id
`;

class SupportDbService {
  private chunkCache: StoredKbChunk[] | null = null;

  public invalidateCache(): void {
    this.chunkCache = null;
  }

  public async getSession(sessionId: string): Promise<SupportSession | null> {
    const res = await db.runAsSystem(() =>
      db.query<RawSessionRow>(
        `${SESSION_SELECT_SQL} WHERE s.session_id = $1`,
        [sessionId]
      )
    );
    if (res.rowCount === 0) return null;
    return mapSessionRow(res.rows[0]);
  }

  public async verifySessionAccess(
    sessionId: string,
    opts: {
      visitorToken?: string | null;
      userId?: string | null;
      isAdmin?: boolean;
    }
  ): Promise<boolean> {
    if (opts.isAdmin) return true;
    const res = await db.runAsSystem(() =>
      db.query<{
        user_id: string | null;
        visitor_token_hash: string | null;
      }>(
        `SELECT user_id, visitor_token_hash
         FROM support_sessions
         WHERE session_id = $1`,
        [sessionId]
      )
    );
    if (res.rowCount === 0) {
      return true;
    }
    const row = res.rows[0];
    if (row.user_id) {
      if (opts.userId && row.user_id === opts.userId) {
        return true;
      }
      if (!row.visitor_token_hash) {
        return false;
      }
    }
    if (!row.visitor_token_hash) {
      return false;
    }
    if (!opts.visitorToken) {
      return false;
    }
    const providedHash = Buffer.from(hashVisitorToken(opts.visitorToken), 'utf8');
    const storedHash = Buffer.from(row.visitor_token_hash, 'utf8');
    if (providedHash.length !== storedHash.length) {
      return false;
    }
    return crypto.timingSafeEqual(providedHash, storedHash);
  }

  public async getOrCreateSession(opts: {
    sessionId?: string | null;
    userId?: string | null;
    visitorName?: string | null;
    visitorEmail?: string | null;
    origin?: string | null;
    clientIp?: string | null;
    visitorToken?: string | null;
  }): Promise<SupportSession> {
    const sid = (opts.sessionId || '').trim().slice(0, 120) || crypto.randomUUID();
    const cleanName =
      (opts.visitorName || 'Visitor').trim().slice(0, 120) || 'Visitor';
    const cleanEmail = opts.visitorEmail
      ? opts.visitorEmail.trim().slice(0, 255)
      : null;
    const tokenHash = opts.visitorToken
      ? hashVisitorToken(opts.visitorToken)
      : null;

    await db.runAsSystem(() =>
      db.withTransaction(async (tx) => {
        const existing = await tx.query<{
          session_id: string;
          user_id: string | null;
          visitor_name: string;
          visitor_email: string | null;
          visitor_token_hash: string | null;
          origin: string | null;
          client_ip: string | null;
        }>(
          `SELECT session_id, user_id, visitor_name, visitor_email, visitor_token_hash, origin, client_ip
           FROM support_sessions
           WHERE session_id = $1`,
          [sid]
        );

        if (existing.rowCount > 0) {
          const cur = existing.rows[0];
          const nextUserId = cur.user_id || opts.userId || null;
          const nextName =
            opts.userId && cleanName !== 'Visitor'
              ? cleanName
              : cur.visitor_name || cleanName;
          const nextEmail = cur.visitor_email || cleanEmail;
          const nextOrigin = cur.origin || opts.origin || null;
          const nextIp = cur.client_ip || opts.clientIp || null;
          const nextTokenHash = cur.visitor_token_hash || tokenHash;

          if (
            nextUserId !== cur.user_id ||
            nextName !== cur.visitor_name ||
            nextEmail !== cur.visitor_email ||
            nextOrigin !== cur.origin ||
            nextIp !== cur.client_ip ||
            nextTokenHash !== cur.visitor_token_hash
          ) {
            await tx.query(
              `UPDATE support_sessions
               SET user_id = $2,
                   visitor_name = $3,
                   visitor_email = $4,
                   origin = $5,
                   client_ip = $6,
                   visitor_token_hash = $7,
                   updated_at = CURRENT_TIMESTAMP
               WHERE session_id = $1`,
              [
                sid,
                nextUserId,
                nextName,
                nextEmail,
                nextOrigin,
                nextIp,
                nextTokenHash,
              ]
            );
          }
          return;
        }

        await tx.query(
          `INSERT INTO support_sessions (
             session_id, user_id, state, visitor_name, visitor_email,
             visitor_token_hash, origin, client_ip
           ) VALUES ($1, $2, 'BOT_ACTIVE', $3, $4, $5, $6, $7)`,
          [
            sid,
            opts.userId ?? null,
            cleanName,
            cleanEmail,
            tokenHash,
            opts.origin ?? null,
            opts.clientIp ?? null,
          ]
        );
      })
    );

    const session = await this.getSession(sid);
    if (!session) {
      throw new Error('Failed to create or load support session.');
    }
    return session;
  }

  public async updateVisitorEmail(
    sessionId: string,
    email: string
  ): Promise<SupportSession | null> {
    const cleanEmail = (email || '').trim().slice(0, 255);
    if (!cleanEmail) return null;
    const res = await db.runAsSystem(() =>
      db.query(
        `UPDATE support_sessions
         SET visitor_email = $2,
             updated_at = CURRENT_TIMESTAMP
         WHERE session_id = $1`,
        [sessionId, cleanEmail]
      )
    );
    if (res.rowCount === 0) return null;
    return this.getSession(sessionId);
  }

  public async getSessionState(
    sessionId: string
  ): Promise<SupportSessionState | null> {
    const res = await db.runAsSystem(() =>
      db.query<{ state: SupportSessionState }>(
        `SELECT state FROM support_sessions WHERE session_id = $1`,
        [sessionId]
      )
    );
    if (res.rowCount === 0) return null;
    return res.rows[0].state;
  }

  public async updateSessionState(
    sessionId: string,
    opts: {
      newState: SupportSessionState;
      assignedAgentId?: string | null;
      assignedAgent?: string | null;
      escalationReason?: string | null;
      expectedStates?: SupportSessionState[];
    }
  ): Promise<SupportSession | null> {
    const updatedId = await db.runAsSystem(() =>
      db.withTransaction(async (tx) => {
        const curRes = await tx.query<{
          session_id: string;
          state: SupportSessionState;
          assigned_agent_id: string | null;
          assigned_agent: string | null;
          escalation_reason: string | null;
        }>(
          `SELECT session_id, state, assigned_agent_id, assigned_agent, escalation_reason
           FROM support_sessions
           WHERE session_id = $1
           FOR UPDATE`,
          [sessionId]
        );
        if (curRes.rowCount === 0) return null;
        const current = curRes.rows[0];

        if (
          opts.expectedStates &&
          !opts.expectedStates.includes(current.state)
        ) {
          return null;
        }

        let nextAgentId: string | null = null;
        let nextAgent: string | null = null;
        let nextReason: string | null = null;

        if (opts.newState === 'BOT_ACTIVE') {
          nextAgentId = null;
          nextAgent = null;
          nextReason = null;
        } else if (opts.newState === 'HUMAN_ACTIVE') {
          nextAgentId =
            opts.assignedAgentId !== undefined
              ? opts.assignedAgentId
              : current.assigned_agent_id;
          nextAgent =
            opts.assignedAgent ||
            current.assigned_agent ||
            'Campus Technical Support';
          nextReason =
            opts.escalationReason !== undefined
              ? opts.escalationReason
              : current.escalation_reason;
        } else {
          nextAgentId = null;
          nextAgent = null;
          nextReason =
            opts.escalationReason ||
            current.escalation_reason ||
            'Escalated to human technical support';
        }

        await tx.query(
          `UPDATE support_sessions
           SET state = $2,
               assigned_agent_id = $3,
               assigned_agent = $4,
               escalation_reason = $5,
               updated_at = CURRENT_TIMESTAMP
           WHERE session_id = $1`,
          [sessionId, opts.newState, nextAgentId, nextAgent, nextReason]
        );
        return sessionId;
      })
    );

    if (!updatedId) return null;
    return this.getSession(updatedId);
  }

  public async listSessions(opts?: {
    state?: SupportSessionState | null;
    search?: string | null;
    limit?: number;
    offset?: number;
  }): Promise<SupportSession[]> {
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (opts?.state) {
      params.push(opts.state);
      conditions.push(`s.state = $${params.length}`);
    }

    const q = (opts?.search || '').trim();
    if (q) {
      params.push(`%${q}%`);
      const idx = params.length;
      conditions.push(`(
        s.visitor_name ILIKE $${idx}
        OR COALESCE(s.visitor_email, '') ILIKE $${idx}
        OR s.session_id ILIKE $${idx}
        OR COALESCE(p.username, '') ILIKE $${idx}
        OR EXISTS (
          SELECT 1 FROM support_messages m2
          WHERE m2.session_id = s.session_id AND m2.content ILIKE $${idx}
        )
      )`);
    }

    const limit = Math.max(1, Math.min(opts?.limit ?? 100, 500));
    const offset = Math.max(0, opts?.offset ?? 0);
    params.push(limit, offset);
    const limitIdx = params.length - 1;
    const offsetIdx = params.length;

    const whereSql =
      conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const res = await db.runAsSystem(() =>
      db.query<RawSessionRow>(
        `${SESSION_SELECT_SQL}
         ${whereSql}
         ORDER BY
           CASE s.state
             WHEN 'WAITING_FOR_HUMAN' THEN 0
             WHEN 'HUMAN_ACTIVE' THEN 1
             ELSE 2
           END ASC,
           s.last_message_at DESC
         LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
        params
      )
    );

    return res.rows.map((row) => mapSessionRow(row));
  }

  public async deleteSession(sessionId: string): Promise<boolean> {
    const res = await db.runAsSystem(() =>
      db.query(`DELETE FROM support_sessions WHERE session_id = $1`, [
        sessionId,
      ])
    );
    return res.rowCount > 0;
  }

  public async addMessage(
    sessionId: string,
    opts: {
      sender: SupportMessageSender;
      content: string;
      metadata?: Record<string, unknown>;
    }
  ): Promise<SupportMessage> {
    if (!VALID_SENDERS.has(opts.sender)) {
      throw new Error(`Invalid sender '${opts.sender}'`);
    }
    const metaJson = JSON.stringify(opts.metadata || {});
    const row = await db.runAsSystem(() =>
      db.withTransaction(async (tx) => {
        const inserted = await tx.query<RawMessageRow>(
          `INSERT INTO support_messages (session_id, sender, content, metadata)
           VALUES ($1, $2, $3, $4::jsonb)
           RETURNING message_id, session_id, sender, content, metadata, created_at`,
          [sessionId, opts.sender, opts.content, metaJson]
        );
        await tx.query(
          `UPDATE support_sessions
           SET updated_at = CURRENT_TIMESTAMP,
               last_message_at = CURRENT_TIMESTAMP
           WHERE session_id = $1`,
          [sessionId]
        );
        return inserted.rows[0];
      })
    );
    return mapMessageRow(row);
  }

  public async addBotMessageIfActive(
    sessionId: string,
    opts: {
      content: string;
      metadata?: Record<string, unknown>;
      escalateToHuman?: boolean;
      escalationReason?: string | null;
    }
  ): Promise<SupportMessage | null> {
    const metaJson = JSON.stringify(opts.metadata || {});
    const row = await db.runAsSystem(() =>
      db.withTransaction(async (tx) => {
        const sessionRes = await tx.query<{ state: SupportSessionState }>(
          `SELECT state
           FROM support_sessions
           WHERE session_id = $1
           FOR UPDATE`,
          [sessionId]
        );
        if (
          sessionRes.rowCount === 0 ||
          sessionRes.rows[0].state !== 'BOT_ACTIVE'
        ) {
          return null;
        }

        const inserted = await tx.query<RawMessageRow>(
          `INSERT INTO support_messages (session_id, sender, content, metadata)
           VALUES ($1, 'bot', $2, $3::jsonb)
           RETURNING message_id, session_id, sender, content, metadata, created_at`,
          [sessionId, opts.content, metaJson]
        );

        if (opts.escalateToHuman) {
          await tx.query(
            `UPDATE support_sessions
             SET state = 'WAITING_FOR_HUMAN',
                 escalation_reason = $2,
                 updated_at = CURRENT_TIMESTAMP,
                 last_message_at = CURRENT_TIMESTAMP
             WHERE session_id = $1`,
            [
              sessionId,
              opts.escalationReason ||
                'AI escalated conversation to Campus Technical Support',
            ]
          );
        } else {
          await tx.query(
            `UPDATE support_sessions
             SET updated_at = CURRENT_TIMESTAMP,
                 last_message_at = CURRENT_TIMESTAMP
             WHERE session_id = $1`,
            [sessionId]
          );
        }

        return inserted.rows[0];
      })
    );

    return row ? mapMessageRow(row) : null;
  }

  public async getMessages(
    sessionId: string,
    limit = 200
  ): Promise<SupportMessage[]> {
    const safeLimit = Math.max(1, Math.min(limit, 1000));
    const res = await db.runAsSystem(() =>
      db.query<RawMessageRow>(
        `SELECT * FROM (
           SELECT message_id, session_id, sender, content, metadata, created_at
           FROM support_messages
           WHERE session_id = $1
           ORDER BY message_id DESC
           LIMIT $2
         ) sub
         ORDER BY message_id ASC`,
        [sessionId, safeLimit]
      )
    );
    return res.rows.map(mapMessageRow);
  }

  public async getRecentConversationHistory(
    sessionId: string,
    limit = 8
  ): Promise<Array<{ role: 'user' | 'assistant'; content: string }>> {
    const safeLimit = Math.max(1, Math.min(limit, 50));
    const res = await db.runAsSystem(() =>
      db.query<{ sender: SupportMessageSender; content: string }>(
        `SELECT sender, content FROM (
           SELECT message_id, sender, content
           FROM support_messages
           WHERE session_id = $1 AND sender IN ('user', 'bot', 'agent')
           ORDER BY message_id DESC
           LIMIT $2
         ) sub
         ORDER BY message_id ASC`,
        [sessionId, safeLimit]
      )
    );
    return res.rows.map((r) => ({
      role: r.sender === 'user' ? 'user' : 'assistant',
      content: r.content,
    }));
  }

  // ------------------------------------------------------------------
  // Knowledge Base & Local Vector Store Operations
  // ------------------------------------------------------------------

  public async createDocumentWithChunks(opts: {
    title: string;
    sourceType: 'text' | 'markdown' | 'file';
    rawContent: string;
    chunkTexts: string[];
    embeddings: Array<Float32Array | number[]> | null;
    embeddingModel: string;
    createdBy?: string | null;
  }): Promise<SupportKbDocument> {
    if (opts.chunkTexts.length === 0) {
      throw new Error('Cannot store a document with zero chunks.');
    }
    if (opts.embeddings && opts.embeddings.length !== opts.chunkTexts.length) {
      throw new Error('chunkTexts and embeddings must have the same length.');
    }

    const cleanTitle =
      opts.title.trim().slice(0, 200) || 'Untitled Document';
    const contentHash = crypto
      .createHash('sha256')
      .update(opts.rawContent, 'utf8')
      .digest('hex');

    const normalizedEmbeddings: Array<{ vecJson: string | null; dim: number }> =
      opts.embeddings
        ? opts.embeddings.map((vec) => {
            const normVec = normalizeVector(vec);
            return {
              vecJson: JSON.stringify(Array.from(normVec)),
              dim: normVec.length,
            };
          })
        : opts.chunkTexts.map(() => ({ vecJson: null, dim: 0 }));

    const insertedDoc = await db.runAsSystem(() =>
      db.withTransaction(async (tx) => {
        // Deduplicate identical content for the same embedding model
        const existingDocs = await tx.query<{ document_id: string }>(
          `SELECT DISTINCT d.document_id
           FROM support_kb_documents d
           LEFT JOIN support_kb_chunks c ON c.document_id = d.document_id
           WHERE d.content_hash = $1
             AND (c.embedding_model = $2 OR c.embedding_model IS NULL)`,
          [contentHash, opts.embeddingModel]
        );
        for (const oldDoc of existingDocs.rows) {
          await tx.query(
            `DELETE FROM support_kb_documents WHERE document_id = $1`,
            [oldDoc.document_id]
          );
        }

        const docRes = await tx.query<{
          document_id: string;
          title: string;
          source_type: 'text' | 'markdown' | 'file';
          content_hash: string;
          chunk_count: number;
          char_count: number;
          created_at: Date | string;
        }>(
          `INSERT INTO support_kb_documents (
             title, source_type, content_hash, chunk_count, char_count, created_by
           ) VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING document_id, title, source_type, content_hash, chunk_count, char_count, created_at`,
          [
            cleanTitle,
            opts.sourceType,
            contentHash,
            opts.chunkTexts.length,
            opts.rawContent.length,
            opts.createdBy ?? null,
          ]
        );
        const doc = docRes.rows[0];

        for (let i = 0; i < opts.chunkTexts.length; i += 1) {
          const emb = normalizedEmbeddings[i];
          await tx.query(
            `INSERT INTO support_kb_chunks (
               document_id, chunk_index, content, embedding, embedding_dim, embedding_model
             ) VALUES ($1, $2, $3, $4::jsonb, $5, $6)`,
            [
              doc.document_id,
              i,
              opts.chunkTexts[i],
              emb.vecJson,
              emb.dim,
              opts.embeddingModel,
            ]
          );
        }

        return doc;
      })
    );

    this.invalidateCache();

    return {
      documentId: insertedDoc.document_id,
      title: insertedDoc.title,
      sourceType: insertedDoc.source_type,
      contentHash: insertedDoc.content_hash,
      chunkCount: Number(insertedDoc.chunk_count),
      charCount: Number(insertedDoc.char_count),
      embeddingModel: opts.embeddingModel,
      createdAt: toIso(insertedDoc.created_at),
    };
  }

  public async updateChunkEmbeddings(
    updates: Array<{
      chunkId: number;
      embedding: Float32Array | number[];
      embeddingModel: string;
    }>
  ): Promise<void> {
    if (updates.length === 0) return;
    await db.runAsSystem(() =>
      db.withTransaction(async (tx) => {
        for (const u of updates) {
          const normVec = normalizeVector(u.embedding);
          await tx.query(
            `UPDATE support_kb_chunks
             SET embedding = $2::jsonb,
                 embedding_dim = $3,
                 embedding_model = $4
             WHERE chunk_id = $1`,
            [
              u.chunkId,
              JSON.stringify(Array.from(normVec)),
              normVec.length,
              u.embeddingModel,
            ]
          );
        }
      })
    );
    this.invalidateCache();
  }

  public async listDocuments(): Promise<SupportKbDocument[]> {
    const res = await db.runAsSystem(() =>
      db.query<{
        document_id: string;
        title: string;
        source_type: 'text' | 'markdown' | 'file';
        content_hash: string;
        chunk_count: number;
        char_count: number;
        embedding_model: string | null;
        created_at: Date | string;
      }>(
        `SELECT
           d.document_id,
           d.title,
           d.source_type,
           d.content_hash,
           d.chunk_count,
           d.char_count,
           (
             SELECT c.embedding_model
             FROM support_kb_chunks c
             WHERE c.document_id = d.document_id
             LIMIT 1
           ) AS embedding_model,
           d.created_at
         FROM support_kb_documents d
         ORDER BY d.created_at DESC`
      )
    );
    return res.rows.map((r) => ({
      documentId: r.document_id,
      title: r.title,
      sourceType: r.source_type,
      contentHash: r.content_hash,
      chunkCount: Number(r.chunk_count),
      charCount: Number(r.char_count),
      embeddingModel: r.embedding_model ?? null,
      createdAt: toIso(r.created_at),
    }));
  }

  public async deleteDocument(documentId: string): Promise<boolean> {
    const res = await db.runAsSystem(() =>
      db.query(`DELETE FROM support_kb_documents WHERE document_id = $1`, [
        documentId,
      ])
    );
    if (res.rowCount > 0) {
      this.invalidateCache();
      return true;
    }
    return false;
  }

  public async getAllChunks(): Promise<StoredKbChunk[]> {
    if (this.chunkCache !== null) {
      return this.chunkCache;
    }
    const res = await db.runAsSystem(() =>
      db.query<{
        chunk_id: string | number;
        document_id: string;
        document_title: string;
        chunk_index: number;
        content: string;
        embedding: unknown;
        embedding_dim: number;
        embedding_model: string;
      }>(
        `SELECT
           c.chunk_id,
           c.document_id,
           d.title AS document_title,
           c.chunk_index,
           c.content,
           c.embedding,
           c.embedding_dim,
           c.embedding_model
         FROM support_kb_chunks c
         INNER JOIN support_kb_documents d ON d.document_id = c.document_id
         ORDER BY c.chunk_id ASC`
      )
    );

    const parsed: StoredKbChunk[] = res.rows.map((r) => ({
      chunkId: Number(r.chunk_id),
      documentId: r.document_id,
      documentTitle: r.document_title,
      chunkIndex: Number(r.chunk_index),
      content: r.content,
      embedding: parseEmbeddingArray(r.embedding),
      embeddingDim: Number(r.embedding_dim || 0),
      embeddingModel: r.embedding_model || 'lexical-bm25',
    }));

    this.chunkCache = parsed;
    return parsed;
  }

  public async getKbStats(): Promise<SupportKbStats> {
    const res = await db.runAsSystem(() =>
      db.query<{
        doc_count: string;
        chunk_count: string;
      }>(
        `SELECT
           (SELECT COUNT(*)::text FROM support_kb_documents) AS doc_count,
           (SELECT COUNT(*)::text FROM support_kb_chunks) AS chunk_count`
      )
    );
    const modelsRes = await db.runAsSystem(() =>
      db.query<{ embedding_model: string }>(
        `SELECT DISTINCT embedding_model
         FROM support_kb_chunks
         ORDER BY embedding_model ASC`
      )
    );

    return {
      documentCount: Number(res.rows[0]?.doc_count ?? 0),
      chunkCount: Number(res.rows[0]?.chunk_count ?? 0),
      embeddingModels: modelsRes.rows.map((r) => r.embedding_model),
    };
  }
}

export const supportDb = new SupportDbService();
