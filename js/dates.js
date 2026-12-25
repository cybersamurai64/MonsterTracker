// A napokat helyi idő szerinti "ÉÉÉÉ-HH-NN" kulccsal azonosítjuk. (Az UTC-alapú
// toISOString éjfél után még az előző napra mentene.)

const pad = (n) => String(n).padStart(2, '0');

export const dayKey = (date = new Date()) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export const monthDayKey = (year, month, day) => `${year}-${pad(month + 1)}-${pad(day)}`;

export const isDayKey = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);

function parseDay(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

const longFormat = new Intl.DateTimeFormat('hu-HU', { month: 'long', day: 'numeric', weekday: 'long' });
const shortFormat = new Intl.DateTimeFormat('hu-HU', { year: 'numeric', month: 'short', day: 'numeric' });
const monthFormat = new Intl.DateTimeFormat('hu-HU', { month: 'long' });
const timeFormat = new Intl.DateTimeFormat('hu-HU', { hour: '2-digit', minute: '2-digit' });

export const formatDayLong = (key) => longFormat.format(parseDay(key));
export const formatDayShort = (key) => shortFormat.format(parseDay(key));
export const formatTime = (ms) => timeFormat.format(new Date(ms));
export const formatMonth = (year, month) => monthFormat.format(new Date(year, month, 1));

export const daysInMonth = (year, month) => new Date(year, month + 1, 0).getDate();

/** Hány üres hely van a hónap elseje előtt, ha a hét hétfővel kezdődik. */
export const leadingBlanks = (year, month) => (new Date(year, month, 1).getDay() + 6) % 7;
