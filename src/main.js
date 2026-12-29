import * as THREE from 'three';
import './style.css';

const el=id=>document.getElementById(id);
const fmt=n=>Math.floor(n).toLocaleString('en-US');
const SAVE_KEY='omu-warehouse-v2';
const NAME_KEY='omu-player-name';
let playerName=localStorage.getItem(NAME_KEY)||'';
const defaults={cash:0,levels:{capacity:1,speed:1,machine:1},totalDelivered:0};
let save={...defaults,levels:{...defaults.levels}};
try{const old=JSON.parse(localStorage.getItem(SAVE_KEY)||'null');if(old&&typeof old==='object')save={...defaults,...old,levels:{...defaults.levels,...old.levels}};}catch{}
const costs={capacity:70,speed:90,machine:120};
const titles={capacity:'Bigger carry stack',speed:'Faster movement',machine:'Faster box machine'};
const descriptions={capacity:'Carry more boxes on each trip.',speed:'Move around the warehouse faster.',machine:'The machine produces boxes more quickly.'};
let running=false, cash=save.cash, carried=0, totalDelivered=save.totalDelivered, boxQueue=[], spawnInterval=2800, pickupAccumulator=0, serveAccumulator=0, customerSpawnTimer=0;
let toastTimer=0, lastFrame=0, lastSave=0, lastMission=0;
const sceneHost=el('scene');
const scene=new THREE.Scene();scene.background=new THREE.Color(0x83d6c9);scene.fog=new THREE.Fog(0x83d6c9,36,68);
const camera=new THREE.OrthographicCamera(-12,12,12,-12,.1,100);camera.position.set(0,24,16.5);camera.up.set(0,1,0);camera.lookAt(0,0,0);
const renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.5));renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.15;sceneHost.appendChild(renderer.domElement);
scene.add(new THREE.HemisphereLight(0xe9f6f3,0x63736e,2.0));
const sun=new THREE.DirectionalLight(0xfff0cf,3.0);sun.position.set(-7,13,8);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);sun.shadow.camera.left=-18;sun.shadow.camera.right=18;sun.shadow.camera.top=18;sun.shadow.camera.bottom=-18;scene.add(sun);
const mat=(color,roughness=.75,metalness=0)=>new THREE.MeshStandardMaterial({color,roughness,metalness});
const materials={floor:mat(0xc99761),wall:mat(0xe9d6b2),dark:mat(0x58777b),steel:mat(0x83d4cf,.4,.12),orange:mat(0xff8d68),green:mat(0x65d58a),blue:mat(0x69baf0),box:mat(0xd88a50),tape:mat(0xffd34f)};
function addBox(parent,w,h,d,material,x,y,z,cast=true){const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);m.position.set(x,y,z);m.castShadow=cast;m.receiveShadow=true;parent.add(m);return m;}
function makeLabel(text,color='#ffffff'){const canvas=document.createElement('canvas');canvas.width=512;canvas.height=128;const c=canvas.getContext('2d');c.fillStyle='rgba(20,35,43,.88)';c.roundRect(4,4,504,120,24);c.fill();c.font='bold 42px system-ui';c.textAlign='center';c.textBaseline='middle';c.fillStyle=color;c.fillText(text,256,66);const tex=new THREE.CanvasTexture(canvas);const mesh=new THREE.Mesh(new THREE.PlaneGeometry(2.2,.55),new THREE.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false}));return mesh;}
const floor=addBox(scene,24,.25,20,mat(0x9d7046),0,-.2,0,false);floor.receiveShadow=true;
function makeWoodTileTexture(){
 const c=document.createElement('canvas');c.width=1024;c.height=1024;const g=c.getContext('2d');
 g.fillStyle='#c99760';g.fillRect(0,0,1024,1024);
 const colors=['#d5a36a','#c9935a','#dfb47b','#c28a52','#d8a66e','#c99761'];
 for(let row=0;row<16;row++)for(let col=0;col<12;col++){
  const x=col*86+(row%2)*43,y=row*64,w=84,h=62;
  g.fillStyle=colors[(row*7+col*3)%colors.length];g.fillRect(x+1,y+1,w-2,h-2);
  g.fillStyle='rgba(255,236,190,.14)';g.fillRect(x+3,y+3,w-6,3);
  g.fillStyle='rgba(91,54,30,.12)';g.fillRect(x+2,y+h-4,w-4,2);
  g.strokeStyle='rgba(110,73,43,.19)';g.lineWidth=2;g.strokeRect(x+1,y+1,w-2,h-2);
 }
 const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=4;return tex;
}
const woodTexture=makeWoodTileTexture();
const floorTop=new THREE.Mesh(new THREE.PlaneGeometry(24,20),new THREE.MeshStandardMaterial({map:woodTexture,roughness:.94}));
floorTop.rotation.x=-Math.PI/2;floorTop.position.y=-.065;floorTop.receiveShadow=true;scene.add(floorTop);
const outsideGround=new THREE.Mesh(new THREE.PlaneGeometry(42,38),mat(0x75b66b));outsideGround.rotation.x=-Math.PI/2;outsideGround.position.y=-.37;outsideGround.receiveShadow=true;scene.add(outsideGround);
function makeWall(x,z,w,d,h=2.5){addBox(scene,w,h,d,materials.wall,x,h/2-.1,z,false);}
// warehouse perimeter with a broad open front
makeWall(0,-9.5,24,.35,3);makeWall(-11.8,0,.35,19,3);makeWall(11.8,0,.35,19,3);
for(let x=-10;x<=10;x+=5){addBox(scene,.2,3,.2,materials.dark,x,1.35,-9.25,false);addBox(scene,.2,3,.2,materials.dark,x,1.35,9.25,false);}
const machine=new THREE.Group();machine.position.set(-7,0,-3);scene.add(machine);
addBox(machine,2.5,1.35,2.2,mat(0x91b9ba),0,.68,0);addBox(machine,2.15,.18,1.85,mat(0xffd5ae),0,1.4,0);addBox(machine,1.5,.75,1.15,mat(0xf6a68b),0,1.83,-.05);addBox(machine,1.15,.12,1.3,mat(0x829fa2),0,2.27,0);
const machineRollers=[];for(let i=0;i<3;i++){const roller=new THREE.Mesh(new THREE.CylinderGeometry(.11,.11,1.7,16),materials.steel);roller.rotation.z=Math.PI/2;roller.position.set(.35,1.1,1.22+i*.25);machine.add(roller);machineRollers.push(roller);}
const belt=addBox(machine,2.0,.12,.65,materials.dark,0,.9,1.05);const machineLabel=makeLabel('BOX MAKER','#ffbd7b');machineLabel.rotation.x=-Math.PI/2;machineLabel.position.set(0,2.65,0);machine.add(machineLabel);
const buyer=new THREE.Group();buyer.position.set(7,0,-2);scene.add(buyer);
addBox(buyer,3.25,1.02,1.95,mat(0x8fc9b0),0,.51,0);
addBox(buyer,3.4,.16,2.08,mat(0xf7e6c5),0,1.08,0);
addBox(buyer,3.35,.13,.12,mat(0x4eaa8b),0,1.16,.92);
addBox(buyer,.9,.18,.65,mat(0x425a61),-.65,1.22,-.25);
addBox(buyer,.58,.12,.42,mat(0x243c43),-.65,1.36,-.25);
const tillScreen=addBox(buyer,.38,.025,.25,mat(0x9fe6c3),-.65,1.43,-.25);tillScreen.rotation.x=-.2;
const buyerLabel=makeLabel('CHECKOUT','#a6f0bd');buyerLabel.rotation.x=-Math.PI/2;buyerLabel.position.set(0,2.05,0);buyer.add(buyerLabel);
const cashier=new THREE.Group();cashier.position.set(1.0,0,-.85);buyer.add(cashier);
const cashierSkin=mat(0xe9b78d),cashierHairMat=mat(0x5a4036),cashierTop=mat(0x4b9d92),cashierApron=mat(0xf6d18a);
addBox(cashier,.52,.68,.32,cashierTop,0,1.02,0);
addBox(cashier,.38,.48,.08,cashierApron,0,.98,.19);
const cashierHead=new THREE.Mesh(new THREE.SphereGeometry(.24,20,16),cashierSkin);cashierHead.position.y=1.62;cashier.add(cashierHead);
const cashierHair=new THREE.Mesh(new THREE.SphereGeometry(.25,20,12,0,Math.PI*2,0,Math.PI*.55),cashierHairMat);cashierHair.position.y=1.72;cashier.add(cashierHair);
for(const ex of [-.075,.075]){const eye=new THREE.Mesh(new THREE.SphereGeometry(.022,10,8),mat(0x3c4140));eye.position.set(ex,1.64,.215);cashier.add(eye);}
for(const x of [-.34,.34]){const arm=capsule(cashier,.075,.28,cashierTop,x,1.05,.03);arm.rotation.z=x<0?-.3:.3;}
const stackZone=new THREE.Mesh(new THREE.CircleGeometry(1.3,40),new THREE.MeshBasicMaterial({color:0xf6a15c,transparent:true,opacity:.17,side:THREE.DoubleSide}));stackZone.rotation.x=-Math.PI/2;stackZone.position.set(0,.005,0);scene.add(stackZone);

