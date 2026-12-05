import { todayMoscow, addDays, daysBetween } from './dates.js';
const months = [
 /^(?:янв|январь|января)$/, /^(?:фев|февр|февраль|февраля)$/,
 /^(?:мар|март|марта)$/, /^(?:апр|апрель|апреля)$/, /^(?:май|мая)$/,
 /^(?:июн|июнь|июня)$/, /^(?:июл|июль|июля)$/,
 /^(?:авг|август|августа)$/, /^(?:сен|сент|сентябрь|сентября)$/,
 /^(?:окт|октябрь|октября)$/, /^(?:ноя|нояб|ноябрь|ноября)$/,
 /^(?:дек|декабрь|декабря)$/
];
function receiptDate(lines, today) {
 for (const line of lines) {
  const relative = line.match(/(?:^|[^\p{L}\p{N}])(сегодня|вчера)(?=$|[^\p{L}\p{N}])/iu);
  if (relative) return relative[1].toLowerCase() === 'вчера' ? addDays(today, -1) : today;
  const numeric = line.match(/(?:^|[^\p{L}\p{N}])(\d{1,2})\.(\d{1,2})\.(\d{4})(?!\d)/u);
  const word = !numeric && line.match(/(?:^|[^\p{L}\p{N}])(\d{1,2})\s+([а-яё]+)\.?(?:\s+(\d{4})(?!\d))?/iu);
  if (!numeric && !word) continue;
  const [, day, token, explicitYear] = numeric || word;
  const month = numeric ? Number(token) : months.findIndex(pattern => pattern.test(token.toLowerCase())) + 1;
  if (!month) continue;
  let year = Number(explicitYear || today.slice(0, 4));
  const dayMonth = String(month).padStart(2, '0') + '-' + day.padStart(2, '0');
  if (!explicitYear && year + '-' + dayMonth > today) year--;
  const candidate = String(year).padStart(4, '0') + '-' + dayMonth;
  try { daysBetween(candidate, today); return candidate; } catch { /* Keep looking for a valid date. */ }
 }
 return today;
}
const noise=/^(?:ozon банк|ozon карта|детали операции|операция выполнена|успешно|чек|повторить|поделиться|справка|скрыть|служба поддержки|lte|5g|4g|мтс|билайн|мегафон|tele2|феникс|\d{1,2}:\d{2}|\d{1,3}\s*%)$/i;
const auxiliary=/к[еэ]шб[эе]к|начислено|баллы|морковки|комиссия|баланс|остаток|доступно/i;
const amountPattern=/([+−–-]?)\s*(\d[\d \u00a0\u202f]*(?:[.,]\d{2})?)\s*(?:₽|руб\.?)/i;
export function parseBankScreenshotText(rawText,{accounts=[],categories=[],nowDate}={}){
 if(typeof rawText!=='string'||rawText.length>100000)return null;
 const today=typeof nowDate==='string'?nowDate:todayMoscow(nowDate||new Date());
 const lines=rawText.replace(/^\s*MINI_LEDGER_OCR:\s*/i,'').split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
 const candidates = [];
 for (let i = 0; i < lines.length; i++) {
  const line = lines[i];
  if (auxiliary.test(line)) continue;
  const match = line.match(amountPattern);
  if (!match) continue;
  const previous = lines[i - 1] || '';
  if (auxiliary.test(previous) && !amountPattern.test(previous)) {
   // A signed debit can be the purchase immediately after a reversed cashback pair.
   const beforeLabel = candidates[candidates.length - 1];
   const isDebit = /^[−–-]$/.test(match[1]);
   if (!isDebit || beforeLabel?.index !== i - 2 || !beforeLabel.reversedAux) continue;
  }
  const next = lines[i + 1] || '';
  const afterLabel = (lines[i + 2] || '').match(amountPattern);
  const isStandalone = match[0].trim() === line;
  // Prefer the forward pair when a cashback label already has a value after it.
  const reversedAux = !match[1] && isStandalone && auxiliary.test(next) && !amountPattern.test(next)
   && (!afterLabel || /^[−–-]$/.test(afterLabel[1]));
  candidates.push({ match, index: i, reversedAux });
 }
 const main = (candidates.find(candidate => !candidate.reversedAux) || candidates[0])?.match;
 if(!main)return null;
 const numeric=main[2].replace(/[ \u00a0\u202f]/g,'').replace(',','.');
 const [rub,kopecks='']=numeric.split('.');const minor=BigInt(rub)*100n+BigInt(kopecks.padEnd(2,'0'));
 if(minor<=0n||minor>BigInt(Number.MAX_SAFE_INTEGER))return null;
 const full=lines.join('\n');
 const kind=main[1]==='+'||/пополнение|зачисление|возврат/i.test(full)?'income':/перевод/i.test(full)&&!/оплата по сбп/i.test(full)?'transfer':'expense';
 const date = receiptDate(lines, today);
 const note=lines.find(s=>!noise.test(s)&&!auxiliary.test(s)&&!amountPattern.test(s)&&!/^сегодня|^вчера|^\d{1,2}[.\s]|^оплата|^покупка|^перевод|^пополнение|^зачисление|^возврат/i.test(s))||'';
 let names=[];
 if(/пят[её]рочка|магнит|дикси|вкусвилл|лента|красное/i.test(note))names=['продукты'];
 else if(/ozon|озон/i.test(note))names=['ozon','озон','заказ ozon'];
 else if(/яндекс go|такси|метро|транспорт/i.test(note))names=['проезд','такси / проезд'];
 else if(/кофе|вкусно|додо|бургер/i.test(note))names=['кафе','еда','хавка','кофе'];
 const category=kind==='transfer'?null:categories.find(c=>c.kind===kind&&!c.archivedAt&&names.includes(c.name.toLowerCase()));
 const account=/ozon|озон/i.test(full)?accounts.find(a=>!a.archivedAt&&/ozon|озон/i.test(a.name)):null;
 return {amountMinor:Number(minor),kind,accountId:account?.id||null,categoryId:category?.id||null,date,note:note.slice(0,140)};
}
