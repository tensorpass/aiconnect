// The copy of the connect window in each built in language. A site passes `locale`, or its own
// `messages`, to match its voice. `dir` sets the reading direction for the language.

import type { WalletRefusal } from '@tensorpass/aiconnect';

// The step after a connection that did not go through: what happened and the action that continues.
export interface RefusalStep {
  title: string;
  // Empty for `failed`, whose text is the failure's own line (failures/failureMessages.ts). `{wallet}` names
  // the wallet the visitor uses.
  text: string;
  action: string;
}

// The step on an iPhone or iPad without the wallet, which comes with the TensorPass app. Safari gets the app.
// Another browser opens the page again in Safari or in the app's browser, or in the app alone before iOS 17.
export interface PhoneMessages {
  appTitle: string;
  appText: string;
  // `safariAlreadyAdded` for an iPhone, where Safari lists an extension in its Page Menu and shows no button for it in
  // the toolbar. A site's own messages without this line show `safariAlreadyAdded`.
  alreadyAdded?: string;
  appButton: string;
  switchTitle: string;
  switchText: string;
  appOnlyTitle: string;
  appOnlyText: string;
  safariButton: string;
  appBrowserButton: string;
}

// The step in Chrome and the other Chromium browsers of Android without the wallet: Use TensorPass opens the
// TensorPass app on the phone, which answers the site with the visitor's AI accounts.
export interface AndroidMessages {
  title: string;
  text: string;
  button: string;
  // After the visitor tapped Block on the browser's prompt to access apps on the device: how to allow the site.
  blockedTitle: string;
  blockedText: string;
  // Before the visitor answered that prompt, the line that tells them to tap Allow.
  allowLine: string;
}

export interface PickerMessages {
  dir: 'ltr' | 'rtl';
  title: string;
  close: string;
  back: string;
  help: string;
  aboutTitle: string;
  aboutPoints: string[];
  // The steps around a wallet that answers, where `{wallet}` names the wallet the visitor uses (see
  // `walletWords` in messages.ts).
  checking: string;
  connectTitle: string;
  connectText: string;
  connectButton: string;
  waitingTitle: string;
  waitingText: string;
  installTitle: string;
  // The install step's text, with the visitor's browser named in Latin script, or `undefined` for a browser
  // the wallet does not name.
  installText: (browser: string | undefined) => string;
  // The install button when the visitor's browser is known, with the browser's name in Latin script;
  // `installButton` names it for any other browser.
  addToBrowser: (browser: string) => string;
  installButton: string;
  // Under the install button in Safari, for a visitor who added the wallet and has not allowed it on
  // every website yet: Safari runs it only on the sites the visitor allowed, so this site cannot find it.
  // The wallet's popover then leads with the button that allows it on every website.
  safariAlreadyAdded: string;
  phone: PhoneMessages;
  android: AndroidMessages;
  // By the reason the wallet gave; `failed` covers every other failure.
  refusals: Record<WalletRefusal | 'failed', RefusalStep>;
}

