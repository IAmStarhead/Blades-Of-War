// Offline checks for the well prototype (Adam only). Browser rendering is not
// available in this environment, so these checks run the same loader, mixer,
// ground offsets and build output that the scene uses.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {AnimationMixer,Vector3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {groundOffsets} from './ground.mjs';

const here=path.dirname(fileURLToPath(import.meta.url));
const repo=path.resolve(here,'../../..');
const modelPath=path.join(repo,'work/character-showcase/prototype/assets/models/BladesHuman.glb');
const outDir=path.join(repo,'work/character-showcase/well-prototype');

// Parse a GLB in Node without its images; materials keep their factors.
function loadGlbWithoutImages(file) {
  const source=fs.readFileSync(file);
  assert.equal(source.subarray(0,4).toString('ascii'),'glTF');
  const jsonLength=source.readUInt32LE(12);
  const doc=JSON.parse(source.subarray(20,20+jsonLength).toString('utf8'));
  const binaryHeader=20+jsonLength,binaryLength=source.readUInt32LE(binaryHeader);
  const binary=source.subarray(binaryHeader+8,binaryHeader+8+binaryLength);
  const strip=value=>{if(!value||typeof value!=='object')return;for(const key of Object.keys(value)){if(/Texture$/.test(key))delete value[key];else strip(value[key])}};
  for(const material of doc.materials||[])strip(material);
  delete doc.images;delete doc.textures;delete doc.samplers;
  let json=Buffer.from(JSON.stringify(doc),'utf8');
  const padding=(4-(json.length%4))%4;if(padding)json=Buffer.concat([json,Buffer.alloc(padding,0x20)]);
  const output=Buffer.alloc(12+8+json.length+8+binary.length);
  output.write('glTF',0,'ascii');output.writeUInt32LE(2,4);output.writeUInt32LE(output.length,8);
  output.writeUInt32LE(json.length,12);output.writeUInt32LE(0x4e4f534a,16);json.copy(output,20);
  const b=20+json.length;output.writeUInt32LE(binary.length,b);output.writeUInt32LE(0x004e4942,b+4);binary.copy(output,b+8);
  return new GLTFLoader().parseAsync(output.buffer.slice(output.byteOffset,output.byteOffset+output.byteLength),'');
}
function skinned(root){const out=[];root.traverse(o=>{if(o.isSkinnedMesh)out.push(o)});return out}
function bonesOf(root){const out=[];root.traverse(o=>{if(o.isBone)out.push(o)});return out}

const gltf=await loadGlbWithoutImages(modelPath);
const names=gltf.animations.map(c=>c.name).sort();
assert.deepEqual(names,['Attack','Death','Hit','Idle','Run','Walk']);
assert.equal(bonesOf(gltf.scene).length,53);
for(const clip of gltf.animations)for(const track of clip.tracks)for(const v of track.values)assert.ok(Number.isFinite(v),`NaN in ${clip.name}`);

// Clip playback: the mixer must move bones for each locomotion clip.
const mixer=new AnimationMixer(gltf.scene);
for(const name of ['Idle','Walk','Run']){
  const clip=gltf.animations.find(c=>c.name===name);
  const bones=bonesOf(gltf.scene),before=bones.map(b=>[...b.position.toArray(),...b.quaternion.toArray()]);
  mixer.clipAction(clip).play();mixer.setTime(0);mixer.update(.13);
  const moved=bones.filter((b,i)=>[...b.position.toArray(),...b.quaternion.toArray()].some((v,k)=>Math.abs(v-before[i][k])>1e-4)).length;
  mixer.stopAllAction();
  console.log(`${name}: ${clip.duration.toFixed(3)} s, ${moved} bones moved at 0.13 s`);
  assert.ok(moved>0,`${name} should move Adam`);
}

// Ground offsets: lowest sole point at each clip should be placed on the floor.
const meshes=skinned(gltf.scene);
const offsets=groundOffsets(gltf.scene,meshes,gltf.animations);
for(const [name,value] of Object.entries(offsets)){
  console.log(`${name} ground offset ${(value*100).toFixed(1)} cm`);
  assert.ok(Math.abs(value)<.08,`${name} offset should be small`);
}

// Built HTML: one embedded model, no unreplaced markers, no Eve, no crouch control.
const indexPath=path.join(outDir,'index.html');
if(fs.existsSync(indexPath)){
  const html=fs.readFileSync(indexPath,'utf8');
  assert.equal(html.split('data:model/gltf-binary;base64,').length-1,1,'one embedded model');
  for(const token of ['__ADAM_BASE64__','__VIEWER_BUNDLE__'])assert.ok(!html.includes(token),`${token} should be replaced`);
  assert.ok(!html.includes('data-character'),'no character switch');
  assert.ok(!html.includes('id="crouch"'),'no crouch control');
  console.log(`built HTML: ${(html.length/1e6).toFixed(1)} MB, Adam embedded`);
}
console.log('well-prototype QA: PASS');
