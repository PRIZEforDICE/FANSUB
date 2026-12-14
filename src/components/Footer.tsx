import React from 'react';
import { ExternalLink } from 'lucide-react';
import { getCopy } from '../i18n/translations';
import { SiteSettings, UiLanguage } from '../types/fansub';

export type FooterTopic = 'about' | 'credits' | 'copyright' | 'contact';

interface FooterProps {
  uiLang: UiLanguage;
  settings: SiteSettings;
  onOpenTopic: (topic: FooterTopic) => void;
}

export const Footer: React.FC<FooterProps> = ({
  uiLang,
  settings,
  onOpenTopic,
}) => {
  const copy = getCopy(uiLang);

  return (
    <footer className="mt-10 sm:mt-16 border-t border-white/10 bg-[#080808] text-[#B3B3B3]">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-8 py-10 sm:py-16 space-y-6 sm:space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <img
                src="/assets/aistudio/FANSUBW_defc7eb3.png"
                alt="PRIZE FOR DICE | FANSUB"
                className="h-8 sm:h-10 w-auto object-contain"
                referrerPolicy="no-referrer"
              />
            </div>
            <p className="text-sm text-white/85 font-medium">{copy.footerTagline}</p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-y-3 gap-x-6 text-xs sm:text-sm">
          <button
            type="button"
            onClick={() => onOpenTopic('about')}
            className="text-left hover:text-white transition-colors"
          >
            {copy.footerAbout}
          </button>
          <button
            type="button"
            onClick={() => onOpenTopic('credits')}
            className="text-left hover:text-white transition-colors"
          >
            {copy.footerCredits}
          </button>
          <button
            type="button"
            onClick={() => onOpenTopic('copyright')}
            className="text-left hover:text-white transition-colors"
          >
            {copy.footerCopyright}
          </button>
          <button
            type="button"
            onClick={() => onOpenTopic('contact')}
            className="text-left hover:text-white transition-colors"
          >
            {copy.footerContact}
          </button>
          <a
            href={settings.prizeForDiceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 hover:text-white transition-colors"
          >
            <span>{copy.footerOfficialSite}</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>

        <div className="pt-6 border-t border-white/10 space-y-2 text-xs text-[#B3B3B3]/80 max-w-4xl leading-relaxed">
          <p>{copy.footerDisclaimer}</p>
          <p>© 2026 fansub.prizefordice.com. All Rights Reserved.</p>
        </div>
      </div>
    </footer>
  );
};