const en: PickerMessages = {
  dir: 'ltr',
  title: 'Connect your AI',
  close: 'Close',
  back: 'Back',
  help: 'How it works',
  aboutTitle: 'Your AI, on this site',
  aboutPoints: [
    'Your AI accounts stay in the AI Wallet extension, on your computer.',
    'This site asks the wallet for answers and never sees your keys or your other conversations.',
    'You choose the account for each site, and switch the site off from the wallet at any time.',
  ],
  checking: 'Looking for {wallet}',
  connectTitle: 'Use your own AI here',
  connectText: '{wallet} answers this site with the AI plan you already pay for.',
  connectButton: 'Connect {wallet}',
  waitingTitle: 'Continue in {wallet}',
  waitingText: 'Its window is open. Add an AI account there if it has none yet, approve this site, then come back '
    + 'here: the answer appears on this page.',
  installTitle: 'Use your ChatGPT, Claude or Gemini plan here',
  installText: (browser) => `Add AI Wallet to ${browser ?? 'your browser'} and this site answers with the AI plan `
    + 'you already pay for: ChatGPT, Claude, Gemini, Grok and more.',
  addToBrowser: (browser) => `Add to ${browser}`,
  installButton: 'Install AI Wallet',
  safariAlreadyAdded: 'Already added? Click AI Wallet in Safari\'s toolbar and choose Always Allow on Every '
    + 'Website.',
  phone: {
    appTitle: 'Use your AI on this device',
    appText: 'The TensorPass app keeps your AI accounts on this device and answers the sites you approve. '
      + 'Install it, then allow AI Wallet in Safari to use your AI here.',
    alreadyAdded: 'Already added? Tap the Page Menu button in Safari\'s address bar, tap AI Wallet and choose Always '
      + 'Allow on Every Website.',
    appButton: 'Get the TensorPass app',
    switchTitle: 'Continue in Safari or in TensorPass',
    switchText: 'Use your AI in Safari with AI Wallet, or in the TensorPass app. '
      + 'Open this page in either one.',
    appOnlyTitle: 'Continue in TensorPass',
    appOnlyText: 'This site can use your AI in the TensorPass app. Open this page there.',
    safariButton: 'Open in Safari',
    appBrowserButton: 'Open in TensorPass',
  },
  android: {
    title: 'Use your AI on this phone',
    text: 'This site answers through the TensorPass app on this phone, with your AI accounts.',
    button: 'Use TensorPass',
    blockedTitle: 'Allow this site to reach the TensorPass app',
    blockedText: 'This browser blocks this site from apps on this phone. In Chrome, tap More, then Site controls, then '
      + 'Permissions, and allow Apps on device. Use TensorPass comes back here once the site is allowed.',
    allowLine: 'When the browser asks to let this site access other apps and services on this device, tap Allow.',
  },
  refusals: {
    declined: {
      title: 'You declined this site',
      text: 'To use your AI here, connect again and approve the site in {wallet}.',
      action: 'Connect again',
    },
    closed: {
      title: '{wallet}\'s window was closed',
      text: 'Open it again to finish connecting this site.',
      action: 'Open {wallet}',
    },
    interrupted: {
      title: '{wallet} stopped before the end',
      text: 'Open it again to finish connecting this site.',
      action: 'Open {wallet}',
    },
    failed: { title: '{wallet} could not connect', text: '', action: 'Try again' },
  },
};

