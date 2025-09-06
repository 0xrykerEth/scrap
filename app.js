// WebSocket and API configuration
const WEBSOCKET_URL = 'wss://mainnet.zklighter.elliot.ai/stream';
const API_URL = 'https://mainnet.zklighter.elliot.ai/api/v1/account?by=l1_address&value=0x0000000000000000000000000000000000000000';
const LLP_ADDRESS = '0x0000000000000000000000000000000000000000';

// DOM elements
const totalEl = document.getElementById('totalValue');
const countEl = document.getElementById('posCount');
const refreshEl = document.getElementById('refreshInfo');
const errorEl = document.getElementById('errorNotice');
const volumeChangeEl = document.getElementById('volumeChangeIndicator');
const connectionStatusEl = document.getElementById('connectionStatus');
const resetVolumeBtn = document.getElementById('resetVolumeBtn');
const testTradeBtn = document.getElementById('testTradeBtn');
const forceRefreshBtn = document.getElementById('forceRefreshBtn');

// Volume tracking state
let cumulativeVolume = 0;
let lastResetTime = null;
let tradeCount = 0;
let ws = null;
let isConnected = false;
let isTracking = false;

function formatUsd(num) {
  return new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(num);
}

function getStorageKey() {
  const today = new Date().toISOString().split('T')[0]; // YYYY-MM-DD format
  return `llp_volume_${today}`;
}

function loadVolumeData() {
  const storageKey = getStorageKey();
  const stored = localStorage.getItem(storageKey);
  if (stored) {
    const data = JSON.parse(stored);
    cumulativeVolume = data.cumulativeVolume || 0;
    lastResetTime = data.lastResetTime || Date.now();
    tradeCount = data.tradeCount || 0;
    console.log('Loaded existing volume data:', { cumulativeVolume, tradeCount, lastResetTime });
  } else {
    // First time today - reset everything
    cumulativeVolume = 0;
    lastResetTime = Date.now();
    tradeCount = 0;
    console.log('No existing data - starting fresh');
  }
}

function saveVolumeData() {
  const storageKey = getStorageKey();
  const data = {
    cumulativeVolume,
    lastResetTime,
    tradeCount
  };
  localStorage.setItem(storageKey, JSON.stringify(data));
}

function shouldResetVolume() {
  if (!lastResetTime) return true;
  
  const now = Date.now();
  const timeSinceReset = now - lastResetTime;
  const twentyFourHours = 24 * 60 * 60 * 1000; // 24 hours in milliseconds
  
  return timeSinceReset >= twentyFourHours;
}

function resetVolume() {
  cumulativeVolume = 0;
  lastResetTime = Date.now();
  tradeCount = 0;
  previousPositions = {};
  saveVolumeData();
  console.log('Volume reset - starting new 24h period');
}

function getTimeUntilReset() {
  if (!lastResetTime) return 'Unknown';
  
  const now = Date.now();
  const nextReset = lastResetTime + (24 * 60 * 60 * 1000);
  const timeLeft = nextReset - now;
  
  if (timeLeft <= 0) return 'Resetting...';
  
  const hours = Math.floor(timeLeft / (60 * 60 * 1000));
  const minutes = Math.floor((timeLeft % (60 * 60 * 1000)) / (60 * 1000));
  const seconds = Math.floor((timeLeft % (60 * 1000)) / 1000);
  
  return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
}

function connectWebSocket() {
  try {
    ws = new WebSocket(WEBSOCKET_URL);
    
    ws.onopen = function() {
      isConnected = true;
      console.log('WebSocket connected to Lighter API');
      connectionStatusEl.textContent = 'Live';
      connectionStatusEl.style.background = 'rgba(16,185,129,0.12)';
      connectionStatusEl.style.border = '1px solid rgba(16,185,129,0.2)';
      connectionStatusEl.style.color = '#10b981';
      refreshEl.textContent = 'Connected to Lighter API | Reset in: ' + getTimeUntilReset();
      
      // Subscribe to order events for the LLP account
      ws.send(JSON.stringify({
        type: 'subscribe',
        channel: 'orders',
        account_id: LLP_ADDRESS
      }));
      
      // Subscribe to trade events for the LLP account
      ws.send(JSON.stringify({
        type: 'subscribe',
        channel: 'trades',
        account_id: LLP_ADDRESS
      }));
      
      console.log('Subscribed to orders and trades for LLP:', LLP_ADDRESS);
    };
    
    ws.onmessage = function(event) {
      try {
        const data = JSON.parse(event.data);
        handleWebSocketMessage(data);
  } catch (e) {
        console.error('Error parsing WebSocket message:', e);
      }
    };
    
    ws.onclose = function() {
      isConnected = false;
      console.log('WebSocket disconnected, attempting to reconnect...');
      connectionStatusEl.textContent = 'Reconnecting...';
      connectionStatusEl.style.background = 'rgba(245,158,11,0.12)';
      connectionStatusEl.style.border = '1px solid rgba(245,158,11,0.2)';
      connectionStatusEl.style.color = '#f59e0b';
      refreshEl.textContent = 'Disconnected - Reconnecting...';
      
      // Attempt to reconnect after 5 seconds
      setTimeout(connectWebSocket, 5000);
    };
    
    ws.onerror = function(error) {
      console.error('WebSocket error:', error);
      isConnected = false;
      connectionStatusEl.textContent = 'Error';
      connectionStatusEl.style.background = 'rgba(239,68,68,0.12)';
      connectionStatusEl.style.border = '1px solid rgba(239,68,68,0.2)';
      connectionStatusEl.style.color = '#ef4444';
      refreshEl.textContent = 'WebSocket Error';
    };
    
  } catch (error) {
    console.error('Failed to connect to WebSocket:', error);
    isConnected = false;
    refreshEl.textContent = 'Failed to connect';
  }
}

