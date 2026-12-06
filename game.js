import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';

const mount = document.querySelector('#game');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9bb7ad);
scene.fog = new THREE.FogExp2(0x9bb7ad, 0.00155);
const camera = new THREE.PerspectiveCamera(76, innerWidth / innerHeight, 0.1, 1800);
camera.rotation.order = 'YXZ';
camera.position.set(0, 2, 0);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.7));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
mount.appendChild(renderer.domElement);

const hemi = new THREE.HemisphereLight(0xc9e1d4, 0x252c1b, 1.65);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffe6bc, 2.2);
sun.position.set(-180, 260, 100);
scene.add(sun);

// Continuous terrain and deterministic vegetation make the jungle feel broad and explorable.
function noise(x, z) {
  return Math.sin(x * .011 + Math.sin(z * .009) * 1.8) * 4.2 +
    Math.sin(z * .019 + x * .004) * 2.5 +
    Math.sin(x * .003 + z * .006) * 7.5 +
    Math.sin(x * .041) * Math.sin(z * .038) * .75;
}
function terrainHeight(x, z) { return noise(x, z); }
const terrainGeo = new THREE.PlaneGeometry(1800, 1800, 170, 170);
terrainGeo.rotateX(-Math.PI / 2);
const pos = terrainGeo.attributes.position;
for (let i = 0; i < pos.count; i++) {
  const x = pos.getX(i), z = pos.getZ(i);
  pos.setY(i, terrainHeight(x, z));
}
terrainGeo.computeVertexNormals();
const ground = new THREE.Mesh(terrainGeo, new THREE.MeshStandardMaterial({ color: 0x52694a, roughness: 1, metalness: 0 }));
ground.receiveShadow = true;
scene.add(ground);

let seed = 81723;
function random() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
function foliageInstanced(geometry, material, count, scaleMin, scaleMax, radius, yOffset = 0) {
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const x = (random() - .5) * radius * 2, z = (random() - .5) * radius * 2;
    const s = scaleMin + random() * (scaleMax - scaleMin);
    dummy.position.set(x, terrainHeight(x, z) + yOffset * s, z);
    dummy.rotation.set(0, random() * Math.PI * 2, (random() - .5) * .12);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.castShadow = true; mesh.receiveShadow = true; scene.add(mesh);
  return mesh;
}
foliageInstanced(new THREE.CylinderGeometry(.28, .55, 9, 6), new THREE.MeshStandardMaterial({ color: 0x513a27, roughness: 1 }), 1150, .7, 1.8, 820, 4.5);
foliageInstanced(new THREE.IcosahedronGeometry(4.5, 1), new THREE.MeshStandardMaterial({ color: 0x25462d, roughness: 1 }), 1150, .75, 2.2, 820, 9);
foliageInstanced(new THREE.IcosahedronGeometry(2.4, 1), new THREE.MeshStandardMaterial({ color: 0x375837, roughness: 1 }), 750, .55, 1.6, 800, 1.8);
foliageInstanced(new THREE.IcosahedronGeometry(1.3, 0), new THREE.MeshStandardMaterial({ color: 0x6a7653, roughness: 1 }), 320, .5, 1.4, 790, .8);

// Winding stream, visible from high ground and useful for replenishing thirst.
const streamPoints = [];
for (let i = 0; i <= 80; i++) {
  const z = -720 + i * 18;
  const x = 170 + Math.sin(i * .14) * 95;
  streamPoints.push(new THREE.Vector3(x, terrainHeight(x, z) + .16, z));
}
const stream = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(streamPoints), 300, 5.5, 8, false), new THREE.MeshStandardMaterial({ color: 0x426e70, roughness: .28, metalness: .08, transparent: true, opacity: .88 }));
scene.add(stream);

