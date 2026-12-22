export type Stanza = {no:number, lines:string[]};
export type Item = {book:string,id:string,label:string,first:string,stanzas:Stanza[],notice?:string};
export type State = {item:Item|null,verse:number,page:number};
export const initial:State = {item:null,verse:0,page:0};
const normalize=(s:string)=>s.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
export function find(entries:Item[],book:string,query:string){const q=normalize(query.replace(/^#/,'')), a=entries.filter(e=>e.book===book);if(!q)return a;return a.filter(e=>normalize(e.label).startsWith(q)||normalize(e.first).includes(q)).sort((a,b)=>Number(normalize(b.label)===q)-Number(normalize(a.label)===q));}
export function paginate(lines:string[],width:number,height:number):string[][]{
 if(!Number.isInteger(width)||width<1||!Number.isInteger(height)||height<1)throw RangeError('Invalid page');
 const wrapped:string[]=[];for(const line of lines){let acc='';for(const word of line.trim().split(/\s+/).filter(Boolean)){if(acc&&Array.from(acc+' '+word).length>width){wrapped.push(acc);acc=''}let rest=Array.from(word);while(rest.length>width){wrapped.push(rest.splice(0,width).join(''))}acc=acc?acc+' '+rest.join(''):rest.join('')}if(acc)wrapped.push(acc)}
 const pages:string[][]=[];for(let i=0;i<wrapped.length;i+=height)pages.push(wrapped.slice(i,i+height));return pages;
}
export function open(item:Item):State{return {item,verse:0,page:0}}
export function move(s:State,intent:'next'|'prev'|'back',width:number,height:number):State{if(intent==='back')return initial;
 if(!s.item||s.item.notice||!s.item.stanzas.length)return s;const st=s.item.stanzas;
 const n=paginate(st[s.verse].lines,width,height).length;
 if(intent==='next')return s.page+1<n?{...s,page:s.page+1}:s.verse+1<st.length?{...s,page:0,verse:s.verse+1}:s;
 return s.page>0?{...s,page:s.page-1}:s.verse>0?{...s,verse:s.verse-1,page:Math.max(0,paginate(st[s.verse-1].lines,width,height).length-1)}:s;
}
export function render(s:State,w:number,h:number){const i=s.item;if(!i)return {mode:'picker'};if(i.notice||!i.stanzas.length)return {mode:'notice',message:i.notice||'No lyrics available'};const v=i.stanzas[s.verse],pages=paginate(v.lines,w,h);return {mode:'verse',header:i.label,lines:pages[s.page]??[],footer:'Verse '+v.no+' · '+(s.page+1)+'/'+pages.length,preview:pages[s.page+1]?.[0]??i.stanzas[s.verse+1]?.lines[0]??''}}
