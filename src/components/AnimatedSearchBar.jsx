import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useShop } from '../context/ShopContext.jsx';
import { Icon } from './Icon.jsx';

const SEARCH_PHRASES = [
  'Search for fresh vegetables...',
  'Search for cooking oil...',
  'Search for daily groceries...',
  'Search for snacks and beverages...',
  'Search for household essentials...',
];

export function AnimatedSearchBar({ className = '' }) {
  const { searchQuery, setSearchQuery } = useShop();
  const navigate = useNavigate();
  const location = useLocation();

  const [phraseIdx, setPhraseIdx] = useState(0);
  const [charCount, setCharCount] = useState(0);
  const [isDeleting, setIsDeleting] = useState(false);
  const [prefersReduced, setPrefersReduced] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setPrefersReduced(Boolean(mql.matches));
    sync();
    mql.addEventListener?.('change', sync);
    return () => mql.removeEventListener?.('change', sync);
  }, []);

  useEffect(() => {
    // Stop animating as soon as user starts typing
    if (searchQuery.length > 0) return undefined;

    const currentPhrase = SEARCH_PHRASES[phraseIdx];

    if (prefersReduced) {
      const id = setTimeout(() => {
        setPhraseIdx((i) => (i + 1) % SEARCH_PHRASES.length);
      }, 2800);
      return () => clearTimeout(id);
    }

    let delay = isDeleting ? 34 : 62;
    let nextChar = charCount;
    let nextDeleting = isDeleting;
    let nextPhrase = phraseIdx;

    if (!isDeleting && charCount >= currentPhrase.length) {
      delay = 1400;
      nextDeleting = true;
    } else if (isDeleting && charCount <= 0) {
      delay = 280;
      nextDeleting = false;
      nextPhrase = (phraseIdx + 1) % SEARCH_PHRASES.length;
    } else {
      nextChar = isDeleting ? charCount - 1 : charCount + 1;
    }

    const timer = setTimeout(() => {
      if (nextPhrase !== phraseIdx) setPhraseIdx(nextPhrase);
      if (nextDeleting !== isDeleting) setIsDeleting(nextDeleting);
      if (nextChar !== charCount) setCharCount(nextChar);
    }, delay);

    return () => clearTimeout(timer);
  }, [searchQuery, phraseIdx, charCount, isDeleting, prefersReduced]);

  const animatedText = prefersReduced
    ? SEARCH_PHRASES[phraseIdx]
    : SEARCH_PHRASES[phraseIdx].slice(0, charCount);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (location.pathname !== '/') {
      navigate('/#catalog-grid');
      return;
    }
    const grid = document.getElementById('catalog-grid');
    if (grid) {
      grid.scrollIntoView({
        behavior: prefersReduced ? 'auto' : 'smooth',
        block: 'start',
      });
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      role="search"
      className={`w-full flex items-center h-11 rounded-lg bg-white border border-neutral-200 px-3 sm:px-3.5 gap-2.5 shadow-sm focus-within:border-brand-green transition-colors ${className}`}
    >
      <Icon name="search" className="text-[19px] text-neutral-500 shrink-0" />
      <div className="relative flex-1 min-w-0 h-full flex items-center overflow-hidden">
        {searchQuery.length === 0 && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 right-0 flex items-center text-[13.5px] sm:text-[14px] text-neutral-500 whitespace-nowrap overflow-hidden select-none"
          >
            <span className="truncate">{animatedText}</span>
            {!prefersReduced && (
              <span className="inline-block w-[1.5px] h-4 bg-brand-green/80 ml-0.5 shrink-0 animate-pulse" />
            )}
          </span>
        )}
        <input
          type="search"
          aria-label="Search groceries"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="relative z-10 w-full h-full bg-transparent border-none p-0 text-[13.5px] sm:text-[14px] text-neutral-900 focus:ring-0 focus:outline-none"
        />
      </div>
      {searchQuery.length > 0 && (
        <button
          type="button"
          onClick={() => setSearchQuery('')}
          aria-label="Clear search"
          className="text-neutral-400 hover:text-neutral-700 p-1 rounded shrink-0"
        >
          <Icon name="close" className="text-[16px]" />
        </button>
      )}
    </form>
  );
}