// Soft, toy-like warehouse dressing: pastel stations, windows, plants and warm lamps.
const windowMat=new THREE.MeshStandardMaterial({color:0xbce5e6,roughness:.25,metalness:.05,emissive:0x3c7b80,emissiveIntensity:.12});
for(const x of [-7,-2,3,8]){addBox(scene,2.2,1.35,.08,windowMat,x,1.85,-9.27,false);addBox(scene,2.35,.12,.12,mat(0xffd8a8),x,1.85,-9.2,false);addBox(scene,.1,1.45,.12,mat(0xffd8a8),x,1.85,-9.2,false);}
function addPlant(x,z){const pot=new THREE.Mesh(new THREE.CylinderGeometry(.22,.28,.38,16),mat(0xf1a88e));pot.position.set(x,.19,z);scene.add(pot);for(let i=0;i<5;i++){const leaf=new THREE.Mesh(new THREE.SphereGeometry(.18,12,10),mat(i%2?0x8bc99c:0x69ae89));leaf.scale.set(.65,1.6,.65);leaf.position.set(x+Math.cos(i*1.25)*.18,.55+Math.sin(i*1.25)*.08,z+Math.sin(i*1.25)*.18);leaf.rotation.z=Math.cos(i*1.25)*.5;scene.add(leaf);}}
addPlant(-10,7.5);addPlant(10,7.5);addPlant(-10,-6.5);addPlant(10,-6.5);
function addTree(x,z){
 const trunk=mat(0x8a5b3c),leaves=[mat(0x4f9f62),mat(0x69b96e),mat(0x82c77a)];
 const t=new THREE.Mesh(new THREE.CylinderGeometry(.16,.23,1.45,10),trunk);t.position.set(x,.35,z);t.castShadow=true;scene.add(t);
 for(let i=0;i<4;i++){const crown=new THREE.Mesh(new THREE.SphereGeometry(.68,14,12),leaves[i%3]);crown.position.set(x+Math.cos(i*1.57)*.34,1.25+(i%2)*.28,z+Math.sin(i*1.57)*.34);crown.castShadow=true;scene.add(crown);}
}
addTree(-14,-8);addTree(14,-8);addTree(-14,8);addTree(14,8);
for(const x of [-4,0,4]){const lamp=new THREE.Mesh(new THREE.SphereGeometry(.22,16,12),new THREE.MeshStandardMaterial({color:0xffedbf,emissive:0xffd88b,emissiveIntensity:.8}));lamp.position.set(x,2.65,-6.5);scene.add(lamp);}

