require("dotenv").config();

const express = require("express");
const path = require("path");

const app = express();
app.use(express.json({ limit: "10kb" }));
app.use(express.static(path.join(__dirname, "public")));

const PORT = Number(process.env.PORT || 3000);
const MODE = process.env.SMS_MODE === "twilio" ? "twilio" : "simulate";
const allowedNumbers = new Set(
  String(process.env.ALLOWED_NUMBERS || "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean)
);

const events = [];
const realSendTimes = [];
const perNumberSendTimes = new Map();

function validE164(value) {
  return typeof value === "string" && /^\+[1-9]\d{7,14}$/.test(value);
}

function cleanOldTimes(times, windowMs) {
  const cutoff = Date.now() - windowMs;
  while (times.length && times[0] < cutoff) times.shift();
}

function addEvent(event) {
  events.unshift({ id: Date.now() + Math.random(), at: new Date().toISOString(), ...event });
  if (events.length > 100) events.length = 100;
}

app.get("/api/status", (_req, res) => {
  cleanOldTimes(realSendTimes, 60 * 60 * 1000);
  res.json({
    mode: MODE,
    realSendsLastHour: realSendTimes.length,
    recentEvents: events.slice(0, 25),
    realSendingEnabled: MODE === "twilio"
  });
});

app.post("/api/simulate", (req, res) => {
  const count = Number(req.body?.count ?? 1);
  const to = req.body?.to || "+79990000000";
  if (!validE164(to)) return res.status(400).json({ error: "Use a valid E.164 test number." });
  if (!Number.isInteger(count) || count < 1 || count > 20) {
    return res.status(400).json({ error: "Simulation count must be between 1 and 20." });
  }

  for (let i = 0; i < count; i++) {
    addEvent({ type: "SIMULATED", to, status: "delivered_mock", message: "Mock OTP event — no SMS was sent." });
  }
  res.json({ ok: true, simulated: count, note: "Simulation only: no message left this server." });
});

app.post("/api/send", async (req, res) => {
  const { to, message } = req.body || {};
  if (MODE !== "twilio") return res.status(403).json({ error: "Real sending is disabled. Set SMS_MODE=twilio locally to enable a permitted test." });
  if (!validE164(to)) return res.status(400).json({ error: "Destination must be a valid E.164 number." });
  if (!allowedNumbers.has(to)) return res.status(403).json({ error: "Destination is not on the explicit allowlist." });
  if (typeof message !== "string" || !message.trim() || message.length > 500) {
    return res.status(400).json({ error: "Message must contain 1–500 characters." });
  }

  cleanOldTimes(realSendTimes, 60 * 60 * 1000);
  const numberTimes = perNumberSendTimes.get(to) || [];
  cleanOldTimes(numberTimes, 60 * 60 * 1000);
  if (realSendTimes.length >= 10) return res.status(429).json({ error: "Hourly account safety limit reached (10)." });
  if (numberTimes.length >= 3) return res.status(429).json({ error: "Hourly destination safety limit reached (3)." });

  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_FROM_NUMBER;
  if (!sid || !token || !from) return res.status(503).json({ error: "Twilio credentials are not configured on this server." });

  try {
    const client = require("twilio")(sid, token);
    const result = await client.messages.create({ to, from, body: message.trim() });
    realSendTimes.push(Date.now());
    numberTimes.push(Date.now());
    perNumberSendTimes.set(to, numberTimes);
    addEvent({ type: "REAL_TEST", to, status: result.status, providerId: result.sid });
    res.json({ ok: true, status: result.status, providerId: result.sid });
  } catch (_error) {
    addEvent({ type: "REAL_TEST", to, status: "failed" });
    res.status(502).json({ error: "SMS provider rejected or failed the request. Check provider console and server logs." });
  }
});

app.listen(PORT, () => {
  console.log(`SMS Control Center listening on http://localhost:${PORT} (mode: ${MODE})`);
});
