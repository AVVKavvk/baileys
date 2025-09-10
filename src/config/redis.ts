import { createClient } from "redis";

import dotenv from "dotenv";
import { stringify, parse } from "flatted";
dotenv.config();

export class RedisClient {
  private static instance: RedisClient;
  private client: ReturnType<typeof createClient>;

  private constructor() {
    this.client = createClient({
      url: process.env.REDIS_URL,
    });

    this.client.on("error", (err) => {
      console.error("Redis Client Error:", err);
    });

    this.client.on("connect", () => {
      console.log("✅ Connected to Redis");
    });
  }

  public static getInstance(): RedisClient {
    if (!RedisClient.instance) {
      RedisClient.instance = new RedisClient();
    }
    return RedisClient.instance;
  }

  public async connect(): Promise<void> {
    try {
      await this.client.connect();
    } catch (error) {
      console.error("Failed to connect to Redis:", error);
      throw error;
    }
  }

  public async disconnect(): Promise<void> {
    await this.client.disconnect();
  }

  public getClient() {
    return this.client;
  }

  // Session management methods
  public async setSession(
    sessionId: string,
    session: any,
    ttl: number = 3600
  ): Promise<void> {
    await this.client.setEx(`session:${sessionId}`, ttl, stringify(session));
  }

  public async getSession(sessionId: string): Promise<any | null> {
    const session = await this.client.get(`session:${sessionId}`);
    return session ? JSON.parse(session) : null;
  }

  public async deleteSession(sessionId: string): Promise<void> {
    await this.client.del(`session:${sessionId}`);
  }

  public async updateSession(sessionId: string, updates: any): Promise<void> {
    const existingSession = await this.getSession(sessionId);
    if (existingSession) {
      const updatedSession = {
        ...existingSession,
        ...updates,
        lastActivity: new Date(),
      };
      await this.setSession(sessionId, updatedSession);
    }
  }

  // Phone number to session mapping
  public async mapPhoneToSession(
    phoneNumber: string,
    sessionId: string
  ): Promise<void> {
    await this.client.setEx(`phone:${phoneNumber}`, 3600, sessionId);
  }

  public async getSessionByPhone(phoneNumber: string): Promise<string | null> {
    return await this.client.get(`phone:${phoneNumber}`);
  }

  // Active users tracking
  public async addActiveUser(sessionId: string): Promise<void> {
    await this.client.sAdd("active_users", sessionId);
  }

  public async removeActiveUser(sessionId: string): Promise<void> {
    await this.client.sRem("active_users", sessionId);
  }

  public async getActiveUsersCount(): Promise<number> {
    return await this.client.sCard("active_users");
  }
}
