'use client';

import React, { useId } from 'react';
import { cn } from '@/lib/utils';

export interface MorphTextProps {
  words?: string[];
  interval?: number;
  subtext?: string;
  fontSize?: string;
  className?: string;
  textClassName?: string;
  subtextClassName?: string;
}

export function MorphText({
  words = ['WATERSHED', 'CLOUDBURST', 'EARLY WARNING'],
  interval = 2800,
  subtext,
  fontSize = 'clamp(2.1rem, 4.4vw, 3.5rem)',
  className,
  textClassName,
  subtextClassName,
}: MorphTextProps) {
  const uid = useId().replace(/:/g, '');
  const filterId = `morph-threshold-${uid}`;
  const totalDuration = (interval / 1000) * words.length;
  const wordDuration = interval / 1000;

  return (
    <div className={cn('morph-text-root relative flex flex-col items-start', className)}>
      <svg
        aria-hidden="true"
        focusable="false"
        style={{ position: 'absolute', width: 0, height: 0, pointerEvents: 'none' }}
      >
        <defs>
          <filter id={filterId}>
            <feColorMatrix
              in="SourceGraphic"
              type="matrix"
              values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 25 -9"
              result="goo"
            />
            <feComposite in="SourceGraphic" in2="goo" operator="atop" />
          </filter>
        </defs>
      </svg>

      <div
        className={cn(
          'relative select-none font-serif font-medium tracking-tight text-[#141413]',
          textClassName
        )}
        style={{
          fontSize,
          filter: `url(#${filterId})`,
        }}
      >
        <div
          className="relative flex items-center justify-start"
          style={{ height: '1.15em', minWidth: '13ch' }}
        >
          {words.map((word, i) => (
            <span
              key={`${word}-${i}`}
              className="absolute left-0 top-1/2 whitespace-nowrap"
              style={{
                transform: 'translateY(-50%)',
                opacity: 0,
                animationName: 'morph-word-rotate',
                animationDuration: `${totalDuration}s`,
                animationDelay: `${i * wordDuration}s`,
                animationTimingFunction: 'ease-in-out',
                animationIterationCount: 'infinite',
                animationFillMode: 'both',
              }}
            >
              {word}
            </span>
          ))}
        </div>
      </div>

      {subtext && (
        <p
          className={cn(
            'mt-2 uppercase tracking-[0.18em] text-[#6c6a64] text-xs',
            subtextClassName
          )}
        >
          {subtext}
        </p>
      )}

      <style>{`
        @keyframes morph-word-rotate {
          0% {
            opacity: 0;
            filter: blur(14px);
            transform: translateY(-50%) scale(0.88);
          }
          6% {
            opacity: 0.6;
            filter: blur(6px);
          }
          16%, 34% {
            opacity: 1;
            filter: blur(0px);
            transform: translateY(-50%) scale(1);
          }
          44% {
            opacity: 0.5;
            filter: blur(6px);
          }
          50%, 100% {
            opacity: 0;
            filter: blur(14px);
            transform: translateY(-50%) scale(1.08);
          }
        }
      `}</style>
    </div>
  );
}

export default MorphText;
