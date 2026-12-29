// What a turn shows under its question: the site's tools as they run, a thinking line until the first
// words arrive, the answer as it streams, a line once the visitor stopped it or a failure ended it once its tools ran,
// and, once it ended, the site's own result cards. It reads the modules' copy alone, so a host draws it for a turn of
// its own. The modules draw it through ModuleTurnBody, which also waits for their live region before it draws what
// comes once the answer ends.

import type { PreparedAttachment } from '@tensorpass/aiconnect/attachments';
import { useModuleCopy } from '../../ModuleCopyContext.ts';
import type { ChatTurn, ToolActivity } from '../../useAiChat.ts';
import type { AiModuleProps } from '../types.ts';
import { AnswerText } from './AnswerText.tsx';
import { WaveIcon } from './icons.tsx';
import type { PageNames } from './pageNames.ts';
import { ToolActivityList } from './ToolActivity.tsx';

// How a turn's tools are named, what a call that waits for the visitor will do, and how their results are drawn.
export type TurnView = Pick<AiModuleProps, 'toolLabels' | 'renderToolResults' | 'approvalDetails'>;

// Whether the turn shows that the answer waits for the call: a card that asks the visitor or checks their second
// factor, or the line of a tool that runs. A tool the site hides has no line. A call settled without a run, left
// unanswered or handed to a second person holds no answer back.
function holdsAnswer({ result, visible, approval, decide }: ToolActivity): boolean {
  if (result !== null) {
    return false;
  }
  if (approval?.status === 'pending') {
    return Boolean(decide || approval.checking);
  }
  return visible !== false && (!approval || approval.status === 'approved');
}

export interface TurnBodyProps {
  turn: ChatTurn;
  // Whether the answer of this turn is still coming.
  live: boolean;
  // Whether the visitor stopped the answer of this turn.
  stopped: boolean;
  view: TurnView;
  // Which links of the answer are drawn as links.
  linkAllowed: (href: string) => boolean;
  // Every file the visitor added up to this turn.
  attachments: PreparedAttachment[];
  // The site's pages by their names (pageNames.ts).
  names?: PageNames;
  // The words of the failure that ended this turn once its tools ran, which a module keeps on the turn once a later
  // question took the failure away (useModuleChat.ts).
  failure?: string | null;
}

export function TurnBody(props: TurnBodyProps) {
  return <ModuleTurnBody {...props} regionBusy={props.live} />;
}

export interface ModuleTurnBodyProps extends TurnBodyProps {
  // Whether the live region of the turn is still busy, which it stays a moment after an answer that a module announces
  // (useRegionBusy.ts).
  regionBusy: boolean;
}

// A turn as the modules draw it. What a turn draws once its answer ends, the summary of its steps and its cards, waits
// for its region to stop being busy, since a screen reader never says what a busy region gained. The answer itself
// ends with `live`, so its last words come in while the region is busy, and the announcement says them once.
export function ModuleTurnBody(props: ModuleTurnBodyProps) {
  const { turn, live, regionBusy, stopped, view, linkAllowed, attachments, names, failure } = props;
  const { moduleMessages } = useModuleCopy();
  const ended = !live && !regionBusy;
  // The cards wait for the end of the answer above them: drawn as each tool ended, they pushed the visitor down past
  // words that were still arriving.
  const results = ended ? view.renderToolResults?.(turn, { attachments }) : null;
  return (
    <>
      <ToolActivityList tools={turn.tools} labels={view.toolLabels} live={!ended}
        approvalDetails={view.approvalDetails} />
      {live && !turn.answer && !turn.tools.some(holdsAnswer) ? (
        <p className="aic-thinking"><WaveIcon size={16} className="aic-live-arcs" />{moduleMessages.thinking}</p>
      ) : null}
      <AnswerText text={turn.answer} streaming={live && Boolean(turn.answer)} linkAllowed={linkAllowed}
        blocked={Boolean(turn.blocked)} names={names} />
      {stopped ? <p className="aic-stopped"><i aria-hidden="true" />{moduleMessages.stopped}</p> : null}
      {failure && !live ? <p className="aic-stopped aic-turn-failure">{failure}</p> : null}
      {results ? <div className="aic-results">{results}</div> : null}
    </>
  );
}