const fr: PickerMessages = {
  dir: 'ltr',
  title: 'Connectez votre IA',
  close: 'Fermer',
  back: 'Retour',
  help: 'Comment ça marche',
  aboutTitle: 'Votre IA, sur ce site',
  aboutPoints: [
    'Vos comptes d\'IA restent dans l\'extension AI Wallet, sur votre ordinateur.',
    'Ce site demande ses réponses au portefeuille et ne voit ni vos clés ni vos autres conversations.',
    'Vous choisissez le compte de chaque site, et vous coupez un site depuis le portefeuille à tout moment.',
  ],
  checking: 'Recherche de votre portefeuille {wallet}',
  connectTitle: 'Utilisez votre propre IA ici',
  connectText: '{wallet} répond à ce site avec l\'abonnement d\'IA que vous payez déjà.',
  connectButton: 'Connecter {wallet}',
  waitingTitle: 'Continuez dans {wallet}',
  waitingText: 'Sa fenêtre est ouverte. Ajoutez-y un compte d\'IA s\'il n\'y en a pas encore, approuvez ce site, puis '
    + 'revenez ici. La réponse s\'affichera sur cette page.',
  installTitle: 'Utilisez ici votre abonnement ChatGPT, Claude ou Gemini',
  installText: (browser) => `Ajoutez AI Wallet à ${browser ?? 'votre navigateur'} et ce site répond avec `
    + 'l\'abonnement d\'IA que vous payez déjà : ChatGPT, Claude, Gemini, Grok et d\'autres.',
  addToBrowser: (browser) => `Ajouter à ${browser}`,
  installButton: 'Installer AI Wallet',
  safariAlreadyAdded: 'Déjà ajouté\u00a0? Cliquez sur AI Wallet dans la barre d\'outils de Safari et choisissez '
    + 'Toujours autoriser sur tous les sites web.',
  phone: {
    appTitle: 'Utilisez votre IA sur cet appareil',
    appText: 'L\'app TensorPass garde vos comptes d\'IA sur cet appareil et répond aux sites que vous approuvez. '
      + 'Installez-la, puis autorisez AI Wallet dans Safari pour utiliser votre IA ici.',
    alreadyAdded: 'Déjà ajouté\u00a0? Touchez le bouton Menu de la page dans la barre d\'adresse de Safari, touchez '
      + 'AI Wallet et choisissez Toujours autoriser sur tous les sites web.',
    appButton: 'Obtenir l\'app TensorPass',
    switchTitle: 'Continuez dans Safari ou dans TensorPass',
    switchText: 'Utilisez votre IA dans Safari avec AI Wallet, ou dans l\'app TensorPass. '
      + 'Ouvrez cette page dans l\'un des deux.',
    appOnlyTitle: 'Continuez dans TensorPass',
    appOnlyText: 'Ce site peut utiliser votre IA dans l\'app TensorPass. Ouvrez cette page dans l\'app.',
    safariButton: 'Ouvrir dans Safari',
    appBrowserButton: 'Ouvrir dans TensorPass',
  },
  android: {
    title: 'Utilisez votre IA sur ce téléphone',
    text: 'Ce site répond par l\'app TensorPass de ce téléphone, avec vos comptes d\'IA.',
    button: 'Utiliser TensorPass',
    blockedTitle: 'Autorisez ce site à joindre l\'app TensorPass',
    blockedText: 'Ce navigateur empêche ce site d\'accéder aux applications de ce téléphone. Dans Chrome, touchez '
      + 'Plus, puis Commandes du site, puis Autorisations, et autorisez l\'accès aux applications de l\'appareil. Le '
      + 'bouton Utiliser TensorPass revient ici une fois le site autorisé.',
    allowLine: 'Quand le navigateur demande s\'il peut laisser ce site accéder aux autres applications et services de '
      + 'cet appareil, touchez Autoriser.',
  },
  refusals: {
    declined: {
      title: 'Vous avez refusé ce site',
      text: 'Pour utiliser votre IA ici, connectez à nouveau et approuvez le site dans {wallet}.',
      action: 'Connecter à nouveau',
    },
    closed: {
      title: 'La fenêtre {wallet} a été fermée',
      text: 'Rouvrez-la pour finir de connecter ce site.',
      action: 'Ouvrir {wallet}',
    },
    interrupted: {
      title: '{wallet} s\'est arrêté avant la fin',
      text: 'Rouvrez-le pour finir de connecter ce site.',
      action: 'Ouvrir {wallet}',
    },
    failed: { title: '{wallet} n\'a pas pu se connecter', text: '', action: 'Réessayer' },
  },
};

