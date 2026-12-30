import React, { useEffect, useRef } from 'react';
import type { SoundStylePresetId } from '@shared/types';

// Exact 10-tier flame hue & physics definitions reverse-engineered from reference a.z8 / a.tv
export interface FlameTierVisual {
  index: number;
  name: string;
  minDays: number;
  hueOuter: number;
  hueMid: number;
  hueCore: number;
  heightScale: number;
  sparkCount: number;
  speed: number;
  special?: 'electric' | 'comet' | 'solar' | 'galaxy';
}

export const FLAME_TIER_VISUALS: FlameTierVisual[] = [
  { index: 0, name: 'Redup', minDays: 0, hueOuter: 18, hueMid: 34, hueCore: 56, heightScale: 0.74, sparkCount: 2, speed: 0.85 },
  { index: 1, name: 'Lilin', minDays: 1, hueOuter: 32, hueMid: 48, hueCore: 64, heightScale: 0.84, sparkCount: 3, speed: 0.95 },
  { index: 2, name: 'Pelita', minDays: 7, hueOuter: 24, hueMid: 44, hueCore: 60, heightScale: 0.90, sparkCount: 5, speed: 1.05 },
  { index: 3, name: 'Obor', minDays: 14, hueOuter: 16, hueMid: 36, hueCore: 58, heightScale: 0.96, sparkCount: 7, speed: 1.15 },
  { index: 4, name: 'Api unggun', minDays: 30, hueOuter: 6, hueMid: 28, hueCore: 56, heightScale: 1.0, sparkCount: 10, speed: 1.25 },
  { index: 5, name: 'Suar', minDays: 61, hueOuter: 325, hueMid: 350, hueCore: 54, heightScale: 1.0, sparkCount: 11, speed: 1.3 },
  { index: 6, name: 'Api las', minDays: 91, hueOuter: 258, hueMid: 215, hueCore: 192, heightScale: 1.0, sparkCount: 12, speed: 1.55, special: 'electric' },
  { index: 7, name: 'Komet', minDays: 183, hueOuter: 298, hueMid: 248, hueCore: 196, heightScale: 1.02, sparkCount: 14, speed: 1.4, special: 'comet' },
  { index: 8, name: 'Matahari', minDays: 365, hueOuter: 36, hueMid: 52, hueCore: 60, heightScale: 1.02, sparkCount: 14, speed: 1.2, special: 'solar' },
  { index: 9, name: 'Galaksi', minDays: 730, hueOuter: 280, hueMid: 205, hueCore: 50, heightScale: 1.04, sparkCount: 18, speed: 1.35, special: 'galaxy' },
];

export function tierIndexFromDays(days: number): number {
  let idx = 0;
  for (let i = 0; i < FLAME_TIER_VISUALS.length; i++) {
    if (days >= FLAME_TIER_VISUALS[i].minDays) idx = i;
  }
  return idx;
}

function drawFlameTongue(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  w: number,
  h: number,
  lean: number,
  bulge: number,
) {
  ctx.beginPath();
  ctx.moveTo(cx, baseY);
  // Left wall sweeping up to tip
  ctx.bezierCurveTo(
    cx - w * (0.98 + bulge * 0.14),
    baseY - h * 0.12,
    cx - w * (0.78 - lean * 0.2),
    baseY - h * 0.56,
    cx + lean * w * 0.58,
    baseY - h,
  );
  // Right wall sweeping back to base
  ctx.bezierCurveTo(
    cx + w * (0.78 + lean * 0.24),
    baseY - h * 0.54,
    cx + w * (0.98 + bulge * 0.14),
    baseY - h * 0.12,
    cx,
    baseY,
  );
  ctx.closePath();
}

export interface AnimatedFlameCanvasProps {
  tier?: number;
  lit?: boolean;
  size?: number;
  animate?: boolean;
  className?: string;
}

/**
 * Pure 60fps HTML5 Canvas Streak Flame matching all 10 reference tiers (a.z8 / a.j9).
 * Zero SVG elements used.
 */
