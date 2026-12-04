// Build one self-contained HTML scene: the approved well, Adam, and
// the controller bundled with the same Three.js copy as the rest of the tools.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import fs from 'node:fs';
import path from 'node:path';

const here=path.dirname(fileURLToPath(import.meta.url));
const repo=path.resolve(here,'../../..');
const showcase=path.join(here,'..');
const args=process.argv.slice(2);
if(args.length&&!(args.length===2&&args[0]==='--output'))throw Error('Usage: node build.mjs [--output directory]');
const out=path.resolve(args[1]||path.join(repo,'work/character-showcase/well-prototype'));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');

const modelDir=path.join(repo,'work/character-showcase/prototype/assets/models');
const adamPath=path.join(modelDir,'BladesHuman.glb');
const adam=fs.readFileSync(adamPath);

// The well and navigation are the approved sources; the build refuses to ship
// a different version.
const wellPath=path.join(repo,'tools/male-rig-trial/well-source.mjs');
const wellHash='62ef93410bca00fe6b2bc7e2232138edf1077178cb704d59c2aecd9ddf0ce7b5';
const navPath=path.join(repo,'tools/male-stealth-crouch/navigation.mjs');
const navHash='93127f23ebc0185c21a11cceace973e0ab3eb9c3a19b447c5d215590527aa608';
assert.equal(sha(fs.readFileSync(wellPath)),wellHash,'Well source must remain unchanged');
assert.equal(sha(fs.readFileSync(navPath)),navHash,'Navigation source must remain unchanged');

// Refuse to overwrite an unrelated index.html.
const markers=['Blades of War — Адам у колодца','Blades of War — Адам и Ева у колодца'];
const indexPath=path.join(out,'index.html');
if(fs.existsSync(indexPath)&&!markers.some(m=>fs.readFileSync(indexPath,'utf8').includes(m)))throw Error('Refusing to replace an unrelated index.html');

const require=createRequire(path.join(showcase,'package.json'));
const esbuild=require('esbuild');
const threeDir=path.resolve(path.dirname(require.resolve('three')),'..');
const built=await esbuild.build({
  entryPoints:[path.join(here,'viewer.mjs')],bundle:true,write:false,format:'iife',target:'es2020',minify:true,legalComments:'none',
  // Keep one Three.js copy for the viewer, well source and retargeting helpers.
  alias:{'three/addons':path.join(threeDir,'examples/jsm'),three:threeDir},
});
const script=built.outputFiles[0].text.replaceAll('</script','<\\/script');

let html=fs.readFileSync(path.join(here,'index.template.html'),'utf8');
const replacements={'__ADAM_BASE64__':adam.toString('base64'),'__VIEWER_BUNDLE__':script};
for(const [token,value] of Object.entries(replacements)){
  assert.equal(html.split(token).length,2,`Missing or duplicated marker ${token}`);
  html=html.replace(token,()=>value);
}

fs.mkdirSync(out,{recursive:true});
fs.writeFileSync(indexPath,html);
const licenseDir=path.join(repo,'work/character-showcase/prototype/LICENSES');
const licenses=fs.existsSync(licenseDir)?fs.readdirSync(licenseDir).filter(f=>fs.statSync(path.join(licenseDir,f)).isFile()):[];
for(const name of licenses)fs.copyFileSync(path.join(licenseDir,name),path.join(out,name));

const info={
  scope:'Separate flat-ground playable well scene with Adam. Not a complete game.',
  character:{file:path.relative(repo,adamPath),sha256:sha(adam),clips:['Idle','Walk','Run']},
  wellSourceSha256:wellHash,navigationSha256:navHash,
  outputSha256:sha(Buffer.from(html,'utf8')),
  licenseFiles:licenses,
};
fs.writeFileSync(path.join(out,'build-info.json'),JSON.stringify(info,null,2)+'\n');
console.log(`Built ${indexPath} (${Buffer.byteLength(html,'utf8')} bytes).`);
