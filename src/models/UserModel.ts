import { UserSession } from "../types/index.js";
import { RedisClient } from "../config/redis.js";
import { v4 as uuidv4 } from "uuid";

export class UserModel {
  private redis: RedisClient;

  constructor() {
    this.redis = RedisClient.getInstance();
  }

  public async createSession(phoneNumber: string): Promise<UserSession> {
    const sessionId = uuidv4();
    const session: UserSession = {
      id: sessionId,
      phoneNumber,
      isAuthenticated: false,
      registrationStep: "PHONE_INPUT",
      createdAt: new Date(),
      lastActivity: new Date(),
    };

    await this.redis.setSession(sessionId, session);
    await this.redis.mapPhoneToSession(phoneNumber, sessionId);
    await this.redis.addActiveUser(sessionId);

    return session;
  }

  public async getSessionById(sessionId: string): Promise<UserSession | null> {
    return await this.redis.getSession(sessionId);
  }

  public async getSessionByPhone(
    phoneNumber: string
  ): Promise<UserSession | null> {
    const sessionId = await this.redis.getSessionByPhone(phoneNumber);
    if (!sessionId) return null;
    return await this.getSessionById(sessionId);
  }

  public async updateSession(
    sessionId: string,
    updates: Partial<UserSession>
  ): Promise<void> {
    await this.redis.updateSession(sessionId, updates);
  }

  public async deleteSession(sessionId: string): Promise<void> {
    const session = await this.getSessionById(sessionId);
    if (session) {
      await this.redis.deleteSession(sessionId);
      await this.redis.removeActiveUser(sessionId);
      await this.redis.getClient().del(`phone:${session.phoneNumber}`);
    }
  }

  public async validatePhoneNumber(phoneNumber: string): Promise<boolean> {
    // Basic phone number validation (you can enhance this)
    const phoneRegex = /^\+?[1-9]\d{10,14}$/;
    return phoneRegex.test(phoneNumber);
  }

  public async getUserStats(): Promise<{
    activeUsers: number;
    totalSessions: number;
  }> {
    const activeUsers = await this.redis.getActiveUsersCount();
    // You can implement total sessions count if needed
    return { activeUsers, totalSessions: activeUsers };
  }
}
