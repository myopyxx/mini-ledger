import { cycleForDate, addDays, daysBetween } from './dates.js';
function sum(values) {
  const n=values.reduce((a,b)=>a+BigInt(b || 0),0n);
  if(n>BigInt(Number.MAX_SAFE_INTEGER)||n<BigInt(Number.MIN_SAFE_INTEGER)) throw new RangeError('Сумма превышает допустимый предел');
  return Number(n);
}
function isExpense(op) { return op.kind==='expense' && !op.isTrial; }
export function accountBalance(data,id) {
  const account=(data.accounts||[]).find(a=>a.id===id);
  return sum([account?.openingBalanceMinor||0,...(data.operations||[]).filter(o=>!o.isTrial).flatMap(o=>{
    if(o.accountId===id) return [o.kind==='income'?o.amountMinor:-o.amountMinor];
    if(o.kind==='transfer'&&o.toAccountId===id) return [o.amountMinor];
    return [];
  })]);
}
function getPolicies(data,date) {
  const existing=(data.cyclePolicies||[]).filter(p=>p.effectiveFrom).slice().sort((a,b)=>a.effectiveFrom.localeCompare(b.effectiveFrom));
  if(existing.length) return existing;
  const config=data.settings?.cycle || {kind:'monthly',monthDay:1,anchorDate:date,lengthDays:14,rolloverEnabled:false};
  const candidates=[...(data.operations||[]).filter(o=>!o.isTrial).map(o=>o.date),...(data.goalEntries||[]).map(o=>o.date),date].filter(Boolean).sort();
  const first=cycleForDate(candidates[0],config).start;
  return [{...config,effectiveFrom:first,baseBudgetMinor:data.baseBudgetMinor||0}];
}
function details(data,start,end,policy,carryIn,day) {
  const expenses=(data.operations||[]).filter(o=>isExpense(o)&&o.date>=start&&o.date<end);
  const spent=sum(expenses.map(o=>o.amountMinor));
  const goals=sum((data.goalEntries||[]).filter(g=>!g.voidedAt&&g.date>=start&&g.date<end).map(g=>g.amountMinor));
  const reserved=sum((data.recurringOccurrences||[]).filter(r=>r.status==='reserved'&&r.dueDate<end).map(r=>r.amountMinor));
  const base=policy.baseBudgetMinor??data.baseBudgetMinor??0;
  const excluded=sum(expenses.filter(o=>o.excludeFromDailyLimit).map(o=>o.amountMinor));
  const available=sum([base,carryIn,-spent,excluded,-goals,-reserved]);
  const length=daysBetween(start,end), elapsed=daysBetween(start,day)+1, remaining=daysBetween(day,end);
  const variableSpent=sum(expenses.filter(o=>!o.occurrenceId&&!o.excludeFromDailyLimit).map(o=>o.amountMinor));
  const paidRegular=sum(expenses.filter(o=>o.occurrenceId&&!o.excludeFromDailyLimit).map(o=>o.amountMinor));
  const variableBudget=sum([base,carryIn,-goals,-reserved,-paidRegular]);
  return {start,end,length,elapsed,remaining,spent,excluded,dailySpent:spent-excluded,goals,reserved,carryIn,baseBudget:base,available,
    safe:Math.floor(available/Math.max(1,remaining)),progress:variableBudget>0?variableSpent/variableBudget:0,
    pace:elapsed/length, variableBudget, rolloverEnabled:!!policy.rolloverEnabled, policy};
}
export function calculateBudget(data,date) {
  const policies=getPolicies(data,date); let index=0;
  while(index+1<policies.length&&policies[index+1].effectiveFrom<=date) index++;
  let first=policies[0], start=first.effectiveFrom;
  if(date<start) { const p=policies[index], interval=cycleForDate(date,p); return details(data,interval.start,interval.end,p,0,date); }
  let carry=0, policyIndex=0;
  for(let loops=0;loops<24000;loops++) {
    while(policyIndex+1<policies.length&&policies[policyIndex+1].effectiveFrom<=start) policyIndex++;
    const policy=policies[policyIndex]; let end=cycleForDate(start,policy).end;
    const next=policies[policyIndex+1]; if(next&&next.effectiveFrom>start&&next.effectiveFrom<end) end=next.effectiveFrom;
    if(date<end) return details(data,start,end,policy,carry,date);
    const done=details(data,start,end,policy,carry,addDays(end,-1));
    carry=policy.rolloverEnabled?sum([done.baseBudget,carry,-done.dailySpent,-done.goals]):0;
    start=end;
  }
  throw new RangeError('Слишком много расчетных циклов');
}
export function calculateDayAllowance(data,date) {
  const clone={...data,operations:(data.operations||[]).filter(o=>o.date<date),goalEntries:(data.goalEntries||[]).filter(g=>g.date<date)};
  return calculateBudget(clone,date).safe;
}
