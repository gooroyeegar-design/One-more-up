import * as THREE from 'three';
import './style.css';

const el=id=>document.getElementById(id);
const fmt=n=>'🪙 '+Math.floor(n).toLocaleString('en-US');
const SAVE_KEY='omu-warehouse-v2';
const defaults={cash:0,levels:{capacity:1,speed:1,machine:1},totalDelivered:0};
let save={...defaults,levels:{...defaults.levels}};
try{const old=JSON.parse(localStorage.getItem(SAVE_KEY)||'null');if(old&&typeof old==='object')save={...defaults,...old,levels:{...defaults.levels,...old.levels}};}catch{}
const costs={capacity:70,speed:90,machine:120};
const titles={capacity:'Bigger carry stack',speed:'Faster movement',machine:'Faster box machine'};
const descriptions={capacity:'Carry more boxes on each trip.',speed:'Move around the warehouse faster.',machine:'The machine produces boxes more quickly.'};
let running=false, cash=save.cash, carried=0, totalDelivered=save.totalDelivered, boxQueue=[], spawnInterval=2800, deliveryLock=false, pickupAccumulator=0;
let toastTimer=0, lastFrame=0, lastSave=0, lastMission=0;
const sceneHost=el('scene');
const scene=new THREE.Scene();scene.background=new THREE.Color(0xc4e6e2);scene.fog=new THREE.Fog(0xc4e6e2,30,58);
const camera=new THREE.OrthographicCamera(-12,12,12,-12,.1,100);camera.position.set(0,33,0.001);camera.up.set(0,0,-1);camera.lookAt(0,0,0);
const renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.5));renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.15;sceneHost.appendChild(renderer.domElement);
scene.add(new THREE.HemisphereLight(0xe9f6f3,0x63736e,2.0));
const sun=new THREE.DirectionalLight(0xffe5c4,2.7);sun.position.set(-7,13,8);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);sun.shadow.camera.left=-18;sun.shadow.camera.right=18;sun.shadow.camera.top=18;sun.shadow.camera.bottom=-18;scene.add(sun);
const mat=(color,roughness=.75,metalness=0)=>new THREE.MeshStandardMaterial({color,roughness,metalness});
const materials={floor:mat(0xf1e6d7),wall:mat(0xfff2dc),dark:mat(0x788b91),steel:mat(0xa9c5c0,.45,.2),orange:mat(0xf3a078),green:mat(0x8bcfa8),blue:mat(0x8ab8df),box:mat(0xd69a68),tape:mat(0xffd778)};
function addBox(parent,w,h,d,material,x,y,z,cast=true){const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);m.position.set(x,y,z);m.castShadow=cast;m.receiveShadow=true;parent.add(m);return m;}
function makeLabel(text,color='#ffffff'){const canvas=document.createElement('canvas');canvas.width=512;canvas.height=128;const c=canvas.getContext('2d');c.fillStyle='rgba(20,35,43,.88)';c.roundRect(4,4,504,120,24);c.fill();c.font='bold 42px system-ui';c.textAlign='center';c.textBaseline='middle';c.fillStyle=color;c.fillText(text,256,66);const tex=new THREE.CanvasTexture(canvas);const mesh=new THREE.Mesh(new THREE.PlaneGeometry(2.2,.55),new THREE.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false}));return mesh;}
const floor=addBox(scene,24,.25,20,materials.floor,0,-.2,0,false);floor.receiveShadow=true;
for(let x=-11;x<=11;x+=1){const line=addBox(scene,.025,.012,19,mat(0xc3bda9),x,-.065,0,false);}
for(let z=-9;z<=9;z+=1){addBox(scene,23,.012,.025,mat(0xc3bda9),0,-.064,z,false);}
function makeWall(x,z,w,d,h=2.5){addBox(scene,w,h,d,materials.wall,x,h/2-.1,z,false);}
// warehouse perimeter with a broad open front
makeWall(0,-9.5,24,.35,3);makeWall(-11.8,0,.35,19,3);makeWall(11.8,0,.35,19,3);
for(let x=-10;x<=10;x+=5){addBox(scene,.2,3,.2,materials.dark,x,1.35,-9.25,false);addBox(scene,.2,3,.2,materials.dark,x,1.35,9.25,false);}
const machine=new THREE.Group();machine.position.set(-7,0,-3);scene.add(machine);
addBox(machine,2.5,1.35,2.2,mat(0x91b9ba),0,.68,0);addBox(machine,2.15,.18,1.85,mat(0xffd5ae),0,1.4,0);addBox(machine,1.5,.75,1.15,mat(0xf6a68b),0,1.83,-.05);addBox(machine,1.15,.12,1.3,mat(0x829fa2),0,2.27,0);
const machineRollers=[];for(let i=0;i<3;i++){const roller=new THREE.Mesh(new THREE.CylinderGeometry(.11,.11,1.7,16),materials.steel);roller.rotation.z=Math.PI/2;roller.position.set(.35,1.1,1.22+i*.25);machine.add(roller);machineRollers.push(roller);}
const belt=addBox(machine,2.0,.12,.65,materials.dark,0,.9,1.05);const machineLabel=makeLabel('BOX MAKER','#ffbd7b');machineLabel.rotation.x=-Math.PI/2;machineLabel.position.set(0,2.65,0);machine.add(machineLabel);
const buyer=new THREE.Group();buyer.position.set(7,0,-2);scene.add(buyer);
addBox(buyer,3.2,1.1,2.1,mat(0x9bd6b2),0,.55,0);addBox(buyer,3.3,.12,2.2,mat(0x7caaa0),0,1.15,0);addBox(buyer,2.7,.8,.14,mat(0xf4b0a0),0,1.58,-.9);const buyerLabel=makeLabel('BUYER DROP-OFF','#a6f0bd');buyerLabel.rotation.x=-Math.PI/2;buyerLabel.position.set(0,2.35,0);buyer.add(buyerLabel);
const stackZone=new THREE.Mesh(new THREE.CircleGeometry(1.3,40),new THREE.MeshBasicMaterial({color:0xf6a15c,transparent:true,opacity:.17,side:THREE.DoubleSide}));stackZone.rotation.x=-Math.PI/2;stackZone.position.set(0,.005,0);scene.add(stackZone);

