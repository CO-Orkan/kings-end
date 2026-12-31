// Moteur de gravure : la 3D est dessinée en tailles d'encre, puis imprimée en deux couleurs.
// Passe 1 : encre + aplat + géométrie. Passe 2 : contours, décalage d'impression, papier.
import * as THREE from '../vendor/three.js';

THREE.ColorManagement.enabled = false;

export const PALETTES = {
  H: { paper: '#f3c6c1', ink: '#3a0616', spot: '#e0364c' },
  D: { paper: '#f5d679', ink: '#141d4d', spot: '#ee7f1f' },
  C: { paper: '#bfe2c4', ink: '#07281f', spot: '#35a56b' },
  S: { paper: '#c5cdf0', ink: '#120f33', spot: '#5d64e6' },
  X: { paper: '#ead9f2', ink: '#260b33', spot: '#a94fd6' },
};

const NOISE = /* glsl */`
float hash(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float noise(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z); }
`;

/** Matériau gravé. Chaque sommet porte (ton, aplat, finesse des tailles). */
export function engraving({ backdrop = false } = {}) {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    side: THREE.DoubleSide,
    uniforms: {
      uCrack: { value: 0 }, uDissolve: { value: 0 }, uBack: { value: backdrop ? 1 : 0 },
      uLight: { value: new THREE.Vector3(-0.55, 0.62, 0.56).normalize() },
    },
    vertexShader: /* glsl */`
      in vec3 aInk; out vec3 vL, vN, vV, vInk; out float vZ;
      void main(){
        vL = position; vInk = aInk;
        mat4 M = modelMatrix;
        #ifdef USE_INSTANCING
          M = modelMatrix*instanceMatrix;
        #endif
        vec4 w = M*vec4(position,1.);
        vN = mat3(M)*normal; vV = cameraPosition-w.xyz;
        vec4 mv = viewMatrix*w; vZ = -mv.z; gl_Position = projectionMatrix*mv;
      }`,
    fragmentShader: /* glsl */`
      precision highp float;
      layout(location=0) out vec4 oInk; layout(location=1) out vec4 oGeo;
      in vec3 vL, vN, vV, vInk; in float vZ;
      uniform float uCrack, uDissolve, uBack; uniform vec3 uLight;
      ${NOISE}
      float hatch(float c, float d){
        float w = fwidth(c)*1.4, f = abs(fract(c)-.5)*2.;
        float line = 1.-smoothstep(d-w, d+w, f);
        return mix(line, d, smoothstep(.55,1.3,w))*smoothstep(.05,.12,d);
      }
      float crackAt(vec3 p){
        vec3 i=floor(p), f=fract(p); float a=9., b=9.;
        for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++) for(int z=-1;z<=1;z++){
          vec3 g=vec3(x,y,z), o=vec3(hash(i+g),hash(i+g+7.3),hash(i+g+13.1));
          float d=length(g+o-f); if(d<a){b=a;a=d;} else if(d<b) b=d; }
        return b-a;
      }
      void main(){
        vec3 N = normalize(vN), V = normalize(vV); if(dot(N,V)<0.) N=-N;
        float lit = smoothstep(-.45, .95, dot(N,uLight));
        float rim = pow(1.-max(dot(N,V),0.),2.5)*smoothstep(.1,.8,N.x);
        float dark = clamp(1.-lit-rim*.7+vInk.x, 0., 1.);
        float freq = vInk.z;
        float wob = (noise(vL*min(3.5,freq*.3))-.5)*min(.7,freq*.07);
        float ink = hatch((vL.y+vL.z*.28)*freq+wob, dark);
        if(dark>.5) ink = max(ink, hatch((vL.x*.75+vL.y*.6)*freq*.9+wob, (dark-.5)*1.5));
        ink = max(ink, smoothstep(.93,.98,dark));
        float shine = smoothstep(.93,.97,dot(reflect(-uLight,N),V));
        float spot = vInk.y*(1.-shine);
        ink *= 1.-shine;
        if(uCrack>0.){
          float reach = smoothstep(.12,-.05, noise(vL*1.1+4.)-uCrack*.95);
          float e = crackAt(vL*2.1+noise(vL*6.)*.25);
          ink = max(ink, reach*(1.-smoothstep(.05*uCrack+.012,.05*uCrack+.03,e)));
        }
        if(uDissolve>0.){
          float n = noise(vL*4.)*.6+noise(vL*15.)*.4;
          if(n<uDissolve*1.05) discard;
          ink = max(ink, step(n, uDissolve*1.05+.07));
        }
        // Le décor est tiré dans la seconde encre, pour détacher la figure.
        oInk = uBack>.5 ? vec4(0., max(ink*.62, spot*.4), 0., 1.) : vec4(ink, spot, 1., 1.);
        oGeo = vec4(N*.5+.5, vZ);
      }`,
  });
}

