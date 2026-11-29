import test from 'node:test';
import assert from 'node:assert/strict';
import { clearHistory, applyCurrentBudget, validateEntryDate, refreshCarrot } from '../js/ledger-actions.js';
import { reconcileRecurringOccurrences } from '../js/recurrence.js';
import { calculateBudget } from '../js/budget.js';

const seed = () => ({ settings: { cycle: { kind: 'monthly', monthDay: 1 } }, meta: {}, baseBudgetMinor: 30000,
  cyclePolicies: [{ id:'p', kind:'monthly', monthDay:1, effectiveFrom:'2026-11-01', baseBudgetMinor:30000 }],
  accounts:[{id:'a',openingBalanceMinor:100}], templates:[{id:'t'}], categories:[], goals:[], goalEntries:[],
  recurringRules:[{id:'r',anchorDate:'2026-11-01',cadence:'daily',accountId:'a',amountMinor:1}],
  recurringOccurrences:[], operations:[], carrotDays:[], ozonCheckins:['2026-11-28'] });

test('очистка истории сохраняет счета и шаблоны и не возвращает старые резервы', () => {
 const data=seed(); reconcileRecurringOccurrences(data,'2026-11-29'); data.operations.push({id:'x'});
 clearHistory(data,'2026-11-29'); assert.equal(data.operations.length,0); assert.equal(data.recurringOccurrences.length,0);
 assert.equal(data.accounts[0].openingBalanceMinor,100); assert.equal(data.templates[0].id,'t');
 reconcileRecurringOccurrences(data,'2026-11-29'); assert.ok(data.recurringOccurrences.every(o=>o.dueDate>'2026-11-29'));
});
test('вчерашняя операция учитывается в цикле и награде',()=>{
 const data=seed(); assert.equal(validateEntryDate('2026-11-28','2026-11-29'),'2026-11-28');
 assert.throws(()=>validateEntryDate('2026-11-30','2026-11-29'));
 data.operations.push({id:'x',date:'2026-11-28',kind:'expense',amountMinor:100});
 refreshCarrot(data,'2026-11-28','2026-11-29');
 assert.equal(calculateBudget(data,'2026-11-29').spent,100); assert.equal(data.carrotDays[0].status,'earned');
});
test('бюджет активной политики изменяется сразу',()=>{
 const data=seed(); applyCurrentBudget(data,'2026-11-29',60000);
 assert.equal(calculateBudget(data,'2026-11-29').baseBudget,60000);
});
