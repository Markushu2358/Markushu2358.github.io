import { CourtRenderer } from './projection.js';
import { rigAt, opponentAt, ballAt, samplePose, add, sub, mul, unit, cross, mix3, smooth, clamp } from './motion.js';

const CAMERAS = {
  hero: { azimuth: .64, elevation: .24, distance: 6.8, fov: 42 },
  side: { azimuth: Math.PI / 2, elevation: .13, distance: 7.4, fov: 42 },
  court: { azimuth: .18, elevation: .72, distance: 35, fov: 47 },
  top: { azimuth: 0, elevation: 1.47, distance: 33, fov: 47 },
};

export class SkillRenderer extends CourtRenderer {
  constructor(canvas) {
    super(canvas);
    this.view = 'hero';
    this.orbit = { x: 0, y: 0, zoom: 1 };
    this.metrics = {};
    let drag = null;
    canvas.addEventListener('pointerdown', e => {
      drag = [e.clientX, e.clientY];
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', e => {
      if (!drag) return;
      this.orbit.x -= (e.clientX - drag[0]) * .009;
      this.orbit.y = clamp(this.orbit.y + (e.clientY - drag[1]) * .007, -.6, .8);
      drag = [e.clientX, e.clientY];
      this.onChange?.();
    });
    const stop = () => { drag = null; };
    canvas.addEventListener('pointerup', stop);
    canvas.addEventListener('pointercancel', stop);
    canvas.addEventListener('wheel', e => {
      e.preventDefault();
      this.orbit.zoom = clamp(this.orbit.zoom * Math.exp(e.deltaY * .001), .6, 2);
      this.onChange?.();
    }, { passive: false });
  }

  setView(view) {
    this.view = view;
    this.orbit = { x: 0, y: 0, zoom: 1 };
  }

  cameraFor(skill, time) {
    const c = CAMERAS[this.view];
    const root = samplePose(skill.id, time).root;
    let target = [root[0], 1.05, root[2]];
    if (skill.id === 'counter') target = [1.5, .95, -11.8];
    if (skill.id === 'baseline') target = [root[0], 1.25, root[2] + .15];
    if (skill.id === 'serve') target = [-1.3, 1.45, -11.6];
    if (this.view === 'court' || this.view === 'top') target = [0, 0, -.5];
    const aspect = this.width / this.height;
    const distance = (skill.id === 'counter' && this.view !== 'court' && this.view !== 'top' ? 10.5 : c.distance) * this.orbit.zoom * Math.max(1, 1.4 / aspect);
    const a = c.azimuth + this.orbit.x, elevation = clamp(c.elevation + this.orbit.y, .05, 1.52);
    const offset = [Math.sin(a) * Math.cos(elevation), Math.sin(elevation), Math.cos(a) * Math.cos(elevation)];
    return { eye: add(target, mul(offset, distance)), target, fov: c.fov };
  }

