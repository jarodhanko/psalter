/* Screen engraving and source-bound individual glyph output. The upstream LGPL
 * engine remains separately replaceable. Only accepted editions enter the viewer. */
importScripts('./abc2svg-1.22.1.js', './notehead-glyphs-v5.js');

let source, edition, firstModel;
let namespace = '', embeddedFont, singleSyllableHyphen = false;
const layouts = new Map();
let cacheChars = 0;
function remember(key, svg) {
  // Each entry is serialized ink for the current verified source and copy.
  // Never retain DOM, old bindings or previous generations' interactive nodes.
  if (svg.length > 750000) return;
  while (layouts.size >= 5 || cacheChars + svg.length > 750000) {
    const first = layouts.keys().next().value;
    cacheChars -= layouts.get(first).length;
    layouts.delete(first);
  }
  layouts.set(key, svg);
  cacheChars += svg.length;
}

function relocateLyrics(voices, lib, plan) {
  if (!plan?.length) return;
  const lanes = voices.map(voice => {
    const events = [];
    for (let s=voice.sym; s; s=s.next) if (s.type===lib.C.NOTE || s.type===lib.C.REST) events.push(s);
    return events;
  });
  const taken = new Set(), destinations = new Set(), changes = [];
  for (const [v,verse,sourceIndex,destIndex,count] of plan) {
    requireMatch([v,verse,sourceIndex,destIndex,count].every(Number.isSafeInteger) && Math.min(v,verse,sourceIndex,destIndex)>=0 &&
      count>0 && count <= (lanes[v]?.length || 0), 'invalid-lyric-run');
    for (let i=0; i<count; i++) {
      const from=lanes[v][sourceIndex+i], to=lanes[v][destIndex+i], token=from?.a_ly?.[verse];
      const key=v+'/'+verse+'/'+(destIndex+i);
      requireMatch(token && to?.type===lib.C.NOTE && !taken.has(token) && !destinations.has(key), 'unowned-lyric-target');
      changes.push({from,to,verse,token}); taken.add(token); destinations.add(key);
    }
  }
  for (const {to,verse} of changes) requireMatch(!to.a_ly?.[verse] || taken.has(to.a_ly[verse]), 'occupied-lyric-target');
  for (const {from,verse} of changes) delete from.a_ly[verse];
  for (const {to,verse,token} of changes) (to.a_ly ??= [])[verse]=token;
}
function requireMatch(condition, code = "unmatched-glyph") {
  if (!condition) throw Object.assign(new Error('The written score could not be matched to its engraved heads.'), {code});
}
async function initialize(data) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(data.source));
  const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  layouts.clear(); cacheChars=0; firstModel=undefined; embeddedFont=undefined;
  edition = data.edition;
  singleSyllableHyphen = data.singleSyllableHyphen === true;
  requireMatch(Array.isArray(edition) && edition[0] === hash && Array.isArray(edition[1]));
  namespace = /^[a-z0-9]+$/i.test(data.namespace ?? '') ? '-'+data.namespace : '';
  source = data.musicOnly ? data.source.replace(/^[wW]:[^\r\n]*/gm, line => '%'.padEnd(line.length)) : data.source;
  if (!data.musicOnly && data.printed && edition[2]) {
    for (const [original, skips] of [
      ['w:Our Fa-ther which art in heav-en. ', 'w:* * * * * * * * '],
      ['w:Thy king-dom come. * * Thy will be ', 'w:* * * * * * * * * '],
    ]) {
      requireMatch(source.includes(original));
      source = source.replace(original, skips.padEnd(original.length, ' '));
    }
  }
  self.postMessage({ready:true});
}

