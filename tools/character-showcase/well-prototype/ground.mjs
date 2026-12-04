// Per-clip vertical offsets so that each clip's lowest sole point touches the
// floor. A constant offset per clip keeps the authored pelvis bob. Measurement
// covers every skinned mesh sharing the skeleton, so shoes are included.
import {AnimationMixer,Vector3} from 'three';

const FOOT=/(foot|ball|toe)/i;

function soleVertices(mesh){
  const p=mesh.geometry.getAttribute('position'),j=mesh.geometry.getAttribute('skinIndex'),w=mesh.geometry.getAttribute('skinWeight');
  const out=[];
  for(let i=0;i<p.count;i++){
    if(p.getY(i)>.06)continue;
    for(let k=0;k<4;k++){
      const weight=w.getComponent(i,k),name=mesh.skeleton.bones[j.getComponent(i,k)]?.name||'';
      if(weight>.15&&FOOT.test(name)){out.push(i);break}
    }
  }
  return out;
}

// `mixerRoot` is what the clips bind to; `meshes` are the skinned meshes of the
// same character. Returns { clipName: offsetMetres } so lowest sole Y becomes 0.
export function groundOffsets(mixerRoot,meshes,clips,samplesPerSecond=30){
  const soles=meshes.filter(m=>m.skeleton).map(m=>({mesh:m,indices:soleVertices(m)})).filter(s=>s.indices.length);
  if(!soles.length)throw Error('Не найдены подошвы модели');
  let top=meshes[0];while(top.parent)top=top.parent;
  const v=new Vector3(),result={};
  for(const clip of clips){
    const mixer=new AnimationMixer(mixerRoot);mixer.clipAction(clip).play();
    const frames=Math.max(2,Math.round(clip.duration*samplesPerSecond)+1);
    let lowest=Infinity;
    for(let f=0;f<frames;f++){
      mixer.setTime(clip.duration*f/(frames-1));mixer.update(0);
      top.updateMatrixWorld(true);
      for(const {mesh,indices} of soles){
        mesh.skeleton.update();
        for(const i of indices){mesh.getVertexPosition(i,v);mesh.localToWorld(v);lowest=Math.min(lowest,v.y)}
      }
    }
    mixer.stopAllAction();
    result[clip.name]=-lowest;
  }
  return result;
}
