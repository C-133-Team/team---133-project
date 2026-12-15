// Работа с датами: локальное время, ISO-строки YYYY-MM-DD и даты-время без таймзоны.

export function toISODate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return y + "-" + m + "-" + day;
}

export function todayISO(): string {
  return toISODate(new Date());
}

export function parseISODate(iso: string): Date {
  const parts = iso.split("-").map(Number);
  return new Date(parts[0] || 1970, (parts[1] || 1) - 1, parts[2] || 1);
}

export function addDaysISO(iso: string, days: number): string {
  const d = parseISODate(iso);
  d.setDate(d.getDate() + days);
  return toISODate(d);
}

const MONTHS_SHORT = [
  "янв", "фев", "мар", "апр", "мая", "июн",
  "июл", "авг", "сен", "окт", "ноя", "дек",
];

const WEEKDAYS_RU = [
  "воскресенье", "понедельник", "вторник", "среда",
  "четверг", "пятница", "суббота",
];

const MONTHS_GENITIVE = [
  "января", "февраля", "марта", "апреля", "мая", "июня",
  "июля", "августа", "сентября", "октября", "ноября", "декабря",
];

/** "12.01.2026" */
export function formatDate(iso: string): string {
  const d = parseISODate(iso);
  return (
    String(d.getDate()).padStart(2, "0") + "." +
    String(d.getMonth() + 1).padStart(2, "0") + "." +
    d.getFullYear()
  );
}

/** "12 янв" */
export function formatShortDate(iso: string): string {
  const d = parseISODate(iso);
  return d.getDate() + " " + MONTHS_SHORT[d.getMonth()];
}

/** "понедельник, 1 декабря" — русская длинная дата для заголовков. */
export function formatDateLongRu(iso: string): string {
  const d = parseISODate(iso);
  return (
    WEEKDAYS_RU[d.getDay()] + ", " + d.getDate() + " " + MONTHS_GENITIVE[d.getMonth()]
  );
}

/** "12.01.2026 14:30" — ISO без таймзоны трактуется как локальное время. */
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  if (iso.length === 10) return formatDate(iso);
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const time =
    String(d.getHours()).padStart(2, "0") + ":" +
    String(d.getMinutes()).padStart(2, "0");
  return (
    String(d.getDate()).padStart(2, "0") + "." +
    String(d.getMonth() + 1).padStart(2, "0") + "." +
    d.getFullYear() + " " + time
  );
}

/** "Сегодня" | "Завтра" | "Вчера" | null */
export function relativeDayLabel(iso: string): string | null {
  const today = todayISO();
  if (iso === today) return "Сегодня";
  if (iso === addDaysISO(today, 1)) return "Завтра";
  if (iso === addDaysISO(today, -1)) return "Вчера";
  return null;
}

/** Короткая метка даты: «Сегодня», «Завтра», «Вчера» или «12 янв». */
export function dayLabel(iso: string): string {
  return relativeDayLabel(iso) ?? formatShortDate(iso);
}

/** Дней от сегодня до даты (отрицательное — просрочено). */
export function daysFromToday(iso: string): number {
  const today = parseISODate(todayISO());
  const d = parseISODate(iso);
  return Math.round((d.getTime() - today.getTime()) / 86400000);
}

/** "09:00" */
export function formatHour(hour: number): string {
  return String(hour).padStart(2, "0") + ":00";
}

/** "45 м", "1.5 ч", "2 ч" — компактная оценка длительности. */
export function formatMinutes(min: number): string {
  if (min < 60) return min + " м";
  const h = Math.round((min / 60) * 10) / 10;
  return h + " ч";
}

/** Эвристика: заголовок ежедневной заметки — «Daily YYYY-MM-DD». */
export function looksLikeDailyTitle(title: string): boolean {
  return /^daily \d{4}-\d{2}-\d{2}$/i.test(title.trim());
}
