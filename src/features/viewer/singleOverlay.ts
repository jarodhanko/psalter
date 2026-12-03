/** A single authored overlay inside a bar. Synthetic abcjs alignment lanes
 * borrow source offsets from the principal staff. Only the explicit material
 * following the ampersand can own real notes in the second layer. */
export function readSingleOverlay(source: string) {
  const matches=[...source.matchAll(/^[ \t]*(?!%|[A-Za-z]:)[^\n]*&[^\n]*$/gm)];
  if(matches.length!==1)return;
  const {0:line,index}=matches[0], left=line.indexOf('&'), right=line.indexOf('|',left+1);
  if(left!==line.lastIndexOf('&') || right<0)return;
  const first=index+left,last=index+right;
  const format=source.match(/^%%score\s+([^\n]+)$/m)?.[1];
  const groups=format?.match(/\([^()]+\)|[A-Za-z][A-Za-z0-9]*/g)?.map(g=>g.replace(/[()]/g,'').trim().split(/\s+/));
  const text=source.slice(first+1,last);
  if(!groups?.length || !/^\s*(?:[=_^]?[A-Ga-gx][,']*\d*\s+)*[=_^]?[A-Ga-gx][,']*\d*\s*$/.test(text))return;
  return (staff:number,lane:number,item:{el_type:string;startChar?:number;endChar?:number;rest?:{type?:string};pitches?:unknown[]},owner:string) => {
    const voices=groups[staff];
    if (!voices) return null;
    if(lane<voices.length)return owner===voices[lane]?owner:null;
    if(lane!==voices.length)return null;
    const start=item.startChar!,end=item.endChar!;
    if(item.el_type==='note' && start>first && end<=last)return voices.includes(owner)?owner+'o':null;
    if(item.el_type==='bar'||item.el_type==='note' && item.rest?.type==='invisible'&&!item.pitches?.length)return false;
    return null;
  };
}