const he: PickerMessages = {
  dir: 'rtl',
  title: 'חברו את הבינה המלאכותית שלכם',
  close: 'סגירה',
  back: 'חזרה',
  help: 'איך זה עובד',
  aboutTitle: 'הבינה המלאכותית שלכם, באתר הזה',
  aboutPoints: [
    'חשבונות הבינה המלאכותית שלכם נשארים בתוסף AI Wallet, במחשב שלכם.',
    'האתר מבקש תשובות מהארנק ואינו רואה את המפתחות שלכם או שיחות אחרות.',
    'אתם בוחרים חשבון לכל אתר, ומנתקים אתר מהארנק בכל רגע.',
  ],
  checking: 'מחפשים את {wallet}',
  connectTitle: 'השתמשו כאן בבינה המלאכותית שלכם',
  connectText: '{wallet} עונה לאתר הזה עם המנוי שאתם כבר משלמים עליו.',
  connectButton: 'חיבור {wallet}',
  waitingTitle: 'המשיכו ב {wallet}',
  waitingText: 'החלון שלו פתוח. הוסיפו שם חשבון בינה מלאכותית אם עדיין אין בו חשבון, אשרו את האתר הזה, '
    + 'ואז חזרו לכאן: התשובה תופיע בדף הזה.',
  installTitle: 'השתמשו כאן במנוי ChatGPT, Claude או Gemini שלכם',
  installText: (browser) => `הוסיפו את AI Wallet לדפדפן ${browser ?? 'שלכם'} והאתר יענה עם מנוי הבינה המלאכותית `
    + 'שאתם כבר משלמים עליו: ChatGPT, Claude, Gemini, Grok ועוד.',
  addToBrowser: (browser) => `הוספה לדפדפן ${browser}`,
  installButton: 'התקנת AI Wallet',
  safariAlreadyAdded: 'כבר הוספתם? לחצו על AI Wallet בסרגל הכלים של Safari ובחרו „תמיד לאשר בכל האתרים”.',
  phone: {
    appTitle: 'השתמשו בבינה המלאכותית שלכם במכשיר הזה',
    appText: 'האפליקציה TensorPass שומרת את חשבונות הבינה המלאכותית שלכם במכשיר הזה ועונה לאתרים שאתם מאשרים. '
      + 'התקינו אותה ואפשרו את AI Wallet ב Safari כדי להשתמש כאן בבינה המלאכותית שלכם.',
    alreadyAdded: 'כבר הוספתם? הקישו על הכפתור „תפריט העמוד” בשורת הכתובת של Safari, הקישו על AI Wallet '
      + 'ובחרו „תמיד לאשר בכל האתרים”.',
    appButton: 'הורדת האפליקציה TensorPass',
    switchTitle: 'המשיכו ב Safari או ב TensorPass',
    switchText: 'השתמשו בבינה המלאכותית שלכם ב Safari עם AI Wallet, או באפליקציה TensorPass. '
      + 'פתחו את הדף באחד מהם.',
    appOnlyTitle: 'המשיכו ב TensorPass',
    appOnlyText: 'האתר הזה יכול להשתמש בבינה המלאכותית שלכם באפליקציה TensorPass. פתחו את הדף שם.',
    safariButton: 'פתיחה ב Safari',
    appBrowserButton: 'פתיחה ב TensorPass',
  },
  android: {
    title: 'השתמשו בבינה המלאכותית שלכם בטלפון הזה',
    text: 'האתר הזה עונה דרך האפליקציה TensorPass בטלפון הזה, עם חשבונות הבינה המלאכותית שלכם.',
    button: 'שימוש ב TensorPass',
    blockedTitle: 'אפשרו לאתר הזה לגשת לאפליקציה TensorPass',
    blockedText: 'הדפדפן הזה חוסם את האתר הזה מאפליקציות בטלפון הזה. ב Chrome, הקישו על אפשרויות נוספות, אחר כך על '
      + 'אמצעי בקרה באתר ועל הרשאות, ואפשרו גישה לאפליקציות במכשיר. הכפתור שימוש ב TensorPass יחזור לכאן אחרי שתאפשרו '
      + 'את הגישה.',
    allowLine: 'כשהדפדפן ישאל אם לאפשר לאתר הזה לגשת לאפליקציות ולשירותים אחרים במכשיר הזה, הקישו על אישור.',
  },
  refusals: {
    declined: {
      title: 'דחיתם את האתר הזה',
      text: 'כדי להשתמש כאן בבינה המלאכותית שלכם, התחברו שוב ואשרו את האתר ב {wallet}.',
      action: 'התחברות מחדש',
    },
    closed: {
      title: 'החלון של {wallet} נסגר',
      text: 'פתחו אותו שוב כדי לסיים לחבר את האתר.',
      action: 'פתיחת {wallet}',
    },
    interrupted: {
      title: '{wallet} נעצר לפני הסוף',
      text: 'פתחו אותו שוב כדי לסיים לחבר את האתר.',
      action: 'פתיחת {wallet}',
    },
    failed: { title: '{wallet} לא הצליח להתחבר', text: '', action: 'ניסיון נוסף' },
  },
};

