import { reducedMotion } from './motion.js';

export function animate(element, frames, duration = 220, delay = 0) {
  if (!element || reducedMotion()) return null;
  const animation = element.animate(frames, { duration, delay, easing: 'cubic-bezier(.32,.72,0,1)' });
  const media = matchMedia('(prefers-reduced-motion: reduce)');
  const cancel = () => { if (media.matches) animation.cancel(); };
  media.addEventListener('change',cancel);
  animation.finished.catch(()=>{}).finally(()=>media.removeEventListener('change',cancel));
  return animation;
}

export function bindPills(root) {
  const cleanups = [];
  for (const group of root.querySelectorAll('.entry-kind')) {
    const buttons = [...group.querySelectorAll('button')];
    const pill = document.createElement('span'); pill.className = 'segment-pill'; pill.setAttribute('aria-hidden','true'); group.prepend(pill);
    group.style.setProperty('--segments',buttons.length);
    const update = () => { pill.style.transform = `translateX(${Math.max(0,buttons.findIndex(b=>b.getAttribute('aria-pressed')==='true'))*100}%)`; };
    update();
    const observer = new MutationObserver(update); observer.observe(group,{subtree:true,attributes:true,attributeFilter:['aria-pressed']});
    cleanups.push(()=>{observer.disconnect();pill.remove();});
  }
  return ()=>cleanups.forEach(fn=>fn());
}

export function bindChrome(root, sound) {
  const cleanup = [bindPills(root)];
  for (const rail of root.querySelectorAll('.account-rail,.template-rail')) {
    const update = () => rail.classList.toggle('has-more',rail.scrollWidth-rail.clientWidth-rail.scrollLeft>2);
    rail.addEventListener('scroll',update,{passive:true});
    const observer = new ResizeObserver(update); observer.observe(rail); update();
    cleanup.push(()=>{rail.removeEventListener('scroll',update);observer.disconnect();});
  }
  const header = root.querySelector('.page-header');
  if (header) {
    const compact=document.createElement('div');compact.className='compact-title';compact.textContent=header.querySelector('h1').textContent;compact.setAttribute('aria-hidden','true');root.before(compact);
    const observer=new IntersectionObserver(([entry])=>compact.classList.toggle('is-visible',!entry.isIntersecting&&entry.boundingClientRect.top<0),{root});
    observer.observe(header);cleanup.push(()=>{observer.disconnect();compact.remove();});
  }
  const cards=[...root.querySelectorAll('.hero-card,.detail-card,.settings-group,.accounts-section')].slice(0,4);
  const animations=cards.map((card,i)=>animate(card,[{opacity:0,transform:'translateY(8px)'},{opacity:1,transform:'translateY(0)'}],240,i*25));
  cleanup.push(()=>animations.forEach(a=>a?.cancel()));
  const ring=root.querySelector('.spending-ring');
  if(ring){
    const sectors=[...ring.querySelectorAll('[data-sector]')],label=ring.querySelector('.donut-center span'),value=ring.querySelector('.donut-center strong');
    const original=[label.textContent,value.textContent,value.getAttribute('aria-label')];let active=null,pointer=null,frame=0,position=null;
    function draw(){frame=0;if(!position)return;const rect=ring.getBoundingClientRect(),x=position.x-rect.left-rect.width/2,y=position.y-rect.top-rect.height/2;
      if(Math.hypot(x,y)<rect.width*.2)return;
      const angle=((Math.atan2(y,x)+Math.PI/2+Math.PI*2)%(Math.PI*2))/(Math.PI*2);
      const sector=sectors.find(el=>angle>=Number(el.dataset.start)&&angle<Number(el.dataset.end));
      if(!sector||sector===active)return;active=sector;sectors.forEach(el=>el.style.opacity=el===sector?'1':'.25');label.textContent=sector.dataset.label;value.textContent=sector.dataset.amount;value.setAttribute('aria-label',sector.dataset.amount);sound.play('key');
    }
    function down(e){if(!sectors.length)return;pointer=e.pointerId;ring.setPointerCapture(e.pointerId);move(e);}
    function move(e){if(pointer!==e.pointerId)return;position={x:e.clientX,y:e.clientY};if(!frame)frame=requestAnimationFrame(draw);}
    function end(){cancelAnimationFrame(frame);frame=0;if(pointer!==null&&ring.hasPointerCapture(pointer))ring.releasePointerCapture(pointer);pointer=null;active=null;sectors.forEach(el=>el.style.opacity='');[label.textContent,value.textContent]=original;value.setAttribute('aria-label',original[2]||original[1]);}
    ring.addEventListener('pointerdown',down);ring.addEventListener('pointermove',move);ring.addEventListener('pointerup',end);ring.addEventListener('pointercancel',end);ring.addEventListener('lostpointercapture',end);
    cleanup.push(()=>{end();ring.removeEventListener('pointerdown',down);ring.removeEventListener('pointermove',move);ring.removeEventListener('pointerup',end);ring.removeEventListener('pointercancel',end);ring.removeEventListener('lostpointercapture',end);});
  }
  return ()=>cleanup.forEach(fn=>fn());
}

