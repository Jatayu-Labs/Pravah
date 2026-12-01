'use client';

import React from 'react';
import { cn } from '@/lib/utils';

export interface RadialGlowButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  children?: React.ReactNode;
}

export function RadialGlowButton({
  children = 'Inspect AI',
  className,
  ...props
}: RadialGlowButtonProps) {
  return (
    <div className="relative inline-block">
      <style>{`
        @property --rg-pos-x { syntax: '<percentage>'; initial-value: 40%; inherits: false; }
        @property --rg-pos-y { syntax: '<percentage>'; initial-value: 140%; inherits: false; }
        @property --rg-spread-x { syntax: '<percentage>'; initial-value: 130%; inherits: false; }
        @property --rg-spread-y { syntax: '<percentage>'; initial-value: 170%; inherits: false; }
        @property --rg-color-1 { syntax: '<color>'; initial-value: #181715; inherits: false; }
        @property --rg-color-2 { syntax: '<color>'; initial-value: #3a231c; inherits: false; }
        @property --rg-color-3 { syntax: '<color>'; initial-value: #cc785c; inherits: false; }
        @property --rg-color-4 { syntax: '<color>'; initial-value: #e8a55a; inherits: false; }
        @property --rg-color-5 { syntax: '<color>'; initial-value: #141413; inherits: false; }
        @property --rg-border-angle { syntax: '<angle>'; initial-value: 180deg; inherits: true; }
        @property --rg-border-color-1 { syntax: '<color>'; initial-value: rgba(232, 165, 90, 0.55); inherits: true; }
        @property --rg-border-color-2 { syntax: '<color>'; initial-value: rgba(204, 120, 92, 0.25); inherits: true; }
        @property --rg-stop-1 { syntax: '<percentage>'; initial-value: 37.35%; inherits: false; }
        @property --rg-stop-2 { syntax: '<percentage>'; initial-value: 61.36%; inherits: false; }
        @property --rg-stop-3 { syntax: '<percentage>'; initial-value: 78.42%; inherits: false; }
        @property --rg-stop-4 { syntax: '<percentage>'; initial-value: 93.52%; inherits: false; }
        @property --rg-stop-5 { syntax: '<percentage>'; initial-value: 100%; inherits: false; }

        .rg-button {
          --transition: 0.25s;
          --speed: 1.2s;
          --cut: 1px;
          --bg: radial-gradient(
            var(--rg-spread-x) var(--rg-spread-y) at var(--rg-pos-x) var(--rg-pos-y),
            var(--rg-color-1) var(--rg-stop-1),
            var(--rg-color-2) var(--rg-stop-2),
            var(--rg-color-3) var(--rg-stop-3),
            var(--rg-color-4) var(--rg-stop-4),
            var(--rg-color-5) var(--rg-stop-5)
          );
          position: relative;
          min-height: 40px;
          padding: 10px 18px;
          border: none;
          border-radius: 9999px;
          font-family: inherit;
          font-size: 13px;
          font-weight: 500;
          line-height: 18px;
          color: #faf9f5;
          background: var(--bg);
          cursor: pointer;
          overflow: hidden;
          transition:
            --rg-pos-x .65s, --rg-pos-y .65s,
            --rg-spread-x .65s, --rg-spread-y .65s,
            --rg-color-1 .65s, --rg-color-2 .65s, --rg-color-3 .65s, --rg-color-4 .65s,
            --rg-border-angle .65s, --rg-stop-1 .65s, --rg-stop-2 .65s, --rg-stop-3 .65s;
        }

        .rg-button::before {
          content: '';
          position: absolute;
          inset: 0;
          padding: 1px;
          border-radius: inherit;
          background-image: linear-gradient(var(--rg-border-angle), var(--rg-border-color-1), var(--rg-border-color-2));
          mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
          mask-composite: exclude;
          pointer-events: none;
        }

        .rg-button:hover {
          --rg-pos-x: 0%;
          --rg-pos-y: 115%;
          --rg-spread-x: 115%;
          --rg-spread-y: 115%;
          --rg-color-1: #141413;
          --rg-color-2: #e8a55a;
          --rg-color-3: #cc785c;
          --rg-color-4: #3a231c;
          --rg-stop-1: 0%;
          --rg-stop-2: 14%;
          --rg-stop-3: 42%;
          --rg-border-angle: 200deg;
          --button-line-opacity: 1;
        }

        .rg-label {
          position: relative;
          z-index: 1;
          display: inline-flex;
          align-items: center;
          gap: 6px;
        }

        .rg-bg {
          position: absolute;
          inset: var(--cut);
          background: var(--bg);
          border-radius: inherit;
        }

        .rg-shine {
          position: absolute;
          inset: 0;
          container-type: size;
          border-radius: inherit;
          mix-blend-mode: soft-light;
          opacity: var(--button-line-opacity, 0);
          transition: opacity 0.3s;
          overflow: visible;
        }

        .rg-shine span {
          position: absolute;
          inset: 0;
          height: 100cqh;
          aspect-ratio: 1;
          animation: rg-slide var(--speed) ease-in-out infinite alternate;
        }

        .rg-shine span::before {
          content: "";
          position: absolute;
          inset: -100%;
          background: conic-gradient(
            from 225deg,
            transparent 0,
            #fff 90deg,
            transparent 90deg
          );
          animation: rg-spin calc(var(--speed) * 2) infinite linear;
        }

        @keyframes rg-spin {
          0% { rotate: 0deg; }
          100% { rotate: 360deg; }
        }

        @keyframes rg-slide {
          to { transform: translate(calc(100cqw - 100%), 0); }
        }
      `}</style>

      <button className={cn('rg-button', className)} type="button" {...props}>
        <span className="rg-shine">
          <span />
        </span>
        <span className="rg-bg" />
        <span className="rg-label">{children}</span>
      </button>
    </div>
  );
}

export default RadialGlowButton;
