import { todayMoscow, addDays, daysBetween } from './dates.js';
const months=['янв','фев','мар','апр','мая','июн','июл','авг','сен','окт','ноя','дек'];
const noise=/^(?:ozon банк|ozon карта|детали операции|операция выполнена|успешно|чек|повторить|поделиться|справка|скрыть|служба поддержки|lte|5g|4g|мтс|билайн|мегафон|tele2|феникс|\d{1,2}:\d{2}|\d{1,3}\s*%)$/i;
const auxiliary=/к[еэ]шб[эе]к|начислено|баллы|морковки|комиссия|баланс|остаток|доступно/i;
const amountPattern=/([+−–-]?)\s*(\d[\d \u00a0\u202f]*(?:[.,]\d{2})?)\s*(?:₽|руб\.?)/i;
export function parseBankScreenshotText(rawText,{accounts=[],categories=[],nowDate}={}){
 if(typeof rawText!=='string'||rawText.length>100000)return null;
 const today=typeof nowDate==='string'?nowDate:todayMoscow(nowDate||new Date());
 const lines=rawText.replace(/^\s*MINI_LEDGER_OCR:\s*/i,'').split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
 let main=null;
 for(let i=0;i<lines.length;i++){
  const line=lines[i];if(auxiliary.test(line))continue;
  // A label may be on the line before or after its monetary value.
  if(auxiliary.test(lines[i-1]||'')&&!amountPattern.test(lines[i-1]))continue;
  const match=line.match(amountPattern);if(match){main=match;break;}
 }
 if(!main)return null;
 const numeric=main[2].replace(/[ \u00a0\u202f]/g,'').replace(',','.');
 const [rub,kopecks='']=numeric.split('.');const minor=BigInt(rub)*100n+BigInt(kopecks.padEnd(2,'0'));
 if(minor<=0n||minor>BigInt(Number.MAX_SAFE_INTEGER))return null;
 const full=lines.join('\n');
 const kind=main[1]==='+'||/пополнение|зачисление|возврат/i.test(full)?'income':/перевод/i.test(full)&&!/оплата по сбп/i.test(full)?'transfer':'expense';
 let date=today;
 const dateLine=lines.find(s=>/сегодня|вчера|\d{1,2}[.]\d{1,2}[.]\d{4}|\d{1,2}\s+[а-яё]+/i.test(s));
 if(dateLine){if(/вчера/i.test(dateLine))date=addDays(today,-1);else if(!/сегодня/i.test(dateLine)){
  const numericDate=dateLine.match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/),wordDate=dateLine.match(/(\d{1,2})\s+([а-яё]+)\.?\s*(\d{4})?/i);
  let year,month,day;if(numericDate){[,day,month,year]=numericDate;}else if(wordDate){day=wordDate[1];month=months.findIndex(m=>wordDate[2].toLowerCase().startsWith(m))+1;year=wordDate[3]||today.slice(0,4);}
  if(month){const candidate=`${year}-${String(month).padStart(2,'0')}-${String(day).padStart(2,'0')}`;try{daysBetween(candidate,today);date=candidate;if(!numericDate&&!wordDate[3]&&date>today)date=date.replace(/^\d{4}/,String(Number(year)-1));}catch{}}
 }}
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
