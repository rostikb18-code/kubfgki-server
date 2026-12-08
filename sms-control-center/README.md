# SMS Control Center (safe test edition)

This folder is an isolated SMS testing utility. It does not automate third-party registrations and cannot send messages to arbitrary numbers.

## Modes
- **Simulator (default):** creates mock delivery events; no SMS is sent.
- **Real SMS (optional):** one-at-a-time sends through Twilio, only to destinations explicitly listed in `ALLOWED_NUMBERS`. Use only numbers you own or have documented permission to test.

## Run locally
1. Install Node.js 20+.
2. Copy `.env.example` to `.env` and configure it.
3. Run `npm install`.
4. Run `npm start`.
5. Open http://localhost:3000.

The default mode is simulation. Never commit `.env` or provider credentials.

## Safety limits
- Real sending is disabled unless `SMS_MODE=twilio`.
- Destination must be in `ALLOWED_NUMBERS`.
- A maximum of 3 real messages per destination per hour and 10 real messages total per hour is enforced in memory.
- Batch testing is simulation-only and capped at 20 mock events.
- This is a development tool, not a production messaging platform. Limits reset when the server restarts; use a persistent store and provider-side controls before production use.

## API
- `GET /api/status` — current mode and counters.
- `POST /api/simulate` — create mock events. Body: `{"count":5,"to":"+79990000000"}`.
- `POST /api/send` — one real SMS in Twilio mode only. Body: `{"to":"+79990000000","message":"Test message"}`.

Real SMS requires a Twilio account, verified sender, explicit permission for the destination, and local environment variables. Provider terms and local laws apply.
