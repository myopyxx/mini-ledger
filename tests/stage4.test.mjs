import test from 'node:test';
import assert from 'node:assert/strict';
import {exportJSON,importJSON,exportCSV} from '../js/backup.js';
import {analyze,goalProgress} from '../js/insights.js';
import {normalizeSnapshot} from '../js/storage.js';
const seed=()=>normalizeSnapshot({settings:{theme:'system',currency:'RUB',currencyDigits:2,timeZone:'Europe/Moscow'},accounts:[{id:'a',name:'Карта',openingBalanceMinor:0,openingDate:'2026-01-01'}],categories:[],operations:[],carrotDays:[{date:'2026-01-01',status:'earned'}],ozonCheckins:['2026-01-02']});
test('JSON сохраняет все сущности, морковки и чек-ины',()=>{const d=seed();assert.deepEqual(importJSON(exportJSON(d)),d);});
test('битый и неполный JSON отвергается до записи',()=>{const d=seed(),before=exportJSON(d);for(const s of ['{','{}',JSON.stringify({format:'mini-ledger-backup',version:1,data:{...d,operations:[{id:'x',kind:'expense',amountMinor:1,date:'2026-01-01',accountId:'missing'}]}})])assert.throws(()=>importJSON(s));assert.equal(exportJSON(d),before);});
test('CSV содержит BOM, кириллицу, экранирование и защиту формул',()=>{const d=seed();d.operations=[{date:'2026-01-01',kind:'expense',amountMinor:12345,accountId:'a',note:'=Кофе; "дом"\nстрока'}];const csv=exportCSV(d);assert.equal(csv.charCodeAt(0),0xfeff);assert.ok(csv.includes('Карта'));assert.ok(csv.includes('""дом""'));assert.ok(csv.includes("'=Кофе"));});
test('аналитика исключает переводы и пробные, различает контекст',()=>{const d=seed();d.operations=[{date:'2026-01-02',kind:'expense',amountMinor:100,contextTag:'Импульс'},{date:'2026-01-02',kind:'expense',amountMinor:300},{date:'2026-01-02',kind:'transfer',amountMinor:9999},{date:'2026-01-02',kind:'expense',amountMinor:9999,isTrial:true}];const a=analyze(d,'2026-01-01','2026-02-01');assert.equal(a.total,400);assert.equal(a.share,.25);assert.equal(analyze(d,'2025-01-01','2025-02-01').share,0);});
test('цель: недельный взнос, срок и отменённые взносы',()=>{const d={goalEntries:[{goalId:'g',amountMinor:200},{goalId:'g',amountMinor:999,voidedAt:'x'}]},g={id:'g',targetMinor:1000,initialSavedMinor:100,targetDate:'2026-01-15'};assert.deepEqual(goalProgress(d,g,'2026-01-01'),{saved:300,left:700,weekly:350,progress:.3});assert.equal(goalProgress(d,g,'2026-02-01').weekly,700);});

test('прогноз подписки выходит за границу текущего цикла', async()=>{const {forecastRecurring}=await import('../js/recurrence.js');assert.equal(forecastRecurring({id:'r',anchorDate:'2026-01-10',cadence:'monthly'},'2026-01-29'),'2026-02-10');});

test('удаление подписки снимает резервы и сохраняет оплаченные связи',async()=>{const {removeRecurringRule}=await import('../js/recurrence.js');const d=seed();d.recurringRules=[{id:'r',name:'Подписка',amountMinor:100,accountId:'a',categoryId:null,anchorDate:'2026-01-01',cadence:'monthly'}];d.recurringOccurrences=[{id:'reserved',ruleId:'r',dueDate:'2026-01-02',amountMinor:100,accountId:'a',categoryId:null,status:'reserved'}];removeRecurringRule(d,'r');assert.equal(d.recurringRules.length,0);assert.equal(d.recurringOccurrences.length,0);const p=seed();p.recurringRules=[{id:'r',name:'Подписка',amountMinor:100,accountId:'a',categoryId:null,anchorDate:'2026-01-01',cadence:'monthly'}];p.recurringOccurrences=[{id:'paid',ruleId:'r',dueDate:'2026-01-02',amountMinor:100,accountId:'a',categoryId:null,status:'paid',paidOperationId:'op'},{id:'reserved',ruleId:'r',dueDate:'2026-02-02',amountMinor:100,accountId:'a',categoryId:null,status:'reserved'}];p.operations=[{id:'op',kind:'expense',date:'2026-01-02',amountMinor:100,accountId:'a',categoryId:null,occurrenceId:'paid'}];removeRecurringRule(p,'r','2026-02-01T00:00:00.000Z');assert.equal(p.recurringRules[0].active,false);assert.equal(p.recurringRules[0].archivedAt,'2026-02-01T00:00:00.000Z');assert.deepEqual(p.recurringOccurrences.map(x=>x.id),['paid']);assert.doesNotThrow(()=>normalizeSnapshot(p));});
test('инсайт не сообщает рост на ноль',async()=>{const {impulseInsight}=await import('../js/insights.js');assert.match(impulseInsight({total:1000,impulse:250,share:.25},{total:1000,share:.251}),/не изменилась/);assert.match(impulseInsight({total:1000,impulse:0,share:0},{total:1000,share:0}),/не было/);});
test('CSV записывает десятичную запятую без разделения колонки',()=>{const d=seed();d.operations=[{date:'2026-01-01',kind:'expense',amountMinor:12345,accountId:'a'}];assert.match(exportCSV(d),/;"123,45";/);});

test('удалённая активная подписка освобождает бюджет и не создаёт резерв заново',async()=>{
 const {removeRecurringRule,reconcileRecurringOccurrences}=await import('../js/recurrence.js');
 const {calculateBudget}=await import('../js/budget.js');
 const d=seed();
 d.baseBudgetMinor=10000;
 d.recurringRules=['remove','keep'].map((id,index)=>({id,name:id,active:true,amountMinor:(index+1)*100,accountId:'a',categoryId:null,anchorDate:'2026-01-01',cadence:'monthly'}));
 reconcileRecurringOccurrences(d,'2026-01-01');
 const before=calculateBudget(d,'2026-01-01');
 assert.equal(before.reserved,300);
 removeRecurringRule(d,'remove');
 reconcileRecurringOccurrences(d,'2026-01-01');
 const after=calculateBudget(d,'2026-01-01');
 assert.equal(after.reserved,200);
 assert.equal(after.available,before.available+100);
 assert.deepEqual(d.recurringOccurrences.map(row=>row.ruleId),['keep']);
 assert.doesNotThrow(()=>normalizeSnapshot(d));
});

test('инсайт одинаково округляет малые изменения в обе стороны',async()=>{
 const {impulseInsight}=await import('../js/insights.js');
 for(const priorShare of [.25,.249,.251]){
  const text=impulseInsight({total:1000,impulse:250,share:.25},{total:1000,share:priorShare});
  assert.match(text,/не изменилась/);
  assert.doesNotMatch(text,/выросла|снизилась/);
 }
});
