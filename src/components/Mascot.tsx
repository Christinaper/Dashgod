// src/components/Mascot.tsx
import { useEffect, useRef } from "react";

export type MascotState = "idle" | "thinking" | "talking" | "listening";

interface Props {
  state: MascotState;
  onClick?: () => void;
}

// ── canvas painter ────────────────────────────────────────────────────────────

function drawFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,           // time in seconds
  state: MascotState
) {
  ctx.clearRect(0, 0, w, h);

  const cx = w / 2;
  const cy = h / 2 - 10;

  // ── per-state animation params ────────────────────────────────────────────
  let breathScale = 1;
  let eyeOpenness = 1;
  let pupilOffset = { x: 0, y: 0 };
  let ringOpacity = 0;
  let ringScale = 1;
  let orbitAngle = 0;
  let bodyGlow = 0;

  if (state === "idle") {
    breathScale = 1 + Math.sin(t * 1.1) * 0.022;
    eyeOpenness = 0.85 + Math.sin(t * 0.7) * 0.15;
    pupilOffset = {
      x: Math.sin(t * 0.3) * 2.5,
      y: Math.cos(t * 0.2) * 1.5,
    };
    bodyGlow = 0.08 + Math.sin(t * 1.1) * 0.04;
  } else if (state === "thinking") {
    breathScale = 1 + Math.sin(t * 2.2) * 0.015;
    eyeOpenness = 0.4 + Math.sin(t * 3) * 0.3;
    orbitAngle = t * 2.4;
    ringOpacity = 0.5 + Math.sin(t * 1.5) * 0.2;
    ringScale = 1 + Math.sin(t * 2) * 0.06;
    bodyGlow = 0.18 + Math.sin(t * 2.2) * 0.08;
  } else if (state === "talking") {
    breathScale = 1 + Math.sin(t * 4) * 0.028;
    eyeOpenness = 0.7 + Math.sin(t * 5.5) * 0.3;
    pupilOffset = { x: Math.sin(t * 3) * 3, y: 0 };
    bodyGlow = 0.22 + Math.sin(t * 4) * 0.1;
    ringOpacity = 0.3 + Math.sin(t * 4) * 0.15;
    ringScale = 1 + Math.sin(t * 3.5) * 0.04;
  } else if (state === "listening") {
    breathScale = 1 + Math.sin(t * 1.6) * 0.02;
    eyeOpenness = 1;
    pupilOffset = { x: 0, y: -1 };
    bodyGlow = 0.14;
    ringOpacity = 0.6 + Math.sin(t * 1.5) * 0.15;
    ringScale = 1 + Math.sin(t * 1.2) * 0.04;
  }

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(breathScale, breathScale);

  const R = Math.min(w, h) * 0.22;  // body radius

  // ── outer glow ring ───────────────────────────────────────────────────────
  if (ringOpacity > 0) {
    ctx.save();
    ctx.scale(ringScale, ringScale);
    ctx.beginPath();
    ctx.arc(0, 0, R * 1.55, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(78,201,148,${ringOpacity * 0.35})`;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 6]);
    ctx.lineDashOffset = -t * 18;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // ── body glow (soft fill before body) ─────────────────────────────────────
  if (bodyGlow > 0) {
    const grad = ctx.createRadialGradient(0, 0, R * 0.4, 0, 0, R * 1.3);
    grad.addColorStop(0, `rgba(78,201,148,${bodyGlow})`);
    grad.addColorStop(1, "rgba(78,201,148,0)");
    ctx.beginPath();
    ctx.arc(0, 0, R * 1.3, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();
  }

  // ── body hexagon ──────────────────────────────────────────────────────────
  ctx.beginPath();
  const sides = 6;
  for (let i = 0; i < sides; i++) {
    const angle = (Math.PI / 3) * i - Math.PI / 6;
    const x = Math.cos(angle) * R;
    const y = Math.sin(angle) * R;
    i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = "#111b16";
  ctx.fill();
  ctx.strokeStyle = "#4ec994";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // ── inner hex detail ──────────────────────────────────────────────────────
  ctx.beginPath();
  for (let i = 0; i < sides; i++) {
    const angle = (Math.PI / 3) * i - Math.PI / 6;
    const x = Math.cos(angle) * R * 0.72;
    const y = Math.sin(angle) * R * 0.72;
    i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.strokeStyle = "rgba(78,201,148,0.2)";
  ctx.lineWidth = 0.8;
  ctx.stroke();

  // ── eyes ──────────────────────────────────────────────────────────────────
  const eyeY = -R * 0.15;
  const eyeSpacing = R * 0.34;
  const eyeW = R * 0.18;
  const eyeH = R * 0.22 * eyeOpenness;

  for (const side of [-1, 1]) {
    const ex = side * eyeSpacing;

    // eye socket
    ctx.beginPath();
    ctx.ellipse(ex, eyeY, eyeW, Math.max(eyeH, 1.5), 0, 0, Math.PI * 2);
    ctx.fillStyle = "#0b0b0b";
    ctx.fill();
    ctx.strokeStyle = "rgba(78,201,148,0.6)";
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // pupil
    if (eyeOpenness > 0.2) {
      const px = ex + pupilOffset.x * 0.6;
      const py = eyeY + pupilOffset.y * 0.6;
      ctx.beginPath();
      ctx.ellipse(px, py, eyeW * 0.48, eyeH * 0.55, 0, 0, Math.PI * 2);
      ctx.fillStyle = "#4ec994";
      ctx.fill();

      // pupil gleam
      ctx.beginPath();
      ctx.ellipse(px - eyeW * 0.12, py - eyeH * 0.15, eyeW * 0.13, eyeH * 0.14, 0, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255,255,255,0.55)";
      ctx.fill();
    }
  }

  // ── mouth ─────────────────────────────────────────────────────────────────
  const mouthY = R * 0.28;
  const mouthW = R * 0.32;

  if (state === "talking") {
    const mouthOpen = 0.08 + Math.abs(Math.sin(t * 8)) * 0.18;
    ctx.beginPath();
    ctx.ellipse(0, mouthY, mouthW, R * mouthOpen, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#0b0b0b";
    ctx.fill();
    ctx.strokeStyle = "rgba(78,201,148,0.7)";
    ctx.lineWidth = 0.8;
    ctx.stroke();
  } else if (state === "thinking") {
    // flat line with dots
    ctx.beginPath();
    ctx.moveTo(-mouthW, mouthY);
    ctx.lineTo(mouthW, mouthY);
    ctx.strokeStyle = "rgba(78,201,148,0.5)";
    ctx.lineWidth = 1;
    ctx.stroke();
    for (let d = 0; d < 3; d++) {
      const phase = (t * 3 + d * 0.7) % 2;
      const alpha = phase < 1 ? phase : 2 - phase;
      ctx.beginPath();
      ctx.arc(-mouthW + mouthW * d + mouthW * 0.33, mouthY - 5, 1.5, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(78,201,148,${alpha * 0.8})`;
      ctx.fill();
    }
  } else {
    // idle smile
    const smile = state === "idle" ? 0.12 : 0;
    ctx.beginPath();
    ctx.moveTo(-mouthW, mouthY);
    ctx.quadraticCurveTo(0, mouthY + R * smile, mouthW, mouthY);
    ctx.strokeStyle = "rgba(78,201,148,0.6)";
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // ── orbiting particle (thinking) ──────────────────────────────────────────
  if (state === "thinking" && ringOpacity > 0) {
    const ox = Math.cos(orbitAngle) * R * 1.55;
    const oy = Math.sin(orbitAngle) * R * 1.55;
    ctx.beginPath();
    ctx.arc(ox, oy, 3, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(78,201,148,${ringOpacity})`;
    ctx.fill();

    // trailing dots
    for (let tr = 1; tr <= 4; tr++) {
      const ta = orbitAngle - tr * 0.22;
      const tx2 = Math.cos(ta) * R * 1.55;
      const ty2 = Math.sin(ta) * R * 1.55;
      ctx.beginPath();
      ctx.arc(tx2, ty2, 2 - tr * 0.3, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(78,201,148,${(ringOpacity * (1 - tr * 0.22)).toFixed(2)})`;
      ctx.fill();
    }
  }

  ctx.restore();

  // ── state label ───────────────────────────────────────────────────────────
  const labelY = cy + Math.min(w, h) * 0.26 + 20;
  ctx.font = "400 9px 'JetBrains Mono', monospace";
  ctx.fillStyle = "rgba(78,201,148,0.45)";
  ctx.textAlign = "center";
  ctx.fillText(state, cx, labelY);
}

// ── component ─────────────────────────────────────────────────────────────────

export default function Mascot({ state, onClick }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef    = useRef<number>(0);
  const t0Ref     = useRef<number>(performance.now());
  const stateRef  = useRef<MascotState>(state);
  stateRef.current = state;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const loop = (now: number) => {
      const t = (now - t0Ref.current) / 1000;
      const { width: w, height: h } = canvas;
      drawFrame(ctx, w, h, t, stateRef.current);
      rafRef.current = requestAnimationFrame(loop);
    };

    rafRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafRef.current);
  }, []);

  return (
    <canvas
      ref={canvasRef}
      width={240}
      height={240}
      onClick={onClick}
      style={{ cursor: "pointer", display: "block" }}
    />
  );
}