const ar: PickerMessages = {
  dir: 'rtl',
  title: 'اربط الذكاء الاصطناعي الخاص بك',
  close: 'إغلاق',
  back: 'رجوع',
  help: 'كيف يعمل',
  aboutTitle: 'الذكاء الاصطناعي الخاص بك، على هذا الموقع',
  aboutPoints: [
    'تبقى حسابات الذكاء الاصطناعي الخاصة بك في إضافة AI Wallet، على جهاز الكمبيوتر الخاص بك.',
    'يطلب هذا الموقع الإجابات من المحفظة ولا يرى مفاتيحك أو محادثاتك الأخرى.',
    'تختار الحساب لكل موقع، ويمكنك إيقاف الموقع من المحفظة في أي وقت.',
  ],
  checking: 'جارٍ البحث عن {wallet}',
  connectTitle: 'استخدم الذكاء الاصطناعي الخاص بك هنا',
  connectText: 'يجيب {wallet} على هذا الموقع باشتراك الذكاء الاصطناعي الذي تدفع ثمنه بالفعل.',
  connectButton: 'ربط {wallet}',
  waitingTitle: 'تابع في {wallet}',
  waitingText: 'نافذته مفتوحة. أضف هناك حساب ذكاء اصطناعي إذا لم يكن فيه أي حساب بعد، ووافق على هذا الموقع، '
    + 'ثم عد إلى هنا: ستظهر الإجابة في هذه الصفحة.',
  installTitle: 'استخدم هنا اشتراكك في ChatGPT أو Claude أو Gemini',
  installText: (browser) => `أضف AI Wallet إلى ${browser ?? 'متصفحك'} وسيجيب هذا الموقع باشتراك الذكاء الاصطناعي `
    + 'الذي تدفع ثمنه بالفعل: ChatGPT وClaude وGemini وGrok وغيرها.',
  addToBrowser: (browser) => `إضافة إلى ${browser}`,
  installButton: 'تثبيت AI Wallet',
  safariAlreadyAdded: 'هل أضفته من قبل؟ انقر على AI Wallet في شريط أدوات Safari واختر «السماح دائمًا على كل '
    + 'مواقع الويب».',
  phone: {
    appTitle: 'استخدم الذكاء الاصطناعي الخاص بك على هذا الجهاز',
    appText: 'يحتفظ تطبيق TensorPass بحسابات الذكاء الاصطناعي الخاصة بك على هذا الجهاز ويجيب على المواقع التي '
      + 'توافق عليها. ثبّته، ثم فعّل AI Wallet في Safari لاستخدام الذكاء الاصطناعي الخاص بك هنا.',
    alreadyAdded: 'هل أضفته من قبل؟ انقر على زر قائمة الصفحة في شريط العنوان في Safari، ثم انقر على AI Wallet '
      + 'واختر «السماح دائمًا على كل مواقع الويب».',
    appButton: 'احصل على تطبيق TensorPass',
    switchTitle: 'تابع في Safari أو في TensorPass',
    switchText: 'استخدم الذكاء الاصطناعي الخاص بك في Safari مع AI Wallet، أو في تطبيق TensorPass. '
      + 'افتح هذه الصفحة في أحدهما.',
    appOnlyTitle: 'تابع في TensorPass',
    appOnlyText: 'يمكن لهذا الموقع استخدام الذكاء الاصطناعي الخاص بك في تطبيق TensorPass. افتح هذه الصفحة فيه.',
    safariButton: 'فتح في Safari',
    appBrowserButton: 'فتح في TensorPass',
  },
  android: {
    title: 'استخدم الذكاء الاصطناعي الخاص بك على هذا الهاتف',
    text: 'يجيب هذا الموقع عبر تطبيق TensorPass على هذا الهاتف، بحسابات الذكاء الاصطناعي الخاصة بك.',
    button: 'استخدام TensorPass',
    blockedTitle: 'اسمح لهذا الموقع بالوصول إلى تطبيق TensorPass',
    blockedText: 'يمنع هذا المتصفح هذا الموقع من الوصول إلى التطبيقات على هذا الهاتف. في Chrome، انقر على المزيد، ثم '
      + 'عناصر التحكّم في الموقع، ثم الأذونات، واسمح بالوصول إلى التطبيقات على الجهاز. يعود زر استخدام TensorPass إلى '
      + 'هنا بعد السماح للموقع.',
    allowLine: 'عندما يسألك المتصفح عن السماح لهذا الموقع بالوصول إلى التطبيقات والخدمات الأخرى على هذا الجهاز، انقر '
      + 'على سماح.',
  },
  refusals: {
    declined: {
      title: 'لقد رفضت هذا الموقع',
      text: 'لاستخدام الذكاء الاصطناعي الخاص بك هنا، أعد الربط ووافق على الموقع في {wallet}.',
      action: 'إعادة الربط',
    },
    closed: {
      title: 'أُغلقت نافذة {wallet}',
      text: 'افتحها مرة أخرى لإكمال ربط هذا الموقع.',
      action: 'فتح {wallet}',
    },
    interrupted: {
      title: 'توقف {wallet} قبل النهاية',
      text: 'افتحه مرة أخرى لإكمال ربط هذا الموقع.',
      action: 'فتح {wallet}',
    },
    failed: { title: 'تعذّر على {wallet} الاتصال', text: '', action: 'إعادة المحاولة' },
  },
};