function makeRack(x,z){
 const g=new THREE.Group();g.position.set(x,0,z);scene.add(g);
 const frame=mat(0x4b9d92),shelfTop=mat(0xf2d8ae);
 const productMats=[mat(0xf28a69),mat(0x70b9dc),mat(0xf2c45f),mat(0x8cc88d),mat(0xb89be0),mat(0xf1a5c0)];
 for(const xx of [-.9,.9]){addBox(g,.13,2.35,.13,frame,xx,1.18,0);addBox(g,.13,2.35,.13,frame,xx,1.18,-1.55);}
 for(const y of [.52,1.24,1.96]){
  addBox(g,2,.13,1.72,shelfTop,0,y,-.78);
  addBox(g,1.96,.08,.08,frame,0,y+.09,.06);
  for(let i=0;i<5;i++){
   const x=-.76+i*.38,material=productMats[(i+Math.round(y*2)+Math.round(x*2)+12)%productMats.length];
   if(i%2===0){
    const can=new THREE.Mesh(new THREE.CylinderGeometry(.13,.13,.35,14),material);
    can.position.set(x,y+.31,-.78);can.castShadow=true;g.add(can);
    addBox(g,.18,.035,.18,mat(0xffe9b7),x,y+.5,-.78,false);
   }else{
    addBox(g,.29,.38,.3,material,x,y+.31,-.78);
    addBox(g,.2,.045,.31,mat(0xffe4a5),x,y+.51,-.78,false);
   }
  }
 }
 addBox(g,2.08,.25,.18,mat(0x4b9d92),0,2.22,.02);
 return g;
}
makeRack(-9,5);makeRack(9,5);
makeRack(-4.5,-6.3);makeRack(0,-6.3);makeRack(4.5,-6.3);
function addShelfSign(x,z,text,color){
 const sign=makeLabel(text,color);sign.scale.set(1.55,.38,1);sign.rotation.x=-Math.PI/2;sign.position.set(x,2.35,z);scene.add(sign);
}
addShelfSign(-9,3.55,'SNACKS','#ffe7a2');addShelfSign(9,3.55,'DRINKS','#d7f4ff');
addShelfSign(-4.5,-7.2,'GROCERIES','#fff0b8');addShelfSign(0,-7.2,'HOME','#d7f4ff');addShelfSign(4.5,-7.2,'TOYS','#ffe0dc');
const cashPiles=[];
function makeCashPile(value,index){
 const group=new THREE.Group(),green=mat(0x27a957,.55),edge=mat(0x168447,.72),paper=mat(0xe1f8e7,.9),band=mat(0xf7fff5,.72);
 // One tidy, unified stack of bills, with aligned edges and a single paper band.
 for(let i=0;i<7;i++){
  addBox(group,.68,.026,.38,edge,0,.025+i*.029,0,false);
  addBox(group,.655,.022,.355,i===6?green:paper,0,.039+i*.029,0,false);
 }
 addBox(group,.13,.012,.39,band,0,.235,0,false);
 addBox(group,.66,.008,.025,mat(0x168447),0,.246,-.145,false);
 group.position.set(5.15+(index%3)*.55,0,-.05+Math.floor(index/3)*.55);
 group.rotation.y=(index%3-.8)*.12;scene.add(group);
 const pile={group,value,age:0};cashPiles.push(pile);return pile;
}
function collectCashPiles(){
 let collected=0;
 for(let i=cashPiles.length-1;i>=0;i--){const p=cashPiles[i];if(distance(player.position,p.group.position)<1.05){collected+=p.value;scene.remove(p.group);p.group.traverse(o=>{if(o.geometry)o.geometry.dispose();});cashPiles.splice(i,1);}}
 if(collected>0){cash+=collected;playCoinSound();renderHud();renderUpgrades();saveGame();}
}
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
 collectCashPiles();
 let changed=false;
 if(carried<capacity()){
  for(let i=boxQueue.length-1;i>=0;i--){const b=boxQueue[i];if(distance(player.position,b.position)<.88){boxQueue.splice(i,1);scene.remove(b);carried++;changed=true;if(carried>=capacity())break;}}
 }
 if(changed)refreshStack();
}

