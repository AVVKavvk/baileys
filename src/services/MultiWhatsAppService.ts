import {
  default as makeWASocket,
  DisconnectReason,
  useMultiFileAuthState,
  WAMessage,
} from "@whiskeysockets/baileys";
import qrcodeTerminal from "qrcode-terminal";
import fs from "fs";
import { WhatsAppMessage, WhatsAppSession } from "../types/index.js";
import { BotController } from "../controllers/BotController.js";
import { SessionManager } from "./SessionManager.js";

export class MultiWhatsAppService {
  private sessionManager: SessionManager;
  private botController: BotController;

  constructor() {
    this.sessionManager = new SessionManager();
    this.botController = new BotController();

    // Clean up inactive sessions every 30 minutes
    setInterval(() => {
      this.sessionManager.cleanupInactiveSessions();
    }, 30 * 60 * 1000);
  }

  public async createNewSession(apiKey?: string): Promise<string> {
    return await this.sessionManager.createNewSession(apiKey);
  }

  public async connectSession(sessionId: string): Promise<void> {
    const session = this.sessionManager.getSession(sessionId);
    if (!session) {
      throw new Error(`Session ${sessionId} not found`);
    }

    if (session.isConnecting) {
      console.log(`⏳ Session ${sessionId} is already connecting`);
      return;
    }

    try {
      await this.sessionManager.updateSession(sessionId, {
        isConnecting: true,
      });

      // Create auth folder if it doesn't exist
      if (!fs.existsSync(session.authFolder)) {
        fs.mkdirSync(session.authFolder, { recursive: true });
      }

      const { state, saveCreds } = await useMultiFileAuthState(
        session.authFolder
      );

      const sock = makeWASocket({
        auth: state,
        printQRInTerminal: false,
        syncFullHistory: false,
        markOnlineOnConnect: true,
        defaultQueryTimeoutMs: 60000,
      });

      await this.sessionManager.updateSession(sessionId, { socket: sock });

      sock.ev.process(async (events) => {
        await this.handleConnectionUpdate(sessionId, events);
        await this.handleCredentialsUpdate(events, saveCreds);
        await this.handleMessages(sessionId, events);
      });

      console.log(`🔌 Connecting session: ${sessionId}`);
    } catch (error) {
      console.error(`❌ Error connecting session ${sessionId}:`, error);
      await this.sessionManager.updateSession(sessionId, {
        isConnecting: false,
        isConnected: false,
      });
    }
  }

