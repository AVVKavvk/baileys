interface MessageInfo {
  sender: string;
  receiver: string;
  loggedInUser: string;
  isIncoming: boolean;
  isGroupMessage: boolean;
  groupId?: string;
  actualSender?: string; // For group messages
}

class WhatsAppMessageHandler {
  // Store mapping of connection sessions to user JIDs
  private userSessions = new Map<string, string>(); // sessionId -> userJID

  constructor() {
    // Initialize your user sessions mapping
    // Example: this.userSessions.set('session1', '919876543210@s.whatsapp.net');
  }

  /**
   * Determine sender and receiver from a WhatsApp message
   */
  getMessageInfo(message: WAMessage, sessionId: string): MessageInfo {
    const key = message.key;
    const loggedInUser = this.userSessions.get(sessionId);

    if (!loggedInUser) {
      throw new Error(`No user found for session: ${sessionId}`);
    }

    const isIncoming = !key.fromMe;
    const isGroupMessage = key.remoteJid?.includes("@g.us") || false;

    let sender: string;
    let receiver: string;
    let actualSender: string | undefined;

    if (isIncoming) {
      // Message received by logged-in user
      receiver = loggedInUser;

      if (isGroupMessage) {
        // Group message - sender is the participant who sent it
        sender = key.participant || key.senderPn || "unknown";
        actualSender = sender;
      } else {
        // Direct message - sender is the remoteJid
        sender = key.remoteJid || key.senderPn || "unknown";
      }
    } else {
      // Message sent by logged-in user
      sender = loggedInUser;

      if (isGroupMessage) {
        // Message sent to group
        receiver = key.remoteJid || "unknown";
      } else {
        // Direct message sent to someone
        receiver = key.remoteJid || "unknown";
      }
    }

    return {
      sender: this.normalizeJID(sender),
      receiver: this.normalizeJID(receiver),
      loggedInUser: this.normalizeJID(loggedInUser),
      isIncoming,
      isGroupMessage,
      groupId: isGroupMessage ? key.remoteJid : undefined,
      actualSender: actualSender ? this.normalizeJID(actualSender) : undefined,
    };
  }

  /**
   * Normalize JID format
   */
  private normalizeJID(jid: string): string {
    // Remove any extra formatting and ensure proper format
    return jid.replace(/[^\d@.]/g, "");
  }

  /**
   * Handle messages.upsert event for multiple users
   */
  handleMessagesUpsert(
    data: {
      messages: WAMessage[];
      type: MessageUpsertType;
      requestId?: string;
    },
    sessionId: string
  ) {
    data.messages.forEach((message) => {
      try {
        const messageInfo = this.getMessageInfo(message, sessionId);

        console.log("Message Info:", {
          messageId: message.key.id,
          sender: messageInfo.sender,
          receiver: messageInfo.receiver,
          loggedInUser: messageInfo.loggedInUser,
          direction: messageInfo.isIncoming ? "incoming" : "outgoing",
          isGroup: messageInfo.isGroupMessage,
          groupId: messageInfo.groupId,
          actualSender: messageInfo.actualSender,
          sessionId: sessionId,
        });

        // Route message to appropriate handler based on receiver
        this.routeMessage(message, messageInfo, sessionId);
      } catch (error) {
        console.error("Error processing message:", error);
      }
    });
  }

  /**
   * Route message to appropriate user handler
   */
  private routeMessage(
    message: WAMessage,
    info: MessageInfo,
    sessionId: string
  ) {
    if (info.isIncoming) {
      // Message received by logged-in user
      this.handleIncomingMessage(message, info, sessionId);
    } else {
      // Message sent by logged-in user
      this.handleOutgoingMessage(message, info, sessionId);
    }
  }

  private handleIncomingMessage(
    message: WAMessage,
    info: MessageInfo,
    sessionId: string
  ) {
    console.log(`User ${info.receiver} received message from ${info.sender}`);
    // Handle incoming message for specific user
  }

  private handleOutgoingMessage(
    message: WAMessage,
    info: MessageInfo,
    sessionId: string
  ) {
    console.log(`User ${info.sender} sent message to ${info.receiver}`);
    // Handle outgoing message for specific user
  }

  /**
   * Add user session mapping
   */
  addUserSession(sessionId: string, userJID: string) {
    this.userSessions.set(sessionId, userJID);
  }

  /**
   * Remove user session
   */
  removeUserSession(sessionId: string) {
    this.userSessions.delete(sessionId);
  }

  /**
   * Get all active users
   */
  getActiveUsers(): string[] {
    return Array.from(this.userSessions.values());
  }
}

// Usage Example
const messageHandler = new WhatsAppMessageHandler();

// Add user sessions when they connect
messageHandler.addUserSession("user1_session", "919876543210@s.whatsapp.net");
messageHandler.addUserSession("user2_session", "918107099646@s.whatsapp.net");

// In your Baileys event handler
function setupBaileysEvents(sock: WASocket, sessionId: string) {
  sock.ev.on("messages.upsert", (data) => {
    messageHandler.handleMessagesUpsert(data, sessionId);
  });

  // Store user JID when connection is established
  sock.ev.on("connection.update", (update) => {
    if (update.connection === "open") {
      const userJID = sock.user?.id; // Get the logged-in user's JID
      if (userJID) {
        messageHandler.addUserSession(sessionId, userJID);
      }
    }
  });
}

// Example of extracting receiver for your specific case
function getReceiverFromMessage(
  message: WAMessage,
  loggedInUserJID: string
): string {
  const key = message.key;

  if (key.fromMe) {
    // Outgoing message - receiver is remoteJid
    return key.remoteJid || "unknown";
  } else {
    // Incoming message - receiver is the logged-in user
    return loggedInUserJID;
  }
}

export { WhatsAppMessageHandler, MessageInfo, getReceiverFromMessage };
