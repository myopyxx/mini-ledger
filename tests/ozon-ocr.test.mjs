import test from 'node:test';
import assert from 'node:assert/strict';
import {parseBankScreenshotText as parse} from '../js/ozon-ocr.js';
const opts={nowDate:'2026-11-29',accounts:[{id:'oz',name:'Ozon Карта'}],categories:[{id:'food',name:'Продукты',kind:'expense'},{id:'ozon',name:'Ozon',kind:'expense'}]};
test('магазин, кешбэк и баланс не подменяют сумму',()=>{const r=parse('Ozon Банк\nПятёрочка\n− 599,50 ₽\nКешбэк\n30 ₽\nБаланс 9 000 ₽\n29 ноября',opts);assert.equal(r.amountMinor,59950);assert.equal(r.note,'Пятёрочка');assert.equal(r.categoryId,'food');assert.equal(r.date,'2026-11-29');});
test('Ozon с копейками и автосчётом',()=>{const r=parse('Ozon Карта\nOzon\n-1 499,50 ₽',opts);assert.equal(r.amountMinor,149950);assert.equal(r.accountId,'oz');assert.equal(r.categoryId,'ozon');});
test('пополнение',()=>{const r=parse('Пополнение\n+10 000 ₽\n29.11.2026',opts);assert.equal(r.kind,'income');assert.equal(r.amountMinor,1000000);});
test('перевод СБП и оплата СБП',()=>{assert.equal(parse('Перевод по СБП\nИван\n-1 250 ₽',opts).kind,'transfer');assert.equal(parse('Оплата по СБП\nМагнит\n1 200.00 ₽',opts).kind,'expense');});
test('префикс, вчера, шум экрана',()=>{const r=parse('MINI_LEDGER_OCR:\n15:20\nLTE\n83%\nМТС\nOzon Банк\nВчера\nМагнит\n-1\u00a0250 ₽\nЧек',opts);assert.equal(r.date,'2026-11-28');assert.equal(r.note,'Магнит');assert.equal(r.amountMinor,125000);});
test('пустой и нераспознанный текст',()=>{for(const text of ['',null,'Справка','Баланс 500 ₽'])assert.equal(parse(text,opts),null);});
test('русская короткая дата и граница года',()=>{assert.equal(parse('Дикси\n-50 ₽\n29 нояб. 2026',opts).date,'2026-11-29');assert.equal(parse('Дикси\n-50 ₽\nВчера',{...opts,nowDate:'2026-01-01'}).date,'2025-12-31');});

test('кешбэк до подписи не подменяет сумму покупки', () => {
 for (const text of [
  'Ozon Банк\n30 ₽\nКешбэк\nПятёрочка\n− 599,50 ₽\n29 ноября',
  '30 ₽\nКешбэк\n− 599,50 ₽\n29 ноября',
  '30 ₽\nКешбэк\nПятёрочка\n599,50 ₽\n29 ноября'
 ]) assert.equal(parse(text, opts).amountMinor, 59950);
});
test('сумма перед подписью кешбэка сохраняется при обычном порядке', () => {
 for (const cash of ['30 ₽', '+30 ₽']) {
  assert.equal(parse('Пятёрочка\n599,50 ₽\nКешбэк\n' + cash + '\n29 ноября', opts).amountMinor, 59950);
 }
 assert.equal(parse('Пятёрочка\n599,50 ₽\nКешбэк', opts).amountMinor, 59950);
});
test('рубли и неверная дата не прерывают поиск даты операции', () => {
 const dec = {...opts, nowDate: '2026-12-04'};
 assert.equal(parse('Пятёрочка\n− 599,50 руб.\n29 ноября', dec).date, '2026-11-29');
 assert.equal(parse('Пятёрочка\n− 599,50 руб.\n31 ноября\n29.11.2026', dec).date, '2026-11-29');
 assert.equal(parse('Пятёрочка\n− 599,50 руб.\nВчера', dec).date, '2026-12-03');
 assert.equal(parse('Пятёрочка\n− 599,50 руб.\n29 нояб.', {...dec, nowDate:'2026-01-01'}).date, '2025-11-29');
});
