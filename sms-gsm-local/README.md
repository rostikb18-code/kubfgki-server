# Local GSM SMS Console

A small local control panel for a GSM USB modem/SIM connected to the computer running this server. It does not use Twilio or third-party registration forms.

## What the 159 archive contains
The supplied `159(1).zip` is a compiled Android package (manifest, DEX and assets), not a recoverable Android source project. Its `assets/services.json` contains old third-party registration endpoints and embedded session cookies. This project deliberately does not replay those requests or reuse those cookies.

## Requirements
- Node.js 20+
- A GSM USB modem with an active SIM, connected to this computer
- Gammu installed and configured for that modem (`gammu --identify` should work)
- A destination number you own or are authorized to test

The phone/computer public IP is not an SMS transport. The modem sends through the SIM and mobile operator. This server binds only to localhost.

## Run
1. Install and configure Gammu for the connected modem.
2. Copy `.env.example` to `.env`.
3. Set `SMS_MODE=gammu` and add your own test number to `ALLOWED_NUMBERS`.
4. Run `npm install`, then `npm start`.
5. Open `http://127.0.0.1:3000`.

Default mode is simulation. Real mode submits a single message when you press Send. Test limits: 3 messages per allowlisted number per hour and 10 total per hour. There is no auto-repeat, bulk mode, automated calling, or third-party website trigger.

## Status accuracy
A successful Gammu response means the modem accepted the SMS for transmission. It does not prove delivery to the recipient handset. Delivery receipts depend on modem, network and configuration and are not inferred by this panel.

## API
- `GET /api/status`
- `POST /api/send` with `{"to":"+491234567890","message":"Test message"}`

Keep `.env` private. Never commit modem credentials or SIM PINs.
