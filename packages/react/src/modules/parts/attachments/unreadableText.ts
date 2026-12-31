// The note on a file the browser could not read, in the module's language. A PDF that needs a password has a line of
// its own, which says so. A site that words `attachUnreadable` itself reads its own line for every file.

import type { ModuleCopy } from '../../../ModuleCopyContext.ts';
import { builtInModuleMessages } from '../../../moduleMessages.ts';
import type { Locale } from '../../../pickerMessages.ts';

const LOCKED_PDF: Record<Locale, string> = {
  en: '{name} is protected by a password. Attach a copy without a password, or choose another file.',
  fr: '{name} est protégé par un mot de passe. Joignez une copie sans mot de passe, ou choisissez un autre fichier.',
  he: 'הקובץ {name} מוגן בסיסמה. צרפו עותק ללא סיסמה, או בחרו קובץ אחר.',
  ar: 'الملف {name} محمي بكلمة مرور. أرفق نسخة بدون كلمة مرور، أو اختر ملفًا آخر.',
  zh: '{name} 受密码保护。请添加没有密码的副本，或选择其他文件。',
};

export function unreadableText(error: Error, name: string, { locale, moduleMessages }: ModuleCopy): string {
  const line = moduleMessages.attachUnreadable;
  const locked = error.cause instanceof Error && error.cause.name === 'PasswordException'
    && line === builtInModuleMessages[locale].attachUnreadable;
  return (locked ? LOCKED_PDF[locale] : line).replaceAll('{name}', () => name);
}