// Soft, toy-like warehouse dressing: pastel stations, windows, plants and warm lamps.
const windowMat=new THREE.MeshStandardMaterial({color:0xbce5e6,roughness:.25,metalness:.05,emissive:0x3c7b80,emissiveIntensity:.12});
for(const x of [-7,-2,3,8]){addBox(scene,2.2,1.35,.08,windowMat,x,1.85,-9.27,false);addBox(scene,2.35,.12,.12,mat(0xffd8a8),x,1.85,-9.2,false);addBox(scene,.1,1.45,.12,mat(0xffd8a8),x,1.85,-9.2,false);}
function addPlant(x,z){const pot=new THREE.Mesh(new THREE.CylinderGeometry(.22,.28,.38,16),mat(0xf1a88e));pot.position.set(x,.19,z);scene.add(pot);for(let i=0;i<5;i++){const leaf=new THREE.Mesh(new THREE.SphereGeometry(.18,12,10),mat(i%2?0x8bc99c:0x69ae89));leaf.scale.set(.65,1.6,.65);leaf.position.set(x+Math.cos(i*1.25)*.18,.55+Math.sin(i*1.25)*.08,z+Math.sin(i*1.25)*.18);leaf.rotation.z=Math.cos(i*1.25)*.5;scene.add(leaf);}}
addPlant(-10,7.5);addPlant(10,7.5);addPlant(-10,-6.5);addPlant(10,-6.5);
for(const x of [-4,0,4]){const lamp=new THREE.Mesh(new THREE.SphereGeometry(.22,16,12),new THREE.MeshStandardMaterial({color:0xffedbf,emissive:0xffd88b,emissiveIntensity:.8}));lamp.position.set(x,2.65,-6.5);scene.add(lamp);}

