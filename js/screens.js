import { forecastRecurring, removeRecurringRule } from './recurrence.js';
import { hasMoney } from './storage.js';
import { habitProjection } from './notes-import.js';
import { analyze, goalProgress, impulseInsight } from './insights.js';
import { exportJSON, importJSON, exportCSV } from './backup.js';
import { addDays, daysBetween } from './dates.js';

export function createScreens(ctx) {
 const {get,commit,render,money,esc,stamp,today,budget,modal,close,toast,amount,icon}=ctx;
 let offset=0,monthOffset=0,selectedDay=null;
 const button=(label,action,id='',className='button-secondary')=>`<button type="button" class="${className}" data-action="s4-${action}" data-id="${esc(id)}">${esc(label)}</button>`;
 const heading=title=>`<header class="page-header"><h1>${title}</h1><div class="header-actions"><button type="button" class="icon-button" data-action="toggle-privacy" aria-pressed="${get().settings.privacyEnabled}" aria-label="${get().settings.privacyEnabled?'Показать суммы':'Скрыть суммы'}">${icon(get().settings.privacyEnabled?'eyeOff':'eye')}</button></div></header>`;
 const compact=n=>{const v=n/(10**get().settings.currencyDigits);return v<1000?new Intl.NumberFormat('ru-RU',{maximumFractionDigits:0}).format(v):new Intl.NumberFormat('ru-RU',{maximumFractionDigits:v<10000?1:0}).format(v/1000)+'к';};
 let pendingImport=null;
 const confirmSheet=(title,description,action,id='')=>modal(`${ctx.header(title)}<div class="sheet-form"><p>${esc(description)}</p>${button('Подтвердить',action,id,action==='pay-confirm'?'button-primary':'button-destructive')}<button type="button" class="button-secondary" data-action="close-sheet">Отмена</button></div>`,'confirm');
 const card=(title,body,action='',className='')=>`<section class="detail-card ${className}"><div class="detail-card-heading card-header"><h2>${title}</h2>${action}</div>${body}</section>`;
 const monthLabel=date=>{
   const parts=new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Moscow',month:'long',year:'numeric'}).formatToParts(new Date(date+'T09:00:00Z'));
   const month=parts.find(p=>p.type==='month').value;
   return `${month.charAt(0).toLocaleUpperCase('ru-RU')}${month.slice(1)} ${parts.find(p=>p.type==='year').value}`;
 };
 const dateLabel=date=>new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Moscow',day:'numeric',month:'long',year:'numeric'}).format(new Date(date+'T09:00:00Z'));
 const shortDate=date=>new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Moscow',day:'numeric',month:'short'}).format(new Date(date+'T09:00:00Z'));
 const list=rows=>rows.length?rows.map(o=>`<div class="detail-row operation-summary"><span>${o.kind==='transfer'?'T · ':o.occurrenceId?'R · ':''}${esc(o.note||get().categories.find(c=>c.id===o.categoryId)?.name||'Без категории')}<small>${esc(o.date)} · ${esc(get().accounts.find(a=>a.id===o.accountId)?.name)}</small></span><strong class="private-money">${esc(money(o.amountMinor))}</strong></div>`).join(''):'<p class="card-caption">Здесь пока нет операций.</p>';
 const addButton=(key,label)=>`<button type="button" class="button-tertiary card-add" data-action="s4-edit" data-id="${key}:" aria-label="${esc(label)}"><span aria-hidden="true">+</span> Добавить</button>`;

 function analytics() {
   const d=get(),current=budget();
   const period=offset===0?current:ctx.budgetAt(addDays(current.start,-1));
   const {start,end}=period;
   const previousPeriod=ctx.budgetAt(addDays(start,-1));
   const a=analyze(d,start,end),prior=analyze(d,previousPeriod.start,start),hidden=d.settings.privacyEnabled;
   const habit=habitProjection(d,start,end);
   const palette=['var(--blue)','var(--mint)','var(--amber)','var(--coral)','var(--indigo-text)','var(--text-secondary)'];
   let cursor=0;
   const segments=hidden?'':a.categories.map(([id,sum],i)=>{
     const length=a.total?sum/a.total*251.327:0;
     const name=d.categories.find(c=>c.id===id)?.name||'Без категории';
     const segment=`<circle data-sector="${i}" data-start="${cursor/251.327}" data-end="${(cursor+length)/251.327}" data-label="${esc(name)}" data-amount="${esc(money(sum))}" cx="50" cy="50" r="40" fill="none" stroke="${palette[i%palette.length]}" stroke-width="10" stroke-dasharray="${length} 251.327" stroke-dashoffset="${-cursor}"/>`;
     cursor+=length;
     return segment;
   }).join('');
   const now=today(),md=new Date(now+'T09:00:00Z');
   md.setUTCMonth(md.getUTCMonth()+monthOffset,1);
   const first=`${md.getUTCFullYear()}-${String(md.getUTCMonth()+1).padStart(2,'0')}-01`;
   const count=new Date(Date.UTC(md.getUTCFullYear(),md.getUTCMonth()+1,0)).getUTCDate();
   const pad=(new Date(first+'T09:00:00Z').getUTCDay()+6)%7;
   const daily=Array.from({length:count},(_,i)=>{
     const date=addDays(first,i),rows=d.operations.filter(o=>o.date===date&&!o.isTrial);
     return {date,exp:rows.filter(o=>o.kind==='expense').reduce((sum,o)=>sum+o.amountMinor,0),inc:rows.filter(o=>o.kind==='income').reduce((sum,o)=>sum+o.amountMinor,0)};
   });
   const max=Math.max(1,...daily.map(x=>x.exp));
   const insight=hidden?'Суммы и финансовая статистика скрыты.':impulseInsight(a,prior);
   const categoryList=a.categories.map(([id,sum],i)=>{
     const cat=d.categories.find(c=>c.id===id);
     const limit=d.categoryBudgets.find(b=>b.categoryId===id&&b.policyId===period.policy.id)?.limitMinor||0;
     const ratio=limit?sum/limit:0;
     const color=ratio>1?'var(--coral)':offset===0&&ratio>current.pace?'var(--amber)':'var(--blue)';
     return `<div class="category-budget"><div class="detail-row"><span class="category-legend"><i class="legend-dot" style="background:${palette[i%palette.length]}" aria-hidden="true"></i>${esc(cat?.name||'Без категории')}</span><strong class="private-money">${esc(money(sum))}</strong></div>${limit?`<div class="pace-track private-chart" ${hidden?'hidden':''}><i style="transform:scaleX(${Math.min(1,ratio)});background:${color}"></i>${offset===0?`<b style="left:${Math.min(100,current.pace*100)}%" aria-hidden="true">▾</b>`:''}</div><p class="category-limit private-money">Лимит ${esc(money(limit))}</p>`:''}</div>`;
   }).join('');
   return heading('Аналитика')+
     `<div class="entry-kind period-control" role="group" aria-label="Период аналитики">${[0,-1].map(n=>`<button type="button" class="${offset===n?'is-selected':''}" aria-pressed="${offset===n}" data-action="s4-period" data-id="${n}">${n===0?'Текущий':'Прошлый'}</button>`).join('')}</div><p class="period-caption">${shortDate(start)} — ${shortDate(addDays(end,-1))}</p>`+
     card('Структура трат',`<div class="spending-ring"><svg class="donut" viewBox="0 0 100 100" aria-hidden="true"><circle class="donut-track" cx="50" cy="50" r="40" fill="none" stroke-width="${!a.total||hidden?5:10}"/>${segments}</svg><div class="donut-center"><span>Всего</span><strong class="private-money" aria-label="${esc(money(a.total))}">${hidden?'••••':esc(money(a.total))}</strong></div></div>${categoryList||'<p class="card-caption chart-empty">Пока нет расходов за этот период.</p>'}`)+
     card('Ваш ритм',`<p class="impulse-share">${hidden?'Доля скрыта':`Импульсивные покупки <strong>${Math.round(a.share*100)}%</strong>`}</p><p class="card-caption">${insight}</p>`)+
     (habit?card('Привычки за месяц',`<p class="private-money">${esc(money(habit.monthly))}</p><p class="card-caption">Сиги и напитки: проекция на 30 дней по ${habit.days} дням наблюдения, а не прогноз обязательных расходов.</p>`):'')+
     card('Календарь',`<div class="calendar-heading"><button type="button" class="icon-button calendar-arrow" data-action="s4-month" data-id="-1" aria-label="Предыдущий месяц">${icon('chevronLeft')}</button><h3>${monthLabel(first)}</h3><button type="button" class="icon-button calendar-arrow" data-action="s4-month" data-id="1" aria-label="Следующий месяц">${icon('chevronRight')}</button></div><div class="heatmap">${['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].map(day=>`<span class="weekday">${day}</span>`).join('')}${'<span aria-hidden="true"></span>'.repeat(pad)}${daily.map((x,i)=>`<button type="button" class="heat-day ${x.date===now?'is-today':''} ${x.date===selectedDay?'is-selected':''}" data-action="s4-day" data-id="${x.date}" aria-label="${esc(dateLabel(x.date))}${x.date===now?', сегодня':''}" aria-pressed="${x.date===selectedDay}" ${x.date===now?'aria-current="date"':''} style="--day-heat:${hidden?0:x.exp/max*.25}"><span class="day-number">${i+1}</span>${x.exp||x.inc?`<span class="day-totals"><small class="private-money">${hidden?'••':x.exp?esc(compact(x.exp)):''}</small>${x.inc?`<small class="private-money day-income">${hidden?'••':'+'+esc(compact(x.inc))}</small>`:''}</span>`:''}</button>`).join('')}</div>${selectedDay?`<div class="calendar-detail"><h3>${shortDate(selectedDay)}</h3>${list(d.operations.filter(o=>o.date===selectedDay))}</div>`:'<p class="card-caption calendar-hint">Нажмите на день, чтобы увидеть операции.</p>'}`,'','calendar-card');
 }

 function plan() {
   const d=get(),rules=d.recurringRules.filter(r=>!r.archivedAt&&r.active!==false);
   const payments=d.recurringOccurrences.filter(o=>o.status==='reserved').sort((a,b)=>a.dueDate.localeCompare(b.dueDate));
   return heading('План')+card('Регулярные платежи',
     (!rules.length?'<p class="card-caption">Добавьте подписки и обязательные платежи — зарезервируем их в бюджете.</p>':'')+
     rules.map(r=>{const next=forecastRecurring(r,today());return `<div class="plan-rule"><span class="recurring-badge" aria-label="Регулярный платёж">R</span><div class="plan-rule-copy"><strong>${esc(r.name)}</strong><small>${next?shortDate(next):'Нет будущих списаний'} · <span class="private-money">${esc(money(r.amountMinor))}</span></small></div><button type="button" class="icon-button row-icon" data-action="s4-edit" data-id="recurringRules:${esc(r.id)}" aria-label="Изменить ${esc(r.name)}">${icon('more')}</button></div>`;}).join('')+
     (payments.length?`<div class="payments-due"><h3 class="list-caption">К оплате</h3>${payments.map(o=>{const days=daysBetween(today(),o.dueDate);return `<div class="payment-row"><span class="recurring-badge" aria-hidden="true">R</span><div class="payment-copy"><strong>${esc(o.name)}</strong><small>${shortDate(o.dueDate)}${days<=3?` · <span class="payment-warning">${days<0?'Дата прошла':days===0?'Сегодня':'Скоро списание'}</span>`:''}</small></div><div class="payment-actions"><span class="private-money">${esc(money(o.amountMinor))}</span>${button('Оплатить','pay',o.id,'button-tertiary payment-button')}</div></div>`;}).join('')}</div>`:''),addButton('recurringRules','Добавить платёж'))+
     card('Копилки',(!d.goals.length?'<p class="card-caption">На что хочется накопить? Начните с одной&nbsp;цели.</p>':'')+d.goals.map(g=>{
       const p=goalProgress(d,g,today());
       return `<div class="goal"><div class="goal-heading"><h3>${esc(g.name)}</h3><button type="button" class="icon-button row-icon" data-action="s4-edit" data-id="goals:${esc(g.id)}" aria-label="Изменить ${esc(g.name)}">${icon('more')}</button></div><p class="goal-amount private-money"><strong>${esc(money(p.saved))}</strong><span> из ${esc(money(g.targetMinor))}</span></p><div class="pace-track private-chart" ${d.settings.privacyEnabled?'hidden':''}><i style="transform:scaleX(${p.progress})"></i></div><p class="card-caption">К ${dateLabel(g.targetDate)}</p><p class="card-caption private-money">${p.left?'По '+esc(money(p.weekly))+' в неделю':'Цель достигнута'}</p>${button('Пополнить','fund',g.id,'button-tertiary goal-fund')}</div>`;
     }).join(''),addButton('goals','Новая цель'));
 }

 const settingsRow=(label,action,value='',valueClass='')=>`<button type="button" class="settings-row" data-action="${action}"><span class="settings-label">${label}</span><span class="settings-value ${valueClass}">${value}</span>${icon('chevronRight','row-chevron')}</button>`;
 const switchRow=(label,action,checked)=>`<button type="button" class="settings-row settings-switch" role="switch" aria-checked="${checked}" data-action="${action}"><span class="settings-label">${label}</span><span class="switch-track" aria-hidden="true"><span></span></span></button>`;
 const settingsGroup=(title,rows,footer='',action='')=>`<section class="settings-group"><div class="section-heading"><h2>${title}</h2>${action}</div><div class="settings-list">${rows}</div>${footer?`<p class="settings-footnote">${footer}</p>`:''}</section>`;
 function settings() {
   const d=get(),last=d.meta.lastBackupAt,old=!last||Date.now()-new Date(last).getTime()>14*86400000;
   const current=budget(),themeLabel={system:'Системная',light:'Светлая',dark:'Тёмная'}[d.settings.theme];
   const groups=['accounts','categories','templates'].map(key=>{
     const titles={accounts:'Счета',categories:'Категории',templates:'Шаблоны'};
     const addLabels={accounts:'Добавить счёт',categories:'Добавить категорию',templates:'Добавить шаблон'};
     const rows=d[key].map((row,i)=>`<div class="settings-entity-row"><button type="button" class="settings-row entity-edit" data-action="s4-edit" data-id="${key}:${esc(row.id)}" aria-label="Изменить ${esc(row.name)}"><span class="settings-label">${esc(row.name)}</span>${icon('chevronRight','row-chevron')}</button><button type="button" class="icon-button row-icon reorder-button" data-action="s4-move" data-id="${key}:${esc(row.id)}" aria-label="Переместить ${esc(row.name)} выше" ${i===0?'disabled':''}>${icon('arrowUp')}</button></div>`).join('');
     return settingsGroup(titles[key],rows||'<p class="settings-empty">Пока ничего нет.</p>','',addButton(key,addLabels[key]));
   }).join('');
   return heading('Настройки')+
     settingsGroup('Бюджет',settingsRow('Бюджет и цикл','edit-cycle',esc(money(current.baseBudget)),'private-money')+settingsRow('Валюта','s4-currency',esc(d.settings.currency)),'Бюджет можно применить сразу; цикл изменится со следующего периода. Валюту можно сменить до первых записей.')+
     settingsGroup('Оформление и приватность',settingsRow('Тема','cycle-theme',themeLabel)+switchRow('Звуки','toggle-sound',d.settings.soundEnabled!==false)+switchRow('Скрывать суммы','s4-privacy',!!d.settings.privacyEnabled)+switchRow('Чек-ин Ozon','s4-ozon',!!d.settings.ozonCheckinEnabled),'Чек-ин напоминает забрать морковки в Ozon. Его можно отключить, когда акция закончится.')+
     groups+
     settingsGroup('Резервные копии',`<div class="backup-status"><span class="list-caption">Хранилище</span><p>${esc(ctx.storageLabel())}</p></div><div class="backup-status"><span class="list-caption">Последняя копия JSON</span><p>${last?new Date(last).toLocaleString('ru-RU',{timeZone:'Europe/Moscow'}):'Вы ещё не сохраняли копию'}</p>${old?'<small>Сохраните копию, чтобы ваши записи были под рукой.</small>':''}</div>`+settingsRow('Импорт из Заметок','notes-import')+settingsRow('Скачать JSON','s4-json')+settingsRow('Скачать CSV','s4-csv')+`<label class="settings-row import-row"><span class="settings-label">Восстановить JSON</span>${icon('chevronRight','row-chevron')}<input class="sr-only" id="backup-file" type="file" accept=".json,application/json"></label>`,'Данные хранятся только на этом устройстве. Скачанная копия поможет их восстановить.')+
     settingsGroup('Сброс данных',settingsRow('Очистить операции и историю','s4-reset-history')+settingsRow('Полный сброс приложения','s4-reset-full'));
 }
 const option=(id,label,selected)=>`<option value="${esc(id)}" ${id===selected?'selected':''}>${esc(label)}</option>`;
 function editor(key,id){const d=get(),r=d[key].find(x=>x.id===id)||{},field=(label,name,value='',type='text',placeholder='')=>`<label class="field-group${type==='date'?' date-field':''}">${label}<input class="text-input" name="${name}" type="${type}" value="${esc(value)}"${placeholder?` placeholder="${esc(placeholder)}"`:''} required maxlength="80"></label>`,acc=(name,value)=>`<label>Счёт<select class="text-input" name="${name}">${d.accounts.map(a=>option(a.id,a.name,value)).join('')}</select></label>`;
 let fields=field('Название','name',r.name||'');
 if(key==='accounts')fields+=field('Начальный остаток','value',ctx.input(r.openingBalanceMinor||0));
 if(key==='categories')fields+=`<label>Тип<select name="kind" class="text-input">${['expense','income'].map(k=>option(k,k==='expense'?'Расход':'Доход',r.kind)).join('')}</select></label>`+field('Лимит категории за текущий цикл','value',ctx.input(d.categoryBudgets.find(b=>b.categoryId===id&&b.policyId===budget().policy.id)?.limitMinor||0));
 if(['templates','recurringRules'].includes(key))fields+=field('Сумма','value',key==='recurringRules'&&!r.amountMinor?'':ctx.input(r.amountMinor||0),'text',key==='recurringRules'?'0':'')+acc('accountId',r.accountId)+`<label>Категория<select class="text-input" name="categoryId">${option('','Без категории',r.categoryId)}${d.categories.filter(c=>c.kind==='expense').map(c=>option(c.id,c.name,r.categoryId)).join('')}</select></label>`;
 if(key==='recurringRules')fields+=field('Первое списание','date',r.anchorDate||today(),'date')+`<label>Повтор<select name="cadence" class="text-input">${['monthly','weekly','daily'].map(k=>option(k,({monthly:'Ежемесячно',weekly:'Еженедельно',daily:'Ежедневно'})[k],r.cadence)).join('')}</select></label>`;
 if(key==='goals')fields+=field('Целевая сумма','value',r.targetMinor?ctx.input(r.targetMinor):'','text','0')+field('Накопить к','date',r.targetDate||addDays(today(),90),'date')+acc('accountId',r.accountId||d.accounts.find(a=>a.kind==='savings')?.id);
 const title=key==='recurringRules'?(id?'Изменить платёж':'Новый регулярный платёж'):key==='goals'?(id?'Изменить копилку':'Новая копилка'):'Настроить';
 modal(`${ctx.header(title)}<form id="entity-editor" class="sheet-form" data-key="${key}" data-id="${esc(id)}">${fields}<p class="error-message" role="alert"></p><button class="button-primary">Сохранить</button>${id?button('Удалить','delete',key+':'+id):''}</form>`,'entity');
 }
 async function click(action,id){const d=get();if(!action.startsWith('s4-'))return false;const act=action.slice(3);
 if(act==='period'){offset=Number(id);render();}else if(act==='month'){monthOffset+=Number(id);render();}else if(act==='day'){selectedDay=id;render();}
 else if(act==='reset-history'||act==='reset-full'){const full=act==='reset-full';modal(`${ctx.header(full?'Полный сброс':'Очистить историю')}<div class="sheet-form reset-form"><p>${full?'Все данные будут удалены. Приложение откроется заново.':'Операции, пополнения, списания и отметки будут удалены. Счета, шаблоны и планы останутся.'}</p>${button('Сначала скачать JSON-копию','reset-backup','','button-secondary')}<label class="reset-ack"><input type="checkbox" id="reset-ack"> Понимаю, что записи нельзя вернуть</label><button type="button" class="button-destructive" data-action="s4-reset-confirm" data-id="${full?'full':'history'}" disabled>Удалить данные</button></div>`,'reset');}
 else if(act==='reset-backup'){const url=URL.createObjectURL(new Blob([exportJSON(d)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download=`mini-ledger-${today()}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);}
 else if(act==='reset-confirm'){if(!document.querySelector('#reset-ack')?.checked)throw Error('Подтвердите удаление');await ctx.reset(id);close();render();toast('Данные удалены');}
 else if(act==='privacy'||act==='ozon'){await commit(c=>{const k=act==='privacy'?'privacyEnabled':'ozonCheckinEnabled';c.settings[k]=!c.settings[k];});render();document.querySelector(`[data-action="${action}"]`)?.focus({preventScroll:true});}
 else if(act==='edit'){const [key,rid]=id.split(':');if(key==='templates')ctx.editTemplate(rid||null);else editor(key,rid);}
 else if(act==='move'){const [key,rid]=id.split(':');await commit(c=>{const i=c[key].findIndex(r=>r.id===rid);if(i>0)[c[key][i-1],c[key][i]]=[c[key][i],c[key][i-1]];c[key].forEach((r,j)=>r.sortOrder=j);});render();}
 else if(act==='delete'){confirmSheet('Удалить запись','Используемые записи защищены от удаления.','delete-confirm',id);}
 else if(act==='delete-confirm'){const [key,rid]=id.split(':');await commit(c=>{if(key==='recurringRules'){removeRecurringRule(c,rid);return;}if(key==='accounts'&&c.accounts.length<=1)throw Error('Нужен хотя бы один счёт');if(key==='categories')c.categoryBudgets=c.categoryBudgets.filter(b=>b.categoryId!==rid);c[key]=c[key].filter(r=>r.id!==rid);});close();render();}
 else if(act==='currency'){modal(`${ctx.header('Валюта учёта')}<div class="sheet-form"><p>При наличии записей изменение валюты недоступно.</p>${['RUB','USD','EUR','GBP','JPY'].map(c=>`<button type="button" class="button-secondary" data-action="s4-currency-select" data-id="${c}" ${hasMoney(d)?'disabled':''}>${c}${c===d.settings.currency?' ✓':''}</button>`).join('')}</div>`,'currency');}
 else if(act==='currency-select'){if(hasMoney(d))throw Error('Валюту нельзя менять у существующих записей');if(!['RUB','USD','EUR','GBP','JPY'].includes(id))throw Error('Неизвестная валюта');await commit(c=>{c.settings.currency=id;c.settings.currencyDigits=id==='JPY'?0:2;});close();render();}
 else if(act==='json'||act==='csv'){const text=act==='json'?exportJSON(d):exportCSV(d),url=URL.createObjectURL(new Blob([text],{type:act==='json'?'application/json':'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download=`mini-ledger-${today()}.${act==='json'?'json':'csv'}`;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);if(act==='json'){await commit(c=>c.meta.lastBackupAt=new Date().toISOString());render();}}
 else if(act==='pay'){const o=d.recurringOccurrences.find(x=>x.id===id);if(o){const account=d.accounts.find(a=>a.id===o.accountId);confirmSheet('Записать списание?',`${o.name} · ${money(o.amountMinor)} · ${account?.name||'Счёт'}`,'pay-confirm',id);}}
 else if(act==='pay-confirm'){const o=d.recurringOccurrences.find(x=>x.id===id);if(o){await commit(c=>{const row=c.recurringOccurrences.find(x=>x.id===id);if(row.status!=='reserved')throw Error('Этот платёж уже обработан');const op=stamp({kind:'expense',amountMinor:row.amountMinor,accountId:row.accountId,categoryId:row.categoryId,date:today(),occurrenceId:id,note:row.name,contextTag:'Нужное',tags:[],isTrial:false});c.operations.push(op);row.status='paid';row.paidOperationId=op.id;});close();render();}}
 else if(act==='import-confirm'){if(!pendingImport)throw Error('Выберите копию снова');const parsed=pendingImport;await commit(c=>{const rev=c.dataRevision;for(const k of Object.keys(c))delete c[k];Object.assign(c,parsed,{dataRevision:rev});},{restoringBackup:true});pendingImport=null;close();render();toast('Копия восстановлена');}
 else if(act==='fund'){const g=d.goals.find(x=>x.id===id);modal(`${ctx.header('Пополнить цель')}<form id="goal-fund" class="sheet-form" data-id="${esc(id)}"><label>Сумма<input class="text-input" name="value" inputmode="decimal" required></label><label>Откуда<select class="text-input" name="accountId">${d.accounts.filter(a=>a.id!==g.accountId).map(a=>option(a.id,a.name,null)).join('')}</select></label><p class="error-message" role="alert"></p><button class="button-primary">Пополнить</button></form>`,'goal-fund');}
 return true;}
 async function submit(form){if(!['entity-editor','goal-fund'].includes(form.id))return false;const f=new FormData(form),id=form.dataset.id;
 try{await commit(c=>{const value=amount(String(f.get('value')||'0'));if(value<0)throw Error('Сумма не может быть отрицательной');
 if(form.id==='goal-fund'){if(!value)throw Error('Введите положительную сумму');const g=c.goals.find(x=>x.id===id),from=String(f.get('accountId'));if(!c.accounts.some(a=>a.id===from)||from===g.accountId)throw Error('Выберите другой счёт');const entry=stamp({goalId:id,accountId:from,date:today(),amountMinor:value});c.goalEntries.push(entry);c.operations.push(stamp({kind:'transfer',amountMinor:value,accountId:from,toAccountId:g.accountId,goalEntryId:entry.id,date:today(),note:g.name,tags:[],isTrial:false}));}
 else{const key=form.dataset.key,name=String(f.get('name')||'').trim();if(!name)throw Error('Введите название');let r=c[key].find(x=>x.id===id);if(!r){r=stamp({sortOrder:c[key].length});c[key].push(r);}r.name=name;
 if(key==='accounts')Object.assign(r,{openingBalanceMinor:value,openingDate:r.openingDate||today(),kind:r.kind||'card',colorToken:r.colorToken||'indigo',iconKey:r.iconKey||'card'});
 if(key==='categories'){r.kind=String(f.get('kind'));r.iconKey||='category';r.colorToken||='blue';const policyId=budget().policy.id;c.categoryBudgets=c.categoryBudgets.filter(b=>!(b.categoryId===r.id&&b.policyId===policyId));if(value)c.categoryBudgets.push(stamp({categoryId:r.id,policyId,limitMinor:value}));}
 if(['templates','recurringRules'].includes(key))Object.assign(r,{kind:'expense',amountMinor:value,accountId:String(f.get('accountId')),categoryId:f.get('categoryId')||null,contextTag:'Нужное',iconKey:'receipt'});
 if(key==='recurringRules'){c.recurringOccurrences=c.recurringOccurrences.filter(o=>o.ruleId!==r.id||o.status!=='reserved');Object.assign(r,{anchorDate:String(f.get('date')),startDate:String(f.get('date')),cadence:String(f.get('cadence')),interval:1,active:true});}
 if(key==='goals'){if(value<=0)throw Error('Цель должна быть больше нуля');Object.assign(r,{targetMinor:value,targetDate:String(f.get('date')),accountId:String(f.get('accountId')),initialSavedMinor:r.initialSavedMinor||0});daysBetween(today(),r.targetDate);}
 }});close();render();ctx.success();}catch(e){form.querySelector('[role=alert]').textContent=e.message;}return true;}
 async function file(input){if(input.id!=='backup-file'||!input.files[0])return;try{pendingImport=importJSON(await input.files[0].text());input.value='';confirmSheet('Восстановить копию?',`В копии ${pendingImport.operations.length} операций. Текущая база будет заменена. Сначала сохраните свою JSON-копию.`, 'import-confirm');}catch(e){pendingImport=null;input.value='';toast('Импорт отменён: '+e.message);}}
 return {analytics,plan,settings,click,submit,file};
}
