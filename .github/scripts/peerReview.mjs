// The peer review rule of CONTRIBUTING.md as a pure function: a pull request from outside the maintainers is taken
// into consideration once two people other than its author and other than the maintainers approved its head commit,
// one with a technical review and the other with a direction review. The workflows read GitHub and write the label;
// this file decides only from the data they give it.

export const PEER_APPROVED_LABEL = 'peer-approved';
export const TECHNICAL_HEADING = 'Technical review';
export const DIRECTION_HEADING = 'Direction review';

// GitHub's author_association values of the people who hold the repository: its owner, a member of the organization
// that owns it, and a collaborator invited to it.
const MAINTAINER_ASSOCIATIONS = new Set(['OWNER', 'MEMBER', 'COLLABORATOR']);

// The states that change a reviewer's verdict. A review of state COMMENTED leaves an earlier approval in place, as
// GitHub itself counts it.
const VERDICT_STATES = new Set(['APPROVED', 'CHANGES_REQUESTED', 'DISMISSED']);

export function isMaintainerAssociation(association) {
  return MAINTAINER_ASSOCIATIONS.has(association);
}

// The text under a "## <heading>" line of a review body, up to the next heading of level one or two. HTML comments
// are dropped first, so the template's guidance left in place counts as empty.
export function sectionText(body, heading) {
  const lines = (body ?? '').replace(/<!--[\s\S]*?-->/g, '').split(/\r?\n/);
  const title = new RegExp(`^##\\s+${heading}\\s*$`, 'i');
  const start = lines.findIndex((line) => title.test(line.trim()));
  if (start < 0) {
    return '';
  }
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => /^#{1,2}\s/.test(line.trim()));
  return rest.slice(0, end < 0 ? rest.length : end).join('\n').trim();
}

// Each peer's latest verdict, in the order GitHub lists the reviews, which is the order they were submitted.
function latestPeerVerdicts({ author, reviews }) {
  const verdicts = new Map();
  for (const review of reviews) {
    if (review.login === author || review.maintainer || !VERDICT_STATES.has(review.state)) {
      continue;
    }
    verdicts.set(review.login, review);
  }
  return [...verdicts.values()];
}

// The pair of two distinct reviewers, one technical and one direction, or null. A reviewer whose approval holds both
// sections may fill either role, never both.
function pairOf(approvals) {
  const technical = approvals.filter((review) => sectionText(review.body, TECHNICAL_HEADING) !== '');
  const direction = approvals.filter((review) => sectionText(review.body, DIRECTION_HEADING) !== '');
  for (const tech of technical) {
    const other = direction.find((review) => review.login !== tech.login);
    if (other) {
      return { technical: tech.login, direction: other.login };
    }
  }
  return null;
}

// reviews: [{ login, maintainer, state, commitId, body }] in the order GitHub lists them. `maintainer` is true for a
// reviewer who holds the repository, as the workflow found from author_association and the collaborator permission.
export function peerApproval({ author, headSha, reviews }) {
  const approvals = latestPeerVerdicts({ author, reviews })
    .filter((review) => review.state === 'APPROVED' && review.commitId === headSha);
  const pair = pairOf(approvals);
  return {
    approved: pair !== null,
    approvers: approvals.map((review) => review.login),
    technical: pair?.technical ?? null,
    direction: pair?.direction ?? null,
  };
}