function makeRack(x,z){const g=new THREE.Group();g.position.set(x,0,z);scene.add(g);for(const xx of [-.8,.8]){addBox(g,.12,2.4,.12,materials.orange,xx,1.2,0);addBox(g,.12,2.4,.12,materials.orange,xx,1.2,-1.5);}for(const y of [.55,1.3,2.05]){addBox(g,1.8,.12,1.65,materials.steel,0,y,-.75);for(let i=0;i<3;i++)addBox(g,.42,.38,.42,i===1?materials.blue:materials.box,-.55+i*.55,y+.25,-.75);}return g;}
makeRack(-9,5);makeRack(9,5);
const player=new THREE.Group();scene.add(player);player.position.set(-2,0,5);
const body=new THREE.Group();player.add(body);
const skin=mat(0xf0bd91),shirt=mat(0xf28f75),pants=mat(0x5d7894),shoe=mat(0xf6f0df),hairMat=mat(0x704a39),capMat=mat(0xffd36e);
function capsule(parent,radius,length,material,x,y,z){const mesh=new THREE.Mesh(new THREE.CapsuleGeometry(radius,length,5,10),material);mesh.position.set(x,y,z);mesh.castShadow=true;parent.add(mesh);return mesh;}
const torso=capsule(body,.31,.42,shirt,0,1.12,0);torso.scale.set(1,.95,.72);
const head=new THREE.Mesh(new THREE.SphereGeometry(.29,28,22),skin);head.position.set(0,1.73,0);head.castShadow=true;body.add(head);const eyeMat=mat(0x3a4242,.35);for(const ex of [-.095,.095]){const eye=new THREE.Mesh(new THREE.SphereGeometry(.027,12,10),eyeMat);eye.position.set(ex,1.76,.263);body.add(eye);}const nose=new THREE.Mesh(new THREE.SphereGeometry(.035,12,10),skin);nose.position.set(0,1.69,.282);body.add(nose);
const hair=new THREE.Mesh(new THREE.SphereGeometry(.3,24,14,0,Math.PI*2,0,Math.PI*.55),hairMat);hair.position.y=1.85;body.add(hair);
const cap=new THREE.Mesh(new THREE.SphereGeometry(.31,24,12,0,Math.PI*2,0,Math.PI*.32),capMat);cap.position.set(0,1.91,0);body.add(cap);
const legs=[];for(const x of [-.17,.17]){const upper=capsule(body,.105,.27,pants,x,.62,0);const lower=capsule(body,.095,.2,pants,x,.31,0);const foot=capsule(body,.105,.16,shoe,x,.12,.08);legs.push({leg:upper,lower,foot});}
const arms=[];for(const x of [-.39,.39]){const arm=capsule(body,.105,.36,shirt,x,1.16,0);const hand=new THREE.Mesh(new THREE.SphereGeometry(.105,14,12),skin);hand.position.set(x, .9,.02);body.add(hand);arms.push(arm);}
const carriedGroup=new THREE.Group();player.add(carriedGroup);
const prompt=makeLabel('');prompt.scale.set(.01,.01,.01);scene.add(prompt);
function createBox(x,y,z){const g=new THREE.Group();addBox(g,.48,.42,.45,materials.box,0,.21,0);addBox(g,.07,.425,.46,materials.tape,0,.21,0);addBox(g,.48,.03,.03,materials.tape,0,.43,0);g.position.set(x,y,z);scene.add(g);return g;}
function layoutBoxPile(){boxQueue.forEach((b,i)=>{const col=i%4,row=Math.floor(i/4)%3,layer=Math.floor(i/12);b.position.set(-5.8+col*.48,.12+layer*.43,-1.1+row*.48);b.rotation.y=(i%3)*.025;});}
function addQueueBox(box){if(boxQueue.length>=30){scene.remove(box);return;}scene.add(box);boxQueue.push(box);layoutBoxPile();}