function presentCues(voices, symbols, lib, plan) {
  if (!plan?.length) return;
  const find=(v,time,duration) => {
    const matches=[];
    for (let s=voices[v]?.sym; s; s=s.next) if (s.type===lib.C.NOTE && s.time===time) matches.push(s);
    const s=matches[0];
    requireMatch(matches.length===1 && s.dur===duration && !s.grace && !s.a_dd?.length &&
      !s.sls?.length && !s.sl2 && !s.trem1 && !s.ntrem && !s.dots &&
      s.notes.every(n=>!n.invis && !n.tie_s && !n.tie_e && !n.a_dd?.length), 'cue-symbol');
    return s;
  };
  for (const [owner,other,target,time,duration,index,direction,smallPitch,...expected] of plan) {
    const first=find(owner,time,duration),second=other<0?undefined:find(other,time,duration);
    const keep=target===owner?first:second,donor=second && (keep===first?second:first);
    requireMatch(keep && (!donor || keep.st===donor.st && !donor.a_ly?.some(Boolean)) && [1,-1].includes(direction),'cue-staff');
    const a=symbols.get(first), b=second?symbols.get(second):[], small=a[index];
    requireMatch(small && small.note.pit-16===smallPitch,'cue-pitch');
    const joined=[...a,...b].sort((x,y)=>x.note.pit-y.note.pit);
    requireMatch(joined.length===expected.length && joined.every((j,i)=>j.note.pit-16===expected[i] && (i===0||expected[i]>expected[i-1])),'cue-chord');
    for (const s of [first,second].filter(Boolean)) {
      const original=symbols.get(s); original.forEach((item,i)=>{item.cueEvent=i===0?' data-event-offset="'+s.istart+'" data-event-voice="'+s.v+'"':'';});
    }
    small.small=true; keep.previewStem=direction;keep.stem=direction;
    keep.notes=joined.map(x=>x.note);keep.nhd=joined.length-1;symbols.set(keep,joined);
    if (donor) {donor.type=lib.C.REST;donor.invis=true;donor.notes=[{pit:18,dur:donor.dur}];donor.nhd=0;}
  }
}
// Apply the same postparse roles as the source edition. The model and head
// identities are captured first, so combining two stems never reassigns audio.
function presentLayers(voices,symbols,lib,plan,omitted) {
  if(!plan)return;
  const byName=new Map(voices.map(v=>[v.id,v]));
  const find=(name,time)=>{
    const lane=byName.get(name),matches=[];for(let s=lane?.sym;s;s=s.next)if(s.time===time&&s.type===lib.C.NOTE)matches.push(s);
    requireMatch(matches.length===1,'unknown-layer-onset');return matches[0];
  };
  const setStem=(s,d)=>{requireMatch(d===1||d===-1,'invalid-source-stem');s.previewStem=d;s.stem=d;s.multi=d;};
  const moves=[];
  for(const [v,time,dur,pitches,owner,stem] of plan.a){
    const s=find(v,time),lane=byName.get(v);
    requireMatch(s.dur===dur && lane.st===byName.get(owner)?.st && (lane.scale===.7||lane.scale===.6) &&
      s.notes.length===pitches.length && s.notes.every((p,i)=>p.pit-16===pitches[i]) && !s.a_ly?.some(Boolean),'unowned-accompaniment-head');
    lane.scale=.6;setStem(s,stem);s.sourceLayer12=[v,time,owner,stem];
    if(plan.id==='psalter152'||plan.id==='psalter294'&&time===44*384||v==='SOURCE271UPPER')moves.push([s,find(owner,time),'right']);
    else if(v==='SOURCE271LOWER')moves.push([s,find(owner,time),'center']);
    else if(plan.id==='psalter333'&&time===33*384)moves.push([s,find(owner,time),'left']);
  }
  for(const [v,time,sign] of plan.d)setStem(find(v,time),sign);
  for(const [target,from,time,dur,pitches]of plan.m){
    const s=find(target,time),other=find(from,time),a=symbols.get(s),b=symbols.get(other);
    requireMatch(s.st===other.st&&s.dur===dur&&other.dur===dur&&!other.a_ly?.some(Boolean)&&!other.a_dd?.length,'unowned-source-chord');
    const joined=[...a,...b].sort((x,y)=>x.note.pit-y.note.pit);
    requireMatch(joined.length===pitches.length&&joined.every((h,i)=>h.note.pit-16===pitches[i]&&(i===0||pitches[i]>pitches[i-1])),'source-chord-slots');
    for(const orig of [s,other])symbols.get(orig).forEach((h,i)=>{h.cueEvent=i?'':' data-event-offset="'+orig.istart+'" data-event-voice="'+orig.v+'"';});
    s.notes=joined.map(x=>x.note);s.nhd=joined.length-1;symbols.set(s,joined);setStem(s,-1);
    other.type=lib.C.REST;other.invis=true;other.notes=[{pit:18,dur:other.dur}];other.nhd=0;
  }
  for(const [v,time,slot,pit]of plan.h){
    const s=find(v,time),item=symbols.get(s)[slot];
    requireMatch(item?.note.pit-16===pit&&!item.note.tie_e&&!item.note.tie_s,'unowned-mixed-accompaniment-head');
    item.small=true;setStem(s,-1);
  }
  for(const [v,target,time,pitch]of plan.share){
    const s=find(v,time),normal=find(target,time),item=symbols.get(s)[0],owner=symbols.get(normal)[0];
    requireMatch(s.st===normal.st&&s.notes.length===1&&normal.notes.length===1&&item.note.tie_s&&item.note.pit===owner.note.pit&&item.note.pit-16===pitch,'unowned-held-endpoint');
    item.forceAlias=owner.id;item.note.invis=true;s.stemless=true;item.sharedTied=true;
    moves.push([s,normal,'shared']);
  }
  for(const [v,time,length,kind,members] of plan.rest){
    let elapsed=0;
    for(const [i,[at,dur,pitch]]of members.entries()){
      const s=find(v,at),items=symbols.get(s);
      requireMatch(s.time===time+elapsed&&s.dur===dur&&items.length===1&&items[0].note.pit-16===pitch&&!items[0].note.tie_s&&!items[0].note.tie_e,'unowned-replaced-vocal-head');
      elapsed+=dur;omitted.push(items[0].id);s.type=lib.C.REST;s.invis=i>0||kind==='invisible';s.nhd=0;
      s.notes=[{pit:18,dur:i?dur:(kind==='whole'?1536:length)}];s.dur=i?0:length;s.dur_orig=s.notes[0].dur;
      s.beam_st=s.beam_end=true;delete s.a_ly;delete s.sls;
      if(!i&&kind==='whole')s.fmr=1;
      if(!s.invis){s.sourceRest12=[v,time,length,kind];s.multi=1;}
    }
    requireMatch(elapsed===length,'wrong-combined-rest-duration');
  }
  // x coordinates exist only after this system has been justified. Move the
  // whole cue before beams, stems and ties are drawn in that coordinate frame.
  return active=>{
    const done=new Set(active);
    const headWidth=s=>s.nflags<0?8:7.4;
    const centre=(s,p=0)=>s.x+(s.notes[p].shhd||0)*(s.p_v.scale||1);
    for(const [s,owner,how]of moves){
      if(!done.has(s))continue;
      requireMatch(done.has(owner)&&s.st===owner.st&&s.time===owner.time&&Number.isFinite(s.x)&&Number.isFinite(owner.x),'split-source-layer');
      const i=how==='left'?owner.notes.findIndex(n=>n.pit===s.notes[0].pit):0;
      requireMatch(i>=0,'unowned-opposed-cue');
      const x=centre(owner,i),a=(headWidth(owner)*(owner.p_v.scale||1))/2,b=(headWidth(s)*s.p_v.scale)/2;
      const delta=how==='right'?a+b+1:how==='left'?-(a+b+1):0;
      s.x+=x+delta-centre(s);s.sourceShift12=delta;
    }
  };
}


