// Dates are 'YYYY-MM-DD' strings; the arithmetic runs in UTC so daylight saving cannot shift a day.
const DAY = 86400000;
const ms = (d) => Date.parse(d + 'T00:00:00Z');
const str = (n) => new Date(n).toISOString().slice(0, 10);

export function isDate(d) {
  if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const n = ms(d);
  return !Number.isNaN(n) && str(n) === d;
}
export const addDays = (d, n) => str(ms(d) + n * DAY);
export const monday = (d) => addDays(d, -((new Date(ms(d)).getUTCDay() + 6) % 7));
export const weekNo = (termStart, d) => Math.round((ms(monday(d)) - ms(monday(termStart))) / (7 * DAY)) + 1;
export const weekStart = (termStart, week) => addDays(monday(termStart), (week - 1) * 7);
