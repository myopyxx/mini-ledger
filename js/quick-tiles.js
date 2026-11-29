import { noteCategory } from './notes-import.js';

// Unique names from the handwritten October list. Repeated purchases share one tile.
export const tileDefaults=[
 ['Сиги',28000,'instant','category'],['Проезд',6000,'instant','transport'],['Сушняк',10000,'instant','coffee'],
 ['Продукты',0,'ask-amount','basket'],['Хавка',0,'ask-amount','food'],['Озон',0,'ask-amount','bag'],
 ['Общ транс',0,'ask-amount','transport'],['Хаучик',0,'ask-amount','food'],['Биг сушняк',5600,'instant','coffee'],
 ['Сушняк и хаучик',0,'ask-amount','food'],['Штаны',0,'ask-amount','category'],['Мыло',4000,'instant','category'],
 ['Сигареты',28000,'instant','category'],['Дорога',0,'ask-amount','transport'],['Курица',0,'ask-amount','basket'],
 ['Овощи',0,'ask-amount','basket'],['Развлекуха',0,'ask-amount','gift'],['Еда',0,'ask-amount','food'],
 ['Вафли',0,'ask-amount','food'],['Полотенца',0,'ask-amount','category'],['Энерджайзер',20000,'instant','coffee'],
 ['Твикс',10000,'instant','food'],['Такси',0,'ask-amount','transport'],['Булки',15000,'instant','food'],
 ['Вода',5000,'instant','coffee'],['Шава',0,'ask-amount','food'],['Кофе',0,'ask-amount','coffee'],
 ['Всякое',0,'ask-amount','category'],['Машинка',0,'ask-amount','category'],['Флеш',10000,'instant','coffee'],
 ['Подгон босятский',0,'ask-amount','gift'],['Сиги и тд',0,'ask-amount','category'],['Без названия',0,'ask-amount','category'],
];
const oldNames=['Сиги','Проезд','Сушняк','Продукты','Хавка','Ozon'];
export function hasOldTilePreset(data){const names=[...data.templates].sort((a,b)=>a.sortOrder-b.sortOrder).map(t=>t.name);return names.length===oldNames.length&&oldNames.every((name,index)=>names[index]===name);}
export function recentPrices(data,categoryId){return [...new Set(data.operations.filter(o=>!o.isTrial&&o.kind==='expense'&&o.categoryId===categoryId&&o.amountMinor>0).slice().sort((a,b)=>String(b.updatedAt||b.createdAt||b.date).localeCompare(String(a.updatedAt||a.createdAt||a.date))).map(o=>o.amountMinor))].slice(0,4);}
export function tileMode(template){return template.mode||'instant';}
export function tileCount(data,template,date){return data.operations.filter(o=>!o.isTrial&&o.date===date&&o.templateId===template.id).length;}
export function configureTiles(data,stamp){const account=data.accounts.find(a=>a.name==='Ozon Карта')||data.accounts[0],previous=new Map(data.templates.map(t=>[t.name,t]));data.templates=tileDefaults.map(([name,amountMinor,mode,iconKey],sortOrder)=>{const categoryName=noteCategory(name)||name;let category=data.categories.find(c=>c.kind==='expense'&&c.name===categoryName);if(!category){category=stamp({name:categoryName,kind:'expense',iconKey,colorToken:'blue',sortOrder:data.categories.length});data.categories.push(category);}const prior=previous.get(name==='Озон'?'Ozon':name);return {...(prior||stamp({})),name,amountMinor,mode,iconKey,sortOrder,categoryId:category.id,accountId:account.id,contextTag:'Нужное',note:name,kind:'expense',recentAmounts:[]};});}
// Add the preset once while retaining existing templates and their identifiers.
export function addNotesTiles(data,stamp){
 if(data.settings.notesTilesAdded || data.settings.currency!=='RUB')return false;
 const existing=data.templates;
 const presetData={accounts:data.accounts,categories:data.categories,templates:[],settings:data.settings};
 configureTiles(presetData,stamp);
 const byName=new Map(existing.map(t=>[t.name.toLocaleLowerCase('ru-RU'),t]));
 const used=new Set();
 const preset=presetData.templates.map((tile,index)=>{
  const match=byName.get(tile.name.toLocaleLowerCase('ru-RU')) || (tile.name==='Озон'?byName.get('ozon'):null);
  if(match){used.add(match.id);return {...match,sortOrder:index};}
  return tile;
 });
 const rest=existing.filter(t=>!used.has(t.id)).map((t,i)=>({...t,sortOrder:preset.length+i}));
 data.templates=[...preset,...rest];data.settings.notesTilesAdded=true;return true;
}
