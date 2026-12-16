"use strict";

(() => {
  const STORAGE_KEY = "st_v10";
  const GOAL_KEY = "sg_v10";
  const TIMER_KEY = "stt_v11";
  const BASE_TITLE = document.title;
  const MAX_MINUTES = 1440;
  const DEFAULT_GOAL = 120;
  const DEFAULT_PRESET = 25;
  const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
  const ENCOURAGEMENTS = [
    [100, "🎉", "به هدفت رسیدی!"],
    [80, "🔥", "داری می‌ترکونی!"],
    [60, "💪", "عالی پیش میری!"],
    [40, "📚", "ادامه بده!"],
    [1, "🚀", "شروع خوبی بود!"],
    [0, "🎯", "شروع کن!"],
  ];
  const TRENDS = {
    up: "📈 رو به رشد",
    flat: "➖ ثابت",
    down: "📉 رو به کاهش",
  };
  const SORTERS = {
    subject: (a, b) => a.subject.localeCompare(b.subject, "fa"),
    minutes: (a, b) => a.minutes - b.minutes,
  };

  const faNumber = new Intl.NumberFormat("fa-IR");
  const faClock = new Intl.NumberFormat("fa-IR", {
    minimumIntegerDigits: 2,
    useGrouping: false,
  });
  const $ = (id) => document.getElementById(id);

  const ui = {
    tableBody: $("tableBody"),
    weeklyGrid: $("weeklyGrid"),
    weeklySummary: $("weeklySummary"),
    coachBody: $("coachBody"),
    subjectList: $("subjectList"),
    toast: $("toast"),
    printArea: $("printArea"),
    subjectInput: $("subjectInput"),
    minutesInput: $("minutesInput"),
    noteInput: $("noteInput"),
    quickInput: $("quickInput"),
    goalInput: $("goalInput"),
    timerDisplay: $("timerDisplay"),
    timerSubject: $("timerSubject"),
    timerSubjectInput: $("timerSubjectInput"),
    timerStartBtn: $("timerStartBtn"),
    timerPauseBtn: $("timerPauseBtn"),
    customTimerInput: $("customTimerInput"),
  };

  const state = {
    items: [],
    goal: DEFAULT_GOAL,
    sortBy: "minutes",
    sortAsc: false,
    date: "",
    editing: "",
  };

  const timer = {
    id: "",
    preset: DEFAULT_PRESET,
    total: DEFAULT_PRESET * 60,
    remaining: DEFAULT_PRESET * 60,
    endAt: 0,
    running: false,
    started: false,
    handle: 0,
  };

  let toastHandle = 0;
  let audioContext = null;

  const el = (tag, { className, text, attrs } = {}, ...children) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    if (attrs) {
      for (const [name, value] of Object.entries(attrs)) {
        node.setAttribute(name, value);
      }
    }
    node.append(...children);
    return node;
  };

  const makeId = () =>
    Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  const todayISO = () => Analytics.toISODate(new Date());

  const sum = (values) => values.reduce((total, value) => total + value, 0);

  const readJSON = (key, fallback) => {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch {
      return fallback;
    }
  };

  const writeJSON = (key, value) => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  };

  const removeKey = (key) => {
    try {
      localStorage.removeItem(key);
    } catch {
      return;
    }
  };

  const toast = (message) => {
    ui.toast.textContent = message;
    ui.toast.classList.add("show");
    clearTimeout(toastHandle);
    toastHandle = setTimeout(() => ui.toast.classList.remove("show"), 2800);
  };

  const formatDuration = (minutes) => {
    const total = Math.round(minutes);
    if (total <= 0) return "۰ دقیقه";
    const hours = Math.floor(total / 60);
    const rest = total % 60;
    if (!hours) return `${faNumber.format(rest)} دقیقه`;
    if (!rest) return `${faNumber.format(hours)} ساعت`;
    return `${faNumber.format(hours)} ساعت و ${faNumber.format(rest)} دقیقه`;
  };

  const formatShortDate = (iso) =>
    Analytics.parseISODate(iso).toLocaleDateString("fa-IR", {
      month: "short",
      day: "numeric",
    });

  const formatFullDate = (date) =>
    date.toLocaleDateString("fa-IR", {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
    });

  const lastDays = (count) => {
    const now = new Date();
    return Array.from(
      { length: count },
      (_, index) =>
        new Date(
          now.getFullYear(),
          now.getMonth(),
          now.getDate() - (count - 1 - index),
        ),
    );
  };

  const groupByDate = (items) => {
    const groups = new Map();
    for (const item of items) {
      if (!groups.has(item.date)) groups.set(item.date, []);
      groups.get(item.date).push(item);
    }
    return groups;
  };

  const normalizeItem = (raw) => {
    if (!raw || typeof raw !== "object") return null;
    const subject =
      typeof raw.subject === "string"
        ? Analytics.cleanSubject(raw.subject).slice(0, 60)
        : "";
    const minutes = Math.round(Number(raw.minutes));
    if (
      !subject ||
      !(minutes > 0) ||
      minutes > MAX_MINUTES ||
      !ISO_DATE.test(raw.date)
    ) {
      return null;
    }
    const item = {
      id: typeof raw.id === "string" && raw.id ? raw.id : makeId(),
      subject,
      minutes,
      date: raw.date,
      note: typeof raw.note === "string" ? raw.note.slice(0, 200) : "",
      source: raw.source === "timer" ? "timer" : "manual",
    };
    if (Number.isFinite(raw.ts)) item.ts = raw.ts;
    return item;
  };

  const loadState = () => {
    const stored = readJSON(STORAGE_KEY, []);
    state.items = (Array.isArray(stored) ? stored : [])
      .map(normalizeItem)
      .filter(Boolean);
    const goal = Math.round(Number(readJSON(GOAL_KEY, DEFAULT_GOAL)));
    state.goal = goal > 0 ? goal : DEFAULT_GOAL;
  };

  const saveState = () => {
    if (!(writeJSON(STORAGE_KEY, state.items) && writeJSON(GOAL_KEY, state.goal))) {
      toast("ذخیره‌سازی انجام نشد؛ حافظه مرورگر پر یا غیرفعال است");
    }
  };

  const progressPercent = (minutes) =>
    minutes > 0
      ? Math.min(100, Math.max(1, Math.round((minutes / state.goal) * 100)))
      : 0;

  const sortItems = (items) => {
    const direction = state.sortAsc ? 1 : -1;
    const compare = SORTERS[state.sortBy];
    return [...items].sort((a, b) => direction * compare(a, b));
  };

  const bindUnitToggle = (container, onChange) => {
    container.addEventListener("click", (event) => {
      const button = event.target.closest(".unit-btn");
      if (!button) return;
      container
        .querySelectorAll(".unit-btn")
        .forEach((other) => {
          other.classList.toggle("active", other === button);
          other.setAttribute("aria-pressed", String(other === button));
        });
      onChange(button.dataset.unit);
    });
  };

  const createUnitField = (input, toggle, minuteStep) => {
    const field = { unit: "min" };
    const toHours = (minutes) => Math.max(0.1, Math.round(minutes / 6) / 10);

    toggle.querySelectorAll(".unit-btn").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.classList.contains("active")));
    });

    bindUnitToggle(toggle, (next) => {
      const value = parseFloat(input.value);
      if (Number.isFinite(value) && next !== field.unit) {
        const minutes = field.unit === "hour" ? value * 60 : value;
        input.value = next === "hour" ? toHours(minutes) : Math.max(1, Math.round(minutes));
      }
      input.step = next === "hour" ? "0.1" : String(minuteStep);
      field.unit = next;
    });

    field.minutes = () => {
      const value = parseFloat(input.value);
      if (!(value > 0)) return NaN;
      return Math.round(field.unit === "hour" ? value * 60 : value);
    };

    field.set = (minutes) => {
      input.value = field.unit === "hour" ? toHours(minutes) : minutes;
    };

    return field;
  };

  const minutesField = createUnitField(ui.minutesInput, $("unitToggle"), 1);
  const goalField = createUnitField(ui.goalInput, $("goalUnitToggle"), 5);

  const renderStats = () => {
    const today = todayISO();
    const todayMinutes = Analytics.minutesOn(state.items, today);
    const percent = progressPercent(todayMinutes);
    const best = Analytics.bestDay(state.items);
    const [, emoji, message] = ENCOURAGEMENTS.find(([min]) => percent >= min);

    $("streakDays").textContent = faNumber.format(
      Analytics.streak(state.items, today),
    );
    $("bestDay").textContent = best
      ? `${formatShortDate(best.date)} (${formatDuration(best.minutes)})`
      : "-";
    $("totalStudy").textContent = formatDuration(
      sum(state.items.map((item) => item.minutes)),
    );
    $("progressPercent").textContent = `${faNumber.format(percent)}٪`;
    $("progressBar").style.width = `${percent}%`;
    $("progressTrack").setAttribute("aria-valuenow", String(percent));
    $("progressText").textContent =
      `${formatDuration(todayMinutes)} / ${formatDuration(state.goal)}`;
    $("encouragementEmoji").textContent = emoji;
    $("encouragementText").textContent = message;
  };

  const emptyRow = () =>
    el(
      "tr",
      { className: "empty-row" },
      el(
        "td",
        { attrs: { colspan: "6" } },
        el("span", { className: "empty-icon", text: "📭" }),
        "هنوز درسی ثبت نشده",
      ),
    );

  const itemRow = (item, index) => {
    const row = el(
      "tr",
      {},
      el("td", { text: faNumber.format(index + 1) }),
      el("td", { className: "subject-cell", text: item.subject }),
      el("td", {}, el("strong", { text: formatDuration(item.minutes) })),
      el(
        "td",
        {},
        el("input", {
          className: "note-input-inline",
          attrs: {
            value: item.note,
            maxlength: "200",
            "aria-label": "یادداشت",
            "data-action": "note",
          },
        }),
      ),
      el(
        "td",
        {},
        el("span", {
          className: "date-badge",
          text: `📅 ${formatShortDate(item.date)}`,
        }),
      ),
      el(
        "td",
        {},
        el("button", {
          className: "btn btn-outline btn-xs",
          text: "✎",
          attrs: {
            type: "button",
            "aria-label": `ویرایش ${item.subject}`,
            "data-action": "edit",
          },
        }),
        el("button", {
          className: "btn btn-danger btn-xs",
          text: "✕",
          attrs: {
            type: "button",
            "aria-label": "حذف",
            "data-action": "delete",
          },
        }),
      ),
    );
    row.dataset.id = item.id;
    return row;
  };

  const renderDates = () => {
    const options = lastDays(60).reverse().map((date, index) =>
      el("option", {
        text: index === 0 ? "امروز" : index === 1 ? "دیروز" : formatFullDate(date),
        attrs: { value: Analytics.toISODate(date) },
      }),
    );
    const select = $("dateInput");
    select.replaceChildren(...options);
    if (!options.some((option) => option.value === state.date)) state.date = todayISO();
    select.value = state.date;
  };

  const renderToday = () => {
    const rows = sortItems(
      state.items.filter((item) => item.date === state.date),
    ).map(itemRow);
    ui.tableBody.replaceChildren(...(rows.length ? rows : [emptyRow()]));
    document.querySelectorAll("th[data-sort]").forEach((header) => {
      header.setAttribute(
        "aria-sort",
        header.dataset.sort === state.sortBy
          ? state.sortAsc
            ? "ascending"
            : "descending"
          : "none",
      );
    });
  };

  const weeklyDayNode = (date, entries, isToday) => {
    const total = sum(entries.map((item) => item.minutes));
    const bySubject = new Map();
    for (const item of entries) {
      const key = Analytics.subjectKey(item.subject);
      const current = bySubject.get(key) || { name: item.subject, minutes: 0 };
      current.minutes += item.minutes;
      bySubject.set(key, current);
    }
    const subjects = [...bySubject.values()].sort(
      (a, b) => b.minutes - a.minutes,
    );
    const fill = el("span");
    fill.style.height = `${Math.min(100, (total / state.goal) * 100)}%`;

    const node = el(
      "div",
      { className: `weekly-day${isToday ? " today" : ""}` },
      el("div", {
        className: "weekly-day-name",
        text: date.toLocaleDateString("fa-IR", { weekday: "short" }),
      }),
      el("div", {
        className: "weekly-day-date",
        text: date.toLocaleDateString("fa-IR", { day: "numeric" }),
      }),
      el("div", { className: "weekly-bar" }, fill),
    );

    for (const subject of subjects.slice(0, 3)) {
      node.append(
        el("div", {
          className: "weekly-subject",
          text: `📖 ${subject.name} · ${formatDuration(subject.minutes)}`,
          attrs: { title: `${subject.name}: ${formatDuration(subject.minutes)}` },
        }),
      );
    }
    if (subjects.length > 3) {
      node.append(
        el("div", {
          className: "weekly-subject",
          text: `+${faNumber.format(subjects.length - 3)} درس دیگر`,
        }),
      );
    }
    if (!subjects.length) {
      node.append(el("div", { className: "weekly-empty", text: "-" }));
    }
    node.append(
      el("div", {
        className: "weekly-total",
        text: total > 0 ? formatDuration(total) : "",
      }),
    );
    return node;
  };

  const renderWeekly = () => {
    const days = lastDays(7);
    const groups = groupByDate(state.items);
    const totals = days.map((date) =>
      sum((groups.get(Analytics.toISODate(date)) || []).map((i) => i.minutes)),
    );
    const activeDays = totals.filter((value) => value > 0).length;
    ui.weeklyGrid.replaceChildren(
      ...days.map((date, index) =>
        weeklyDayNode(
          date,
          groups.get(Analytics.toISODate(date)) || [],
          index === days.length - 1,
        ),
      ),
    );
    ui.weeklySummary.textContent = activeDays
      ? `مجموع هفته: ${formatDuration(sum(totals))} • میانگین روزهای فعال: ${formatDuration(sum(totals) / activeDays)}`
      : "در ۷ روز اخیر مطالعه‌ای ثبت نشده است.";
  };

  const coachCard = (title, ...children) =>
    el(
      "div",
      { className: "coach-card" },
      el("h3", { className: "coach-title", text: title }),
      ...children,
    );

  const coachText = (text) => el("p", { className: "coach-text", text });

  const forecastCard = (today) => {
    const title = "📈 پیش‌بینی و روند";
    const result = Analytics.forecast(state.items, today);
    if (!result) {
      return coachCard(
        title,
        coachText("برای پیش‌بینی، حداقل در ۳ روز از ۱۴ روز گذشته مطالعه ثبت کن."),
      );
    }
    const peak = Math.max(...result.totals, result.predicted, 1);
    const bars = [...result.totals, result.predicted].map((value, index, all) => {
      const bar = el("span", {
        className: index === all.length - 1 ? "spark-bar predicted" : "spark-bar",
        attrs: { title: formatDuration(value) },
      });
      bar.style.height = `${Math.max(4, Math.round((value / peak) * 100))}%`;
      return bar;
    });
    return coachCard(
      title,
      el(
        "div",
        {
          className: "spark",
          attrs: { role: "img", "aria-label": "نمودار ۱۴ روز اخیر و پیش‌بینی امروز" },
        },
        ...bars,
      ),
      coachText(`روند ۱۴ روز اخیر: ${TRENDS[result.trend]}`),
      coachText(
        `پیش‌بینی امروز: حدود ${formatDuration(result.predicted)} (میانگین روزانه ${formatDuration(result.average)})`,
      ),
    );
  };

  const goalCard = (today) => {
    const title = "🎯 هدف پیشنهادی";
    const suggested = Analytics.suggestGoal(state.items, today);
    if (!suggested) {
      return coachCard(
        title,
        coachText("بعد از ثبت مطالعه در ۳ روز مختلف، هدف مناسبت را پیشنهاد می‌دهم."),
      );
    }
    if (Math.abs(suggested - state.goal) < 5) {
      return coachCard(
        title,
        coachText(`هدف فعلی (${formatDuration(state.goal)}) با ریتم مطالعه‌ات هماهنگ است 👌`),
      );
    }
    return coachCard(
      title,
      coachText(
        `هدف پیشنهادی: ${formatDuration(suggested)} (میانه ۷ روز اخیر + ۱۰٪ رشد تدریجی)`,
      ),
      el("button", {
        className: "btn btn-primary btn-sm",
        text: "اعمال هدف",
        attrs: {
          type: "button",
          "data-action": "apply-goal",
          "data-minutes": String(suggested),
        },
      }),
    );
  };

  const reviewCard = (today) => {
    const title = "🧠 مرور هوشمند";
    const due = Analytics.reviewQueue(state.items, today).filter(
      (entry) => entry.retention < 0.75,
    );
    if (!due.length) {
      return coachCard(
        title,
        coachText(
          state.items.length
            ? "فعلاً درسی برای مرور عقب نیفتاده 👌"
            : "با ثبت چند درس، زمان مرور مناسب هر کدام را پیش‌بینی می‌کنم.",
        ),
      );
    }
    const rows = due.map((entry) => {
      const percent = Math.round(entry.retention * 100);
      const fill = el("span", { className: "retention-fill" });
      fill.style.width = `${percent}%`;
      return el(
        "div",
        { className: "review-row" },
        el(
          "div",
          { className: "review-info" },
          el("strong", { text: entry.subject }),
          el("small", {
            text: `${faNumber.format(entry.daysSince)} روز پیش • حفظ تخمینی ${faNumber.format(percent)}٪`,
          }),
        ),
        el("div", { className: "retention-track" }, fill),
        el("button", {
          className: "btn btn-outline btn-xs",
          text: "▶ مرور",
          attrs: {
            type: "button",
            "data-action": "review",
            "data-subject": entry.subject,
          },
        }),
      );
    });
    return coachCard(
      title,
      coachText("بر اساس منحنی فراموشی، وقت مرور این درس‌هاست:"),
      ...rows,
    );
  };

  const timeCard = () => {
    const best = Analytics.bestPartOfDay(state.items);
    return coachCard(
      "🕒 بهترین زمان مطالعه",
      coachText(
        best
          ? `بیشتر جلسات تایمرت در «${best.part}» بوده (${faNumber.format(Math.round(best.share * 100))}٪ زمان). درس‌های مهم را همان موقع بخوان.`
          : "با تایمر حداقل ۳ جلسه ثبت کن تا ساعت طلایی مطالعه‌ات را پیدا کنم.",
      ),
    );
  };

  const renderCoach = () => {
    const today = todayISO();
    ui.coachBody.replaceChildren(
      forecastCard(today),
      goalCard(today),
      reviewCard(today),
      timeCard(),
      el("p", {
        className: "coach-note",
        text: "🔒 تحلیل‌ها کاملاً روی دستگاه خودت انجام می‌شود و هیچ داده‌ای ارسال نمی‌شود.",
      }),
    );
  };

  const renderSubjectList = () => {
    const names = new Map();
    for (const item of state.items) {
      names.set(Analytics.subjectKey(item.subject), item.subject);
    }
    ui.subjectList.replaceChildren(
      ...[...names.values()]
        .slice(-30)
        .map((name) => el("option", { attrs: { value: name } })),
    );
  };

  const renderAll = () => {
    renderDates();
    renderStats();
    renderToday();
    renderWeekly();
    renderCoach();
    renderSubjectList();
    document.dispatchEvent(new CustomEvent("study:render", { detail: state.items }));
  };

  const addItem = ({
    subject,
    minutes,
    note = "",
    source = "manual",
    date = state.date,
    id = makeId(),
  }) => {
    state.items.push({
      id,
      subject,
      minutes,
      date,
      note,
      source,
      ts: Date.now(),
    });
    saveState();
    renderAll();
  };

  const endEdit = () => {
    state.editing = "";
    ui.subjectInput.value = "";
    ui.noteInput.value = "";
    minutesField.set(30);
    $("addButton").textContent = "＋ افزودن";
    $("cancelEditBtn").hidden = true;
  };

  const startEdit = (id) => {
    const item = state.items.find((entry) => entry.id === id);
    if (!item) return;
    state.editing = id;
    ui.subjectInput.value = item.subject;
    ui.noteInput.value = item.note;
    minutesField.set(item.minutes);
    $("addButton").textContent = "✓ ذخیره تغییرات";
    $("cancelEditBtn").hidden = false;
    ui.subjectInput.focus();
  };

  const addFromForm = () => {
    const subject = Analytics.cleanSubject(ui.subjectInput.value);
    const minutes = minutesField.minutes();
    if (!subject) return toast("نام درس را وارد کن");
    if (!(minutes > 0) || minutes > MAX_MINUTES) {
      return toast("مدت معتبر وارد کن (حداکثر ۲۴ ساعت)");
    }
    const note = ui.noteInput.value.trim();
    const edited = state.items.find((item) => item.id === state.editing);
    if (edited) {
      Object.assign(edited, { subject, minutes, note, date: state.date });
      saveState();
      toast("تغییرات ذخیره شد");
    } else {
      addItem({ subject, minutes, note });
    }
    endEdit();
    renderAll();
    ui.subjectInput.focus();
  };

  const addFromSentence = () => {
    const parsed = Analytics.parseQuickEntry(ui.quickInput.value);
    if (!parsed) {
      return toast("متوجه نشدم؛ مثلاً بنویس: «فیزیک ۴۵ دقیقه» یا «ریاضی دو ساعت و نیم»");
    }
    addItem({ ...parsed, note: "ثبت هوشمند" });
    ui.quickInput.value = "";
    toast(`✅ ${parsed.subject} — ${formatDuration(parsed.minutes)} ثبت شد`);
  };

  const deleteItem = (id) => {
    if (!confirm("حذف شود؟")) return;
    state.items = state.items.filter((item) => item.id !== id);
    saveState();
    renderAll();
  };

  const updateNote = (id, value) => {
    const item = state.items.find((entry) => entry.id === id);
    if (!item) return;
    item.note = value.trim().slice(0, 200);
    saveState();
  };

  const applyGoal = (minutes) => {
    state.goal = minutes;
    goalField.set(minutes);
    saveState();
    renderAll();
  };

  const setGoalFromInput = () => {
    const minutes = goalField.minutes();
    if (!(minutes > 0) || minutes > MAX_MINUTES) return toast("هدف معتبر وارد کن");
    applyGoal(minutes);
  };

  const clearAll = () => {
    if (!state.items.length) return;
    if (!confirm("مطمئنی می‌خوای پاک کنی؟ همه چی حتی هفتگی هم پاک میشه")) return;
    state.items = [];
    saveState();
    renderAll();
  };

  const switchTab = (tab) => {
    document.querySelectorAll(".tab-btn").forEach((button) => {
      const active = button.dataset.tab === tab;
      button.classList.toggle("active", active);
      button.setAttribute("aria-selected", String(active));
      button.tabIndex = active ? 0 : -1;
    });
    document
      .querySelectorAll(".tab-content")
      .forEach((panel) => panel.classList.toggle("active", panel.id === `tab-${tab}`));
  };

  const timerRemaining = () =>
    timer.running
      ? Math.max(0, Math.ceil((timer.endAt - Date.now()) / 1000))
      : timer.remaining;

  const persistTimer = () => {
    if (!timer.started) {
      removeKey(TIMER_KEY);
      return;
    }
    writeJSON(TIMER_KEY, {
      id: timer.id,
      subject: ui.timerSubjectInput.value.trim(),
      total: timer.total,
      remaining: timerRemaining(),
      endAt: timer.running ? timer.endAt : 0,
    });
  };

  const renderTimerSubject = () => {
    ui.timerSubject.textContent = ui.timerSubjectInput.value.trim() || "-";
  };

  const renderTimer = () => {
    const left = timerRemaining();
    const text = `${faClock.format(Math.floor(left / 60))}:${faClock.format(left % 60)}`;
    if (ui.timerDisplay.textContent !== text) ui.timerDisplay.textContent = text;
    const title = timer.running ? `${text} | ${BASE_TITLE}` : BASE_TITLE;
    if (document.title !== title) document.title = title;
  };

  const updateTimerButtons = () => {
    const hasSubject = ui.timerSubjectInput.value.trim() !== "";
    ui.timerStartBtn.disabled =
      !hasSubject || timer.running || timerRemaining() <= 0;
    ui.timerPauseBtn.disabled = !timer.running;
  };

  const ensureAudio = () => {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    audioContext = audioContext || new AudioCtx();
    if (audioContext.state === "suspended") audioContext.resume();
  };

  const playAlarm = () => {
    if (audioContext) {
      [440, 554, 659, 880].forEach((frequency, index) => {
        const oscillator = audioContext.createOscillator();
        const gain = audioContext.createGain();
        const start = audioContext.currentTime + index * 0.15;
        oscillator.type = "sine";
        oscillator.frequency.value = frequency;
        gain.gain.setValueAtTime(0.3, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.2);
        oscillator.connect(gain);
        gain.connect(audioContext.destination);
        oscillator.start(start);
        oscillator.stop(start + 0.2);
      });
    }
    navigator.vibrate?.([200, 100, 200]);
  };

  const resetTimer = () => {
    clearInterval(timer.handle);
    timer.running = false;
    timer.started = false;
    timer.total = timer.remaining = timer.preset * 60;
    persistTimer();
    renderTimer();
    updateTimerButtons();
  };

  const saveTimerSession = (minutes, auto) => {
    const id = `timer-${timer.id}`;
    const stored = readJSON(STORAGE_KEY, []);
    if (Array.isArray(stored) && stored.some((item) => item?.id === id)) {
      loadState();
      renderAll();
    } else {
      addItem({
        id,
        subject: Analytics.cleanSubject(ui.timerSubjectInput.value).slice(0, 60) || "بدون نام",
        minutes,
        note: auto ? "اتمام خودکار" : "از تایمر",
        source: "timer",
        date: todayISO(),
      });
    }
    ui.timerSubjectInput.value = "";
    renderTimerSubject();
    resetTimer();
  };

  const finishTimer = () => {
    const minutes = Math.round(timer.total / 60);
    playAlarm();
    document.dispatchEvent(new Event("study:timerdone"));
    saveTimerSession(minutes, true);
    ui.timerDisplay.textContent = "⏰ تمام!";
    setTimeout(renderTimer, 2000);
  };

  const tick = () => {
    if (!timer.running) return;
    if (timerRemaining() > 0) renderTimer();
    else finishTimer();
  };

  const startTimer = () => {
    if (!ui.timerSubjectInput.value.trim()) return toast("ابتدا نام درس را وارد کن");
    if (timer.running || timer.remaining <= 0) return;
    ensureAudio();
    if (!timer.started) timer.id = makeId();
    timer.endAt = Date.now() + timer.remaining * 1000;
    timer.running = true;
    timer.started = true;
    timer.handle = setInterval(tick, 250);
    persistTimer();
    renderTimer();
    updateTimerButtons();
  };

  const pauseTimer = () => {
    if (!timer.running) return;
    timer.remaining = timerRemaining();
    timer.running = false;
    clearInterval(timer.handle);
    persistTimer();
    renderTimer();
    updateTimerButtons();
  };

  const recordTimer = () => {
    if (!ui.timerSubjectInput.value.trim()) return toast("نام درس را وارد کن");
    const minutes = Math.round((timer.total - timerRemaining()) / 60);
    if (!timer.started || minutes <= 0) return toast("هنوز زمانی سپری نشده");
    saveTimerSession(minutes, false);
  };

  const setTimerPreset = (minutes) => {
    if (timer.started) return toast("ابتدا تایمر را بازنشانی یا ثبت کن");
    timer.preset = Math.min(600, Math.max(1, Math.round(minutes) || DEFAULT_PRESET));
    timer.total = timer.remaining = timer.preset * 60;
    ui.customTimerInput.value = timer.preset;
    document.querySelectorAll(".timer-preset-btn").forEach((button) => {
      const active = Number(button.dataset.min) === timer.preset;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    renderTimer();
    updateTimerButtons();
  };

  const restoreTimer = () => {
    const saved = readJSON(TIMER_KEY, null);
    if (!saved || !(saved.total > 0)) return;
    ui.timerSubjectInput.value = typeof saved.subject === "string" ? saved.subject : "";
    timer.preset = Math.max(1, Math.round(saved.total / 60));
    timer.total = saved.total;
    timer.id = saved.id || String(saved.endAt || saved.total);
    timer.running = false;
    clearInterval(timer.handle);
    timer.started = true;
    ui.customTimerInput.value = timer.preset;
    document.querySelectorAll(".timer-preset-btn").forEach((button) => {
      const active = Number(button.dataset.min) === timer.preset;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    if (saved.endAt) {
      const left = Math.ceil((saved.endAt - Date.now()) / 1000);
      timer.remaining = Math.max(0, left);
      if (left > 0) {
        timer.endAt = saved.endAt;
        timer.running = true;
        timer.handle = setInterval(tick, 250);
      } else {
        toast("تایمر قبلی تمام شده بود؛ می‌توانی «ثبت» بزنی");
      }
    } else {
      timer.remaining = Math.max(0, saved.remaining);
    }
    renderTimerSubject();
    renderTimer();
  };

  const syncTimer = () => {
    if (readJSON(TIMER_KEY, null)) {
      restoreTimer();
    } else if (timer.started) {
      clearInterval(timer.handle);
      timer.running = timer.started = false;
      timer.total = timer.remaining = timer.preset * 60;
      ui.timerSubjectInput.value = "";
    }
    renderTimerSubject();
    renderTimer();
    updateTimerButtons();
  };

  const reportTable = (entries) =>
    el(
      "table",
      {},
      el(
        "thead",
        {},
        el(
          "tr",
          {},
          ...["ردیف", "درس", "مدت", "یادداشت"].map((label) =>
            el("th", { text: label }),
          ),
        ),
      ),
      el(
        "tbody",
        {},
        ...entries.map((item, index) =>
          el(
            "tr",
            {},
            el("td", { text: faNumber.format(index + 1) }),
            el("td", { text: item.subject }),
            el("td", { text: formatDuration(item.minutes) }),
            el("td", { text: item.note }),
          ),
        ),
      ),
    );

  const buildTodayReport = (today) => {
    const entries = state.items
      .filter((item) => item.date === today)
      .sort((a, b) => b.minutes - a.minutes);
    if (!entries.length) return null;
    return [
      el("h1", { text: "گزارش مطالعه امروز" }),
      el("p", { className: "report-date", text: formatFullDate(new Date()) }),
      reportTable(entries),
      el("p", {
        className: "report-total",
        text: `مجموع کل: ${formatDuration(sum(entries.map((item) => item.minutes)))}`,
      }),
    ];
  };

  const buildWeeklyReport = () => {
    const days = lastDays(7);
    const groups = groupByDate(state.items);
    const sections = [];
    let total = 0;
    for (const date of days) {
      const entries = groups.get(Analytics.toISODate(date)) || [];
      const dayTotal = sum(entries.map((item) => item.minutes));
      total += dayTotal;
      sections.push(
        el("h2", {
          text: `${date.toLocaleDateString("fa-IR", { weekday: "long", day: "numeric", month: "long" })} — ${dayTotal ? formatDuration(dayTotal) : "-"}`,
        }),
      );
      if (entries.length) sections.push(reportTable(entries));
    }
    if (!total) return null;
    return [
      el("h1", { text: "گزارش هفتگی مطالعه" }),
      el("p", { className: "report-date", text: formatFullDate(new Date()) }),
      ...sections,
      el("p", {
        className: "report-total",
        text: `مجموع هفته: ${formatDuration(total)}`,
      }),
    ];
  };

  const printReport = (kind) => {
    const today = todayISO();
    const nodes = kind === "today" ? buildTodayReport(today) : buildWeeklyReport();
    if (!nodes) {
      return toast(kind === "today" ? "امروز درسی ثبت نشده" : "در ۷ روز اخیر مطالعه‌ای ثبت نشده");
    }
    ui.printArea.replaceChildren(
      ...nodes,
      el("p", { className: "report-footer", text: "2096 Study Tracker", attrs: { dir: "ltr" } }),
    );
    document.title = `study-${kind}-${today}`;
    window.addEventListener(
      "afterprint",
      () => {
        document.title = BASE_TITLE;
        renderTimer();
      },
      { once: true },
    );
    window.print();
  };

  const exportBackup = () => {
    const blob = new Blob(
      [JSON.stringify({ version: 11, goal: state.goal, items: state.items, extras: Extras.data() }, null, 2)],
      { type: "application/json" },
    );
    const url = URL.createObjectURL(blob);
    const link = el("a", {
      attrs: { href: url, download: `study-backup-${todayISO()}.json` },
    });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const importBackup = async (file) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) return toast("فایل بیش از حد بزرگ است");
    try {
      const data = JSON.parse(await file.text());
      const list = Array.isArray(data) ? data : data.items;
      const incoming = list.map(normalizeItem).filter(Boolean);
      const known = new Set(state.items.map((item) => item.id));
      const fresh = incoming.filter((item) => {
        if (known.has(item.id)) return false;
        known.add(item.id);
        return true;
      });
      const goal = Math.round(Number(data.goal));
      if (goal > 0 && goal <= MAX_MINUTES) {
        state.goal = goal;
        goalField.set(goal);
      }
      state.items.push(...fresh);
      Extras.restore(data.extras);
      saveState();
      renderAll();
      toast(`${faNumber.format(fresh.length)} مورد بازیابی شد`);
    } catch {
      toast("فایل پشتیبان معتبر نیست");
    }
  };

  const reviewSubject = (subject) => {
    ui.timerSubjectInput.value = subject;
    renderTimerSubject();
    persistTimer();
    updateTimerButtons();
    $("timerCard").scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const onEnter = (input, handler) => {
    input.addEventListener("keydown", (event) => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      handler();
    });
  };

  const bindEvents = () => {
    $("tabs").addEventListener("click", (event) => {
      const button = event.target.closest(".tab-btn");
      if (button) switchTab(button.dataset.tab);
    });

    $("presetRow").addEventListener("click", (event) => {
      const button = event.target.closest(".timer-preset-btn");
      if (button) setTimerPreset(Number(button.dataset.min));
    });
    $("timerSetBtn").addEventListener("click", () =>
      setTimerPreset(parseInt(ui.customTimerInput.value, 10)),
    );
    ui.timerStartBtn.addEventListener("click", startTimer);
    ui.timerPauseBtn.addEventListener("click", pauseTimer);
    $("timerResetBtn").addEventListener("click", resetTimer);
    $("timerAddBtn").addEventListener("click", recordTimer);
    ui.timerSubjectInput.addEventListener("input", () => {
      renderTimerSubject();
      updateTimerButtons();
      persistTimer();
    });

    $("addButton").addEventListener("click", addFromForm);
    $("cancelEditBtn").addEventListener("click", endEdit);
    $("dateInput").addEventListener("change", (event) => {
      state.date = event.target.value;
      endEdit();
      renderToday();
    });
    $("tabs").addEventListener("keydown", (event) => {
      const step = { ArrowLeft: 1, ArrowRight: -1 }[event.key];
      if (!step) return;
      event.preventDefault();
      const tabs = [...$("tabs").children];
      const next = tabs[(tabs.indexOf(event.target) + step + tabs.length) % tabs.length];
      switchTab(next.dataset.tab);
      next.focus();
    });
    $("quickBtn").addEventListener("click", addFromSentence);
    onEnter(ui.quickInput, addFromSentence);
    onEnter(ui.subjectInput, () => ui.minutesInput.focus());
    onEnter(ui.minutesInput, () => ui.noteInput.focus());
    onEnter(ui.noteInput, addFromForm);

    ui.tableBody.addEventListener("click", (event) => {
      const button = event.target.closest("[data-action='delete']");
      if (button) deleteItem(button.closest("tr").dataset.id);
      const edit = event.target.closest("[data-action='edit']");
      if (edit) startEdit(edit.closest("tr").dataset.id);
    });
    ui.tableBody.addEventListener("change", (event) => {
      if (event.target.dataset.action === "note") {
        updateNote(event.target.closest("tr").dataset.id, event.target.value);
      }
    });
    document.querySelector("#tab-today thead").addEventListener("click", (event) => {
      const header = event.target.closest("th[data-sort]");
      if (!header) return;
      const field = header.dataset.sort;
      if (state.sortBy === field) state.sortAsc = !state.sortAsc;
      else {
        state.sortBy = field;
        state.sortAsc = field === "subject";
      }
      renderToday();
    });

    ui.coachBody.addEventListener("click", (event) => {
      const button = event.target.closest("[data-action]");
      if (!button) return;
      if (button.dataset.action === "apply-goal") {
        applyGoal(Number(button.dataset.minutes));
      } else if (button.dataset.action === "review") {
        reviewSubject(button.dataset.subject);
      }
    });

    $("goalSetBtn").addEventListener("click", setGoalFromInput);
    onEnter(ui.goalInput, setGoalFromInput);
    $("exportPdfBtn").addEventListener("click", () => printReport("today"));
    $("exportWeeklyPdfBtn").addEventListener("click", () => printReport("weekly"));
    $("backupBtn").addEventListener("click", exportBackup);
    $("restoreBtn").addEventListener("click", () => $("restoreInput").click());
    $("restoreInput").addEventListener("change", (event) => {
      importBackup(event.target.files[0]);
      event.target.value = "";
    });
    $("clearAllBtn").addEventListener("click", clearAll);

    document.addEventListener("visibilitychange", () => {
      if (document.hidden) return;
      renderAll();
      tick();
    });
    window.addEventListener("storage", (event) => {
      if (event.key === TIMER_KEY) return syncTimer();
      if (event.key !== STORAGE_KEY && event.key !== GOAL_KEY) return;
      loadState();
      goalField.set(state.goal);
      renderAll();
    });
  };

  loadState();
  goalField.set(state.goal);
  bindEvents();
  restoreTimer();
  document.addEventListener("DOMContentLoaded", renderAll);
  renderTimer();
  updateTimerButtons();

  if ("serviceWorker" in navigator && location.protocol === "https:") {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
})();