function renderHud(){el('cash').innerHTML=fmt(cash);const lv=1+Math.floor(totalDelivered/100);const level=el('level');if(level)level.textContent='LEVEL '+lv;const homeLevel=el('home-level');if(homeLevel)homeLevel.textContent='LEVEL '+lv;const homeCash=el('home-cash');if(homeCash)homeCash.innerHTML=fmt(cash);}
function renderUpgrades(){const list=el('upgrade-list');list.innerHTML=Object.keys(titles).map(key=>{const level=save.levels[key],cost=Math.floor(costs[key]*Math.pow(1.65,level-1));const icon={capacity:'▦',speed:'➜',machine:'▤'}[key];const detail={capacity:'Carry '+(15+(level-1)*5)+' boxes · next level '+(15+level*5),speed:'Movement speed level '+level,machine:'Box production level '+level}[key];return '<div class="upgrade-row"><div class="upgrade-icon">'+icon+'</div><div class="upgrade-copy"><b>'+titles[key]+' · LV '+level+'</b><small>'+detail+'</small></div><button class="buy" data-upgrade="'+key+'" '+(cash<cost?'disabled':'')+'>'+fmt(cost)+'</button></div>';}).join('');}
function distance(a,b){return Math.hypot(a.x-b.x,a.z-b.z);}