const zh: PickerMessages = {
  dir: 'ltr',
  title: '连接你的 AI',
  close: '关闭',
  back: '返回',
  help: '工作原理',
  aboutTitle: '你的 AI，用在这个网站上',
  aboutPoints: [
    '你的 AI 账户保存在你电脑上的 AI Wallet 扩展中。',
    '这个网站向钱包请求回答，看不到你的密钥和你的其他对话。',
    '你为每个网站选择账户，并可随时在钱包中关闭某个网站。',
  ],
  checking: '正在查找 {wallet}',
  connectTitle: '在这里使用你自己的 AI',
  connectText: '{wallet} 用你已经付费的 AI 订阅来回答这个网站。',
  connectButton: '连接 {wallet}',
  waitingTitle: '在 {wallet} 中继续',
  waitingText: '它的窗口已打开。请在那里添加一个 AI 账户（如果还没有），批准这个网站，然后返回此页面：答案会显示在这里。',
  installTitle: '在这里使用你的 ChatGPT、Claude 或 Gemini 订阅',
  installText: (browser) => `把 AI Wallet 添加到${browser ? ` ${browser} ` : '你的浏览器'}后，`
    + '这个网站就会用你已经付费的 AI 订阅来回答：ChatGPT、Claude、Gemini、Grok 等。',
  addToBrowser: (browser) => `添加至 ${browser}`,
  installButton: '安装 AI Wallet',
  safariAlreadyAdded: '已经添加过？点按 Safari 工具栏中的 AI Wallet，然后选择“在所有网站上始终允许”。',
  phone: {
    appTitle: '在这台设备上使用你的 AI',
    appText: 'TensorPass App 把你的 AI 账户保存在这台设备上，并回答你批准的网站。安装它，然后在 Safari 中允许 AI Wallet，'
      + '即可在这里使用你的 AI。',
    alreadyAdded: '已经添加过？点按 Safari 地址栏中的“页面菜单”按钮，再点按 AI Wallet，然后选择“在所有网站上始终允许”。',
    appButton: '获取 TensorPass App',
    switchTitle: '在 Safari 或 TensorPass 中继续',
    switchText: '在 Safari 中使用 AI Wallet，或在 TensorPass App 中使用你的 AI。请在其中之一打开此页面。',
    appOnlyTitle: '在 TensorPass 中继续',
    appOnlyText: '这个网站可以在 TensorPass App 中使用你的 AI。请在那里打开此页面。',
    safariButton: '在 Safari 中打开',
    appBrowserButton: '在 TensorPass 中打开',
  },
  android: {
    title: '在这部手机上使用你的 AI',
    text: '这个网站通过这部手机上的 TensorPass App，用你的 AI 账户来回答。',
    button: '使用 TensorPass',
    blockedTitle: '允许这个网站连接 TensorPass App',
    blockedText: '这个浏览器阻止了这个网站访问这部手机上的应用。在 Chrome 中，依次点按“更多”、“网站控件”和“权限”，'
      + '然后允许访问设备上的应用。允许之后，“使用 TensorPass”按钮会回到这里。',
    allowLine: '当浏览器询问是否允许这个网站访问这台设备上的其他应用和服务时，请点按“允许”。',
  },
  refusals: {
    declined: {
      title: '你拒绝了这个网站',
      text: '要在这里使用你的 AI，请重新连接，并在 {wallet} 中批准这个网站。',
      action: '重新连接',
    },
    closed: {
      title: '{wallet} 的窗口已关闭',
      text: '再次打开它，完成连接这个网站。',
      action: '打开 {wallet}',
    },
    interrupted: {
      title: '{wallet} 在完成前停止了',
      text: '再次打开它，完成连接这个网站。',
      action: '打开 {wallet}',
    },
    failed: { title: '{wallet} 无法连接', text: '', action: '重试' },
  },
};

