require("dotenv").config();
const express = require("express");
const path = require("node:path");
const { execFile } = require("node:child_process");

const app = express();
app.use(express.json({ limit: "4kb" }));
app.use(express.static(path.join(__dirname, "public")));

const PORT = Number(process.env.PORT || 3000);
const MODE = process.env.SMS_MODE === "gammu" ? "gammu" : "simulate";
const GAMMU_BIN = process.env.GAMMU_BIN || "gammu";
const allowed = new Set(String(process.env.ALLOWED_NUMBERS || "").split(",").map(x => x.trim()).filter(Boolean));
const events = [];
const sends = new Map();
const globalSends = [];

function validNumber(v) { return typeof v === "string" && /^\+[1-9]\d{7,14}$/.test(v); }
function record(event) {
  events.unshift({ at: new Date().toISOString(), ...event });
  if (events.length > 100) events.length = 100;
}
function trim(times) {
  const cutoff = Date.now() - 60 * 60 * 1000;
  while (times.length && times[0] < cutoff) times.shift();
}
function runGammu(to, message) {
  return new Promise((resolve, reject) => {
    execFile(GAMMU_BIN, ["sendsms", "TEXT", to, "-text", message], { timeout: 25000, windowsHide: true }, (error, stdout, stderr) => {
      if (error) return reject(new Error("Gammu could not submit the message to the modem."));
      resolve(String(stdout || stderr || "Accepted by local modem").slice(0, 500));
    });
  });
}
app.get("/api/status", (_req, res) => {
  trim(globalSends);
  res.json({
    mode: MODE,
    modemSendingEnabled: MODE === "gammu",
    sentToModemLastHour: globalSends.length,
    recentEvents: events.slice(0, 30),
    note: "A successful Gammu command means modem submission, not confirmed handset delivery."
  });
});
app.post("/api/send", async (req, res) => {
  const { to, message } = req.body || {};
  if (!validNumber(to)) return res.status(400).json({ error: "Укажи номер в формате +491234567890." });
  if (!allowed.has(to)) return res.status(403).json({ error: "Номер отсутствует в локальном ALLOWED_NUMBERS." });
  if (typeof message !== "string" || !message.trim() || message.length > 300) {
    return res.status(400).json({ error: "Текст должен содержать 1–300 символов." });
  }
  trim(globalSends);
  const perNumber = sends.get(to) || [];
  trim(perNumber);
  if (globalSends.length >= 10 || perNumber.length >= 3) {
    return res.status(429).json({ error: "Достигнут тестовый лимит: 10 отправок в час всего и 3 на номер в час." });
  }
  if (MODE !== "gammu") {
    record({ type: "SIMULATION", to, status: "not_sent", detail: "Симуляция: SMS не отправлялось." });
    return res.json({ ok: true, mode: MODE, submitted: false, status: "simulated_not_sent" });
  }
  try {
    const output = await runGammu(to, message.trim());
    const now = Date.now();
    globalSends.push(now); perNumber.push(now); sends.set(to, perNumber);
    record({ type: "GSM_MODEM", to, status: "submitted_to_modem", detail: output });
    res.json({ ok: true, submitted: true, status: "submitted_to_modem", detail: output });
  } catch (e) {
    record({ type: "GSM_MODEM", to, status: "failed", detail: e.message });
    res.status(502).json({ error: e.message });
  }
});
app.listen(PORT, "127.0.0.1", () => {
  console.log(`Local GSM SMS console: http://127.0.0.1:${PORT} (mode: ${MODE})`);
});
