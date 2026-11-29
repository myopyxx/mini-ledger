import {addDays,cycleForDate,daysBetween} from './dates.js';
import {calculateBudget} from './budget.js';
function occurrenceId(rule,date) { return `recurring:${rule.id}:${date}`; }
function occurrences(rule,from,end) {
  const anchor=rule.anchorDate||rule.startDate;
  if(!anchor) return [];
  const out=[], limit=rule.endDate||'9999-12-31';
  const begin=from>anchor?from:anchor;
  if(rule.cadence==='monthly') {
    const day=rule.monthDay||Number(anchor.slice(-2));
    let candidate=cycleForDate(begin,{kind:'monthly',monthDay:day}).start;
    if(candidate<begin) candidate=cycleForDate(begin,{kind:'monthly',monthDay:day}).end;
    const interval=Number(rule.interval||1);
    for(let guard=0;candidate<end&&candidate<=limit&&guard<2400;guard++) {
      const a=anchor.split('-').map(Number), c=candidate.split('-').map(Number);
      const months=(c[0]-a[0])*12+c[1]-a[1];
      if(months>=0 && months%interval===0) out.push(candidate);
      candidate=cycleForDate(addDays(candidate,1),{kind:'monthly',monthDay:day}).end;
    }
  } else {
    const step=(rule.cadence==='weekly'?7:1)*Number(rule.interval||1);
    if(!Number.isInteger(step)||step<1||step>3660) throw new RangeError('Некорректная периодичность');
    let date=addDays(anchor,Math.max(0,Math.ceil(daysBetween(anchor,begin)/step))*step);
    for(let guard=0;date<end&&date<=limit&&guard<10000;guard++,date=addDays(date,step)) out.push(date);
  }
  return out;
}
export function reconcileRecurringOccurrences(data,today) {
  data.recurringOccurrences ||= [];
  const end=calculateBudget(data,today).end, known=new Set(data.recurringOccurrences.map(o=>`${o.ruleId}:${o.dueDate}`));
  let changed=false;
  for(const rule of data.recurringRules||[]) {
    if(rule.active===false||rule.status==='paused'||rule.archivedAt) continue;
    const rawStart=rule.startDate||rule.anchorDate;
    const cutoff=data.meta?.recurringHistoryClearedThrough;
    const start=cutoff && rawStart && rawStart<=cutoff ? addDays(cutoff,1) : rawStart;
    if(!start) continue;
    for(const dueDate of occurrences(rule,start,end)) {
      const key=`${rule.id}:${dueDate}`; if(known.has(key)) continue;
      data.recurringOccurrences.push({id:occurrenceId(rule,dueDate),ruleId:rule.id,dueDate,amountMinor:rule.amountMinor,accountId:rule.accountId,categoryId:rule.categoryId||null,name:rule.name,status:'reserved'});
      known.add(key);changed=true;
    }
  }
  return changed;
}

export function forecastRecurring(rule,today) {
  return occurrences(rule,today,addDays(today,370))[0] || null;
}

export function removeRecurringRule(data, id, now = new Date().toISOString()) {
  const rule = data.recurringRules.find(item => item.id === id);
  if (!rule) throw new Error('Платёж уже удалён');
  data.recurringOccurrences = data.recurringOccurrences.filter(item => item.ruleId !== id || item.status !== 'reserved');
  if (data.recurringOccurrences.some(item => item.ruleId === id)) {
    rule.archivedAt = now;
    rule.active = false;
  } else data.recurringRules = data.recurringRules.filter(item => item.id !== id);
}