// Customers form a 3D queue. Floating patience meters turn from green to
// amber to red; customers leave when they have waited too long.
const customerQueue=[];
const customerPalette=[0xf1b88e,0x9e674d,0xf0c7a2,0x8b5947,0xf2c3a0,0xc98563,0xe0a77d,0x9c6b54];
const customerShirts=[0x78b9aa,0xf0a17e,0x8ca9df,0xe6b96f,0xc39ad8,0x8fc58b,0xe48da8,0x7bb8d0];
const customerOrders=[
 {boxes:2,item:'cereal boxes',short:'2 CEREAL BOXES',dialogue:'Could I get two cereal boxes, please?'},
 {boxes:3,item:'snack boxes',short:'3 SNACK BOXES',dialogue:'Three snack boxes, please. My kids are waiting!'},
 {boxes:4,item:'juice cartons',short:'4 JUICE CARTONS',dialogue:'I need four juice cartons, please.'},
 {boxes:5,item:'grocery boxes',short:'5 GROCERY BOXES',dialogue:'Could you bring me five grocery boxes?'},
 {boxes:2,item:'cookie boxes',short:'2 COOKIE BOXES',dialogue:'Just two cookie boxes for me, please.'},
 {boxes:3,item:'milk cartons',short:'3 MILK CARTONS',dialogue:'May I have three milk cartons, please?'},
 {boxes:4,item:'toy boxes',short:'4 TOY BOXES',dialogue:'Four toy boxes, please. They are a gift!'},
 {boxes:5,item:'homeware boxes',short:'5 HOMEWARE BOXES',dialogue:'I need five homeware boxes today, please.'}
];
let customerSerial=0;
function makePatienceMeter(){
 const c=document.createElement('canvas');c.width=256;c.height=88;const ctx=c.getContext('2d');
 const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;
 const mesh=new THREE.Mesh(new THREE.PlaneGeometry(1.12,.38),new THREE.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false,side:THREE.DoubleSide}));
 mesh.rotation.x=-Math.PI/2;mesh.position.y=2.65;return {mesh,ctx,tex};
}
function paintPatience(customer){
 const {ctx,tex}=customer.meter,ratio=Math.max(0,1-customer.wait/52),w=256,h=88;
 ctx.clearRect(0,0,w,h);ctx.fillStyle='rgba(255,250,240,.96)';ctx.beginPath();ctx.roundRect(3,9,250,70,28);ctx.fill();
 ctx.fillStyle='#e7e3d8';ctx.beginPath();ctx.roundRect(69,30,169,26,13);ctx.fill();
 const color=ratio>.62?'#55c78b':ratio>.3?'#f1bd55':'#ee6c68';ctx.fillStyle=color;ctx.beginPath();ctx.roundRect(69,30,169*ratio,26,13);ctx.fill();
 ctx.fillStyle=customer.angry?'#e65d58':'#668d7b';ctx.beginPath();ctx.arc(34,44,20,0,Math.PI*2);ctx.fill();
 ctx.strokeStyle='#fff';ctx.lineWidth=3;ctx.lineCap='round';
 if(customer.angry){ctx.beginPath();ctx.moveTo(24,36);ctx.lineTo(31,40);ctx.moveTo(44,36);ctx.lineTo(37,40);ctx.stroke();ctx.beginPath();ctx.arc(34,57,7,Math.PI,Math.PI*2);ctx.stroke();}
 else{ctx.beginPath();ctx.arc(27,42,2,0,Math.PI*2);ctx.arc(41,42,2,0,Math.PI*2);ctx.fillStyle='#fff';ctx.fill();ctx.beginPath();ctx.arc(34,47,7,0,Math.PI);ctx.stroke();}
 tex.needsUpdate=true;
}
function createCustomer(serial){
 const index=serial%customerPalette.length,g=new THREE.Group();
 const skin=mat(customerPalette[index]),top=mat(customerShirts[index]),bottom=mat([0x627b9c,0x806b9d,0x637f70,0x9a765f,0x657d9b,0x8c6e87,0x6d7e69,0x826c5a][index]);
 capsule(g,.19,.28,top,0,.88,0);
 const head=new THREE.Mesh(new THREE.SphereGeometry(.19,20,16),skin);head.position.y=1.34;head.castShadow=true;g.add(head);
 const hair=new THREE.Mesh(new THREE.SphereGeometry(.2,20,14,0,Math.PI*2,0,Math.PI*.52),mat([0x674b3e,0x493c35,0x815c45,0x4a414e,0x2e2928,0x704b38,0xaaa29a,0x3e2e2a][index]));hair.position.y=1.43;g.add(hair);
 const eyes=mat(0x3a4143);for(const x of [-.065,.065]){const eye=new THREE.Mesh(new THREE.SphereGeometry(.018,8,8),eyes);eye.position.set(x,1.35,.17);g.add(eye);}
 for(const x of [-.09,.09]){capsule(g,.065,.19,bottom,x,.35,0);capsule(g,.07,.1,shoe,x,.12,.04);}
 for(const x of [-.25,.25])capsule(g,.065,.25,top,x,.88,0);
 const meter=makePatienceMeter();g.add(meter.mesh);
 g.position.set(9.25,0,-2.5+customerQueue.length*1.12);g.rotation.y=-Math.PI/2;scene.add(g);
 const customer={group:g,meter,wait:0,angry:false,seed:serial,order:customerOrders[serial%customerOrders.length],homeZ:.2+customerQueue.length*1.18};
 g.userData.customer=customer;paintPatience(customer);return customer;
}
function layoutCustomers(){customerQueue.forEach((c,i)=>{c.homeZ=-2.5+i*1.12;});}
function addCustomer(){if(customerQueue.length>=5)return;const c=createCustomer(customerSerial++);customerQueue.push(c);layoutCustomers();}
function removeCustomer(c){scene.remove(c.group);c.meter.tex.dispose();c.meter.mesh.material.dispose();c.group.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material&&!Array.isArray(o.material)&&o.material!==c.meter.mesh.material)o.material.dispose();});}
function updateCustomers(dt,now){
 customerSpawnTimer+=dt;
 if(customerQueue.length<5&&customerSpawnTimer>Math.max(3.5,8-save.levels.machine*.25)){customerSpawnTimer=0;addCustomer();}
 for(let i=customerQueue.length-1;i>=0;i--){
  const c=customerQueue[i];c.wait+=dt;c.angry=c.wait>29;
  c.group.position.y=Math.sin(now*.0025+c.seed)*.025;
  c.group.position.z=THREE.MathUtils.damp(c.group.position.z,-2.5+i*1.12,8,dt);
  c.meter.mesh.position.y=2.65+Math.sin(now*.003+c.seed)*.025;
  if(Math.floor(c.wait*4)!==Math.floor((c.wait-dt)*4))paintPatience(c);
  if(c.wait>52){removeCustomer(c);customerQueue.splice(i,1);layoutCustomers();customerSpawnTimer=Math.min(customerSpawnTimer,2.5);}
 }
}
function serveCustomers(dt){
 const atCounter=distance(player.position,buyer.position)<3.25;
 if(!atCounter||customerQueue.length===0||selectedCustomer){serveAccumulator=0;return;}
 const customer=customerQueue[0],required=customer.order.boxes;
 if(carried<required){serveAccumulator=0;return;}
 serveAccumulator+=dt;if(serveAccumulator<.72)return;serveAccumulator=0;
 const amount=required,earned=amount*18;
 carried-=amount;totalDelivered+=amount;refreshStack();removeCustomer(customer);customerQueue.shift();layoutCustomers();
 makeCashPile(earned,cashPiles.length);renderHud();renderUpgrades();saveGame();
}
for(let i=0;i<3;i++)addCustomer();

