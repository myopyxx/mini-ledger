import { daysBetween } from './dates.js';
export function analyze(data,start,end) {
 const rows=data.operations.filter(o=>!o.isTrial&&o.date>=start&&o.date<end), expenses=rows.filter(o=>o.kind==='expense');
 const total=expenses.reduce((s,o)=>s+o.amountMinor,0), impulse=expenses.filter(o=>o.contextTag==='Импульс').reduce((s,o)=>s+o.amountMinor,0);
 const categories=new Map(); for(const o of expenses) categories.set(o.categoryId,(categories.get(o.categoryId)||0)+o.amountMinor);
 return {rows,total,impulse,share:total?impulse/total:0,categories:[...categories].sort((a,b)=>b[1]-a[1])};
}
export function goalProgress(data,goal,today) {
 const saved=(goal.initialSavedMinor||0)+data.goalEntries.filter(e=>e.goalId===goal.id&&!e.voidedAt).reduce((s,e)=>s+e.amountMinor,0);
 const left=Math.max(0,goal.targetMinor-saved), weeks=Math.max(1,Math.ceil(daysBetween(today,goal.targetDate)/7));
 return {saved,left,weekly:Math.ceil(left/weeks),progress:Math.min(1,saved/goal.targetMinor)};
}

export function impulseInsight(current, previous) {
 if (!current.total) return 'Запишите первую трату — здесь появится ваш ритм.';
 if (!previous.total) return 'Пока знакомимся с вашим ритмом. Сравнение появится после следующего цикла.';
 if (!current.impulse) return 'В этом цикле не было импульсивных трат.';
 const difference=Math.round(Math.abs(current.share-previous.share)*100);
 if (!difference) return 'Доля импульсивных покупок не изменилась к прошлому циклу.';
 return `Доля импульсивных трат ${current.share<previous.share?'снизилась':'выросла'} на ${difference} п.п. к прошлому циклу.`;
}
