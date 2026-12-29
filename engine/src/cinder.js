import {ward} from './ward.js'
// Adapted from supplied Cinderglass magic.js and util.js.
// RIGHT hand (with alternating L/R hand release feel): a crisp emerald arcane dart (#00FF66) wrapped in a controlled
// jade plasma plume, throwing targets on hit, plus a spherical star ward that ripples on impact.
// Clamped HDR intensity so emerald magic stays rich emerald rather than blowing out to white.
import * as T from 'three';
export const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
/** Frame-rate independent smoothing towards b. Higher k is faster. */
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
export const smooth = x => x * x * (3 - 2 * x);

/**
 * Repeatable random numbers. Each module makes its own stream, so changing how many
 * numbers one module draws never moves the city or the drones in another module's captures.
 */
export function makeRandom(name) {
  let s = 7;
  for (const c of name) s = (s * 31 + c.charCodeAt(0)) % 2147483647;
  const rand = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 8; i++) rand();
  return {rand, range: (a, b) => a + (b - a) * rand()};
}



const MAX_BOLTS = 39, TRAIL = 72, SPACING = .4, TRAIL_LIFE = .56;
const COOLDOWN = .28, SPEED = 178, DAMAGE = 1, PLUMES = 10, PLUME_REACH = 12;
const MOTES = 4200, FLARES = 150, LIVE = MAX_BOLTS + 4;
const SHIELD_RADIUS = 2.15;
const DRONE = 1, WARDEN = 2, VEHICLE = 3, WARDEN_STANDS = 1, WARDEN_FLUNG = 2, VEHICLE_TUMBLES = 3;
const GLOW = 0, STAR = 1, SHELL = 2, NEBULA = 3, SOOT = 4, SIGIL = 5, PLASMA = 6, SPLASH = 7;

// Controlled Emerald Palette: rich #00FF66 core & deep jade haze without white blowout
const ICE = new T.Color(.28, 1.45, .68), EMBER = new T.Color(.06, 1.35, .42), VIOLET = new T.Color(.02, .72, .30), MAGENTA = new T.Color(.05, 1.15, .45),
  PALE = new T.Color(.32, 1.38, .66), PINK = new T.Color(.10, 1.25, .52), BLACK = new T.Color(.006, .020, .010);

