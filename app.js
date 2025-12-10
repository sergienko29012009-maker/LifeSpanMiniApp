// ======================
// CONFIG
// ======================

// Если backend и фронт на одном домене (Render / Vercel с Node)
const BACKEND_BASE_URL = "/api";

// ======================
// HELPERS: LocalStorage
// ======================

const LS_KEYS = {
  profile: "ls_profile",
  diary: "ls_diary",
  notifications: "ls_notifications",
  challenges: "ls_challenges",
};

function saveToLS(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    console.error("localStorage save error", e);
  }
}

function loadFromLS(key, defaultValue) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return defaultValue;
    return JSON.parse(raw);
  } catch (e) {
    console.error("localStorage load error", e);
    return defaultValue;
  }
}

function todayISO() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

// ======================
// BACKEND API
// ======================

async function apiPost(path, body) {
  try {
    const res = await fetch(`${BACKEND_BASE_URL}${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    return await res.json();
  } catch (e) {
    console.warn("API error", e);
    return { ok: false, error: e.message };
  }
}

// ======================
// UI INITIALIZATION
// ======================

document.addEventListener("DOMContentLoaded", () => {
  const onboardingScreen = document.getElementById("onboarding-screen");
  const mainScreen = document.getElementById("main-screen");
  const onboardingForm = document.getElementById("onboarding-form");

  const diaryTab = document.getElementById("diary-tab");
  const diaryForm = document.getElementById("diary-form");
  const diaryRecommendation = document.getElementById("diary-recommendation");

  const notificationsForm = document.getElementById("notifications-form");
  const notificationsStatus = document.getElementById("notifications-status");

  const challengesList = document.getElementById("challenges-list");

  const profileView = document.getElementById("profile-view");
  const resetProfileBtn = document.getElementById("reset-profile");

  const tabs = document.querySelectorAll(".tab-btn");

  // Init Telegram theme (если доступно)
  try {
    const tg = window.Telegram && window.Telegram.WebApp;
    if (tg && tg.expand) {
      tg.expand();
    }
  } catch (e) {
    console.log("Telegram WebApp not available, running in browser mode");
  }

  // ---- Onboarding vs Main ----
  const existingProfile = loadFromLS(LS_KEYS.profile, null);
  if (existingProfile) {
    onboardingScreen.classList.add("hidden");
    mainScreen.classList.remove("hidden");
    mainScreen.classList.add("active");
    renderProfile(existingProfile);
    initDiaryPills();
    initChallenges(challengesList);
    initDiaryFromStorage();
    initNotificationsForm();
  } else {
    onboardingScreen.classList.remove("hidden");
    onboardingScreen.classList.add("active");
    mainScreen.classList.add("hidden");
  }

  // ---- Onboarding submit ----
  onboardingForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    const age = Number(document.getElementById("age").value);
    const gender = document.getElementById("gender").value;
    const weight = Number(document.getElementById("weight").value);
    const height = Number(document.getElementById("height").value);
    const activity = document.getElementById("activity").value;
    const goal = document.getElementById("goal").value;

    const profile = { age, gender, weight, height, activity, goal };
    saveToLS(LS_KEYS.profile, profile);

    // Отправка на backend
    apiPost("/profile", {
      profile,
      createdAt: new Date().toISOString(),
    });

    onboardingScreen.classList.add("hidden");
    mainScreen.classList.remove("hidden");
    mainScreen.classList.add("active");

    renderProfile(profile);
    initDiaryPills();
    initChallenges(challengesList);
    initDiaryFromStorage();
    initNotificationsForm();
  });

  // ---- Tabs ----
  tabs.forEach((btn) => {
    btn.addEventListener("click", () => {
      const tabId = btn.dataset.tab;

      tabs.forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");

      document.querySelectorAll(".tab").forEach((tab) => {
        tab.classList.remove("active");
      });
      const activeTab = document.getElementById(tabId);
      if (activeTab) activeTab.classList.add("active");
    });
  });

  // ---- Diary pills selection ----
  function initDiaryPills() {
    document.querySelectorAll(".pill-row").forEach((row) => {
      row.addEventListener("click", (e) => {
        const target = e.target;
        if (target.tagName.toLowerCase() !== "button") return;
        row.querySelectorAll("button").forEach((btn) => {
          btn.classList.remove("selected");
        });
        target.classList.add("selected");
      });
    });

    // Sync range label
    const moodInput = document.getElementById("mood");
    const moodValue = document.getElementById("mood-value");
    moodInput.addEventListener("input", () => {
      moodValue.textContent = moodInput.value;
    });
  }

  // ---- Diary submit ----
  diaryForm.addEventListener("submit", (e) => {
    e.preventDefault();

    const dateKey = todayISO();
    const sleep = getSelectedValue("sleep");
    const mood = Number(document.getElementById("mood").value);
    const stress = getSelectedValue("stress");
    const activity = getSelectedValue("activity");
    const nutrition = getSelectedValue("nutrition");

    if (!sleep || !stress || !activity || !nutrition) {
      showDiaryRecommendation(
        "Заполните, пожалуйста, все поля (сон, стресс, активность и питание)."
      );
      return;
    }

    const diary = loadFromLS(LS_KEYS.diary, {});
    diary[dateKey] = { sleep, mood, stress, activity, nutrition };
    saveToLS(LS_KEYS.diary, diary);

    // Отправка на backend
    apiPost("/diary", {
      date: dateKey,
      entry: diary[dateKey],
      sentAt: new Date().toISOString(),
    });

    const recommendationText = buildRecommendation(diary[dateKey]);
    showDiaryRecommendation(recommendationText);

    // Обновляем челленджи, завязанные на активности/сне/питании
    updateChallengesForToday(diary[dateKey]);
  });

  function getSelectedValue(fieldName) {
    const row = document.querySelector(`.pill-row[data-field="${fieldName}"]`);
    if (!row) return null;
    const selected = row.querySelector("button.selected");
    return selected ? selected.dataset.value : null;
  }

  function showDiaryRecommendation(text) {
    diaryRecommendation.textContent = text;
    diaryRecommendation.classList.remove("hidden");
  }

  function buildRecommendation(entry) {
    const chunks = [];

    // Сон
    if (entry.sleep === "bad") {
      chunks.push(
        "Сегодня сон был неидеальным — постарайтесь лечь пораньше и за час до сна уменьшить свет и гаджеты."
      );
    } else if (entry.sleep === "ok") {
      chunks.push(
        "Сон в норме. Чтобы улучшить качество, попробуйте зафиксировать стабильное время отхода ко сну."
      );
    } else {
      chunks.push(
        "Отличный сон! Продолжайте держать режим — это фундамент энергии и долголетия."
      );
    }

    // Самочувствие
    if (entry.mood <= 2) {
      chunks.push(
        "Самочувствие низкое — стоит добавить лёгкую прогулку и немного движения, это мягко поднимает тонус."
      );
    } else if (entry.mood === 3) {
      chunks.push(
        "Самочувствие среднее — уделите внимание воде и коротким перерывам в течение дня."
      );
    } else {
      chunks.push(
        "Вы чувствуете себя хорошо — используйте этот ресурс, но не забывайте про отдых."
      );
    }

    // Стресс
    if (entry.stress === "high") {
      chunks.push(
        "Стресс высокий — попробуйте 3–5 минут спокойного дыхания: вдох 4 секунды, выдох 6 секунд."
      );
    } else if (entry.stress === "medium") {
      chunks.push(
        "Стресс средний — сделайте короткую разминку или небольшую прогулку, это помогает разгрузить голову."
      );
    } else {
      chunks.push("Стресс низкий — отлично! Сохраните этот уровень, не перегружая день задачами.");
    }

    // Активность
    if (entry.activity === "0-3k") {
      chunks.push(
        "Шагов мало — добавьте 10–15 минут ходьбы вечером, это уже заметно влияет на здоровье."
      );
    } else if (entry.activity === "3-7k") {
      chunks.push(
        "Неплохая активность — до цели долголетия можно добавить ещё одну короткую прогулку."
      );
    } else {
      chunks.push("Вы отлично двигаетесь — 7k+ шагов в день сильно поддерживают сердечно-сосудистую систему.");
    }

    // Питание
    if (entry.nutrition === "overate") {
      chunks.push(
        "Сегодня переели — сделайте ставку на более лёгкий ужин и больше воды, чтобы разгрузить организм."
      );
    } else if (entry.nutrition === "avg") {
      chunks.push(
        "Питание среднее — добавьте порцию овощей/зелени и постарайтесь не есть за 2–3 часа до сна."
      );
    } else {
      chunks.push(
        "Питание под контролем — сбалансированная еда прямо влияет на уровень энергии и качество сна."
      );
    }

    return chunks.join(" ");
  }

  function initDiaryFromStorage() {
    const diary = loadFromLS(LS_KEYS.diary, {});
    const today = diary[todayISO()];
    if (!today) return;

    // Восстанавливаем UI
    selectPill("sleep", today.sleep);
    selectPill("stress", today.stress);
    selectPill("activity", today.activity);
    selectPill("nutrition", today.nutrition);

    const moodInput = document.getElementById("mood");
    const moodValue = document.getElementById("mood-value");
    moodInput.value = today.mood;
    moodValue.textContent = today.mood;
  }

  function selectPill(fieldName, value) {
    const row = document.querySelector(`.pill-row[data-field="${fieldName}"]`);
    if (!row) return;
    row.querySelectorAll("button").forEach((b) => {
      b.classList.toggle("selected", b.dataset.value === value);
    });
  }

  // ======================
  // Notifications
  // ======================

  function initNotificationsForm() {
    const notifData = loadFromLS(LS_KEYS.notifications, {
      water: "normal",
      stretch: "normal",
      walk: "normal",
      sleep: "rare",
      diary: "normal",
    });

    Array.from(notificationsForm.elements).forEach((el) => {
      if (el.tagName.toLowerCase() === "select" && notifData[el.name]) {
        el.value = notifData[el.name];
      }
    });
  }

  notificationsForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    const data = {};
    Array.from(notificationsForm.elements).forEach((el) => {
      if (el.tagName.toLowerCase() === "select") {
        data[el.name] = el.value;
      }
    });

    saveToLS(LS_KEYS.notifications, data);

    // Отправка на backend
    const result = await apiPost("/notifications", {
      preferences: data,
      updatedAt: new Date().toISOString(),
    });

    notificationsStatus.textContent =
      "Настройки напоминаний сохранены. В боте можно настроить реальные уведомления на основе этих предпочтений.";
    notificationsStatus.classList.remove("hidden");
  });

  // ======================
  // Challenges
  // ======================

  const DEFAULT_CHALLENGES = [
    {
      id: "steps-7",
      title: "10 000 шагов — 7 дней",
      description: "Каждый день делайте не менее 10 000 шагов.",
      totalDays: 7,
      type: "steps",
    },
    {
      id: "sleep-5",
      title: "Ложиться до 23:00 — 5 дней",
      description: "Ложитесь спать до 23:00 подряд в течение 5 дней.",
      totalDays: 5,
      type: "sleep",
    },
    {
      id: "sugar-3",
      title: "Без сладкого — 3 дня",
      description: "Избегайте сладкого и десертов 3 дня подряд.",
      totalDays: 3,
      type: "sugar",
    },
  ];

  function initChallenges(container) {
    let challenges = loadFromLS(LS_KEYS.challenges, null);
    if (!challenges) {
      challenges = DEFAULT_CHALLENGES.map((ch) => ({
        ...ch,
        progressDates: [],
      }));
      saveToLS(LS_KEYS.challenges, challenges);
    }

    renderChallenges(container, challenges);
  }

  function renderChallenges(container, challenges) {
    container.innerHTML = "";

    const today = todayISO();

    challenges.forEach((challenge) => {
      const item = document.createElement("div");
      item.className = "challenge-item";

      const header = document.createElement("div");
      header.className = "challenge-header";

      const title = document.createElement("div");
      title.className = "challenge-title";
      title.textContent = challenge.title;

      const meta = document.createElement("div");
      meta.className = "challenge-meta";
      meta.textContent = `${challenge.progressDates.length}/${challenge.totalDays} дней`;

      header.appendChild(title);
      header.appendChild(meta);

      const desc = document.createElement("div");
      desc.className = "challenge-meta";
      desc.textContent = challenge.description;

      const progressBar = document.createElement("div");
      progressBar.className = "challenge-progress-bar";
      const progressInner = document.createElement("div");
      progressInner.className = "challenge-progress-inner";
      const pct =
        (Math.min(challenge.progressDates.length, challenge.totalDays) /
          challenge.totalDays) *
        100;
      progressInner.style.width = `${pct}%`;
      progressBar.appendChild(progressInner);

      const footer = document.createElement("div");
      footer.className = "challenge-footer";

      const label = document.createElement("label");
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = challenge.progressDates.includes(today);
      const labelText = document.createElement("span");
      labelText.textContent = "Сегодня выполнено";

      label.appendChild(checkbox);
      label.appendChild(labelText);

      const status = document.createElement("div");
      status.className = "challenge-status";
      if (challenge.progressDates.length >= challenge.totalDays) {
        status.textContent = "Завершён 🎉";
        status.classList.add("completed");
      } else {
        status.textContent = "В процессе";
      }

      footer.appendChild(label);
      footer.appendChild(status);

      item.appendChild(header);
      item.appendChild(desc);
      item.appendChild(progressBar);
      item.appendChild(footer);

      // Checkbox handler
      checkbox.addEventListener("change", () => {
        let chList = loadFromLS(LS_KEYS.challenges, []);
        const idx = chList.findIndex((c) => c.id === challenge.id);
        if (idx === -1) return;

        const current = chList[idx];
        const hasToday = current.progressDates.includes(today);

        if (checkbox.checked && !hasToday) {
          current.progressDates.push(today);
        } else if (!checkbox.checked && hasToday) {
          current.progressDates = current.progressDates.filter(
            (d) => d !== today
          );
        }

        chList[idx] = current;
        saveToLS(LS_KEYS.challenges, chList);
        renderChallenges(container, chList);
      });

      container.appendChild(item);
    });
  }

  function updateChallengesForToday(entry) {
    let challenges = loadFromLS(LS_KEYS.challenges, []);
    if (!challenges.length) return;

    const today = todayISO();

    challenges = challenges.map((c) => {
      let meetsToday = false;

      if (c.type === "steps") {
        // Считаем, что челлендж выполняется, если активность 7k+
        if (entry.activity === "7k+") meetsToday = true;
      } else if (c.type === "sleep") {
        // В MVP считаем, что хороший сон = выполнение челленджа по сну
        if (entry.sleep === "great") meetsToday = true;
      } else if (c.type === "sugar") {
        // Если не переел — условно засчитываем отсутствие сладкого
        if (entry.nutrition === "good") meetsToday = true;
      }

      if (meetsToday && !c.progressDates.includes(today)) {
        c.progressDates.push(today);
      }

      return c;
    });

    saveToLS(LS_KEYS.challenges, challenges);
    renderChallenges(challengesList, challenges);
  }

  // ======================
  // Profile
  // ======================

  function renderProfile(profile) {
    if (!profileView) return;

    const bmi = calcBMI(profile.weight, profile.height);
    const bmiText = bmi ? `${bmi.toFixed(1)}` : "—";

    profileView.innerHTML = `
      <div class="profile-row">
        <span>Возраст</span>
        <span>${profile.age}</span>
      </div>
      <div class="profile-row">
        <span>Пол</span>
        <span>${translateGender(profile.gender)}</span>
      </div>
      <div class="profile-row">
        <span>Вес</span>
        <span>${profile.weight} кг</span>
      </div>
      <div class="profile-row">
        <span>Рост</span>
        <span>${profile.height} см</span>
      </div>
      <div class="profile-row">
        <span>Активность</span>
        <span>${translateActivity(profile.activity)}</span>
      </div>
      <div class="profile-row">
        <span>Цель</span>
        <span>${translateGoal(profile.goal)}</span>
      </div>
      <div class="profile-row">
        <span>ИМТ</span>
        <span>${bmiText}</span>
      </div>
    `;
  }

  function calcBMI(weight, heightCm) {
    if (!weight || !heightCm) return null;
    const h = heightCm / 100;
    if (!h) return null;
    return weight / (h * h);
  }

  function translateGender(g) {
    if (g === "male") return "Мужской";
    if (g === "female") return "Женский";
    return "Другое";
  }

  function translateActivity(a) {
    if (a === "low") return "Низкий";
    if (a === "medium") return "Средний";
    if (a === "high") return "Высокий";
    return "—";
  }

  function translateGoal(g) {
    if (g === "weight_loss") return "Снижение веса";
    if (g === "sleep") return "Улучшение сна";
    if (g === "energy") return "Повышение энергии";
    if (g === "stress") return "Снижение стресса";
    return "—";
  }

  // ---- Reset profile ----
  resetProfileBtn.addEventListener("click", () => {
    if (!confirm("Точно сбросить профиль и данные?")) return;
    Object.values(LS_KEYS).forEach((k) => localStorage.removeItem(k));
    location.reload();
  });
});