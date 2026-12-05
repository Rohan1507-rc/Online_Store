import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Icon } from './Icon.jsx';

export function getScrollBehavior() {
  if (typeof window === 'undefined' || !window.matchMedia) return 'smooth';
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
}

export function ScrollManager() {
  const { pathname, hash } = useLocation();
  const [showTop, setShowTop] = useState(false);

  // Smooth scroll on navigation or hash anchor target
  useEffect(() => {
    const behavior = getScrollBehavior();
    if (hash) {
      const id = hash.slice(1);
      const timer = setTimeout(() => {
        const el = document.getElementById(id);
        if (el) {
          el.scrollIntoView({ behavior, block: 'start' });
        }
      }, 40);
      return () => clearTimeout(timer);
    }
    window.scrollTo({ top: 0, behavior });
    return undefined;
  }, [pathname, hash]);

  // Smooth scroll for same-page anchor links (<a href="#...">)
  useEffect(() => {
    const handleAnchorClick = (e) => {
      const link = e.target.closest?.('a[href^="#"]');
      if (!link) return;
      const href = link.getAttribute('href');
      if (!href || href.length <= 1) return;
      const target = document.getElementById(href.slice(1));
      if (!target) return;
      e.preventDefault();
      target.scrollIntoView({ behavior: getScrollBehavior(), block: 'start' });
    };
    document.addEventListener('click', handleAnchorClick);
    return () => document.removeEventListener('click', handleAnchorClick);
  }, []);

  // Show floating Scroll-to-Top button after scrolling down
  useEffect(() => {
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(() => {
        setShowTop(window.scrollY > 300);
        ticking = false;
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  if (!showTop) return null;

  return (
    <button
      type="button"
      onClick={() => window.scrollTo({ top: 0, behavior: getScrollBehavior() })}
      aria-label="Scroll to top"
      title="Back to top"
      className="fixed bottom-20 lg:bottom-6 right-4 z-40 w-10 h-10 rounded-full bg-white border border-neutral-300 shadow-md text-neutral-800 hover:border-brand-green hover:text-brand-green flex items-center justify-center transition-colors"
    >
      <Icon name="arrow_upward" className="text-[19px]" />
    </button>
  );
}
