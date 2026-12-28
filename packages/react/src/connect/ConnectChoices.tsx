// The one view a visitor picks their AI in, in the chat, under the last free answer and in the connect window: a row
// for each AI, as sign in pages show them, and More providers for the rest. A row signs in on the page, opens the
// wallet on that AI, or, in a browser without the wallet, opens the step that says how to get it (GetWallet.tsx).

import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { WEB_ACCOUNT_NAMES } from '@tensorpass/aiconnect';
import { useAiConnect } from '../AiConnectProvider.tsx';
import { useActionAttribute } from '../modules/parts/moduleAnalytics.ts';
import { ActiveKeyNote } from '../WebAccountStep.tsx';
import { withAccount } from '../webAccountMessages.ts';
import { connectOptions, WALLET_OPTION, walletOptions } from './connectOptions.ts';
import type { ConnectChoiceMessages } from './connectMessages.ts';
import type { ConnectOption } from './connectOptions.ts';
import { GetWallet } from './GetWallet.tsx';
import { OptionMark } from './OptionMark.tsx';

// What a row says, and the line under it: the wallet's row names the app where the wallet runs in it.
function wordsOf(option: ConnectOption, copy: ConnectChoiceMessages, inApp: boolean): { name: string; line?: string } {
  if (option === WALLET_OPTION) {
    return { name: inApp ? copy.withApp : withAccount(copy.continueWith, option.name), line: copy.walletLine };
  }
  const line = option.account === 'tensorpass' ? copy.tensorpassLine : undefined;
  return { name: withAccount(copy.continueWith, option.name), line };
}

interface ChoiceProps {
  option: ConnectOption;
  // Whether the AI goes through a wallet the page does not have yet.
  tagged: boolean;
  primary: boolean;
  onPick: (option: ConnectOption) => void;
}

function Choice({ option, tagged, primary, onPick }: ChoiceProps) {
  const { client, webMessages } = useAiConnect();
  const tracking = useActionAttribute('connect');
  const copy = webMessages.connect;
  const { name, line } = wordsOf(option, copy, client.walletHost !== null && client.walletHost !== 'extension');
  const tag = client.walletRoute.kind === 'install' ? copy.byExtension : copy.byApp;
  return (
    <li>
      <button type="button" className="aic-choice" data-primary={primary || undefined} data-provider={option.id}
        onClick={() => onPick(option)} {...tracking}>
        <OptionMark option={option} />
        <span className="aic-choice-name">
          {name}
          {line ? <small>{line}</small> : null}
        </span>
        {tagged ? <span className="aic-choice-tag">{tag}</span> : null}
      </button>
    </li>
  );
}

// Why the last sign in on the page did not go through, or the key the last sign out left working.
function SignInNotes() {
  const { state, webMessages } = useAiConnect();
  if (state.status !== 'noWallet') {
    return null;
  }
  const { signInFailure: failure, activeKey } = state;
  return (
    <>
      {failure ? (
        <p className="aic-web-failure" role="alert">
          {withAccount(webMessages.failures[failure.reason], WEB_ACCOUNT_NAMES[failure.account])}
        </p>
      ) : null}
      {activeKey ? <ActiveKeyNote activeKey={activeKey} /> : null}
    </>
  );
}

// Shows the step the visitor opened whole and gives it the focus, or gives it to the row they came back from.
function useStepFocus(picked: ConnectOption | null) {
  const root = useRef<HTMLDivElement>(null);
  const last = useRef<ConnectOption | null>(null);
  useEffect(() => {
    const from = last.current;
    last.current = picked;
    if (picked) {
      root.current?.scrollIntoView({ block: 'nearest' });
      root.current?.querySelector<HTMLElement>('.aic-get-title')?.focus({ preventScroll: true });
    } else if (from) {
      root.current?.querySelector<HTMLElement>(`[data-provider="${from.id}"]`)?.focus();
    }
  }, [picked]);
  return root;
}

export interface ConnectChoicesProps {
  // What the view says above the rows. The connect window has its own title and gives none.
  children?: ReactNode;
  // TensorPass's row stands out, once the free answers ended.
  leads?: boolean;
}

export function ConnectChoices({ children, leads = false }: ConnectChoicesProps) {
  const { client, state, webMessages } = useAiConnect();
  const [picked, setPicked] = useState<ConnectOption | null>(null);
  const [open, setOpen] = useState(false);
  const root = useStepFocus(picked);
  const missing = state.status === 'noWallet';
  const { first, more } = missing ? connectOptions(client.webAccounts)
    : walletOptions(client.webAccounts, client.walletOpensOnAccount);
  const pick = (option: ConnectOption) => {
    if (!missing) {
      void client.connect(option === WALLET_OPTION ? undefined : { provider: option.id });
    } else if (option.account) {
      void client.signIn(option.account);
    } else {
      setPicked(option);
    }
  };
  return (
    <div ref={root} className="aic-choices">
      {missing && picked ? <GetWallet option={picked} onBack={() => setPicked(null)} /> : (
        <>
          {children}
          <ul className="aic-choice-list">
            {[...first, ...(open ? more : [])].map((option) => (
              <Choice key={option.id} option={option} tagged={missing && !option.account}
                primary={option === WALLET_OPTION || (leads && option.account === 'tensorpass')} onPick={pick} />
            ))}
          </ul>
          {more.length ? (
            <button type="button" className="aic-text-button aic-choice-more" aria-expanded={open}
              onClick={() => setOpen(!open)}>
              {webMessages.connect.more}
            </button>
          ) : null}
          <SignInNotes />
        </>
      )}
    </div>
  );
}
