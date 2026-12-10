import {english} from './max-localize.js?v=905a5f4bb274';
/* Pure MAX! complete-day CSV and slot validation shared by editor and imports. */
export const DAYS = ['monday','tuesday','wednesday','thursday','friday','saturday','sunday'];
const validTemperature = value => Number.isFinite(value) && value >= 4.5 && value <= 30.5 && Number.isInteger(value * 2);
const validEnd = (value, previous) => Number.isInteger(value) && value > previous && value <= 1440 && value % 5 === 0;
const time = minute => `${String(Math.floor(minute / 60)).padStart(2,'0')}:${String(minute % 60).padStart(2,'0')}`;

export function validateDay(slots, t=english) {
  if (!Array.isArray(slots) || slots.length < 1 || slots.length > 13) throw Error(t('Use 1–13 periods per day.'));
  let previous = 0;
  for (const slot of slots) {
    if (!validEnd(slot.until, previous)) throw Error(t('Times must increase in five-minute steps.'));
    if (!validTemperature(slot.temp)) throw Error(t('Use 4.5–30.5 °C in 0.5 °C steps.'));
    previous = slot.until;
  }
  if (previous !== 1440) throw Error(t('The final period must end at 24:00.'));
  return slots;
}

function parseCompleteDay(value, t=english) {
  if (typeof value !== 'string') throw Error(t('Invalid complete schedule day'));
  const parts = value.split(',').map(part => part.trim());
  if (parts.length % 2 !== 1 || parts.length > 25) throw Error(t('Invalid complete schedule day'));
  const slots = [];
  let previous = 0;
  for (let i = 0; i < parts.length; i += 2) {
    if (!/^\d+(?:\.\d+)?$/.test(parts[i]) || !validTemperature(Number(parts[i]))) throw Error(t('Invalid schedule temperature'));
    let until = 1440;
    if (i + 1 < parts.length) {
      if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(parts[i+1])) throw Error(t('Invalid schedule time'));
      const [hour,minute] = parts[i+1].split(':').map(Number);
      until = hour * 60 + minute;
      if (!validEnd(until, previous)) throw Error(t('Invalid schedule time'));
    }
    slots.push({temp:Number(parts[i]),until});
    previous = until;
  }
  return slots;
}

/** Unknown or malformed reported values never become invented schedules. */
export function parseDay(value) {
  try { return parseCompleteDay(value); } catch (_) { return null; }
}

export function encodeDay(slots, t=english) {
  validateDay(slots,t);
  return slots.map((slot,i) => `${slot.temp}${i < slots.length-1 ? ','+time(slot.until) : ''}`).join(',');
}

/** Backup validation needs the specific failure, while live imports use null. */
export function canonicalizeDay(value, t=english) {
  return encodeDay(parseCompleteDay(value,t),t);
}