const zhTW: PickerMessages = {
  dir: 'ltr',
  title: '連接你的 AI',
  close: '關閉',
  back: '返回',
  help: '運作方式',
  aboutTitle: '你的 AI，用在這個網站上',
  aboutPoints: [
    '你的 AI 帳號保存在你電腦上的 AI Wallet 擴充功能中。',
    '這個網站向錢包請求回答，看不到你的金鑰和你的其他對話。',
    '你為每個網站選擇帳號，並可隨時在錢包中關閉某個網站。',
  ],
  checking: '正在尋找 {wallet}',
  connectTitle: '在這裡使用你自己的 AI',
  connectText: '{wallet} 用你已經付費的 AI 訂閱來回答這個網站。',
  connectButton: '連接 {wallet}',
  waitingTitle: '在 {wallet} 中繼續',
  waitingText: '它的視窗已開啟。請在那裡新增一個 AI 帳號（如果還沒有），核准這個網站，然後返回此頁面：答案會顯示在這裡。',
  installTitle: '在這裡使用你的 ChatGPT、Claude 或 Gemini 訂閱',
  installText: (browser) => `把 AI Wallet 加入${browser ? ` ${browser} ` : '你的瀏覽器'}後，`
    + '這個網站就會用你已經付費的 AI 訂閱來回答：ChatGPT、Claude、Gemini、Grok 等。',
  addToBrowser: (browser) => `加入 ${browser}`,
  installButton: '安裝 AI Wallet',
  safariAlreadyAdded: '已經加入過？點按 Safari 工具列中的 AI Wallet，然後選擇「在所有網站上始終允許」。',
  phone: {
    appTitle: '在這台裝置上使用你的 AI',
    appText: 'TensorPass App 把你的 AI 帳號保存在這台裝置上，並回答你核准的網站。安裝它，然後在 Safari 中允許 AI Wallet，'
      + '即可在這裡使用你的 AI。',
    alreadyAdded: '已經加入過？點按 Safari 網址列中的「頁面選單」按鈕，再點按 AI Wallet，然後選擇「在所有網站上始終允許」。',
    appButton: '取得 TensorPass App',
    switchTitle: '在 Safari 或 TensorPass 中繼續',
    switchText: '在 Safari 中使用 AI Wallet，或在 TensorPass App 中使用你的 AI。請在其中之一開啟此頁面。',
    appOnlyTitle: '在 TensorPass 中繼續',
    appOnlyText: '這個網站可以在 TensorPass App 中使用你的 AI。請在那裡開啟此頁面。',
    safariButton: '在 Safari 中開啟',
    appBrowserButton: '在 TensorPass 中開啟',
  },
  android: {
    title: '在這支手機上使用你的 AI',
    text: '這個網站透過這支手機上的 TensorPass App，用你的 AI 帳號來回答。',
    button: '使用 TensorPass',
    blockedTitle: '允許這個網站連接 TensorPass App',
    blockedText: '這個瀏覽器封鎖了這個網站存取這支手機上的應用程式。在 Chrome 中，依序點按「更多」、「網站控制項」和「權限」，'
      + '然後允許存取裝置上的應用程式。允許之後，「使用 TensorPass」按鈕會回到這裡。',
    allowLine: '當瀏覽器詢問是否允許這個網站存取這台裝置上的其他應用程式和服務時，請點按「允許」。',
  },
  refusals: {
    declined: {
      title: '你拒絕了這個網站',
      text: '要在這裡使用你的 AI，請重新連接，並在 {wallet} 中核准這個網站。',
      action: '重新連接',
    },
    closed: {
      title: '{wallet} 的視窗已關閉',
      text: '再次開啟它，完成連接這個網站。',
      action: '開啟 {wallet}',
    },
    interrupted: {
      title: '{wallet} 在完成前停止了',
      text: '再次開啟它，完成連接這個網站。',
      action: '開啟 {wallet}',
    },
    failed: { title: '{wallet} 無法連接', text: '', action: '再試一次' },
  },
};

export const builtInMessages = { en, fr, he, ar, zh, 'zh-TW': zhTW };

export type Locale = keyof typeof builtInMessages;
