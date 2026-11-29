import { evaluateExpression } from './money.js';
import { todayMoscow, daysBetween } from './dates.js';
const months=['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря'];
export function noteCategory(name){const n=name.toLocaleLowerCase('ru-RU');if(/сиги|сигарет/.test(n))return 'Сиги';if(/общ транс|дорога|проезд|такси/.test(n))return 'Проезд';if(/хаучик|хавка|хавчик|еда|шава|хава/.test(n))return 'Хавка';if(/сушняк|вода|флеш|энерджайзер/.test(n))return 'Сушняк';if(/озон|ozon/.test(n))return 'Ozon';if(/продукт|курица|овощи/.test(n))return 'Продукты';return null;}
export function parseNotes(text,{today=todayMoscow(),currency='RUB'}={}){
 if(typeof text!=='string'||text.length>200000)throw Error('Слишком длинные заметки. Импортируйте по частям.');
 const rows=[],unknown=[];let date=null;
 for(const [index,raw] of text.split(/\r?\n/).entries()){
 const line=raw.trim();if(!line)continue;
 const match=line.match(/^(\d{1,2})\s+([а-яё]+)(?:\s+(\d{4}))?\s*$/i);
 if(match&&months.includes(match[2].toLowerCase())){const month=months.indexOf(match[2].toLowerCase())+1;let year=Number(match[3]||today.slice(0,4));const civil=()=>`${year}-${String(month).padStart(2,'0')}-${match[1].padStart(2,'0')}`;if(!match[3]&&civil()>today)year--;try{daysBetween(civil(),today);date=civil();}catch{date=null;unknown.push({line:index+1,text:line});}continue;}
 const colon=line.indexOf(':'),name=colon<0?'Без названия':line.slice(0,colon).trim(),expression=colon<0?line:line.slice(colon+1);
 try{if(!date||!/^\s*[\d.,+\s]+\s*$/.test(expression))throw Error();const amountMinor=evaluateExpression(expression,currency);if(amountMinor<=0)throw Error();rows.push({date,note:name,categoryName:noteCategory(name),amountMinor});}catch{unknown.push({line:index+1,text:line});}
 }
 const total=rows.reduce((s,r)=>s+BigInt(r.amountMinor),0n);if(total>BigInt(Number.MAX_SAFE_INTEGER))throw Error('Сумма импорта слишком велика');
 return {rows,unknown,totalMinor:Number(total)};
}
export function habitProjection(data,start,end){
 const rows=data.operations.filter(o=>!o.isTrial&&o.kind==='expense'&&o.date>=start&&o.date<end);
 if(!rows.length)return null;
 const dates=[...new Set(rows.map(o=>o.date))].sort();const days=daysBetween(dates[0],dates.at(-1))+1;
 const amount=rows.filter(o=>{const name=data.categories.find(c=>c.id===o.categoryId)?.name||o.note||'';return ['Сиги','Сушняк'].includes(noteCategory(name));}).reduce((s,o)=>s+o.amountMinor,0);
 return amount?{amount,days,monthly:Math.round(amount/days*30)}:null;
}
