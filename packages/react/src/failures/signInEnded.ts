// Only the outcome of visible approvals can outlive the sign in. An existing wallet may take over
// immediately, in which case the visitor need not connect again.
import { isToolError } from '@tensorpass/aiconnect';
import type { Locale } from '../pickerMessages.ts';
import type { ChatTurn } from '../useAiChat.ts';

const words = {
  en: {
    ended: '{account} signed you out.',
    wallet: 'Your wallet is connected for your next question.',
    done: 'The site reported success for the actions you approved. Check before repeating them.',
    check: 'Check the outcome before repeating any action you approved.',
  },
  fr: {
    ended: '{account} vous a déconnecté.',
    wallet: 'Votre portefeuille est connecté pour votre prochaine question.',
    done: 'Le site indique que les actions approuvées ont réussi. Vérifiez avant de les répéter.',
    check: 'Vérifiez le résultat avant de répéter une action approuvée.',
  },
  he: {
    ended: 'החיבור ל־{account} נותק.',
    wallet: 'הארנק שלך מחובר לשאלה הבאה.',
    done: 'האתר דיווח שהפעולות שאישרת הצליחו. כדאי לבדוק לפני שחוזרים עליהן.',
    check: 'כדאי לבדוק את התוצאה לפני שחוזרים על פעולה שאישרת.',
  },
  ar: {
    ended: 'أنهى {account} جلستك.',
    wallet: 'محفظتك متصلة لسؤالك التالي.',
    done: 'أفاد الموقع بنجاح الإجراءات التي وافقت عليها. تحقّق قبل تكرارها.',
    check: 'تحقّق من النتيجة قبل تكرار أي إجراء وافقت عليه.',
  },
  zh: {
    ended: '{account} 已将你登出。',
    wallet: '你的钱包已连接，可以继续提问。',
    done: '网站报告你批准的操作已成功。请先核实，再决定是否重复操作。',
    check: '再次执行已批准的操作前，请先核实结果。',
  },
};

// Always approve lets later calls of the same tool run without another card. Include them too, unless
// they have a decision of their own. A tool error cannot rule out an action that reached the site.
export function approvedOutcome(turns: ChatTurn[], remembered?: ReadonlySet<string>) {
  // A previous turn can still have a ticket awaiting a decision when this question fails.
  if (turns.some((turn) => turn.tools.some(({ visible, approval }) => visible !== false
    && (approval?.status === 'cosigning' || (approval?.status === 'expired' && approval.ticket))))) {
    return 'check';
  }
  let outcome: 'done' | 'check' | undefined;
  for (const { visible, approval, result, call } of turns.at(-1)?.tools ?? []) {
    if (visible === false) {
      continue;
    }
    if (approval?.status === 'cosigned') {
      return 'check';
    }
    if (!(approval ? approval.status === 'approved' : remembered?.has(call.name))) {
      continue;
    }
    if (result === null || isToolError(result)) {
      return 'check';
    }
    outcome = 'done';
  }
  return outcome;
}

export function signOutText(locale: Locale, reconnect: string, wallet: { account: string; custom: boolean },
  outcome: ReturnType<typeof approvedOutcome>) {
  const copy = words[locale];
  const ended = wallet.custom ? reconnect : copy.ended.replace('{account}', wallet.account);
  const warning = outcome ? ' ' + copy[outcome] : '';
  return { reconnect: reconnect + warning, wallet: ended + (locale === 'zh' ? '' : ' ') + copy.wallet + warning };
}
