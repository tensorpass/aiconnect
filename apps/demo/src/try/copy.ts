// The guided visit reuses the shop's three prompts and gives each a short, scripted reading note.

import type { Locale } from '@tensorpass/aiconnect-react';

export const COPY = {
  en: {
    try: 'Try without an account', local: 'Local demo', language: 'Language',
    intro: 'Pick a prompt to search the shelf. Replies are scripted. Orders stay in this tab.',
    notes: [
      'A quiet journal takes you through halls filled with statues and tides.',
      'A stranded scientist has to save Earth. His unlikely companion steals the show.',
      'A reluctant traveller, a dragon and a long road home, all in 310 pages.',
    ],
    order: 'Order', question: 'Approve a demo order for one copy?', approve: 'Approve', decline: 'Decline',
    done: 'Demo order', skipped: 'No order was placed.', reset: 'Start over', stop: 'Stop',
    fail: 'Simulate an error', error: 'The demo model timed out. Retry the search to recover.', retry: 'Retry',
    problem: 'The demo stopped unexpectedly. Start over to try again.',
  },
  fr: {
    try: 'Essayer sans compte', local: 'Démo locale', language: 'Langue',
    intro: 'Choisissez une question. Les réponses sont écrites à l’avance et les commandes restent dans cet onglet.',
    notes: [
      'Un journal intime vous guide parmi les statues, au rythme des marées.',
      'Un scientifique isolé doit sauver la Terre. Son drôle de compagnon lui vole la vedette.',
      'Un voyageur malgré lui, un dragon et un long chemin de retour en 310 pages.',
    ],
    order: 'Commander', question: 'Confirmer la commande fictive d’un exemplaire ?', approve: 'Confirmer',
    decline: 'Refuser', done: 'Commande fictive', skipped: 'Aucune commande passée.', reset: 'Recommencer',
    stop: 'Arrêter', fail: 'Simuler une erreur', error: 'Le modèle fictif ne répond pas. Relancez la recherche.',
    retry: 'Réessayer', problem: 'La démo a été interrompue. Recommencez.',
  },
  he: {
    try: 'התנסות ללא חשבון', local: 'הדגמה מקומית', language: 'שפה',
    intro: 'בחרו שאלה לחיפוש במדף. התשובות נכתבו מראש וההזמנות נשארות בלשונית הזו.',
    notes: [
      'יומן שקט מוביל בין אולמות מלאי פסלים, גאות ושפל.',
      'מדען בודד צריך להציל את כדור הארץ. חבר בלתי צפוי גונב את ההצגה.',
      'נוסע בעל כורחו, דרקון ודרך ארוכה הביתה, ב־310 עמודים.',
    ],
    order: 'להזמין', question: 'לאשר הזמנת דוגמה של עותק אחד?', approve: 'אישור', decline: 'דחייה',
    done: 'הזמנת דוגמה', skipped: 'לא בוצעה הזמנה.', reset: 'מההתחלה', stop: 'עצירה',
    fail: 'הדמיית שגיאה', error: 'תם הזמן לתשובת המודל. נסו לחפש שוב.', retry: 'לנסות שוב',
    problem: 'ההדגמה נעצרה. התחילו מחדש.',
  },
  ar: {
    try: 'جرّب دون حساب', local: 'عرض محلي', language: 'اللغة',
    intro: 'اختر سؤالًا للبحث في الرف. الردود معدّة مسبقًا والطلبات تبقى في علامة التبويب هذه.',
    notes: [
      'مذكّرات هادئة تأخذك بين قاعات مليئة بالتماثيل ومياه المدّ والجزر.',
      'على عالم وحيد أن ينقذ الأرض، لكن رفيقه غير المتوقع يسرق الأضواء.',
      'مسافر رغمًا عنه وتنين وطريق طويل إلى البيت في 310 صفحات.',
    ],
    order: 'اطلب', question: 'هل توافق على طلب تجريبي لنسخة واحدة؟', approve: 'موافقة', decline: 'رفض',
    done: 'طلب تجريبي', skipped: 'لم يُسجّل أي طلب.', reset: 'البدء من جديد', stop: 'إيقاف',
    fail: 'محاكاة خطأ', error: 'انتهت مهلة النموذج التجريبي. أعد البحث للمحاولة مجددًا.', retry: 'إعادة المحاولة',
    problem: 'توقف العرض. ابدأ من جديد.',
  },
  zh: {
    try: '免登录体验', local: '本地演示', language: '语言',
    intro: '选一个问题来查找书籍。回答已预先编写，模拟订单只保留在当前标签页。',
    notes: [
      '跟随一篇篇日记，在静谧的殿堂里看雕像，听潮汐。',
      '一位孤立无援的科学家必须拯救地球，意外结识的伙伴却抢尽了风头。',
      '一位不情愿的旅行者、一条龙和漫长的归途，尽在这 310 页中。',
    ],
    order: '订购', question: '确认模拟订购一本吗？', approve: '确认', decline: '拒绝',
    done: '模拟订单', skipped: '未下单。', reset: '重新开始', stop: '停止',
    fail: '模拟错误', error: '模拟模型响应超时。请重试搜索。', retry: '重试', problem: '演示意外中断，请重新开始。',
  },
} satisfies Record<Locale, Record<string, string | string[]>>;

export type Copy = typeof COPY[Locale];