  capsule(a, b, radius, color, outline = '#0e211d') {
    const pa = this.project(a), pb = this.project(b);
    if (!pa || !pb) return;
    const size = Math.max(1.4, radius * this.focal / ((pa.depth + pb.depth) / 2) * 2);
    const { ctx } = this;
    ctx.save(); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y);
    ctx.strokeStyle = outline; ctx.lineWidth = size + 1.8; ctx.stroke();
    ctx.strokeStyle = color; ctx.lineWidth = size; ctx.stroke();
    ctx.restore();
  }

  drawRig(rig, color, skeleton = false, muted = false) {
    const { ctx } = this;
    this.groundRing(rig.root, .4, muted ? '#739f9a44' : `${color}66`, 1);
    this.polygon([[rig.root[0] - .35, .012, rig.root[2] - .24], [rig.root[0] + .35, .012, rig.root[2] - .24], [rig.root[0] + .35, .012, rig.root[2] + .24], [rig.root[0] - .35, .012, rig.root[2] + .24]], '#0b1e1960');
    const limb = muted ? '#799b99' : '#d9e5d2';
    const shorts = muted ? '#4c6c69' : '#365646';
    const shoes = muted ? '#93a8a0' : '#e4eddc';
    const skin = muted ? '#9caf9e' : '#d9b99a';
    const segments = [
      [rig.rhip, rig.rk, .085, shorts], [rig.lhip, rig.lk, .085, shorts],
      [rig.rk, rig.rf, .055, limb], [rig.lk, rig.lf, .055, limb],
      [rig.rs, rig.re, .059, color], [rig.re, rig.rh, .043, skin],
      [rig.ls, rig.le, .059, color], [rig.le, rig.lh, .043, skin],
    ];
    segments.sort((a, b) => this.depth(mix3(b[0], b[1], .5)) - this.depth(mix3(a[0], a[1], .5)));
    const torsoDepth = this.depth(rig.chest);
    for (const segment of segments.filter(s => this.depth(mix3(s[0], s[1], .5)) >= torsoDepth)) this.capsule(...segment);
    const torsoPoints = [rig.rs, rig.ls, add(rig.lhip, [0, -.04, 0]), add(rig.rhip, [0, -.04, 0])];
    this.polygon(torsoPoints, color, '#142f25');
    this.worldLine([mix3(rig.ls, rig.rs, .33), mix3(rig.lhip, rig.rhip, .33)], muted ? '#c8dfd133' : '#f1fbdc66', 1.5);
    this.capsule(rig.lhip, rig.rhip, .11, shorts);
    this.capsule(rig.chest, rig.neck, .055, skin);
    for (const segment of segments.filter(s => this.depth(mix3(s[0], s[1], .5)) < torsoDepth)) this.capsule(...segment);
    for (const foot of [rig.rf, rig.lf]) this.capsule(add(foot, mul(rig.facing, -.04)), add(foot, mul(rig.facing, .18)), .065, shoes);
    this.worldCircle(rig.head, .135, '#132c25', true);
    this.worldCircle(rig.head, .122, skin, true);
    const head = this.project(rig.head);
    if (head) {
      const r = .122 * this.focal / head.depth;
      ctx.beginPath(); ctx.arc(head.x, head.y - r * .05, r * .95, Math.PI, Math.PI * 2); ctx.fillStyle = shorts; ctx.fill();
    }
    this.drawRacket(rig, muted ? '#9ab5ac' : color);
    if (skeleton) {
      const chains = [[rig.head, rig.neck, rig.chest, rig.hip], [rig.rh, rig.re, rig.rs, rig.ls, rig.le, rig.lh], [rig.rf, rig.rk, rig.rhip, rig.lhip, rig.lk, rig.lf]];
      for (const chain of chains) this.worldLine(chain, '#efffec', 1);
      for (const key of ['hip', 'rs', 'ls', 're', 'le', 'rh', 'lh', 'rk', 'lk', 'rf', 'lf']) this.worldCircle(rig[key], .027, '#fff8bd', true, 2.2);
      this.worldCircle(rig.racket, .032, '#fff8bd', true, 2.5);
    }
  }

  drawRacket(rig, color) {
    const axis = rig.racketAxis;
    let across = unit(cross(axis, rig.racketNormal));
    if (Math.hypot(...across) < .1) across = [1, 0, 0];
    const at = (u, v) => add(rig.racket, add(mul(across, u), mul(axis, v)));
    this.worldLine([rig.rh, at(0, -.28)], '#d4e3ca', 3);
    this.worldLine([rig.rh, at(-.09, -.22)], color, 1.3);
    this.worldLine([rig.rh, at(.09, -.22)], color, 1.3);
    const ring = Array.from({ length: 41 }, (_, i) => at(Math.sin(i * Math.PI / 20) * .19, Math.cos(i * Math.PI / 20) * .265));
    this.worldLine(ring, color, 2.3);
    for (let x = -.12; x <= .13; x += .06) {
      const y = .26 * Math.sqrt(1 - (x / .19) ** 2);
      this.worldLine([at(x, -y), at(x, y)], '#d0dfc88c', .5);
    }
    for (let y = -.18; y <= .19; y += .06) {
      const x = .19 * Math.sqrt(1 - (y / .265) ** 2);
      this.worldLine([at(-x, y), at(x, y)], '#d0dfc88c', .5);
    }
  }

  drawPaths(skill, time, color) {
    const points = [];
    for (let t = 0; t <= skill.duration; t += .045) points.push(ballAt(skill.id, t));
    this.worldLine(points, '#c8d7be44', 1, [2, 5]);
    const recent = [];
    for (let t = Math.max(0, time - .28); t <= time + .001; t += .012) recent.push(ballAt(skill.id, Math.min(t, time)));
    recent.push(ballAt(skill.id, time));
    this.worldLine(recent, color, 2.5);
    const feet = [];
    for (let t = 0; t <= time; t += .04) {
      const root = samplePose(skill.id, t).root;
      feet.push([root[0], .015, root[2]]);
    }
    this.worldLine(feet, `${color}88`, 2, [4, 4]);
    if (skill.id !== 'serve') {
      const start = samplePose(skill.id, 0).root;
      this.groundRing(start, .23, '#bcd0b455', 1, [2, 3]);
    }
  }

  drawBall(skill, time) {
    const ball = ballAt(skill.id, time);
    const p = this.project(ball); if (!p) return;
    const shadow = this.project([ball[0], .025, ball[2]]);
    const { ctx } = this;
    if (shadow) { ctx.beginPath(); ctx.ellipse(shadow.x, shadow.y, 4, 1.7, 0, 0, Math.PI * 2); ctx.fillStyle = '#10251b9c'; ctx.fill(); }
    const radius = Math.max(3.5, .065 * this.focal / p.depth);
    ctx.save(); ctx.shadowColor = '#e2f89066'; ctx.shadowBlur = 8;
    ctx.beginPath(); ctx.arc(p.x, p.y, radius, 0, Math.PI * 2); ctx.fillStyle = '#ecf99d'; ctx.fill(); ctx.restore();
    ctx.beginPath(); ctx.arc(p.x, p.y, radius * .66, -.8, 1.2); ctx.strokeStyle = '#718345'; ctx.lineWidth = .9; ctx.stroke();
    const contact = skill.contacts.find(c => Math.abs(c.time - time) < .12);
    if (contact) {
      const u = Math.abs(time - contact.time) / .12;
      ctx.beginPath(); ctx.arc(p.x, p.y, radius + 6 + u * 12, 0, Math.PI * 2); ctx.strokeStyle = `rgba(235,250,183,${1 - u})`; ctx.lineWidth = 1; ctx.stroke();
    }
  }

  drawMiniCourt(skill, time, color) {
    const { ctx, width: w } = this;
    const mw = w < 450 ? 85 : 112, mh = mw * 1.65;
    const x = w - mw - 17, y = 53;
    const map = p => [x + mw / 2 + p[0] / 14 * (mw - 16), y + mh / 2 - p[2] / 30 * (mh - 28)];
    const line = (points, stroke, width = .65, dash = []) => {
      ctx.beginPath(); points.forEach((p, i) => i ? ctx.lineTo(...map(p)) : ctx.moveTo(...map(p))); ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.setLineDash(dash); ctx.stroke(); ctx.setLineDash([]);
    };
    ctx.save(); ctx.fillStyle = '#10271fe8'; ctx.strokeStyle = '#b5cfaa22'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.roundRect(x, y, mw, mh, 7); ctx.fill(); ctx.stroke();
    const p = (a, z) => [a, 0, z];
    line([p(-5.48, -11.885), p(5.48, -11.885), p(5.48, 11.885), p(-5.48, 11.885), p(-5.48, -11.885)], '#607e69');
    for (const sx of [-4.115, 4.115]) line([p(sx, -11.885), p(sx, 11.885)], '#607e69');
    for (const z of [-6.4, 6.4]) line([p(-4.115, z), p(4.115, z)], '#607e69');
    line([p(0, -6.4), p(0, 6.4)], '#607e69');
    line([p(-5.5, 0), p(5.5, 0)], '#9bbaa7', 1.5);
    if (this.showPath) line(Array.from({ length: 101 }, (_, i) => ballAt(skill.id, skill.duration * i / 100)), '#b2c29d66', .7, [2, 3]);
    for (const [point, fill, size] of [[samplePose(skill.id, time).root, color, 3.3], [opponentAt(skill.id, time).root, '#81b4be', 2.5], [ballAt(skill.id, time), '#f0f7a5', 2.1]]) {
      ctx.beginPath(); ctx.arc(...map(point), size, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill();
    }
    ctx.fillStyle = '#91aa90'; ctx.font = '8px Microsoft YaHei,sans-serif'; ctx.textAlign = 'center'; ctx.fillText('球路 / 站位', x + mw / 2, y + mh - 7);
    ctx.restore();
  }

  draw(skill, time, options = {}) {
    this.resize();
    this.setCamera(this.cameraFor(skill, time));
    const { ctx, width, height } = this;
    ctx.fillStyle = '#172f2b'; ctx.fillRect(0, 0, width, height);
    this.drawCourt();
    this.showPath = options.trajectory;
    if (options.trajectory) this.drawPaths(skill, time, skill.color);
    const main = rigAt(skill.id, time), other = opponentAt(skill.id, time);
    const objects = [
      { depth: this.depth(main.root), draw: () => this.drawRig(main, skill.color, options.skeleton) },
      { depth: this.depth(other.root), draw: () => this.drawRig(other, '#79a9b4', options.skeleton, true) },
      { depth: this.depth([0, 0, 0]), draw: () => this.drawNet() },
    ].sort((a, b) => b.depth - a.depth);
    for (const object of objects) object.draw();
    this.drawBall(skill, time);
    if (this.view !== 'court' && this.view !== 'top') this.drawMiniCourt(skill, time, skill.color);
    const gradient = ctx.createLinearGradient(0, 0, 0, height);
    gradient.addColorStop(0, '#10261c44'); gradient.addColorStop(.25, '#10261c00'); gradient.addColorStop(.75, '#10261c00'); gradient.addColorStop(1, '#0e251d88');
    ctx.fillStyle = gradient; ctx.fillRect(0, 0, width, height);
    this.metrics = { skill: skill.id, time, camera: this.camera, ball: ballAt(skill.id, time), root: main.root, racket: main.racket, width, height };
  }
}