export function createMagic(ctx) {
  const {scene, camera, hero, player} = ctx, {rand, range} = makeRandom('magic-v5');
  const time = {value: 0}, noise = {value: noiseTexture(rand)};
  const a = V(), b = V(), c = V(), hand = V(), right = V(), up = V(), view = V(), q = new T.Quaternion();

  const handLight = new T.PointLight(0x00ff66, 0, 14, 1.8), burstLight = new T.PointLight(0x00ff66, 0, 30, 1.9);
  scene.add(handLight, burstLight);

  const motes = instanced(MOTES, {from: 4, fly: 4, look: 4, tint: 3}, moteMaterial(time));
  motes.mesh.renderOrder = 6;
  let nextMote = 0, moteFrom = MOTES, moteTo = 0;
  function mote(at, vx, vy, vz, life, size, col, drag, lift, streak) {
    const i = nextMote++ % MOTES, {from, fly, look, tint} = motes.data, j = i * 4;
    from[j] = at.x; from[j + 1] = at.y; from[j + 2] = at.z; from[j + 3] = ctx.time;
    fly[j] = vx; fly[j + 1] = vy; fly[j + 2] = vz; fly[j + 3] = life;
    look[j] = size; look[j + 1] = drag; look[j + 2] = lift; look[j + 3] = streak;
    tint[i * 3] = col.r; tint[i * 3 + 1] = col.g; tint[i * 3 + 2] = col.b;
    moteFrom = Math.min(moteFrom, i); moteTo = Math.max(moteTo, i + 1);
  }

  const flares = instanced(FLARES, {place: 4, shape: 4, tone: 4, move: 4}, flareMaterial(time, noise));
  flares.mesh.renderOrder = 4;
  let nextFlare = 0;
  function setFlare(i, at, kind, size, life, col, power, grow, seed, drift) {
    const {place, shape, tone, move} = flares.data, j = i * 4;
    place[j] = at.x; place[j + 1] = at.y; place[j + 2] = at.z; place[j + 3] = ctx.time;
    shape[j] = kind; shape[j + 1] = size; shape[j + 2] = life; shape[j + 3] = seed;
    tone[j] = col.r; tone[j + 1] = col.g; tone[j + 2] = col.b; tone[j + 3] = power;
    move[j] = drift ? drift.x : 0; move[j + 1] = drift ? drift.y : 0; move[j + 2] = drift ? drift.z : 0; move[j + 3] = grow;
  }
  const flare = (at, kind, size, life, col, power = 1, grow = 1, drift = null) =>
    setFlare(LIVE + nextFlare++ % (FLARES - LIVE), at, kind, size, life, col, power, grow, rand(), drift);

  const bolts = Array.from({length: MAX_BOLTS}, () => ({life: 0, age: 0, pos: V(0, -50, 0), vel: V(), kind: 0, target: V(), seed: rand()}));
  const path = new Float32Array(TRAIL * MAX_BOLTS * 4).fill(-99);
  const pathMap = new T.DataTexture(path, TRAIL, MAX_BOLTS, T.RGBAFormat, T.FloatType);
  const trails = new T.Mesh(trailGeometry(), trailMaterial(time, noise, pathMap));
  trails.frustumCulled = false; trails.renderOrder = 5;
  scene.add(trails);
  const look = V(), sideA = V(), sideB = V(), spot = V(), castOrigin = V(), fwd = V();

  const plumeSizes = {from: 4, axis: 4, form: 4}, plumeClock = {time, noise};
  const clouds = instanced(PLUMES, plumeSizes, cloudMaterial(plumeClock), new T.BoxGeometry(2, 2, 2));
  const ribbons = instanced(PLUMES, plumeSizes, ribbonMaterial(plumeClock), ribbonGeometry(), clouds.mesh.geometry);
  clouds.mesh.renderOrder = 4.2; ribbons.mesh.renderOrder = 5.2;
  let nextPlume = 0;
  function plume(at, dir, length, kind, radius, life) {
    const j = nextPlume++ % PLUMES * 4, {from, axis, form} = clouds.data;
    from[j] = at.x; from[j + 1] = at.y; from[j + 2] = at.z; from[j + 3] = ctx.time;
    axis[j] = dir.x; axis[j + 1] = dir.y; axis[j + 2] = dir.z; axis[j + 3] = length;
    form[j] = kind; form[j + 1] = radius; form[j + 2] = life; form[j + 3] = rand();
    for (const k in clouds.data) clouds.mesh.geometry.attributes[k].needsUpdate = true;
  }

  let next = 0, cooldown = 0, burstGlow = 0, burstPower = 0, burstFade = 5, eye = 0, castCount = 0;

  function fire() {

    const altLeft = (castCount++ % 2) === 1 && hero.sockets?.handL;
    player.castHand = altLeft ? -1 : 1;
    if (altLeft) hero.sockets.handL.getWorldPosition(castOrigin);
    else castOrigin.copy(hand);

    a.copy(ctx.aim).sub(castOrigin);
    const reach = a.length(); a.divideScalar(Math.max(.001,reach));
    // Cast a central lance and two flanking darts. Each has its own swept
    // contact test so the outer arcs cannot tunnel through nearby cover.
    for (const wing of [0,-1,1]) {
      const row = next++ % MAX_BOLTS, s = bolts[row];
      s.kind = wing; s.target.copy(ctx.aim);
      s.pos.copy(castOrigin); s.life = 3.5; s.age = 0;
      s.vel.copy(a).addScaledVector(right,.47*wing).addScaledVector(up,wing?.17:0)
         .normalize().multiplyScalar(SPEED);
      for (let i = 0; i < TRAIL; i++) writePoint(row, i, s.pos, ctx.time);
    }
    player.castT = 0; cooldown = COOLDOWN;

    // Procedural casting kickback along aim axis (-0.08m Z-equivalent impulse on player.vel)
    fwd.set(Math.sin(player.face), 0, Math.cos(player.face));
    player.vel.addScaledVector(fwd, -0.08 / Math.max(cooldown, 0.1));

    // Compact plume & tight muzzle flash so crosshair & objective diamond stay clearly visible
    const far = Math.min(PLUME_REACH, reach * .85);
    plume(castOrigin, a, far, 0, .24 + far * .032, .68);
    b.copy(castOrigin).addScaledVector(a, .14);
    flare(b, SPLASH, .46, .11, ICE, .75, 1.25, look.copy(a).multiplyScalar(3));
    flare(b, SIGIL, .58, .26, EMBER, .72, 1.45, a);

    // Cut muzzle particle count by ~60% (16 + 10 + 28 = 54 vs ~146 prior)
    sweep(castOrigin, a, 16, 8, 28, .34, .008, EMBER, .07, 4.8, -2, 1);
    sweep(castOrigin, a, 10, 6, 24, .42, .007, ICE, .11, 4.2, 0, 1);
    sweep(castOrigin, a, 28, 3, 22, .65, .007, PALE, .15, 3.8, .2, 0);
    ctx.sound('bolt');
  }

  function sweep(at, dir, n, slow, fast, life, size, col, wide, drag, lift, streak) {
    sideA.set(.1, 1, .07).cross(dir).normalize(); sideB.crossVectors(dir, sideA);
    for (let i = 0; i < n; i++) {
      const s = slow + (fast - slow) * Math.pow(rand(), 1.6), k = rand() * 6.2832, o = wide * Math.sqrt(rand()), x = Math.cos(k) * o - Math.sin(k) * wide * .5, y = Math.sin(k) * o + Math.cos(k) * wide * .5;
      spot.copy(at).addScaledVector(dir, rand() * s * .05).addScaledVector(sideA, Math.cos(k) * o * .35).addScaledVector(sideB, Math.sin(k) * o * .35);
      mote(spot, (dir.x + sideA.x * x + sideB.x * y) * s, (dir.y + sideA.y * x + sideB.y * y) * s, (dir.z + sideA.z * x + sideB.z * y) * s, life * range(.4, 1), size * range(.5, 1.4), col, drag, lift, streak);
    }
  }

  function writePoint(row, i, at, when) {
    const j = (row * TRAIL + i) * 4;
    path[j] = at.x; path[j + 1] = at.y; path[j + 2] = at.z; path[j + 3] = when;
  }

  function burst(s,enemy,drone) {
    s.life = 0;
    const at = s.pos, big = s.kind === VEHICLE ? 1.35 : 1;
    b.copy(s.vel).normalize();

    ctx.wreck(at, 2.6, 13, c.copy(b),enemy,s.kind,drone);
    if(s.kind){
      flare(at,SPLASH,1.15,.24,ICE,.76,1.28);
      sweep(at,b,22,4,16,.45,.012,EMBER,1,2,-5,1);
      return;
    }
    c.copy(b); if (c.y < .1) c.y = .1; c.normalize();
    plume(at, c, 1, 1, 1.9 * big, .78);
    flare(at, SPLASH, 1.7 * big, .35, ICE, .85, 1.35, look.copy(c).multiplyScalar(4));
    flare(at, SIGIL, 2.6 * big, .40, EMBER, .78, 1.8);
    for (let i = 0; i < 4; i++) {
      a.copy(c).multiplyScalar(range(1, 4)).add(look.set(range(-1, 1), range(0, 1.6), range(-1, 1)));
      flare(look.copy(at).addScaledVector(a, .3), SOOT, range(1.4, 2.6), range(1.0, 1.8), BLACK, .55, 1.8, a);
    }
    sweep(at, c, 54, 7, 30, .6, .013, EMBER, .5, 3.2, -9, 1);
    sweep(at, c, 20, 6, 24, .5, .010, PINK, .65, 3.4, -2, 1);
    sweep(at, c, 22, 6, 22, .45, .010, ICE, .5, 3.6, 0, 1);
    sweep(at, c, 95, 3, 18, 1.3, .013, PALE, .95, 2.8, .2, 0);
    if (at.y < 2.4) for (let i = 0; i < 50; i++) {
      const k = rand() * 6.2832, v = range(6, 24) * (1 + .6 * (Math.cos(k) * c.x + Math.sin(k) * c.z));
      mote(spot.set(at.x, range(.05, .22), at.z), Math.cos(k) * v, range(0, .5), Math.sin(k) * v, range(.4, .9), range(.009, .020), i % 3 ? PINK : ICE, 2.8, 0, 1);
    }
    light(a.copy(at).addScaledVector(c, -.9).setY(at.y + .6), 140 * big, 3);
    ctx.shake(.28); ctx.sound('boom', .45);
  }

  function light(at, power, fade) {
    if (burstGlow * burstPower > power) return;
    burstLight.position.copy(at); burstGlow = 1; burstPower = power; burstFade = fade;
  }

  function updateBolts(dt) {
    cooldown -= dt;
    if (player.magic && player.magicW > .55 && cooldown <= 0) fire();
    for (let row = 0; row < MAX_BOLTS; row++) {
      const s = bolts[row];
      if (s.life <= 0) { setFlare(row, s.pos, GLOW, 0, 0, EMBER, 0, 1, 0, null); continue; }
      s.life -= dt; s.age += dt;
      a.subVectors(s.target,s.pos);
      const distance=a.length(), step=SPEED*dt;
      if(s.kind){
        const k=distance<step*2?1:1-Math.exp(-dt*(12+165/Math.max(.01,distance)));
        s.vel.lerp(a.normalize().multiplyScalar(SPEED),k).normalize().multiplyScalar(SPEED);
      }
      const contact = ctx.contact(s.pos,s.vel,Math.min(dt,(distance+.05)/SPEED));
      if (contact) { s.pos.copy(contact.point); burst(s,contact.enemy,contact.drone); }
      else if(distance<=step){s.pos.copy(s.target);burst(s);}
      else s.pos.addScaledVector(s.vel, dt);
      const j = row * TRAIL * 4;
      for (let n = 0; n < 12; n++) {
        a.set(path[j + 4], path[j + 5], path[j + 6]);
        const gap = a.distanceTo(s.pos), k = SPACING / gap;
        if (gap <= SPACING) break;
        writePoint(row, 0, a.lerp(s.pos, k), path[j + 7] + (ctx.time - path[j + 7]) * k);
        path.copyWithin(j + 4, j, j + (TRAIL - 1) * 4);
      }
      writePoint(row, 0, s.pos, ctx.time);
      // Crisp emerald bolt head (reduced radius & clamped power so it never blows out to white)
      setFlare(row, s.pos, STAR, s.life > 0 ? .48 : 0, 0, EMBER, .55, 1, s.seed + Math.floor(ctx.time * 24) * .137, null);
      if (s.life > 0) for (let i = 0; i < 2; i++) {
        a.copy(s.pos).addScaledVector(s.vel, -dt * rand());
        const k = i ? 1.1 : 3.0;
        mote(a, s.vel.x * .10 + range(-k, k), s.vel.y * .10 + range(-k, k), s.vel.z * .10 + range(-k, k), range(.35, .85), range(.010, .022), i ? PALE : EMBER, 2.2, i ? .3 : -4, i ? 0 : .8);
      }
    }
    pathMap.needsUpdate = true;
  }

  let charge = 0, seep = 0;
  const coat = hero.materials.uniforms, rimWas = coat?.rimBDir.value.clone(), rimNear = V(.62, .26, -.74).normalize(), RIM = new T.Color(.35, 3.8, 1.45), tint = new T.Color();
  function updateHand(dt) {
    const activePalm = (player.magicW > .35 && player.castHand < 0 && hero.sockets?.handL)
      ? hero.sockets.handL.getWorldPosition(castOrigin)
      : hand;
    const want = Math.max(player.magicW, player.shieldW * .8, player.holdW * .6);
    charge = damp(charge, want < .03 ? 0 : want, 14, dt);
    const kick = Math.exp(-player.castT * 9), flick = .88 + .12 * Math.sin(ctx.time * 47) * Math.sin(ctx.time * 31);
    setFlare(MAX_BOLTS, activePalm, PLASMA, (.55 + .18 * kick) * charge, 0, PINK, (.38 + .16 * kick) * flick, 1, .37, null);
    setFlare(MAX_BOLTS + 1, activePalm, STAR, (.36 + .25 * kick) * charge, 0, PALE, .65 * flick, 1, Math.floor(ctx.time * 20) * .171, null);
    if (charge > .1) for (seep += dt * 20 * charge; seep > 1; seep--) {
      const k = rand() * 6.28, r = range(.10, .26);
      a.copy(activePalm).addScaledVector(right, Math.cos(k) * r).addScaledVector(up, Math.sin(k) * r);
      b.copy(right).multiplyScalar(-Math.sin(k) * 1.5).addScaledVector(up, Math.cos(k) * 1.5 + .4);
      mote(a, b.x, b.y, b.z, range(.25, .7), range(.006, .012), rand() < .4 ? EMBER : PALE, 2.2, .6, .4);
    }
    view.copy(camera.position).sub(activePalm).normalize();
    handLight.position.copy(activePalm).addScaledVector(view, -.25 - player.shieldW * .5); handLight.position.y += .15;
    handLight.intensity = charge * (10 + 28 * kick) * flick;
    if (coat) {
      const w = Math.min(1, Math.max(player.magicW, player.shieldW) * 1.1), hot = .75 + 1.1 * Math.exp(-player.castT * 5) * player.magicW;
      coat.rimB.value.lerp(tint.copy(RIM).multiplyScalar(hot), w); coat.rimBDir.value.copy(rimWas).lerp(rimNear, w).normalize();
      coat.rimA.value.multiplyScalar(1 - .45 * w); coat.key.value.multiplyScalar(1 - .6 * w);
      coat.edge.value.lerp(tint.copy(RIM).multiplyScalar(.26 * hot), w);
    }
    burstGlow *= Math.exp(-burstFade * dt);
    burstLight.intensity = burstGlow < .01 ? 0 : burstGlow * burstPower;
    eye = damp(eye, Math.max(player.magicW, player.shieldW), 5, dt);
    ctx.eye = eye;
  }

  const bubble=ward(scene,true), shield=bubble.shell;
  let flow=0;
  function updateShield(dt) {
    const open = player.shieldW;
    bubble.draw(ctx.time,open,Math.max(player.beamW,player.magicW));
    shield.position.copy(player.pos); shield.position.y += 1.2;
    shield.rotation.set(player.pitch * .5, player.yaw, 0, 'YXZ');
    if (open > .3 && player.shield) for (flow += dt * 24; flow > 1; flow--) {
      const k = rand() * 6.28;
      a.set(Math.cos(k) * .97, Math.sin(k) * .97, -.2).multiplyScalar(SHIELD_RADIUS).applyQuaternion(shield.quaternion);
      b.copy(a).normalize().multiplyScalar(range(.3, 1.1));
      a.add(shield.position);
      if (a.y > .05) mote(a, b.x, b.y + .5, b.z, range(.6, 1.4), range(.007, .016), rand() < .3 ? EMBER : PALE, 1.2, .5, 0);
    }
  }

  return {
    bolts, shield,
    get nextHand(){return castCount%2?-1:1},
    clear(){
      for(const bolt of bolts)bolt.life=0;
      path.fill(-99);pathMap.needsUpdate=true;
      cooldown=charge=burstGlow=castCount=0;
      ctx.time+=6;
    },
    block(point) {
      if (!player.shield) return false;
      a.copy(point).sub(shield.position);
      if (a.length() > SHIELD_RADIUS + .45) return false;
      a.normalize(); b.copy(a);
      a.applyQuaternion(q.copy(shield.quaternion).invert());
      bubble.hit(a);
      c.copy(shield.position).addScaledVector(b, SHIELD_RADIUS + .25);
      const calm = 1 / (1 + burstGlow * .7), small = burstGlow > .45 ? .6 : 1;
      view.copy(b);
      a.copy(view).multiplyScalar(.5); a.y += .9; a.addScaledVector(right, range(-.5, .5)).normalize();
      plume(c, a, 1, 1, 1.4 * small, .75);
      flare(c, SPLASH, 2.2 * small, .32, ICE, .9 * calm, 1.4, look.copy(a).multiplyScalar(2));
      for (let i = 0; i < 3; i++) flare(c, SOOT, range(.9, 1.5), range(.7, 1.1), BLACK, .45, 1.8, look.copy(a).multiplyScalar(range(.6, 2)).addScaledVector(right, range(-.6, .6)));
      sweep(c, a, 14, 3, 14, .55, .009, PINK, .75, 2.8, -3, 1);
      sweep(c, a, 9, 4, 16, .55, .010, EMBER, .65, 3, -9, 1);
      sweep(c, a, 45, 1, 8, 1.2, .010, PALE, 1.1, 2.4, .2, 0);
      light(a.copy(c).addScaledVector(view, -.75), 150, 2.6);
      ctx.shake(.2);
      ctx.sound('shield');
      return true;
    },
    update(dt) {
      time.value = ctx.time;
      right.set(1, 0, 0).applyQuaternion(camera.quaternion); up.set(0, 1, 0).applyQuaternion(camera.quaternion);
      hero.sockets.handR.getWorldPosition(hand);
      updateBolts(dt);
      updateShield(dt);
      updateHand(dt);
      for (const k in flares.data) flares.mesh.geometry.attributes[k].needsUpdate = true;
      for (const k in motes.data) {
        const t = motes.mesh.geometry.attributes[k];
        t.clearUpdateRanges();
        if (moteTo > moteFrom) { t.addUpdateRange(moteFrom * t.itemSize, (moteTo - moteFrom) * t.itemSize); t.needsUpdate = true; }
      }
      moteFrom = MOTES; moteTo = 0;
    },
  };

  function instanced(count, sizes, material, shape = new T.PlaneGeometry(2, 2), share = null) {
    const g = new T.InstancedBufferGeometry().copy(shape), data = {};
    g.instanceCount = count;
    for (const k in sizes) {
      if (share) { g.setAttribute(k, share.attributes[k]); continue; }
      data[k] = new Float32Array(count * sizes[k]);
      g.setAttribute(k, new T.InstancedBufferAttribute(data[k], sizes[k]).setUsage(T.DynamicDrawUsage));
    }
    const mesh = new T.Mesh(g, material);
    mesh.frustumCulled = false;
    scene.add(mesh);
    return {mesh, data};
  }
}