  private async handleConnectionUpdate(
    sessionId: string,
    events: any
  ): Promise<void> {
    if (events["connection.update"]) {
      const update = events["connection.update"];
      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        console.log(`🔗 QR Code generated for session: ${sessionId}`);
        await this.sessionManager.updateSession(sessionId, { qrCode: qr });

        // Show QR in terminal (optional)
        qrcodeTerminal.generate(qr, { small: true });
        console.log(`\n📱 Scan QR code for session: ${sessionId}`);
      }

      if (connection === "close") {
        const shouldReconnect =
          lastDisconnect?.error?.output?.statusCode !==
          DisconnectReason.loggedOut;

        console.log(
          `❌ Session ${sessionId} connection closed, reconnecting:`,
          shouldReconnect
        );

        await this.sessionManager.updateSession(sessionId, {
          isConnected: false,
          isConnecting: false,
          qrCode: null,
        });

        if (shouldReconnect) {
          setTimeout(() => {
            this.connectSession(sessionId);
          }, 3000);
        }
      } else if (connection === "open") {
        console.log(`✅ Session ${sessionId} connected successfully!`);

        // Get phone number from socket
        const phoneNumber =
          events["connection.update"]?.user?.id?.split(":")[0] || null;

        await this.sessionManager.updateSession(sessionId, {
          isConnected: true,
          isConnecting: false,
          qrCode: null,
          phoneNumber,
        });
      }
    }
  }

  private async handleCredentialsUpdate(
    events: any,
    saveCreds: () => Promise<void>
  ): Promise<void> {
    if (events["creds.update"]) {
      await saveCreds();
    }
  }

  private async handleMessages(sessionId: string, events: any): Promise<void> {
    if (events["messages.upsert"]) {
      const session = this.sessionManager.getSession(sessionId);
      if (!session || !session.isConnected) return;

      const upsert = events["messages.upsert"];

      for (const msg of upsert.messages) {
        if (!msg.message) continue;
        if (msg.key.fromMe) {
          console.log("Me sending");
          console.log(msg);
        } else {
          console.log("Me receiving");

          console.log(msg);
        }

        try {
          //   const whatsappMessage = this.parseWhatsAppMessage(msg, sessionId);
          //   if (whatsappMessage) {
          //     const response = await this.botController.handleMessage(
          //       whatsappMessage
          //     );
          //     await this.sendResponse(sessionId, whatsappMessage.from, response);
          //   }
        } catch (error) {
          console.error(
            `Error processing message in session ${sessionId}:`,
            error
          );
          try {
            await this.sendMessage(sessionId, msg.key.remoteJid!, {
              text: "Sorry, something went wrong. Please try again.",
            });
          } catch (sendError) {
            console.error("Error sending error message:", sendError);
          }
        }
      }
    }
  }

  private parseWhatsAppMessage(
    msg: WAMessage,
    sessionId: string
  ): WhatsAppMessage | null {
    const from = msg.key.remoteJid!;
    const isGroup = from.endsWith("@g.us");

    if (isGroup) return null;

    const textMessage =
      msg.message?.conversation ||
      msg.message?.extendedTextMessage?.text ||
      msg.message?.imageMessage?.caption ||
      "";

    if (!textMessage) return null;

    return {
      id: msg.key.id!,
      from,
      to: "bot",
      text: textMessage,
      timestamp: new Date(),
      messageType: "text",
      isGroup,
      sessionId,
    };
  }

  private async sendResponse(
    sessionId: string,
    to: string,
    response: any
  ): Promise<void> {
    const session = this.sessionManager.getSession(sessionId);
    if (!session || !session.socket || !session.isConnected) return;

    try {
      let messageText = response.text;

      if (response.options && response.options.length > 0) {
        messageText += "\n\n💡 Quick options: " + response.options.join(", ");
      }

      await this.sendMessage(sessionId, to, { text: messageText });
    } catch (error) {
      console.error(`Error sending response in session ${sessionId}:`, error);
    }
  }

  public async sendTextAndImageMessage(
    sessionId: string,
    jid: string,
    base64Image?: string,
    text?: string
  ): Promise<void> {
    const session = this.sessionManager.getSession(sessionId);
    if (!session || !session.socket || !session.isConnected) {
      throw new Error(`Session ${sessionId} not connected`);
    }

    let imageBuffer: Buffer | undefined;
    if (base64Image) {
      const base64Data = base64Image.replace(/^data:image\/[a-z]+;base64,/, "");
      imageBuffer = Buffer.from(base64Data, "base64");
    }

    if (imageBuffer && text) {
      // send image with caption
      await session.socket.sendMessage(jid, {
        image: imageBuffer,
        caption: text,
        mimetype: "image/jpeg",
      });
    } else if (imageBuffer) {
      // send image only
      await session.socket.sendMessage(jid, {
        image: imageBuffer,
        mimetype: "image/jpeg",
      });
    } else if (text) {
      // send text only
      await session.socket.sendMessage(jid, { text });
    } else {
      throw new Error("No message content provided (text or image required)");
    }
  }

  public async sendMessage(
    sessionId: string,
    jid: string,
    content: any
  ): Promise<void> {
    const session = this.sessionManager.getSession(sessionId);
    if (!session || !session.socket || !session.isConnected) {
      throw new Error(`Session ${sessionId} not connected`);
    }

    await session.socket.sendMessage(jid, content);
  }

  public getSessionInfo(sessionId: string): WhatsAppSession | null {
    return this.sessionManager.getSession(sessionId);
  }

  public getAllSessions(): WhatsAppSession[] {
    return this.sessionManager.getAllSessions();
  }

  public async deleteSession(sessionId: string): Promise<void> {
    await this.sessionManager.deleteSession(sessionId);
  }

  public async getSessionByApiKey(apiKey: string): Promise<string | null> {
    return await this.sessionManager.getSessionByApiKey(apiKey);
  }
}
