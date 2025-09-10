export interface UserSession {
  id: string;
  phoneNumber: string;
  isAuthenticated: boolean;
  registrationStep:
    | "PHONE_INPUT"
    | "VERIFICATION"
    | "PROFILE_SETUP"
    | "COMPLETED";
  createdAt: Date;
  lastActivity: Date;
  profile?: {
    name?: string;
    email?: string;
  };
}

export interface WhatsAppMessage {
  id: string;
  from: string;
  to: string;
  text: string;
  timestamp: Date;
  messageType: "text" | "image" | "audio" | "video" | "document";
  isGroup: boolean;
  sessionId: string; // Added session ID
}

export interface BotResponse {
  text?: string;
  options?: string[];
  requiresInput?: boolean;
  nextStep?: string;
}

export interface WhatsAppSession {
  sessionId: string;
  qrCode: string | null;
  isConnected: boolean;
  isConnecting: boolean;
  phoneNumber: string | null;
  authFolder: string;
  socket: any;
  createdAt: Date;
  lastActivity: Date;
}