const GLOWING = {transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor};

function noiseTexture(rand) {
  const N = 256, out = new Uint8Array(N * N * 4);
  const layer = (cells) => {
    const grid = Float32Array.from({length: cells * cells}, rand);
    return (x, y) => {
      x = x / N * cells; y = y / N * cells;
      const i = Math.floor(x), j = Math.floor(y), s = v => v * v * (3 - 2 * v), u = s(x - i), v = s(y - j), at = (p, r) => grid[(r % cells) * cells + p % cells];
      return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
    };
  };
  const L = [4, 8, 16, 32, 64, 128].map(layer);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const n = L.map(f => f(x, y)), k = (y * N + x) * 4;
    out[k] = 255 * clamp((n[0] * .5 + n[1] * .27 + n[2] * .14 + n[3] * .09 - .5) * 1.5 + .5, 0, 1);
    out[k + 1] = 255 * clamp((n[2] * .45 + n[3] * .3 + n[4] * .15 + n[5] * .1 - .5) * 1.6 + .5, 0, 1);
    out[k + 2] = 255 * Math.pow(1 - Math.abs(n[1] * .6 + n[2] * .3 + n[3] * .1 - .5) * 2, 4);
    out[k + 3] = 255;
  }
  const t = new T.DataTexture(out, N, N);
  t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

