// What the buttons that open a chat over the page show: their label in each language, the reading
// direction, and the wallet's wave mark. The modules draw these buttons with React, and the Web
// Components' loader draws the closed ones before the chat's script arrives, so a page shows one button
// before and after. `openLauncherMessages` omits `closeChat`, and the module holds no React, keeping the
// loader under 10 KB.

export type LauncherLocale = 'en' | 'fr' | 'he' | 'ar' | 'zh';

export interface OpenLauncherMessages {
  dir: 'ltr' | 'rtl';
  // The chat's heading, which also labels a side panel's button.
  title: string;
  // The full page's heading, which also labels its button.
  pageTitle: string;
  // The floating button's label while the popup is closed.
  openChat: string;
}

export interface LauncherMessages extends OpenLauncherMessages {
  // The floating button's label while the popup is open.
  closeChat: string;
}

const button = (dir: 'ltr' | 'rtl', title: string, pageTitle: string, openChat: string): OpenLauncherMessages => ({
  dir, title, pageTitle, openChat,
});

const withClose = (open: OpenLauncherMessages, closeChat: string): LauncherMessages => ({ ...open, closeChat });

export const openLauncherMessages: Record<LauncherLocale, OpenLauncherMessages> = {
  en: /* @__PURE__ */ button('ltr', 'Ask AI', 'AI mode', 'Open the chat'),
  fr: /* @__PURE__ */ button('ltr', 'Demandez à l\'IA', 'Mode IA', 'Ouvrir la conversation'),
  he: /* @__PURE__ */ button('rtl', 'שאלו את הבינה המלאכותית', 'מצב AI', 'פתיחת השיחה'),
  ar: /* @__PURE__ */ button('rtl', 'اسأل الذكاء الاصطناعي', 'وضع الذكاء الاصطناعي', 'فتح المحادثة'),
  zh: /* @__PURE__ */ button('ltr', '问问 AI', 'AI 模式', '打开聊天'),
};

export const builtInLauncherMessages: Record<LauncherLocale, LauncherMessages> = /* @__PURE__ */ (() => ({
  en: withClose(openLauncherMessages.en, 'Close the chat'),
  fr: withClose(openLauncherMessages.fr, 'Fermer la conversation'),
  he: withClose(openLauncherMessages.he, 'סגירת השיחה'),
  ar: withClose(openLauncherMessages.ar, 'إغلاق المحادثة'),
  zh: withClose(openLauncherMessages.zh, '关闭聊天'),
}))();

// The wallet's wave mark: three arcs on a 24 grid, each its own path so a live answer can light them
// one after the other.
export const WAVE_ARCS = ['M6 8.5a5 5 0 0 1 0 7', 'M10.5 5.5a9.5 9.5 0 0 1 0 13', 'M15 2.5a14 14 0 0 1 0 19'];
export const WAVE_STROKE_WIDTH = 2.4;