export function AnimatedFlameCanvas({
  tier = 1,
  lit = true,
  size = 56,
  animate = true,
  className = '',
}: AnimatedFlameCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const pxW = Math.max(16, Math.round(size * dpr));
    const pxH = Math.max(16, Math.round(size * 1.15 * dpr));
    canvas.width = pxW;
    canvas.height = pxH;

    const spec = FLAME_TIER_VISUALS[Math.max(0, Math.min(9, tier))];
    const reduced = document.documentElement.dataset.perf === 'saver';
    const shouldAnimate = animate && !reduced;
    let raf = 0;
    const seed = (tier + 1) * 1.73;

    const renderFrame = (timeMs: number) => {
      const t = (timeMs / 1000) * spec.speed + seed;
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const w = size;
      const h = size * 1.15;
      ctx.clearRect(0, 0, w, h);

      const cx = w * 0.5;
      const baseY = h * 0.90;
      const scale = lit ? spec.heightScale : 0.72;
      const flameH = h * 0.68 * scale;
      const flameW = w * 0.34 * (0.88 + scale * 0.14);

      const sway1 = Math.sin(t * 3.1) * 0.24 + Math.sin(t * 5.7) * 0.1;
      const sway2 = Math.cos(t * 4.3 + 0.8) * 0.22 + Math.sin(t * 7.1) * 0.08;
      const breath = Math.sin(t * 2.6) * 0.06 + Math.cos(t * 6.2) * 0.03;

      const isGalaxy = lit && spec.special === 'galaxy';
      const hueShift = isGalaxy ? (t * 42) % 360 : 0;
      const outerHue = lit ? (spec.hueOuter + hueShift) % 360 : 238;
      const midHue = lit ? (spec.hueMid + hueShift * 0.75) % 360 : 242;
      const coreHue = lit ? (spec.hueCore + hueShift * 0.4) % 360 : 245;
      const sat = lit ? 96 : 16;

      // 1. Soft atmospheric radial aura
      const auraGrad = ctx.createRadialGradient(
        cx,
        baseY - flameH * 0.38,
        flameW * 0.1,
        cx,
        baseY - flameH * 0.36,
        w * 0.54,
      );
      if (lit) {
        auraGrad.addColorStop(0, `hsla(${midHue}, ${sat}%, 60%, 0.44)`);
        auraGrad.addColorStop(0.55, `hsla(${outerHue}, ${sat}%, 48%, 0.18)`);
        auraGrad.addColorStop(1, `hsla(${outerHue}, ${sat}%, 42%, 0)`);
      } else {
        auraGrad.addColorStop(0, 'hsla(245, 22%, 62%, 0.22)');
        auraGrad.addColorStop(1, 'hsla(245, 22%, 45%, 0)');
      }
      ctx.fillStyle = auraGrad;
      ctx.beginPath();
      ctx.arc(cx, baseY - flameH * 0.36, w * 0.54, 0, Math.PI * 2);
      ctx.fill();

      // Special tier background phenomena (Matahari corona / Galaksi nebula rings / Komet trail)
      if (lit && spec.special === 'solar' && size >= 28) {
        ctx.save();
        ctx.translate(cx, baseY - flameH * 0.38);
        ctx.rotate(t * 0.35);
        for (let i = 0; i < 12; i++) {
          const ang = (i / 12) * Math.PI * 2;
          const rayLen = w * (0.34 + 0.08 * Math.sin(t * 3 + i * 1.4));
          ctx.strokeStyle = `hsla(${46 + (i % 2) * 10}, 100%, 72%, ${0.26 + 0.14 * Math.sin(t * 2 + i)})`;
          ctx.lineWidth = Math.max(1.2, size * 0.032);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(Math.cos(ang) * w * 0.14, Math.sin(ang) * w * 0.14);
          ctx.lineTo(Math.cos(ang) * rayLen, Math.sin(ang) * rayLen);
          ctx.stroke();
        }
        ctx.restore();
      } else if (lit && spec.special === 'galaxy' && size >= 28) {
        ctx.save();
        ctx.translate(cx, baseY - flameH * 0.42);
        ctx.rotate(-0.34);
        ctx.strokeStyle = `hsla(${(205 + hueShift) % 360}, 95%, 74%, 0.46)`;
        ctx.lineWidth = Math.max(1.1, size * 0.025);
        ctx.beginPath();
        ctx.ellipse(0, 0, w * 0.42, w * 0.16, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = `hsla(${(320 + hueShift) % 360}, 92%, 72%, 0.34)`;
        ctx.beginPath();
        ctx.ellipse(0, 0, w * 0.34, w * 0.11, 0.55, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else if (lit && spec.special === 'comet' && size >= 28) {
        const tailGrad = ctx.createLinearGradient(cx + w * 0.25, baseY - flameH, cx - w * 0.28, baseY - flameH * 0.1);
        tailGrad.addColorStop(0, 'hsla(196, 98%, 74%, 0.45)');
        tailGrad.addColorStop(1, 'hsla(296, 92%, 55%, 0)');
        ctx.fillStyle = tailGrad;
        ctx.beginPath();
        ctx.moveTo(cx + w * 0.3, baseY - flameH * 0.98);
        ctx.quadraticCurveTo(cx + w * 0.05, baseY - flameH * 0.65, cx - w * 0.24, baseY - flameH * 0.24);
        ctx.quadraticCurveTo(cx + w * 0.08, baseY - flameH * 0.45, cx + w * 0.3, baseY - flameH * 0.98);
        ctx.fill();
      }

      // 2. Side dancing tongues for higher tiers (Pelita+ when lit)
      if (lit && tier >= 2) {
        const sideAlpha = Math.min(0.86, 0.42 + tier * 0.05);
        const leftGrad = ctx.createLinearGradient(cx - flameW * 0.5, baseY, cx - flameW * 0.3, baseY - flameH * 0.72);
        leftGrad.addColorStop(0, `hsla(${outerHue}, ${sat}%, 46%, ${sideAlpha})`);
        leftGrad.addColorStop(1, `hsla(${midHue}, ${sat}%, 64%, 0.06)`);
        ctx.fillStyle = leftGrad;
        drawFlameTongue(
          ctx,
          cx - flameW * 0.34,
          baseY - flameH * 0.03,
          flameW * 0.56,
          flameH * (0.64 + breath * 0.9),
          -0.46 + sway2 * 0.65,
          breath,
        );
        ctx.fill();

        const rightGrad = ctx.createLinearGradient(cx + flameW * 0.5, baseY, cx + flameW * 0.3, baseY - flameH * 0.68);
        rightGrad.addColorStop(0, `hsla(${outerHue}, ${sat}%, 48%, ${sideAlpha})`);
        rightGrad.addColorStop(1, `hsla(${midHue}, ${sat}%, 66%, 0.06)`);
        ctx.fillStyle = rightGrad;
        drawFlameTongue(
          ctx,
          cx + flameW * 0.34,
          baseY - flameH * 0.04,
          flameW * 0.52,
          flameH * (0.58 - breath * 0.7),
          0.42 + sway1 * 0.6,
          -breath,
        );
        ctx.fill();
      }

      // 3. Main outer flame body
      const mainGrad = ctx.createLinearGradient(cx, baseY, cx, baseY - flameH);
      if (lit) {
        mainGrad.addColorStop(0, `hsl(${outerHue}, ${sat}%, 48%)`);
        mainGrad.addColorStop(0.45, `hsl(${midHue}, ${sat}%, 58%)`);
        mainGrad.addColorStop(0.88, `hsl(${coreHue}, 100%, 72%)`);
        mainGrad.addColorStop(1, `hsla(${coreHue}, 100%, 84%, 0.85)`);
      } else {
        mainGrad.addColorStop(0, 'hsl(240, 14%, 38%)');
        mainGrad.addColorStop(0.6, 'hsl(242, 16%, 52%)');
        mainGrad.addColorStop(1, 'hsla(245, 18%, 68%, 0.65)');
      }
      ctx.fillStyle = mainGrad;
      drawFlameTongue(ctx, cx, baseY, flameW, flameH * (1 + breath), sway1, breath);
      ctx.fill();

      // 4. Inner bright flame core
      const innerH = flameH * (0.64 + Math.sin(t * 4.7) * 0.05);
      const innerW = flameW * 0.58;
      const innerGrad = ctx.createLinearGradient(cx, baseY - flameH * 0.05, cx, baseY - innerH);
      if (lit) {
        innerGrad.addColorStop(0, `hsl(${midHue}, 100%, 66%)`);
        innerGrad.addColorStop(0.55, `hsl(${coreHue}, 100%, 82%)`);
        innerGrad.addColorStop(1, 'rgba(255, 255, 244, 0.96)');
      } else {
        innerGrad.addColorStop(0, 'hsla(242, 18%, 58%, 0.65)');
        innerGrad.addColorStop(1, 'hsla(245, 20%, 78%, 0.5)');
      }
      ctx.fillStyle = innerGrad;
      drawFlameTongue(ctx, cx + sway2 * flameW * 0.1, baseY - flameH * 0.03, innerW, innerH, sway2 * 0.8, breath * 0.5);
      ctx.fill();

      // 5. Incandescent heart glow
      if (lit) {
        const heartGrad = ctx.createRadialGradient(
          cx,
          baseY - flameH * 0.22,
          0,
          cx,
          baseY - flameH * 0.24,
          flameW * 0.44,
        );
        heartGrad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
        heartGrad.addColorStop(0.55, `hsla(${coreHue}, 100%, 86%, 0.55)`);
        heartGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = heartGrad;
        ctx.beginPath();
        ctx.ellipse(cx, baseY - flameH * 0.22, flameW * 0.42, flameH * 0.26, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // 6. Electric plasma arcs for Api las (tier 6)
      if (lit && spec.special === 'electric' && size >= 24) {
        ctx.strokeStyle = 'rgba(182, 244, 255, 0.85)';
        ctx.lineWidth = Math.max(1, size * 0.025);
        for (let a = 0; a < 2; a++) {
          const phase = Math.floor(t * 9 + a * 5);
          const dir = a === 0 ? -1 : 1;
          ctx.beginPath();
          ctx.moveTo(cx + dir * flameW * 0.25, baseY - flameH * 0.24);
          ctx.lineTo(cx + dir * flameW * (0.68 + ((phase * 17) % 10) * 0.03), baseY - flameH * 0.52);
          ctx.lineTo(cx + dir * flameW * 0.35, baseY - flameH * 0.78);
          ctx.stroke();
        }
      }

      // 7. Rising embers / stars
      if (lit && size >= 22) {
        const count = size < 34 ? Math.min(3, spec.sparkCount) : spec.sparkCount;
        for (let i = 0; i < count; i++) {
          const life = ((t * 0.55 + i * 0.37) % 1 + 1) % 1;
          const drift = Math.sin(t * 3.4 + i * 2.1) * flameW * (0.45 + life * 0.55);
          const px = cx + drift + (spec.special === 'comet' ? life * w * 0.18 : 0);
          const py = baseY - flameH * (0.35 + life * 0.88);
          const r = Math.max(0.9, size * 0.028 * (1 - life * 0.65));
          const alpha = Math.sin(life * Math.PI) * 0.92;
          const sHue = isGalaxy ? (i * 52 + hueShift) % 360 : coreHue;
          ctx.fillStyle = `hsla(${sHue}, 100%, 82%, ${alpha})`;
          ctx.beginPath();
          ctx.arc(px, py, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.restore();
    };

    if (!shouldAnimate) {
      renderFrame(2600);
      return;
    }

    const tick = (now: number) => {
      renderFrame(now);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [tier, lit, size, animate]);

  return (
    <canvas
      ref={canvasRef}
      className={`flame-canvas ${className}`}
      style={{ width: size, height: Math.round(size * 1.15), display: 'block', flexShrink: 0 }}
      aria-hidden="true"
    />
  );
}

export interface SoundWaveCanvasProps {
  id: SoundStylePresetId;
  active: boolean;
  hovered?: boolean;
}

/**
 * Pure 60fps HTML5 Canvas Sound Style waveform visualizer (replaces static SVG on Suara).
 * Animates fluidly when active or hovered; crisp static canvas frame when idle.
 */
export function SoundWaveCanvas({ id, active, hovered = false }: SoundWaveCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = 240;
    const H = 56;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = W * dpr;
    canvas.height = H * dpr;

    const reduced = document.documentElement.dataset.perf === 'saver';
    const shouldAnimate = (active || hovered) && !reduced;
    let raf = 0;

    const draw = (ms: number) => {
      const t = ms / 1000;
      const isLight = document.documentElement.dataset.theme === 'light';
      const stroke = active
        ? isLight ? '#ffffff' : '#111316'
        : isLight ? '#15181b' : '#eff1f5';
      const muted = active
        ? isLight ? 'rgba(255,255,255,0.42)' : 'rgba(17,19,22,0.34)'
        : isLight ? 'rgba(21,24,27,0.28)' : 'rgba(239,241,245,0.32)';

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (id === 'asli') {
        const pulse = shouldAnimate ? Math.sin(t * 2.8) * 1.4 : 0;
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(0, 28);
        ctx.lineTo(W, 28);
        ctx.stroke();
        ctx.fillStyle = stroke;
        ctx.beginPath();
        ctx.arc(W * 0.5, 28, 4.6 + pulse * 0.55, 0, Math.PI * 2);
        ctx.fill();
      } else if (id === 'bass_tebal') {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 3.6;
        ctx.beginPath();
        const phase = shouldAnimate ? t * 3.1 : 0.4;
        for (let x = 0; x <= W; x += 3) {
          const y = 28 - Math.sin((x / W) * Math.PI * 2.6 - phase) * 19;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      } else if (id === 'jernih') {
        const peak = shouldAnimate ? 26 + Math.sin(t * 4.2) * 3.8 : 26;
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 2.3;
        ctx.beginPath();
        for (let x = 0; x <= W; x += 2) {
          const dist = (x - W * 0.5) / 22;
          const bell = Math.exp(-dist * dist * 1.25) * peak;
          const y = 41 - bell;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.fillStyle = stroke;
        ctx.beginPath();
        ctx.arc(W * 0.5, 41 - peak - 4.5, 3.2, 0, Math.PI * 2);
        ctx.fill();
      } else if (id === 'lirih') {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 2.1;
        const phase = shouldAnimate ? t * 1.5 : 0;
        ctx.beginPath();
        for (let x = 0; x <= W; x += 3) {
          const y = 36 + Math.sin((x / W) * Math.PI * 4.5 - phase) * 5.2;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        // Crescent moon
        const moonY = 16 + (shouldAnimate ? Math.sin(t * 1.8) * 1.6 : 0);
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 1.9;
        ctx.beginPath();
        ctx.arc(216, moonY, 7.5, 0.35 * Math.PI, 1.75 * Math.PI, false);
        ctx.arc(220, moonY - 1.5, 6.2, 1.55 * Math.PI, 0.52 * Math.PI, true);
        ctx.closePath();
        ctx.stroke();
      } else if (id === 'konser') {
        ctx.strokeStyle = muted;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(0, 46);
        ctx.lineTo(W, 46);
        ctx.stroke();
        const shift = shouldAnimate ? (t * 22) % 20 : 0;
        for (let i = 0; i < 4; i++) {
          const r = 18 + i * 20 + shift;
          const alpha = Math.max(0.08, 1 - r / 98);
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.strokeStyle = stroke;
          ctx.lineWidth = 2.2 - i * 0.25;
          ctx.beginPath();
          ctx.arc(W * 0.5, 46, r, Math.PI, 0, false);
          ctx.stroke();
          ctx.restore();
        }
      } else if (id === 'keliling') {
        ctx.strokeStyle = muted;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.ellipse(W * 0.5, 28, 76, 18, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = muted;
        ctx.beginPath();
        ctx.arc(W * 0.5, 28, 6, 0, Math.PI * 2);
        ctx.fill();
        const ang = shouldAnimate ? t * 2.1 : 0.72;
        const ox = W * 0.5 + Math.cos(ang) * 76;
        const oy = 28 + Math.sin(ang) * 18;
        const depthR = 4.2 + (Math.sin(ang) + 1) * 1.4;
        ctx.fillStyle = stroke;
        ctx.beginPath();
        ctx.arc(ox, oy, depthR, 0, Math.PI * 2);
        ctx.fill();
      } else if (id === 'lofi') {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 2.2;
        ctx.lineJoin = 'miter';
        const stepW = 14;
        const phase = shouldAnimate ? Math.floor(t * 6) : 0;
        ctx.beginPath();
        for (let i = 0; i <= Math.ceil(W / stepW); i++) {
          const x0 = i * stepW;
          const x1 = Math.min(W, (i + 1) * stepW);
          const sample = Math.sin((i + phase) * 0.78) * 13;
          const qy = 28 + Math.round(sample / 5) * 5;
          if (i === 0) ctx.moveTo(x0, qy);
          else ctx.lineTo(x0, qy);
          ctx.lineTo(x1, qy);
        }
        ctx.stroke();
        ctx.fillStyle = stroke;
        for (let d = 0; d < 3; d++) {
          const dx = 36 + d * 68;
          const dy = d === 1 ? 45 : 9;
          ctx.fillRect(dx, dy + (shouldAnimate ? Math.sin(t * 5 + d * 2) * 2 : 0), 3.5, 3.5);
        }
      } else if (id === 'slowed_reverb') {
        const phase = shouldAnimate ? t * 1.35 : 0.2;
        for (let layer = 2; layer >= 0; layer--) {
          ctx.save();
          ctx.strokeStyle = layer === 0 ? stroke : muted;
          ctx.globalAlpha = layer === 0 ? 1 : layer === 1 ? 0.72 : 0.44;
          ctx.lineWidth = 2.4 - layer * 0.45;
          ctx.beginPath();
          for (let x = 0; x <= W; x += 3) {
            const y = 28 - Math.sin(((x - layer * 18) / W) * Math.PI * 2.1 - phase) * (17 - layer * 2);
            if (x === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
          ctx.restore();
        }
      } else if (id === 'sped_up') {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 2.2;
        const phase = shouldAnimate ? t * 5.8 : 0;
        ctx.beginPath();
        for (let x = 0; x <= W; x += 2) {
          const y = 28 + Math.sin((x / W) * Math.PI * 14 - phase) * 12.5;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      } else if (id === 'nightcore') {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 2.1;
        const phase = shouldAnimate ? t * 8.4 : 0;
        ctx.beginPath();
        for (let x = 0; x <= W; x += 2) {
          const env = 0.7 + 0.3 * Math.sin((x / W) * Math.PI * 3 + phase * 0.25);
          const y = 28 + Math.sin((x / W) * Math.PI * 24 - phase) * 13 * env;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }

      ctx.restore();
    };

    if (!shouldAnimate) {
      draw(0);
      return;
    }
    const tick = (now: number) => {
      draw(now);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [id, active, hovered]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: '100%', height: 52, display: 'block' }}
      aria-hidden="true"
    />
  );
}

export interface StudioTurntableCanvasProps {
  playing: boolean;
  rate: number;
  coverUrl?: string | null;
  deckLabel: 'A' | 'B';
  accentColor?: string;
  size?: number;
  onJog?: (deltaSec: number) => void;
}

/**
 * Procedural metallic turntable platter + 96 strobe dots + anisotropic lacquer grooves
 * + rotating cue tape + articulated tonearm (faithful to reference a/y1 SKSL shader).
 */
export function StudioTurntableCanvas({
  playing,
  rate,
  coverUrl,
  deckLabel,
  accentColor = '#3b95d2',
  size = 186,
  onJog,
}: StudioTurntableCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const angleRef = useRef(0);
  const armRef = useRef(playing ? 1 : 0);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const dragRef = useRef<{ active: boolean; lastX: number }>({ active: false, lastX: 0 });

  useEffect(() => {
    if (!coverUrl) {
      imgRef.current = null;
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => { imgRef.current = img; };
    img.src = coverUrl;
  }, [coverUrl]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);

    let raf = 0;
    let lastTs = performance.now();

    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      if (playing && !dragRef.current.active) {
        angleRef.current += dt * (Math.PI * 2) * (33.33 / 60) * Math.max(0.4, rate);
      }
      const targetArm = playing ? 1 : 0;
      armRef.current += (targetArm - armRef.current) * Math.min(1, dt * 6.5);

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);

      const cx = size * 0.48;
      const cy = size * 0.51;
      const R = size * 0.43;

      // 1. Cast aluminum rim
      const rimGrad = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
      rimGrad.addColorStop(0, '#c6cdd6');
      rimGrad.addColorStop(0.35, '#59616a');
      rimGrad.addColorStop(0.7, '#272b30');
      rimGrad.addColorStop(1, '#9ca5b0');
      ctx.fillStyle = rimGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.fill();

      // 2. 96 rotating strobe dots along outer bevel (a/y1)
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angleRef.current);
      const strobeR = R * 0.94;
      for (let i = 0; i < 48; i++) {
        const a = (i / 48) * Math.PI * 2;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(235, 240, 246, 0.72)' : 'rgba(180, 190, 200, 0.36)';
        ctx.beginPath();
        ctx.arc(Math.cos(a) * strobeR, Math.sin(a) * strobeR, R * 0.017, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // 3. Obsidian vinyl disc
      const discR = R * 0.88;
      ctx.fillStyle = '#0e1013';
      ctx.beginPath();
      ctx.arc(cx, cy, discR, 0, Math.PI * 2);
      ctx.fill();

      // 4. Anisotropic twin-fan lacquer specular sheen (a/y1)
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, discR, 0, Math.PI * 2);
      ctx.clip();
      for (let f = 0; f < 2; f++) {
        const startA = -0.85 + f * Math.PI;
        const sheen = ctx.createRadialGradient(cx, cy, discR * 0.36, cx, cy, discR);
        sheen.addColorStop(0, 'rgba(255,255,255,0)');
        sheen.addColorStop(0.5, 'rgba(255,255,255,0.13)');
        sheen.addColorStop(1, 'rgba(255,255,255,0.02)');
        ctx.fillStyle = sheen;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, discR, startA, startA + 0.7);
        ctx.closePath();
        ctx.fill();
      }
      // Micro vinyl grooves
      for (let g = 0.42; g < 0.96; g += 0.055) {
        ctx.strokeStyle = 'rgba(255,255,255,0.045)';
        ctx.lineWidth = 0.75;
        ctx.beginPath();
        ctx.arc(cx, cy, discR * g, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();

      // 5. Rotating label + cover + white cue tape strip
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angleRef.current);

      const labelR = discR * 0.38;
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, labelR, 0, Math.PI * 2);
      ctx.clip();
      if (imgRef.current) {
        ctx.drawImage(imgRef.current, -labelR, -labelR, labelR * 2, labelR * 2);
      } else {
        const lg = ctx.createLinearGradient(-labelR, -labelR, labelR, labelR);
        lg.addColorStop(0, accentColor);
        lg.addColorStop(1, '#161b22');
        ctx.fillStyle = lg;
        ctx.fillRect(-labelR, -labelR, labelR * 2, labelR * 2);
        ctx.fillStyle = '#ffffff';
        ctx.font = `800 ${Math.round(labelR * 0.72)}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(deckLabel, 0, 1);
      }
      ctx.restore();

      // White cue tape mark on vinyl (a/y1 cue tape!)
      ctx.fillStyle = 'rgba(246, 248, 252, 0.92)';
      ctx.fillRect(labelR + 3, -2.1, discR * 0.46, 4.2);

      // Metallic spindle pin
      ctx.fillStyle = '#e6ebf2';
      ctx.beginPath();
      ctx.arc(0, 0, R * 0.046, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#181c20';
      ctx.beginPath();
      ctx.arc(0, 0, R * 0.018, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 6. Articulated metallic tonearm (top-right pivot)
      const pivX = size * 0.89;
      const pivY = size * 0.17;
      ctx.save();
      ctx.fillStyle = '#2d333b';
      ctx.beginPath();
      ctx.arc(pivX, pivY, size * 0.068, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      const armAng = 0.08 + armRef.current * 0.34;
      ctx.translate(pivX, pivY);
      ctx.rotate(armAng);
      ctx.strokeStyle = '#cfd6de';
      ctx.lineWidth = Math.max(2.4, size * 0.018);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-size * 0.04, size * 0.44);
      ctx.lineTo(-size * 0.14, size * 0.56);
      ctx.stroke();
      // Headshell
      ctx.fillStyle = playing ? accentColor : '#6e7681';
      ctx.fillRect(-size * 0.175, size * 0.54, size * 0.065, size * 0.09);
      ctx.restore();

      ctx.restore();
      raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [playing, rate, deckLabel, accentColor, size]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: size, height: size, cursor: onJog ? 'grab' : 'default', display: 'block', touchAction: 'none' }}
      onPointerDown={(e) => {
        if (!onJog) return;
        dragRef.current = { active: true, lastX: e.clientX };
        (e.currentTarget as HTMLCanvasElement).setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (!dragRef.current.active || !onJog) return;
        const dx = e.clientX - dragRef.current.lastX;
        dragRef.current.lastX = e.clientX;
        angleRef.current += dx * 0.025;
        onJog(dx * 0.08);
      }}
      onPointerUp={() => {
        dragRef.current.active = false;
      }}
      onPointerCancel={() => {
        dragRef.current.active = false;
      }}
      title={onJog ? 'Geser piringan untuk jog / scratch' : undefined}
    />
  );
}

export interface StudioKnobCanvasProps {
  label: string;
  value: number; // -1..1 or 0..1
  min: number;
  max: number;
  defaultValue?: number;
  accent?: string;
  size?: number;
  onChange: (next: number) => void;
}

/**
 * 22-flute brushed-metal rotary knob rendered on pure Canvas (a/y1 SKSL shader).
 * Supports vertical drag, mouse wheel, and double-click to reset.
 */
export function StudioKnobCanvas({
  label,
  value,
  min,
  max,
  defaultValue = 0,
  accent = '#eff1f5',
  size = 50,
  onChange,
}: StudioKnobCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<{ active: boolean; startY: number; startVal: number }>({
    active: false,
    startY: 0,
    startVal: value,
  });

  const norm = Math.max(0, Math.min(1, (value - min) / Math.max(0.0001, max - min)));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);

    const cx = size * 0.5;
    const cy = size * 0.5;
    const r = size * 0.36;
    const startA = Math.PI * 0.75;
    const sweep = Math.PI * 1.5;
    const valA = startA + norm * sweep;

    // Track arc
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx, cy, r + 5, startA, startA + sweep);
    ctx.stroke();

    // Active value arc
    const zeroNorm = (defaultValue - min) / Math.max(0.0001, max - min);
    const zeroA = startA + zeroNorm * sweep;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, r + 5, Math.min(zeroA, valA), Math.max(zeroA, valA));
    ctx.stroke();

    // 22 radial flutes on outer metal rim (a/y1)
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2 + valA * 0.6;
      const shade = 0.25 + 0.55 * (0.5 + 0.5 * Math.cos(a + 0.7));
      ctx.strokeStyle = `rgba(215, 224, 234, ${shade * 0.5})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (r * 0.82), cy + Math.sin(a) * (r * 0.82));
      ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      ctx.stroke();
    }

    // Turned metal cap
    const capGrad = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
    capGrad.addColorStop(0, '#464d56');
    capGrad.addColorStop(0.5, '#21252a');
    capGrad.addColorStop(1, '#121518');
    ctx.fillStyle = capGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.84, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Glowing indicator groove
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(valA) * (r * 0.24), cy + Math.sin(valA) * (r * 0.24));
    ctx.lineTo(cx + Math.cos(valA) * (r * 0.78), cy + Math.sin(valA) * (r * 0.78));
    ctx.stroke();

    ctx.restore();
  }, [norm, min, max, defaultValue, accent, size]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
      <canvas
        ref={canvasRef}
        style={{ width: size, height: size, cursor: 'ns-resize', touchAction: 'none' }}
        onPointerDown={(e) => {
          dragRef.current = { active: true, startY: e.clientY, startVal: value };
          (e.currentTarget as HTMLCanvasElement).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!dragRef.current.active) return;
          const dy = dragRef.current.startY - e.clientY;
          const next = Math.max(min, Math.min(max, dragRef.current.startVal + (dy / 90) * (max - min)));
          onChange(Number(next.toFixed(2)));
        }}
        onPointerUp={() => { dragRef.current.active = false; }}
        onPointerCancel={() => { dragRef.current.active = false; }}
        onDoubleClick={() => onChange(defaultValue)}
        onWheel={(e) => {
          e.preventDefault();
          const step = (max - min) * 0.05;
          const next = Math.max(min, Math.min(max, value + (e.deltaY < 0 ? step : -step)));
          onChange(Number(next.toFixed(2)));
        }}
        title={`${label}: ${value} (klik 2x untuk reset)`}
      />
      <span style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--ink-muted)', letterSpacing: '0.02em' }}>
        {label}
      </span>
    </div>
  );
}

/**
 * Mode Panggung ambient edge shader canvas (a/hn edge aurora + a/cn volumetric light beams).
 */
export function StageEdgeCanvas({ active, accentRgb = '59, 149, 210' }: { active: boolean; accentRgb?: string }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      canvas.width = Math.max(320, Math.round(w * 0.5));
      canvas.height = Math.max(200, Math.round(h * 0.5));
    };
    resize();
    window.addEventListener('resize', resize);

    let raf = 0;
    const draw = (ms: number) => {
      const t = ms / 1000;
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      // Volumetric stage light beams (a/cn)
      for (let i = 0; i < 3; i++) {
        const bx = w * (0.22 + i * 0.28) + Math.sin(t * (0.45 + i * 0.14) + i) * w * 0.08;
        const grad = ctx.createLinearGradient(bx, 0, bx + Math.sin(t * 0.5 + i) * 90, h * 0.85);
        grad.addColorStop(0, `rgba(${accentRgb}, ${active ? 0.19 : 0.08})`);
        grad.addColorStop(0.6, `rgba(${accentRgb}, ${active ? 0.06 : 0.02})`);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(bx - 16, 0);
        ctx.lineTo(bx + 16, 0);
        ctx.lineTo(bx + 140 + Math.sin(t * 0.6 + i) * 35, h);
        ctx.lineTo(bx - 120 + Math.sin(t * 0.6 + i) * 35, h);
        ctx.closePath();
        ctx.fill();
      }

      // Edge aurora veil ribbon along bottom (a/hn veil)
      const veilGrad = ctx.createLinearGradient(0, h, 0, h * 0.62);
      veilGrad.addColorStop(0, `rgba(${accentRgb}, ${active ? 0.26 : 0.1})`);
      veilGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = veilGrad;
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w; x += 18) {
        const wave = Math.sin(x * 0.014 + t * 1.4) * 18 + Math.cos(x * 0.028 - t * 1.9) * 10;
        ctx.lineTo(x, h * 0.78 + wave);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();

      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, [active, accentRgb]);

  return (
    <canvas
      ref={canvasRef}
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
        zIndex: 1,
        mixBlendMode: 'screen',
      }}
      aria-hidden="true"
    />
  );
}

interface WaterRing {
  x: number;
  y: number;
  born: number;
  maxR: number;
  strength: number;
}

/**
 * Real Liquid Glass Water Ripple Canvas (a/je ring0..ring2 + spotlight).
 * Spawns expanding refractive rings when pressing any .liquid-glass surface
 * WITHOUT applying CSS transform to fixed bars (zero layout shift!).
 */
export function LiquidWaterCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const rings: WaterRing[] = [];
    let raf = 0;

    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(window.innerWidth * dpr);
      canvas.height = Math.round(window.innerHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const onPointerDown = (e: PointerEvent) => {
      const mode = document.documentElement.dataset.water;
      const perf = document.documentElement.dataset.perf;
      if (mode === 'off' || perf === 'saver') return;
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const glass = target.closest('.liquid-glass, .btn-primary, .btn-circle-glass, .spine-card, .sound-wave-card');
      if (!glass) return;
      const strong = mode === 'strong';
      rings.push({
        x: e.clientX,
        y: e.clientY,
        born: performance.now(),
        maxR: strong ? 128 : 88,
        strength: strong ? 0.42 : 0.24,
      });
      if (rings.length > 6) rings.shift();
      if (!raf) raf = requestAnimationFrame(tick);
    };

    const tick = (now: number) => {
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      const isLight = document.documentElement.dataset.theme === 'light';
      const dur = 640;

      for (let i = rings.length - 1; i >= 0; i--) {
        const ring = rings[i];
        const age = now - ring.born;
        if (age >= dur) {
          rings.splice(i, 1);
          continue;
        }
        const p = age / dur;
        const ease = 1 - Math.pow(1 - p, 3);
        const r = 10 + ease * ring.maxR;
        const alpha = (1 - p) * (1 - p) * ring.strength;

        // Primary refractive crest + inner secondary harmonic ring (a/je ring0/ring1)
        ctx.strokeStyle = isLight
          ? `rgba(0, 110, 165, ${alpha})`
          : `rgba(255, 255, 255, ${alpha})`;
        ctx.lineWidth = 2.2 * (1 - p * 0.55);
        ctx.beginPath();
        ctx.arc(ring.x, ring.y, r, 0, Math.PI * 2);
        ctx.stroke();

        if (r > 22) {
          ctx.strokeStyle = isLight
            ? `rgba(255, 255, 255, ${alpha * 0.7})`
            : `rgba(140, 210, 255, ${alpha * 0.6})`;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(ring.x, ring.y, r * 0.72, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      if (rings.length > 0) {
        raf = requestAnimationFrame(tick);
      } else {
        raf = 0;
      }
    };

    window.addEventListener('pointerdown', onPointerDown, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('resize', resize);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      style={{
        position: 'fixed',
        inset: 0,
        width: '100vw',
        height: '100vh',
        pointerEvents: 'none',
        zIndex: 95,
      }}
      aria-hidden="true"
    />
  );
}
