import { daysBetween } from './dates';
import { plural } from './plural';
import { t } from '../i18n';

const HALF_MONTH = 16;

const daysIn = (year: number, month: number): number => new Date(Date.UTC(year, month, 0)).getUTCDate();

/** The same day some months earlier. From the 31st it lands on the last day of a shorter month. */
export function monthsBack(iso: string, months: number): string {
  const [year = 0, month = 1, day = 1] = iso.split('-').map(Number);
  const index = year * 12 + month - 1 - months;
  const [y, m] = [Math.floor(index / 12), (index % 12) + 1];
  return [y, String(m).padStart(2, '0'), String(Math.min(day, daysIn(y, m))).padStart(2, '0')].join('-');
}

export function monthsAgoText(months: number): string {
  if (months <= 1) return t('месяц назад', 'a month ago');
  if (months === 6) return t('полгода назад', 'half a year ago');
  if (months === 18) return t('полтора года назад', 'a year and a half ago');
  if (months < 12) return t(`${months} ${plural(months, 'месяц', 'месяца', 'месяцев')} назад`, `${months} months ago`);
  const years = Math.round(months / 12);
  return years === 1 ? t('год назад', 'a year ago') : t(`${years} ${plural(years, 'год', 'года', 'лет')} назад`, `${years} years ago`);
}

/** How long ago a day was, the way it is said aloud: rounded, and without «1». */
export function agoText(from: string, to: string): string {
  const days = daysBetween(from, to);
  if (days <= 0) return t('сегодня', 'today');
  if (days === 1) return t('вчера', 'yesterday');
  if (days < 7) return t(`${days} ${plural(days, 'день', 'дня', 'дней')} назад`, `${days} days ago`);
  let months = 0;
  while (monthsBack(to, months + 1) >= from) months += 1;
  if (months > 0) return monthsAgoText(daysBetween(from, monthsBack(to, months)) >= HALF_MONTH ? months + 1 : months);
  const weeks = Math.floor(days / 7);
  return weeks === 1 ? t('неделю назад', 'a week ago') : t(`${weeks} ${plural(weeks, 'неделя', 'недели', 'недель')} назад`, `${weeks} weeks ago`);
}
