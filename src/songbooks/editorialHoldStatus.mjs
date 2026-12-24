// A single Firestore public hold list. No SDK, keys, credentials, or background reads.
// Load only after an explicitly opened NEW book; a missing/malformed/unreachable doc denies it.
// A public-source fork supplies its own status endpoint; no deployment configuration is bundled.
const books = /^(psalter-hymnal-1927|christmas-hymns|easter-hymns|thanksgiving-hymns)$/;
const keyPattern = /^(psalter-hymnal-1927|christmas-hymns|easter-hymns|thanksgiving-hymns)\/[a-zA-Z0-9_-]{1,180}\/[a-f0-9]{64}$/;
export function editorialKey({bookId,settingId,sourceSha256}) {
 const k = [bookId,settingId,sourceSha256].join('/');
 return keyPattern.test(k) ? k : null;
}
export function createEditorialHoldGate({statusUrl, catalog, reviewedKeys, fetcher=fetch, now=Date.now, onChange=()=>{}}) {
 if (typeof statusUrl!=='string'||!statusUrl.startsWith('https://')) throw Error('A configured HTTPS status endpoint is required');
 if (!/^[a-zA-Z0-9_-]{1,64}$/.test(catalog) || !Array.isArray(reviewedKeys) || reviewedKeys.some(k=>!keyPattern.test(k))) throw Error('Invalid reviewed catalog');
 const reviewed=new Set(reviewedKeys);
 let revision=0, previous='', current=null, ticket=0;
 const usable=()=>current && now()<current.until;
 const invalidate=()=>{ticket++;current=null;onChange()};
 async function refresh(){
   const request=++ticket;
   try {
     const response=await fetcher(statusUrl,{cache:'no-store',credentials:'omit',redirect:'error'});
     if (!response.ok) throw Error('Status unavailable');
     const {fields}=await response.json();
     if (!fields || Object.keys(fields).sort().join(',')!=='catalog,held,revision' || fields.catalog?.stringValue!==catalog) throw Error('Wrong catalog');
     const raw=fields.revision?.integerValue, held=fields.held?.stringValue;
     if(typeof raw!=='string'|| !/^[1-9][0-9]{0,9}$/.test(raw)|| Number(raw)>2147483647 ||typeof held!=='string'||held.length>150000) throw Error('Invalid status');
     const rev=Number(raw), keys=held?held.split(','):[];
     if (keys.some(k=>!keyPattern.test(k))||new Set(keys).size!==keys.length || rev<revision || (rev===revision&&held!==previous)) throw Error('Status mismatch');
     if (request!==ticket) return false;
     revision=rev;previous=held;current={held:new Set(keys),until:now()+30000};onChange();return true;
   } catch {
     if(request===ticket)invalidate();
     return false;
   }
 }
 return {refresh,invalidate,allows(target){const k=editorialKey(target);return Boolean(k&&books.test(target.bookId)&&reviewed.has(k)&&usable()&&!current.held.has(k));}};
}
