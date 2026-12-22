import publicRendererIndex from './publicRendererIndex.json';
import revisedIndex from './revisedPreviewIndex.json';

const songs = publicRendererIndex.songs;
const ordinals = new Map(songs.map((song, i) => [song, i]));
const hashes = publicRendererIndex.packs;
const packs = new Map<number, Promise<ArrayBuffer>>();
const groupSize = 16;
type RevisedProof = [song:string, hash:string, printSizes:number[]];
const revisedProofs = new Map((revisedIndex as RevisedProof[]).map(row=>[row[0],row] as const));
const loadedRevised = new Map<string, Promise<ArrayBuffer>>();
const invalid = () => new Error('The offline score verification data could not be verified.');

async function loadVerifiedPack(hash: string, folder: string, expectedCount: number): Promise<ArrayBuffer> {
  const response = await fetch(folder + hash + '.bin');
  if (!response.ok) throw invalid();
  const bytes = await response.arrayBuffer();
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
  const actual = Array.from(digest, v => v.toString(16).padStart(2,'0')).join('');
  if (actual !== hash || bytes.byteLength < 16) throw invalid();
  const view = new DataView(bytes);
  const count = view.getUint32(4,true);
  if (view.getUint32(0) !== 0x50534131 || count !== expectedCount) throw invalid();
  let previous = 8 + 4 * (count + 1);
  if (view.getUint32(8,true) !== previous) throw invalid();
  for (let i=1; i<=count; i++) {
    const next = view.getUint32(8 + i*4,true);
    if (next <= previous || next > bytes.byteLength) throw invalid();
    previous = next;
  }
  if (previous !== bytes.byteLength) throw invalid();
  return bytes;
}

export const hasPreviewProof = (song: string) => ordinals.has(song) || revisedProofs.has(song);

export async function readPreviewProof(song: string): Promise<ArrayBuffer> {
  const index = ordinals.get(song);
  const revisedHash = revisedProofs.get(song)?.[1];
  if (index === undefined && revisedHash) {
    let result=loadedRevised.get(song);
    if (!result) {
      result=loadVerifiedPack(revisedHash, '/preview-renderer/revised-v1/',1);
      loadedRevised.set(song,result);
      result.catch(()=>{if(loadedRevised.get(song)===result)loadedRevised.delete(song);});
    }
    const bytes=await result,offsets=new DataView(bytes);
    return bytes.slice(offsets.getUint32(8,true),offsets.getUint32(12,true));
  }
  if (index === undefined) throw invalid();
  const group = Math.floor(index/groupSize), slot = index%groupSize;
  let result = packs.get(group);
  if (!result) {
    result = loadVerifiedPack(hashes[group], '/preview-renderer/packs-v10/', Math.min(groupSize,songs.length-group*groupSize));
    if (packs.size >= 4) packs.delete(packs.keys().next().value!);
    packs.set(group,result);
    result.catch(() => { if (packs.get(group)===result) packs.delete(group); });
  }
  const bytes = await result, offsets = new DataView(bytes);
  return bytes.slice(offsets.getUint32(8+4*slot,true),offsets.getUint32(12+4*slot,true));
}


// Allow 65A's exact five-verse paper layout only; the ten-stanza proof is screen-only.
export function permitsRevisedPrint(song: string, groupSize: number) {
  return revisedProofs.get(song)?.[2].includes(groupSize) ?? true;
}
