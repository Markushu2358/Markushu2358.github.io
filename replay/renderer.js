import { OPERATION_TRANSITION_SECONDS, activeShot, ballAt, cameraAt, clamp, inOperation, lerp, mix3, playerAt, racketAt, shotPoint, smooth } from './model.js?v=final-term-20261130';

const COLORS = { ink: '#414c54', faint: '#d7dde1', court: '#eef2f3', main: '#25815c', other: '#467aaf', slow: '#c97522', red: '#b85050' };
const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const sub = (a, b) => a.map((v, i) => v - b[i]);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = v => { const length = Math.hypot(...v); return v.map(n => n / Math.max(length, 1e-8)); };
const rounded = (ctx, x, y, w, h, r = 8) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); };

export class ReplayRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = 900;
    this.height = 560;
    this.metrics = {};
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = Math.max(200, rect.width);
    this.height = Math.max(200, rect.height);
    const width = Math.round(this.width * dpr), height = Math.round(this.height * dpr);
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  draw(scene, time, settings, phase = 'replay', phaseTime = 0, rate = 1, elapsed = 0) {
    this.resize();
    const { ctx, width: w, height: h } = this;
    if ((phase === 'outro' || phase === 'done') && settings.outroFrame) {
      const frame = settings.outroFrame;
      ctx.drawImage(frame, 0, 0, frame.width, frame.height, 0, 0, w, h);
      const progress = phase === 'done' ? 1 : clamp(phaseTime, 0, 1);
      ctx.fillStyle = `rgba(238,242,244,${progress})`;
      ctx.fillRect(0, 0, w, h);
      if (progress >= 1) {
        ctx.fillStyle = '#2b353e'; ctx.textAlign = 'center'; ctx.font = '600 23px Microsoft YaHei,sans-serif';
        ctx.fillText('结算', w / 2, h * .48);
      }
      this.metrics = { ...this.metrics, phase, sourceTime: time, rate: 1, frozenOutro: true };
      return this.camera;
    }
    const flip = settings.actorView === 'away' ? -1 : 1;
    this.flip = flip;
    const transitioning = phase === 'operation-transition';
    const transitionProgress = transitioning ? clamp(phaseTime / OPERATION_TRANSITION_SECONDS, 0, 1) : 1;
    let camera = cameraAt(scene, time, settings, w / h);
    if (transitioning && transitionProgress < .5) camera = cameraAt(scene, time - 1e-7, settings, w / h);
    if (phase === 'intro') {
      const side = scene.mainActor === 'home' ? -1 : 1;
      camera = { type: 'intro', station: 'intro-fixed', eye: this.transform([0, 1.2, side * 7.8]), target: this.transform([0, 1.5, side * 12.8]), fov: 44, label: '主角亮相 · 固定正面微仰视' };
    }
    this.camera = camera;
    this.forward = unit(sub(camera.target, camera.eye));
    this.right = unit(cross(this.forward, [0, 1, 0]));
    this.up = unit(cross(this.right, this.forward));
    this.focal = (h * .46) / Math.tan(camera.fov * Math.PI / 360);
    ctx.fillStyle = '#fbfcfc'; ctx.fillRect(0, 0, w, h);
    this.drawCourt();
    if (settings.showPath && phase !== 'intro') this.drawPaths(scene, time);
    const players = ['home', 'away'].sort((a, b) => this.depth(this.transform(playerAt(scene, b, time))) - this.depth(this.transform(playerAt(scene, a, time))));
    for (const actor of players) {
      if (phase === 'intro' && actor !== scene.mainActor) continue;
      this.drawPlayer(scene, actor, time, phase === 'intro');
    }
    if (phase !== 'intro') {
      this.drawNet();
      this.drawBall(scene, time);
    }
    const operationVisible = (phase === 'replay' && inOperation(scene, time) && (settings.cameraMode !== 'auto' || time < scene.operation.gestures.at(-1).end)) || (transitioning && transitionProgress < .5);
    if (operationVisible) this.drawOperation(scene, time);
    const transitionOpacity = transitioning ? Math.sin(transitionProgress * Math.PI) : 0;
    if (transitioning) {
      ctx.fillStyle = `rgba(251,252,252,${transitionOpacity})`;
      ctx.fillRect(0, 0, w, h);
    }
    if (phase === 'intro' && phaseTime > 1.55) {
      ctx.fillStyle = `rgba(251,252,252,${clamp((phaseTime - 1.55) / .45, 0, 1)})`;
      ctx.fillRect(0, 0, w, h);
    }
    if (phase === 'outro' || phase === 'done') {
      const progress = phase === 'done' ? 1 : clamp(phaseTime, 0, 1);
      ctx.fillStyle = `rgba(238,242,244,${progress})`; ctx.fillRect(0, 0, w, h);
      if (progress >= 1) {
        ctx.fillStyle = '#2b353e'; ctx.textAlign = 'center'; ctx.font = '600 23px Microsoft YaHei,sans-serif';
        ctx.fillText('结算', w / 2, h * .48);
      }
    }
    this.metrics = {
      camera: camera.type, cameraLabel: camera.label, cameraStation: camera.station, cameraEye: camera.eye, cameraFov: camera.fov,
      sourceTime: time, rate, operationVisible, ball: ballAt(scene, time), phase, transitionProgress, transitionOpacity,
      landingReference: camera.referenceLanding ? {
        landing: this.project(this.transform(camera.referenceLanding)),
        receiverFeet: camera.referenceReceiver ? this.project(this.transform(camera.referenceReceiver)) : null,
        receiverHead: camera.referenceReceiver ? this.project(this.transform([camera.referenceReceiver[0], 1.95, camera.referenceReceiver[2]])) : null,
        cameraPitch: camera.landingPitch,
        courtLine: camera.referenceLine ?? null,
      } : null,
    };
    return camera;
  }

  transform(p) { return [p[0] * this.flip, p[1], p[2] * this.flip]; }
  depth(p) { return dot(sub(p, this.camera.eye), this.forward); }
  project(p) {
    const relative = sub(p, this.camera.eye), depth = dot(relative, this.forward);
    if (depth < .12) return null;
    return { x: this.width / 2 + dot(relative, this.right) * this.focal / depth, y: this.height * .48 - dot(relative, this.up) * this.focal / depth, depth };
  }
  worldLine(points, color = COLORS.ink, lineWidth = 1.3, dash = []) {
    const { ctx } = this;
    ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = lineWidth; ctx.setLineDash(dash); ctx.beginPath();
    let started = false;
    for (const p of points) {
      const screen = this.project(this.transform(p));
      if (!screen) { started = false; continue; }
      if (!started) { ctx.moveTo(screen.x, screen.y); started = true; } else ctx.lineTo(screen.x, screen.y);
    }
    ctx.stroke(); ctx.restore();
  }
  worldCircle(p, radius, color, fill = false, minPixels = 0) {
    const screen = this.project(this.transform(p)); if (!screen) return;
    const pixels = Math.max(minPixels, radius * this.focal / screen.depth);
    const { ctx } = this; ctx.beginPath(); ctx.arc(screen.x, screen.y, pixels, 0, Math.PI * 2);
    ctx.strokeStyle = color; ctx.lineWidth = 1.7;
    if (fill) { ctx.fillStyle = color; ctx.fill(); } else ctx.stroke();
  }
  drawGrid() {
    for (let x = -12; x <= 12; x += 2) this.worldLine([[x, -.03, -17], [x, -.03, 17]], '#e5e9ec', 1);
    for (let z = -16; z <= 16; z += 2) this.worldLine([[-12, -.03, z], [12, -.03, z]], '#e5e9ec', 1);
  }
  drawCourt() {
    const { ctx } = this;
    const corners = [[-5.48, -.01, -11.885], [5.48, -.01, -11.885], [5.48, -.01, 11.885], [-5.48, -.01, 11.885]].map(p => this.project(this.transform(p)));
    if (corners.every(Boolean)) {
      ctx.beginPath(); corners.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.closePath(); ctx.fillStyle = '#f0f3f4'; ctx.fill();
    }
    this.worldLine([[-5.48, 0, -11.885], [5.48, 0, -11.885], [5.48, 0, 11.885], [-5.48, 0, 11.885], [-5.48, 0, -11.885]], '#8c979e', 1.2);
    for (const x of [-4.115, 4.115]) this.worldLine([[x, 0, -11.885], [x, 0, 11.885]], '#68757e', 1.5);
    for (const z of [-6.4, 6.4]) this.worldLine([[-4.115, 0, z], [4.115, 0, z]], '#839099', 1.3);
    this.worldLine([[0, 0, -6.4], [0, 0, 6.4]], '#839099', 1.2);
    for (const z of [-11.885, 11.885]) this.worldLine([[-5.48, 0, z], [5.48, 0, z]], '#68757e', 1.5);
  }
  drawNet() {
    this.worldLine([[-5.5, 1.07, 0], [5.5, 1.07, 0]], '#808a91', 1.5);
    this.worldLine([[-5.5, 0, 0], [-5.5, 1.15, 0]], '#66727b', 2);
    this.worldLine([[5.5, 0, 0], [5.5, 1.15, 0]], '#66727b', 2);
    for (let x = -5.4; x <= 5.4; x += .55) this.worldLine([[x, 0, 0], [x, 1.07, 0]], '#b9c0c5', .8);
    for (let y = .15; y < 1.08; y += .2) this.worldLine([[-5.5, y, 0], [5.5, y, 0]], '#b9c0c5', .8);
  }
  drawPaths(scene, time) {
    const s = activeShot(scene, time) || scene.shots[0];
    const complete = [];
    for (let i = 0; i <= 60; i++) complete.push(shotPoint(s, lerp(s.time, s.endTime, i / 60)));
    this.worldLine(complete, '#b6c0c7', 1.1, [3, 5]);
    const progress = [];
    const until = clamp(time, s.time, s.endTime);
    for (let i = 0; i <= 45; i++) progress.push(shotPoint(s, lerp(s.time, until, i / 45)));
    this.worldLine(progress, s.actor === scene.mainActor ? COLORS.main : COLORS.other, 2);
    if (s.bounce && time < s.bounceTime + .5) {
      const at = s.bounce;
      this.worldCircle(at, .19, '#bac2c7');
    }
  }
  drawPlayer(scene, actor, time, intro) {
    const side = actor === 'home' ? -1 : 1;
    const base = intro ? [0, 0, side * 12.8] : playerAt(scene, actor, time);
    const color = actor === scene.mainActor ? COLORS.main : COLORS.other;
    const nearest = scene.shots.filter(s => s.actor === actor).sort((a, b) => Math.abs(a.time - time) - Math.abs(b.time - time))[0];
    const bending = !intro && nearest?.rescue && Math.abs(time - nearest.time) < .8;
    const lean = bending ? .58 : .04;
    const torso = [base[0] + lean, bending ? .83 : 1.23, base[2]];
    const head = [torso[0], torso[1] + .39, torso[2]];
    const hip = [base[0], .78, base[2]];
    const moving = !intro && Math.hypot(...sub(playerAt(scene, actor, time + .02), playerAt(scene, actor, Math.max(0, time - .02)))) > .05;
    const step = moving ? Math.sin(time * 13) * .28 : .16;
    this.worldCircle([base[0], .03, base[2]], .38, '#bbc5ca');
    this.worldLine([head, torso, hip], color, 2.3);
    this.worldCircle(head, .15, color);
    this.worldLine([hip, [base[0] - .2, .4, base[2] + step], [base[0] - .23, .05, base[2] + step]], color, 2.1);
    this.worldLine([hip, [base[0] + .2, .4, base[2] - step], [base[0] + .23, .05, base[2] - step]], color, 2.1);
    const racket = intro ? { point: [base[0] + .65, 1.2, base[2] - side * .1], swing: 0 } : racketAt(scene, actor, time);
    const shoulder = [torso[0] + .12, torso[1] -.05, torso[2]];
    this.worldLine([shoulder, mix3(shoulder, racket.point, .53), racket.point], color, 2.1);
    this.worldLine([torso, [torso[0] - .33, torso[1] - .17, torso[2] + .12]], color, 1.8);
    const ring = [];
    for (let i = 0; i <= 28; i++) {
      const angle = i * Math.PI * 2 / 28;
      ring.push([racket.point[0] + Math.sin(angle) * .2, racket.point[1] + Math.cos(angle) * .3, racket.point[2] + Math.sin(racket.swing) * Math.sin(angle) * .08]);
    }
    this.worldLine(ring, color, 2.2);
    this.worldLine([[racket.point[0], racket.point[1] - .28, racket.point[2]], [racket.point[0] -.03, racket.point[1] - .58, racket.point[2]]], color, 2);
    for (let y = -.18; y <= .18; y += .09) this.worldLine([[racket.point[0] -.15, racket.point[1] + y, racket.point[2]], [racket.point[0] + .15, racket.point[1] + y, racket.point[2]]], color, .6);
    for (let x = -.1; x <= .11; x += .1) this.worldLine([[racket.point[0] + x, racket.point[1] -.22, racket.point[2]], [racket.point[0] + x, racket.point[1] + .22, racket.point[2]]], color, .6);
  }
  drawBall(scene, time) {
    let ball = ballAt(scene, time);
    if (time >= scene.result.time && scene.result.winner) ball = ballAt(scene, scene.result.time);
    const p = this.project(this.transform(ball)); if (!p) return;
    const ground = this.project(this.transform([ball[0], .025, ball[2]]));
    const { ctx } = this;
    if (ground) { ctx.beginPath(); ctx.ellipse(ground.x, ground.y, 5, 2, 0, 0, Math.PI * 2); ctx.fillStyle = '#b5bdc3'; ctx.fill(); }
    const radius = Math.max(this.camera.type === 'hit' || this.camera.type === 'bounce' ? 5 : 4, .065 * this.focal / p.depth);
    ctx.beginPath(); ctx.arc(p.x, p.y, radius, 0, Math.PI * 2); ctx.fillStyle = '#e7b141'; ctx.fill(); ctx.strokeStyle = '#8c651d'; ctx.lineWidth = 1; ctx.stroke();
    ctx.beginPath(); ctx.arc(p.x, p.y, radius * .68, -.8, 1.2); ctx.strokeStyle = '#fff7dc'; ctx.stroke();
  }
  drawOperation(scene, time) {
    const { ctx, width: w, height: h } = this;
    const operation = scene.operation;
    let current = null, previous = null;
    for (const gesture of operation.gestures) {
      if (time >= gesture.start && time <= gesture.end) current = gesture;
      if (time > gesture.end) previous = gesture;
    }
    const selected = current || previous;
    if (selected) {
      const target = selected.target;
      const ring = [];
      for (let i = 0; i <= 40; i++) { const a = i * Math.PI * 2 / 40; ring.push([target[0] + Math.cos(a) * .75, .02, target[2] + Math.sin(a) * .75]); }
      this.worldLine(ring, selected.safe ? COLORS.main : COLORS.red, 2.2, [4, 3]);
    }
    if (current) {
      const u = clamp((time - current.start) / (current.end - current.start), 0, 1);
      const hand = current.hand.map(p => [p[0] * w, p[1] * h]);
      const segments = hand.length - 1;
      const position = u * segments;
      const segment = Math.min(segments - 1, Math.floor(position));
      const endpoint = [lerp(hand[segment][0], hand[segment + 1][0], position - segment), lerp(hand[segment][1], hand[segment + 1][1], position - segment)];
      ctx.beginPath(); ctx.moveTo(...hand[0]);
      for (let i = 1; i <= segment; i++) ctx.lineTo(...hand[i]);
      ctx.lineTo(...endpoint); ctx.strokeStyle = COLORS.main; ctx.lineWidth = 3; ctx.stroke();
      ctx.beginPath(); ctx.arc(...endpoint, 10, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(...hand[0], 5, 0, Math.PI * 2); ctx.stroke();
    }
  }
}
