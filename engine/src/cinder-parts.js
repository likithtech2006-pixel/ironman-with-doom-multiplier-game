// Geometry batching and rotor assembly adapted from the supplied Cinderglass util.js and army.js.
import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
export function kit() {
  const groups = new Map(), o = new T.Object3D();
  return {
    add(g, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
      o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.updateMatrix();
      const c = g.index ? g.toNonIndexed() : g.clone();
      for (const k of Object.keys(c.attributes)) if (!['position', 'normal', 'uv'].includes(k)) c.deleteAttribute(k);
      c.applyMatrix4(o.matrix);
      if (!groups.has(m)) groups.set(m, []);
      groups.get(m).push(c);
      return this;
    },
    geometries: () => [...groups].map(([m, list]) => [mergeGeometries(list), m]),
    bake(parent, shadow = true) {
      return this.geometries().map(([g, m]) => {
        const q = new T.Mesh(g, m);
        q.castShadow = q.receiveShadow = shadow;
        parent.add(q);
        return q;
      });
    },
  };
}

/** GLSL value noise: hash21(p), noise2(p), fbm2(p). */
export const NOISE = /* glsl */`
float hash21(vec2 p){return fract(sin(dot(p,vec2(12.99,78.23)))*43758.5);}
float noise2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x),mix(hash21(i+vec2(0,1)),hash21(i+vec2(1,1)),f.x),f.y);}
float fbm2(vec2 p){return noise2(p)*.5+noise2(p*2.1)*.3+noise2(p*4.3)*.2;}`;
export function buildDrone(k, mats) {
  const {shell, dark, glow, band} = mats;
  k.add(new T.OctahedronGeometry(.62, 0).scale(1.05, .7, 1.3), shell);                               // hull, deep enough to read as a body from below
  k.add(new T.SphereGeometry(.24, 10, 8), dark, 0, -.42, .25);                                      // sensor turret under the nose
  k.add(new T.BoxGeometry(.06, .5, .06), dark, 0, .5, -.35);                                         // aerial mast
  k.add(new T.OctahedronGeometry(.5, 0).scale(.9, .3, 1.1), dark, 0, -.13, -.05);                    // dark belly
  k.add(new T.BoxGeometry(.5, .07, .55).translate(0, 0, -.1), band, 0, .2, -.15, .08);                // red spine plate
  k.add(new T.BoxGeometry(.46, .12, .1), dark, 0, .02, .74);                                         // eye housing
  k.add(new T.BoxGeometry(.38, .06, .06), glow, 0, .03, .79);                                        // eye slit
  k.add(new T.CylinderGeometry(.045, .05, .62, 6).rotateX(Math.PI / 2), dark, 0, -.26, .38);          // slung gun
  k.add(new T.SphereGeometry(.09, 8, 6), glow, 0, -.26, .7);                                         // its muzzle lamp
  for (const s of [-1, 1]) for (const f of [-1, 1]) {
    k.add(new T.BoxGeometry(.9, .07, .16), dark, s * .62, .04, f * .42, 0, s * f * -.5, 0);         // arms
    k.add(new T.CylinderGeometry(.36, .33, .22, 16, 1, true), shell, s * 1.08, .06, f * .72);           // deep rotor duct
    k.add(new T.TorusGeometry(.35, .05, 5, 16).rotateX(Math.PI / 2), dark, s * 1.08, .17, f * .72);   // its lip
    k.add(new T.CylinderGeometry(.31, .31, .02, 14), dark, s * 1.08, .04, f * .72);                  // blur of the blades
    k.add(new T.BoxGeometry(.05, .04, .18), glow, s * 1.08 + s * .34, .06, f * .72);                 // nav lamp on the shroud
  }
}
