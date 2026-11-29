import { cycleForDate, daysBetween } from './dates.js';
import { normalizeSnapshot } from './storage.js';
export function exportJSON(data) {return JSON.stringify({format:'mini-ledger-backup',version:1,data:normalizeSnapshot(data)},null,2);}
export function importJSON(text) {
 if(typeof text!=='string'||text.length>20*1024*1024) throw Error('Файл слишком большой');
 const value=JSON.parse(text);
 if(value.format!=='mini-ledger-backup'||value.version!==1||!value.data) throw Error('Это не резервная копия mini-ledger');
 const required=['operations','accounts','categories','templates','recurringRules','recurringOccurrences','goals','goalEntries','cyclePolicies','cycles','categoryBudgets','carrotDays','ozonCheckins'];
 for(const key of required) if(!Array.isArray(value.data[key])) throw Error(`В копии отсутствует ${key}`);
 if(!value.data.accounts.length||value.data.settings?.timeZone!=='Europe/Moscow') throw Error('Неверные настройки копии');
 const data=normalizeSnapshot(value.data);
 if(!['system','light','dark'].includes(data.settings.theme)||!['RUB','USD','EUR','GBP','JPY'].includes(data.settings.currency)) throw Error('Неподдерживаемые настройки');
 cycleForDate('2026-01-01',data.settings.cycle);
 for(const key of ['accounts','categories','templates','recurringRules','goals'])for(const row of data[key])if(typeof row.name!=='string'||!row.name.trim()||row.name.length>200)throw Error('Неверное название записи');
 for(const goal of data.goals)daysBetween('2026-01-01',goal.targetDate);
 for(const rule of data.recurringRules){daysBetween('2026-01-01',rule.anchorDate||rule.startDate);if(!['monthly','weekly','daily'].includes(rule.cadence)||!Number.isInteger(rule.interval||1)||(rule.interval||1)<1)throw Error('Неверный повтор платежа');}
 return data;
}
export function exportCSV(data) {
 const cell=value=>{let s=String(value??''); if(/^[=+@-]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
 const lines=[['Дата','Тип','Сумма','Валюта','Счёт','Куда','Категория','Контекст','Заметка','Пробная']];
 for(const o of data.operations) lines.push([o.date,o.kind==='transfer'?'T':o.kind,(o.amountMinor/(10**data.settings.currencyDigits)).toFixed(data.settings.currencyDigits).replace('.',','),data.settings.currency,data.accounts.find(a=>a.id===o.accountId)?.name,data.accounts.find(a=>a.id===o.toAccountId)?.name,data.categories.find(c=>c.id===o.categoryId)?.name,o.contextTag,o.note,o.isTrial?'Да':'Нет']);
 return '\uFEFF'+lines.map(r=>r.map(cell).join(';')).join('\r\n');
}
