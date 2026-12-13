import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

export const cue94aId = '94A';
export const cue94aSourceSha256 = 'baf4f0e5cb9c018f1fec327f9548b7b72fb9e7e30d783a60170e8f4a5cbf8687';
const canonical94a = (abc) => createHash('sha256').update(abc).digest('hex') === cue94aSourceSha256;

const silentCue94a = [[46,7,.25,0], [48,7.25,.25,0], [50,7.5,.25,0], [46,7.75,.25,0]];
const releases94a = [
  [13440,46], [13920,46], [13920,48], [14400,48],
  [14400,50], [14880,50], [14880,46], [15360,46],
];
const cue94aChannel = 4;
const cue94aTrack = 5;
// ABCJS 6.7 emits a redundant program-select on channel 1 (0xC0) in
// every track; accept it here only if the audible channel already selects
// the identical default patch at tick zero. The other five initializations
// are confined to the otherwise unused cue channel. No arbitrary controller
// or NoteOn, even with zero velocity, is accepted in this envelope.
const cue94aSetup = Buffer.from('00c00000b4790000b4400000b45b3000b40a4000b40764','hex');
const trackEnd = Buffer.from('00ff2f00','hex');

export function validate94aAuxiliaryVoice(abc, tune) {
  assert.ok(canonical94a(abc),'Unreviewed 94A source');
  assert.match(abc,/^%%score \(S A\)\(T B CUE\)$/m);
  assert.deepEqual([...abc.matchAll(/^V:([A-Z]+) clef=/gm)].map(m=>m[1]),['S','A','T','B','CUE']);
  const tracks=tune.setUpAudio().tracks;
  assert.equal(tracks.length,5);
  const lane=tracks[4];
  assert.deepEqual(lane.filter(e=>e.cmd==='program').map(e=>[e.channel,e.instrument]),[[cue94aChannel,0]]);
  assert.deepEqual(lane.filter(e=>e.cmd==='note').map(e=>[e.pitch,e.start,e.duration,e.volume]),silentCue94a);
}

/** Decode note events, with a separate allowlist for one byte-qualified silent
 * engraving track. Every other orphan Note-Off must still be rejected. */
export function decodeRevisedPsalterMidi(b, id, abc) {
  const cue = id === cue94aId;
  if (cue) {
    assert.ok(canonical94a(abc),'Unreviewed 94A source');
    assert.equal(b.subarray(0,14).toString('hex'),'4d546864000000060001000601e0','Unreviewed 94A MIDI header');
  }
  assert.equal(b.toString('ascii',0,4),'MThd');
  const divisions=b.readUInt16BE(12), traces=[];
  let pos=14, track=0, sopranoPatchProved=false, cueChecked=false, end=14;
  const vlq=()=>{let n=0,x,k=0;do{assert.ok(pos<end&&++k<=4,'Invalid MIDI delta');x=b[pos++];n=n*128+(x&127);}while(x&128);return n;};
  while(pos<b.length){
    assert.equal(b.toString('ascii',pos,pos+4),'MTrk');
    end=pos+8+b.readUInt32BE(pos+4);pos+=8;
    assert.ok(end<=b.length,'Incomplete MIDI track');
    if(cue && track===cue94aTrack){
      assert.ok(sopranoPatchProved,'No matching tick-zero program on the audible soprano');
      assert.deepEqual(b.subarray(pos,pos+cue94aSetup.length),cue94aSetup,'Unexpected program or controller in 94A cue track');
      pos+=cue94aSetup.length;
      let tick=0;
      for(const [at,pitch] of releases94a){
        tick+=vlq();
        assert.equal(tick,at,'Unexpected 94A cue release time');
        assert.deepEqual([b[pos++],b[pos++],b[pos++]],[0x80|cue94aChannel,pitch,0],'Unexpected 94A cue message');
      }
      assert.deepEqual(b.subarray(pos,end),trackEnd,'Unexpected additional 94A cue event');
      pos=end;track++;cueChecked=true;continue;
    }
    let time=0,running;const open=new Map(),trace=[];
    while(pos<end){
      time+=vlq();let flag=b[pos];
      if(flag&128){pos++;running=flag}else flag=running;
      if(flag===255){pos++;const size=vlq();pos+=size;continue}
      if(flag===240||flag===247){assert.ok(!cue,'Unexpected 94A SysEx message');const size=vlq();pos+=size;continue}
      assert.ok(flag>=0x80&&flag<=0xef,'Missing MIDI channel status');
      const kind=flag&240,channel=flag&15,x=b[pos++], y=(kind===192||kind===208)?undefined:b[pos++];
      if(cue){
        assert.ok(track>0&&channel!==cue94aChannel,'Unexpected use of dedicated 94A cue channel');
        if(flag===0xc0){
          assert.ok(time===0&&x===0,'Unexpected shared-channel 94A program');
          if(track===1)sopranoPatchProved=true;
        }
      }
      const key=channel*128+x;
      if(kind===144&&y){assert.ok(!open.has(key));open.set(key,time)}
      else if(kind===128||(kind===144&&!y)){
        const start=open.get(key);
        assert.ok(Number.isFinite(start),'Orphan MIDI release');
        trace.push([x,start/divisions,(time-start)/divisions]);open.delete(key);
      }
    }
    assert.equal(pos,end,'Invalid MIDI event boundary');
    assert.equal(open.size,0,'Unclosed MIDI attack');
    if(trace.length)traces.push(trace.sort((a,b)=>a[1]-b[1]||a[0]-b[0]));
    track++;
  }
  if(cue)assert.ok(track===6&&cueChecked && traces.length===4,'Unqualified 94A SATB and cue track layout');
  return traces;
}
