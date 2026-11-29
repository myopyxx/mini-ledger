import { calculateBudget, calculateDayAllowance } from './budget.js';
import { daysBetween } from './dates.js';

export function clearHistory(snapshot, date) {
  for (const key of ['operations', 'goalEntries', 'recurringOccurrences', 'carrotDays', 'ozonCheckins']) snapshot[key] = [];
  snapshot.meta ||= {};
  snapshot.meta.recurringHistoryClearedThrough = date;
  delete snapshot.meta.recoverySnapshot;
}

export function applyCurrentBudget(snapshot, date, amountMinor) {
  if (!Number.isSafeInteger(amountMinor) || amountMinor < 0) throw new RangeError('Некорректный бюджет');
  const id = calculateBudget(snapshot, date).policy.id;
  const policy = snapshot.cyclePolicies.find(item => item.id === id);
  if (!policy) throw new Error('Текущий бюджет не найден');
  policy.baseBudgetMinor = amountMinor;
  snapshot.baseBudgetMinor = amountMinor;
}

export function validateEntryDate(date, today) {
  daysBetween(date, today);
  if (date > today) throw new RangeError('Дата не может быть позже сегодняшней');
  return date;
}

export function refreshCarrot(snapshot, date, today) {
  const rows = snapshot.operations.filter(row => row.date === date && row.kind === 'expense' && !row.isTrial && !row.excludeFromDailyLimit && row.amountMinor > 0);
  snapshot.carrotDays = snapshot.carrotDays.filter(row => row.date !== date);
  if (!rows.length) return;
  const allowanceMinor = calculateDayAllowance(snapshot, date);
  const spentMinor = rows.reduce((sum, row) => sum + row.amountMinor, 0);
  const status = date >= today ? 'pending' : allowanceMinor > 0 && spentMinor <= allowanceMinor ? 'earned' : 'missed';
  snapshot.carrotDays.push({ date, allowanceMinor, spentMinor, status, capturedAt: new Date().toISOString(), sourceOperationId: rows[0].id });
}
