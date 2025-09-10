import { v4 as uuidv4 } from "uuid";
import { RedisClient } from "../config/redis.js";
import { WhatsAppSession } from "../types/index.js";

export class SessionManager {
  private redis: RedisClient;
  private sessions: Map<string, WhatsAppSession> = new Map();

  constructor() {
    this.redis = RedisClient.getInstance();
  }

  public async createNewSession(apiKey?: string): Promise<string> {
    const sessionId = uuidv4();
    const authFolder = `./baileys_auth_${sessionId}`;

    const session: WhatsAppSession = {
      sessionId,
      qrCode: null,
      isConnected: false,
      isConnecting: false,
      phoneNumber: null,
      authFolder,
      socket: null,
      createdAt: new Date(),
      lastActivity: new Date(),
    };

    // Store in memory and Redis
    this.sessions.set(sessionId, session);
    console.log(session);

    await this.redis.setSession(`whatsapp_session:${sessionId}`, session, 7200); // 2 hours TTL

    // If API key provided, associate it
    if (apiKey) {
      await this.redis.getClient().setEx(`api_key:${apiKey}`, 7200, sessionId);
    }

    console.log(`📱 New WhatsApp session created: ${sessionId}`);
    return sessionId;
  }

  public getSession(sessionId: string): WhatsAppSession | null {
    return this.sessions.get(sessionId) || null;
  }

  public async updateSession(
    sessionId: string,
    updates: Partial<WhatsAppSession>
  ): Promise<void> {
    const session = this.sessions.get(sessionId);
    if (session) {
      Object.assign(session, updates, { lastActivity: new Date() });
      this.sessions.set(sessionId, session);
      await this.redis.updateSession(`whatsapp_session:${sessionId}`, session);
    }
  }

  public async deleteSession(sessionId: string): Promise<void> {
    const session = this.sessions.get(sessionId);
    if (session) {
      // Disconnect WhatsApp if connected
      if (session.socket) {
        try {
          await session.socket.logout();
        } catch (error) {
          console.error("Error logging out session:", error);
        }
      }

      // Clean up
      this.sessions.delete(sessionId);
      await this.redis.deleteSession(`whatsapp_session:${sessionId}`);

      // Remove auth folder
      const fs = await import("fs");
      if (fs.existsSync(session.authFolder)) {
        fs.rmSync(session.authFolder, { recursive: true, force: true });
      }

      console.log(`🗑️ Session deleted: ${sessionId}`);
    }
  }

  public async getSessionByApiKey(apiKey: string): Promise<string | null> {
    return await this.redis.getClient().get(`api_key:${apiKey}`);
  }

  public getAllSessions(): WhatsAppSession[] {
    return Array.from(this.sessions.values());
  }

  public async cleanupInactiveSessions(): Promise<void> {
    const now = Date.now();
    const maxInactiveTime = 2 * 60 * 60 * 1000; // 2 hours

    for (const [sessionId, session] of this.sessions.entries()) {
      if (
        now - session.lastActivity.getTime() > maxInactiveTime &&
        !session.isConnected
      ) {
        console.log(`🧹 Cleaning up inactive session: ${sessionId}`);
        await this.deleteSession(sessionId);
      }
    }
  }
}