// Clamped emerald temperature ramp: preserves vivid #00ff66 / jade tones without white blowout
const HEAT = `
vec3 heat(float h,vec3 mid){
  float c=clamp(h,0.,1.25);
  vec3 cool=vec3(.02,.58,.24),hot=vec3(.24,1.65,.78);
  vec3 o=mix(cool,mid*.82,smoothstep(.06,.38,c))*c;
  o=mix(o,hot*c,smoothstep(.42,.85,c));
  return min(o,vec3(.75,1.95,1.05));
}`;

function moteMaterial(time) {
  return new T.ShaderMaterial({
    uniforms: {time}, ...GLOWING,
    vertexShader: `attribute vec4 from,fly,look;attribute vec3 tint;uniform float time;varying vec2 u;varying vec3 col;varying float len,soft;
void main(){
  float age=time-from.w,k=age/max(fly.w,.001);u=position.xy;len=1.;col=vec3(0.);
  if(k<0.||k>=1.){gl_Position=vec4(2.,2.,2.,1.);return;}
  float d=look.y,e=exp(-d*age);
  float seed=fract(from.w*7.13+fly.x*3.7+fly.y*5.1);
  vec3 at=from.xyz+fly.xyz*(1.-e)/d;
  at.y+=look.z*age*age*.5;
  at+=vec3(sin(age*3.1+seed*40.),sin(age*2.7+seed*71.),cos(age*3.4+seed*23.))*.14*age*(1.-look.w);
  vec3 vel=fly.xyz*e;vel.y+=look.z*age;
  if(at.y<.04)at.y=.04;
  vec4 p=viewMatrix*vec4(at,1.);
  vec3 vv=mat3(viewMatrix)*vel;
  float size=max(look.x,-p.z*.0010);
  float dim=min(1.,look.x/size);
  float far=max(.1,-p.z),blur=clamp((1./far-.3)*.014,0.,.010)*(.5+seed)*far;
  soft=blur/(blur+size);dim*=mix(1.,.8,soft);size+=blur;
  vec2 dir=length(vv.xy)>.001?normalize(vv.xy):vec2(1.,0.);
  len=1.+look.w*length(vv.xy)*.016/size;
  vec2 o=dir*position.x*len+vec2(-dir.y,dir.x)*position.y;
  p.xy+=o*size*1.8;
  if(p.z>-.45){gl_Position=vec4(2.,2.,2.,1.);return;}
  float twinkle=.72+.28*sin(age*(14.+seed*22.)+seed*50.);
  col=min(tint*mix(1.,.3+.7*smoothstep(0.,.13,age),look.w)*(1.-k*k)*mix(twinkle,1.,look.w)*dim*dim*mix(1.2,.7,soft),vec3(.65,1.85,.95));
  gl_Position=projectionMatrix*p;
}`,
    fragmentShader: `varying vec2 u;varying vec3 col;varying float len,soft;
void main(){
  vec2 q=vec2(max(0.,abs(u.x)*len-(len-1.)),u.y);float r=length(q);
  float a=mix(smoothstep(.45,.25,r)+.18*max(0.,1.-r)*max(0.,1.-r),smoothstep(1.,.45,r),smoothstep(.2,.6,soft));
  if(a<.004)discard;
  float tail=len>1.5?smoothstep(-1.,.9,u.x):1.;
  gl_FragColor=vec4(min(col*a*tail,vec3(.75,1.95,1.05)),0.);
}`,
  });
}

