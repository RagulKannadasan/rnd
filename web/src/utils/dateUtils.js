/**
 * Safely convert Date, Firestore Timestamp, {seconds}, numeric epoch,
 * or YYYY-MM-DD / ISO strings into a local Date instance.
 */
export const toDate = (date) => {
  if (date === null || date === undefined || date === '') return null;
  if (date instanceof Date) {
    return Number.isNaN(date.getTime()) ? null : date;
  }
  if (typeof date === 'object' && typeof date.toDate === 'function') {
    const d = date.toDate();
    return d instanceof Date && !Number.isNaN(d.getTime()) ? d : null;
  }
  if (typeof date === 'object' && date.seconds !== undefined && date.seconds !== null) {
    const d = new Date(Number(date.seconds) * 1000);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof date === 'string') {
    const ymd = date.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (ymd) {
      const d = new Date(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3]));
      return Number.isNaN(d.getTime()) ? null : d;
    }
    const d = new Date(date);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof date === 'number') {
    const d = new Date(date);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
};

/**
 * Format a Date object as local YYYY-MM-DD (avoids UTC offset shifts).
 */
export const toLocalDateKey = (date = new Date()) => {
  const d = toDate(date) || new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

export const formatDate = (date) => {
  const dateObj = toDate(date);
  if (!dateObj) return 'Date not available';
  const day = String(dateObj.getDate()).padStart(2, '0');
  const month = String(dateObj.getMonth() + 1).padStart(2, '0');
  const year = String(dateObj.getFullYear()).slice(-2);
  return `${day}/${month}/${year}`;
};

export const formatDateFull = (date) => {
  const dateObj = toDate(date);
  if (!dateObj) return 'Date not available';
  const day = String(dateObj.getDate()).padStart(2, '0');
  const month = String(dateObj.getMonth() + 1).padStart(2, '0');
  const year = dateObj.getFullYear();
  return `${day}/${month}/${year}`;
};

const dateUtils = { toDate, toLocalDateKey, formatDate, formatDateFull };
export default dateUtils;
