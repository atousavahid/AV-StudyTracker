"use strict";

const Analytics = (() => {
  const DAY_MS = 86400000;
  const TREND_WINDOW = 14;
  const GOAL_WINDOW = 7;
  const NUMBER_WORDS = {
    نیم: 0.5,
    یک: 1,
    دو: 2,
    سه: 3,
    چهار: 4,
    پنج: 5,
    شش: 6,
    هفت: 7,
    هشت: 8,
    نه: 9,
    ده: 10,
    یه: 1,
    یازده: 11,
    دوازده: 12,
    سیزده: 13,
    چهارده: 14,
    پانزده: 15,
    پونزده: 15,
    شانزده: 16,
    هفده: 17,
    هجده: 18,
    نوزده: 19,
    بیست: 20,
    سی: 30,
    چهل: 40,
    پنجاه: 50,
    شصت: 60,
    هفتاد: 70,
    هشتاد: 80,
    نود: 90,
  };
  const WORDS = Object.keys(NUMBER_WORDS)
    .filter((word) => word !== "نیم")
    .sort((a, b) => b.length - a.length)
    .join("|");
  const WORD_NUMBER_PATTERN = new RegExp(
    `(^|\\s)(${WORDS})(?:\\s+و\\s+(${WORDS}))?(?=(?:\\s*و\\s*نیم)?\\s*(?:ساعت|دقیقه))`,
    "g",
  );
  const PARTS_OF_DAY = [
    { name: "صبح", from: 5, to: 11 },
    { name: "ظهر", from: 11, to: 16 },
    { name: "عصر", from: 16, to: 21 },
    { name: "شب", from: 21, to: 29 },
  ];
  const DURATION_PATTERN = new RegExp(
    "(^|[^\\p{L}\\d.])" +
      "(\\d+(?:\\.\\d+)?|نیم|یک|دو|سه|چهار|پنج|شش|هفت|هشت|نه|ده)" +
      "(\\s*و\\s*نیم)?\\s*" +
      "(ساعت|دقیقه|hours?|hrs?|h|minutes?|mins?|m)" +
      "(?:ه|ی|\\u200c?ای)?(?![a-z])" +
      "(\\s*و\\s*نیم)?",
    "giu",
  );
  const QUARTER_PATTERN = /(^|\s)(?:(?:یک|یه)\s+)?ربع(?:\s+ساعت)?(?=\s|$)/g;
  const TRAILING_NUMBER_PATTERN = /(^|\s)(\d+(?:\.\d+)?)\s*$/;
  const FILLER_PATTERN =
    /(^|\s)(?:به\s+مدت|حدود|تقریبا|تقریباً|درس|برای|خواندم|خوندم|مطالعه\s+کردم|مطالعه|امروز|کار\s+کردم|تمرین\s+کردم)(?=\s|$)/g;

  const pad = (number) => String(number).padStart(2, "0");
  const sum = (values) => values.reduce((total, value) => total + value, 0);

  const toISODate = (date) =>
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

  const parseISODate = (iso) => {
    const [year, month, day] = iso.split("-").map(Number);
    return new Date(year, month - 1, day);
  };

  const toDayNumber = (iso) => {
    const [year, month, day] = iso.split("-").map(Number);
    return Math.round(Date.UTC(year, month - 1, day) / DAY_MS);
  };

  const median = (values) => {
    const sorted = [...values].sort((a, b) => a - b);
    const middle = sorted.length >> 1;
    return sorted.length % 2
      ? sorted[middle]
      : (sorted[middle - 1] + sorted[middle]) / 2;
  };

  const cleanSubject = (text) =>
    text
      .normalize("NFKC")
      .replace(/ي/g, "ی")
      .replace(/ك/g, "ک")
      .replace(/\s+/g, " ")
      .trim();

  const subjectKey = (text) =>
    cleanSubject(text.replace(/\u200c/g, " ")).toLowerCase();

  const minutesOn = (items, iso) =>
    sum(items.filter((item) => item.date === iso).map((item) => item.minutes));

  const totalsByDate = (items) => {
    const totals = new Map();
    for (const item of items) {
      totals.set(item.date, (totals.get(item.date) || 0) + item.minutes);
    }
    return totals;
  };

  const dailyTotals = (items, endDayNumber, days) => {
    const totals = new Array(days).fill(0);
    for (const item of items) {
      const offset = endDayNumber - toDayNumber(item.date);
      if (offset >= 0 && offset < days) totals[days - 1 - offset] += item.minutes;
    }
    return totals;
  };

  const linearRegression = (values) => {
    const count = values.length;
    const meanX = (count - 1) / 2;
    const meanY = sum(values) / count;
    let covariance = 0;
    let variance = 0;
    values.forEach((y, x) => {
      covariance += (x - meanX) * (y - meanY);
      variance += (x - meanX) ** 2;
    });
    const slope = variance ? covariance / variance : 0;
    return { slope, intercept: meanY - slope * meanX };
  };

  const streak = (items, todayISO) => {
    const today = toDayNumber(todayISO);
    const days = [...new Set(items.map((item) => toDayNumber(item.date)))]
      .filter((day) => day <= today)
      .sort((a, b) => b - a);
    if (!days.length || days[0] < today - 1) return 0;
    let count = 1;
    while (count < days.length && days[count - 1] - days[count] === 1) count++;
    return count;
  };

  const bestDay = (items) => {
    let best = null;
    for (const [date, minutes] of totalsByDate(items)) {
      if (!best || minutes > best.minutes) best = { date, minutes };
    }
    return best;
  };

  const forecast = (items, todayISO) => {
    const totals = dailyTotals(items, toDayNumber(todayISO) - 1, TREND_WINDOW);
    if (totals.filter((value) => value > 0).length < 3) return null;
    const { slope, intercept } = linearRegression(totals);
    const average = sum(totals) / totals.length;
    const ceiling = Math.max(...totals) * 1.5;
    const predicted = Math.round(
      Math.min(Math.max(0, intercept + slope * totals.length), ceiling),
    );
    const change = (slope * (totals.length - 1)) / Math.max(average, 1);
    const trend = change > 0.15 ? "up" : change < -0.15 ? "down" : "flat";
    return { totals, predicted, average: Math.round(average), trend };
  };

  const suggestGoal = (items, todayISO) => {
    const active = dailyTotals(
      items,
      toDayNumber(todayISO) - 1,
      GOAL_WINDOW,
    ).filter((value) => value > 0);
    if (active.length < 3) return null;
    const target = Math.round((median(active) * 1.1) / 5) * 5;
    return Math.min(600, Math.max(15, target));
  };

  const reviewQueue = (items, todayISO, limit = 3) => {
    const today = toDayNumber(todayISO);
    const groups = new Map();
    for (const item of items) {
      const key = subjectKey(item.subject);
      const day = toDayNumber(item.date);
      const group = groups.get(key) || { name: item.subject, days: new Set(), last: -Infinity };
      group.days.add(day);
      if (day >= group.last) {
        group.last = day;
        group.name = item.subject;
      }
      groups.set(key, group);
    }
    return [...groups.values()]
      .map((group) => {
        const stability = Math.min(60, 1.5 * 1.8 ** (group.days.size - 1));
        const daysSince = Math.max(0, today - group.last);
        return {
          subject: group.name,
          daysSince,
          retention: Math.exp(-daysSince / stability),
        };
      })
      .filter((entry) => entry.daysSince <= 60)
      .sort((a, b) => a.retention - b.retention)
      .slice(0, limit);
  };

  const partOfHour = (hour) => {
    const shifted = hour < 5 ? hour + 24 : hour;
    return PARTS_OF_DAY.find((part) => shifted >= part.from && shifted < part.to);
  };

  const bestPartOfDay = (items) => {
    const sessions = items.filter((item) => item.source === "timer" && item.ts);
    if (sessions.length < 3) return null;
    const minutesByPart = new Map(PARTS_OF_DAY.map((part) => [part.name, 0]));
    for (const session of sessions) {
      const midpoint = new Date(session.ts - session.minutes * 30000);
      const { name } = partOfHour(midpoint.getHours());
      minutesByPart.set(name, minutesByPart.get(name) + session.minutes);
    }
    const [part, minutes] = [...minutesByPart].sort((a, b) => b[1] - a[1])[0];
    return { part, share: minutes / sum(sessions.map((s) => s.minutes)) };
  };

  const toLatinDigits = (text) =>
    text
      .replace(/[۰-۹]/g, (digit) => digit.charCodeAt(0) - 1776)
      .replace(/[٠-٩]/g, (digit) => digit.charCodeAt(0) - 1632)
      .replace(/٫/g, ".");

  const toPersianDigits = (text) =>
    text.replace(/\d/g, (digit) => String.fromCharCode(1776 + Number(digit)));

  const parseQuickEntry = (raw) => {
    let text = toLatinDigits(String(raw));
    text = text.replace(
      WORD_NUMBER_PATTERN,
      (_, lead, first, second) =>
        `${lead}${NUMBER_WORDS[first] + (second ? NUMBER_WORDS[second] : 0)}`,
    );
    let minutes = 0;
    let matched = false;

    text = text.replace(QUARTER_PATTERN, (_, lead) => {
      minutes += 15;
      matched = true;
      return lead;
    });

    text = text.replace(
      DURATION_PATTERN,
      (_, lead, amount, halfBefore, unit, halfAfter) => {
        const isHour = /^(ساعت|h)/i.test(unit);
        const base = NUMBER_WORDS[amount] ?? parseFloat(amount);
        const half = isHour && (halfBefore || halfAfter) ? 0.5 : 0;
        minutes += (base + half) * (isHour ? 60 : 1);
        matched = true;
        return `${lead} `;
      },
    );

    if (!matched) {
      text = text.replace(TRAILING_NUMBER_PATTERN, (_, lead, amount) => {
        minutes = parseFloat(amount);
        matched = true;
        return lead;
      });
    }

    let subject = cleanSubject(text.replace(FILLER_PATTERN, "$1"))
      .replace(/^(?:و\s+)+|(?:\s+و)+$/g, "")
      .replace(/^[\s\-–—:،,;.]+|[\s\-–—:،,;.]+$/g, "")
      .slice(0, 60);
    if (/[۰-۹]/.test(raw)) subject = toPersianDigits(subject);

    minutes = Math.round(minutes);
    if (!subject || !(minutes >= 1 && minutes <= 1440)) return null;
    return { subject, minutes };
  };

  return {
    toISODate,
    parseISODate,
    cleanSubject,
    subjectKey,
    minutesOn,
    streak,
    bestDay,
    forecast,
    suggestGoal,
    reviewQueue,
    bestPartOfDay,
    parseQuickEntry,
  };
})();
