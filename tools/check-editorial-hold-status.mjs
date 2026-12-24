import assert from 'node:assert/strict';
import {editorialKey,createEditorialHoldGate} from '../src/songbooks/editorialHoldStatus.mjs';
const editorialStatusUrl='https://example.invalid/status';
let checks=0;
const same=(a,b)=>{assert.equal(a,b);checks++};
const target={bookId:'christmas-hymns',settingId:'synthetic-1',sourceSha256:'a'.repeat(64)};
const key=editorialKey(target);
const status=(revision=1,held='',catalog='synthetic-catalog')=>({fields:{catalog:{stringValue:catalog},revision:{integerValue:String(revision)},held:{stringValue:held}}});
let time=0, next=status(), fail=false;
const gate=createEditorialHoldGate({statusUrl:editorialStatusUrl,catalog:'synthetic-catalog',reviewedKeys:[key],now:()=>time,fetcher:async (url,opts)=>{
 same(url,editorialStatusUrl);same(opts.cache,'no-store');same(opts.credentials,'omit');
 if(fail)throw Error('offline'); return {ok:true,json:async()=>next};
}});
same(gate.allows(target),false);same(await gate.refresh(),true);same(gate.allows(target),true);
same(gate.allows({...target,sourceSha256:'b'.repeat(64)}),false);
next=status(2,key);same(await gate.refresh(),true);same(gate.allows(target),false);
next=status(1);same(await gate.refresh(),false);same(gate.allows(target),false);
next=status(2,'');same(await gate.refresh(),false);
next=status(3);same(await gate.refresh(),true);same(gate.allows(target),true);
time=30001;same(gate.allows(target),false);
next=status(4,'easter-hymns/synthetic-other/'+'b'.repeat(64));same(await gate.refresh(),true);same(gate.allows(target),true);next=status(5,'','other');same(await gate.refresh(),false);
next=status(5,key+','+key);same(await gate.refresh(),false);
fail=true;same(await gate.refresh(),false);same(gate.allows(target),false);
assert.throws(()=>createEditorialHoldGate({catalog:'synthetic-catalog',reviewedKeys:[key]}));
console.log('PASS '+(checks+1)+' synthetic checks');
import {createActiveHoldSession} from '../src/songbooks/localEditorialHoldSession.mjs';
const handlers=new Map(), docHandlers=new Map();
let ticks=0, removed=false, invalidated=0;
const host={
 navigator:{onLine:true},
 addEventListener:(k,v)=>handlers.set(k,v),
 removeEventListener:k=>handlers.delete(k),
 setInterval:(f,ms)=>{same(ms,29000);return 1},
 clearInterval:()=>{removed=true},
};
const doc={visibilityState:'visible',addEventListener:(k,v)=>docHandlers.set(k,v),removeEventListener:k=>docHandlers.delete(k)};
const session=createActiveHoldSession({reviewedTargets:[target],catalog:'synthetic-catalog', statusUrl:editorialStatusUrl,
 host,doc, now:()=>0,fetcher:async (url,opts)=>{ticks++;same(url,editorialStatusUrl);same(opts.redirect,'error');return {ok:true,json:async()=>status()}},
 onInvalid:()=>invalidated++});
same(ticks,0);
same(session.allows(target),false);
same(await session.start(),true);
same(ticks,1);
same(session.allows(target),true);
doc.visibilityState='hidden';
docHandlers.get('visibilitychange')();
same(removed,true);
same(invalidated,1);
same(session.allows(target),false);
same(handlers.size,0);
same(docHandlers.size,0);
console.log('PASS session invalidates, unregisters and denies when hidden');
