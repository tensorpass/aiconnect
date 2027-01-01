// Only the outcome of visible approvals can outlive the sign in. An existing wallet may take over
// immediately, in which case the visitor need not connect again.
import { isToolError } from '@tensorpass/aiconnect';
import type { Locale } from '../pickerMessages.ts';
import type { ChatTurn } from '../useAiChat.ts';

const words = {
  en: {
    wallet: '{account} signed you out. Your wallet is connected for your next question.',
    done: 'The site reported success for the actions you approved. Check before repeating them.',
    check: 'Check the outcome before repeating any action you approved.',
  },
  fr: {
    wallet: '{account} vous a déconnecté. Votre portefeuille est connecté pour votre prochaine question.',
    done: 'Le site indique que les actions approuvées ont réussi. Vérifiez avant de les répéter.',
    check: 'Vérifiez le résultat avant de répéter une action approuvée.',
  },
  he: {
    wallet: 'החיבור ל־{account} נותק. הארנק שלך מחובר לשאלה הבאה.',
    done: 'האתר דיווח שהפעולות שאישרת הצליחו. כדאי לבדוק לפני שחוזרים עליהן.',
    check: 'כדאי לבדוק את התוצאה לפני שחוזרים על פעולה שאישרת.',
  },
  ar: {
    wallet: 'أنهى {account} جلستك. محفظتك متصلة لسؤالك التالي.',
    done: 'أفاد الموقع بنجاح الإجراءات التي وافقت عليها. تحقّق قبل تكرارها.',
    check: 'تحقّق من النتيجة قبل تكرار أي إجراء وافقت عليه.',
  },
  zh: {
    wallet: '{account} 已将你登出。你的钱包已连接，可以继续提问。',
    done: '网站报告你批准的操作已成功。请先核实，再决定是否重复操作。',
    check: '再次执行已批准的操作前，请先核实结果。',
  },
};

// Always approve lets later calls of the same tool run without another card. Include them too, unless
// they have a decision of their own. A tool error cannot rule out an action that reached the site.
export function approvedOutcome(turn: ChatTurn | undefined, remembered?: ReadonlySet<string>) {
  let outcome: 'done' | 'check' | undefined;
  for (const { visible, approval, result, call } of turn?.tools ?? []) {
    if (visible === false || !(approval ? approval.status === 'approved' : remembered?.has(call.name))) {
      continue;
    }
    if (result === null || isToolError(result)) {
      return 'check';
    }
    outcome = 'done';
  }
  return outcome;
}

export function signOutText(locale: Locale, reconnect: string, walletAccount: string | undefined,
  outcome: ReturnType<typeof approvedOutcome>): string {
  const copy = words[locale];
  const text = walletAccount ? copy.wallet.replace('{account}', walletAccount) : reconnect;
  return outcome ? text + ' ' + copy[outcome] : text;
}
