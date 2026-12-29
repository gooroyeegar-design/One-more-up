import * as THREE from 'three';
import './style.css';

const $ = (id) => document.getElementById(id);
const money = (n) => '$' + Math.floor(n).toLocaleString('en-US');
const items = [
  {id:'press',name:'Precision press',detail:'Steady output',base:15,income:1,shape:'press'},
  {id:'conveyor',name:'Smart conveyor',detail:'Faster throughput',base:85,income:6,shape:'conveyor'},
  {id:'reactor',name:'Core reactor',detail:'High-density power',base:520,income:32,shape:'reactor'},
  {id:'assembler',name:'Auto assembler',detail:'Full automation',base:3200,income:180,shape:'assembler'}
];
const defaults = {cash:35,levels:[0,0,0,0],manual:0,total:0,last:Date.now()};
let state = load();
function load(){try{const raw=JSON.parse(localStorage.getItem('omu-save'));if(raw&&Array.isArray(raw.levels)&&raw.levels.length===4){return {...defaults,...raw,levels:raw.levels.map(v=>Math.max(0,Math.floor(Number(v)||0)))};}}catch{}return {...defaults};}
function save(){state.last=Date.now();try{localStorage.setItem('omu-save',JSON.stringify(state));$('save-status').textContent='PROGRESS SAVED';}catch{$('save-status').textContent='SESSION ONLY';}}
const elapsed=Math.min(8*60*60,Math.max(0,(Date.now()-(Number(state.last)||Date.now()))/1000));
const initialRate=()=>items.reduce((s,it,i)=>s+it.income*state.levels[i],0);
state.cash+=elapsed*initialRate();state.total+=elapsed*initialRate();
let rate=initialRate(),toastTimer=0;
function cost(i){return Math.ceil(items[i].base*Math.pow(1.17,state.levels[i]));}
function notify(message){const el=$('toast');el.textContent=message;el.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),1500);}
function render(){
  $('cash').textContent=money(state.cash);$('rate').innerHTML=money(rate)+' <small>/ sec</small>';
  $('level').textContent=1+state.levels.reduce((a,b)=>a+b,0);
  const milestone=500*Math.pow(2,Math.floor(Math.log2(Math.max(1,state.total/500)+1)));
  const pct=Math.min(100,(state.total%milestone)/milestone*100);
  $('progress').style.width=pct+'%';$('milestone').textContent=Math.floor(pct)+'%';
  $('upgrades').innerHTML=items.map((it,i)=>{const c=cost(i),owned=state.levels[i];return '<button class="upgrade" data-index="'+i+'" '+(state.cash<c?'disabled':'')+'><span class="upgrade-art">'+['P','C','R','A'][i]+'</span><span class="upgrade-copy"><b>'+it.name+'</b><small>LVL '+owned+' · +'+money(it.income)+'/s</small></span><span class="upgrade-cost">'+money(c)+'</span></button>';}).join('');
  $('boost-value').textContent='+'+money(Math.max(1,Math.floor(Math.max(1,rate)*2)));
}
$('upgrades').addEventListener('click',(event)=>{const button=event.target.closest('button[data-index]');if(!button)return;const i=Number(button.dataset.index);if(!Number.isInteger(i)||i<0||i>=items.length)return;const c=cost(i);if(state.cash<c)return;state.cash-=c;state.levels[i]++;rate+=items[i].income;notify(items[i].name+' upgraded');render();save();animateMachine(i);});
$('boost').addEventListener('click',()=>{const gain=Math.max(1,Math.floor(Math.max(1,rate)*2));state.cash+=gain;state.total+=gain;state.manual++;render();notify('Production burst '+money(gain));pulseMachine();save();});
let lastTick=Date.now();setInterval(()=>{const now=Date.now(),dt=Math.min(2,(now-lastTick)/1000);lastTick=now;const gain=rate*dt;state.cash+=gain;state.total+=gain;render();},250);
setInterval(save,12000);
document.addEventListener('visibilitychange',()=>{if(document.hidden)save();});
window.addEventListener('pagehide',save);
render();

