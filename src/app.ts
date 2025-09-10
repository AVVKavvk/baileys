import express from "express";
import dotenv from "dotenv";
import { RedisClient } from "./config/redis.js";
import { MultiWhatsAppService } from "./services/MultiWhatsAppService.js";
import apiRoutes from "./routes/api.js";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

// Initialize services
const redisClient = RedisClient.getInstance();
const multiWhatsappService = new MultiWhatsAppService();

// Middleware
app.use(express.json());
app.use(express.static("public"));

// Store services in app for access in routes
app.set("multiWhatsappService", multiWhatsappService);
app.set("redisClient", redisClient);

// API Routes
app.use("/api", apiRoutes);

// Health check
app.get("/health", async (req, res) => {
  try {
    const sessions = multiWhatsappService.getAllSessions();
    const stats = {
      status: "OK",
      timestamp: new Date().toISOString(),
      totalSessions: sessions.length,
      connectedSessions: sessions.filter((s) => s.isConnected).length,
      redis: "connected",
      activeUsers: await redisClient.getActiveUsersCount(),
    };
    res.json(stats);
  } catch (error) {
    res.status(503).json({
      status: "ERROR",
      timestamp: new Date().toISOString(),
      error: "Service unavailable",
    });
  }
});

// Multi-session dashboard
app.get("/", (req, res) => {
  res.send(`
    <!DOCTYPE html>
    <html>
    <head>
        <title>Multi-Session WhatsApp Bot</title>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <style>
            * { margin: 0; padding: 0; box-sizing: border-box; }
            body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background: #f0f2f5; }
            .container { max-width: 1200px; margin: 0 auto; padding: 20px; }
            .header { text-align: center; margin-bottom: 30px; }
            .header h1 { color: #1a73e8; font-size: 2.5rem; margin-bottom: 10px; }
            .header p { color: #666; font-size: 1.1rem; }
            
            .actions { display: flex; gap: 15px; justify-content: center; margin-bottom: 30px; flex-wrap: wrap; }
            .btn { padding: 12px 24px; border: none; border-radius: 8px; cursor: pointer; font-size: 16px; font-weight: 500; transition: all 0.2s; }
            .btn-primary { background: #1a73e8; color: white; }
            .btn-primary:hover { background: #1557b0; }
            .btn-success { background: #34a853; color: white; }
            .btn-success:hover { background: #2d8f47; }
            .btn-danger { background: #ea4335; color: white; }
            .btn-danger:hover { background: #d23f31; }
            
            .stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 20px; margin-bottom: 30px; }
            .stat-card { background: white; padding: 20px; border-radius: 12px; box-shadow: 0 2px 8px rgba(0,0,0,0.1); text-align: center; }
            .stat-number { font-size: 2rem; font-weight: bold; color: #1a73e8; margin-bottom: 5px; }
            .stat-label { color: #666; font-size: 0.9rem; }
            
            .sessions { background: white; border-radius: 12px; box-shadow: 0 2px 8px rgba(0,0,0,0.1); overflow: hidden; }
            .sessions-header { background: #1a73e8; color: white; padding: 20px; }
            .sessions-header h3 { margin: 0; }
            .sessions-list { max-height: 600px; overflow-y: auto; }
            .session-item { padding: 15px 20px; border-bottom: 1px solid #eee; display: flex; justify-content: space-between; align-items: center; }
            .session-item:last-child { border-bottom: none; }
            .session-info { flex: 1; }
            .session-id { font-weight: 500; color: #333; }
            .session-status { font-size: 0.85rem; margin-top: 5px; }
            .session-phone { font-size: 0.85rem; color: #666; margin-top: 2px; }
            .status-connected { color: #34a853; }
            .status-connecting { color: #fbbc04; }
            .status-disconnected { color: #ea4335; }
            
            .session-actions { display: flex; gap: 8px; }
            .btn-small { padding: 6px 12px; font-size: 0.8rem; border-radius: 4px; }
            
            .modal { display: none; position: fixed; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0,0,0,0.5); z-index: 1000; }
            .modal-content { background: white; margin: 5% auto; padding: 20px; border-radius: 12px; max-width: 500px; position: relative; }
            .close { position: absolute; top: 15px; right: 20px; font-size: 24px; cursor: pointer; }
            .qr-container { text-align: center; padding: 20px; }
            .qr-code { max-width: 300px; border: 2px solid #ddd; border-radius: 8px; }
            
            .loading { text-align: center; padding: 20px; }
            .spinner { border: 3px solid #f3f3f3; border-top: 3px solid #1a73e8; border-radius: 50%; width: 30px; height: 30px; animation: spin 1s linear infinite; margin: 0 auto; }
            @keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }
        </style>
    </head>
    <body>
        <div class="container">
            <div class="header">
                <h1>🤖 Multi-Session WhatsApp Bot</h1>
                <p>Manage multiple WhatsApp connections simultaneously</p>
            </div>
            
            <div class="actions">
                <button class="btn btn-primary" onclick="createNewSession()">➕ Create New Session</button>
                <button class="btn btn-success" onclick="refreshDashboard()">🔄 Refresh</button>
                <button class="btn btn-danger" onclick="cleanupSessions()">🧹 Cleanup Inactive</button>
            </div>
            
            <div class="stats" id="stats">
                <div class="stat-card">
                    <div class="stat-number" id="total-sessions">-</div>
                    <div class="stat-label">Total Sessions</div>
                </div>
                <div class="stat-card">
                    <div class="stat-number" id="connected-sessions">-</div>
                    <div class="stat-label">Connected</div>
                </div>
                <div class="stat-card">
                    <div class="stat-number" id="connecting-sessions">-</div>
                    <div class="stat-label">Connecting</div>
                </div>
                <div class="stat-card">
                    <div class="stat-number" id="active-users">-</div>
                    <div class="stat-label">Active Users</div>
                </div>
            </div>
            
            <div class="sessions">
                <div class="sessions-header">
                    <h3>📱 WhatsApp Sessions</h3>
                </div>
                <div class="sessions-list" id="sessions-list">
                    <div class="loading">
                        <div class="spinner"></div>
                        <p>Loading sessions...</p>
                    </div>
                </div>
            </div>
        </div>
        
        <!-- QR Code Modal -->
        <div id="qr-modal" class="modal">
            <div class="modal-content">
                <span class="close" onclick="closeModal()">&times;</span>
                <div class="qr-container" id="qr-content">
                    <div class="loading">
                        <div class="spinner"></div>
                        <p>Generating QR Code...</p>
                    </div>
                </div>
            </div>
        </div>
        
        <script>
            let currentSessionId = null;
            
            // Create new session
            async function createNewSession() {
                try {
                    const apiKey = prompt('Enter API key (optional):') || '';
                    const response = await fetch('/api/sessions/create', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ apiKey })
                    });
                    
                    const data = await response.json();
                    if (data.success) {
                        alert('Session created successfully! Session ID: ' + data.data.sessionId);
                        refreshDashboard();
                    } else {
                        alert('Error: ' + data.error);
                    }
                } catch (error) {
                    alert('Error creating session: ' + error.message);
                }
            }
            
            // Show QR code
            async function showQR(sessionId) {
                currentSessionId = sessionId;
                document.getElementById('qr-modal').style.display = 'block';
                document.getElementById('qr-content').innerHTML = '<div class="loading"><div class="spinner"></div><p>Loading QR Code...</p></div>';
                
                try {
                    const response = await fetch('/api/sessions/' + sessionId + '/qr');
                    const data = await response.json();
                    
                    if (data.success) {
                        const qrContent = document.getElementById('qr-content');
                        if (data.data.connected) {
                            qrContent.innerHTML = '<h3>✅ Connected!</h3><p>Phone: ' + data.data.phoneNumber + '</p>';
                        } else if (data.data.qrCode) {
                            qrContent.innerHTML = '<h3>📱 Scan with WhatsApp</h3><img class="qr-code" src="data:image/png;base64,' + data.data.qrCode + '" alt="QR Code"><p>Session: ' + sessionId + '</p>';
                        } else {
                            qrContent.innerHTML = '<h3>⏳ ' + (data.data.message || 'Connecting...') + '</h3><p>Please wait...</p>';
                        }
                    }
                } catch (error) {
                    document.getElementById('qr-content').innerHTML = '<h3>❌ Error</h3><p>' + error.message + '</p>';
                }
            }
            
            // Delete session
            async function deleteSession(sessionId) {
                if (!confirm('Are you sure you want to delete this session?')) return;
                
                try {
                    const response = await fetch('/api/sessions/' + sessionId, {
                        method: 'DELETE'
                    });
                    
                    const data = await response.json();
                    if (data.success) {
                        alert('Session deleted successfully');
                        refreshDashboard();
                    } else {
                        alert('Error: ' + data.error);
                    }
                } catch (error) {
                    alert('Error deleting session: ' + error.message);
                }
            }
            
            // Close modal
            function closeModal() {
                document.getElementById('qr-modal').style.display = 'none';
                currentSessionId = null;
            }
            
            // Refresh dashboard
            async function refreshDashboard() {
                try {
                    const [sessionsResponse, statsResponse] = await Promise.all([
                        fetch('/api/sessions'),
                        fetch('/api/stats')
                    ]);
                    
                    const sessionsData = await sessionsResponse.json();
                    const statsData = await statsResponse.json();
                    
                    // Update stats
                    if (statsData.success) {
                        document.getElementById('total-sessions').textContent = statsData.data.totalSessions;
                        document.getElementById('connected-sessions').textContent = statsData.data.connectedSessions;
                        document.getElementById('connecting-sessions').textContent = statsData.data.connectingSessions;
                        document.getElementById('active-users').textContent = statsData.data.activeUsers;
                    }
                    
                    // Update sessions list
                    if (sessionsData.success) {
                        const sessionsList = document.getElementById('sessions-list');
                        if (sessionsData.data.sessions.length === 0) {
                            sessionsList.innerHTML = '<div style="padding: 20px; text-align: center; color: #666;">No sessions found. Create your first session!</div>';
                        } else {
                            sessionsList.innerHTML = sessionsData.data.sessions.map(session => {
                                const statusClass = session.isConnected ? 'status-connected' : 
                                                  session.isConnecting ? 'status-connecting' : 'status-disconnected';
                                const statusText = session.isConnected ? '🟢 Connected' : 
                                                 session.isConnecting ? '🟡 Connecting' : '🔴 Disconnected';
                                
                                return '<div class="session-item"><div class="session-info"><div class="session-id">' + session.sessionId + '</div><div class="session-status ' + statusClass + '">' + statusText + '</div>' + (session.phoneNumber ? '<div class="session-phone">📱 ' + session.phoneNumber + '</div>' : '') + '</div><div class="session-actions"><button class="btn btn-primary btn-small" onclick="showQR(\'' + session.sessionId + '\')">QR Code</button><button class="btn btn-danger btn-small" onclick="deleteSession(\'' + session.sessionId + '\')">Delete</button></div></div>';
                            }).join('');
                        }
                    }
                    
                } catch (error) {
                    console.error('Error refreshing dashboard:', error);
                }
            }
            
            // Cleanup inactive sessions
            async function cleanupSessions() {
                if (!confirm('This will remove all inactive sessions. Continue?')) return;
                alert('Cleanup functionality will be implemented soon!');
            }
            
            // Auto-refresh every 5 seconds
            setInterval(refreshDashboard, 5000);
            
            // Initial load
            refreshDashboard();
            
            // Close modal on outside click
            window.onclick = function(event) {
                const modal = document.getElementById('qr-modal');
                if (event.target === modal) {
                    closeModal();
                }
            }
        </script>
    </body>
    </html>
  `);
});

