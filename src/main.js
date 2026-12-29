import * as THREE from 'three';
import './style.css';

const el=id=>document.getElementById(id);
const fmt=n=>'$'+Math.floor(n).toLocaleString('en-US');
const SAVE_KEY='omu-warehouse-v2';
const defaults={cash:0,levels:{capacity:1,speed:1,machine:1},totalDelivered:0};
let save={...defaults,levels:{...defaults.levels}};
try{const old=JSON.parse(localStorage.getItem(SAVE_KEY)||'null');if(old&&typeof old==='object')save={...defaults,...old,levels:{...defaults.levels,...old.levels}};}catch{}
const costs={capacity:70,speed:90,machine:120};
const titles={capacity:'Bigger carry stack',speed:'Faster movement',machine:'Faster box machine'};
const descriptions={capacity:'Carry more boxes on each trip.',speed:'Move around the warehouse faster.',machine:'The machine produces boxes more quickly.'};
let running=false, cash=save.cash, carried=0, totalDelivered=save.totalDelivered, boxQueue=[], lastSpawn=0, spawnInterval=2800;
let toastTimer=0, lastFrame=0, lastSave=0, lastMission=0;
const sceneHost=el('scene');
const scene=new THREE.Scene();scene.background=new THREE.Color(0x9fc4c7);scene.fog=new THREE.Fog(0x9fc4c7,24,48);
const camera=new THREE.PerspectiveCamera(43,1,.1,100);camera.position.set(7,9,11);
const renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.5));renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.15;sceneHost.appendChild(renderer.domElement);
scene.add(new THREE.HemisphereLight(0xe9f6f3,0x63736e,2.0));
const sun=new THREE.DirectionalLight(0xffe5c4,2.7);sun.position.set(-7,13,8);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);sun.shadow.camera.left=-18;sun.shadow.camera.right=18;sun.shadow.camera.top=18;sun.shadow.camera.bottom=-18;scene.add(sun);
const mat=(color,roughness=.75,metalness=0)=>new THREE.MeshStandardMaterial({color,roughness,metalness});
const materials={floor:mat(0xd7d1bd),wall:mat(0xe6dfcc),dark:mat(0x344650),steel:mat(0x80949a,.35,.55),orange:mat(0xf29a50),green:mat(0x69b98a),blue:mat(0x5b9ec1),box:mat(0xc78e54),tape:mat(0xe7c36f)};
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
addBox(machine,2.5,1.35,2.2,materials.dark,0,.68,0);addBox(machine,2.15,.18,1.85,materials.steel,0,1.4,0);addBox(machine,1.5,.75,1.15,materials.orange,0,1.83,-.05);addBox(machine,1.15,.12,1.3,materials.dark,0,2.27,0);
for(let i=0;i<3;i++){const roller=new THREE.Mesh(new THREE.CylinderGeometry(.11,.11,1.7,16),materials.steel);roller.rotation.z=Math.PI/2;roller.position.set(.35,1.1,1.22+i*.25);machine.add(roller);}
const belt=addBox(machine,2.0,.12,.65,materials.dark,0,.9,1.05);const machineLabel=makeLabel('BOX MAKER','#ffbd7b');machineLabel.position.set(0,2.65,0);machine.add(machineLabel);
const buyer=new THREE.Group();buyer.position.set(7,0,-2);scene.add(buyer);
addBox(buyer,3.2,1.1,2.1,materials.green,0,.55,0);addBox(buyer,3.3,.12,2.2,materials.dark,0,1.15,0);addBox(buyer,2.7,.8,.14,materials.orange,0,1.58,-.9);const buyerLabel=makeLabel('BUYER DROP-OFF','#a6f0bd');buyerLabel.position.set(0,2.35,0);buyer.add(buyerLabel);
const stackZone=new THREE.Mesh(new THREE.CircleGeometry(1.3,40),new THREE.MeshBasicMaterial({color:0xf6a15c,transparent:true,opacity:.17,side:THREE.DoubleSide}));stackZone.rotation.x=-Math.PI/2;stackZone.position.set(0,.005,0);scene.add(stackZone);
function makeRack(x,z){const g=new THREE.Group();g.position.set(x,0,z);scene.add(g);for(const xx of [-.8,.8]){addBox(g,.12,2.4,.12,materials.orange,xx,1.2,0);addBox(g,.12,2.4,.12,materials.orange,xx,1.2,-1.5);}for(const y of [.55,1.3,2.05]){addBox(g,1.8,.12,1.65,materials.steel,0,y,-.75);for(let i=0;i<3;i++)addBox(g,.42,.38,.42,i===1?materials.blue:materials.box,-.55+i*.55,y+.25,-.75);}return g;}
makeRack(-9,5);makeRack(9,5);
const player=new THREE.Group();scene.add(player);player.position.set(-2,0,5);
const body=new THREE.Group();player.add(body);
const skin=mat(0xd79b72),shirt=mat(0x387e86),pants=mat(0x283c54),shoe=mat(0x20252a);
addBox(body,.62,.8,.38,shirt,0,1.15,0);const head=new THREE.Mesh(new THREE.SphereGeometry(.24,20,16),skin);head.position.y=1.72;head.castShadow=true;body.add(head);
const hair=new THREE.Mesh(new THREE.SphereGeometry(.245,20,10,0,Math.PI*2,0,Math.PI*.55),mat(0x3b2b25));hair.position.y=1.82;body.add(hair);
const legs=[];for(const x of [-.18,.18]){const leg=addBox(body,.2,.65,.23,pants,x,.45,0);const foot=addBox(body,.23,.14,.38,shoe,x,.12,.07);legs.push({leg,foot});}
const arms=[];for(const x of [-.42,.42]){const arm=addBox(body,.17,.62,.18,skin,x,1.15,0);arms.push(arm);}
const carriedGroup=new THREE.Group();player.add(carriedGroup);
const prompt=makeLabel('');prompt.scale.set(.01,.01,.01);scene.add(prompt);
function createBox(x,y,z){const g=new THREE.Group();addBox(g,.48,.42,.45,materials.box,0,.21,0);addBox(g,.07,.425,.46,materials.tape,0,.21,0);addBox(g,.48,.03,.03,materials.tape,0,.43,0);g.position.set(x,y,z);scene.add(g);return g;}
function addQueueBox(){if(boxQueue.length>=18)return;const idx=boxQueue.length;const b=createBox(-7.1,.12,-1.3+(idx%3)*.52);b.userData={index:idx};boxQueue.push(b);}
for(let i=0;i<7;i++)addQueueBox();
function capacity(){return save.levels.capacity*3;}
function refreshStack(){carriedGroup.clear();const count=Math.min(carried,capacity());for(let i=0;i<count;i++){const b=createBox(0,0,0);b.scale.set(.72,.72,.72);b.position.set((i%2)*.27-.13,1.95+Math.floor(i/2)*.3,0);b.rotation.y=(i%2)*.15;carriedGroup.add(b);}}
function showToast(msg){const t=el('toast');t.textContent=msg;t.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove('show'),1450);}
function saveGame(){save.cash=cash;save.totalDelivered=totalDelivered;try{localStorage.setItem(SAVE_KEY,JSON.stringify(save));}catch{}}
function renderHud(){el('cash').textContent=fmt(cash);const atMachine=distance(player.position,machine.position)<3.2;const atBuyer=distance(player.position,buyer.position)<3.5;if(atMachine){el('mission').textContent=carried>=save.levels.capacity?'Carry full — go to buyers':'Collect boxes from the machine';el('task').textContent='Press WORK to load boxes onto your stack.';}else if(atBuyer){el('mission').textContent=carried?'Deliver your boxes':'Ready for another load';el('task').textContent=carried?'Press WORK to sell your boxes and earn cash.':'Go back to the box machine.';}else{el('mission').textContent=carried?'Take the boxes to the buyer area':'Go to the box machine';el('task').textContent=carried?carried+' boxes in your arms. Deliver them to get paid.':'Use the joystick to move around the warehouse.';}}
function updateMission(){const atMachine=distance(player.position,machine.position)<3.2;const atBuyer=distance(player.position,buyer.position)<3.5;if(atMachine){el('mission').textContent=carried>=capacity()?'Carry full — go to buyers':'Collect boxes from the machine';el('task').textContent='Press WORK to load boxes onto your stack.';}else if(atBuyer){el('mission').textContent=carried?'Deliver your boxes':'Ready for another load';el('task').textContent=carried?'Press WORK to sell your boxes and earn cash.':'Go back to the box machine.';}else{el('mission').textContent=carried?'Take the boxes to the buyer area':'Go to the box machine';el('task').textContent=carried?carried+' boxes in your arms. Deliver them to get paid.':'Use the joystick to move around the warehouse.';}}
function renderUpgrades(){const list=el('upgrade-list');list.innerHTML=Object.keys(titles).map(key=>{const level=save.levels[key],cost=Math.floor(costs[key]*Math.pow(1.65,level-1));const icon={capacity:'▦',speed:'➜',machine:'▤'}[key];const detail={capacity:'Carry '+(level*3)+' boxes · next level '+((level+1)*3),speed:'Movement speed level '+level,machine:'Box production level '+level}[key];return '<div class="upgrade-row"><div class="upgrade-icon">'+icon+'</div><div class="upgrade-copy"><b>'+titles[key]+' · LV '+level+'</b><small>'+detail+'</small></div><button class="buy" data-upgrade="'+key+'" '+(cash<cost?'disabled':'')+'>'+fmt(cost)+'</button></div>';}).join('');}
function distance(a,b){return Math.hypot(a.x-b.x,a.z-b.z);}
function interact(){if(!running)return;const dm=distance(player.position,machine.position),db=distance(player.position,buyer.position);if(dm<3.25){const room=capacity()-carried;if(room<=0){showToast('Your arms are full. Deliver the boxes!');return;}const amount=Math.min(room,boxQueue.length);for(let i=0;i<amount;i++){const b=boxQueue.shift();scene.remove(b);carried++;}refreshStack();for(let i=0;i<amount;i++)addQueueBox();showToast(amount?'Collected '+amount+' boxes':'Machine is producing boxes.');renderHud();}else if(db<3.5){if(!carried){showToast('Nothing to deliver yet.');return;}const amount=carried;const earned=amount*18;cash+=earned;totalDelivered+=amount;carried=0;refreshStack();showToast('Delivery complete  +'+fmt(earned));renderHud();renderUpgrades();saveGame();}else{showToast('Move closer to the machine or buyer area.');}}
el('interact').addEventListener('click',interact);
el('start-button').addEventListener('click',()=>{running=true;el('start-screen').classList.add('hidden');showToast('Your warehouse is open!');});
el('shop-toggle').addEventListener('click',()=>el('upgrade-drawer').classList.add('open'));
el('close-shop').addEventListener('click',()=>el('upgrade-drawer').classList.remove('open'));
el('upgrade-list').addEventListener('click',e=>{const b=e.target.closest('[data-upgrade]');if(!b)return;const key=b.dataset.upgrade,level=save.levels[key],cost=Math.floor(costs[key]*Math.pow(1.65,level-1));if(cash<cost)return;cash-=cost;save.levels[key]++;if(key==='capacity')refreshStack();if(key==='machine')spawnInterval=Math.max(650,2800-(save.levels.machine-1)*250);showToast(titles[key]+' upgraded!');renderHud();renderUpgrades();saveGame();});
let joy={x:0,y:0,active:false,pointer:null};const joyEl=el('joystick'),stick=el('stick');
function setJoy(e){const r=joyEl.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2,dx=e.clientX-cx,dy=e.clientY-cy,max=36,len=Math.hypot(dx,dy)||1,k=Math.min(1,max/len);joy.x=dx/len*k;joy.y=dy/len*k;stick.style.transform='translate('+joy.x*36+'px,'+joy.y*36+'px)';}
joyEl.addEventListener('pointerdown',e=>{e.preventDefault();joy.active=true;joy.pointer=e.pointerId;joyEl.setPointerCapture(e.pointerId);setJoy(e);});
joyEl.addEventListener('pointermove',e=>{if(joy.active&&e.pointerId===joy.pointer)setJoy(e);});
function endJoy(e){if(e.pointerId!==joy.pointer)return;joy.active=false;joy.pointer=null;joy.x=0;joy.y=0;stick.style.transform='translate(0,0)';}
joyEl.addEventListener('pointerup',endJoy);joyEl.addEventListener('pointercancel',endJoy);
const keys={};window.addEventListener('keydown',e=>{keys[e.key.toLowerCase()]=true;if(e.key===' '||e.key==='Enter')interact();});window.addEventListener('keyup',e=>keys[e.key.toLowerCase()]=false);
function resize(){const w=sceneHost.clientWidth,h=sceneHost.clientHeight;camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h);}
window.addEventListener('resize',resize);resize();
const clock=new THREE.Clock();
function animate(now){requestAnimationFrame(animate);const dt=Math.min(clock.getDelta(),.04);if(running){let ix=joy.x,iz=joy.y;if(keys.a||keys.arrowleft)ix-=1;if(keys.d||keys.arrowright)ix+=1;if(keys.w||keys.arrowup)iz-=1;if(keys.s||keys.arrowdown)iz+=1;const len=Math.hypot(ix,iz);if(len>1){ix/=len;iz/=len;}const speed=3.25+(save.levels.speed-1)*.42;player.position.x+=ix*speed*dt;player.position.z+=iz*speed*dt;player.position.x=THREE.MathUtils.clamp(player.position.x,-10.5,10.5);player.position.z=THREE.MathUtils.clamp(player.position.z,-8.2,8.2);if(len>.08){body.rotation.y=Math.atan2(ix,iz);const walk=Math.sin(now*.012)*.18;legs[0].leg.rotation.x=walk;legs[1].leg.rotation.x=-walk;arms[0].rotation.x=-walk*.7;arms[1].rotation.x=walk*.7;}else{legs.forEach(v=>v.leg.rotation.x=THREE.MathUtils.damp(v.leg.rotation.x,0,9,dt));}if(now-lastSpawn>spawnInterval){lastSpawn=now;if(boxQueue.length<18)addQueueBox();}if(now-lastSave>5000){lastSave=now;saveGame();}if(now-lastMission>180) {lastMission=now;updateMission();}}const target=new THREE.Vector3(player.position.x+5.5,7.6,player.position.z+8.8);camera.position.lerp(target,.055);camera.lookAt(player.position.x,0.7,player.position.z-1.0);renderer.render(scene,camera);}
requestAnimationFrame(animate);
renderHud();renderUpgrades();saveGame();
window.addEventListener('pagehide',saveGame);
