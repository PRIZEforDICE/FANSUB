import React, { useEffect, useRef, useState } from 'react';
import { ExternalLink, Globe, Menu, Search, X } from 'lucide-react';
import { getCopy } from '../i18n/translations';
import { UiLanguage } from '../types/fansub';

export type NavSection = 'home' | 'all';

interface NavbarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  uiLang: UiLanguage;
  onToggleUiLang: (lang: UiLanguage) => void;
  prizeForDiceUrl: string;
}

export const Navbar: React.FC<NavbarProps> = ({
  activeSection,
  onSelectSection,
  searchQuery,
  onSearchChange,
  uiLang,
  onToggleUiLang,
  prizeForDiceUrl,
}) => {
  const [isScrolled, setIsScrolled] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const copy = getCopy(uiLang);

  useEffect(() => {
    const onScroll = () => {
      setIsScrolled(window.scrollY > 24);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (searchOpen) {
      searchInputRef.current?.focus();
    }
  }, [searchOpen]);

  const navItems: Array<{ id: NavSection; label: string }> = [
    { id: 'home', label: copy.navHome },
    { id: 'all', label: copy.navAllVideos },
  ];

  const handleNavClick = (id: NavSection) => {
    onSelectSection(id);
    setMobileMenuOpen(false);
  };

  return (
    <header
      className={`fixed top-0 inset-x-0 z-40 transition-colors duration-200 ${
        isScrolled || mobileMenuOpen || searchOpen
          ? 'bg-[#080808]/95 backdrop-blur-md border-b border-white/10'
          : 'bg-gradient-to-b from-[#080808]/90 via-[#080808]/45 to-transparent'
      }`}
    >
      <div className="max-w-[1440px] mx-auto px-4 sm:px-8 h-16 md:h-20 flex items-center justify-between gap-4 md:gap-8">
        {/* Left Zone: Brand + Primary Links */}
        <div className="flex items-center gap-6 lg:gap-9 min-w-0">
          <button
            type="button"
            onClick={() => handleNavClick('home')}
            className="flex items-center shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6] rounded"
            aria-label="FANSUB by PRIZE FOR DICE Home"
          >
            <img
              src="/assets/aistudio/FANSUBW_defc7eb3.png"
              alt="PRIZE FOR DICE | FANSUB"
              className="h-9 sm:h-11 w-auto object-contain"
              referrerPolicy="no-referrer"
            />
          </button>

          <nav className="hidden lg:flex items-center gap-6" aria-label="Primary Navigation">
            {navItems.map((item) => {
              const isActive = activeSection === item.id && !searchQuery;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  className={`relative py-1 text-sm font-medium whitespace-nowrap shrink-0 transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6] rounded ${
                    isActive
                      ? 'text-white font-semibold'
                      : 'text-[#B3B3B3] hover:text-white'
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 -bottom-1 h-0.5 bg-[#8B5CF6]"
                    />
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Right Zone: Search, Language Selector, Back to PRIZE FOR DICE */}
        <div className="flex items-center gap-1.5 sm:gap-4 shrink-0">
          {/* Expandable Search (Inline on sm+, toggle button on <sm) */}
          <div className="flex items-center">
            {searchOpen || searchQuery ? (
              <>
                <div className="hidden sm:flex items-center bg-[#141414] border border-white/25 focus-within:border-[#8B5CF6] rounded px-2.5 py-1.5 w-64 transition-colors">
                  <Search className="w-4 h-4 text-[#B3B3B3] shrink-0 mr-2" />
                  <input
                    ref={searchInputRef}
                    type="search"
                    value={searchQuery}
                    onChange={(e) => onSearchChange(e.target.value)}
                    placeholder={copy.searchPlaceholder}
                    aria-label={copy.searchPlaceholder}
                    className="bg-transparent text-sm text-white placeholder-[#B3B3B3]/70 w-full focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      onSearchChange('');
                      setSearchOpen(false);
                    }}
                    aria-label="Close search"
                    className="text-[#B3B3B3] hover:text-white ml-1 p-0.5 shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onSearchChange('');
                    setSearchOpen(false);
                  }}
                  aria-label="Close search"
                  className="sm:hidden p-2 text-[#8B5CF6] hover:text-white transition-colors rounded"
                >
                  <X className="w-5 h-5" />
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setSearchOpen(true);
                }}
                aria-label="Open search"
                className="p-2 text-white/85 hover:text-white transition-colors rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6]"
              >
                <Search className="w-5 h-5" />
              </button>
            )}
          </div>

          {/* Language Selector */}
          <button
            type="button"
            onClick={() => onToggleUiLang(uiLang === 'en' ? 'th' : 'en')}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#B3B3B3] hover:text-white border border-white/15 hover:border-white/30 rounded transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6]"
            aria-label="Switch Language"
          >
            <Globe className="w-3.5 h-3.5 text-[#8B5CF6]" />
            <span>{uiLang === 'en' ? 'EN' : 'TH'}</span>
          </button>

          {/* Back to PRIZE FOR DICE */}
          <a
            href={prizeForDiceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#1C1C1C] hover:bg-[#8B5CF6] border border-white/15 hover:border-[#8B5CF6] rounded transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6]"
          >
            <span>{copy.backToMainSite}</span>
            <ExternalLink className="w-3 h-3" />
          </a>

          {/* Mobile Menu Toggle */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label="Toggle Navigation Menu"
            aria-expanded={mobileMenuOpen}
            className="lg:hidden p-2 text-white hover:text-[#8B5CF6] transition-colors rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6]"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Dedicated Full-Width Mobile Search Bar (<sm) */}
      {(searchOpen || searchQuery) && (
        <div className="sm:hidden bg-[#080808] border-t border-white/10 px-4 py-2.5">
          <div className="flex items-center bg-[#141414] border border-white/25 focus-within:border-[#8B5CF6] rounded px-3 py-2 transition-colors">
            <Search className="w-4 h-4 text-[#B3B3B3] shrink-0 mr-2" />
            <input
              type="search"
              autoFocus={searchOpen}
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={copy.searchPlaceholder}
              aria-label={copy.searchPlaceholder}
              className="bg-transparent text-sm text-white placeholder-[#B3B3B3]/70 w-full focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Clear search"
                className="text-[#B3B3B3] hover:text-white ml-2 p-0.5 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden bg-[#080808] border-t border-white/10 px-4 py-4 space-y-2">
          {navItems.map((item) => {
            const isActive = activeSection === item.id && !searchQuery;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`block w-full text-left px-3 py-2.5 rounded text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-[#8B5CF6]/20 text-white'
                    : 'text-[#B3B3B3] hover:text-white hover:bg-white/5'
                }`}
              >
                {item.label}
              </button>
            );
          })}
          <a
            href={prizeForDiceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-between w-full px-3 py-2.5 rounded text-sm font-medium text-white bg-[#1C1C1C] border border-white/10 mt-2"
          >
            <span>{copy.backToMainSite}</span>
            <ExternalLink className="w-4 h-4 text-[#B3B3B3]" />
          </a>
        </div>
      )}
    </header>
  );
};
