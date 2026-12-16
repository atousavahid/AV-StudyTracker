"use strict";

const Extras = (() => {
  const KEY = "stx_v1";
  const DAY_NAMES = ["شنبه", "یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه"];
  const $ = (id) => document.getElementById(id);
  const fa = new Intl.NumberFormat("fa-IR");
  const persianDay = new Intl.DateTimeFormat("en-US-u-ca-persian", { day: "numeric" });
  const iso = (date) => Analytics.toISODate(date);
  const shift = (date, days) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
  const dayOfMonth = (date) => parseInt(persianDay.format(date), 10);
  const weekIndex = (date) => (date.getDay() + 1) % 7;

  const node = (tag, props = {}, ...children) => {
    const element = Object.assign(document.createElement(tag), props);
    element.append(...children);
    return element;
  };

  const clean = (raw) => ({
    plan: (Array.isArray(raw?.plan) ? raw.plan : []).filter(
      (p) => DAY_NAMES[p?.day] && typeof p.subject === "string" && p.subject && p.minutes > 0,
    ),
    exam: typeof raw?.exam?.date === "string" ? { name: String(raw.exam.name), date: raw.exam.date } : null,
    pomodoro: raw?.pomodoro === true,
    notify: raw?.notify === true,
    rounds: Number(raw?.rounds) || 0,
    breakEnd: Number(raw?.breakEnd) || 0,
    backupAt: Number(raw?.backupAt) || 0,
  });

  const load = () => {
    try {
      return clean(JSON.parse(localStorage.getItem(KEY)));
    } catch {
      return clean(null);
    }
  };

  let data = load();
  let items = [];
  let month = new Date();

  const save = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
    } catch {
      $("breakText").textContent = "ذخیره‌سازی انجام نشد";
    }
  };

  const duration = (minutes) => `${fa.format(minutes)} دقیقه`;

  const renderPlan = () => {
    const start = shift(new Date(), -weekIndex(new Date()));
    const rows = [...data.plan]
      .sort((a, b) => a.day - b.day)
      .map((entry) => {
        const date = iso(shift(start, entry.day));
        const key = Analytics.subjectKey(entry.subject);
        const done = Analytics.minutesOn(items.filter((i) => Analytics.subjectKey(i.subject) === key), date);
        const remove = node("button", { type: "button", className: "btn btn-danger btn-xs", textContent: "✕", ariaLabel: `حذف ${entry.subject}` });
        remove.onclick = () => {
          data.plan.splice(data.plan.indexOf(entry), 1);
          save();
          renderPlan();
        };
        return node("li", { className: "extra-row" },
          node("span", { textContent: `${DAY_NAMES[entry.day]}: ${entry.subject}` }),
          node("progress", { max: entry.minutes, value: Math.min(done, entry.minutes), ariaLabel: entry.subject }),
          node("small", { textContent: `${fa.format(done)} از ${duration(entry.minutes)}` }),
          remove);
      });
    $("planList").replaceChildren(...(rows.length ? rows : [node("li", { textContent: "هنوز برنامه‌ای نساخته‌ای." })]));
  };

  const renderSubjects = () => {
    const totals = new Map();
    for (const item of items) {
      const key = Analytics.subjectKey(item.subject);
      const current = totals.get(key) || { name: item.subject, minutes: 0 };
      current.minutes += item.minutes;
      totals.set(key, current);
    }
    const list = [...totals.values()].sort((a, b) => b.minutes - a.minutes);
    $("subjectStats").replaceChildren(...list.map((s) =>
      node("li", { className: "extra-row" },
        node("span", { textContent: s.name }),
        node("progress", { max: list[0].minutes, value: s.minutes, ariaLabel: s.name }),
        node("small", { textContent: duration(s.minutes) }))));
  };

  const renderMonth = () => {
    const first = shift(month, 1 - dayOfMonth(month));
    const cells = Array.from({ length: weekIndex(first) }, () => node("span"));
    for (let date = first; date === first || dayOfMonth(date) !== 1; date = shift(date, 1)) {
      const minutes = Analytics.minutesOn(items, iso(date));
      const level = minutes ? Math.min(4, Math.ceil(minutes / 60)) : 0;
      const label = `${date.toLocaleDateString("fa-IR", { day: "numeric", month: "long" })}: ${duration(minutes)}`;
      cells.push(node("span", { className: `heat heat-${level}`, textContent: fa.format(dayOfMonth(date)), title: label, role: "img", ariaLabel: label }));
    }
    $("monthTitle").textContent = month.toLocaleDateString("fa-IR", { month: "long", year: "numeric" });
    $("heatmap").replaceChildren(...cells);
  };

  const renderExam = () => {
    const today = new Date();
    $("examDate").replaceChildren(...Array.from({ length: 400 }, (_, i) => {
      const date = shift(today, i);
      return node("option", { value: iso(date), textContent: date.toLocaleDateString("fa-IR") });
    }));
    if (!data.exam) {
      $("examText").textContent = "تاریخ امتحان را انتخاب کن.";
      return;
    }
    $("examName").value = data.exam.name;
    $("examDate").value = data.exam.date;
    const left = Math.round((Analytics.parseISODate(data.exam.date) - Analytics.parseISODate(iso(today))) / 86400000);
    const review = Analytics.reviewQueue(items, iso(today)).map((r) => r.subject).join("، ");
    $("examText").textContent = left < 0
      ? `${data.exam.name} برگزار شده است.`
      : `${fa.format(left)} روز تا ${data.exam.name}${review ? ` • پیشنهاد مرور امروز: ${review}` : ""}`;
  };

  const renderReminder = () => {
    $("backupReminder").hidden = items.length < 5 || Date.now() - data.backupAt < 7 * 86400000;
  };

  const renderAll = () => {
    renderPlan();
    renderSubjects();
    renderMonth();
    renderExam();
    renderReminder();
  };

  const renderBreak = () => {
    const left = Math.ceil((data.breakEnd - Date.now()) / 1000);
    $("breakBox").hidden = !data.breakEnd;
    if (!data.breakEnd) return;
    if (left > 0) {
      $("breakText").textContent = `☕ استراحت: ${fa.format(Math.floor(left / 60))} دقیقه و ${fa.format(left % 60)} ثانیه`;
      return;
    }
    data.breakEnd = 0;
    save();
    $("breakBox").hidden = true;
    notify("استراحت تمام شد");
  };

  const notify = async (body) => {
    if (!data.notify || window.Notification?.permission !== "granted") return;
    const options = { body, icon: "icon-192.png", tag: "study", lang: "fa", dir: "rtl" };
    const registration = await navigator.serviceWorker?.getRegistration();
    if (registration) registration.showNotification("ردیاب مطالعه", options);
    else new Notification("ردیاب مطالعه", options);
  };

  const stopBreak = () => {
    data.breakEnd = 0;
    save();
    renderBreak();
  };

  document.addEventListener("study:render", (event) => {
    items = event.detail;
    renderAll();
  });

  document.addEventListener("study:timerdone", () => {
    notify("زمان مطالعه تمام شد");
    if (!data.pomodoro) return;
    data.rounds += 1;
    data.breakEnd = Date.now() + (data.rounds % 4 ? 5 : 15) * 60000;
    save();
    renderBreak();
  });

  document.addEventListener("DOMContentLoaded", () => {
    $("planDay").replaceChildren(...DAY_NAMES.map((name, value) => node("option", { value, textContent: name })));
    $("pomodoroCheck").checked = data.pomodoro;
    $("notifyCheck").checked = data.notify && window.Notification?.permission === "granted";

    $("planAdd").onclick = () => {
      const subject = Analytics.cleanSubject($("planSubject").value);
      const minutes = Math.round(Number($("planMinutes").value));
      if (!subject || !(minutes > 0 && minutes <= 1440)) return $("planSubject").focus();
      data.plan.push({ day: Number($("planDay").value), subject, minutes });
      $("planSubject").value = "";
      save();
      renderPlan();
    };
    $("examSave").onclick = () => {
      data.exam = { name: $("examName").value.trim() || "امتحان", date: $("examDate").value };
      save();
      renderExam();
    };
    $("monthPrev").onclick = () => {
      month = shift(month, -dayOfMonth(month));
      renderMonth();
    };
    $("monthNext").onclick = () => {
      month = shift(month, 32 - dayOfMonth(month));
      renderMonth();
    };
    $("pomodoroCheck").onchange = (event) => {
      data.pomodoro = event.target.checked;
      if (!data.pomodoro) data.breakEnd = 0;
      save();
      renderBreak();
    };
    $("notifyCheck").onchange = async (event) => {
      const box = event.target;
      box.checked = box.checked && (await window.Notification?.requestPermission()) === "granted";
      data.notify = box.checked;
      save();
    };
    const backedUp = () => {
      data.backupAt = Date.now();
      save();
      renderReminder();
    };
    $("backupBtn").addEventListener("click", backedUp);
    $("reminderBackup").onclick = () => $("backupBtn").click();
    $("reminderLater").onclick = backedUp;
    $("breakStop").onclick = stopBreak;
    $("timerStartBtn").addEventListener("click", stopBreak);
    window.addEventListener("storage", (event) => {
      if (event.key !== KEY) return;
      data = load();
      renderAll();
    });
    setInterval(renderBreak, 1000);
  });

  return {
    data: () => ({ plan: data.plan, exam: data.exam }),
    restore: (raw) => {
      if (!raw) return;
      const next = clean(raw);
      if (next.plan.length) data.plan = next.plan;
      data.exam = next.exam || data.exam;
      save();
    },
  };
})();
