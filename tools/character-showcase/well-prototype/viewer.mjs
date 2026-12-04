import {
  Scene,Color,HemisphereLight,DirectionalLight,WebGLRenderer,SRGBColorSpace,
  Mesh,BoxGeometry,MeshLambertMaterial,MeshBasicMaterial,RingGeometry,DoubleSide,
  PerspectiveCamera,Group,Vector2,Vector3,Plane,Raycaster,AnimationMixer,LoopRepeat,
} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createApprovedWell} from '../../male-rig-trial/well-source.mjs';
import {WELL,plan,slide,EXTENT} from '../../male-stealth-crouch/navigation.mjs';
import {groundOffsets} from './ground.mjs';

const view=document.querySelector('#view'),status=document.querySelector('#status');
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const approach=(x,target,step)=>x<target?Math.min(target,x+step):Math.max(target,x-step);
const angleDelta=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
const START={x:1,z:.15,yaw:0};
// Walk and run speeds (m/s) are the same nominal values as the earlier well
// trial. Clip playback rate is scaled from them, so feet may need visual tuning.
const WALK_SPEED=1.44,RUN_SPEED=4.37,INSPECT_TIME=2.2,WELL_STANDOFF=1.58;
const CHARACTERS={adam:'Адам'};

function skinnedMeshes(root){const out=[];root.traverse(o=>{if(o.isSkinnedMesh)out.push(o)});return out}

// Adam drives his own skeleton: his mixer is rooted at the loaded model.
function prepareCharacter(name,gltf) {
  const model=gltf.scene;
  model.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=false;o.frustumCulled=false}});
  const mixer=new AnimationMixer(model);
  const byName=Object.fromEntries(gltf.animations.map(c=>[c.name,c]));
  for(const required of ['Idle','Walk','Run'])if(!byName[required])throw Error(`Нет клипа ${required} у ${CHARACTERS[name]}`);
  const actions={};
  for(const key of ['Idle','Walk','Run']){
    const action=mixer.clipAction(byName[key]);action.setLoop(LoopRepeat,Infinity);action.play();action.setEffectiveWeight(0);actions[key]=action;
  }
  actions.Idle.setEffectiveWeight(1);
  // Lowest sole point of each clip is placed on the floor (see ground.mjs).
  const offsets=groundOffsets(model,skinnedMeshes(model),gltf.animations);
  mixer.update(0);
  return {name,model,mixer,actions,offsets};
}

