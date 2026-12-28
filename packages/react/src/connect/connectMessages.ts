// The words of the view a visitor picks their AI in (ConnectChoices.tsx), in each built in language. `{account}` stands
// for the AI the visitor picked, such as ChatGPT, and `{browser}` for the visitor's browser.

import type { Locale } from '../pickerMessages.ts';

export interface ConnectChoiceMessages {
  title: string;
  text: string;
  continueWith: string;
  // Under TensorPass's row.
  tensorpassLine: string;
  // The row of the wallet the page has, when it runs in the TensorPass app, and the line under that row.
  withApp: string;
  walletLine: string;
  // The tag of a row that goes through the AI Wallet extension on a computer, or the TensorPass app on a phone.
  byExtension: string;
  byApp: string;
  more: string;
  back: string;
  // The step of an AI that goes through the extension, on a browser without it.
  extensionTitle: string;
  // The title of the same step on a phone.
  appTitle: string;
  extensionText: string;
  addStep: string;
  signInStep: string;
  returnStep: string;
  addTo: string;
  add: string;
  reload: string;
}

const en: ConnectChoiceMessages = {
  title: 'Connect your AI',
  text: 'Choose the account that answers you on this site.',
  continueWith: 'Continue with {account}',
  tensorpassLine: '5 free answers a week',
  withApp: 'Continue with the TensorPass app',
  walletLine: 'The accounts you added there',
  byExtension: 'Extension',
  byApp: 'App',
  more: 'More providers',
  back: 'Back',
  extensionTitle: '{account} connects through AI Wallet',
  appTitle: '{account} connects through the TensorPass app',
  extensionText: 'AI Wallet is TensorPass\'s free browser extension. It uses your {account} account to answer you '
    + 'here. Your sign in stays in the extension.',
  addStep: 'Add AI Wallet to your browser.',
  signInStep: 'Open AI Wallet and sign in to {account}.',
  returnStep: 'Come back here and reload this page.',
  addTo: 'Add the extension to {browser}',
  add: 'Install the extension',
  reload: 'I added it, reload this page',
};

const fr: ConnectChoiceMessages = {
  title: 'Connectez votre IA',
  text: 'Choisissez le compte qui vous répond sur ce site.',
  continueWith: 'Continuer avec {account}',
  tensorpassLine: '5 réponses gratuites par semaine',
  withApp: 'Continuer avec l\'app TensorPass',
  walletLine: 'Les comptes que vous y avez ajoutés',
  byExtension: 'Extension',
  byApp: 'App',
  more: 'Autres fournisseurs',
  back: 'Retour',
  extensionTitle: '{account} se connecte avec AI Wallet',
  appTitle: '{account} se connecte avec l\'app TensorPass',
  extensionText: 'AI Wallet est l\'extension de navigateur gratuite de TensorPass. Elle utilise votre compte {account} '
    + 'pour vous répondre ici. Votre connexion reste dans l\'extension.',
  addStep: 'Ajoutez AI Wallet à votre navigateur.',
  signInStep: 'Ouvrez AI Wallet et connectez-vous à {account}.',
  returnStep: 'Revenez ici et rechargez cette page.',
  addTo: 'Ajouter l\'extension à {browser}',
  add: 'Installer l\'extension',
  reload: 'C\'est fait, recharger la page',
};

const he: ConnectChoiceMessages = {
  title: 'חברו את הבינה המלאכותית שלכם',
  text: 'בחרו את החשבון שיענה לכם באתר הזה.',
  continueWith: 'המשך עם {account}',
  tensorpassLine: '5 תשובות חינם בשבוע',
  withApp: 'המשך עם אפליקציית TensorPass',
  walletLine: 'החשבונות שהוספתם שם',
  byExtension: 'תוסף',
  byApp: 'אפליקציה',
  more: 'ספקים נוספים',
  back: 'חזרה',
  extensionTitle: '{account} מתחבר דרך AI Wallet',
  appTitle: '{account} מתחבר דרך אפליקציית TensorPass',
  extensionText: 'AI Wallet הוא תוסף הדפדפן החינמי של TensorPass. הוא משתמש בחשבון {account} שלכם כדי לענות לכם כאן. '
    + 'ההתחברות שלכם נשארת בתוסף.',
  addStep: 'הוסיפו את AI Wallet לדפדפן.',
  signInStep: 'פתחו את AI Wallet והתחברו ל {account}.',
  returnStep: 'חזרו לכאן וטענו את הדף מחדש.',
  addTo: 'הוספת התוסף ל {browser}',
  add: 'התקנת התוסף',
  reload: 'הוספתי, טעינת הדף מחדש',
};

const ar: ConnectChoiceMessages = {
  title: 'اربط ذكاءك الاصطناعي',
  text: 'اختر الحساب الذي يجيبك على هذا الموقع.',
  continueWith: 'المتابعة باستخدام {account}',
  tensorpassLine: '5 إجابات مجانية أسبوعيًا',
  withApp: 'المتابعة باستخدام تطبيق TensorPass',
  walletLine: 'الحسابات التي أضفتها هناك',
  byExtension: 'إضافة',
  byApp: 'تطبيق',
  more: 'مزوّدون آخرون',
  back: 'رجوع',
  extensionTitle: 'يتصل {account} عبر AI Wallet',
  appTitle: 'يتصل {account} عبر تطبيق TensorPass',
  extensionText: 'AI Wallet هي إضافة المتصفح المجانية من TensorPass. تستخدم حسابك في {account} لتجيبك هنا. ويبقى '
    + 'تسجيل دخولك داخل الإضافة.',
  addStep: 'أضف AI Wallet إلى متصفحك.',
  signInStep: 'افتح AI Wallet وسجّل الدخول إلى {account}.',
  returnStep: 'عد إلى هنا وأعد تحميل هذه الصفحة.',
  addTo: 'إضافة الأداة إلى {browser}',
  add: 'تثبيت الإضافة',
  reload: 'أضفتها، أعد تحميل الصفحة',
};

const zh: ConnectChoiceMessages = {
  title: '连接你的 AI',
  text: '选择在本网站回答你的账户。',
  continueWith: '使用 {account} 继续',
  tensorpassLine: '每周 5 个免费回答',
  withApp: '使用 TensorPass 应用继续',
  walletLine: '你在其中添加的账户',
  byExtension: '扩展',
  byApp: '应用',
  more: '更多提供商',
  back: '返回',
  extensionTitle: '{account} 通过 AI Wallet 连接',
  appTitle: '{account} 通过 TensorPass 应用连接',
  extensionText: 'AI Wallet 是 TensorPass 的免费浏览器扩展。它使用你的 {account} 账户在这里回答你。你的登录信息保留在扩展中。',
  addStep: '将 AI Wallet 添加到你的浏览器。',
  signInStep: '打开 AI Wallet 并登录 {account}。',
  returnStep: '回到这里并重新加载此页面。',
  addTo: '将扩展添加到 {browser}',
  add: '安装扩展',
  reload: '已添加，重新加载此页面',
};

export const builtInConnectMessages: Record<Locale, ConnectChoiceMessages> = { en, fr, he, ar, zh };
