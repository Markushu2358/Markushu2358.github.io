import { clamp } from './model.js?v=final-term-20261130';
import { highlightAt } from './presentation.js?v=final-term-20261130';

export class PresentationView {
  constructor(root) {
    this.root = root;
    this.intro = root.querySelector('#intro-card');
    this.player = root.querySelector('#intro-player');
    this.card = root.querySelector('#highlight-card');
    this.name = root.querySelector('#highlight-name');
    this.skip = root.querySelector('#replay-skip');
    this.key = null;
    this.animation = null;
    this.context = null;
    this.soundEnabled = false;
    this.soundNodes = new Set();
    this.visibleItem = null;
    this.lastPhase = null;
    this.phaseChanged = true;
  }

  reset() {
    this.key = null;
    this.visibleItem = null;
    if (this.animation) this.animation.cancel();
    this.animation = null;
    this.stopSound();
  }

  setSound(enabled) {
    this.soundEnabled = enabled;
    if (!enabled) {
      this.stopSound();
      return;
    }
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    if (!this.context) this.context = new AudioContext();
    this.context.resume().catch(() => {});
  }

  stopSound() {
    for (const oscillator of this.soundNodes) {
      try { oscillator.stop(); } catch {}
    }
    this.soundNodes.clear();
  }

  cue() {
    if (!this.soundEnabled || !this.context || this.context.state !== 'running') return;
    const now = this.context.currentTime;
    for (const [offset, from, to] of [[0, 610, 820], [.035, 820, 1050]]) {
      const oscillator = this.context.createOscillator();
      const gain = this.context.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(from, now + offset);
      oscillator.frequency.exponentialRampToValueAtTime(to, now + offset + .075);
      gain.gain.setValueAtTime(0, now + offset);
      gain.gain.linearRampToValueAtTime(.025, now + offset + .012);
      gain.gain.exponentialRampToValueAtTime(.001, now + offset + .095);
      oscillator.connect(gain);
      gain.connect(this.context.destination);
      this.soundNodes.add(oscillator);
      oscillator.onended = () => { this.soundNodes.delete(oscillator); oscillator.disconnect(); gain.disconnect(); };
      oscillator.start(now + offset);
      oscillator.stop(now + offset + .1);
    }
  }

  startAnimation(keyframes, duration) {
    if (this.animation) this.animation.cancel();
    this.animation = this.card.animate(keyframes, { duration, easing: 'ease-out', fill: 'both' });
  }

  update({ phase, phaseTime, elapsed, actorView, timeline, timings, playing, stopAt = Infinity }) {
    this.phaseChanged = phase !== this.lastPhase;
    this.lastPhase = phase;
    this.root.dataset.phase = phase;
    this.player.textContent = actorView === 'away' ? '球员B' : '球员A';
    this.intro.hidden = phase !== 'intro';
    this.intro.style.opacity = String(phase === 'intro' ? 1 - clamp((phaseTime - 1.55) / .45, 0, 1) : 0);
    this.skip.hidden = phase === 'done';
    if (!playing || phase === 'outro' || phase === 'done') this.stopSound();
    const item = phase === 'replay' || phase === 'term-tail' ? highlightAt(timeline, elapsed, timings, stopAt) : null;
    this.visibleItem = item;
    this.card.hidden = !item;
    if (!item) {
      this.key = null;
      if (this.animation) this.animation.cancel();
      this.animation = null;
      return null;
    }
    if (item.key !== this.key) {
      this.key = item.key;
      this.name.textContent = item.name;
      if (playing) {
        this.startAnimation([
          { opacity: 0, transform: 'translateX(-50%) translateY(7px) scale(.96)' },
          { opacity: 1, transform: 'translateX(-50%) translateY(0) scale(1)' },
        ], 140);
        this.cue();
      } else if (this.animation) {
        this.animation.cancel();
        this.animation = null;
      }
    }
    if (this.animation && this.animation.playState !== 'finished') {
      if (playing) this.animation.play();
      else this.animation.pause();
    }
    return item;
  }
}