// Tap a waiting customer to inspect their 3D face and hear their order.
let selectedCustomer=null,buyerPreviewRenderer=null,buyerPreviewScene=null,buyerPreviewCamera=null;
const buyerPanel=el('buyer-panel'),buyerDialogue=el('buyer-dialogue'),buyerOrder=el('buyer-order');
function buildBuyerPreview(customer){
 const host=el('buyer-avatar');if(!host)return;
 const profiles=[
  {skin:'#f1bd91',hair:'#704536',shirt:'#f07862',style:'ponytail',age:'adult',gender:'woman',glasses:false,beard:false},
  {skin:'#d99a70',hair:'#352b28',shirt:'#68b9d7',style:'short',age:'adult',gender:'man',glasses:false,beard:true},
  {skin:'#f0c7a2',hair:'#aaa29a',shirt:'#8dbea0',style:'soft',age:'senior',gender:'woman',glasses:true,beard:false},
  {skin:'#9b6047',hair:'#211d1d',shirt:'#e69a59',style:'curl',age:'adult',gender:'man',glasses:false,beard:true},
  {skin:'#f4c9a9',hair:'#6b493c',shirt:'#9b8bd0',style:'bob',age:'young',gender:'woman',glasses:false,beard:false},
  {skin:'#c8845e',hair:'#49342e',shirt:'#e17b92',style:'braid',age:'senior',gender:'woman',glasses:true,beard:false},
  {skin:'#edbd98',hair:'#2f2926',shirt:'#7bb8d0',style:'fade',age:'young',gender:'man',glasses:false,beard:false},
  {skin:'#b87859',hair:'#40302b',shirt:'#e0b66e',style:'bun',age:'adult',gender:'woman',glasses:false,beard:false}
 ];
 const p=profiles[customer.seed%profiles.length],id='face'+customer.seed;
 const hair={
  ponytail:'<path d="M139 61 Q184 45 176 105 Q171 133 148 126 L143 99Z" fill="'+p.hair+'"/><path d="M43 91 Q26 22 99 16 Q169 17 159 91 L146 77 Q105 48 57 78Z" fill="'+p.hair+'"/>',
  short:'<path d="M40 89 Q32 24 98 17 Q166 20 160 88 L145 72 Q100 44 55 76Z" fill="'+p.hair+'"/>',
  soft:'<path d="M39 91 Q26 24 96 17 Q169 19 161 93 L145 79 Q103 49 55 80Z" fill="'+p.hair+'"/>',
  curl:'<path d="M39 91 Q20 61 42 38 Q42 12 73 20 Q91 0 112 19 Q151 8 158 48 Q180 65 158 102 L145 80 Q100 47 56 82Z" fill="'+p.hair+'"/>',
  bob:'<path d="M40 94 Q27 20 100 16 Q171 19 160 100 L153 151 Q139 166 145 92 Q100 49 55 85 L47 151Z" fill="'+p.hair+'"/>',
  braid:'<path d="M40 93 Q25 22 99 16 Q172 19 160 97 L147 79 Q102 48 55 81Z" fill="'+p.hair+'"/><path d="M150 81 Q179 104 165 153" stroke="'+p.hair+'" stroke-width="16" fill="none" stroke-linecap="round"/>',
  fade:'<path d="M45 78 Q42 23 100 17 Q158 22 155 79 L141 65 Q101 45 59 66Z" fill="'+p.hair+'"/>',
  bun:'<circle cx="145" cy="28" r="23" fill="'+p.hair+'"/><path d="M40 93 Q27 20 100 16 Q171 19 160 100 L145 80 Q101 48 55 81Z" fill="'+p.hair+'"/>'
 }[p.style];
 const glasses=p.glasses?'<g fill="none" stroke="#5c4738" stroke-width="5"><rect x="51" y="78" width="43" height="31" rx="12"/><rect x="106" y="78" width="43" height="31" rx="12"/><path d="M94 90 Q100 84 106 90 M48 89 L37 85 M149 89 L161 85"/></g>':'';
 const beard=p.beard?'<path d="M55 115 Q59 171 100 173 Q141 171 145 115 Q135 148 100 149 Q65 148 55 115Z" fill="'+p.hair+'" opacity=".88"/>':'';
 const wrinkles=p.age==='senior'?'<path d="M58 116 Q68 111 78 116 M122 116 Q132 111 142 116" stroke="#b97f6b" stroke-width="2.5" fill="none" opacity=".7"/>':'';
 host.innerHTML='<svg class="customer-portrait" viewBox="0 0 200 220" role="img" aria-label="'+p.age+' '+p.gender+' customer portrait" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="'+id+'bg" x2="0" y2="1"><stop stop-color="#f2fff5"/><stop offset="1" stop-color="#c9eadb"/></linearGradient><radialGradient id="'+id+'skin" cx=".35" cy=".22"><stop stop-color="#fff0d9"/><stop offset="1" stop-color="'+p.skin+'"/></radialGradient><linearGradient id="'+id+'shirt" x2="0" y2="1"><stop stop-color="'+p.shirt+'"/><stop offset="1" stop-color="'+p.shirt+'"/></linearGradient></defs><rect width="200" height="220" rx="30" fill="url(#'+id+'bg)"/><circle cx="163" cy="38" r="19" fill="#fff1c5" opacity=".8"/><circle cx="25" cy="178" r="30" fill="#b9e6d2" opacity=".45"/><path d="M23 220 Q29 151 100 149 Q171 151 177 220Z" fill="url(#'+id+'shirt)"/><path d="M78 158 Q100 178 122 158" stroke="#fff3dc" stroke-width="5" fill="none" opacity=".65"/><ellipse cx="48" cy="91" rx="12" ry="17" fill="'+p.skin+'"/><ellipse cx="152" cy="91" rx="12" ry="17" fill="'+p.skin+'"/><ellipse cx="100" cy="88" rx="53" ry="64" fill="url(#'+id+'skin)"/>'+hair+'<path d="M63 73 Q77 65 89 72 M111 72 Q125 65 137 73" stroke="'+p.hair+'" stroke-width="7" stroke-linecap="round" fill="none"/><ellipse cx="80" cy="92" rx="7" ry="10" fill="#fff"/><ellipse cx="120" cy="92" rx="7" ry="10" fill="#fff"/><circle cx="81" cy="94" r="4.5" fill="#3b302e"/><circle cx="121" cy="94" r="4.5" fill="#3b302e"/><circle cx="82" cy="90" r="1.8" fill="#fff"/><circle cx="122" cy="90" r="1.8" fill="#fff"/>'+glasses+'<path d="M95 108 Q100 114 105 108" stroke="#c9876c" stroke-width="3" fill="none" stroke-linecap="round"/><ellipse cx="64" cy="119" rx="12" ry="7" fill="#ee918d" opacity=".48"/><ellipse cx="136" cy="119" rx="12" ry="7" fill="#ee918d" opacity=".48"/><path d="M82 127 Q100 144 118 127" stroke="#a94f4c" stroke-width="5" fill="none" stroke-linecap="round"/>'+beard+wrinkles+'</svg>';
}
function openBuyerOrder(customer){
 selectedCustomer=customer;
 const order=customer.order;
 const waitLine=customer.angry?'I have been waiting a while. Could you help me soon?':order.dialogue;
 if(buyerDialogue)buyerDialogue.textContent=waitLine;
 if(buyerOrder)buyerOrder.textContent=order.short+' · '+(customer.angry?'PLEASE HURRY':'READY WHEN YOU ARE');
 buyerPanel?.classList.add('open');buyerPanel?.setAttribute('aria-hidden','false');
 buildBuyerPreview(customer);
}
function closeBuyerOrder(){buyerPanel?.classList.remove('open');buyerPanel?.setAttribute('aria-hidden','true');selectedCustomer=null;if(buyerPreviewRenderer){buyerPreviewRenderer.dispose();buyerPreviewRenderer.domElement.remove();buyerPreviewRenderer=null;}if(buyerPreviewScene){buyerPreviewScene.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material&&!Array.isArray(o.material))o.material.dispose();});}buyerPreviewScene=null;buyerPreviewCamera=null;}
el('buyer-close')?.addEventListener('click',closeBuyerOrder);el('buyer-accept')?.addEventListener('click',closeBuyerOrder);
const customerRaycaster=new THREE.Raycaster(),customerPointer=new THREE.Vector2();
renderer.domElement.addEventListener('pointerup',event=>{
 if(selectedCustomer||!running)return;
 const rect=renderer.domElement.getBoundingClientRect();customerPointer.x=((event.clientX-rect.left)/rect.width)*2-1;customerPointer.y=-((event.clientY-rect.top)/rect.height)*2+1;
 customerRaycaster.setFromCamera(customerPointer,camera);
 const hits=customerRaycaster.intersectObjects(customerQueue.map(c=>c.group),true);
 for(const hit of hits){let node=hit.object;while(node&&!node.userData.customer)node=node.parent;if(node?.userData.customer){openBuyerOrder(node.userData.customer);break;}}
});

