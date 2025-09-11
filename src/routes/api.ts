import { Router } from "express";
import { MultiWhatsAppService } from "../services/MultiWhatsAppService.js";
import { UserModel } from "../models/UserModel.js";
import { v4 as uuidv4 } from "uuid";
import qrcode from "qrcode";

const router = Router();
const userModel = new UserModel();

// Create new WhatsApp session
router.post("/sessions/create", async (req, res) => {
  try {
    const { apiKey } = req.body;
    const whatsappService = req.app.get(
      "multiWhatsappService"
    ) as MultiWhatsAppService;

    const sessionId = await whatsappService.createNewSession(apiKey);

    // Start connecting the session
    whatsappService.connectSession(sessionId);

    res.json({
      success: true,
      data: {
        sessionId,
        message:
          "Session created successfully. QR code will be available shortly.",
      },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: "Failed to create session",
    });
  }
});

// Get QR Code for specific session
router.get("/sessions/:sessionId/qr", async (req, res) => {
  try {
    const { sessionId } = req.params;
    const whatsappService = req.app.get(
      "multiWhatsappService"
    ) as MultiWhatsAppService;

    const session = whatsappService.getSessionInfo(sessionId);

    if (!session) {
      return res.status(404).json({
        success: false,
        error: "Session not found",
      });
    }

    if (session.qrCode) {
      // Convert QR code to base64 image
      const qrCodeImage = await qrcode.toDataURL(session.qrCode);
      const base64Data = qrCodeImage.replace(/^data:image\/png;base64,/, "");

      res.json({
        success: true,
        data: {
          sessionId,
          qrCode: base64Data,
          connected: false,
          phoneNumber: session.phoneNumber,
        },
      });
    } else if (session.isConnected) {
      res.json({
        success: true,
        data: {
          sessionId,
          qrCode: null,
          connected: true,
          phoneNumber: session.phoneNumber,
        },
      });
    } else {
      res.json({
        success: true,
        data: {
          sessionId,
          qrCode: null,
          connected: false,
          message: session.isConnecting ? "Connecting..." : "Initializing...",
          phoneNumber: session.phoneNumber,
        },
      });
    }
  } catch (error) {
    res.status(500).json({
      success: false,
      error: "Failed to get QR code",
    });
  }
});

// Get session status
router.get("/sessions/:sessionId/status", (req, res) => {
  try {
    const { sessionId } = req.params;
    const whatsappService = req.app.get(
      "multiWhatsappService"
    ) as MultiWhatsAppService;

    const session = whatsappService.getSessionInfo(sessionId);

    if (!session) {
      return res.status(404).json({
        success: false,
        error: "Session not found",
      });
    }

    res.json({
      success: true,
      data: {
        sessionId: session.sessionId,
        isConnected: session.isConnected,
        isConnecting: session.isConnecting,
        phoneNumber: session.phoneNumber,
        createdAt: session.createdAt,
        lastActivity: session.lastActivity,
      },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: "Failed to get session status",
    });
  }
});

// List all sessions
router.get("/sessions", (req, res) => {
  try {
    const whatsappService = req.app.get(
      "multiWhatsappService"
    ) as MultiWhatsAppService;
    const sessions = whatsappService.getAllSessions();

    const sessionList = sessions.map((session) => ({
      sessionId: session.sessionId,
      isConnected: session.isConnected,
      isConnecting: session.isConnecting,
      phoneNumber: session.phoneNumber,
      createdAt: session.createdAt,
      lastActivity: session.lastActivity,
    }));

    res.json({
      success: true,
      data: {
        sessions: sessionList,
        total: sessionList.length,
        connected: sessionList.filter((s) => s.isConnected).length,
      },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: "Failed to list sessions",
    });
  }
});

// Delete session
router.delete("/sessions/:sessionId", async (req, res) => {
  try {
    const { sessionId } = req.params;
    const whatsappService = req.app.get(
      "multiWhatsappService"
    ) as MultiWhatsAppService;

    await whatsappService.deleteSession(sessionId);

    res.json({
      success: true,
      message: "Session deleted successfully",
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: "Failed to delete session",
    });
  }
});

// Send message to specific session
router.post("/sessions/:sessionId/send", async (req, res) => {
  try {
    const { sessionId } = req.params;
    const { phoneNumber, message } = req.body;

    if (!phoneNumber || !message) {
      return res.status(400).json({
        success: false,
        error: "Phone number and message are required",
      });
    }

    const whatsappService = req.app.get(
      "multiWhatsappService"
    ) as MultiWhatsAppService;
    const session = whatsappService.getSessionInfo(sessionId);

    if (!session || !session.isConnected) {
      return res.status(400).json({
        success: false,
        error: "Session not found or not connected",
      });
    }

    const jid = `${phoneNumber}@s.whatsapp.net`;
    await whatsappService.sendMessage(sessionId, jid, { text: message });

    res.json({
      success: true,
      message: "Message sent successfully",
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: "Failed to send message",
    });
  }
});
// Send message to specific session
router.post("/sessions/:sessionId/send/te-im", async (req, res) => {
  try {
    const { sessionId } = req.params;
    const { phoneNumber } = req.body;
    const base64String = req.body.base64String || "";
    const text = req.body.text || "";

    if (!phoneNumber) {
      return res.status(400).json({
        success: false,
        error: "Phone number and message are required",
      });
    }

    const whatsappService = req.app.get(
      "multiWhatsappService"
    ) as MultiWhatsAppService;
    const session = whatsappService.getSessionInfo(sessionId);

    if (!session || !session.isConnected) {
      return res.status(400).json({
        success: false,
        error: "Session not found or not connected",
      });
    }

    const jid = `${phoneNumber}@s.whatsapp.net`;
    await whatsappService.sendTextAndImageMessage(
      sessionId,
      jid,
      base64String,
      text
    );

    res.json({
      success: true,
      message: "Message sent successfully",
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: "Failed to send message",
    });
  }
});

// Get session by API key
router.get("/sessions/by-api-key/:apiKey", async (req, res) => {
  try {
    const { apiKey } = req.params;
    const whatsappService = req.app.get(
      "multiWhatsappService"
    ) as MultiWhatsAppService;

    const sessionId = await whatsappService.getSessionByApiKey(apiKey);

    if (!sessionId) {
      return res.status(404).json({
        success: false,
        error: "No session found for this API key",
      });
    }

    const session = whatsappService.getSessionInfo(sessionId);

    res.json({
      success: true,
      data: {
        sessionId: session?.sessionId,
        isConnected: session?.isConnected,
        phoneNumber: session?.phoneNumber,
      },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: "Failed to find session",
    });
  }
});

// Get system stats
router.get("/stats", async (req, res) => {
  try {
    const whatsappService = req.app.get(
      "multiWhatsappService"
    ) as MultiWhatsAppService;
    const sessions = whatsappService.getAllSessions();
    const stats = await userModel.getUserStats();

    res.json({
      success: true,
      data: {
        totalSessions: sessions.length,
        connectedSessions: sessions.filter((s) => s.isConnected).length,
        connectingSessions: sessions.filter((s) => s.isConnecting).length,
        activeUsers: stats.activeUsers,
        totalUsers: stats.totalSessions,
      },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: "Failed to fetch stats",
    });
  }
});

export default router;