export class Press {
  constructor(renderer) {
    this.renderer = renderer;
    this.palette = { paper: new THREE.Color(), ink: new THREE.Color(), spot: new THREE.Color() };
    this.post = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false,
      uniforms: {
        tInk: { value: null }, tGeo: { value: null }, uRes: { value: new THREE.Vector2() }, uPx: { value: 1 },
        uPaper: { value: this.palette.paper }, uInk: { value: this.palette.ink }, uSpot: { value: this.palette.spot },
        uShift: { value: 1 }, uFlash: { value: 0 },
        // Effets de coup : onde de choc, lignes de vitesse, entailles, négatif.
        uHit: { value: new THREE.Vector2(0.5, 0.55) }, uWave: { value: new THREE.Vector2(0, 0) }, uLines: { value: 0 }, uSeed: { value: 0 }, uNeg: { value: 0 },
        uCut: { value: Array.from({ length: 6 }, () => new THREE.Vector4()) }, uCutSize: { value: new THREE.Vector2(0.5, 0.02) },
      },
      vertexShader: 'out vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }',
      fragmentShader: /* glsl */`
        precision highp float; in vec2 vUv; out vec4 o;
        uniform sampler2D tInk, tGeo; uniform vec2 uRes; uniform float uPx, uShift, uFlash; uniform vec3 uPaper, uInk, uSpot;
        uniform vec2 uHit, uWave, uCutSize; uniform float uLines, uSeed, uNeg; uniform vec4 uCut[6];
        ${NOISE}
        void main(){
          vec2 asp = vec2(uRes.x/uRes.y, 1.), hp = (vUv-uHit)*asp; float hd = length(hp); vec2 hn = hp/max(hd,.001);
          float wave = uWave.y*exp(-pow((hd-uWave.x)/.05,2.));
          vec2 px = uPx/uRes, q = vUv*uRes/uPx;
          vec2 wob = vec2(noise(vec3(q*.06,1.)), noise(vec3(q*.06,9.)))-.5;
          vec2 uv = vUv+wob*px*1.6-hn/asp*wave*.055;
          float r = .95+.7*noise(vec3(q*.02,3.));
          vec4 c = texture(tGeo,uv);
          vec4 a = texture(tGeo,uv+vec2(px.x*r,0.)), b = texture(tGeo,uv-vec2(px.x*r,0.));
          vec4 d = texture(tGeo,uv+vec2(0.,px.y*r)), e = texture(tGeo,uv-vec2(0.,px.y*r));
          float z = max(abs(a.a+b.a-2.*c.a), abs(d.a+e.a-2.*c.a))/max(c.a,.1);
          float n = max(distance(a.rgb,b.rgb), distance(d.rgb,e.rgb));
          float edge = max(smoothstep(.007,.016,z), smoothstep(.42,.75,n));
          float front = max(texture(tInk,uv).b, max(max(texture(tInk,uv+vec2(px.x*2.,0.)).b, texture(tInk,uv-vec2(px.x*2.,0.)).b), max(texture(tInk,uv+vec2(0.,px.y*2.)).b, texture(tInk,uv-vec2(0.,px.y*2.)).b)));
          float ink = max(texture(tInk,uv).r, edge*front);
          float spot = max(texture(tInk, uv+vec2(1.7,-1.2)*px*uShift).g, edge*(1.-front)*.8);
          // Front de l'onde, tiré en encre et cassé par le grain.
          ink = max(ink, step(abs(hd-uWave.x), .007*uWave.y)*step(.35, noise(vec3(hn*9.,uSeed))));
          // Lignes de vitesse : elles s'épaississent vers les bords.
          if(uLines>0.){
            float n1 = noise(vec3(hn*15.,uSeed)), reach = smoothstep(mix(1.1,.3,uLines), 1.15, hd+.12*noise(vec3(hn*30.,uSeed+4.)));
            ink = max(ink, smoothstep(0.,.03, reach*.62-n1));
          }
          float grain = noise(vec3(q*.9,5.)), fibre = noise(vec3(q*vec2(.05,.4),2.));
          spot *= 1.-.55*smoothstep(.72,.95,grain);
          ink *= 1.-.45*smoothstep(.86,1.,grain);
          vec3 P = mix(uPaper,uInk,uNeg), K = mix(uInk,uPaper,uNeg);
          vec3 col = P*(1.-.035*fibre-.02*grain);
          col = mix(col, uSpot, clamp(spot+uFlash*(1.-spot)*.75,0.,1.));
          col = mix(col, K, clamp(ink,0.,1.));
          // Entailles : un trait de papier vif, bordé d'encre. uCut = (angle, décalage, tête, queue).
          for(int i=0;i<6;i++){
            vec4 s = uCut[i]; if(s.z<=s.w) continue;
            float ca=cos(s.x), sa=sin(s.x); vec2 l = vec2(hp.x*ca+hp.y*sa, -hp.x*sa+hp.y*ca-s.y);
            l.y += l.x*l.x*.22; float t = l.x/uCutSize.x*.5+.5;
            float body = smoothstep(s.w,s.w+.12,t)*(1.-smoothstep(s.z-.06,s.z,t))*sin(3.1416*clamp(t,0.,1.));
            float w = uCutSize.y*body*(1.+.3*(noise(vec3(l.x*22.,s.x,uSeed))-.5)), a = abs(l.y);
            if(body>0.){ col = mix(col, K, 1.-smoothstep(w*1.55,w*1.55+.0025,a)); col = mix(col, mix(P,uSpot,step(w*.55,a)), (1.-smoothstep(w,w+.002,a))*step(.0005,w)); }
          }
          o = vec4(col,1.);
        }`,
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.post);
    this.quad.frustumCulled = false;
    this.flat = new THREE.Scene().add(this.quad);
    this.cam = new THREE.Camera();
    this.plate = this.#makePlate(4, 4);
  }

  #makePlate(w, h) {
    return new THREE.WebGLRenderTarget(w, h, {
      count: 2, samples: 4, type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    });
  }

  setPalette(p) { for (const k in this.palette) this.palette[k].set(p[k]); }
  mixPalette(p, t) { const c = new THREE.Color(); for (const k in this.palette) this.palette[k].lerp(c.set(p[k]), t); }

  print(scene, camera, { plate = this.plate, out = null, w, h, px }) {
    if (plate.width !== w || plate.height !== h) plate.setSize(w, h);
    const r = this.renderer, u = this.post.uniforms;
    r.setRenderTarget(plate);
    r.setClearColor(0x000000, 0);
    r.clear();
    r.render(scene, camera);
    u.tInk.value = plate.textures[0];
    u.tGeo.value = plate.textures[1];
    u.uRes.value.set(w, h);
    u.uPx.value = px;
    r.setRenderTarget(out);
    r.render(this.flat, this.cam);
    r.setRenderTarget(null);
  }

  /** Tire une petite épreuve et la renvoie en canvas (illustrations de cartes). */
  proof(scene, camera, palette, w, h, px) {
    const keep = Object.fromEntries(Object.entries(this.palette).map(([k, c]) => [k, c.clone()]));
    const flash = this.post.uniforms.uFlash.value;
    this.post.uniforms.uFlash.value = 0;
    this.small ??= this.#makePlate(w, h);
    this.sheet ??= new THREE.WebGLRenderTarget(w, h);
    if (this.sheet.width !== w || this.sheet.height !== h) this.sheet.setSize(w, h);
    this.setPalette(palette);
    this.print(scene, camera, { plate: this.small, out: this.sheet, w, h, px });
    for (const k in keep) this.palette[k].copy(keep[k]);
    this.post.uniforms.uFlash.value = flash;
    const buf = new Uint8Array(w * h * 4);
    this.renderer.readRenderTargetPixels(this.sheet, 0, 0, w, h, buf);
    const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
    const img = new ImageData(w, h);
    for (let y = 0; y < h; y++) img.data.set(buf.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    canvas.getContext('2d').putImageData(img, 0, 0);
    return canvas;
  }
}