// A warehouse operator visibly moves every produced carton from the machine to stock.
const worker=new THREE.Group();scene.add(worker);worker.position.set(-5.35,0,-1.75);
const workerBody=new THREE.Group();worker.add(workerBody);
capsule(workerBody,.24,.32,mat(0x83b7c5),0,1.05,0);
const workerHead=new THREE.Mesh(new THREE.SphereGeometry(.2,22,18),mat(0xf2c29b));workerHead.position.set(0,1.53,0);workerBody.add(workerHead);
const workerHat=new THREE.Mesh(new THREE.SphereGeometry(.22,20,10,0,Math.PI*2,0,Math.PI*.45),mat(0xffd36e));workerHat.position.y=1.65;workerBody.add(workerHat);
const workerLegs=[capsule(workerBody,.075,.22,pants,-.11,.42,0),capsule(workerBody,.075,.22,pants,.11,.42,0)];
const workerArms=[capsule(workerBody,.07,.28,mat(0x83b7c5),-.29,1.06,0),capsule(workerBody,.07,.28,mat(0x83b7c5),.29,1.06,0)];
let workerState='toMachine',workerBox=null,workerTimer=0,workerPhase=0;
const machinePickup=new THREE.Vector3(-5.45,0,-1.75);
const stockDrop=new THREE.Vector3(-5.05,0,-.45);
function startWorkerDelivery(){if(workerBox||boxQueue.length>=30)return;workerBox=createBox(0,0,0);workerBox.scale.set(.8,.8,.8);workerBox.position.set(0,1.2,.35);worker.add(workerBox);workerState='toStock';}
function updateWorker(dt,now){workerTimer+=dt;if(workerState==='toMachine'){const dir=new THREE.Vector3().subVectors(machinePickup,worker.position);const d=dir.length();if(d>.12){dir.normalize();worker.position.addScaledVector(dir,dt*4.4);workerBody.rotation.y=Math.atan2(dir.x,dir.z);const step=Math.sin(now*.014)*.35;workerLegs[0].rotation.x=step;workerLegs[1].rotation.x=-step;}else if(workerTimer>spawnInterval/1000){workerTimer=0;startWorkerDelivery();}}else if(workerState==='toStock'){const dir=new THREE.Vector3().subVectors(stockDrop,worker.position);const d=dir.length();if(d>.12){dir.normalize();worker.position.addScaledVector(dir,dt*4.4);workerBody.rotation.y=Math.atan2(dir.x,dir.z);const step=Math.sin(now*.014)*.35;workerLegs[0].rotation.x=step;workerLegs[1].rotation.x=-step;workerArms[0].rotation.x=-.65;workerArms[1].rotation.x=-.65;}else{if(workerBox){worker.remove(workerBox);addQueueBox(workerBox);workerBox=null;}workerState='toMachine';workerTimer=0;}}}

function capacity(){return 15+(save.levels.capacity-1)*5;}
function refreshStack(){carriedGroup.clear();const count=Math.min(carried,capacity());for(let i=0;i<count;i++){const b=createBox(0,0,0);b.scale.set(.58,.58,.58);b.position.set(((i%3)-1)*.27,1.85+Math.floor(i/15)*.27,Math.floor((i%15)/3)*.27-.54);b.rotation.y=(i%2)*.04;carriedGroup.add(b);}}
function playCoinSound(){try{const C=window.AudioContext||window.webkitAudioContext;if(!C)return;const ctx=playCoinSound.ctx||(playCoinSound.ctx=new C());if(ctx.state==='suspended')ctx.resume();const t=ctx.currentTime;[0,0.11,0.22].forEach((delay,i)=>{const o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime([880,1175,1568][i],t+delay);g.gain.setValueAtTime(.0001,t+delay);g.gain.exponentialRampToValueAtTime(.12,t+delay+.012);g.gain.exponentialRampToValueAtTime(.0001,t+delay+.18);o.connect(g);g.connect(ctx.destination);o.start(t+delay);o.stop(t+delay+.19);});}catch{}}
function saveGame(){save.cash=cash;save.totalDelivered=totalDelivered;try{localStorage.setItem(SAVE_KEY,JSON.stringify(save));}catch{}}

