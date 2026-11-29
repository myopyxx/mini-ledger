import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
const root=resolve(import.meta.dirname,'..');
const read=(path)=>readFileSync(resolve(root,path),'utf8');
test('precache contains every present runtime ES module with relative paths',()=>{
 const sw=read('sw.js');const list=sw.split('const SHELL_PATHS = [')[1].split('];')[0];
 const paths=[...list.matchAll(/'([^']+)'/g)].map(x=>x[1]);
 for(const path of paths){assert.ok(path.startsWith('./'));assert.ok(path==='./'||existsSync(resolve(root,path)),path);}
 const queue=['./js/app.js'],seen=new Set();
 while(queue.length){const p=queue.pop();if(seen.has(p))continue;seen.add(p);assert.ok(paths.includes(p),p);
  for(const match of read(p).matchAll(/\b(?:import|export)\s+(?:[^'";]+?\s+from\s+)?['"]([^'"]+)['"]/g)) {
   const target=match[1];assert.ok(target.startsWith('./')||target.startsWith('../'));
   const resolved=resolve(root,dirname(p),target).slice(root.length+1);queue.push(`./${resolved}`);
  }
 }
 assert.match(sw,/CACHE_VERSION\s*=\s*['"]stage-4/);
});
test('manifest and entry page assets remain repository relative',()=>{
 const m=JSON.parse(read('manifest.json'));for(const k of ['id','start_url','scope'])assert.equal(m[k],'./');
 for(const icon of m.icons)assert.ok(icon.src.startsWith('./'));
 for(const match of read('index.html').matchAll(/(?:href|src)="([^"]+)"/g)){const p=match[1];assert.ok(p.startsWith('./')||p.startsWith('#'),p);}
 assert.ok(read('.gitignore').split(/\r?\n/).includes('work/'));
 assert.ok(!read('index.html').includes('.design-rules'));
});
test('local font assets are precached and no external font URLs exist',()=>{
 const html=read('index.html'),css=read('styles.css'),sw=read('sw.js').split('const SHELL_PATHS = [')[1].split('];')[0];
 for(const file of [html,css]) assert.doesNotMatch(file,/googleapis|gstatic|https?:\/\//i);
 const paths=[...new Set([...html.matchAll(/\.\/assets\/fonts\/[^"' )]+\.woff2/g),...css.matchAll(/\.\/assets\/fonts\/[^"' )]+\.woff2/g)].map(m=>m[0]))];
 assert.ok(paths.length>=2);for(const path of paths){assert.ok(existsSync(resolve(root,path)));assert.ok(sw.includes(`'${path}'`));}
});
test('recurring and goal date fields have WebKit width and alignment safeguards',()=>{
 const css=read('styles.css'),screens=read('js/screens.js');
 assert.match(css,/\.field-group\.date-field\s*\{[^}]*width:\s*100%[^}]*min-width:\s*0/);
 assert.match(css,/input\[type="date"\]\.text-input\s*\{[^}]*display:\s*block[^}]*width:\s*100%[^}]*max-width:\s*100%[^}]*min-width:\s*0[^}]*box-sizing:\s*border-box[^}]*-webkit-appearance:\s*none[^}]*appearance:\s*none[^}]*text-align:\s*left/);
 assert.match(css,/input\[type="date"\]\.text-input::?-webkit-date-and-time-value/);
 assert.match(css,/::-webkit-date-and-time-value\s*\{[^}]*width:\s*100%[^}]*min-width:\s*0[^}]*text-align:\s*left/);
 assert.match(screens,/key==='recurringRules'\?'0'/);
 assert.match(screens,/field\('Целевая сумма','value',r\.targetMinor\?ctx\.input\(r\.targetMinor\):'','text','0'\)/);
});