function flareMaterial(time, noise) {
  return new T.ShaderMaterial({
    uniforms: {time, noise}, ...GLOWING,
    vertexShader: `attribute vec4 place,shape,tone,move;uniform float time;varying vec2 u;varying float k;varying vec3 info;varying vec4 c;varying vec2 near;
void main(){
  float age=time-place.w;k=shape.z>0.?age/shape.z:0.;u=position.xy;c=tone;info=vec3(shape.x,shape.w,shape.z);
  if(k<0.||k>=1.||shape.y<=0.){gl_Position=vec4(2.,2.,2.,1.);return;}
  vec4 p=viewMatrix*vec4(place.xyz+move.xyz*age,1.);
  float size=shape.y*.42*(shape.z>0.?mix(1.,move.w,1.-pow(1.-k,3.)):1.);
  float s=shape.x>4.5?.26+k*.5:shape.w*6.28;
  if(shape.x>6.5){vec2 w=(viewMatrix*vec4(move.xyz,0.)).xy;s=length(w)>.05?-atan(w.y,w.x):shape.w*6.28;info.z=length(w)>.05?1.:0.;}
  float cs=cos(s),sn=sin(s);
  vec2 o=mat2(cs,sn,-sn,cs)*position.xy*size;p.xy+=o;
  near=vec2(place.y+move.y*age+(vec4(o,0.,0.)*viewMatrix).y,-p.z);
  if(shape.x<2.5||abs(shape.x-4.5)<.6)p.z+=min(size*.35,-p.z*.3);
  gl_Position=projectionMatrix*p;
}`,
    fragmentShader: `varying vec2 u;varying float k;varying vec3 info;varying vec4 c;varying vec2 near;uniform sampler2D noise;uniform float time;${HEAT}
void splash(float s,float k,float f){
  vec2 w=vec2(textureLod(noise,u*.55+s*3.,0.).r,textureLod(noise,u.yx*.55+s*5.+.4,0.).r)-.5;
  vec2 q=u+w*.34;float r=length(q),a=atan(q.y,q.x)/6.28318;
  float lane=textureLod(noise,vec2(a*2.+s,s*7.+r*.05),0.).r,fine=textureLod(noise,vec2(a*5.+s*2.,s*3.+r*.22-k*.25),0.).g;
  float thread=textureLod(noise,vec2(a*4.+s,r*.42-k*.5+s),0.).b+.6*textureLod(noise,vec2(a*9.-s,r*.8-k*.8),0.).b;
  float lean=mix(1.,.62+.55*cos(a*6.28318)*.9,info.z);
  float reach=clamp((.14+1.05*pow(smoothstep(.28,.85,lane*.62+fine*.5),1.4))*lean,.10,.85);
  float x=r/reach,body=pow(max(0.,1.-x),1.45);
  float h=body*(.15+1.05*thread*smoothstep(.2,.65,fine))+exp(-r*r*95.)*.75+.25*exp(-r*9.)*(.4+fine);
  h*=c.a*f*(.5+.5*f)*smoothstep(1.,.8,length(u));
  gl_FragColor=vec4(heat(h,c.rgb),1.-exp(-h*2.2));
}
void plasma(float r,float s,float k,float f){
  float h=sqrt(max(0.,1.-r*r)),sum=0.,fog=0.,jit=fract(sin(dot(gl_FragCoord.xy,vec2(12.99,78.23)))*43758.5),flow=info.z>0.?k*info.z:time;
  for(int i=0;i<8;i++){
    vec3 p=vec3(u,mix(-h,h,(float(i)+jit)/8.));float d=length(p);
    vec2 w=p.xy*(.42-.14*k)+p.z*vec2(.19,-.13)+s*vec2(3.1,7.7);
    float n=texture2D(noise,w+vec2(flow*.05,-flow*.03)).r;
    float m=texture2D(noise,w*2.3+n*.34+p.z*vec2(-.22,.3)-flow*.06).g;
    float b=texture2D(noise,w*1.7+m*.22+flow*.04).b;
    float body=smoothstep(.24,.64,n*.95+m*.5-d*(.65+.3*k)-.08)*smoothstep(1.,.6,d);
    fog+=body;sum+=body*(.10+1.05*exp(-d*d*22.))*(.18+.85*m*m+2.1*b*b);
  }
  sum*=h*.55;fog*=h/8.;
  float lit=sum*c.a*f*(.35+.65*f);
  vec3 o=mix(vec3(.02,.58,.24),c.rgb,smoothstep(.0,.55,lit))*lit*.75+vec3(.12,1.45,.58)*lit*lit*.28;
  o=min(o,vec3(.75,1.95,1.05));
  float fade=smoothstep(-.1,.55,near.x)*smoothstep(.3,1.6,near.y);
  gl_FragColor=vec4(o*fade,min(.62,fog*.95)*min(1.,c.a)*f*fade);
}
void main(){
  float r=length(u),a=atan(u.y,u.x)/6.28318,kind=info.x,s=info.y,f=1.-k;if(r>1.)discard;
  if(kind>6.5){splash(s,k,f);return;}
  if(kind>5.5){plasma(r,s,k,f);return;}
  float soft=1.-r;vec3 o=vec3(0.);float cover=0.;
  if(kind<.5)o=c.rgb*(soft*soft*soft*.45+exp(-r*r*40.)*.25)*f*f;
  else if(kind<1.5){
    float n=texture2D(noise,vec2(a*1.+.5,s)).g,m=texture2D(noise,vec2(a*2.,s*3.+.3)).r;
    float reach=mix(.18,.88,smoothstep(.45,.95,n)*smoothstep(.2,.7,m))*mix(.75,1.,f);
    float needle=pow(max(0.,1.-r/reach),1.8)*smoothstep(.38,.75,n);
    float heart=exp(-r*r*120.)*.65;
    o=(c.rgb*(needle*1.1+exp(-r*9.)*.38)+vec3(.28,1.55,.72)*heart)*pow(f,1.6);
  }else if(kind<2.5){
    float n=texture2D(noise,vec2(a*3.+s,r*.55-k*.35)).g,w=texture2D(noise,u*.45+s).r;
    float fine=texture2D(noise,u*1.9+s*3.).g,R=.93-.10*w;
    float limb=smoothstep(R-.30,R,r)*smoothstep(R+.035,R,r);
    float tear=smoothstep(.36+k*.5,.66+k*.5,n*.45+w*.4+fine*.25);
    o=c.rgb*limb*tear*(.35+1.3*fine*fine)*f;
  }else if(kind<4.5){
    vec2 q=u*.33+s*vec2(3.1,7.7);
    vec2 w=vec2(texture2D(noise,q+time*.02).r,texture2D(noise,q.yx+.37-time*.016).r)-.5;
    float n=texture2D(noise,q+w*.55).r*.65+texture2D(noise,q*2.3+w*.8).g*.35;
    float d=smoothstep(.36+k*.3+r*.22,.82+k*.12,n+soft*.28)*smoothstep(1.,.35,r);
    if(kind<3.5){o=c.rgb*d*(.35+1.3*d*d)*f*smoothstep(0.,.08,k);cover=d*.10*f*c.a;}
    else{cover=d*f*smoothstep(0.,.12,k)*c.a;o=c.rgb*cover;gl_FragColor=vec4(o,cover);return;}
  }else{
    vec2 q=abs(u)/.96;float h=max(dot(q,vec2(.866,.5)),q.y);
    float seg=smoothstep(.40,.5,texture2D(noise,vec2(a*1.+s,s+k*.2)).g);
    float l=smoothstep(.045,.0,abs(h-.8))+.35*smoothstep(.16,.0,abs(h-.8))+.5*smoothstep(.03,.0,abs(h-.56))*seg;
    o=c.rgb*l*mix(seg,1.,.25)*f*f;
  }
  gl_FragColor=vec4(min(o*c.a,vec3(.75,1.95,1.05)),cover);
}`,
  });
}

