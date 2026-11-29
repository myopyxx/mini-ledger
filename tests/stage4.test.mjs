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