// Error handling middleware
app.use(
  (
    error: Error,
    req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ) => {
    console.error("Unhandled error:", error);
    res.status(500).json({
      success: false,
      error: "Internal server error",
    });
  }
);

// Graceful shutdown
process.on("SIGINT", async () => {
  console.log("\n🛑 Shutting down gracefully...");

  try {
    // Disconnect all WhatsApp sessions
    const sessions = multiWhatsappService.getAllSessions();
    for (const session of sessions) {
      await multiWhatsappService.deleteSession(session.sessionId);
    }

    await redisClient.disconnect();
    console.log("✅ Services disconnected");
    process.exit(0);
  } catch (error) {
    console.error("❌ Error during shutdown:", error);
    process.exit(1);
  }
});

// Start server
async function startServer() {
  try {
    // Connect to Redis
    await redisClient.connect();
    console.log("✅ Redis connected");

    // Start Express server
    app.listen(PORT, () => {
      console.log(`🌟 Multi-Session WhatsApp Bot running on port ${PORT}`);
      console.log(`📱 Open http://localhost:${PORT} to manage sessions`);
      console.log(`🚀 API endpoints available at http://localhost:${PORT}/api`);
      console.log(`💡 Ready to handle multiple WhatsApp connections!`);
    });
  } catch (error) {
    console.error("❌ Failed to start server:", error);
    process.exit(1);
  }
}

startServer();