function trailGeometry() {
  const ids = [], index = [];
  for (let bolt = 0; bolt < MAX_BOLTS; bolt++) for (const s of [4, 0]) for (let i = 0; i < TRAIL; i++) {
    const n = ids.length / 4;
    ids.push(i, bolt, s, -1, i, bolt, s, 1);
    if (i < TRAIL - 1) index.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(new Float32Array(ids.length / 4 * 3), 3));
  g.setAttribute('id', new T.Float32BufferAttribute(ids, 4));
  g.setIndex(index);
  return g;
}

function trailMaterial(time, noise, path) {
  return new T.ShaderMaterial({
    uniforms: {time, noise, path: {value: path}}, ...GLOWING,
    vertexShader: `attribute vec4 id;uniform sampler2D path;uniform float time;varying vec2 u;varying float k,strand,seed,flat1;
vec4 P(float i){return texelFetch(path,ivec2(int(clamp(i,0.,${TRAIL - 1}.)),int(id.y)),0);}
void main(){
  vec4 p=P(id.x),n=P(id.x-1.),m=P(id.x+1.);
  float age=time-p.w;k=age/${TRAIL_LIFE};strand=id.z;if(strand<.5)k*=2.3;u=vec2(p.w,id.w);seed=id.y*.171;
  vec3 d=n.xyz-m.xyz;float l=length(d);
  if(l<.0001||k>=1.5){gl_Position=vec4(2.,2.,2.,1.);return;}
  d/=l;
  vec3 x=normalize(cross(d,vec3(.13,1.,.07))),y=cross(d,x);
  vec3 at=p.xyz;float width;
  float puff=1.-exp(-age*7.);
  if(strand<.5)width=mix(.052,.018,min(1.,k))*smoothstep(-.02,.035,age);
  else width=.048+puff*.12;
  at+=vec3(sin(p.w*19.+seed*30.),cos(p.w*23.),sin(p.w*17.))*.07*puff;
  vec3 side=cross(d,normalize(cameraPosition-at));float sl=length(side);
  side=sl>.02?side/sl:x;
  flat1=strand<.5?1.:smoothstep(.12,.5,sl)*smoothstep(0.,.10,age);
  gl_Position=projectionMatrix*viewMatrix*vec4(at+side*id.w*width,1.);
}`,
    fragmentShader: `varying vec2 u;varying float k,strand,seed,flat1;uniform sampler2D noise;uniform float time;
void main(){
  float f=1.-k;if(f<=0.)discard;
  float e=1.-abs(u.y);vec3 o=vec3(0.);float cover=0.;
  if(strand<.5){
    float n=texture2D(noise,vec2(u.x*3.1-time*1.2,u.y*.16+seed)).g;
    float m=texture2D(noise,vec2(u.x*7.3-time*2.,u.y*.33+seed)).r;
    float body=smoothstep(k*.9+.12,k*.9+.42,e*.7+n*.45+m*.3-.18);
    float heat=clamp(f*1.25-(1.-e)*.45,0.,1.);
    o=mix(vec3(.02,.65,.24),mix(vec3(.08,1.55,.58),vec3(.32,1.85,.92),smoothstep(.65,1.1,heat)),smoothstep(.15,.6,heat))*body*(.25+heat)*(.55+.85*n*m*2.)*smoothstep(0.,.75,e);
    cover=smoothstep(0.,.75,e)*body*min(1.,f*1.8)*.92;
  }else{
    vec2 q=vec2(u.x*1.4,u.y*.22+seed);
    float n=texture2D(noise,q+vec2(0.,time*.05)).r*.6+texture2D(noise,q*2.3).g*.4;
    float d=smoothstep(.34+k*.35,.8,n*.75+e*.4)*smoothstep(0.,.5,e)*flat1;
    o=mix(vec3(.05,.88,.38),vec3(.02,.48,.22),smoothstep(0.,.6,k))*d*f*.52;cover=d*f*.08;
  }
  gl_FragColor=vec4(min(o,vec3(.75,1.95,1.05)),cover);
}`,
  });
}