// Low-poly mountain silhouettes give the forest a distant horizon.
const mountainMat = new THREE.MeshStandardMaterial({ color: 0x53695b, roughness: 1, flatShading: true });
for (let i = 0; i < 38; i++) {
  const angle = i / 38 * Math.PI * 2, radius = 930 + random() * 120;
  const h = 90 + random() * 160, r = 65 + random() * 90;
  const mountain = new THREE.Mesh(new THREE.ConeGeometry(r, h, 5), mountainMat);
  mountain.position.set(Math.cos(angle) * radius, h / 2 - 7, Math.sin(angle) * radius);
  mountain.rotation.y = random() * Math.PI;
  scene.add(mountain);
}

const player = { x: 0, z: 0, yaw: Math.PI, pitch: 0, health: 100, hunger: 78, thirst: 72, stamina: 100 };
const inventory = { berries: 0, herbs: 0, sticks: 0 };
const keys = Object.create(null);
const resources = [];
const camps = [];
let started = false, previous = performance.now(), worldMinutes = 360, rain = false, rainClock = 30, messageTimer = 0;
const ui = {
  health: document.querySelector('#health'), hunger: document.querySelector('#hunger'), thirst: document.querySelector('#thirst'), stamina: document.querySelector('#stamina'),
  clock: document.querySelector('#clock'), weather: document.querySelector('#weather'), prompt: document.querySelector('#prompt'), inventory: document.querySelector('#inventory'), message: document.querySelector('#message')
};

function addResource(type, x, z) {
  const color = { berry: 0x853d48, herb: 0x9cab61, stick: 0xb28a5d }[type];
  let mesh;
  if (type === 'stick') mesh = new THREE.Mesh(new THREE.CylinderGeometry(.09, .13, 1.35, 5), new THREE.MeshStandardMaterial({ color, roughness: 1 }));
  else mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(type === 'berry' ? .42 : .5, 1), new THREE.MeshStandardMaterial({ color, roughness: .9 }));
  mesh.position.set(x, terrainHeight(x, z) + (type === 'stick' ? .55 : .45), z);
  if (type === 'stick') mesh.rotation.z = Math.PI / 2.8;
  scene.add(mesh); resources.push({ type, mesh, x, z });
}
for (let i = 0; i < 220; i++) {
  const x = (random() - .5) * 1350, z = (random() - .5) * 1350;
  if (Math.hypot(x, z) < 18) continue;
  const type = random() < .44 ? 'berry' : random() < .52 ? 'herb' : 'stick';
  addResource(type, x, z);
}

const rainPositions = new Float32Array(900 * 3);
for (let i = 0; i < 900; i++) { rainPositions[i * 3] = (random() - .5) * 36; rainPositions[i * 3 + 1] = random() * 24; rainPositions[i * 3 + 2] = (random() - .5) * 36; }
const rainGeo = new THREE.BufferGeometry(); rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
const rainMesh = new THREE.Points(rainGeo, new THREE.PointsMaterial({ color: 0xc3d3d4, size: .075, transparent: true, opacity: .45 })); rainMesh.visible = false; scene.add(rainMesh);

function notify(text) {
  ui.message.textContent = text; ui.message.classList.add('show'); messageTimer = 2.2;
}
function updateInventory() {
  ui.inventory.innerHTML = `<span>● Berries ${inventory.berries}</span><span>❧ Herbs ${inventory.herbs}</span><span>◢ Sticks ${inventory.sticks}</span>`;
}
function nearestResource() {
  let closest = null, distance = 3.2;
  for (const resource of resources) {
    const d = Math.hypot(resource.x - player.x, resource.z - player.z);
    if (d < distance) { closest = resource; distance = d; }
  }
  return closest;
}
function gather() {
  const item = nearestResource();
  if (item) {
    inventory[item.type === 'stick' ? 'sticks' : item.type === 'herb' ? 'herbs' : 'berries']++;
    scene.remove(item.mesh); resources.splice(resources.indexOf(item), 1); updateInventory();
    notify(`Gathered ${item.type}`); return;
  }
  if (Math.hypot(player.x - 170, player.z) < 11) {
    player.thirst = Math.min(100, player.thirst + 28); notify('You drink from the stream'); return;
  }
  notify('Nothing to gather nearby');
}
function eat() {
  if (!inventory.berries) { notify('No berries in your pack'); return; }
  inventory.berries--; player.hunger = Math.min(100, player.hunger + 24); updateInventory(); notify('You eat a handful of berries');
}
function buildCamp() {
  if (inventory.sticks < 5) { notify('Need 5 sticks to build a camp'); return; }
  inventory.sticks -= 5; updateInventory();
  const fire = new THREE.Mesh(new THREE.ConeGeometry(.45, 1.2, 5), new THREE.MeshStandardMaterial({ color: 0xff8a36, emissive: 0xff4b10, emissiveIntensity: 1.4 }));
  fire.position.set(player.x, terrainHeight(player.x, player.z) + .65, player.z); scene.add(fire); camps.push(fire);
  notify('Campfire built — a little warmth in the wild');
}