async function start(){
  const scene=new Scene();scene.background=new Color(0x667566);
  scene.add(new HemisphereLight(0xf8efe8,0x3b4452,1.08));
  const key=new DirectionalLight(0xfff5ec,1.55);key.position.set(-2.6,4.2,4.8);key.castShadow=true;
  key.shadow.mapSize.set(1024,1024);key.shadow.bias=-.0004;key.shadow.normalBias=.02;
  Object.assign(key.shadow.camera,{left:-9,right:9,top:9,bottom:-9,near:.1,far:30});
  const fill=new DirectionalLight(0xc8dcf5,.72);fill.position.set(3.2,2.5,-2);
  const eye=new DirectionalLight(0xffffff,.38);eye.position.set(.2,1.9,5.2);
  scene.add(key,key.target,fill,eye);
  const renderer=new WebGLRenderer({antialias:true,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.75));renderer.outputColorSpace=SRGBColorSpace;
  renderer.shadowMap.enabled=true;view.appendChild(renderer.domElement);
  renderer.domElement.setAttribute('aria-label','Трёхмерная сцена: нажмите на землю для движения или на колодец для осмотра');
  const floor=new Mesh(new BoxGeometry(80,.04,80),new MeshLambertMaterial({color:0x506b56}));
  floor.position.y=-.022;floor.name='neutral-ground';floor.receiveShadow=true;scene.add(floor);
  const wellProp=createApprovedWell();wellProp.group.position.set(-.7,0,0);scene.add(wellProp.group);
  const marker=new Mesh(new RingGeometry(.105,.155,40),new MeshBasicMaterial({color:0xf5d58d,transparent:true,opacity:.9,side:DoubleSide,depthWrite:false}));
  marker.rotation.x=-Math.PI/2;marker.position.y=.005;marker.visible=false;scene.add(marker);

  const loader=new GLTFLoader();
  const adamGltf=await loader.loadAsync(MODEL_URIS.adam);
    const player=new Group();player.name='controlled-character';player.position.set(START.x,0,START.z);player.rotation.y=START.yaw;scene.add(player);
  const characters={adam:prepareCharacter('adam',adamGltf)};
  player.add(characters.adam.model);
  let active=characters.adam;

  const camera=new PerspectiveCamera(35,1,.03,100);
  const state={pace:'walk',speed:0,actualSpeed:0,turning:0,target:null,waypoints:[],detour:false,
    forcedRun:false,interaction:'none',inspectTime:null,yaw:25*Math.PI/180,currentlyRunning:false,
    moveAmount:0,runAmount:0};
  const keys=new Set(),motionKeys=new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight']);
  const lastDirection={x:0,z:1},mouse=new Vector2(),ray=new Raycaster(),ground=new Plane(new Vector3(0,1,0),0),hit=new Vector3();
  let lastFrame=null,gesture=null;const pointers=new Set();
  function cameraTarget(){return new Vector3(player.position.x-.88,.65,player.position.z-.05)}
  function follow(){
    const target=cameraTarget(),aspect=Math.max(.05,camera.aspect),fit=4.75/(2*Math.tan(camera.fov*Math.PI/360)*aspect);
    const distance=Math.max(10.6,fit),elevation=52*Math.PI/180,horizontal=distance*Math.cos(elevation);
    camera.position.set(target.x+horizontal*Math.sin(state.yaw),target.y+distance*Math.sin(elevation),target.z+horizontal*Math.cos(state.yaw));
    camera.lookAt(target);camera.updateMatrixWorld();
    key.position.set(player.position.x-2.6,4.2,player.position.z+4.8);key.target.position.set(player.position.x,0,player.position.z);
  }
  function resize(){const width=Math.max(1,view.clientWidth),height=Math.max(1,view.clientHeight);renderer.setSize(width,height,false);camera.aspect=width/height;camera.updateProjectionMatrix();follow()}
  new ResizeObserver(resize).observe(view);window.addEventListener('resize',resize);resize();
  function syncButtons(){
    const pace=document.querySelector('#pace');
    pace.innerHTML=state.pace==='run'?'Бег <span class="key">⇧</span>':'Ходьба <span class="key">⇧</span>';
    pace.classList.toggle('active',state.pace==='run');pace.setAttribute('aria-pressed',String(state.pace==='run'));
  }
  function updateStatus(){
    const who=CHARACTERS[active.name];
    let text;
    if(state.interaction==='approach')text='Идёт к колодцу';
    else if(state.interaction==='face')text='Поворачивается к колодцу';
    else if(state.interaction==='inspect')text='Осматривает колодец';
    else if(state.actualSpeed>.05)text=(state.currentlyRunning?'Бежит':'Идёт')+' · '+who;
    else if(state.turning>.1)text='Поворачивается · '+who;
    else text='Стоит · '+who;
    if(status.textContent!==text)status.textContent=text;
  }
  function clearTarget(){state.target=null;state.waypoints=[];state.detour=false;state.forcedRun=false;marker.visible=false}
  function cancelInteraction(){state.interaction='none';state.inspectTime=null}
  function stop(){keys.clear();clearTarget();cancelInteraction();state.speed=0;state.actualSpeed=0;state.turning=0;updateStatus()}
  function reset(){
    stop();state.pace='walk';player.position.set(START.x,0,START.z);player.rotation.y=START.yaw;
    state.yaw=25*Math.PI/180;syncButtons();follow();updateStatus();
  }
  function moveTo(x,z,forceRun=false){
    if(!Number.isFinite(x)||!Number.isFinite(z))return;
    cancelInteraction();
    const result=plan({x:player.position.x,z:player.position.z},{x,z});
    state.target=result.target;state.waypoints=result.waypoints;state.detour=result.detour;state.forcedRun=!!forceRun;
    marker.position.set(result.target.x,.005,result.target.z);marker.visible=true;
  }
  function inspect(){
    keys.clear();clearTarget();cancelInteraction();
    const dx=player.position.x-WELL.x,dz=player.position.z-WELL.z,d=Math.hypot(dx,dz);
    const x=WELL.x+(d>.01?dx/d:1)*WELL_STANDOFF,z=WELL.z+(d>.01?dz/d:0)*WELL_STANDOFF;
    moveTo(x,z,false);state.interaction='approach';updateStatus();
  }
  function keyboardDirection(){
    const x=Number(keys.has('KeyD')||keys.has('ArrowRight'))-Number(keys.has('KeyA')||keys.has('ArrowLeft'));
    const y=Number(keys.has('KeyW')||keys.has('ArrowUp'))-Number(keys.has('KeyS')||keys.has('ArrowDown'));
    const length=Math.hypot(x,y);if(!length)return null;
    const sx=Math.sin(state.yaw),cx=Math.cos(state.yaw);
    return {x:(x*cx-y*sx)/length,z:(-x*sx-y*cx)/length};
  }
  function updateLocomotion(dt,speed,running){
    const m=speed>.05?1:0,r=running&&speed>.05?1:0;
    state.moveAmount=approach(state.moveAmount,m,dt*4);
    state.runAmount=approach(state.runAmount,r,dt*3);
    const a=active.actions,walkRate=clamp(speed/WALK_SPEED,.3,1.6),runRate=clamp(speed/RUN_SPEED,.3,1.6);
    a.Idle.setEffectiveWeight(1-state.moveAmount);
    a.Walk.setEffectiveWeight(state.moveAmount*(1-state.runAmount));
    a.Run.setEffectiveWeight(state.moveAmount*state.runAmount);
    a.Walk.setEffectiveTimeScale(walkRate);a.Run.setEffectiveTimeScale(runRate);
    active.mixer.update(dt);
    const o=active.offsets;
    const M=state.moveAmount,R=state.runAmount;
    active.model.position.y=(1-M)*o.Idle+M*(1-R)*o.Walk+M*R*o.Run;
  }
  function step(seconds){
    const dt=clamp(seconds,0,.05);if(!dt)return;
    let direction=keyboardDirection(),remaining=Infinity,isFinal=false;
    if(direction){if(state.target)clearTarget();if(state.interaction!=='none')cancelInteraction()}
    else if(state.interaction!=='face'&&state.interaction!=='inspect'){
      while(state.waypoints.length){
        const next=state.waypoints[0],dx=next.x-player.position.x,dz=next.z-player.position.z,d=Math.hypot(dx,dz);
        const tolerance=state.waypoints.length===1?.012:.045;
        if(d<tolerance){state.waypoints.shift();continue}
        direction={x:dx/d,z:dz/d};remaining=d;isFinal=state.waypoints.length===1;break;
      }
      if(!state.waypoints.length&&state.target){
        const isInteraction=state.interaction==='approach';clearTarget();state.speed=0;
        if(isInteraction)state.interaction='face';
      }
    }
    const running=keys.has('ShiftLeft')||keys.has('ShiftRight')||state.pace==='run'||state.forcedRun;
    state.currentlyRunning=running;
    const commanded=Boolean(direction);
    let alignment=1;state.actualSpeed=0;state.turning=0;
    if(direction){
      lastDirection.x=direction.x;lastDirection.z=direction.z;
      const targetYaw=Math.atan2(direction.x,direction.z),diff=angleDelta(player.rotation.y,targetYaw);
      player.rotation.y+=clamp(diff,-7*dt,7*dt);
      const left=angleDelta(player.rotation.y,targetYaw);
      // Turn before accelerating, rather than building up hidden speed while facing away.
      alignment=clamp((Math.cos(left)-.96)/.04,0,1);
      state.turning=clamp(Math.abs(left)/(Math.PI/2),0,1)*(1-alignment);
    }else if(state.speed>1e-4&&state.interaction==='none')direction=lastDirection;
    let wanted=commanded?(running?RUN_SPEED:WALK_SPEED)*alignment:0;
    let brakingLimit=Infinity;
    if(commanded&&isFinal){brakingLimit=Math.sqrt(2*4.5*Math.max(0,remaining));wanted=Math.min(wanted,brakingLimit)}
    if(state.interaction==='face'||state.interaction==='inspect')wanted=0;
    state.speed=approach(state.speed,wanted,dt*(commanded?4.5:7));
    state.speed=Math.min(state.speed,brakingLimit);
    if(direction&&state.speed>1e-4&&state.interaction!=='face'&&state.interaction!=='inspect'){
      let amount=state.speed*dt*(commanded?alignment:1);if(Number.isFinite(remaining))amount=Math.min(amount,remaining);
      const p=slide({x:player.position.x,z:player.position.z},{x:direction.x*amount,z:direction.z*amount});
      const moved=Math.hypot(p.x-player.position.x,p.z-player.position.z);player.position.x=p.x;player.position.z=p.z;state.actualSpeed=moved/dt;
    }
    if(state.interaction==='face'){
      const yaw=Math.atan2(WELL.x-player.position.x,WELL.z-player.position.z),diff=angleDelta(player.rotation.y,yaw);
      player.rotation.y+=clamp(diff,-5*dt,5*dt);state.turning=clamp(Math.abs(diff)/(Math.PI/2),0,1);
      if(Math.abs(angleDelta(player.rotation.y,yaw))<.03&&state.actualSpeed<.05){
        player.rotation.y=yaw;state.interaction='inspect';state.inspectTime=0;state.turning=0;
      }
    }else if(state.interaction==='inspect'){
      state.inspectTime+=dt;
      if(state.inspectTime>=INSPECT_TIME){state.interaction='none';state.inspectTime=null}
    }
    updateLocomotion(dt,state.actualSpeed,running&&state.actualSpeed>.05);
    follow();updateStatus();
  }
  function advanceElapsed(seconds){
    let remaining=clamp(seconds,0,.25);
    while(remaining>1e-8){const dt=Math.min(.04,remaining);remaining-=dt;step(dt)}
  }
  function rotate(amount){state.yaw+=amount;follow()}
  function draw(){renderer.render(scene,camera)}
  function tick(now){
    requestAnimationFrame(tick);
    if(state.manual){lastFrame=null;return}
    if(lastFrame!==null)advanceElapsed((now-lastFrame)/1000);
    lastFrame=now;draw();
  }
  window.addEventListener('keydown',e=>{
    if(e.target?.matches?.('input,textarea,select,[contenteditable="true"]'))return;
    if(e.code==='Escape'){stop();return}
    if(e.code==='KeyE'){e.preventDefault();if(!e.repeat)inspect();return}
    if(e.code==='KeyQ'){e.preventDefault();if(!e.repeat)rotate(-Math.PI/6);return}
    if(e.code==='ShiftLeft'||e.code==='ShiftRight'){keys.add(e.code);return}
    if(!motionKeys.has(e.code))return;
    e.preventDefault();keys.add(e.code);clearTarget();cancelInteraction();
  });
  window.addEventListener('keyup',e=>keys.delete(e.code));
  window.addEventListener('blur',()=>{keys.clear();lastFrame=null});
  document.addEventListener('visibilitychange',()=>{lastFrame=null;if(document.hidden)keys.clear()});
  renderer.domElement.addEventListener('contextmenu',e=>e.preventDefault());
  renderer.domElement.addEventListener('pointerdown',e=>{
    if(e.button!==0&&e.button!==2)return;e.preventDefault();pointers.add(e.pointerId);
    if(pointers.size!==1){gesture=null;return}
    gesture={id:e.pointerId,x:e.clientX,y:e.clientY,lastX:e.clientX,max:0,button:e.button,shift:e.shiftKey};
    renderer.domElement.setPointerCapture(e.pointerId);
  });
  renderer.domElement.addEventListener('pointermove',e=>{
    if(!gesture||gesture.id!==e.pointerId)return;
    const total=Math.hypot(e.clientX-gesture.x,e.clientY-gesture.y);gesture.max=Math.max(gesture.max,total);
    if(gesture.max>=8||gesture.button===2){rotate(-(e.clientX-gesture.lastX)*.007)}gesture.lastX=e.clientX;
  });
  renderer.domElement.addEventListener('pointercancel',e=>{pointers.delete(e.pointerId);gesture=null});
  renderer.domElement.addEventListener('lostpointercapture',e=>{pointers.delete(e.pointerId);if(gesture?.id===e.pointerId)gesture=null});
  renderer.domElement.addEventListener('pointerup',e=>{
    const click=gesture&&gesture.id===e.pointerId&&gesture.button===0&&gesture.max<8&&pointers.size===1;
    const shifted=gesture?.shift||e.shiftKey;gesture=null;pointers.delete(e.pointerId);
    if(!click)return;
    const r=renderer.domElement.getBoundingClientRect();if(!r.width||!r.height)return;
    mouse.set((e.clientX-r.left)/r.width*2-1,1-(e.clientY-r.top)/r.height*2);ray.setFromCamera(mouse,camera);
    if(ray.intersectObject(wellProp.group,true).length){inspect();return}
    if(ray.ray.intersectPlane(ground,hit))moveTo(hit.x,hit.z,shifted);
  });
  document.querySelector('#pace').addEventListener('click',()=>{state.pace=state.pace==='walk'?'run':'walk';syncButtons()});
  document.querySelector('#interact').addEventListener('click',inspect);
  document.querySelector('#reset').addEventListener('click',reset);
  document.querySelectorAll('[data-camera]').forEach(button=>button.addEventListener('click',()=>rotate(Number(button.dataset.camera)*Math.PI/6)));
  renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();const box=document.querySelector('#error');box.hidden=false;box.textContent='Графический контекст был потерян. Обновите страницу, чтобы открыть сцену снова.'});
  syncButtons();updateStatus();requestAnimationFrame(tick);
  window.demo={scene,renderer,camera,well:wellProp.group,floor,marker,player,state,keys,characters,obstacle:WELL,extent:EXTENT,
    get active(){return active},moveTo,inspect,stop,reset,rotate,step,advanceElapsed,draw,follow,
    setManual(on){state.manual=!!on;lastFrame=null},
  };
  window.ready=true;
}

start().catch(error=>{const box=document.querySelector('#error');box.hidden=false;box.textContent='Не удалось открыть сцену. Нужен современный браузер с поддержкой WebGL. '+(error?.message||error);status.textContent='Сцена не загрузилась';console.error(error)});
