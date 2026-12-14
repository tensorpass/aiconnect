import assert from 'node:assert/strict';
import { test } from 'node:test';
import { siteBeacon } from './siteBeacon.ts';

test('a site with a site key announces each event once to the plan gateway, and one without sends nothing', () => {
  const sent: [string, string][] = [];
  const send = (address: string, body: string) => sent.push([address, body]) > 0;
  const announce = siteBeacon({ siteKey: 'tpk_site', planGateway: 'https://plan.test' }, send);
  announce('load');
  announce('connect');
  announce('connect');
  assert.deepEqual(sent, [
    ['https://plan.test/_plan/explore/seen', '{"key":"tpk_site","event":"load"}'],
    ['https://plan.test/_plan/explore/seen', '{"key":"tpk_site","event":"connect"}'],
  ]);

  const quiet: string[] = [];
  siteBeacon({}, (address) => quiet.push(address) > 0)('load');
  siteBeacon({ siteKey: 'tpk_site' }, null)('load');
  assert.deepEqual(quiet, []);
});
