import { build } from 'vite';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readFileSync,writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

const dir=path.dirname(fileURLToPath(import.meta.url)), out=path.join(dir,'output');
const [platform,id,author]=process.argv.slice(2);
if(!['even','memo'].includes(platform)||!/^([a-z][a-z0-9]*\.)+[a-z][a-z0-9]*$/.test(id??'')||(platform==='even'&&!author?.trim())) {
  throw new Error('Usage: npm run pack -- even your.owned.package "Your name" OR npm run pack -- memo your.owned.package');
}
const json=p=>JSON.parse(readFileSync(p,'utf8'));
const vendor=path.resolve(process.env.MEMOMIND_SDK_DIR||path.join(dir,'vendor-memo'));
const alias={};
if(platform==='memo') {
  const ref=execFileSync('git',['-C',vendor,'rev-parse','HEAD'],{encoding:'utf8'}).trim();
  assert.equal(ref,'5e7e573d2e484177ae94b1ffe81646b73fbbb54b','Expected pinned public MemoMind SDK revision');
  alias['@memomind/web']=path.join(vendor,'PhoneSDK/packages/web-sdk/src/index.js');
  alias['@memomind/gm-plugin-bridge-contract']=path.join(vendor,'PhoneSDK/packages/bridge-contract/src/index.js');
}
// Always revalidate content against this checkout, never use a stale bundle.
execFileSync(process.execPath,[path.join(dir,'build-catalog.mjs')],{stdio:'inherit'});
await build({configFile:false,root:path.join(dir,platform),base:'./',publicDir:false,resolve:{alias},
  build:{target:'esnext',outDir:path.join(out,platform),emptyOutDir:true,chunkSizeWarningLimit:3000}});
const run=(script,args)=>execFileSync(process.execPath,[script,...args],{stdio:'inherit'});
if(platform==='even') {
  const manifest=json(path.join(dir,'even/app.template.json'));
  manifest.package_id=id;manifest.author=author;
  const file=path.join(out,'even-app.json');writeFileSync(file,JSON.stringify(manifest,null,2));
  const req=createRequire(import.meta.url);
  run(path.join(path.dirname(req.resolve('@evenrealities/evenhub-cli/package.json')),'main.js'),
    ['pack',file,path.join(out,'even'),'-o',path.join(out,'lyrics.ehpk')]);
} else {
  const manifest=json(path.join(dir,'memo/manifest.template.json'));manifest.id=id;
  writeFileSync(path.join(out,'memo/manifest.json'),JSON.stringify(manifest,null,2));
  run(path.join(vendor,'PhoneSDK/tools/build-mmpkg.mjs'),[path.join(out,'memo'),path.join(out,'lyrics.mmpkg')]);
}
