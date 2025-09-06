const express = require('express');
const WebSocket = require('ws');
const cors = require('cors');
const cron = require('node-cron');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());

// Serve static files from public directory
app.use(express.static(path.join(__dirname, 'public')));

// Fallback route for SPA - serve index.html for any non-API routes
app.get('*', (req, res) => {
  // Don't serve index.html for API routes
  if (req.path.startsWith('/api/') || req.path === '/health') {
    return res.status(404).json({ error: 'API endpoint not found' });
  }
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// LLP Configuration
const LLP_ADDRESS = '0x0000000000000000000000000000000000000000';
const LLP_ACCOUNT_INDEX = 281474976710654; // From the API response
const WEBSOCKET_URL = 'wss://mainnet.zklighter.elliot.ai/stream';

// Volume tracking state
let volumeData = {
  cumulativeVolume: 0,
  tradeCount: 0,
  lastResetTime: Date.now(),
  isConnected: false,
  lastUpdate: new Date().toISOString()
};

// WebSocket connection
let ws = null;

function connectWebSocket() {
  try {
    console.log('🔌 Attempting to connect to WebSocket:', WEBSOCKET_URL);
    ws = new WebSocket(WEBSOCKET_URL);
    
    // Set connection timeout
    const connectionTimeout = setTimeout(() => {
      if (ws && ws.readyState === WebSocket.CONNECTING) {
        console.warn('⚠️  WebSocket connection timeout, continuing without real-time data');
        ws.terminate();
        volumeData.isConnected = false;
      }
    }, 10000); // 10 second timeout
    
    ws.on('open', function() {
      clearTimeout(connectionTimeout);
      console.log('✅ WebSocket connected to Lighter API');
      volumeData.isConnected = true;
      volumeData.lastUpdate = new Date().toISOString();

      // Subscribe to Account All Trades for the LLP account
      const subscription = {
        type: 'subscribe',
        channel: `account_all_trades/${LLP_ACCOUNT_INDEX}`
      };
      
      ws.send(JSON.stringify(subscription));
      console.log('📡 Subscribed to Account All Trades for LLP account:', LLP_ACCOUNT_INDEX);
    });
    
    ws.on('message', function(data) {
      try {
        const message = JSON.parse(data.toString());
        handleWebSocketMessage(message);
      } catch (e) {
        console.error('Error parsing WebSocket message:', e);
      }
    });
    
    ws.on('close', function() {
      console.log('WebSocket disconnected, attempting to reconnect...');
      volumeData.isConnected = false;
      volumeData.lastUpdate = new Date().toISOString();
      
      // Attempt to reconnect after 5 seconds
      setTimeout(connectWebSocket, 5000);
    });
    
    ws.on('error', function(error) {
      console.error('WebSocket error:', error);
      volumeData.isConnected = false;
      volumeData.lastUpdate = new Date().toISOString();
    });
    
  } catch (error) {
    console.error('Failed to connect to WebSocket:', error);
    volumeData.isConnected = false;
  }
}

function handleWebSocketMessage(msg) {
  console.log('WebSocket message received:', msg);

  if (msg?.error) {
    console.warn('WS error:', msg.error);
    return;
  }

  if (msg?.type === 'ping' || msg?.type === 'connected') {
    return; // ignore heartbeats/announcements
  }

  // Handle Account All Trades subscription response
  if (msg?.type === 'subscribed/account_all_trades' || msg?.type === 'update/account_all_trades') {
    console.log('Account All Trades data received:', msg);
    
    // Process all trades from the response
    if (msg.trades) {
      let newTradesCount = 0;
      let newVolume = 0;
      
      // Iterate through all market trades
      for (const [marketIndex, trades] of Object.entries(msg.trades)) {
        if (Array.isArray(trades)) {
          for (const trade of trades) {
            // Each trade in this response is already for the LLP account
            const size = parseFloat(trade.size || 0);
            const price = parseFloat(trade.price || 0);
            
            if (size > 0 && price > 0) {
              // Calculate USD volume: size * price
              const usdVolume = size * price;
              newVolume += usdVolume;
              newTradesCount++;
              
              console.log(`Trade: ${size} @ $${price} = $${usdVolume.toFixed(2)}`);
            }
          }
        }
      }
      
      if (newTradesCount > 0) {
        volumeData.cumulativeVolume += newVolume;
        volumeData.tradeCount += newTradesCount;
        volumeData.lastUpdate = new Date().toISOString();
        
        console.log(`✅ LLP trades: +${newTradesCount} trades, +${newVolume} volume | Total: ${volumeData.cumulativeVolume}, Trades: ${volumeData.tradeCount}`);
        broadcastVolumeUpdate();
      }
    }
    
    // Also check if there are volume metrics in the response
    if (msg.daily_volume && parseFloat(msg.daily_volume) > 0) {
      console.log('Daily volume from API:', msg.daily_volume);
      // You could use this as a baseline or validation
    }
  }
}

function shouldResetVolume() {
  if (!volumeData.lastResetTime) return true;
  
  const now = Date.now();
  const timeSinceReset = now - volumeData.lastResetTime;
  const twentyFourHours = 24 * 60 * 60 * 1000; // 24 hours in milliseconds
  
  return timeSinceReset >= twentyFourHours;
}

function resetVolume() {
  volumeData.cumulativeVolume = 0;
  volumeData.tradeCount = 0;
  volumeData.lastResetTime = Date.now();
  volumeData.lastUpdate = new Date().toISOString();
  console.log('Volume reset - starting new 24h period');
}

function getTimeUntilReset() {
  if (!volumeData.lastResetTime) return 'Unknown';
  
  const now = Date.now();
  const nextReset = volumeData.lastResetTime + (24 * 60 * 60 * 1000);
  const timeLeft = nextReset - now;
  
  if (timeLeft <= 0) return 'Resetting...';
  
  const hours = Math.floor(timeLeft / (60 * 60 * 1000));
  const minutes = Math.floor((timeLeft % (60 * 60 * 1000)) / (60 * 1000));
  const seconds = Math.floor((timeLeft % (60 * 1000)) / 1000);
  
  return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
}

// Health check endpoint for Railway
app.get('/health', (req, res) => {
  res.status(200).json({ 
    status: 'OK', 
    timestamp: new Date().toISOString(),
    uptime: process.uptime()
  });
});

app.get('/api/volume', (req, res) => {
  res.json({
    ...volumeData,
    timeUntilReset: getTimeUntilReset(),
    status: volumeData.isConnected ? 'Live' : 'Disconnected'
  });
});

app.post('/api/reset', (req, res) => {
  resetVolume();
  res.json({ message: 'Volume reset successfully', data: volumeData });
});

app.post('/api/test-trade', (req, res) => {
  const testVolume = Math.random() * 100 + 50; // Random volume between 50-150
  
  // Simulate a new order
  const testOrder = {
    type: 'order',
    data: {
      account_id: LLP_ADDRESS,
      size: testVolume.toString(),
      amount: testVolume.toString(),
      symbol: 'ETH',
      side: 'buy',
      timestamp: Date.now()
    }
  };
  
  console.log('Simulating test order:', testOrder);
  handleWebSocketMessage(testOrder);
  
  res.json({ message: 'Test trade simulated', data: volumeData });
});

// WebSocket server for real-time updates
const server = require('http').createServer(app);
const wss = new WebSocket.Server({ server });

// Handle client WebSocket connections
wss.on('connection', function connection(ws) {
  console.log('Client connected to WebSocket');
  
  // Send current data to new client
  ws.send(JSON.stringify({
    type: 'volume_update',
    data: {
      ...volumeData,
      timeUntilReset: getTimeUntilReset(),
      status: volumeData.isConnected ? 'Live' : 'Disconnected'
    }
  }));
  
  ws.on('close', function() {
    console.log('Client disconnected from WebSocket');
  });
});

// Broadcast volume updates to all connected clients
function broadcastVolumeUpdate() {
  const update = {
    type: 'volume_update',
    data: {
      ...volumeData,
      timeUntilReset: getTimeUntilReset(),
      status: volumeData.isConnected ? 'Live' : 'Disconnected'
    }
  };
  
  wss.clients.forEach(function each(client) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(JSON.stringify(update));
    }
  });
}

// Set up periodic reset check (every minute)
cron.schedule('* * * * *', function() {
  if (shouldResetVolume()) {
    resetVolume();
    broadcastVolumeUpdate();
  }
});

// Initialize WebSocket connection
connectWebSocket();

// Start server
server.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 LLP Volume Tracker running on port ${PORT}`);
  console.log(`🌐 WebSocket server running on port ${PORT}`);
  console.log(`❤️  Health check available at /health`);
  console.log(`📊 API endpoints: /api/volume, /api/reset, /api/test-trade`);
  console.log(`📁 Static files served from: ${path.join(__dirname, 'public')}`);
  console.log(`🔗 Environment: ${process.env.NODE_ENV || 'development'}`);
});

// Handle server errors
server.on('error', (error) => {
  console.error('Server error:', error);
  process.exit(1);
});

// Graceful shutdown
process.on('SIGTERM', () => {
  console.log('SIGTERM received, shutting down gracefully');
  server.close(() => {
    console.log('Server closed');
    process.exit(0);
  });
});

process.on('SIGINT', () => {
  console.log('SIGINT received, shutting down gracefully');
  server.close(() => {
    console.log('Server closed');
    process.exit(0);
  });
});