function updateDayNight(dt) {
  worldMinutes = (worldMinutes + dt * 2.4) % 1440; // one full day in ten real minutes
  const hour = Math.floor(worldMinutes / 60), minute = Math.floor(worldMinutes % 60);
  ui.clock.textContent = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  const daylight = THREE.MathUtils.clamp((Math.sin((worldMinutes / 1440) * Math.PI * 2 - Math.PI / 2) + .16) * 1.1, .06, 1);
  const skyDay = new THREE.Color(0x9bb7ad), skyNight = new THREE.Color(0x111a26);
  const sky = skyNight.clone().lerp(skyDay, daylight);
  scene.background.copy(sky); scene.fog.color.copy(sky);
  hemi.intensity = .32 + daylight * 1.3; sun.intensity = .08 + daylight * 2.3;
  sun.color.set(daylight < .22 ? 0x8798c4 : 0xffe6bc);
  sun.position.set(Math.cos(worldMinutes / 1440 * Math.PI * 2) * 260, 80 + daylight * 250, Math.sin(worldMinutes / 1440 * Math.PI * 2) * 180);
  scene.fog.density = daylight < .2 ? .0022 : .00145;
}
function update(dt) {
  if (!started) return;
  const forward = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) + moveY;
  const side = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + moveX;
  const moving = Math.hypot(forward, side) > .08;
  const sprinting = moving && (keys.ShiftLeft || keys.ShiftRight) && player.stamina > 1;
  if (moving) {
    const speed = sprinting ? 10 : 5.2;
    const length = Math.hypot(forward, side) || 1;
    const f = forward / length, s = side / length;
    player.x += (Math.sin(player.yaw) * f + Math.cos(player.yaw) * s) * speed * dt;
    player.z += (Math.cos(player.yaw) * f - Math.sin(player.yaw) * s) * speed * dt;
    player.x = THREE.MathUtils.clamp(player.x, -870, 870); player.z = THREE.MathUtils.clamp(player.z, -870, 870);
  }
  player.stamina = THREE.MathUtils.clamp(player.stamina + (sprinting ? -22 : 13) * dt, 0, 100);
  player.hunger = Math.max(0, player.hunger - dt * .12);
  player.thirst = Math.max(0, player.thirst - dt * .2);
  if (player.hunger === 0 || player.thirst === 0) player.health = Math.max(0, player.health - dt * 1.2);
  camera.position.set(player.x, terrainHeight(player.x, player.z) + 1.72, player.z);
  camera.rotation.set(player.pitch, player.yaw, 0, 'YXZ');
  updateDayNight(dt);
  rainClock -= dt;
  if (rainClock <= 0) { rain = !rain; rainClock = rain ? 22 : 40; rainMesh.visible = rain; ui.weather.textContent = rain ? 'RAIN' : (worldMinutes > 1200 || worldMinutes < 300 ? 'NIGHT AIR' : 'HUMID'); }
  if (rain) {
    const p = rainGeo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let y = p.getY(i) - dt * 20;
      if (y < 0) y = 22;
      p.setY(i, y);
    }
    p.needsUpdate = true; rainMesh.position.set(player.x, terrainHeight(player.x, player.z), player.z);
    player.thirst = Math.min(100, player.thirst + dt * .06);
  }
  const item = nearestResource();
  const byStream = Math.hypot(player.x - 170, player.z) < 11;
  ui.prompt.textContent = item ? `E — gather ${item.type}` : byStream ? 'E — drink from stream' : '';
  ui.prompt.classList.toggle('visible', !!item || byStream);
  ui.health.value = player.health; ui.hunger.value = player.hunger; ui.thirst.value = player.thirst; ui.stamina.value = player.stamina;
  if (messageTimer > 0) { messageTimer -= dt; if (messageTimer <= 0) ui.message.classList.remove('show'); }
  if (player.health <= 0) { started = false; notify('You succumbed to the jungle. Refresh to try again.'); }
}

