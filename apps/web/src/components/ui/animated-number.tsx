'use client';

import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { cn } from '@/lib/utils';

export function AnimatedNumber({
  value,
  className,
}: {
  value: string | number;
  className?: string;
}) {
  const chars = String(value).split('');

  return (
    <span className={cn('inline-flex items-baseline tabular-nums', className)}>
      {chars.map((char, idx) => (
        <span
          key={`${idx}-${chars.length}`}
          className="relative inline-block overflow-hidden"
        >
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span
              key={char}
              initial={{ y: '45%', opacity: 0 }}
              animate={{ y: '0%', opacity: 1 }}
              exit={{ y: '-45%', opacity: 0 }}
              transition={{ duration: 0.28, ease: 'easeOut' }}
              className="inline-block"
            >
              {char}
            </motion.span>
          </AnimatePresence>
        </span>
      ))}
    </span>
  );
}
