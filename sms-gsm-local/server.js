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
const HOUR_MS = 60 * 60 * 1000;
const MAX_GLOBAL_PER_HOUR = 10;
const MAX_PER_NUMBER_PER_HOUR = 3;

function validNumber(v) {
  return typeof v === "string" && /^\\+[1-9]\\d{7,14}$/.test(v);
}
function record(event) {
  events.unshift({ at: new Date().toISOString(), ...event });
  if (events.length > 100) events.length = 100;
}
function trim(times, now = Date.now()) {
  const cutoff = now - HOUR_MS;
  while (times.length && times[0] <= cutoff) times.shift();
}
function reserveSlot(to, now = Date.now()) {
  trim(globalSends, now);
  for (const [number, timestamps] of sends) {
    trim(timestamps, now);
    if (timestamps.length === 0) sends.delete(number);
  }
  const perNumber = sends.get(to) || [];
  if (globalSends.length >= MAX_GLOBAL_PER_HOUR || perNumber.length >= MAX_PER_NUMBER_PER_HOUR) {
    return null;
  }
  // Reserve synchronously before any await, preventing concurrent requests bypassing limits.
  const reservation = { to, at: now };
  globalSends.push(now);
  perNumber.push(now);
  sends.set(to, perNumber);
  return reservation;
}
function rollbackSlot(reservation) {
  if (!reservation) return;
  const removeOne = list => {
    const index = list.indexOf(reservation.at);
    if (index !== -1) list.splice(index, 1);
  };
  removeOne(globalSends);
  const perNumber = sends.get(reservation.to);
  if (perNumber) {
    removeOne(perNumber);
    if (perNumber.length === 0) sends.delete(reservation.to);
  }
}
function runGammu(to, message) {
  return new Promise((resolve, reject) => {
    execFile(
      GAMMU_BIN,
      ["sendsms", "TEXT", to, "-unicode", "-text", message],
      { timeout: 25000, windowsHide: true, encoding: "utf8", maxBuffer: 16 * 1024 },
      (error, stdout, stderr) => {
        if (error) {
          const detail = String(stderr || stdout || error.message).trim().slice(0, 300);
          console.error("[gammu] submission failed:", detail);
          return reject(new Error("Gammu не смог передать сообщение модему. Проверь подключение и журнал сервера."));
        }
        // stderr may contain non-fatal diagnostics; the exit code is authoritative.
        const detail = String(stdout || stderr || "Команда Gammu завершилась успешно.").trim().slice(0, 300);
        resolve(detail || "Команда Gammu завершилась успешно.");
      }
    );
  });
}
app.get("/api/status", (_req, res) => {
  trim(globalSends);
  res.json({
    mode: MODE,
    modemSendingEnabled: MODE === "gammu",
    sentToModemLastHour: globalSends.length,
    recentEvents: events.slice(0, 30),
    limits: { perNumberPerHour: MAX_PER_NUMBER_PER_HOUR, totalPerHour: MAX_GLOBAL_PER_HOUR },
    note: "Успешная команда Gammu означает передачу SMS модему, но не подтверждает доставку на телефон."
  });
});
app.post("/api/send", async (req, res) => {
  const { to, message } = req.body || {};
  if (!validNumber(to)) return res.status(400).json({ error: "Укажи номер в международном формате, например +491234567890." });
  if (!allowed.has(to)) return res.status(403).json({ error: "Номер отсутствует в локальном ALLOWED_NUMBERS." });
  if (typeof message !== "string" || !message.trim() || message.length > 300) {
    return res.status(400).json({ error: "Текст должен содержать 1–300 символов." });
  }
  if (MODE !== "gammu") {
    record({ type: "SIMULATION", to, status: "not_sent", detail: "Симуляция: SMS не отправлялось." });
    return res.json({ ok: true, mode: MODE, submitted: false, status: "simulated_not_sent" });
  }
  const reservation = reserveSlot(to);
  if (!reservation) {
    return res.status(429).json({ error: "Достигнут тестовый лимит: 3 отправки на номер в час и 10 всего в час." });
  }
  try {
    const output = await runGammu(to, message.trim());
    record({ type: "GSM_MODEM", to, status: "submitted_to_modem", detail: output });
    res.json({ ok: true, submitted: true, status: "submitted_to_modem", detail: output });
  } catch (error) {
    rollbackSlot(reservation);
    record({ type: "GSM_MODEM", to, status: "failed", detail: error.message });
    res.status(502).json({ error: error.message });
  }
});
if (require.main === module) {
  app.listen(PORT, "127.0.0.1", () => {
    console.log(`Local GSM SMS console: http://127.0.0.1:${PORT} (mode: ${MODE})`);
  });
}
module.exports = { app, validNumber, trim, reserveSlot, rollbackSlot, sends, globalSends, events };