function interact(){}
el('interact')?.remove();
const music=el('bg-music'),musicToggle=el('setting-music');
let musicOn=localStorage.getItem('omu-music')!=='off';if(music){music.volume=.2;if(!musicOn)music.pause();}
function updateMusicSetting(){if(musicToggle){musicToggle.checked=musicOn;musicToggle.setAttribute('aria-checked',String(musicOn));}}
async function setMusic(on){musicOn=!!on;try{localStorage.setItem('omu-music',musicOn?'on':'off');}catch{}if(music){if(musicOn){try{await music.play();}catch{}}else music.pause();}updateMusicSetting();}
updateMusicSetting();
const settingsPanel=el('settings-panel');
function openSettings(){settingsPanel?.classList.add('open');settingsPanel?.setAttribute('aria-hidden','false');}
function closeSettings(){settingsPanel?.classList.remove('open');settingsPanel?.setAttribute('aria-hidden','true');}
el('settings-home')?.addEventListener('click',openSettings);el('settings-game')?.addEventListener('click',openSettings);el('settings-close')?.addEventListener('click',closeSettings);
settingsPanel?.addEventListener('click',e=>{if(e.target===settingsPanel)closeSettings();});
musicToggle?.addEventListener('change',()=>setMusic(musicToggle.checked));
const welcome=el('welcome-name');
if(welcome&&playerName)welcome.textContent='WELCOME BACK, '+playerName.toUpperCase();
const nameModal=el('name-modal'),nameField=el('name-field'),nameConfirm=el('name-confirm'),nameSuccess=el('name-success');
function openNameModal(){if(nameModal){nameModal.classList.add('open');nameModal.setAttribute('aria-hidden','false');if(nameField){nameField.value=playerName;nameField.focus();}}}
function closeNameModal(){nameModal?.classList.remove('open');nameModal?.setAttribute('aria-hidden','true');}
function confirmPlayerName(){const value=(nameField?.value||'').trim().replace(/\\s+/g,' ').slice(0,18);if(!value){nameField?.focus();return;}playerName=value;try{localStorage.setItem(NAME_KEY,playerName);}catch{}if(welcome)welcome.textContent='WELCOME, '+playerName.toUpperCase();const success=el('name-success-text');if(success)success.textContent='Lovely to have you here, '+playerName+'!';nameModal?.classList.remove('open');nameSuccess?.classList.add('open');}
nameConfirm?.addEventListener('click',confirmPlayerName);nameField?.addEventListener('keydown',e=>{if(e.key==='Enter')confirmPlayerName();});
el('name-success-close')?.addEventListener('click',()=>{nameSuccess?.classList.remove('open');closeNameModal();});
if(!playerName)openNameModal();
const googleButton=el('google-signin');
googleButton?.addEventListener('click',()=>{const note=el('google-note');if(note){note.textContent='Google sign-in needs this game’s Google OAuth client ID before it can securely connect an account.';note.classList.add('visible');}});
el('start-button').addEventListener('click',async()=>{if(!playerName){openNameModal();return;}running=true;el('start-screen').classList.add('hidden');try{const C=window.AudioContext||window.webkitAudioContext;if(C){const ctx=playCoinSound.ctx||(playCoinSound.ctx=new C());ctx.resume();}}catch{}if(musicOn&&music){try{await music.play();}catch{}}});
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
function resize(){const w=sceneHost.clientWidth,h=sceneHost.clientHeight,aspect=w/Math.max(1,h),viewHeight=14.2;camera.top=viewHeight/2;camera.bottom=-viewHeight/2;camera.left=-viewHeight*aspect/2;camera.right=viewHeight*aspect/2;camera.updateProjectionMatrix();renderer.setSize(w,h);}
window.addEventListener('resize',resize);resize();
const clock=new THREE.Clock();const moveVelocity=new THREE.Vector3();
function animate(now){requestAnimationFrame(animate);const dt=Math.min(clock.getDelta(),.04);if(buyerPreviewRenderer&&buyerPreviewScene&&buyerPreviewCamera)buyerPreviewRenderer.render(buyerPreviewScene,buyerPreviewCamera);if(running&&!selectedCustomer){machineRollers.forEach(r=>r.rotation.x+=dt*5.5);let ix=joy.x,iz=joy.y;if(keys.a||keys.arrowleft)ix-=1;if(keys.d||keys.arrowright)ix+=1;if(keys.w||keys.arrowup)iz-=1;if(keys.s||keys.arrowdown)iz+=1;const len=Math.hypot(ix,iz);if(len>1){ix/=len;iz/=len;}const speed=5.8+(save.levels.speed-1)*.72;const response=len>.04?12:8;moveVelocity.x=THREE.MathUtils.damp(moveVelocity.x,ix*speed,response,dt);moveVelocity.z=THREE.MathUtils.damp(moveVelocity.z,iz*speed,response,dt);player.position.x+=moveVelocity.x*dt;player.position.z+=moveVelocity.z*dt;player.position.x=THREE.MathUtils.clamp(player.position.x,-10.5,10.5);player.position.z=THREE.MathUtils.clamp(player.position.z,-8.2,8.2);if(Math.hypot(moveVelocity.x,moveVelocity.z)>.25){body.rotation.y=Math.atan2(moveVelocity.x,moveVelocity.z);const walk=Math.sin(now*.012)*.22;legs[0].leg.rotation.x=walk;legs[1].leg.rotation.x=-walk;legs[0].lower.rotation.x=-Math.max(0,walk)*.6;legs[1].lower.rotation.x=-Math.max(0,-walk)*.6;arms[0].rotation.x=-walk*.65;arms[1].rotation.x=walk*.65;}else{legs.forEach(v=>{v.leg.rotation.x=THREE.MathUtils.damp(v.leg.rotation.x,0,9,dt);v.lower.rotation.x=THREE.MathUtils.damp(v.lower.rotation.x,0,9,dt);});}updateWorker(dt,now);updateCustomers(dt,now);serveCustomers(dt);pickupAccumulator+=dt;if(pickupAccumulator>.06){pickupAccumulator=0;updateAutomaticWork();}if(now-lastSave>5000){lastSave=now;saveGame();}}renderer.render(scene,camera);}
requestAnimationFrame(animate);
renderHud();renderUpgrades();saveGame();
window.addEventListener('pagehide',saveGame);