function createScene(){
  const host=$('scene');let renderer,scene,camera,root,conveyorBelt,rotors=[],glows=[],machineMeshes=[];
  try{
    renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance'});
  }catch(error){host.innerHTML='<div style="position:absolute;inset:22% 12%;color:#aab8c6;text-align:center;font:12px system-ui">3D graphics are unavailable on this device.</div>';return;}
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.65));renderer.setSize(host.clientWidth,host.clientHeight);renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.18;host.appendChild(renderer.domElement);
  scene=new THREE.Scene();scene.fog=new THREE.FogExp2(0x0a121c,.045);
  camera=new THREE.PerspectiveCamera(34,host.clientWidth/host.clientHeight,.1,100);camera.position.set(7.5,6.2,10.5);camera.lookAt(0,1.25,0);
  scene.add(new THREE.HemisphereLight(0xbad9e8,0x17212c,2.1));
  const key=new THREE.DirectionalLight(0xffe1b4,3.2);key.position.set(4,8,5);scene.add(key);
  const rim=new THREE.PointLight(0x54d9c8,22,13);rim.position.set(-4,3,2);scene.add(rim);
  const warm=new THREE.PointLight(0xf1b866,13,9);warm.position.set(3,2,-3);scene.add(warm);
  root=new THREE.Group();scene.add(root);
  const mat=(color,metalness=0,roughness=.5,emissive=0)=>new THREE.MeshStandardMaterial({color,metalness,roughness,emissive,emissiveIntensity:emissive?1.1:0});
  const floor=new THREE.Mesh(new THREE.CylinderGeometry(5.2,5.2,.18,64),mat(0x182431,.65,.42));floor.position.y=-.12;root.add(floor);
  const ring=new THREE.Mesh(new THREE.TorusGeometry(5.08,.025,8,100),new THREE.MeshBasicMaterial({color:0x4c9b9a}));ring.rotation.x=Math.PI/2;ring.position.y=-.015;root.add(ring);
  for(let x=-4;x<=4;x+=1)for(let z=-4;z<=4;z+=1){const dot=new THREE.Mesh(new THREE.BoxGeometry(.025,.008,.025),mat(0x39515c,.2,.8));dot.position.set(x,-.018,z);root.add(dot);}
  const platform=new THREE.Mesh(new THREE.BoxGeometry(5.5,.24,3.1),mat(0x263846,.72,.32));platform.position.set(0,.12,0);root.add(platform);
  const railMat=mat(0x607987,.8,.25),dark=mat(0x101b25,.75,.3),steel=mat(0x849ba4,.85,.22),cyan=mat(0x48d5c1,.55,.24,0x125d55),gold=mat(0xe7b968,.7,.23,0x53330c);
  function box(w,h,d,m,x,y,z,parent=root){const o=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);o.position.set(x,y,z);parent.add(o);return o;}
  // Conveyor with a real moving belt and rollers.
  box(3.4,.18,.86,dark,0,.36,-.55);conveyorBelt=box(3.15,.055,.72,mat(0x263b47,.4,.55),0,.48,-.55);
  for(const x of [-1.55,1.55]){const r=new THREE.Mesh(new THREE.CylinderGeometry(.13,.13,.82,24),steel);r.rotation.z=Math.PI/2;r.position.set(x,.49,-.55);root.add(r);rotors.push(r);}
  for(let x=-1.3;x<=1.3;x+=.24)box(.025,.012,.69,railMat,x,.516,-.55);
  box(3.55,.09,.08,railMat,0,.56,-.98);box(3.55,.09,.08,railMat,0,.56,-.12);
  // Press tower: layered machined metal, piston, head.
  const press=new THREE.Group();press.position.set(-1.85,.25,.75);root.add(press);
  box(.95,.18,1.05,dark,0,0,0,press);box(.78,1.1,.82,railMat,0,.62,0,press);box(.62,.84,.7,steel,0,.68,0,press);box(.86,.12,.92,dark,0,1.2,0,press);
  const piston=new THREE.Mesh(new THREE.CylinderGeometry(.13,.13,.62,24),gold);piston.position.set(0,1.05,0);press.add(piston);box(.55,.14,.6,cyan,0,.66,0,press);
  // Reactor: machined drum, glass core and rings.
  const reactor=new THREE.Group();reactor.position.set(1.6,.35,.72);root.add(reactor);
  const drum=new THREE.Mesh(new THREE.CylinderGeometry(.55,.62,1.15,48),steel);drum.position.y=.57;reactor.add(drum);
  const core=new THREE.Mesh(new THREE.CylinderGeometry(.27,.27,.8,32),new THREE.MeshPhysicalMaterial({color:0x66e8d7,metalness:.25,roughness:.12,emissive:0x1a9d8b,emissiveIntensity:2,transparent:true,opacity:.86}));core.position.y=.58;reactor.add(core);glows.push(core);
  for(const y of [.2,.9]){const tor=new THREE.Mesh(new THREE.TorusGeometry(.58,.055,12,48),gold);tor.rotation.x=Math.PI/2;tor.position.y=y;reactor.add(tor);}
  // Robotic arm assembled from real 3D primitives.
  const robot=new THREE.Group();robot.position.set(.05,.25,1.2);root.add(robot);
  const base=new THREE.Mesh(new THREE.CylinderGeometry(.42,.48,.22,32),dark);base.position.y=.11;robot.add(base);
  const shoulder=new THREE.Mesh(new THREE.SphereGeometry(.28,24,18),gold);shoulder.position.set(0,.55,0);robot.add(shoulder);
  const upper=box(.2,.9,.2,steel,0,.98,0,robot);upper.rotation.z=-.35;
  const joint=new THREE.Mesh(new THREE.SphereGeometry(.17,20,16),cyan);joint.position.set(.16,1.36,0);robot.add(joint);
  const fore=box(.16,.65,.16,railMat,.2,1.68,0,robot);fore.rotation.z=.28;
  const claw=box(.4,.12,.18,gold,.29,2.02,0,robot);rotors.push(claw);
  for(const x of [-.16,.16])box(.07,.3,.12,steel,.29+x,2.2,0,robot);
  // Crates and floating indicator lamps.
  for(let i=0;i<5;i++){const crate=box(.34,.32,.34,i%2?gold:cyan,-1.1+i*.52,.76,-.55);crate.rotation.y=i*.3;machineMeshes.push(crate);}
  for(let i=0;i<7;i++){const post=new THREE.Mesh(new THREE.CylinderGeometry(.035,.035,.5,12),i%2?gold:cyan);post.position.set(-2.3+i*.76,.9,-1.5);root.add(post);const lamp=new THREE.Mesh(new THREE.SphereGeometry(.075,16,12),new THREE.MeshBasicMaterial({color:i%2?0xe9bb6a:0x63e1ce}));lamp.position.set(post.position.x,1.2,-1.5);root.add(lamp);glows.push(lamp);}
  // Architectural light frame and distant backdrop.
  const frameMat=new THREE.MeshStandardMaterial({color:0x34515c,metalness:.8,roughness:.3});
  for(const x of [-2.5,2.5]){box(.09,3.6,.09,frameMat,x,1.75,-1.8);box(.09,3.6,.09,frameMat,x,1.75,1.7);}
  box(5.1,.09,.09,frameMat,0,3.5,-1.8);
  const halo=new THREE.Mesh(new THREE.TorusGeometry(1.5,.018,8,96),new THREE.MeshBasicMaterial({color:0x3e8b8d,transparent:true,opacity:.45}));halo.position.set(0,2.9,-1.75);scene.add(halo);
  const stars=new THREE.Group();scene.add(stars);for(let i=0;i<70;i++){const s=new THREE.Mesh(new THREE.SphereGeometry(.012+Math.random()*.018,8,6),new THREE.MeshBasicMaterial({color:i%3?0x8cbdbd:0xe4bb78,transparent:true,opacity:.5}));s.position.set((Math.random()-.5)*18,1+Math.random()*7,-5-Math.random()*8);stars.add(s);}
  const clock=new THREE.Clock();let t=0;
  function animate(){requestAnimationFrame(animate);const dt=Math.min(.05,clock.getDelta());t+=dt;rotors.forEach((r,i)=>{if(i<2)r.rotation.x+=dt*1.7;else r.rotation.y+=dt*.5;});root.rotation.y=Math.sin(t*.18)*.035;robot.rotation.y=Math.sin(t*.9)*.12;press.position.y=.25+Math.sin(t*2)*.025;piston.position.y=1.05+Math.max(0,Math.sin(t*2.1))*.08;conveyorBelt.material.map?.offset?.set(t*.35,0);machineMeshes.forEach((m,i)=>{m.position.x=-1.1+((i*.52+t*.35)%2.6);m.rotation.y+=dt*.35;});glows.forEach((g,i)=>{g.material.emissiveIntensity=1.4+Math.sin(t*2+i)*.35;});renderer.render(scene,camera);}
  animate();
  const resize=()=>{const w=host.clientWidth,h=host.clientHeight;if(!w||!h)return;camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h);renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.65));};
  if('ResizeObserver'in window)new ResizeObserver(resize).observe(host);else window.addEventListener('resize',resize);
  window.addEventListener('pagehide',()=>{renderer.dispose();});
  window.animateMachine=(i)=>{press.scale.setScalar(i===0?1.08:1);setTimeout(()=>press.scale.setScalar(1),180);};
  window.pulseMachine=()=>{root.scale.setScalar(1.015);setTimeout(()=>root.scale.setScalar(1),160);};
}
createScene();
window.animateMachine=window.animateMachine||(()=>{});window.pulseMachine=window.pulseMachine||(()=>{});
