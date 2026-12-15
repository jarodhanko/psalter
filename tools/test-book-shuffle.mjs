import assert from 'node:assert/strict';
import { createBookShuffle, playableDeck } from '../src/features/shuffle/queue.ts';

const slots=new Map();
const setting = (id, extra={}) => ({id,title:id,number:slots.has(id)?slots.get(id):slots.set(id,slots.size+1).get(id),variant:'',voices:[{id:'S'}],...extra});
const playable = id => ({...setting(id),abc:'X:1\nK:C\nC|]',lyrics:[]});
const book = (ids, loadSong = async id => playable(id)) => ({songs:ids.map(id => setting(id)),loadSong});
const tick=()=>new Promise(resolve=>setImmediate(resolve));
async function after(predicate) {
  for(let i=0;i<30&&!predicate();i++)await tick();
  assert.ok(predicate(),'Expected event was not reached');
}
const gate=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};

const roster={songs:[setting('A'),setting('B'),setting('A'),setting('hold',{unavailableReason:'Under review'}),setting('reader',{voices:[]}),setting('move'),setting('instrumental',{revisedMusicOnly:true})],movedSongs:[{songId:'move'}]};
assert.deepEqual(playableDeck(roster,()=>0).map(x=>x.id),['B','instrumental','A']);
assert.deepEqual(playableDeck(roster,()=>.99).map(x=>x.id),['A','B','instrumental']);
assert.deepEqual(roster.songs.map(x=>x.id),['A','B','A','hold','reader','move','instrumental']);
const permutations=new Set();
for(const i of [.1,.4,.8])for(const j of [.1,.8]){
  const samples=[i,j];permutations.add(playableDeck(book(['A','B','C']),()=>samples.shift()).map(x=>x.id).join(''));
}
assert.equal(permutations.size,6);
const primary=setting('psalter156',{number:156}), alt=setting('psalter156b',{number:156,variant:'b'});
const separate=[setting('1A',{number:1}),setting('1B',{number:2})];
assert.deepEqual(playableDeck({songs:[alt,primary,...separate]},()=>.99).map(s=>s.id),['psalter156','1A','1B']);
assert.deepEqual(playableDeck({songs:[{...primary,unavailableReason:'Hold'},alt]},()=>.99).map(s=>s.id),['psalter156b']);

const lazy = setting('lazy published', { voices: [], lazyPlayable: true });
const lazyInvalid = setting('lazy source no voices', { voices: [], lazyPlayable: true });
const lazyRestricted = setting('lazy held', { voices: [], lazyPlayable: true, unavailableReason: 'Restricted' });
const lazyBook = { songs: [lazy, lazyInvalid, lazyRestricted], loadSong: async id =>
  id === lazy.id ? playable(id) : { ...playable(id), voices: [] } };
assert.deepEqual(playableDeck(lazyBook, () => .99).map(s => s.id), [lazy.id, lazyInvalid.id]);
const lazyCalls=[];
const lazyRunner=createBookShuffle(()=>({unlock:async()=>{},async play(song,signal,start){lazyCalls.push(song.id);start()},close(){}}),()=>{},()=>.99);
lazyRunner.start(lazyBook,1);
await after(()=>!lazyRunner.running);
assert.deepEqual(lazyCalls,[lazy.id], 'Require a voiced score even when the slim catalog marks an edition published');

const numberStatus=[];
const labelRunner=createBookShuffle(()=>({unlock:async()=>{},async play(song,signal,start){start()},close(){}}),s=>numberStatus.push(s),()=>.99);
labelRunner.start({...book(['1B']),id:'psalter-revised-2025'},1);
await after(()=>!labelRunner.running);
assert.equal(numberStatus.find(s=>s.phase==='playing').song.id,'1B');

const calls=[],statuses=[];let unlockCount=0,closed=0;
const all=createBookShuffle(()=>({
  unlock(){unlockCount++;return Promise.resolve();},
  async play(s,signal,start){assert.equal(signal.aborted,false);calls.push(s.id);start();},
  close(){closed++;}
}),s=>statuses.push(s),()=>0);
all.start(book(['one','two','three']),2);
assert.equal(unlockCount,1,'audio must unlock during the Start gesture');
all.start(book(['must-not-replace']),1);
await after(()=>!all.running);
assert.deepEqual(calls,['two','two','three','three','one','one']);
assert.deepEqual(statuses.at(-1),{phase:'done',played:3,skipped:0,total:3,message:'Shuffle finished.'});
assert.equal(closed,1);

let state;
const empty=createBookShuffle(()=>assert.fail('empty deck must not open audio'), s=>state=s);
empty.start(book([]),1); assert.equal(state.message,'No playable songs in this book.');
const skipped=[];
const errors=createBookShuffle(()=>({unlock:async()=>{},async play(s){if(s.id==='decode')throw Error('Bad audio');skipped.push(s.id);},close(){}}),s=>state=s,()=>.999);
errors.start(book(['unsigned','empty','decode','ok'],async id=>id==='unsigned'?undefined:id==='empty'?{...playable(id),abc:''}:playable(id)),1);
await after(()=>!errors.running);
assert.deepEqual(skipped,['ok']);assert.deepEqual([state.played,state.skipped],[1,3]);

