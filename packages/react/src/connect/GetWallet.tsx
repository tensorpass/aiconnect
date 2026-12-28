// The step of an AI that goes through AI Wallet, in a browser without it: what the wallet is, the three things to do in
// a browser on a computer, the link to the extension, and the reload after which the page finds it, since a browser
// starts a new extension on the pages opened after it. A phone gets the words and the links of its own route
// (walletStep.ts), which end in the TensorPass app.

import { BROWSER_NAMES } from '@tensorpass/aiconnect';
import type { WalletRoute } from '@tensorpass/aiconnect';
import { useAiConnect } from '../AiConnectProvider.tsx';
import { useActionAttribute } from '../modules/parts/moduleAnalytics.ts';
import { withAccount } from '../webAccountMessages.ts';
import { linkTarget, useLocalAccess, walletStep } from '../walletStep.ts';
import type { WalletLink } from '../walletStep.ts';
import type { ConnectOption } from './connectOptions.ts';
import { OptionMark } from './OptionMark.tsx';

function StepLink({ link, label }: { link: WalletLink; label: string }) {
  const tracking = useActionAttribute('install');
  return (
    <a className="aic-button" href={link.href} data-secondary={link.secondary || undefined} {...linkTarget(link)}
      {...tracking}>
      {label}
    </a>
  );
}

type InstallRoute = Extract<WalletRoute, { kind: 'install' }>;

function ExtensionStep({ account, route }: { account: string; route: InstallRoute }) {
  const { client, messages, webMessages } = useAiConnect();
  const copy = webMessages.connect;
  const step = walletStep(route, messages);
  const { browser } = route;
  const label = browser === 'other' ? copy.add : copy.addTo.replaceAll('{browser}', BROWSER_NAMES[browser]);
  return (
    <>
      <p className="aic-get-text">{withAccount(copy.extensionText, account)}</p>
      <ol className="aic-get-steps">
        <li>{copy.addStep}</li>
        <li>{withAccount(copy.signInStep, account)}</li>
        <li>{copy.returnStep}</li>
      </ol>
      {step.links.map((link) => <StepLink key={link.href} link={link} label={label} />)}
      <button type="button" className="aic-button" data-secondary onClick={() => client.reloadForWallet()}>
        {copy.reload}
      </button>
      {step.aside ? <p className="aic-get-text">{step.aside}</p> : null}
    </>
  );
}

function PhoneStep() {
  const { client, messages } = useAiConnect();
  const step = walletStep(client.walletRoute, messages, useLocalAccess(client));
  const tracking = useActionAttribute('install');
  return (
    <>
      <p className="aic-get-text">{step.text}</p>
      {step.aside ? <p className="aic-get-text">{step.aside}</p> : null}
      {step.links.map((link) => <StepLink key={link.href} link={link} label={link.label} />)}
      {step.handOver ? (
        <button type="button" className="aic-button" onClick={() => client.handOverToApp()} {...tracking}>
          {step.handOver}
        </button>
      ) : null}
    </>
  );
}

export function GetWallet({ option, onBack }: { option: ConnectOption; onBack: () => void }) {
  const { client, messages, webMessages } = useAiConnect();
  const copy = webMessages.connect;
  const route = client.walletRoute;
  const step = walletStep(route, messages, useLocalAccess(client));
  const extension = route.kind === 'install';
  // A browser that blocks the site from the app has nothing to open, so its own title says how to allow it.
  const blocked = step.links.length === 0 && !step.handOver;
  const title = blocked ? step.title : withAccount(extension ? copy.extensionTitle : copy.appTitle, option.name);
  return (
    <div className="aic-get">
      <OptionMark option={option} />
      <p className="aic-get-title" tabIndex={-1}>{title}</p>
      {extension ? <ExtensionStep account={option.name} route={route} /> : <PhoneStep />}
      <button type="button" className="aic-text-button" onClick={onBack}>{copy.back}</button>
    </div>
  );
}