export function installPressFeedback() {
  let pressed=null;
  const clear=()=>{pressed?.classList.remove('is-pressed');pressed=null;};
  document.addEventListener('pointerdown',e=>{clear();const el=e.target.closest('.account-card,.template-chip,.key,.carrot-card');if(el&&!el.disabled){pressed=el;el.classList.add('is-pressed');}},{passive:true});
  document.addEventListener('pointerup',clear);document.addEventListener('pointercancel',clear);window.addEventListener('blur',clear);
}

export function fitAmount(element) {
  if(!element)return;
  const text=document.createElement('span');text.className='amount-ink';text.textContent=element.textContent;element.replaceChildren(text);
  const scale=Math.min(1,element.clientWidth/Math.max(1,text.scrollWidth));text.style.transform=`scale(${scale})`;
  animate(text,[{opacity:.5,transform:`translateY(4px) scale(${scale})`},{opacity:1,transform:`translateY(0) scale(${scale})`}],120);
}

export function captureRows(root) {
  return [...root.querySelectorAll('[data-operation-id]')].map(el=>({id:el.dataset.operationId,rect:el.getBoundingClientRect(),clone:el.cloneNode(true)}));
}
export function settleRows(root, previous) {
  if(reducedMotion())return;
  for(const old of previous){const el=[...root.querySelectorAll('[data-operation-id]')].find(el=>el.dataset.operationId===old.id);
    if(el){const rect=el.getBoundingClientRect();animate(el,[{transform:`translateY(${old.rect.top-rect.top}px)`},{transform:'translateY(0)'}],240);}
    else{const ghost=old.clone;ghost.setAttribute('aria-hidden','true');ghost.inert=true;Object.assign(ghost.style,{position:'fixed',left:`${old.rect.left}px`,top:`${old.rect.top}px`,width:`${old.rect.width}px`,height:`${old.rect.height}px`,zIndex:'12',pointerEvents:'none'});document.body.append(ghost);const animation=animate(ghost,[{opacity:1,transform:'scaleY(1)'},{opacity:0,transform:'scaleY(.1)'}],220);if(animation)animation.finished.catch(()=>{}).finally(()=>ghost.remove());else ghost.remove();}
  }
}

export function carrotFlash(element) {
  if(reducedMotion())return;
  const rect=element.getBoundingClientRect(),flash=document.createElement('div');flash.className='carrot-flash';flash.setAttribute('aria-hidden','true');Object.assign(flash.style,{left:`${rect.left+rect.width/2}px`,top:`${rect.top+rect.height/2}px`});document.body.append(flash);
  for(let i=0;i<6;i++){const ray=document.createElement('i');flash.append(ray);const angle=i*60;animate(ray,[{opacity:0,transform:`rotate(${angle}deg) translateY(-8px) scaleY(.4)`},{opacity:1,offset:.25,transform:`rotate(${angle}deg) translateY(-18px) scaleY(1)`},{opacity:0,transform:`rotate(${angle}deg) translateY(-32px) scaleY(.4)`}],380);}
  setTimeout(()=>flash.remove(),400);
}