function engraverInput(input,plan) {
  if(plan?.k?.length) {
    const chars=input.split('');
    for(const i of plan.k) {
      requireMatch(Number.isSafeInteger(i) && chars[i]==='*' && input[i-1]!=='\\' &&
        input.slice(input.lastIndexOf('\n',i)+1,i).startsWith('w:'),'missing-lyric-rest-skip');
      chars[i]=' ';
    }
    input=chars.join('');
  }
  if(plan?.extents) {
    const chars=input.split('');
    for(const [at] of plan.extents){requireMatch(chars[at]==='_','unowned-rest-extender');chars[at]=' ';}
    input=chars.join('');
  }
  if(plan?.tokens){
    for(const [i,original,display]of plan.tokens){requireMatch(original.length===display.length && input.slice(i,i+original.length)===original,'unowned-notation-token');input=input.slice(0,i)+display+input.slice(i+original.length);}
  }
  if(plan?.rests) {
    const chars=input.split('');
    for(const i of plan.rests){requireMatch(chars[i]==='z' && chars[i+1]==='4','whole-rest-token');chars[i+1]='3';}
    input=chars.join('');
  }
  if(plan?.fixedWidth) {
    const [at,line]=plan.fixedWidth;
    requireMatch(input.slice(at,at+line.length)===line && /^%%staffwidth [0-9]+$/.test(line),'unowned-fixed-width');
    input=input.slice(0,at)+'%'.padEnd(line.length)+input.slice(at+line.length);
  }
  if(plan?.empty) {
    const [at,len]=plan.empty;
    requireMatch(/^\s+\|\s+S3$/.test(input.slice(at,at+len)) &&
      input.slice(input.lastIndexOf('\n',at)+1,at).startsWith('%%score'),'missing-empty-staff');
    input=input.slice(0,at)+' '.repeat(len)+input.slice(at+len);
  }
  return input;
}
function placeSourceSlurs(voices,lib,plan) {
  if(!plan?.length)return;
  const lanes=voices.map(v=>{const notes=[];for(let s=v.sym;s;s=s.next)if(s.type===lib.C.NOTE||s.type===lib.C.REST)notes.push(s);return notes;});
  const changes=[],seen=new Set();
  for(const [v,i,j,oldStart,oldEnd,newStart,newEnd] of plan){
    const first=lanes[v]?.[i], last=lanes[v]?.[j];
    requireMatch(first?.type===lib.C.NOTE && last?.type===lib.C.NOTE && first.st===last.st && i<j,'unowned-slur-event');
    const a=oldStart<0?first:first.notes[oldStart],b=newStart<0?first:first.notes[newStart];
    const end=oldEnd<0?last:last.notes[oldEnd],nextEnd=newEnd<0?last.notes[0]:last.notes[newEnd];
    const matches=(a?.sls||[]).filter(sl=>sl.note?.s===last && (oldEnd<0?!sl.is_note:sl.is_note&&sl.note===end));
    requireMatch(b && nextEnd && matches.length===1 && !seen.has(matches[0]) && !matches[0].grace && !matches[0].loc,'unowned-slur-endpoint');
    changes.push([first,a,b,matches[0],nextEnd,newStart,newEnd]);seen.add(matches[0]);
  }
  for(const [,a,,sl] of changes)a.sls.splice(a.sls.indexOf(sl),1);
  for(const [first,,b,sl,nextEnd,start,end] of changes){
    sl.note=nextEnd;if(end>=0)sl.is_note=true;else delete sl.is_note;
    (b.sls??=[]).push(sl);if(start>=0)first.sl1=true;
  }
}
function putRestExtenders(voices,lib,entries,prefix) {
  for(const [,at,name,index,verse] of entries||[]){
    const v=voices.find(v=>v.id===name),lane=[];
    for(let s=v?.sym;s;s=s.next)if(s.type===lib.C.NOTE||s.type===lib.C.REST)lane.push(s);
    const s=lane[index],prior=lane.slice(0,index).reverse().find(n=>n.a_ly?.[verse]?.font);
    requireMatch(s?.type===lib.C.REST && !s.invis && !s.a_ly?.[verse] && prior,'unowned-extender-staff');
    (s.a_ly??=[])[verse]={t:'_',ln:2,font:prior.a_ly[verse].font,istart:at+prefix.length,iend:at+prefix.length+1};
  }
}
function bindDeclaredClefs(voices,plan) {
  for (const [id,line] of plan?.clefs || []) {
    const voice=voices.find(v=>v.id===id),letter=line===2?'t':'b',clef=voice?.clef;
    requireMatch(clef && (line===2 || line===4) && !clef.clef_octave,'unowned-declared-clef');
    if(clef.clef_auto && clef.clef_type==='a') {
      clef.clef_auto=false;clef.clef_type=letter;clef.clef_line=line;
    }
    requireMatch(clef.clef_type===letter && clef.clef_line===line,'inconsistent-declared-clef');
  }
}
// Compensate for platform serif metrics on source-qualified opening lyric pairs.
// Clone each metric record: the painted face, lyric text, and other rows stay intact.
function reserveOpeningWordSpace(voice, row, first, second, factor) {
  if (voice?.id !== 'T1') return;
  const words = [];
  for (let note = voice.sym; note && words.length < 2; note = note.next) {
    if (note.a_ly) words.push(note.a_ly[row]);
  }
  if (words[0]?.t !== first || words[1]?.t !== second ||
      words.some(lyric => !(lyric.font?.swfac > 0) || lyric.ln)) return;
  for (const lyric of words) lyric.font = {...lyric.font, swfac: lyric.font.swfac * factor};
}

