import { find, open, move, render, initial } from './core.mts';
import catalog from './data/catalog.json';
import content from './data/lyrics.json';

const names = {
  'psalter-1912': '1912 Psalter', 'psalter-revised-2025': 'Psalter 2025',
  'traditional-christian-hymns': 'Traditional Hymns', 'christian-hymns-contemporary': 'Traditional + Contemporary'
};
export async function start(adapter,width,height) {
  const $=id=>document.getElementById(id);
  let book=Object.keys(catalog.books)[0], state=initial, options=[], busy=Promise.resolve(), stamp=-Infinity;
  function refresh() {
    const rows=catalog.books[book].map(e=>({...e,book,label:book==='psalter-1912'?e.id.replace(/^psalter/,'').replace(/_tune(\d+)$/,' tune $1'):String(e.n),first:e.first??'',stanzas:[]}));
    options=find(rows,book,$('search').value);
    $('results').replaceChildren(...options.map(e=>new Option(e.label+' · '+(e.first||e.notice||'Moved edition'),e.id)));
  }
  function draw() {
    const v=render(state,width,height);
    const text=v.mode==='verse' ? [
      ((book.startsWith('psalter')?'PSALTER ':'HYMN ')+v.header+(state.item.tune?' · '+state.item.tune:'')).slice(0,width),
      ...v.lines,v.footer,v.preview?('Next: '+v.preview).slice(0,width):''
    ].join('\n') : v.message||'Choose a number on your phone.';
    $('lens').textContent=text;
    $('credit').textContent=(content[state.item?.key]?.attribution??[]).join('\n');
    busy=busy.then(()=>adapter.draw(text)).catch(()=>{$('status').textContent='Display unavailable; phone controls still work.'});
  }
  function act(key,gesture=false) {
    if(gesture) {if(performance.now()-stamp<300)return;stamp=performance.now()}
    if(key==='select'||(!state.item&&key==='next')) {
      let entry=options.find(e=>e.id===$('results').value);
      if(!entry)return;
      if(entry.redirect) {
        book=entry.redirect.bookId;$('book').value=book;$('search').value=String(entry.redirect.number);
        refresh();entry=options.find(x=>x.n===entry.redirect.number);
      }
      if(!entry)return;
      state=open({...entry,stanzas:(content[entry.key]?.verses??[]).map(([no,lines])=>({no,lines}))});
    } else state=move(state,key,width,height);
    draw();
  }
  $('book').replaceChildren(...Object.keys(catalog.books).map(k=>new Option(names[k],k)));
  $('book').onchange=()=>{book=$('book').value;$('search').value='';state=initial;refresh();draw()};
  $('search').oninput=refresh;
  for(const key of ['select','next','prev','back']) $(key).onclick=()=>act(key);
  refresh();draw();
  try { await adapter.init(k=>act(k,true));$('status').textContent='Connected to display bridge.'; }
  catch { $('status').textContent='Display bridge unavailable; phone controls still work.'; }
  draw();
}
