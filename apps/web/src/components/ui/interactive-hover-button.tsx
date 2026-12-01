'use client';

import React from 'react';
import { ArrowRight } from 'lucide-react';
import { cn } from '@/lib/utils';

export function InteractiveHoverButton({
  children,
  className,
  disabled,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      disabled={disabled}
      className={cn(
        'group relative inline-flex items-center justify-center cursor-pointer overflow-hidden rounded-full border border-[#cc785c]/40 bg-[#faf9f5] px-4 py-2 text-xs sm:text-sm font-medium text-[#141413] transition-colors disabled:opacity-50 disabled:cursor-not-allowed',
        className
      )}
      {...props}
    >
      <span className="flex items-center gap-2">
        <span className="h-2 w-2 rounded-full bg-[#cc785c] transition-transform duration-300 group-hover:scale-[18]" />
        <span className="relative z-10 inline-block transition-all duration-300 group-hover:translate-x-6 group-hover:opacity-0">
          {children}
        </span>
      </span>
      <span className="absolute inset-0 z-10 flex items-center justify-center gap-1.5 text-white opacity-0 -translate-x-4 transition-all duration-300 group-hover:translate-x-0 group-hover:opacity-100">
        <span>{children}</span>
        <ArrowRight className="h-3.5 w-3.5" />
      </span>
    </button>
  );
}
