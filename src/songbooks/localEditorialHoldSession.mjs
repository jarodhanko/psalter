// Generic inactive helper for future reviewed online-only extensions.
import {createEditorialHoldGate,editorialKey} from './editorialHoldStatus.mjs';
export function createActiveHoldSession({reviewedTargets,statusUrl,catalog,host=window,doc=document,fetcher,onInvalid,now=Date.now,intervalMs=29000}) {
 const keys=reviewedTargets.map(editorialKey);
 const held=new Set();
 let arrived=false, stopped=false, timer, refreshing=false;
 // Once hidden during an open session a score is never re-opened automatically.
 const gate=createEditorialHoldGate({statusUrl,catalog,reviewedKeys:keys,fetcher,now});
 const allows=target=>!stopped&&gate.allows(target)&&!held.has(editorialKey(target));
 const stop=()=>{if(stopped)return;stopped=true;gate.invalidate();host.clearInterval(timer);host.removeEventListener('focus',refresh);host.removeEventListener('offline',invalid);doc.removeEventListener('visibilitychange',visibility)};
 function invalid(){stop();onInvalid()}
 async function refresh(){
  if(stopped||refreshing||doc.visibilityState!=='visible')return false;
  if(!host.navigator.onLine){invalid();return false}
  refreshing=true;
  const ok=await gate.refresh();refreshing=false;if(stopped)return false;
  if(!ok){invalid();return false}
  let added=false;
  for(const t of reviewedTargets){const k=editorialKey(t);if(!gate.allows(t)&&!held.has(k)){held.add(k);added=true}}
  if(arrived&&added){invalid();return false} // existing viewer is unmounted, not auto-restored
  arrived=true;
  return true;
 }
 function visibility(){if(doc.visibilityState==='visible')void refresh();else invalid();}
 async function start(){
   if(!await refresh())return false;
   host.addEventListener('focus',refresh);host.addEventListener('offline',invalid);doc.addEventListener('visibilitychange',visibility);
   timer=host.setInterval(()=>{if(doc.visibilityState==='visible')void refresh()},intervalMs);
   return true;
 }
 return {start,allows,stop};
}
