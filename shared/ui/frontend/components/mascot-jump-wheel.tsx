'use client';

// Visual pieces of the mascot's teleport: the portals, the energy wave and the
// page-change sweep. Presentational only; FloatingMascot runs the timeline.
// Not part of the public shared/ui surface.

import { motion } from 'motion/react';

// ── portal: a glowing ring seen at an angle, with a light column ───────────
export function Portal({ x, y, width, open, flip = false }: { x: number; y: number; width: number; open: boolean; flip?: boolean }) {
  return (
    <motion.div
      aria-hidden
      className="pointer-events-none fixed left-0 top-0 z-[39]"
      style={{ left: x - width / 2, top: y - width / 2, width, height: width }}
      initial={{ opacity: 0, scale: 0.2 }}
      animate={{ opacity: open ? 1 : 0, scale: open ? 1 : 0.2 }}
      transition={{ duration: open ? 0.32 : 0.28, ease: open ? 'easeOut' : 'easeIn' }}
    >
      {/* light column rising out of (or falling from) the ring */}
      <div
        className="absolute left-1/2 w-[62%] -translate-x-1/2"
        style={{
          height: width * 1.1,
          ...(flip ? { top: '50%' } : { bottom: '50%' }),
          background: `linear-gradient(${flip ? 'to bottom' : 'to top'}, rgba(103,232,249,0.55), rgba(59,130,246,0.15) 55%, transparent)`,
          filter: 'blur(1px)',
        }}
      />
      {/* the ring, squashed so it lies flat */}
      <div className="absolute inset-0" style={{ transform: 'scaleY(0.26)' }}>
        <div
          className="absolute inset-0 rounded-full"
          style={{ background: 'radial-gradient(circle, rgba(165,243,252,0.95) 0%, rgba(59,130,246,0.75) 38%, rgba(30,64,175,0.35) 58%, transparent 70%)' }}
        />
        <motion.div
          className="absolute inset-[4%] rounded-full"
          style={{
            background: 'conic-gradient(from 0deg, #67e8f9, transparent 25%, #3b82f6 50%, transparent 75%, #67e8f9)',
            WebkitMask: 'radial-gradient(circle, transparent 58%, #000 60%, #000 70%, transparent 72%)',
            mask: 'radial-gradient(circle, transparent 58%, #000 60%, #000 70%, transparent 72%)',
            filter: 'drop-shadow(0 0 6px #22d3ee)',
          }}
          animate={{ rotate: 360 }}
          transition={{ duration: 1.1, repeat: Infinity, ease: 'linear' }}
        />
        <div className="absolute inset-0 rounded-full border-2 border-cyan-300/90 shadow-[0_0_18px_rgba(34,211,238,0.9)]" />
      </div>
    </motion.div>
  );
}

// ── energy wave from the cube when it reaches the centre ───────────────────
export function EnergyWave({ x, y, id }: { x: number; y: number; id: number }) {
  return (
    <motion.div
      key={id}
      aria-hidden
      className="pointer-events-none fixed z-[44] rounded-full border-2 border-cyan-300"
      style={{ left: x - 40, top: y - 40, width: 80, height: 80, boxShadow: '0 0 24px rgba(34,211,238,0.8), inset 0 0 24px rgba(34,211,238,0.5)' }}
      initial={{ scale: 0.2, opacity: 0.95 }}
      animate={{ scale: 16, opacity: 0 }}
      transition={{ duration: 0.75, ease: 'easeOut' }}
    />
  );
}

// ── the page change: a cyan scan line sweeps the screen ────────────────────
export function ScanSweep({ id }: { id: number }) {
  return (
    <motion.div key={id} aria-hidden className="pointer-events-none fixed inset-0 z-[48]">
      <motion.div
        className="absolute inset-0 bg-cyan-300"
        initial={{ opacity: 0.18 }}
        animate={{ opacity: 0 }}
        transition={{ duration: 0.45 }}
      />
      <motion.div
        className="absolute left-0 right-0 h-24"
        style={{ background: 'linear-gradient(to bottom, transparent, rgba(103,232,249,0.55) 45%, rgba(224,242,254,0.9) 50%, rgba(103,232,249,0.55) 55%, transparent)' }}
        initial={{ top: '-12%' }}
        animate={{ top: '110%' }}
        transition={{ duration: 0.45, ease: 'easeIn' }}
      />
    </motion.div>
  );
}

export const WHEEL_CENTRE_OFFSET_Y = 0; // the wheel is centred on the screen
