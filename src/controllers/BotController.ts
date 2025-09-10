import { WhatsAppMessage, BotResponse, UserSession } from "../types/index.js";
import { UserModel } from "../models/UserModel.js";

export class BotController {
  private userModel: UserModel;

  constructor() {
    this.userModel = new UserModel();
  }

  public async handleMessage(message: WhatsAppMessage): Promise<BotResponse> {
    try {
      // Extract phone number from WhatsApp JID
      const phoneNumber = this.extractPhoneFromJid(message.from);

      // Get or create user session
      let session = await this.userModel.getSessionByPhone(phoneNumber);

      if (!session) {
        // New user - create session
        session = await this.userModel.createSession(phoneNumber);
        return this.handleRegistrationFlow(session, message.text);
      }

      // Update last activity
      await this.userModel.updateSession(session.id, {
        lastActivity: new Date(),
      });

      // Route based on registration step
      switch (session.registrationStep) {
        case "PHONE_INPUT":
          return this.handlePhoneInput(session, message.text);
        case "VERIFICATION":
          return this.handleVerification(session, message.text);
        case "PROFILE_SETUP":
          return this.handleProfileSetup(session, message.text);
        case "COMPLETED":
          return this.handleAuthenticatedUser(session, message.text);
        default:
          return {
            text: "Something went wrong. Let's start over. Please type 'start'",
          };
      }
    } catch (error) {
      console.error("Error handling message:", error);
      return { text: "Sorry, something went wrong. Please try again later." };
    }
  }

  private extractPhoneFromJid(jid: string): string {
    // Extract phone number from WhatsApp JID format (e.g., "919876543210@s.whatsapp.net")
    return jid.split("@")[0];
  }

  private async handleRegistrationFlow(
    session: UserSession,
    text: string
  ): Promise<BotResponse> {
    return {
      text: `Welcome! 🎉\n\nI see this is your first time here. Let's get you set up!\n\nPlease confirm your phone number: ${session.phoneNumber}\n\nReply with 'yes' to confirm or type your correct phone number.`,
      requiresInput: true,
      nextStep: "PHONE_INPUT",
    };
  }

  private async handlePhoneInput(
    session: UserSession,
    text: string
  ): Promise<BotResponse> {
    const input = text.toLowerCase().trim();

    if (input === "yes") {
      // Phone confirmed, move to verification
      await this.userModel.updateSession(session.id, {
        registrationStep: "VERIFICATION",
      });

      return {
        text: `Great! Your phone number ${session.phoneNumber} is confirmed. 📱\n\nFor security, please tell me your name to verify your identity.`,
        requiresInput: true,
        nextStep: "VERIFICATION",
      };
    } else if (await this.userModel.validatePhoneNumber(text)) {
      // New phone number provided
      await this.userModel.updateSession(session.id, {
        phoneNumber: text,
        registrationStep: "VERIFICATION",
      });

      return {
        text: `Phone number updated to ${text}. ✅\n\nPlease tell me your name to verify your identity.`,
        requiresInput: true,
        nextStep: "VERIFICATION",
      };
    } else {
      return {
        text: `Please enter a valid phone number or reply 'yes' to confirm ${session.phoneNumber}`,
        requiresInput: true,
      };
    }
  }

  private async handleVerification(
    session: UserSession,
    text: string
  ): Promise<BotResponse> {
    if (text.trim().length < 2) {
      return {
        text: "Please enter a valid name (at least 2 characters).",
        requiresInput: true,
      };
    }

    await this.userModel.updateSession(session.id, {
      registrationStep: "PROFILE_SETUP",
      profile: { name: text.trim() },
    });

    return {
      text: `Nice to meet you, ${text}! 👋\n\nWould you like to add an email address to your profile? (Optional)\n\nType your email or 'skip' to continue.`,
      requiresInput: true,
      nextStep: "PROFILE_SETUP",
    };
  }

  private async handleProfileSetup(
    session: UserSession,
    text: string
  ): Promise<BotResponse> {
    const input = text.toLowerCase().trim();

    if (input === "skip") {
      await this.userModel.updateSession(session.id, {
        registrationStep: "COMPLETED",
        isAuthenticated: true,
      });

      return this.getWelcomeMessage(session);
    } else if (this.isValidEmail(text)) {
      await this.userModel.updateSession(session.id, {
        registrationStep: "COMPLETED",
        isAuthenticated: true,
        profile: { ...session.profile, email: text.trim() },
      });

      return this.getWelcomeMessage(session);
    } else {
      return {
        text: 'Please enter a valid email address or type "skip" to continue without email.',
        requiresInput: true,
      };
    }
  }

  private async handleAuthenticatedUser(
    session: UserSession,
    text: string
  ): Promise<BotResponse> {
    const input = text.toLowerCase().trim();

    switch (input) {
      case "help":
        return this.getHelpMessage();
      case "profile":
        return this.getProfileMessage(session);
      case "stats":
        return this.getStatsMessage();
      case "logout":
        await this.userModel.deleteSession(session.id);
        return {
          text: "You have been logged out successfully. Type anything to start over.",
        };
      default:
        return {
          text: `Hello ${
            session.profile?.name || "there"
          }! 👋\n\nI received your message: "${text}"\n\nType 'help' to see available commands.`,
          options: ["help", "profile", "stats", "logout"],
        };
    }
  }

  private getWelcomeMessage(session: UserSession): BotResponse {
    return {
      text: `🎉 Registration completed successfully!\n\nWelcome ${session.profile?.name}! You're all set up and ready to go.\n\nType 'help' to see what I can do for you.`,
      options: ["help", "profile", "stats"],
    };
  }

  private getHelpMessage(): BotResponse {
    return {
      text: `📋 Available Commands:\n\n• 'help' - Show this help message\n• 'profile' - View your profile\n• 'stats' - View system stats\n• 'logout' - Log out of your session\n\nJust send me any message and I'll respond!`,
      options: ["profile", "stats", "logout"],
    };
  }

  private getProfileMessage(session: UserSession): BotResponse {
    const profile = session.profile;
    return {
      text: `👤 Your Profile:\n\n📱 Phone: ${session.phoneNumber}\n👤 Name: ${
        profile?.name || "Not set"
      }\n📧 Email: ${profile?.email || "Not set"}\n📅 Member since: ${new Date(
        session.createdAt
      ).toLocaleDateString()}`,
      options: ["help", "stats", "logout"],
    };
  }

  private async getStatsMessage(): Promise<BotResponse> {
    try {
      const stats = await this.userModel.getUserStats();
      return {
        text: `📊 System Stats:\n\n👥 Active Users: ${stats.activeUsers}\n📱 Total Sessions: ${stats.totalSessions}\n⚡ Status: Online`,
        options: ["help", "profile", "logout"],
      };
    } catch (error) {
      return {
        text: "❌ Unable to fetch stats at the moment. Please try again later.",
        options: ["help", "profile", "logout"],
      };
    }
  }

  private isValidEmail(email: string): boolean {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  }
}