let moveX = 0, moveY = 0, stickPointer = null;
addEventListener('keydown', e => {
  keys[e.code] = true;
  if (['KeyW','KeyA','KeyS','KeyD','Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code)) e.preventDefault();
  if (e.code === 'KeyE' && !e.repeat) gather();
  if (e.code === 'KeyF' && !e.repeat) eat();
  if (e.code === 'KeyC' && !e.repeat) buildCamp();
});
addEventListener('keyup', e => { keys[e.code] = false; });
renderer.domElement.addEventListener('click', () => { if (started && matchMedia('(pointer:fine)').matches) renderer.domElement.requestPointerLock?.(); });
addEventListener('mousemove', e => {
  if (document.pointerLockElement === renderer.domElement) {
    player.yaw -= e.movementX * .0022;
    player.pitch = THREE.MathUtils.clamp(player.pitch - e.movementY * .002, -1.35, 1.35);
  }
});
let lookPointer = null, lastLookX = 0, lastLookY = 0;
renderer.domElement.addEventListener('pointerdown', e => { if (e.pointerType === 'touch') { lookPointer = e.pointerId; lastLookX = e.clientX; lastLookY = e.clientY; renderer.domElement.setPointerCapture(e.pointerId); } });
renderer.domElement.addEventListener('pointermove', e => {
  if (e.pointerId === lookPointer) {
    player.yaw -= (e.clientX - lastLookX) * .006;
    player.pitch = THREE.MathUtils.clamp(player.pitch - (e.clientY - lastLookY) * .005, -1.35, 1.35);
    lastLookX = e.clientX; lastLookY = e.clientY;
  }
});
renderer.domElement.addEventListener('pointerup', e => { if (e.pointerId === lookPointer) lookPointer = null; });
const base = document.querySelector('#stick-base'), stick = document.querySelector('#stick');
base.addEventListener('pointerdown', e => { stickPointer = e.pointerId; base.setPointerCapture(e.pointerId); moveStick(e); });
base.addEventListener('pointermove', e => { if (e.pointerId === stickPointer) moveStick(e); });
function moveStick(e) {
  const rect = base.getBoundingClientRect(); let x = e.clientX - (rect.left + rect.width / 2), y = e.clientY - (rect.top + rect.height / 2);
  const d = Math.hypot(x, y); if (d > 34) { x *= 34 / d; y *= 34 / d; }
  stick.style.transform = `translate(${x}px,${y}px)`; moveX = x / 34; moveY = -y / 34;
}
function releaseStick() { stickPointer = null; moveX = moveY = 0; stick.style.transform = ''; }
base.addEventListener('pointerup', releaseStick); base.addEventListener('pointercancel', releaseStick);
document.querySelector('#interact').addEventListener('pointerdown', gather);
document.querySelector('#start-button').addEventListener('click', () => {
  started = true; previous = performance.now(); document.querySelector('#start-screen').classList.add('hidden');
  if (matchMedia('(pointer:fine)').matches) renderer.domElement.requestPointerLock?.();
});
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); renderer.setPixelRatio(Math.min(devicePixelRatio, 1.7)); });

function frame(now) {
  const dt = Math.min(.05, (now - previous) / 1000); previous = now;
  update(dt); renderer.render(scene, camera); requestAnimationFrame(frame);
}
updateInventory(); requestAnimationFrame(frame);
