const express = require("express");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;
const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const CHAT_ID = process.env.TELEGRAM_CHAT_ID;

if (!BOT_TOKEN || !CHAT_ID) {
  console.error("Set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID environment variables.");
  process.exit(1);
}

app.use(helmet());
app.use(express.json({ limit: "10kb" }));
app.use(express.static(path.join(__dirname, "public")));

const submitLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Слишком много попыток. Попробуйте позже." }
});

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, ch => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[ch]);
}

app.post("/api/submit", submitLimiter, async (req, res) => {
  try {
    const { name, inn, phone, consent, website } = req.body || {};

    // Honeypot field: bots tend to fill hidden inputs.
    if (website) return res.json({ ok: true });

    if (consent !== true ||
        typeof name !== "string" || name.trim().length < 2 || name.length > 120 ||
        typeof inn !== "string" || !/^\d{10}(\d{2})?$/.test(inn) ||
        typeof phone !== "string" || !/^[+()\d\s-]{7,25}$/.test(phone)) {
      return res.status(400).json({ error: "Проверьте правильность заполнения полей." });
    }

    const message = [
      "📝 <b>Новая анкета</b>",
      "",
      `<b>ФИО:</b> ${escapeHtml(name.trim())}`,
      `<b>ИНН:</b> ${escapeHtml(inn)}`,
      `<b>Телефон:</b> ${escapeHtml(phone.trim())}`
    ].join("\n");

    const tgResponse = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: CHAT_ID, text: message, parse_mode: "HTML" })
    });

    const result = await tgResponse.json();
    if (!tgResponse.ok || !result.ok) {
      console.error("Telegram delivery failed; status:", tgResponse.status);
      return res.status(502).json({ error: "Не удалось отправить анкету. Попробуйте позже." });
    }

    return res.json({ ok: true });
  } catch (error) {
    console.error("Submission error:", error.message);
    return res.status(500).json({ error: "Внутренняя ошибка. Попробуйте позже." });
  }
});

app.listen(PORT, () => console.log(`Questionnaire server listening on port ${PORT}`));
