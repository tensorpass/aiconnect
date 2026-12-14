// The GitHub REST calls of the peer review workflows: the pull request, its reviews, whether a person holds the
// repository, the notice comment and the label. Every call goes through the token the workflow gives.

import { isMaintainerAssociation } from './peerReview.mjs';

const API = process.env.GITHUB_API_URL ?? 'https://api.github.com';
const PAGE_SIZE = 100;

export function gitHubClient({ token, repository }) {
  async function call(method, path, body) {
    const response = await fetch(`${API}/repos/${repository}${path}`, {
      method,
      headers: {
        accept: 'application/vnd.github+json',
        authorization: `Bearer ${token}`,
        'x-github-api-version': '2022-11-28',
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!response.ok) {
      const error = new Error(`${method} ${path} answered ${response.status}: ${await response.text()}`);
      error.status = response.status;
      throw error;
    }
    return response.status === 204 ? null : response.json();
  }

  async function all(path) {
    const items = [];
    for (let page = 1; ; page += 1) {
      const separator = path.includes('?') ? '&' : '?';
      const batch = await call('GET', `${path}${separator}per_page=${PAGE_SIZE}&page=${page}`);
      items.push(...batch);
      if (batch.length < PAGE_SIZE) {
        return items;
      }
    }
  }

  return { call, all };
}

// A maintainer by author_association, or by write, maintain or admin access read from the collaborator permission,
// since author_association says CONTRIBUTOR for an organization member whose membership is private.
export async function isMaintainer(client, { login, association }) {
  if (isMaintainerAssociation(association)) {
    return true;
  }
  const { permission } = await client.call('GET', `/collaborators/${encodeURIComponent(login)}/permission`);
  return ['admin', 'maintain', 'write'].includes(permission);
}

// The numbers of every open pull request.
export async function openPullNumbers(client) {
  const pulls = await client.all('/pulls?state=open');
  return pulls.map((pull) => pull.number);
}

export async function openPullsAt(client, headSha) {
  const pulls = await client.all('/pulls?state=open');
  return pulls.filter((pull) => pull.head.sha === headSha).map((pull) => pull.number);
}

// The reviews in the shape peerApproval reads, each reviewer's maintainer status looked up once.
export async function reviewsOf(client, number) {
  const reviews = await client.all(`/pulls/${number}/reviews`);
  const maintainers = new Map();
  for (const review of reviews) {
    const login = review.user?.login;
    if (login && !maintainers.has(login)) {
      maintainers.set(login, await isMaintainer(client, { login, association: review.author_association }));
    }
  }
  return reviews
    .filter((review) => review.user?.login)
    .map((review) => ({
      login: review.user.login,
      maintainer: maintainers.get(review.user.login),
      state: review.state,
      commitId: review.commit_id,
      body: review.body ?? '',
    }));
}

export async function hasCommentWith(client, number, marker) {
  const comments = await client.all(`/issues/${number}/comments`);
  return comments.some((comment) => (comment.body ?? '').includes(marker));
}

export async function ensureLabel(client, { name, color, description }) {
  try {
    await client.call('GET', `/labels/${encodeURIComponent(name)}`);
  } catch (error) {
    if (error.status !== 404) {
      throw error;
    }
    await client.call('POST', '/labels', { name, color, description });
  }
}

export async function setLabel(client, { number, labels, name, wanted }) {
  const present = labels.some((label) => label.name === name);
  if (wanted && !present) {
    await client.call('POST', `/issues/${number}/labels`, { labels: [name] });
  }
  if (!wanted && present) {
    await client.call('DELETE', `/issues/${number}/labels/${encodeURIComponent(name)}`);
  }
}

// The commit status of the rule on the pull request's head commit, under the name the checks show.
export async function setPeerReviewStatus(client, { sha, status, targetUrl }) {
  await client.call('POST', `/statuses/${sha}`, { ...status, context: 'Peer review', target_url: targetUrl });
}
