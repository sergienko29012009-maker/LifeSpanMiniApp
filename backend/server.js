// backend/server.js
const express = require("express");
const path = require("path");
const cors = require("cors");

const app = express();
const PORT = process.env.PORT || 3000;

// In-memory storage (MVP, для реального проекта заменить на БД)
let profiles = [];
let diaryEntries = [];
let notificationPrefs = [];
let challengeUpdates = [];

app.use(cors());
app.use(express.json());

// Отдаём статику фронтенда (если деплой как монолитный Node-сервис)
const publicDir = path.join(__dirname, "..");
app.use(express.static(publicDir));

app.get("/", (req, res) => {
  res.sendFile(path.join(publicDir, "index.html"));
});

// API: профиль
app.post("/api/profile", (req, res) => {
  const { profile, createdAt } = req.body || {};
  if (!profile) {
    return res.status(400).json({ ok: false, error: "No profile provided" });
  }
  profiles.push({ profile, createdAt: createdAt || new Date().toISOString() });
  console.log("New profile:", profile);
  return res.json({ ok: true });
});

// API: дневник
app.post("/api/diary", (req, res) => {
  const { date, entry, sentAt } = req.body || {};
  if (!date || !entry) {
    return res.status(400).json({ ok: false, error: "No diary entry provided" });
  }
  diaryEntries.push({ date, entry, sentAt: sentAt || new Date().toISOString() });
  console.log("Diary entry:", date, entry);
  return res.json({ ok: true });
});

// API: уведомления
app.post("/api/notifications", (req, res) => {
  const { preferences, updatedAt } = req.body || {};
  if (!preferences) {
    return res
      .status(400)
      .json({ ok: false, error: "No notification preferences provided" });
  }
  notificationPrefs.push({
    preferences,
    updatedAt: updatedAt || new Date().toISOString(),
  });
  console.log("Notification preferences:", preferences);
  return res.json({ ok: true });
});

// API: челленджи (опционально)
app.post("/api/challenges", (req, res) => {
  const { data, updatedAt } = req.body || {};
  if (!data) {
    return res
      .status(400)
      .json({ ok: false, error: "No challenge data provided" });
  }
  challengeUpdates.push({ data, updatedAt: updatedAt || new Date().toISOString() });
  console.log("Challenge update:", data);
  return res.json({ ok: true });
});

app.listen(PORT, () => {
  console.log(`LifeSpan backend running on port ${PORT}`);
});