const PLUME = `
float coneAt(float s){return mix(.11,1.,pow(clamp(s,0.,1.),.62));}
vec2 bend(float z,float age,float seed){return vec2(sin(z*1.15+seed*31.-age*3.),cos(z*.93+seed*17.+age*2.))*.15*min(1.,z*.35)*(1.+age*2.0);}`;

function cloudMaterial(uniforms) {
  return new T.ShaderMaterial({
    uniforms, ...GLOWING, side: T.FrontSide,
    vertexShader: `attribute vec4 from,axis,form;uniform float time;varying vec3 ray;flat varying vec3 eye,above;flat varying vec4 info;flat varying vec3 more;
void main(){
  float age=time-from.w,k=age/max(form.z,.001);
  if(k<0.||k>=1.){gl_Position=vec4(2.,2.,2.,1.);return;}
  vec3 Z=axis.xyz,X=normalize(cross(Z,vec3(.1,1.,.07))),Y=cross(Z,X);mat3 M=mat3(X,Y,Z);
  float L=axis.w,R=form.y;vec3 p=position;
  if(form.x<.5){float s=p.z*.5+.5;p=vec3(p.xy*R*1.2*mix(.4,1.,s),mix(-.1,L+.1,s));}
  else p*=R;
  vec3 w=from.xyz+M*p;
  eye=(cameraPosition-from.xyz)*M;ray=p-eye;above=vec3(X.y,Y.y,Z.y);
  info=vec4(age,k,form.w,form.x);more=vec3(L,R,0.);
  gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
  if(form.x>.5){vec4 c=projectionMatrix*viewMatrix*vec4(from.xyz,1.);gl_Position.z=c.z/c.w*gl_Position.w;}
}`,
    fragmentShader: `varying vec3 ray;flat varying vec3 eye,above;flat varying vec4 info;flat varying vec3 more;uniform sampler2D noise;${PLUME}
const int STEPS=20;
void main(){
  float age=info.x,k=info.y,seed=info.z,L=more.x,R=more.y;bool blow=info.w>.5;
  vec3 d=normalize(ray),lo=blow?vec3(-R):vec3(-R*1.2,-R*1.2,-.1),hi=blow?vec3(R):vec3(R*1.2,R*1.2,L+.1);
  vec3 a=(lo-eye)/d,b=(hi-eye)/d,n0=min(a,b),n1=max(a,b);
  float t0=max(max(n0.x,n0.y),max(n0.z,.35)),t1=min(n1.x,min(n1.y,n1.z)),fall=dot(d,above);
  if(fall<0.)t1=min(t1,-(cameraPosition.y-.03)/fall);
  if(t1<=t0)discard;
  float dt=(t1-t0)/float(STEPS),t=t0+dt*fract(sin(dot(gl_FragCoord.xy,vec2(12.99,78.23)))*43758.5);
  float T=1.,f=(1.-k)*(1.-.7*exp(-age*9.));vec3 o=vec3(0.);vec2 home=seed*vec2(3.1,7.7);
  float e=1.-exp(-age*8.);
  for(int i=0;i<STEPS;i++,t+=dt){
    vec3 p=eye+d*t,h;float r,s,hot,hold=1.,turn;
    if(blow){
      float l=length(p);vec3 u=p/max(l,.001);
      float S=R*(.22+.78*e)*mix(.30,1.,smoothstep(-.6,.8,u.z));
      r=l/S;if(r>1.)continue;
      h=p/S;turn=r*1.1+h.z*1.6+age*1.6+seed*40.;s=r;h+=(vec3(textureLod(noise,h.xy*.3+home,0.).r,textureLod(noise,h.yz*.3+home,0.).r,textureLod(noise,h.zx*.3+home,0.).r)-.5)*.75;
      hot=exp(-r*r*17.)*exp(-age*2.6);hold=.28+.9*smoothstep(.25,.8,r);
    }else{
      if(p.z<0.||p.z>L||p.z>age*${SPEED.toFixed(1)})continue;
      s=p.z/L;vec2 q=p.xy-bend(p.z,age,seed);float w=R*coneAt(s)*(1.+.3*k);
      r=length(q)/w;if(r>1.)continue;
      turn=p.z*.95+(1.-r)*1.4-age*4.+seed*40.;h=vec3(q/w,p.z*.42);
      hot=exp(-r*r*10.)*(1.-s*.85)*exp(-age*5.);hold=smoothstep(-.12,.3,s-k*k*1.1+.14);
    }
    float cs=cos(turn),sn=sin(turn);h.xy=mat2(cs,-sn,sn,cs)*h.xy;
    vec2 uv=h.xy*.21+h.z*vec2(.12,-.08)+home+age*vec2(-.10,.07);
    float n=textureLod(noise,uv,0.).r,m=textureLod(noise,uv*2.5+n*.32+h.z*.1,0.).g,g=textureLod(noise,uv*1.6+m*.17,0.).b;
    float fold=.5+.5*cos(atan(h.y,h.x)*2.+n*7.);
    float body=smoothstep(.42+.22*k,.76+.16*k,n*.6+m*.42+.16*(1.-r))*mix(.05,1.,fold*fold)*smoothstep(1.,.7,r)*hold;
    float soot=smoothstep(.42,.75,m*.6+(1.-fold)*.45)*smoothstep(1.,.55,r)*hold*smoothstep(0.,.25,k+s*.2);
    vec3 tone=mix(vec3(.04,1.35,.52),mix(vec3(.02,.95,.38),vec3(.10,1.75,.78),smoothstep(.5,.85,m+.3*(1.-r))),smoothstep(.28,.66,n+.35*hot-.35*(r-.5)));
    tone=mix(tone,vec3(.24,1.85,.88),clamp(hot*1.2,0.,1.));
    o+=T*dt*f*(tone*body*(.16+2.8*g*g)*(blow?2.5:4.2)+vec3(.25,1.85,.85)*hot*hot*(blow?1.8:1.2)+vec3(.01,.05,.02)*soot);
    T*=exp(-dt*(body*1.5+soot*1.9*sqrt(f)));
    if(T<.03)break;
  }
  if(!(dot(o,o)<1e6))discard;
  gl_FragColor=vec4(min(o*.78,vec3(.55,1.75,.88)),(1.-T)*min(.68,f*2.0));
}`,
  });
}

