import { unzlibSync } from 'fflate';
import { permitsRevisedPrint, readPreviewProof } from './previewProofPack';

type Plan = { lyricEdge?:number; restPhoneLyrics?: 1; openingPairRoom?: 1 | 2 | 3; layers?:{id:string}; guardInk?: 1; measureWordInk?: 1; minWordGap?: number; l?: number[][]; h?: number[][]; b?: number[][]; o?: 1; c?: 1 };
type Edition = [string, number[], boolean?, Plan?];
type Group = [input: number, output: number, voiceCounts: number, printed?: number, plan?: number];
type Packed = [number[][], Group[], number[][], Plan[]];
type Witness = {raw: string; hashes: string[]; counts: number[][]; groups: Group[]; layouts: number[][]; plans: Plan[]};
const manifests = new Map<string, { raw: string; result: Promise<Witness> }>();
const error = () => new Error('This setting has no verified experimental engraving.');
const hex = (a: Uint8Array) => Array.from(a,b => b.toString(16).padStart(2,'0')).join('');
const digest = async (s: string) => hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))));

function unpack(bytes: ArrayBuffer): Witness {
  if (bytes.byteLength < 73) throw error();
  const view = new DataView(bytes), count = view.getUint32(4, true);
  const table = 40 + 32*count;
  if (view.getUint32(0) !== 0x50535232 || !count || table >= bytes.byteLength) throw error();
  const raw = hex(new Uint8Array(bytes,8,32));
  const hashes = Array.from({length:count}, (_,i) => hex(new Uint8Array(bytes,40+32*i,32)));
  const [counts,groups,layouts,plans]: Packed = JSON.parse(new TextDecoder().decode(unzlibSync(new Uint8Array(bytes,table))));
  if (![counts,groups,layouts,plans].every(Array.isArray)) throw error();
  return {raw,hashes,counts,groups,layouts,plans};
}

function manifestFor(song: string, raw: string): Promise<Witness> {
  const existing = manifests.get(song);
  if (existing?.raw === raw) return existing.result;
  const result = (async () => {
    const [bytes,actual] = await Promise.all([readPreviewProof(song),digest(raw)]);
    const proof = unpack(bytes);
    if (proof.raw !== actual) throw error();
    return proof;
  })();
  if (manifests.size >= 8) manifests.delete(manifests.keys().next().value!);
  manifests.set(song,{raw,result});
  result.catch(() => { if (manifests.get(song)?.result === result) manifests.delete(song); });
  return result;
}
const layoutInputs = new WeakMap<readonly string[], Promise<string[]>>();

/** All 256 hash bits survive packing. Match the complete ordered group list
 * plus the exact controls before selecting this group and its final hash. */
export async function prepareQualifiedProjection(song: string, raw: string, sources: readonly string[],
    copy: number, groupSize: number, steps: number, mask: number, learner: boolean, music: boolean, intent: 'screen' | 'print' = 'screen') {
  if (intent === 'print' && !permitsRevisedPrint(song, groupSize)) throw error();
  if (!Number.isInteger(steps) || steps < -10 || steps > 12 || !sources[copy]) throw error();
  let inputs = layoutInputs.get(sources);
  if (!inputs) {inputs = Promise.all(sources.map(digest)); layoutInputs.set(sources,inputs);}
  const [proof,hashes] = await Promise.all([manifestFor(song,raw),inputs]);
  const flags = Number(learner) + 2 * Number(music);
  const layout = proof.layouts.find(l => l.length === 4+hashes.length && l[0]===groupSize && l[1]===steps && l[2]===mask && l[3]===flags &&
    hashes.every((h,i) => proof.hashes[proof.groups[l[4+i]][0]] === h));
  if (!layout) throw error();
  const [,output,count,guardFlags = 0, plan] = proof.groups[layout[4+copy]];
  if (Boolean(guardFlags & 4) !== (plan !== undefined) || plan !== undefined && (!Number.isSafeInteger(plan) || !proof.plans[plan])) throw error();
  const selectedPlan = plan === undefined ? undefined : proof.plans[plan];
  // REST’s dense five-row opening requires modest extra serif width on small screens.
  // Keep the exact-source proof and note offsets; leave print and other editions alone.
  const restPhoneLyrics = intent === "screen" && song === "psalter6" && copy === 0 && groupSize === 5 && steps === 0 && mask === 15 && flags === 0 &&
    proof.raw === "8c152e7624deaf74594574a6433ef101ae3ce68d29d7ef910625ff8e1e766442";
  const screenPlan = restPhoneLyrics ? {...selectedPlan, restPhoneLyrics: 1 as const} : selectedPlan;
  // Match the verified SATB groups and do not modify the print or shared score.
  const openingPairRoom: Plan["openingPairRoom"] = intent === "screen" && copy === 0 && steps === 0 && mask === 15 && flags === 0
    ? song === "psalter207" && groupSize === 4 && proof.raw === "e4d09903dd5f215ec5287254e21e92b672e39ad736c3ca2369f121ee9637c96c" ? 1
      : song === "psalter430" && groupSize === 3 && proof.raw === "8a36b48a3dc486136f0aa070870e996f26378ec1831da53c0c25169ca37e5ba8" ? 2
        : song === "psalter42" && groupSize === 4 && proof.raw === "b0ea8583d79cb390ae686a9c52698119da88a7fc5986f52c55d512f6bedcb9d8" ? 3 : undefined
    : undefined;
  // This 3-row setting needs a little more word space with the Android serif.
  // The existing collision check remains active, using measured letter ink.
  const measureWordInk = intent === "screen" && song === "psalter353" && copy === 0 && groupSize === 3 && steps === 0 && mask === 15 && flags === 0 &&
    proof.raw === "5eebbd08333a9c580837d64faa907f7753de72958c4939dc5561e16dec60f58d";
  const adjustedPlan: Plan | undefined = measureWordInk ? {...screenPlan, measureWordInk: 1}
    : openingPairRoom ? {...screenPlan, openingPairRoom} : screenPlan;
  const edition: Edition = [proof.hashes[output], proof.counts[count], !!(guardFlags & 1), adjustedPlan];
  if (!edition[0] || !edition[1]) throw error();
  const source=sources[copy];
  const display=steps ? (await import('./previewTranspose')).materializePreviewTranspose(source,steps) : source;
  // The public #53 proof matches the exact admitted source hash. Do not
  // enable this treatment for other editions or settings without a proof.
  const singleSyllableHyphen = !music && song === 'psalter53' &&
    proof.raw === '36f5243f15da376eb3aee70bd0da342e2766f2fdf55260935521e5e635b96439';
  return {display,edition, checkOpening:!!(guardFlags & 2),singleSyllableHyphen};
}
