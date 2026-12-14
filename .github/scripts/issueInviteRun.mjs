// The step of issue-invite.yml: it reads the open issues and posts the invitation of issueInvite.mjs on each one that
// is due. It reads issues, their timelines and their comments through the API, and writes only that one comment.
// Environment: GITHUB_TOKEN, GITHUB_REPOSITORY, GITHUB_SERVER_URL, DEFAULT_BRANCH.

import { gitHubClient, hasCommentWith, isMaintainer } from './gitHub.mjs';
import { INVITE_AFTER_MS, INVITE_MARKER, invitationText, inviteDue, isPullRequestReference } from './issueInvite.mjs';

async function hasPullRequest(client, number) {
  const events = await client.all(`/issues/${number}/timeline`);
  return events.some(isPullRequestReference);
}

async function visit(client, { issue, now, text }) {
  const author = { login: issue.user.login, association: issue.author_association };
  const due = inviteDue({
    createdAt: issue.created_at,
    now,
    maintainer: await isMaintainer(client, author),
    hasPullRequest: await hasPullRequest(client, issue.number),
    invited: await hasCommentWith(client, issue.number, INVITE_MARKER),
  });
  if (due) {
    await client.call('POST', `/issues/${issue.number}/comments`, { body: text });
    console.log(`#${issue.number}: invitation posted.`);
  }
}

const env = process.env;
const client = gitHubClient({ token: env.GITHUB_TOKEN, repository: env.GITHUB_REPOSITORY });
const now = Date.now();
const contributing = `${env.GITHUB_SERVER_URL}/${env.GITHUB_REPOSITORY}/blob/${env.DEFAULT_BRANCH}/CONTRIBUTING.md`;
const text = invitationText(contributing);
// The issues list also returns pull requests, which carry pull_request; an issue younger than the delay is skipped
// before any further call.
const issues = (await client.all('/issues?state=open'))
  .filter((issue) => !issue.pull_request && now - Date.parse(issue.created_at) >= INVITE_AFTER_MS);
for (const issue of issues) {
  await visit(client, { issue, now, text });
}
