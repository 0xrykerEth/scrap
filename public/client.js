// Client-side JavaScript for LLP Volume Tracker
const API_BASE = window.location.origin;

// DOM elements
const totalEl = document.getElementById('totalValue');
const countEl = document.getElementById('posCount');
const refreshEl = document.getElementById('refreshInfo');
const errorEl = document.getElementById('errorNotice');
const volumeChangeEl = document.getElementById('volumeChangeIndicator');
const connectionStatusEl = document.getElementById('connectionStatus');
const resetVolumeBtn = document.getElementById('resetVolumeBtn');
const testTradeBtn = document.getElementById('testTradeBtn');

// WebSocket connection
let ws = null;
let isConnected = false;

function formatUsd(num) {
  return new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(num);
}

function connectWebSocket() {
  try {
    ws = new WebSocket(`ws://${window.location.host}`);
    
    ws.onopen = function() {
      isConnected = true;
      console.log('Connected to server WebSocket');
      connectionStatusEl.textContent = 'Live';
      connectionStatusEl.style.background = 'rgba(16,185,129,0.12)';
      connectionStatusEl.style.border = '1px solid rgba(16,185,129,0.2)';
      connectionStatusEl.style.color = '#10b981';
    };
    
    ws.onmessage = function(event) {
      try {
        const data = JSON.parse(event.data);
        if (data.type === 'volume_update') {
          updateDisplay(data.data);
        }
      } catch (e) {
        console.error('Error parsing WebSocket message:', e);
      }
    };
    
    ws.onclose = function() {
      isConnected = false;
      console.log('Disconnected from server WebSocket');
      connectionStatusEl.textContent = 'Disconnected';
      connectionStatusEl.style.background = 'rgba(239,68,68,0.12)';
      connectionStatusEl.style.border = '1px solid rgba(239,68,68,0.2)';
      connectionStatusEl.style.color = '#ef4444';
      
      // Attempt to reconnect after 3 seconds
      setTimeout(connectWebSocket, 3000);
    };
    
    ws.onerror = function(error) {
      console.error('WebSocket error:', error);
      isConnected = false;
      connectionStatusEl.textContent = 'Error';
      connectionStatusEl.style.background = 'rgba(239,68,68,0.12)';
      connectionStatusEl.style.border = '1px solid rgba(239,68,68,0.2)';
      connectionStatusEl.style.color = '#ef4444';
    };
    
  } catch (error) {
    console.error('Failed to connect to WebSocket:', error);
    isConnected = false;
  }
}

function updateDisplay(data) {
  totalEl.textContent = '$' + formatUsd(data.cumulativeVolume || 0);
  countEl.textContent = data.tradeCount || 0;
  
  if (data.status === 'Live') {
    refreshEl.textContent = `Live | Reset in: ${data.timeUntilReset} | Last update: ${new Date(data.lastUpdate).toLocaleTimeString()}`;
  } else {
    refreshEl.textContent = `Disconnected | Last update: ${new Date(data.lastUpdate).toLocaleTimeString()}`;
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

async function fetchVolumeData() {
  try {
    const response = await fetch(`${API_BASE}/api/volume`);
    const data = await response.json();
    updateDisplay(data);
  } catch (error) {
    console.error('Failed to fetch volume data:', error);
    errorEl.hidden = false;
    errorEl.textContent = 'Failed to fetch volume data: ' + error.message;
  }
}

async function resetVolume() {
  try {
    const response = await fetch(`${API_BASE}/api/reset`, { method: 'POST' });
    const data = await response.json();
    
    if (response.ok) {
      updateDisplay(data.data);
      showVolumeChange(0);
      volumeChangeEl.textContent = 'Volume Reset!';
      volumeChangeEl.style.background = 'rgba(239,68,68,0.12)';
      volumeChangeEl.style.border = '1px solid rgba(239,68,68,0.2)';
      volumeChangeEl.style.color = '#ef4444';
      
      setTimeout(() => {
        volumeChangeEl.style.display = 'none';
      }, 3000);
      
      console.log('Volume reset successfully');
    }
  } catch (error) {
    console.error('Failed to reset volume:', error);
    errorEl.hidden = false;
    errorEl.textContent = 'Failed to reset volume: ' + error.message;
  }
}

async function testTrade() {
  try {
    const response = await fetch(`${API_BASE}/api/test-trade`, { method: 'POST' });
    const data = await response.json();
    
    if (response.ok) {
      updateDisplay(data.data);
      showVolumeChange(data.data.cumulativeVolume);
      console.log('Test trade simulated successfully');
    }
  } catch (error) {
    console.error('Failed to simulate test trade:', error);
    errorEl.hidden = false;
    errorEl.textContent = 'Failed to simulate test trade: ' + error.message;
  }
}

// Initialize when page loads
document.addEventListener('DOMContentLoaded', function() {
  // Add button event listeners
  if (resetVolumeBtn) resetVolumeBtn.addEventListener('click', resetVolume);
  if (testTradeBtn) testTradeBtn.addEventListener('click', testTrade);
  
  // Connect to WebSocket
  connectWebSocket();
  
  // Fetch initial data
  fetchVolumeData();
  
  // Set up periodic data refresh (every 30 seconds as backup)
  setInterval(fetchVolumeData, 30000);
});
