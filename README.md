# EMS Backend Service (Telegram Proxy)

Dedicated backend API service for EMS CV Application Form to securely dispatch candidate interview applications to Telegram groups/channels.

## Features
- **Security**: Keeps Telegram Bot Token private.
- **Multi-target Delivery**: Dispatches submissions to multiple Telegram chat IDs concurrently.
- **Dual Support**: Can be hosted on Vercel as a Serverless function or on any Node.js server (Render, Railway, VPS).

## Setup
1. Create a `.env` file in root:
```env
TELEGRAM_BOT_TOKEN=your_telegram_bot_token
TELEGRAM_CHAT_IDS=chat_id_1,chat_id_2
PORT=3001
```

2. Run Locally:
```bash
npm start
```

## Endpoints
- `GET /` or `GET /api/send-telegram` : Health check status
- `POST /api/send-telegram` : Send application data to Telegram
