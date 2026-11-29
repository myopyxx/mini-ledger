const MOSCOW = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Moscow', year: 'numeric', month: '2-digit', day: '2-digit' });
export function todayMoscow(now = new Date()) {
  const parts = MOSCOW.formatToParts(now);
  const part = (name) => parts.find((item) => item.type === name).value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}
function parse(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new RangeError('Некорректная дата');
  const [y,m,d] = date.split('-').map(Number);
  const v = new Date(Date.UTC(y,m-1,d));
  if (v.getUTCFullYear() !== y || v.getUTCMonth() !== m-1 || v.getUTCDate() !== d) throw new RangeError('Некорректная дата');
  return v;
}
function civil(date) {
  return `${String(date.getUTCFullYear()).padStart(4,'0')}-${String(date.getUTCMonth()+1).padStart(2,'0')}-${String(date.getUTCDate()).padStart(2,'0')}`;
}
export function addDays(date, n) { const d=parse(date); d.setUTCDate(d.getUTCDate()+n); return civil(d); }
export function daysBetween(a,b) { return Math.round((parse(b).getTime()-parse(a).getTime())/86400000); }
function monthlyAnchor(y,m,day) {
  const last=new Date(Date.UTC(y,m,0)).getUTCDate();
  return `${String(y).padStart(4,'0')}-${String(m).padStart(2,'0')}-${String(Math.min(day,last)).padStart(2,'0')}`;
}
function shiftMonth(y,m,n) { const value=y*12+m-1+n; return [Math.floor(value/12),((value%12)+12)%12+1]; }
export function cycleForDate(date, config={}) {
  parse(date);
  if (config.kind === 'fixedDays') {
    const anchor=config.anchorDate || date, length=config.lengthDays || 14;
    if (!Number.isInteger(length) || length < 1 || length > 366) throw new RangeError('Некорректная длина цикла');
    const start=addDays(anchor,Math.floor(daysBetween(anchor,date)/length)*length), end=addDays(start,length);
    return {start,end,length,elapsed:daysBetween(start,date)+1,remaining:daysBetween(date,end)};
  }
  const day=Number(config.monthDay || 1);
  if (!Number.isInteger(day) || day<1 || day>31) throw new RangeError('Некорректный день цикла');
  const [y,m]=date.split('-').map(Number); let start=monthlyAnchor(y,m,day), next;
  if (date<start) { const [py,pm]=shiftMonth(y,m,-1); start=monthlyAnchor(py,pm,day); next=monthlyAnchor(y,m,day); }
  else { const [ny,nm]=shiftMonth(y,m,1); next=monthlyAnchor(ny,nm,day); }
  return {start,end:next,length:daysBetween(start,next),elapsed:daysBetween(start,date)+1,remaining:daysBetween(date,next)};
}