const blocked=gate(),last=gate(),events=[];
const cancel=createBookShuffle(()=>({unlock:async()=>{},play(s,signal,start){events.push(s.id);start();signal.addEventListener('abort',()=>events.push('cancel '+s.id));return last.promise;},close(){events.push('close');}}),s=>state=s,()=>.99);
cancel.start(book(['loading','playing','never'],async id=>id==='loading'?blocked.promise:playable(id)),1);
await after(()=>state.song?.id==='loading');cancel.skip();
await after(()=>state.phase==='playing'&&state.song?.id==='playing');cancel.stop();
blocked.resolve(playable('loading'));last.resolve();await tick();await tick();
assert.deepEqual(events,['playing','cancel playing','close']);assert.equal(state.phase,'stopped');assert.equal(cancel.running,false);

const starting=gate();const rejected=createBookShuffle(()=>({unlock:()=>starting.promise,play(){assert.fail();},close(){}}),s=>state=s);
rejected.start(book(['A']),1);starting.reject(Error('Page blocked audio'));await after(()=>!rejected.running);assert.equal(state.phase,'error');
const late=gate();const immediate=createBookShuffle(()=>({unlock:()=>late.promise,play(){assert.fail();},close(){}}),s=>state=s);
immediate.start(book(['A']),1);immediate.stop();late.reject(Error('Cancelled autoplay'));await tick();
assert.equal(state.phase,'stopped');
console.log('Book shuffle queue: filter, six permutations, no-repeat deck, two verses, empty, audio failure, Skip and Stop pass.');
const { authoredVerseCount, canStartShuffleVerse, shuffleVerseLimitMs } = await import('../src/features/shuffle/queue.ts');
assert.equal(authoredVerseCount({...playable('A'),lyrics:['1. First','2. Second','2. carrier again','4. Fourth','Refrain (after each verse): reply']}),3);
assert.equal(authoredVerseCount({...playable('A'),lyrics:['1. All','2. Still only music'],revisedMusicOnly:true}),1);
assert.equal(authoredVerseCount({...playable('A'),lyrics:['Unnumbered response']}),1);
assert.equal(canStartShuffleVerse(50_000,220_000,shuffleVerseLimitMs),true);
assert.equal(canStartShuffleVerse(50_000,230_000,shuffleVerseLimitMs),false);
assert.equal(canStartShuffleVerse(50_000,230_001,undefined),true);
const originalNow=Object.getOwnPropertyDescriptor(performance,'now');
let sim=0;
Object.defineProperty(performance,'now',{configurable:true,value:()=>sim});
try {
 const report=[];
 const elapsed=createBookShuffle(()=>({unlock:async()=>{},async play(s,signal,started,permit){
   if(!permit())return false;
   report.push([s.id,sim]);started();sim+=s.id==='late-start'?85000:s.id==='boundary'?180000:1000;
 },close(){}}),s=>state=s,()=>.99);
 const times=book(['late-start','boundary','short','wordless'],async id=>({...playable(id),lyrics:id==='wordless'?[]:id==='short'?['1. one','2. two','Chorus']:['1. one','2. two','3. three','4. four']}));
 elapsed.start(times,'all');await after(()=>!elapsed.running);
 assert.deepEqual(report,[['late-start',0],['late-start',85000],['late-start',170000],['boundary',255000],['short',435000],['short',436000],['wordless',437000]]);
 assert.equal(state.played,4);
 const sent=[];
 const afterBuffer=createBookShuffle(()=>({unlock:async()=>{},async play(s,signal,started,permit){
   if(!sent.length){sent.push(sim);started();sim+=170000;}
   else {sim+=10000;assert.equal(permit(),false);return false;}
 },close(){}}),s=>state=s);
 afterBuffer.start(book(['late-buffer'],async id=>({...playable(id),lyrics:['1. one','2. two']})),'all');
 await after(()=>!afterBuffer.running);assert.equal(sent.length,1);
 const received=[];
 const timed=createBookShuffle(()=>({unlock:async()=>{},play(){assert.fail('MIDI paths must use their native repeat scheduler');},async playAll(s,signal,started,verseCount,limit){received.push([s.id,verseCount,limit]);started();},close(){}}),s=>state=s,()=>.99);
 timed.start(book(['three','wordless'],async id=>({...playable(id),lyrics:id==='three'?['1. one','3. three','4. four','Refrain (after each verse): repeat']:[]})),'all');
 await after(()=>!timed.running);
 assert.deepEqual(received,[['three',3,180000],['wordless',1,180000]]);
} finally {
 if(originalNow)Object.defineProperty(performance,'now',originalNow);
 else delete performance.now;
}
console.log('Authored stanza counts, literal 180s boundary, 170s started verse finishing naturally, post-prime cap, MIDI native count/limit pass.');
