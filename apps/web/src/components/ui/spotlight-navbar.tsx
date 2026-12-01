'use client';

import React, { useEffect, useRef, useState } from 'react';
import { animate } from 'framer-motion';
import { cn } from '@/lib/utils';

export interface NavItem {
  id: string;
  label: string;
}

export interface SpotlightNavbarProps {
  items: NavItem[];
  activeId: string;
  onSelect: (id: string) => void;
  className?: string;
}

export function SpotlightNavbar({
  items,
  activeId,
  onSelect,
  className,
}: SpotlightNavbarProps) {
  const navRef = useRef<HTMLDivElement>(null);
  const activeIndex = Math.max(
    0,
    items.findIndex((i) => i.id === activeId)
  );
  const [hoverX, setHoverX] = useState<number | null>(null);

  const spotlightX = useRef(0);
  const ambienceX = useRef(0);

  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;

    const handleMouseMove = (e: MouseEvent) => {
      const rect = nav.getBoundingClientRect();
      const x = e.clientX - rect.left;
      setHoverX(x);
      spotlightX.current = x;
      nav.style.setProperty('--spotlight-x', `${x}px`);
    };

    const handleMouseLeave = () => {
      setHoverX(null);
      const activeItem = nav.querySelector(`[data-index="${activeIndex}"]`);
      if (activeItem) {
        const navRect = nav.getBoundingClientRect();
        const itemRect = activeItem.getBoundingClientRect();
        const targetX = itemRect.left - navRect.left + itemRect.width / 2;

        animate(spotlightX.current, targetX, {
          type: 'spring',
          stiffness: 220,
          damping: 22,
          onUpdate: (v) => {
            spotlightX.current = v;
            nav.style.setProperty('--spotlight-x', `${v}px`);
          },
        });
      }
    };

    nav.addEventListener('mousemove', handleMouseMove);
    nav.addEventListener('mouseleave', handleMouseLeave);
    return () => {
      nav.removeEventListener('mousemove', handleMouseMove);
      nav.removeEventListener('mouseleave', handleMouseLeave);
    };
  }, [activeIndex]);

  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const activeItem = nav.querySelector(`[data-index="${activeIndex}"]`);
    if (activeItem) {
      const navRect = nav.getBoundingClientRect();
      const itemRect = activeItem.getBoundingClientRect();
      const targetX = itemRect.left - navRect.left + itemRect.width / 2;

      animate(ambienceX.current, targetX, {
        type: 'spring',
        stiffness: 220,
        damping: 22,
        onUpdate: (v) => {
          ambienceX.current = v;
          nav.style.setProperty('--ambience-x', `${v}px`);
        },
      });
    }
  }, [activeIndex]);

  return (
    <nav
      ref={navRef}
      className={cn(
        'spotlight-nav relative h-10 rounded-full border border-[#e6dfd8] bg-[#efe9de]/90 backdrop-blur-md shadow-xs overflow-hidden',
        className
      )}
    >
      <ul className="relative flex items-center h-full px-1.5 gap-0.5 z-10">
        {items.map((item, idx) => (
          <li key={item.id} className="relative h-full flex items-center justify-center">
            <button
              type="button"
              data-index={idx}
              onClick={() => onSelect(item.id)}
              className={cn(
                'px-3.5 py-1.5 text-xs sm:text-sm font-medium transition-colors duration-200 rounded-full cursor-pointer whitespace-nowrap',
                activeIndex === idx
                  ? 'text-[#141413]'
                  : 'text-[#6c6a64] hover:text-[#141413]'
              )}
            >
              {item.label}
            </button>
          </li>
        ))}
      </ul>

      {/* Cursor spotlight */}
      <div
        className="pointer-events-none absolute bottom-0 left-0 w-full h-full z-0 transition-opacity duration-300"
        style={{
          opacity: hoverX !== null ? 1 : 0,
          background:
            'radial-gradient(90px circle at var(--spotlight-x, 50%) 50%, rgba(204, 120, 92, 0.22), transparent 80%)',
        }}
      />

      {/* Active coral ambience beam along bottom */}
      <div
        className="pointer-events-none absolute bottom-0 left-0 w-full h-[2px] z-20"
        style={{
          background:
            'radial-gradient(48px circle at var(--ambience-x, 50%) 100%, #cc785c, transparent 85%)',
        }}
      />
    </nav>
  );
}