// Walk-over pickup and buyer-zone delivery: no action button or popup.
function updateAutomaticWork(){
 if(!running)return;
 let changed=false;
 if(carried<capacity()){
  for(let i=boxQueue.length-1;i>=0;i--){
   const b=boxQueue[i];
   if(distance(player.position,b.position)<.88){
    boxQueue.splice(i,1);scene.remove(b);carried++;changed=true;
    if(carried>=capacity())break;
   }
  }
 }
 if(changed)refreshStack();
 const atBuyer=distance(player.position,buyer.position)<3.15;
 if(atBuyer&&!deliveryLock&&carried>0){
  const earned=carried*18;cash+=earned;totalDelivered+=carried;carried=0;refreshStack();deliveryLock=true;
  playCoinSound();renderHud();renderUpgrades();saveGame();
 }
 if(!atBuyer)deliveryLock=false;
}

function renderHud(){el('cash').textContent=fmt(cash);const lv=1+Math.floor(totalDelivered/100);const level=el('level');if(level)level.textContent='LEVEL '+lv;const homeLevel=el('home-level');if(homeLevel)homeLevel.textContent='LEVEL '+lv;}
function renderUpgrades(){const list=el('upgrade-list');list.innerHTML=Object.keys(titles).map(key=>{const level=save.levels[key],cost=Math.floor(costs[key]*Math.pow(1.65,level-1));const icon={capacity:'▦',speed:'➜',machine:'▤'}[key];const detail={capacity:'Carry '+(15+(level-1)*5)+' boxes · next level '+(15+level*5),speed:'Movement speed level '+level,machine:'Box production level '+level}[key];return '<div class="upgrade-row"><div class="upgrade-icon">'+icon+'</div><div class="upgrade-copy"><b>'+titles[key]+' · LV '+level+'</b><small>'+detail+'</small></div><button class="buy" data-upgrade="'+key+'" '+(cash<cost?'disabled':'')+'>'+fmt(cost)+'</button></div>';}).join('');}
function distance(a,b){return Math.hypot(a.x-b.x,a.z-b.z);}
function interact(){}
el('interact')?.remove();
el('start-button').addEventListener('click',()=>{running=true;el('start-screen').classList.add('hidden');try{const C=window.AudioContext||window.webkitAudioContext;if(C){const ctx=playCoinSound.ctx||(playCoinSound.ctx=new C());ctx.resume();}}catch{}});
el('shop-toggle').addEventListener('click',()=>el('upgrade-drawer').classList.add('open'));
el('close-shop').addEventListener('click',()=>el('upgrade-drawer').classList.remove('open'));
el('upgrade-list').addEventListener('click',e=>{const b=e.target.closest('[data-upgrade]');if(!b)return;const key=b.dataset.upgrade,level=save.levels[key],cost=Math.floor(costs[key]*Math.pow(1.65,level-1));if(cash<cost)return;cash-=cost;save.levels[key]++;if(key==='capacity')refreshStack();if(key==='machine')spawnInterval=Math.max(650,2800-(save.levels.machine-1)*250);renderHud();renderUpgrades();saveGame();});
let joy={x:0,y:0,active:false,pointer:null};const joyEl=el('joystick'),stick=el('stick');
function setJoy(e){const r=joyEl.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2,dx=e.clientX-cx,dy=e.clientY-cy,max=36,len=Math.hypot(dx,dy)||1,k=Math.min(1,max/len);joy.x=dx/len*k;joy.y=dy/len*k;stick.style.transform='translate('+joy.x*36+'px,'+joy.y*36+'px)';}
joyEl.addEventListener('pointerdown',e=>{e.preventDefault();joy.active=true;joy.pointer=e.pointerId;joyEl.setPointerCapture(e.pointerId);setJoy(e);});
joyEl.addEventListener('pointermove',e=>{if(joy.active&&e.pointerId===joy.pointer)setJoy(e);});
function endJoy(e){if(e.pointerId!==joy.pointer)return;joy.active=false;joy.pointer=null;joy.x=0;joy.y=0;stick.style.transform='translate(0,0)';}
joyEl.addEventListener('pointerup',endJoy);joyEl.addEventListener('pointercancel',endJoy);
const keys={};window.addEventListener('keydown',e=>{keys[e.key.toLowerCase()]=true;if(e.key===' '||e.key==='Enter')interact();});window.addEventListener('keyup',e=>keys[e.key.toLowerCase()]=false);
function resize(){const w=sceneHost.clientWidth,h=sceneHost.clientHeight,aspect=w/Math.max(1,h),viewHeight=20.5;camera.top=viewHeight/2;camera.bottom=-viewHeight/2;camera.left=-viewHeight*aspect/2;camera.right=viewHeight*aspect/2;camera.updateProjectionMatrix();renderer.setSize(w,h);}
window.addEventListener('resize',resize);resize();
const clock=new THREE.Clock();const moveVelocity=new THREE.Vector3();
function animate(now){requestAnimationFrame(animate);const dt=Math.min(clock.getDelta(),.04);if(running){machineRollers.forEach(r=>r.rotation.x+=dt*5.5);let ix=joy.x,iz=joy.y;if(keys.a||keys.arrowleft)ix-=1;if(keys.d||keys.arrowright)ix+=1;if(keys.w||keys.arrowup)iz-=1;if(keys.s||keys.arrowdown)iz+=1;const len=Math.hypot(ix,iz);if(len>1){ix/=len;iz/=len;}const speed=6.4+(save.levels.speed-1)*.8;moveVelocity.x=THREE.MathUtils.damp(moveVelocity.x,ix*speed,13,dt);moveVelocity.z=THREE.MathUtils.damp(moveVelocity.z,iz*speed,13,dt);player.position.x+=moveVelocity.x*dt;player.position.z+=moveVelocity.z*dt;player.position.x=THREE.MathUtils.clamp(player.position.x,-10.5,10.5);player.position.z=THREE.MathUtils.clamp(player.position.z,-8.2,8.2);if(Math.hypot(moveVelocity.x,moveVelocity.z)>.25){body.rotation.y=Math.atan2(moveVelocity.x,moveVelocity.z);const walk=Math.sin(now*.012)*.22;legs[0].leg.rotation.x=walk;legs[1].leg.rotation.x=-walk;legs[0].lower.rotation.x=-Math.max(0,walk)*.6;legs[1].lower.rotation.x=-Math.max(0,-walk)*.6;arms[0].rotation.x=-walk*.65;arms[1].rotation.x=walk*.65;}else{legs.forEach(v=>{v.leg.rotation.x=THREE.MathUtils.damp(v.leg.rotation.x,0,9,dt);v.lower.rotation.x=THREE.MathUtils.damp(v.lower.rotation.x,0,9,dt);});}updateWorker(dt,now);pickupAccumulator+=dt;if(pickupAccumulator>.08){pickupAccumulator=0;updateAutomaticWork();}if(now-lastSave>5000){lastSave=now;saveGame();}if(now-lastMission>180) {lastMission=now;updateMission();}}renderer.render(scene,camera);}
requestAnimationFrame(animate);
renderHud();renderUpgrades();saveGame();
window.addEventListener('pagehide',saveGame);