const STRANDS = 7, STRAND_POINTS = 40;
function ribbonGeometry() {
  const id = [], index = [];
  for (let s = 0; s < STRANDS; s++) for (let i = 0; i < STRAND_POINTS; i++) {
    const n = id.length / 3;
    id.push(i / (STRAND_POINTS - 1), s, -1, i / (STRAND_POINTS - 1), s, 1);
    if (i < STRAND_POINTS - 1) index.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(id, 3));
  g.setIndex(index);
  return g;
}

function ribbonMaterial(uniforms) {
  return new T.ShaderMaterial({
    uniforms, ...GLOWING,
    vertexShader: `attribute vec4 from,axis,form;uniform float time;varying vec2 u;varying vec3 info;flat varying vec3 tone;
${PLUME}
float rnd(float x){return fract(sin(x*91.7+form.w*437.)*4375.5);}
vec3 at(float s,float n,float age,float k){
  float L=axis.w,R=form.y,x=rnd(n),y=rnd(n+20.);
  if(form.x<.5){
    float z=s*L,w=R*coneAt(s)*(.14+.65*x)*(.75+.45*sin(z*1.3+y*30.-age*4.))*(1.+.4*k),g=n*2.4+form.w*40.+z*(.45+.6*y)*(x>.5?1.:-.7)-age*(3.+3.*x);
    return vec3(bend(z,age,form.w)+vec2(cos(g),sin(g))*w,z);
  }
  float l=s*R*(.5+.85*x)*(1.-exp(-age*9.)),c=mix(-.15,.95,sqrt(y)),g=n*2.4+form.w*40.+s*s*(.5+1.5*x)*(y>.4?1.:-1.)+age;
  float q=sqrt(1.-c*c);return vec3(cos(g)*q,sin(g)*q,c)*l;
}
void main(){
  float age=time-from.w,k=age/max(form.z,.001),s=position.x,n=position.y;
  if(k<0.||k>=1.){gl_Position=vec4(2.,2.,2.,1.);return;}
  vec3 Z=axis.xyz,X=normalize(cross(Z,vec3(.1,1.,.07))),Y=cross(Z,X);mat3 M=mat3(X,Y,Z);
  if(form.x<.5)s*=min(1.,age*${SPEED.toFixed(1)}/axis.w+.02);
  vec3 p=from.xyz+M*at(s,n,age,k),q=from.xyz+M*at(s+.015,n,age,k);
  p.y=max(p.y,.05);q.y=max(q.y,.05);
  vec3 side=normalize(cross(q-p,cameraPosition-p)+1e-5);
  float width=(.024+.045*rnd(n+7.))*(form.x<.5?.3+s:1.05-.75*s)*1.4;
  p+=side*position.z*width;
  u=vec2(s,position.z);info=vec3(k,rnd(n+3.),form.x);
  float c=mod(n,5.);tone=c<.5?vec3(.26,1.75,.82):c<2.5?vec3(.05,1.45,.58):c<3.5?vec3(.14,1.65,.72):vec3(.03,1.25,.48);
  if(form.x>.5)tone*=mix(.3,1.,smoothstep(1.5,2.6,form.y));
  if(form.x<.5)tone*=mix(1.,.15,smoothstep(.78,.96,abs(dot(normalize(cameraPosition-from.xyz),Z))));
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`,
    fragmentShader: `varying vec2 u;varying vec3 info;flat varying vec3 tone;uniform sampler2D noise;
void main(){
  float k=info.x,f=1.-k,e=abs(u.y);
  float n=texture2D(noise,vec2(u.x*.9+info.y-k*.35,info.y*7.+u.y*.02)).r,m=texture2D(noise,vec2(u.x*2.3-k*.6,info.y*3.+u.y*.05)).g;
  float live=smoothstep(.34+.35*k,.62+.3*k,n*.6+m*.45);
  float ends=info.z<.5?smoothstep(0.,.06,u.x)*smoothstep(1.,.82,u.x)*smoothstep(-.05,.25,u.x-k*.9+.1):smoothstep(.10,.45,u.x)*pow(clamp(1.-u.x,0.,1.),.6);
  float line=exp(-e*e*55.)*1.3+exp(-e*e*7.)*.18*(1.-e);
  vec3 o=(tone*line+vec3(.32,1.65,.78)*exp(-e*e*140.)*.45)*live*ends*pow(max(f,0.),1.3)*smoothstep(-.03,.16,k);
  gl_FragColor=vec4(min(o*.75,vec3(.75,1.95,1.05)),0.);if(!(dot(o,o)<1e6))discard;
}`,
  });
}
