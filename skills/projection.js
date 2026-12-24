// 球场坐标、透视投影与绘制接口改编自 highlight-replay-demo/renderer.js。
import { dot, sub, cross, unit, mix3 } from './motion.js';

export class CourtRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = 900;
    this.height = 560;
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

  setCamera(camera) {
    this.camera = camera;
    this.forward = unit(sub(camera.target, camera.eye));
    this.right = unit(cross(this.forward, [0, 1, 0]));
    this.up = unit(cross(this.right, this.forward));
    this.focal = (this.height * .46) / Math.tan(camera.fov * Math.PI / 360);
  }

  depth(p) { return dot(sub(p, this.camera.eye), this.forward); }
  project(p) {
    const relative = sub(p, this.camera.eye), depth = dot(relative, this.forward);
    if (depth < .12) return null;
    return { x: this.width / 2 + dot(relative, this.right) * this.focal / depth, y: this.height * .48 - dot(relative, this.up) * this.focal / depth, depth };
  }

  worldLine(points, color = '#799084', lineWidth = 1.3, dash = []) {
    const { ctx } = this;
    ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = lineWidth; ctx.setLineDash(dash); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (let i = 1; i < points.length; i++) {
      let a = points[i - 1], b = points[i];
      const da = this.depth(a), db = this.depth(b);
      if (da < .13 && db < .13) continue;
      if (da < .13) a = mix3(a, b, (.13 - da) / (db - da));
      if (db < .13) b = mix3(a, b, (.13 - this.depth(a)) / (db - this.depth(a)));
      const pa = this.project(a), pb = this.project(b);
      if (!pa || !pb) continue;
      ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.stroke();
    }
    ctx.restore();
  }

  polygon(points, fill, stroke) {
    const clipped = [];
    for (let i = 0; i < points.length; i++) {
      const a = points[i], b = points[(i + 1) % points.length];
      const da = this.depth(a), db = this.depth(b);
      if (da >= .13) clipped.push(a);
      if ((da < .13) !== (db < .13)) clipped.push(mix3(a, b, (.13 - da) / (db - da)));
    }
    const screen = clipped.map(p => this.project(p)).filter(Boolean);
    if (screen.length < 3) return;
    const { ctx } = this;
    ctx.beginPath(); screen.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.closePath();
    ctx.fillStyle = fill; ctx.fill();
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.stroke(); }
  }

  worldCircle(p, radius, color, fill = false, minPixels = 0) {
    const screen = this.project(p); if (!screen) return;
    const pixels = Math.max(minPixels, radius * this.focal / screen.depth);
    const { ctx } = this; ctx.beginPath(); ctx.arc(screen.x, screen.y, pixels, 0, Math.PI * 2);
    ctx.strokeStyle = color; ctx.lineWidth = 1.5;
    if (fill) { ctx.fillStyle = color; ctx.fill(); } else ctx.stroke();
  }

  groundRing(point, radius, color, width = 1, dash = []) {
    const ring = Array.from({ length: 49 }, (_, i) => [point[0] + Math.cos(i * Math.PI / 24) * radius, .014, point[2] + Math.sin(i * Math.PI / 24) * radius]);
    this.worldLine(ring, color, width, dash);
  }

  drawCourt() {
    this.polygon([[-30, -.04, -36], [30, -.04, -36], [30, -.04, 36], [-30, -.04, 36]], '#172f2b');
    for (let x = -18; x <= 18; x += 1) this.worldLine([[x, -.03, -22], [x, -.03, 22]], '#244039', .55);
    for (let z = -22; z <= 22; z += 1) this.worldLine([[-18, -.03, z], [18, -.03, z]], '#244039', .55);
    this.polygon([[-5.48, -.01, -11.885], [5.48, -.01, -11.885], [5.48, -.01, 11.885], [-5.48, -.01, 11.885]], '#294b3f');
    this.worldLine([[-5.48, 0, -11.885], [5.48, 0, -11.885], [5.48, 0, 11.885], [-5.48, 0, 11.885], [-5.48, 0, -11.885]], '#98ad91', 1.1);
    for (const x of [-4.115, 4.115]) this.worldLine([[x, 0, -11.885], [x, 0, 11.885]], '#b7c8a3', 1.25);
    for (const z of [-6.4, 6.4]) this.worldLine([[-4.115, 0, z], [4.115, 0, z]], '#a1b397', 1.1);
    this.worldLine([[0, 0, -6.4], [0, 0, 6.4]], '#a1b397', 1.1);
    for (const z of [-11.885, 11.885]) this.worldLine([[-5.48, 0, z], [5.48, 0, z]], '#b7c8a3', 1.25);
  }

  drawNet() {
    this.worldLine([[-5.5, 1.07, 0], [5.5, 1.07, 0]], '#b2c8ba', 2);
    this.worldLine([[-5.5, 0, 0], [-5.5, 1.15, 0]], '#789b8c', 2);
    this.worldLine([[5.5, 0, 0], [5.5, 1.15, 0]], '#789b8c', 2);
    for (let x = -5.4; x <= 5.4; x += .55) this.worldLine([[x, 0, 0], [x, 1.07, 0]], '#70948455', .7);
    for (let y = .15; y < 1.08; y += .2) this.worldLine([[-5.5, y, 0], [5.5, y, 0]], '#70948455', .7);
  }
}