// abc2svg paints widely spaced syllable separators as one dashed path.
// These two screen settings use a single centered dash; other ink and
// the protected ABC/source coordinates are not changed.
function collapseSyllableHyphens(svg) {
  return svg.replace(/(<path class="stroke" stroke-width="1\.2"\s+stroke-dasharray="5,\d+"\s+d="m)(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)h(\d+(?:\.\d+)?)("\/>)/g,
    (match, start, x, y, span, end) => Number(span) > 5
      ? start + (Number(x) + (Number(span) - 5) / 2).toFixed(1) + ' ' + y + 'h5' + end : match);
}

function engrave({width, scale, id}) {
  const key = width+'/'+scale;
  if (firstModel && layouts.has(key)) {
    const svg=layouts.get(key); layouts.delete(key); layouts.set(key,svg);
    self.postMessage({id,svg,scale,cached:true}); return;
  }
  const lib = self.abc2svg;
  const indexes = source.match(/^[ \t]*X:[^\r\n]*/gm) || [];
  requireMatch(indexes.length <= 1, 'multiple-tune-indexes');
  const prefix = indexes.length ? '' : 'X:1\n' + (source.startsWith('\n') ? '%' : '');
  const model = [], symbols = new Map(), faces = [], hidden = [], pieces = [], diagnostics = [];
  let nextHead = 0, suppressedExtenders=0, current = [], positionLayers;
  const omitted=[];
  const plan=edition[3], protectedSpans=(plan?.uncut||[]).map(span=>span.split(':').map(Number)), responseSlots=new Map((plan?.response||[]).map(([voice,index,verse,side])=>[[voice,index,verse].join('/'),side])), lyrics=new Map(), beams=new Map(), eventOrdinals=new Map();
  const engine = new lib.Abc({
    read_file: () => null, errmsg: message => diagnostics.push(message), img_out: svg => pieces.push(svg),
    get_abcmodel(_first, voices) {
      // MAGNUS keeps stanza lyrics between the two staves in the 1912 print.
      // Alto's independent chorus syllable otherwise lifts every soprano lyric
      // above the treble staff, where it collides with the tempo marking.
      if (source.includes('our God, Or un-to an') && source.includes('Al-might-y un-') && source.includes('^CHORUS')) {
        const melody=voices.find(voice=>voice.id==='T1');
        if (melody) melody.pos={...melody.pos,voc:lib.C.SL_BELOW};
      }
      if (plan?.restPhoneLyrics && width / scale <= 440) reserveOpeningWordSpace(voices[0], 1, '2.&#x00a0;How', 'long,', 1.12);
      if (plan?.openingPairRoom === 1 && width / scale >= 350 && width / scale <= 440) reserveOpeningWordSpace(voices[0], 2, '3.&#x00a0;When', 'from', 1.04);
      if (plan?.openingPairRoom === 2 && width / scale <= 460) reserveOpeningWordSpace(voices[0], 1, '2.&#x00a0;Praise', 'Him', 1.04);
      if (plan?.openingPairRoom === 3 && width / scale >= 690 && width / scale <= 900) reserveOpeningWordSpace(voices[0], 3, '4.&#x00a0;They', 'warn', 1.08);
      // Keep the reviewed first phrase's last three notes together on narrow screens.
      if (plan?.cadence91b && width / scale <= 440) {
        const notes=[];
        for(let n=voices[0].sym;n;n=n.next)if(n.type===lib.C.NOTE)notes.push(n);
        requireMatch(notes.length===32,'unproved-91b-cadence');
        notes[13].soln=true;
      }
      if (plan?.lyricRoom === 2 && width / scale < 410) {
        const notes = [];
        for (let note = voices[0].sym; note; note = note.next) if (note.type === lib.C.NOTE) notes.push(note);
        requireMatch(notes.length === 28, 'unproved-short-cadence');
        // Prefer a complete final phrase; on the narrowest systems, break
        // before its last three notes instead of isolating the closing note.
        notes[23].soln = true;
        if (width / scale < 357) notes[25].soln = true;
      }

      // Exact public score proof plans only; preserve the source-bound controls.
      const publicCadence = plan?.cadence1A && width / scale <= 440 ? [28,25] :
        plan?.cadence1B && width / scale <= 440 ? [30,27] :
        plan?.cadence11B && width / scale < 357 ? [26,23] :
        (plan?.cadence16C || plan?.cadence16D) && width / scale <= 440 ? [52,49] :
        plan?.cadence23B && width / scale < 357 ? [28,25] :
        plan?.cadence23E && width / scale <= 440 ? [52,...(width / scale < 357 ? [10,36] : []),49] :
        plan?.cadence25D && width / scale <= 440 ? [36,33] : undefined;
      if(publicCadence){
        const [count,...indices]=publicCadence, notes=[];
        for(let n=voices[0].sym;n;n=n.next)if(n.type===lib.C.NOTE)notes.push(n);
        requireMatch(notes.length===count,'unproved-public-cadence');
        for(const i of indices)notes[i].soln=true;
      }
      // Only exact verified source-bound proof plans may set cadenceBreaks.
      if (plan?.cadenceBreaks) {
        const [limit,count,...indices]=plan.cadenceBreaks;
        requireMatch(Number.isInteger(limit)&&limit>=300&&limit<=441&&Number.isInteger(count)&&count>3&&indices.length&&new Set(indices).size===indices.length&&indices.every(i=>Number.isInteger(i)&&i>0&&i<=count-3),'unproved-cadence-break-plan');
        if(width / scale < limit){
          const notes=[];
          for(let note=voices[0].sym;note;note=note.next)if(note.type===lib.C.NOTE)notes.push(note);
          requireMatch(notes.length===count,'unmatched-cadence-break-plan');
          for(const i of indices)notes[i].soln=true;
        }
      }
      if(plan?.ordinarySlurs){
        const edges=plan.ordinarySlurs, remaining=edges.map(e=>e[5]);
        for(const v of voices)for(let s=v.sym;s;s=s.next)for(const owner of [s,...s.notes||[]])for(const sl of owner.sls||[]){
          const end=sl.note?.s;
          requireMatch(s.type===lib.C.NOTE&&end?.type===lib.C.NOTE&&end.p_v===v&&end.time>s.time&&!end.grace,'unverified-system-slur');
          const owns=(n,a,b)=>n.istart-prefix.length>=a&&n.iend-prefix.length<=b;
          const idx=edges.findIndex(([a,b,c,d])=>owns(s,a,b)&&owns(end,c,d));
          requireMatch(idx>=0&&remaining[idx]-->0,'unowned-source-slur-direction');
          const side=edges[idx][4]===1?lib.C.SL_ABOVE:lib.C.SL_BELOW;
          requireMatch((sl.ty&7)===lib.C.SL_AUTO||(sl.ty&7)===side,'contradictory-written-slur-direction');
          sl.ty=(sl.ty&~7)|side;sl.psalterSplit12=idx+1;
        }
        requireMatch(remaining.every(n=>n===0),'missing-source-slur-direction');
      }
      if (plan?.silentMeasure) {
        const expected=new Set(plan.silentMeasure);
        for (const v of voices) for(let s=v.sym;s;s=s.next) {
          if(!expected.has(s.istart-prefix.length))continue;
          requireMatch(s.type===lib.C.REST && s.invis && s.dur===1728 && s.dur_orig===s.dur &&
            !s.a_ly?.some(Boolean) && s.notes.length===1 && !s.notes[0].tie_s && !s.notes[0].tie_e &&
            source.slice(s.istart-prefix.length,s.iend-prefix.length)==='x9','unproved-compound-silent-bar');
          // The time is nine eighths. Only the unpainted glyph needs a standard face
          // duration when the voice's last time signature changes to 12/8.
          s.dur_orig=1536;expected.delete(s.istart-prefix.length);
        }
        requireMatch(!expected.size,'missing-compound-silent-bar');
      }
      putRestExtenders(voices,lib,plan?.extents,prefix);
      bindDeclaredClefs(voices,plan);
      placeSourceSlurs(voices,lib,plan?.s);
      relocateLyrics(voices, lib, edition[3]?.l);
      requireMatch(voices.length === edition[1].length);
      voices.forEach((voice, v) => {
        const events = [];let grace;
        for (let s = voice.sym; s; s = s.next) {
          if(s.type===lib.C.GRACE){
            const g=s.extra;
            requireMatch(!grace&&g&&!g.next&&g.grace&&g.type===lib.C.NOTE&&g.notes?.length===1&&!g.invis&&!g.notes[0].invis,'unsupported-grace-group');
            grace=[g.istart-prefix.length,g.iend-prefix.length,g.notes[0].pit-16,!!s.sappo];
            symbols.set(g,[{id:nextHead++,note:g.notes[0],grace:true}]);continue;
          }
          if (s.type !== lib.C.NOTE && s.type !== lib.C.REST) continue;
          if(plan?.hideExt && s.a_ly)for(const [v,l]of s.a_ly.entries())if(l?.ln===2&&l.t==='_'){delete s.a_ly[v];suppressedExtenders++;}
          if (plan?.b) eventOrdinals.set(s, [v,events.length]);
          if (plan?.l || plan?.o) for(const [verse,token] of (s.a_ly||[]).entries()) {
            if (!token || token.ln===2) continue;
            const key=token.istart+'/'+token.iend;
            requireMatch(!lyrics.has(key) && s.type===lib.C.NOTE,'ambiguous-lyric-ink');
            const responseKey=[voice.id,events.length,verse].join('/'),side=responseSlots.get(responseKey);
            if(side)responseSlots.delete(responseKey);lyrics.set(key,{s,verse,token,v,index:events.length,side});
          }
          const notes = s.type === lib.C.NOTE ? s.notes : [];
          requireMatch(!s.invis || s.type === lib.C.REST, 'invisible-written-note');
          events.push([s.istart-prefix.length, s.iend-prefix.length, s.dur, notes.map(n => n.pit-16),...(grace?[grace]:[])]); grace=undefined;
          if (notes.length) symbols.set(s, notes.map(n => {
            requireMatch(!n.invis, 'initially-hidden-head');
            return {id:nextHead++, note:n};
          }));
        }
        requireMatch(!grace && events.length === edition[1][v]);
        model.push([voice.id, events]);
      });
      requireMatch(!responseSlots.size && suppressedExtenders===(plan?.hideExt||0),'unverified-response-or-extenders');
      presentCues(voices,symbols,lib,plan?.h);
      positionLayers=presentLayers(voices,symbols,lib,plan?.layers,omitted);
      for(const beam of plan?.b||[])beams.set(beam.join('/'),true);
    },
    anno_start(kind, start, _end, _x, _y, _w, _h, s) {
      requireMatch(!current.length, 'unpainted-source-head');
      if (s.sourceRest12 && kind==='rest') {
        const [v,t,d]=s.sourceRest12;
        engine.out_svg('<g data-source-vocal-rest="'+v+'/'+t+'/'+d+'">');
      }
      if (kind==='lyrics' && (plan?.l||plan?.o)) {
        const key=s.istart+'/'+s.iend, owner=lyrics.get(key);
        requireMatch(owner && owner.s.st===s.st && Math.abs(owner.s.x-owner.token.shift-s.x)<.01,'misplaced-lyric-ink');
        engine.out_svg('<g data-p9-word="'+owner.v+'/'+owner.index+'/'+owner.verse+'"'+(owner.side?' data-p11-response="'+owner.side+'"':'')+' data-p9-anchor="'+owner.s.istart+'" data-p9-join="'+(owner.token.ln===1?1:0)+'">');
        lyrics.delete(key);
      }
      if (kind==='beam' && plan?.b) {
        const group=[]; let v;
        for(let n=s; n; n=n.next) {
          if(n.type===lib.C.NOTE) {const entry=eventOrdinals.get(n);requireMatch(entry,'unowned-beam');v=entry[0];group.push(entry[1]);}
          if(n.beam_end)break;
        }
        requireMatch(beams.delete([v,...group].join('/')),'engraved-beam-endpoints');
      }
      if (kind !== 'note' && !(kind==='grace' && s.grace)) return;
      const written = symbols.get(s);
      requireMatch(written && written.length === s.notes.length);
      // Layout can sort a bracketed chord. Bind the exact original head objects
      // to their painted order while retaining their canonical IDs and source order.
      let paintOrder = written;
      if (written.some((item, i) => item.note !== s.notes[i])) {
        const originals = new Map(written.map(item => [item.note, item]));
        requireMatch(originals.size === written.length, 'duplicate-source-head');
        paintOrder = s.notes.map(note => {
          const item = originals.get(note);
          requireMatch(item, 'unowned-layout-head');
          originals.delete(note);
          return item;
        });
        requireMatch(originals.size === 0, 'missing-layout-head');
      }
      for (const [i, item] of paintOrder.entries()) {
        // A head that became invisible during layout is a coalesced unison.
        // Only a unique painted head on the same staff, onset, pitch and x may own it.
        const n = item.note;
        const x = s.x + n.shhd * engine.stv_g().scale;
        const identity = [s.time, s.st, n.pit, n.midi, x.toFixed(3)].join('/');
        // Keep one event marker on its first actual head. This avoids an
        // otherwise empty DOM element for every note on every pinch redraw.
        const protectedEvent=i===0&&protectedSpans.some(([a,b])=>start-prefix.length>=a && start-prefix.length<b && s.iend-prefix.length<=b);
        const event = i === 0 ? (protectedEvent?' data-p11-opening=""':'')+' data-event-offset="'+start+'" data-event-voice="'+s.v+'"' : '';
        const layer=s.sourceLayer12;
        if(layer && !item.sharedTied)requireMatch(s.stem===layer[3] && s.p_v.scale===.6 && !s.stemless,'source-accompaniment-stem');
        const role=layer?' data-source-layer="'+layer[0]+'/'+layer[1]+'" data-source-layer-owner="'+layer[2]+'" data-source-stem="'+layer[3]+'"':'';
        const head = { id:item.id, identity, forceAlias:item.forceAlias, role, grace:item.grace, event:item.cueEvent ?? event };
        if(item.small) {
          requireMatch(s.stem===s.previewStem && !s.stemless && !s.grace && s.nflags<=0 && s.nflags>=-1 && !n.invis,'cue-stem');
          const master=s.notes[s.stem<0?s.nhd:0];
          head.stemX=engine.sx(s.x+(master.shhd+3.5*s.stem)*engine.stv_g().scale).toFixed(2);
        }
        if (n.invis) hidden.push(head); else current.push(head);
      }
    },
    anno_stop(kind, start, _end, _x, _y, _w, _h, s) {
      if(s.sourceRest12 && kind==='rest')engine.out_svg('</g>');
      if(kind==='lyrics' && (plan?.l||plan?.o))engine.out_svg('</g>');
      if (kind === 'rest') engine.out_svg('<g data-event-offset="'+start+'" data-event-voice="'+s.v+'"></g>');
    },
  });
  // abc2svg calls psxygl once per actual painted pitch, after head displacement
  // and before it batches the font glyph into a shared text run.
  engine.psxygl = (x, y, glyph) => {
    const grace=glyph==='ghd';
    if (!grace && !Object.hasOwn(previewHeadPaths, glyph)) return false;
    const head = current.shift();
    requireMatch(head, 'unowned-painted-head');
    requireMatch(!!head.grace===grace,'wrong-grace-glyph');
    const face = {...head, glyph:grace?'hd':glyph, x:engine.sx(x+(grace?(2+3.7*.66)*engine.stv_g().scale:0)).toFixed(1), y:engine.sy(y).toFixed(1), aliases:[]};
    engine.out_svg('<!--psalter-face-'+faces.length+'-->');
    faces.push(face);
    return true;
  };
  if(plan?.layers){
    const justify=engine.set_sym_glue;
    engine.set_sym_glue=function(width){
      const result=justify.call(this,width), active=[];
      for(let s=this.get_tsfirst();s;s=s.ts_next)active.push(s);
      positionLayers?.(active);return result;
    };
  }
  engine.tosvg('display-format', ['%%pagewidth '+width,'%%leftmargin 6','%%rightmargin '+(plan?.lyricEdge&&width>=360&&width<=395?plan.lyricEdge:6),'%%topspace 0',
    ...(singleSyllableHyphen ? ['%%hyphencont 0'] : []),
    // Respect the verified score's lyric density despite the platform's serif metrics.
    ...(plan?.measureWordInk ? ['%%font Times-Bold 1.15'] : []),
    ...(plan?.lyricRoom === 2 ? ['%%font Times-Bold 1.24', '%%breaklimit .44']
      : plan?.lyricRoom ? ['%%maxshrink 0', '%%font Times-Bold 1.32'] : []),
    ...(plan?.keyInk?['%%cancelkey 1']:[]),...(plan?.vocalSpace?['%%vocalspace '+plan.vocalSpace]:[]),'%%pagescale '+1.14*scale,'%%vocalfont Times-Bold 13.3','%%writefields TCOW 0','%%breakoneoln 0',''].join('\n'));
  // ABC ends the tune header at K:. Some catalog editions put global M: on
  // the following line. Move that adjacent header field for abc2svg so that
  // every staff inherits it. The first written note keeps its exact offset.
  const input = source.replace(/^((?:(?:[A-Za-z]:|%|[ \t]*\r?$)[^\n]*\n)*?)(K:[^\n]*\n)(M:[^\n]*\n)/, '$1$3$2');
  engine.tosvg('prepared-score', prefix+engraverInput(input,plan));
  if (diagnostics.length) {
    // The pinned engine emits these two errors when choosing systems at a
    // particular width/scale. A mixed diagnostic still fails qualification.
    const layoutOnly = diagnostics.every(message => /Error: (?:No end of tuplet in this music line|Line too much shrunk (?:-?\d+\.\d+ ){2}-?\d+\.\d+)\s*$/.test(message));
    throw Object.assign(new Error(String(diagnostics[0])), {code:layoutOnly?'abc2svg-layout':'abc2svg-diagnostic'});
  }
  requireMatch(!lyrics.size && !beams.size,'missing-engraved-annotation');
  requireMatch(pieces.length > 0, 'engraver-empty-svg');
  requireMatch(!current.length, 'unpainted-final-head');
  requireMatch(faces.length+hidden.length+omitted.length === nextHead, 'unpainted-written-head');
  const owners = new Map();
  for (const face of faces) {
    if (owners.has(face.identity)) owners.set(face.identity,null); else owners.set(face.identity,face);
  }
  for (const head of hidden) {
    const owner = head.forceAlias===undefined?owners.get(head.identity):faces.find(f=>f.id===head.forceAlias);
    if(head.forceAlias!==undefined)requireMatch(owner&&owner.identity.split('/').slice(0,4).join('/')===head.identity.split('/').slice(0,4).join('/'),'wrong-shared-tied-endpoint');
    requireMatch(owner, 'unresolved-shared-head');
    owner.aliases.push(head);
  }
  if (firstModel) {
    requireMatch(model.length === firstModel.length);
    for (let v = 0; v < model.length; v++) {
      const [voice, events] = model[v], [previousVoice, previous] = firstModel[v];
      requireMatch(voice === previousVoice && events.length === previous.length);
      for (let i = 0; i < events.length; i++) {
        const [start,end,duration,pitches] = events[i], old = previous[i];
        requireMatch(start === old[0] && end === old[1] && duration === old[2] &&
          pitches.length === old[3].length && pitches.every((p,h) => p === old[3][h]) && (!(events[i][4]||old[4]) || JSON.stringify(events[i][4])===JSON.stringify(old[4])));
      }
    }
  }
  let drawn = 0;
  const svg = pieces.map((piece,system) => {
    const name = 'ph'+id+'s'+system, used = new Set();
    const rendered = (singleSyllableHyphen ? collapseSyllableHyphens(piece) : piece).replace(/<!--psalter-face-(\d+)-->/g,(_all,index) => {
      const f=faces[Number(index)];
      requireMatch(f); drawn++;
      used.add(f.glyph);
      const attr=' class="playback-selectable-head" role="button" tabindex="-1" aria-pressed="false" x="'+f.x+'" y="'+f.y+'" xlink:href="#'+name+f.glyph+'"';
      // Each owner has its own real head-shaped target. A shared unison's
      // second use is transparent at rest and takes color when that owner sounds.
      const cue=f.stemX===undefined?'':' data-source-small-head="" data-source-head-performance="'+(plan?.accompaniment?'display-only':'existing-canonical')+'" transform="translate('+f.stemX+' '+f.y+') scale(0.6) translate('+(-f.stemX)+' '+(-f.y)+')"';
      const ornament=f.grace?' data-source-grace="" transform="translate('+f.x+' '+f.y+') scale(.66) translate('+(-f.x)+' '+(-f.y)+')"':'';
      return '<use data-p5-head="'+f.id+'"'+ornament+cue+f.role+f.event+attr+'/>'+f.aliases.map(alias=>
        '<use data-p5-head="'+alias.id+'" data-shared-head="" fill="transparent" pointer-events="none"'+(alias.role||'')+alias.event+attr+'/>').join('');
    });
    const defs=Array.from(used,g=>'<path id="'+name+g+'" d="'+previewHeadPaths[g]+'"/>').join('');
    return rendered.replace(/(<svg\b[^>]*>)/,'$1<defs>'+defs+'</defs>');
  }).join('');
  requireMatch(drawn===faces.length);
  // SVG references can cross system boundaries inside one engraving. Scope the
  // entire score copy together so another stanza group cannot own its staff defs.
  const scoped = namespace ? svg.replace(/\bid="([^"]+)"/g, 'id="$1'+namespace+'"')
    .replace(/href="#([^"]+)"/g, 'href="#$1'+namespace+'"')
    .replace(/url\(#([^)]+)\)/g, 'url(#$1'+namespace+')') : svg;
  // Preserve the exact upstream music face while keeping its data URI out of
  // every redrawn SVG. The mounted viewer holds the original CSS across resizes.
  const compact=scoped.replace(/@font-face\{\s*font-family:music;\s*src:url\("data:application\/octet-stream;base64,[A-Za-z0-9+/=]+"\) format\("truetype"\)\}/g, face => {
    requireMatch(!embeddedFont || embeddedFont===face,'changed-music-face');
    embeddedFont=face; return '';
  });
  requireMatch(embeddedFont,'missing-music-face');
  remember(key,compact);
  self.postMessage({id,svg:compact,scale,...(!firstModel ? {model,fontFace:embeddedFont,...(omitted.length?{hiddenHeads:omitted}: {})} : {})});
  firstModel ??= model;
}
self.onmessage = async ({data}) => {
  try { if (data.source) await initialize(data); else engrave(data); }
  catch (error) { self.postMessage({failed:true,id:data.id,layoutOnly:error?.code==='abc2svg-layout'}); }
};
