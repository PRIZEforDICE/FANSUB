import React, { useEffect } from 'react';
import { ExternalLink, Mail, X } from 'lucide-react';
import { SiteSettings, UiLanguage } from '../types/fansub';
import { FooterTopic } from './Footer';

interface InfoDialogProps {
  topic: FooterTopic | null;
  uiLang: UiLanguage;
  settings: SiteSettings;
  onClose: () => void;
}

export const InfoDialog: React.FC<InfoDialogProps> = ({
  topic,
  uiLang,
  settings,
  onClose,
}) => {
  useEffect(() => {
    if (!topic) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [topic, onClose]);

  if (!topic) return null;

  const contentMap: Record<FooterTopic, { title: string; body: string[] }> = {
    about: {
      title: uiLang === 'th' ? 'เกี่ยวกับ FANSUB by PRIZE FOR DICE' : 'About FANSUB by PRIZE FOR DICE',
      body:
        uiLang === 'th'
          ? [
              'FANSUB คือแพลตฟอร์มสตรีมมิงแฟนเมดโดย PRIZE FOR DICE ที่จัดทำขึ้นเพื่อรวบรวมวิดีโอของศิลปิน DICE พร้อมคำแปลและคำบรรยายหลายภาษาสำหรับแฟนคลับทั่วโลก',
              'ทุกวิดีโอมาพร้อมการแสดงผลแบบเต็มหน้าจอ รองรับคำบรรยายหลายภาษา และการจดจำตำแหน่งการรับชมล่าสุดโดยอัตโนมัติในเบราว์เซอร์ของคุณ',
            ]
          : [
              'FANSUB is a fan-made streaming archive created by PRIZE FOR DICE to bring together DICE performances, behind-the-scenes clips, interviews, and variety appearances with curated multi-language subtitles.',
              'Built for distraction-free viewing, the platform supports WebVTT and SRT fan translations, playback speed control, and automatic local resume playback without requiring an account.',
            ],
    },
    credits: {
      title: uiLang === 'th' ? 'เครดิตทีมแปลและจัดทำคำบรรยาย' : 'Translation & Subtitling Credits',
      body:
        uiLang === 'th'
          ? [
              'คำแปลภาษาอังกฤษ ภาษาไทย และการจับเวลาคำบรรยายทั้งหมดในหมวดหมู่ FANSUB ORIGINAL จัดทำโดยทีมอาสาสมัคร PRIZE FOR DICE',
              'ทุกหน้าต่างรายละเอียดวิดีโอจะแสดงเครดิตแหล่งต้นฉบับควบคู่กับเครดิตผู้แปลเพื่อความโปร่งใสและให้เกียรติเจ้าของผลงานต้นฉบับ',
            ]
          : [
              'All English and Thai translations, timing, and cultural context notes marked FANSUB ORIGINAL are crafted by volunteer translators and timers at PRIZE FOR DICE.',
              'Original broadcast and studio sources are explicitly credited alongside subtitle team credits on every video detail page.',
            ],
    },
    copyright: {
      title: uiLang === 'th' ? 'ลิขสิทธิ์และข้อจำกัดความรับผิดชอบ' : 'Copyright & Disclaimer',
      body:
        uiLang === 'th'
          ? [
              'เว็บไซต์นี้เป็นแพลตฟอร์มแฟนเมดที่ไม่แสวงหาผลกำไร และไม่ใช่บริการอย่างเป็นทางการของศิลปิน DICE หรือค่ายต้นสังกัด',
              'วิดีโอที่เผยแพร่บนแพลตฟอร์มนี้ใช้เฉพาะไฟล์หรือลิงก์ที่ได้รับอนุญาตหรือสามารถฝังจากแหล่งต้นฉบับได้อย่างถูกต้องเท่านั้น หากเจ้าของสิทธิ์ต้องการให้ปรับปรุงหรือนำเนื้อหาออก กรุณาติดต่อทีมงานได้ทันที',
            ]
          : [
              'FANSUB is an independent, non-commercial fan-made subtitle platform and is not affiliated with or officially endorsed by DICE or their management company.',
              'Only authorized or publicly embeddable source media is presented alongside original fan-made subtitle tracks. Rights holders may contact us at any time for credit updates or removal requests.',
            ],
    },
    contact: {
      title: uiLang === 'th' ? 'ติดต่อทีมงาน PRIZE FOR DICE' : 'Contact PRIZE FOR DICE',
      body:
        uiLang === 'th'
          ? [
              'หากพบปัญหาคำบรรยาย ข้อเสนอแนะในการแปล หรือต้องการแจ้งลิขสิทธิ์ สามารถติดต่อทีมงานได้โดยตรงผ่านอีเมลหรือเว็บไซต์หลักด้านล่าง',
            ]
          : [
              'For subtitle corrections, translation collaborations, or copyright inquiries, please reach out to the PRIZE FOR DICE team via email or our main website.',
            ],
    },
  };

  const current = contentMap[topic];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#080808]/85 backdrop-blur-sm p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto overscroll-contain bg-[#181818] border border-white/10 rounded-md p-5 sm:p-8 space-y-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <h3 className="text-lg sm:text-xl font-semibold text-white">{current.title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 text-[#B3B3B3] hover:text-white rounded-full hover:bg-white/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-3 text-sm text-[#B3B3B3] leading-relaxed">
          {current.body.map((paragraph, idx) => (
            <p key={idx}>{paragraph}</p>
          ))}
        </div>

        {topic === 'contact' && (
          <div className="pt-3 border-t border-white/10 flex flex-col sm:flex-row gap-3">
            <a
              href={`mailto:${settings.contactEmail}`}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#8B5CF6] hover:bg-[#6D28D9] text-white text-sm font-medium rounded transition-colors"
            >
              <Mail className="w-4 h-4" />
              <span>{settings.contactEmail}</span>
            </a>
            <a
              href={settings.prizeForDiceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#1C1C1C] hover:bg-white/10 text-white border border-white/15 text-sm font-medium rounded transition-colors"
            >
              <span>PRIZE FOR DICE</span>
              <ExternalLink className="w-4 h-4" />
            </a>
          </div>
        )}
      </div>
    </div>
  );
};
