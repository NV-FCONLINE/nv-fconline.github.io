/* 클럽 공간 밤하늘: 홈페이지 첫 장면과 같은 셰이더. 로그인 화면에서만 움직이고(불꽃 포함), 안쪽 화면은 한 장만 그려 두고 멈춘다. */
(() => {
  'use strict';
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches, PHONE = matchMedia('(max-width: 720px), (pointer: coarse)').matches, root = document.documentElement;
  const mk = (id) => { const c = document.createElement('canvas'); c.id = id; c.setAttribute('aria-hidden', 'true'); document.body.prepend(c); return c; };
  const FR = `
uniform vec2 R; uniform float T,D,H; uniform vec2 S,M; uniform vec4 F0,F1,F2; uniform vec3 C0,C1,C2; uniform vec4 Q;
float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*n(p);p=p*2.03+17.1;a*=.5;}return s;}
vec3 five(vec3 a,vec3 b,vec3 c,vec3 d,vec3 e,float t){t*=4.;return t<1.?mix(a,b,t):t<2.?mix(b,c,t-1.):t<3.?mix(c,d,t-2.):mix(d,e,clamp(t-3.,0.,1.));}
vec3 fl(vec2 p,vec4 f,vec3 c){float d=length(p-f.xy);return c*f.z*(exp(-d*3.4)*.55+exp(-d*13.)*.5);}
vec3 sky(vec2 p){
  float y=max(p.y,0.),k=clamp(D/.62,0.,1.);
  vec3 z=five(vec3(.022,.03,.105),vec3(.07,.07,.24),vec3(.25,.2,.44),vec3(.42,.6,.78),vec3(.5,.76,.9),k);
  vec3 o=five(vec3(.27,.045,.15),vec3(.66,.12,.2),vec3(1.,.47,.24),vec3(1.,.78,.58),vec3(.83,.93,.97),k);
  vec3 c=mix(o,z,pow(clamp(y/.72,0.,1.),mix(.52,.7,k)));
  float d=length(p-S),up=smoothstep(-.3,-.02,S.y);
  vec3 sun=mix(vec3(1.,.27,.12),vec3(1.,.93,.74),smoothstep(-.05,.36,S.y));
  c+=sun*up*(exp(-d*3.1)*.62+exp(-d*9.)*.5)*mix(1.,.45,smoothstep(.62,1.,D));
  vec2 dr=(p-S)/max(d,.001);float ray=n(dr*5.+vec2(T*.1,3.))*n(dr*13.+vec2(9.,-T*.08));
  c+=sun*up*ray*exp(-d*2.1)*1.15*smoothstep(.13,.3,d)*smoothstep(.38,.62,D)*mix(1.,.22,smoothstep(.6,.9,D));
  if(D<.34){vec2 g=p*vec2(190.);vec2 id=floor(g);float r=h(id);c+=step(.992,r)*smoothstep(.34,.0,length(fract(g)-.5+.4*(vec2(h(id+3.),h(id+7.))-.5)))*(.35+.9*h(id+1.7))*(.5+.5*sin(T*2.+r*90.))*(1.-D/.34)*smoothstep(.05,.3,y);}
  c=mix(c,mix(sun*1.06,vec3(1.,.97,.88),.35),smoothstep(.166,.16,d)*up);
  vec2 q=vec2(p.x*1.5,1.)/(y+.2);float cl=fbm(q*vec2(.9,1.7)+vec2(T*.03,T*.008));
  float al=smoothstep(.5,.82,cl)*smoothstep(.015,.14,y)*mix(.5,.9,k);
  vec3 lit=mix(o*.62+vec3(.02,.0,.05),vec3(1.),smoothstep(.5,1.,k)*.9)+sun*up*exp(-d*2.6)*.55;
  c=mix(c,lit,al*(1.-smoothstep(.17,.1,d)*.55));
  return c+(fl(p,F0,C0)+fl(p,F1,C1)+fl(p,F2,C2))*(1.+al*.9);
}
void main(){
  vec2 uv=gl_FragCoord.xy/R;float as=R.x/R.y;vec2 p=vec2((uv.x-.5)*as,uv.y-H);p.x+=M.x*.012;vec3 c;
  if(p.y>0.)c=sky(p);
  else{
    float dp=-p.y+.0008,Z=1./dp,X=p.x*Z;
    float w=n(vec2(X*1.6+T*.25,Z*2.6-T*.9))+.5*n(vec2(X*4.-T*.4,Z*6.+T*1.3))-.75;
    float rr=length(vec2(X-Q.x,Z-Q.y)),ring=sin((rr-Q.z*3.2)*7.)*exp(-abs(rr-Q.z*3.2)*2.2)*Q.w;w+=ring*1.5;
    float am=.012+dp*.34;
    c=sky(vec2(p.x+w*am*.5,dp*1.04+abs(w)*am*1.5));
    float fr=clamp(1.-dp*1.55,.35,1.);
    vec3 deep=mix(vec3(.02,.012,.06),vec3(.1,.36,.5),smoothstep(.35,.75,D));
    c=mix(deep,c,fr*.93);
    float gl=pow(n(vec2(X*7.,Z*16.-T*2.2)),7.)*exp(-abs(p.x-S.x)*5.5)*smoothstep(-.12,.1,S.y);c+=vec3(1.,.8,.55)*gl*3.2;
    vec2 P=vec2(X,Z)+w*.09;float aa=.03+Z*.0075,cd=abs(length(P-vec2(0.,6.2))-2.35);
    float ln=max(max(smoothstep(aa*1.7,aa*.5,cd),smoothstep(aa*1.7,aa*.5,abs(P.y-6.2))),smoothstep(.2,.12,length(P-vec2(0.,6.2))));
    ln*=smoothstep(26.,9.,abs(P.x)*1.6)*smoothstep(.0,.05,dp);
    c+=mix(vec3(.62,.8,1.),vec3(1.,.96,.9),smoothstep(.15,.45,D))*ln*mix(.42,.5,smoothstep(.2,.5,D))*smoothstep(-.02,.2,H);
  }
  c+=(h(gl_FragCoord.xy+T)-.5)*.018;
  gl_FragColor=vec4(pow(clamp(c,0.,1.),vec3(.94)),1.);
}`;
  const sky = mk('nightSky'); let gl = null, u = null;
  try { const o = { antialias: false, alpha: false, preserveDrawingBuffer: true }; gl = sky.getContext('webgl2', o) || sky.getContext('webgl', o); } catch { }
  if (gl) {
    const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); return x; }, pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}')); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, 'precision highp float;\n' + FR)); gl.linkProgram(pr);
    if (gl.getProgramParameter(pr, gl.LINK_STATUS)) {
      gl.useProgram(pr); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); 
      const a = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
      u = Object.fromEntries(['R', 'T', 'D', 'H', 'S', 'M', 'F0', 'F1', 'F2', 'C0', 'C1', 'C2', 'Q'].map((n) => [n, gl.getUniformLocation(pr, n)]));
    } else gl = null;
  }
  const flash = [0, 1, 2].map(() => ({ x: 0, y: 0, i: 0, c: [1, 1, 1] })); let fi = 0, login = false, raf = 0, last = 0, t = 8, acc = 0;
  const HOR = () => (login ? .2 : .1); // 수평선 높이(아래에서)
  function paint(dt) {
    if (!gl || gl.isContextLost()) return;
    const q = PHONE ? .8 : Math.min(devicePixelRatio, 1.25), w = Math.round(sky.clientWidth * q), h = Math.round(sky.clientHeight * q);
    if (sky.width !== w || sky.height !== h) { sky.width = w; sky.height = h; gl.viewport(0, 0, w, h); }
    gl.uniform2f(u.R, w, h); gl.uniform1f(u.T, t); gl.uniform1f(u.D, .03); gl.uniform1f(u.H, HOR()); gl.uniform2f(u.S, 0, -.42); gl.uniform2f(u.M, 0, 0); gl.uniform4f(u.Q, 0, 6, 9, 0);
    flash.forEach((f, i) => { f.i *= Math.exp(-dt * 2.6); gl.uniform4f(u['F' + i], f.x, f.y, f.i, 0); gl.uniform3fv(u['C' + i], f.c); });
    gl.drawArrays(gl.TRIANGLES, 0, 3); sky.classList.add('on');
  }
  /* 불꽃(로그인 화면) */
  const PAL = [['#ff5a63', [1, .3, .35]], ['#ffc76b', [1, .75, .4]], ['#fff1dc', [1, .92, .82]], ['#ff8f7a', [1, .5, .42]], ['#8fdcf2', [.45, .8, 1]]];
  let fc = null, cx = null, shells = [], parts = [], next = .4;
  function fire(dt) {
    if (!fc) { fc = mk('nightFire'); sky.after(fc); cx = fc.getContext('2d'); }
    const d = Math.min(devicePixelRatio, 1.5), W = innerWidth, H = innerHeight; if (fc.width !== Math.round(W * d) || fc.height !== Math.round(H * d)) { fc.width = Math.round(W * d); fc.height = Math.round(H * d); }
    cx.setTransform(d, 0, 0, d, 0, 0); cx.clearRect(0, 0, W, H); cx.globalCompositeOperation = 'lighter'; cx.lineCap = 'round';
    if ((next -= dt) < 0) { next = .7 + Math.random() * 1.1; const s = Math.random() < .5 ? -1 : 1, x = W / 2 + s * W * (.2 + Math.random() * .26); shells.push({ x0: x + (Math.random() - .5) * 60, x, y: H * (PHONE ? .07 + Math.random() * .2 : .12 + Math.random() * .34), t: 0 }); }
    const y0 = H * (1 - HOR());
    shells = shells.filter((s) => {
      s.t += dt; const e = 1 - (1 - Math.min(1, s.t / .85)) ** 2.2, b = Math.max(0, e - .05), at = (k) => [s.x0 + (s.x - s.x0) * k, y0 + (s.y - y0) * k]; cx.globalAlpha = .9; cx.strokeStyle = '#ffd9a0'; cx.lineWidth = 2; cx.beginPath(); cx.moveTo(...at(e)); cx.lineTo(...at(b)); cx.stroke();
      if (s.t < .85) return true;
      const c = PAL[Math.random() * PAL.length | 0], c2 = PAL[Math.random() * PAL.length | 0], n = PHONE ? 110 : 230, v = H * (.3 + Math.random() * .16), hex = Math.random() < .3, f = flash[fi++ % 3]; f.x = (s.x - W / 2) / H; f.y = 1 - s.y / H - HOR(); f.i = 1.2; f.c = c[1];
      for (let i = 0; i < n; i++) { let a = Math.random() * 6.283, r = Math.sqrt(1 - (Math.random() * 2 - 1) ** 2); if (hex) { a = i / n * 6.283; r = .8 / Math.cos(a % (Math.PI / 3) - Math.PI / 6); a += Math.PI / 3; } parts.push({ x: s.x, y: s.y, vx: Math.cos(a) * r * v, vy: Math.sin(a) * r * v, t: 0, l: 1.6 + Math.random() * .6, c: (i % 3 ? c : c2)[0] }); }
      return false;
    });
    const k = Math.exp(-dt * 1.9); parts = parts.filter((p) => { if ((p.t += dt) > p.l) return false; p.vx *= k; p.vy = p.vy * k + .16 * H * dt; p.x += p.vx * dt; p.y += p.vy * dt; const q = 1 - p.t / p.l; cx.globalAlpha = Math.min(1, q * 1.6); cx.strokeStyle = p.c; cx.lineWidth = 1 + q; cx.beginPath(); cx.moveTo(p.x, p.y); cx.lineTo(p.x - p.vx * .1, p.y - p.vy * .1); cx.stroke(); return true; });
  }
  function tick(now) { raf = 0; const dt = Math.min(.05, (now - last) / 1000 || .016); last = now; acc += dt; if (acc > .0145) { t += acc; paint(acc); fire(acc); acc = 0; } run(); }
  function run() { if (login && !RM && !document.hidden && !raf) raf = requestAnimationFrame(tick); }
  function sync() {
    const was = login; login = !!document.querySelector('.login'); root.classList.toggle('at-login', login);
    if (login) { if (!was) { last = performance.now(); paint(.016); } run(); }
    else { if (raf) { cancelAnimationFrame(raf); raf = 0; } shells = []; parts = []; flash.forEach((f) => { f.i = 0; }); if (fc) { fc.remove(); fc = null; } if (was || !sky.classList.contains('on')) paint(.016); }
  }
  new MutationObserver(sync).observe(document.getElementById('view'), { childList: true }); sync();
  document.addEventListener('visibilitychange', () => { last = performance.now(); run(); });
  let rt = 0; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (!raf) paint(.016); }, 120); });
})();
