import { evaluateExpression } from './money.js';
export const initialFilters = () => ({query:'',accountId:null,kind:'all',categoryId:null,sort:'date-desc'});
export const sortLabels = {'date-desc':'Сначала новые','date-asc':'Сначала старые','amount-desc':'Сначала крупные','amount-asc':'Сначала мелкие'};
export const kindLabels = {all:'Все',expense:'Расход',income:'Доход',transfer:'Перевод'};
export function updateFilters(state, change, categories) {
 const next={...state,...change};
 if(next.kind==='transfer'||(next.categoryId && next.categoryId!=='uncategorized' && next.kind!=='all' && !categories.some(c=>c.id===next.categoryId&&c.kind===next.kind)))next.categoryId=null;
 return next;
}
export function countRules(s){return Number(!!s.accountId)+Number(s.kind!=='all')+Number(!!s.categoryId)+Number(s.sort!=='date-desc');}
export function selectOperations(data,state){
 const query=state.query.trim().toLocaleLowerCase('ru-RU');let exact=null;
 if(/^\d+(?:[.,]\d+)?$/.test(query))try{exact=evaluateExpression(query,data.settings.currency);}catch{}
 const rows=data.operations.filter(o=>{
  if(state.accountId&&o.accountId!==state.accountId&&o.toAccountId!==state.accountId)return false;
  if(state.kind!=='all'&&o.kind!==state.kind)return false;
  if(state.categoryId==='uncategorized'&&o.categoryId)return false;
  if(state.categoryId&&state.categoryId!=='uncategorized'&&o.categoryId!==state.categoryId)return false;
  if(!query)return true;const category=data.categories.find(c=>c.id===o.categoryId);
  return [o.note,o.contextTag,category?.name,...(o.tags||[])].join(' ').toLocaleLowerCase('ru-RU').includes(query)||(exact!==null&&o.amountMinor===exact);
 });
 const asc=state.sort.endsWith('asc')?1:-1;
 rows.sort((a,b)=>{const date=a.date.localeCompare(b.date)||String(a.createdAt||'').localeCompare(String(b.createdAt||''))||String(a.id).localeCompare(String(b.id));return state.sort.startsWith('amount')?asc*(a.amountMinor-b.amountMinor)||-date:asc*date;});
 const total=rows.filter(o=>!o.isTrial).reduce((s,o)=>s+BigInt(o.amountMinor),0n);
 const amount=total<=BigInt(Number.MAX_SAFE_INTEGER)?Number(total):null;
 return {rows,amount,realCount:rows.filter(o=>!o.isTrial).length,grouped:state.sort.startsWith('date')};
}
