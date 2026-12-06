const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const ui = {
  health: document.getElementById('health'), hunger: document.getElementById('hunger'),
  thirst: document.getElementById('thirst'), stamina: document.getElementById('stamina'),
  time: document.getElementById('time'), weather: document.getElementById('weather'),
  items: document.getElementById('items'), prompt: document.getElementById('prompt')
};

let W = 0, H = 0, started = false, last = 0;
const player = { x: 0, y: 0, r: 10, angle: 0, health: 100, hunger: 78, thirst: 72, stamina: 100 };
const keys = {};
const joystick = { active: false, x: 0, y: 0 };
const inventory = { wood: 0, stone: 0, herb: 0, berry: 0, water: 0, bandage: 0 };
const resources = [];
const camps = [];
let rainTimer = 0;
let raining = false;

function resize() {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  W = innerWidth; H = innerHeight;
  canvas.width = W * dpr; canvas.height = H * dpr;
  canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
addEventListener('resize', resize); resize();

function hash(x, y) {
  let n = x * 374761393 + y * 668265263;
  n = (n ^ (n >> 13)) * 1274126177;
  return (n ^ (n >> 16)) >>> 0;
}
function rand(x, y) { return hash(x, y) / 4294967295; }

function generateResources() {
  resources.length = 0;
  for (let gx = -18; gx <= 18; gx++) {
    for (let gy = -18; gy <= 18; gy++) {
      const r = rand(gx, gy);
      if (r > .94) resources.push({ type: 'wood', x: gx * 42 + rand(gx + 3, gy) * 30, y: gy * 42 + rand(gx, gy + 5) * 30 });
      else if (r > .91) resources.push({ type: 'stone', x: gx * 42 + rand(gx + 7, gy) * 30, y: gy * 42 + rand(gx, gy + 9) * 30 });
      else if (r > .865) resources.push({ type: 'herb', x: gx * 42 + rand(gx + 11, gy) * 30, y: gy * 42 + rand(gx, gy + 13) * 30 });
      else if (r > .82) resources.push({ type: 'berry', x: gx * 42 + rand(gx + 17, gy) * 30, y: gy * 42 + rand(gx, gy + 19) * 30 });
    }
  }
}
generateResources();

function screenTransform(x, y) { return { x: W / 2 + x - player.x, y: H / 2 + y - player.y }; }

function update(dt) {
  if (!started) return;
  let dx = (keys.d || keys.ArrowRight ? 1 : 0) - (keys.a || keys.ArrowLeft ? 1 : 0) + joystick.x;
  let dy = (keys.s || keys.ArrowDown ? 1 : 0) - (keys.w || keys.ArrowUp ? 1 : 0) + joystick.y;
  const len = Math.hypot(dx, dy);
  if (len > 0) {
    dx /= len; dy /= len;
    const moving = true;
    const sprint = keys.ShiftLeft && player.stamina > 5;
    const speed = sprint ? 145 : 95;
    if (sprint) player.stamina -= dt * 14; else player.stamina = Math.min(100, player.stamina + dt * 8);
    player.x += dx * speed * dt;
    player.y += dy * speed * dt;
    player.angle = Math.atan2(dy, dx);
  } else player.stamina = Math.min(100, player.stamina + dt * 10);

  player.hunger = Math.max(0, player.hunger - dt * .24);
  player.thirst = Math.max(0, player.thirst - dt * .38);
  if (player.hunger === 0 || player.thirst === 0) player.health = Math.max(0, player.health - dt * 2.2);

  rainTimer -= dt;
  if (rainTimer <= 0) { raining = !raining; rainTimer = raining ? 25 : 45; ui.weather.textContent = raining ? 'Rain' : 'Humid'; }
  if (raining) player.thirst = Math.min(100, player.thirst + dt * .8);

  const nearest = getNearestResource();
  ui.prompt.textContent = nearest ? `E — Gather ${nearest.type}` : '';
  ui.prompt.classList.toggle('visible', !!nearest);

  updateUI();
}

function updateUI() {
  ui.health.value = player.health; ui.hunger.value = player.hunger;
  ui.thirst.value = player.thirst; ui.stamina.value = player.stamina;
  const elapsed = performance.now() / 1000 + 21600;
  const h = Math.floor((elapsed / 60) % 24); const m = Math.floor(elapsed % 60);
  ui.time.textContent = `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}`;
  const entries = Object.entries(inventory).filter(([,v]) => v > 0);
  ui.items.innerHTML = entries.length ? entries.map(([k,v]) => `<div class="slot">${icon(k)}<small>${v}</small></div>`).join('') : '<div class="slot"><small>empty</small></div>';
  document.querySelector('[data-craft="bandage"]').disabled = inventory.herb < 2;
  document.querySelector('[data-craft="camp"]').disabled = inventory.wood < 5;
}
function icon(k) { return { wood:'◢', stone:'◆', herb:'❧', berry:'●', water:'◉', bandage:'✚' }[k] || '?'; }

function getNearestResource() {
  let nearest = null, nearestDist = 38;
  for (const r of resources) {
    const d = Math.hypot(r.x - player.x, r.y - player.y);
    if (d < nearestDist) { nearest = r; nearestDist = d; }
  }
  return nearest;
}

function gather() {
  const r = getNearestResource();
  if (!r) return;
  inventory[r.type] = (inventory[r.type] || 0) + 1;
  resources.splice(resources.indexOf(r), 1);
  setTimeout(() => resources.push({ type: r.type, x: r.x + (Math.random()-.5)*80, y: r.y + (Math.random()-.5)*80 }), 25000);
}

addEventListener('keydown', e => { keys[e.key] = true; if (e.key.toLower() === 'e') gather(); });
addEventListener('keyup', e => keys[e.key] = false);

document.querySelectorAll('[data-craft]').forEach(button => button.addEventListener('click', () => {
  if (button.dataset.craft === 'bandage' && inventory.herb >= 2) {
    inventory.herb -= 2; inventory.bandage++; player.health = Math.min(100, player.health + 25);
  }
  if (button.dataset.craft === 'camp' && inventory.wood >= 5) {
    inventory.wood -= 5; camps.push({ x: player.x, y: player.y });
  }
  updateUI();
}));

document.getElementById('action').addEventListener('pointerdown', gather);
const joystickEl = document.getElementById('joystick');
const stick = document.getElementById('stick');
joystickEl.addEventListener('pointerdown', e => { joystick.active = true; joystickEl.setPointerCapture(e.pointerId); });
joystickEl.addEventListener('pointermove', e => {
  if (!joystick.active) return;
  const box = joystickEl.getBoundingClientRect();
  let x = e.clientX - (box.left + box.width/2), y = e.clientY - (box.top + box.height/2);
  const d = Math.hypot(x,y); if (d > 34) { x *= 34/d; y *= 34/d; }
  stick.style.transform = `translate(${x}px,${y}px)`; joystick.x = x/34; joystick.y = y/34;
});
joystickEl.addEventListener('pointerup', () => { joystick.active=false; joystick.x=0; joystick.y=0; stick.style.transform=''; });

document.getElementById('startButton').addEventListener('click', () => {
  document.getElementById('start').classList.add('hidden'); started=true; last=performance.now();
});

function drawGround() {
  ctx.fillStyle = '#17351f'; ctx.fillRect(0,0,W,H);
  const grid = 64;
  const ox = ((-player.x % grid) + grid) % grid - grid/2;
  const oy = ((-player.y % grid) + grid) % grid - grid/2;
  ctx.fillStyle = 'rgba(74,112,53,.18)';
  for (let gx = ox; gx < W + grid; gx += grid) {
    for (let gy = oy; gy < H + grid; gy += grid) {
      const wx = Math.floor((player.x + gx-W/2)/grid), wy = Math.floor((player.y + gy-H/2)/grid);
      if (rand(wx,wy) > .72) ctx.fillRect(gx,gy,grid,grid);
      ctx.fillStyle = 'rgba(98,130,65,.12)';
      ctx.beginPath(); ctx.arc(gx+rand(wx,wy+2)*grid, gy+rand(wx+3,wy)*grid, 1+rand(wx,wy)*2, 0, Math.PI*2); ctx.fill();
    }
  }
}

function draw() {
  drawGround();
  for (const r of resources) {
    const p = screenTransform(r.x,r.y); if (p.x < -30 || p.x > W+30 || p.y < -30 || p.y > H+30) continue;
    ctx.save(); ctx.translate(p.x,p.y);
    if (r.type === 'wood') { ctx.fillStyle='#5d3f25'; ctx.fillRect(-3,-12,6,24); ctx.fillStyle='#315632'; ctx.beginPath();ctx.arc(0,-10,10,0,7);ctx.fill(); }
    if (r.type === 'stone') { ctx.fillStyle='#7d8376'; ctx.beginPath();ctx.moveTo(-9,7);ctx.lineTo(-5,-7);ctx.lineTo(7,-5);ctx.lineTo(10,6);ctx.closePath();ctx.fill(); }
    if (r.type === 'herb') { ctx.strokeStyle='#76a95b'; ctx.lineWidth=3; for(let i=-1;i<=1;i++){ctx.beginPath();ctx.moveTo(0,8);ctx.quadraticCurveTo(i*5,0,i*8,-7);ctx.stroke();} }
    if (r.type === 'berry') { ctx.fillStyle='#263c28';ctx.beginPath();ctx.arc(0,3,9,0,7);ctx.fill();ctx.fillStyle='#813a54';for(let i=0;i<3;i++)ctx.fillRect(-5+i*5,-2,4,4); }
    ctx.restore();
  }
  for (const camp of camps) {
    const p = screenTransform(camp.x,camp.y); ctx.fillStyle='#5c3e25';ctx.fillRect(p.x-15,p.y-3,30,6);ctx.fillStyle='#c87932';ctx.beginPath();ctx.arc(p.x,p.y-4,7,0,7);ctx.fill();
  }
  ctx.save(); ctx.translate(W/2,H/2); ctx.rotate(player.angle);
  ctx.fillStyle='#b79a78'; ctx.beginPath();ctx.arc(0,0,player.r,0,Math.PI*2);ctx.fill();
  ctx.fillStyle='#26382b';ctx.fillRect(-7,-8,14,17);ctx.fillStyle='#7a5035';ctx.fillRect(5,-3,14,5); ctx.restore();

  if (raining) {
    ctx.strokeStyle='rgba(175,205,220,.24)'; ctx.lineWidth=1;
    for(let i=0;i<120;i++){const x=(i*47+performance.now()/20)%W,y=(i*73+performance.now()/8)%H;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x-4,y+12);ctx.stroke();}
  }
}

function loop(now) {
  const dt = Math.min(.05, (now-last)/1000 || 0); last=now;
  update(dt); draw(); requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
updateUI();
