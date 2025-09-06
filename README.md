# LLP Volume Tracker

A real-time trading volume tracker for the Lighter Liquidity Pool (LLP) account using WebSocket connections and Express.js.

## Features

- **Real-time Volume Tracking**: Uses WebSocket to track new orders and trades instantly
- **24-Hour Reset**: Automatically resets volume every 24 hours at the same time
- **Live Updates**: Real-time updates via WebSocket to all connected clients
- **REST API**: RESTful endpoints for volume data, reset, and test functions
- **Persistent Data**: Volume data persists across server restarts
- **Modern UI**: Clean, responsive interface with real-time status indicators

## Installation

1. Install dependencies:
```bash
npm install
```

2. Start the server:
```bash
npm start
```

For development with auto-restart:
```bash
npm run dev
```

3. Open your browser and navigate to:
```
http://localhost:3000
```

## API Endpoints

### GET /api/volume
Returns current volume data:
```json
{
  "cumulativeVolume": 1250.50,
  "tradeCount": 15,
  "lastResetTime": 1703123456789,
  "isConnected": true,
  "lastUpdate": "2023-12-21T10:30:00.000Z",
  "timeUntilReset": "23:45:30",
  "status": "Live"
}
```

### POST /api/reset
Resets the volume counter to zero:
```json
{
  "message": "Volume reset successfully",
  "data": { ... }
}
```

### POST /api/test-trade
Simulates a test trade for testing purposes:
```json
{
  "message": "Test trade simulated",
  "data": { ... }
}
```

## WebSocket Events

The server broadcasts real-time updates to all connected clients:

```json
{
  "type": "volume_update",
  "data": {
    "cumulativeVolume": 1250.50,
    "tradeCount": 15,
    "lastResetTime": 1703123456789,
    "isConnected": true,
    "lastUpdate": "2023-12-21T10:30:00.000Z",
    "timeUntilReset": "23:45:30",
    "status": "Live"
  }
}
```

## Configuration

The LLP account address is configured in `server.js`:
```javascript
const LLP_ADDRESS = '0x0000000000000000000000000000000000000000';
```

## How It Works

1. **WebSocket Connection**: Connects to Lighter's WebSocket API at `wss://mainnet.zklighter.elliot.ai/stream`
2. **Order/Trade Subscription**: Subscribes to orders and trades for the specific LLP account
3. **Volume Calculation**: Adds volume based on order size and trade amount
4. **Real-time Broadcasting**: Broadcasts updates to all connected web clients
5. **24-Hour Reset**: Automatically resets volume every 24 hours using cron jobs

## File Structure

```
├── server.js              # Express server with WebSocket handling
├── package.json           # Dependencies and scripts
├── public/
│   ├── index.html         # Main HTML page
│   ├── client.js          # Client-side JavaScript
│   └── styles.css         # CSS styles
└── README.md              # This file
```

## Dependencies

- **express**: Web framework
- **ws**: WebSocket library
- **cors**: Cross-origin resource sharing
- **node-cron**: Cron job scheduling
- **nodemon**: Development auto-restart (dev dependency)

## Environment Variables

- `PORT`: Server port (default: 3000)

## License

MIT