function handleWebSocketMessage(data) {
  console.log('WebSocket message received:', data);
  
  // Handle new order events
  if (data.type === 'order' || data.type === 'orders') {
    const order = data.data || data;
    
    // Check if this order is for our LLP account
    if (order.account_id === LLP_ADDRESS || order.account_index === 281474976710654) {
      console.log('✅ NEW order detected for LLP:', order);
      
      // Calculate volume based on order size
      const orderVolume = parseFloat(order.size || order.amount || 0);
      if (orderVolume > 0) {
        cumulativeVolume += orderVolume;
        tradeCount++;
        
        showVolumeChange(orderVolume);
        updateDisplay();
        saveVolumeData();
        
        console.log(`✅ Order volume added: +${orderVolume} (Total: ${cumulativeVolume}, Trades: ${tradeCount})`);
      }
    }
  }
  
  // Handle trade events
  if (data.type === 'trade' || data.type === 'trades') {
    const trade = data.data || data;
    
    // Check if this trade involves our LLP account
    const isLLPTrade = (trade.ask_account_id === LLP_ADDRESS || trade.bid_account_id === LLP_ADDRESS) ||
                      (trade.asker_id === LLP_ADDRESS || trade.bidder_id === LLP_ADDRESS);
    
    if (isLLPTrade) {
      console.log('✅ NEW trade detected for LLP:', trade);
      
      // Calculate volume based on trade size
      const tradeVolume = parseFloat(trade.size || trade.amount || 0);
      if (tradeVolume > 0) {
        cumulativeVolume += tradeVolume;
        tradeCount++;
        
        showVolumeChange(tradeVolume);
        updateDisplay();
        saveVolumeData();
        
        console.log(`✅ Trade volume added: +${tradeVolume} (Total: ${cumulativeVolume}, Trades: ${tradeCount})`);
      }
    }
  }
}

function showVolumeChange(volume) {
  volumeChangeEl.style.display = 'inline-flex';
  volumeChangeEl.textContent = `+${volume.toFixed(4)} volume!`;
  volumeChangeEl.style.background = 'rgba(16,185,129,0.12)';
  volumeChangeEl.style.border = '1px solid rgba(16,185,129,0.2)';
  volumeChangeEl.style.color = '#10b981';
  
  // Hide indicator after 3 seconds
  setTimeout(() => {
    volumeChangeEl.style.display = 'none';
  }, 3000);
}

function updateDisplay() {
  totalEl.textContent = '$' + formatUsd(cumulativeVolume);
  countEl.textContent = tradeCount;
  
  if (isTracking) {
    connectionStatusEl.textContent = 'Tracking';
    connectionStatusEl.style.background = 'rgba(16,185,129,0.12)';
    connectionStatusEl.style.border = '1px solid rgba(16,185,129,0.2)';
    connectionStatusEl.style.color = '#10b981';
  } else {
    connectionStatusEl.textContent = 'Initializing';
    connectionStatusEl.style.background = 'rgba(245,158,11,0.12)';
    connectionStatusEl.style.border = '1px solid rgba(245,158,11,0.2)';
    connectionStatusEl.style.color = '#f59e0b';
  }
}

// Test trade function to simulate new orders/trades
function testTrade() {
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
}

// Force refresh function
function forceRefresh() {
  console.log('Force refreshing...');
  updateDisplay();
}

// Manual reset function
function manualReset() {
  cumulativeVolume = 0;
  tradeCount = 0;
  lastResetTime = Date.now();
  previousPositions = {};
  localStorage.clear();
  isTracking = false;
  updateDisplay();
  console.log('Manual reset - volume cleared');
  
  // Show reset confirmation
  volumeChangeEl.style.display = 'inline-flex';
  volumeChangeEl.textContent = 'Volume Reset!';
  volumeChangeEl.style.background = 'rgba(239,68,68,0.12)';
  volumeChangeEl.style.border = '1px solid rgba(239,68,68,0.2)';
  volumeChangeEl.style.color = '#ef4444';
  
  setTimeout(() => {
    volumeChangeEl.style.display = 'none';
  }, 3000);
}

function startVolumeTracking() {
  // Check if we need to reset volume (24 hours have passed)
  if (shouldResetVolume()) {
    resetVolume();
  }
  
  // Load existing data
  loadVolumeData();
  
  // Connect to WebSocket for real-time data
  connectWebSocket();
  
  // Update display
  updateDisplay();
  
  // Set up periodic reset check (every minute)
  setInterval(() => {
    if (shouldResetVolume()) {
      resetVolume();
      updateDisplay();
    }
  }, 60000);
}

// Initialize when page loads
document.addEventListener('DOMContentLoaded', function() {
  // Add button event listeners
  if (resetVolumeBtn) resetVolumeBtn.addEventListener('click', manualReset);
  if (testTradeBtn) testTradeBtn.addEventListener('click', testTrade);
  if (forceRefreshBtn) forceRefreshBtn.addEventListener('click', forceRefresh);
  
  // Start the volume tracking system
  startVolumeTracking();
});
