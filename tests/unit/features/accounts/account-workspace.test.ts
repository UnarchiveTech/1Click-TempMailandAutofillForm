import { afterAll, beforeEach, expect, mock, test } from 'bun:test';
import type { Address, CredentialsHistoryItem, Identity } from '@/utils/types.js';

afterAll(() => mock.restore());
const store: Record<string, unknown> = {};
const session: Record<string, unknown> = {};
let locked = false;
let rejectWrite = false;
let rejectWorkflowProgress = false;
const writes: Record<string, unknown>[] = [];
const sent: unknown[] = [];
let tabUrl = 'https://shop.example/signup';
let createCount = 0;
let reviewSuccess = true;
let permitted = true;
let runtimeReady = true;
let openedTabs = 0;
const origins: string[][] = [];
const injections: unknown[] = [];
const read = (bag: Record<string, unknown>, keys: string | string[]) =>
  structuredClone(
    Object.fromEntries(
      (Array.isArray(keys) ? keys : [keys])
        .filter((key) => key in bag)
        .map((key) => [key, bag[key]])
    )
  );
mock.module('wxt/browser', () => ({
  browser: {
    alarms: { get: async () => undefined, clear: async () => true },
    permissions: {
      request: async (details: { origins: string[] }) => {
        origins.push(details.origins);
        return permitted;
      },
    },
    scripting: {
      executeScript: async (details: unknown) => {
        injections.push(details);
        runtimeReady = true;
        return [{ frameId: 0 }];
      },
    },
    runtime: {
      id: 'test-extension',
      sendMessage: async (message: unknown) => {
        sent.push(message);
        createCount++;
        return {
          success: true,
          inbox: { id: 'new-inbox', address: 'new@inbox.example', expiresAt: 0 },
        };
      },
    },
    tabs: {
      create: async () => {
        openedTabs++;
        return { id: 7 };
      },
      get: async () => ({ id: 7, url: tabUrl }),
      update: async () => ({}),
      sendMessage: async (_id: number, message: unknown) => {
        if ((message as { type: string }).type === 'ping') return { ok: runtimeReady };
        sent.push(message);
        return { success: reviewSuccess };
      },
    },
    storage: {
      onChanged: { addListener: () => {}, removeListener: () => {} },
      local: {
        get: async (keys: string | string[]) => read(store, keys),
        set: async (values: Record<string, unknown>) => {
          if (rejectWrite) throw new Error('Extension context invalidated');
          if (
            rejectWorkflowProgress &&
            Array.isArray(values.accountWorkflowRuns_v1) &&
            values.accountWorkflowRuns_v1[0]?.index > 0
          )
            throw new Error('Extension context invalidated');
          writes.push(structuredClone(values));
          Object.assign(store, structuredClone(values));
        },
      },
      session: {
        get: async (keys: string | string[]) => read(session, keys),
        set: async (values: Record<string, unknown>) => {
          Object.assign(session, values);
        },
      },
    },
  },
}));
mock.module('@/utils/storage/vault-lock.js', () => ({ isVaultLocked: async () => locked }));
const {
  ACCOUNT_WORKSPACE_KEY,
  ACCOUNT_WORKSPACE_LIMITS,
  normalizeWorkspace,
  safeAccountUrl,
  saveAccountWorkflow,
  deleteAccountWorkflow,
  loadAccountWorkspace,
  prepareEmailChange,
  finishEmailChange,
  saveAccountNote,
  appendAccountNote,
  decryptAccountNote,
  addressDependencies,
} = await import('@/features/accounts/account-workspace.js');
const { runAccountWorkflowStep } = await import('@/features/accounts/account-workflow-runner.js');
const {
  ACCOUNT_WORKFLOW_RUNS_KEY,
  advanceAccountWorkflowRun,
  completeAccountWorkflowReview,
  openAccountWorkflowRun,
  readAccountWorkflowRuns,
  restartAccountWorkflowRun,
} = await import('@/features/accounts/account-workflow-runs.js');
const { clearCachedMasterKey } = await import('@/utils/security/crypto.js');
const login = (): CredentialsHistoryItem => ({
  id: 'login-1',
  domain: 'shop.example',
  email: 'old@inbox.example',
  password: 'ciphertext-preserved',
  identityId: 'identity-1',
  timestamp: 1,
});

test('rule note appends preserve existing encrypted content and skip duplicate lines', async () => {
  await saveAccountNote('shop.example', 'Existing detail');
  await expect(appendAccountNote('shop.example', 'Invoice received')).resolves.toBe(true);
  await expect(appendAccountNote('shop.example', 'Invoice received')).resolves.toBe(false);
  const cipher = (await loadAccountWorkspace()).notes['shop.example'];
  expect(cipher).not.toContain('Invoice received');
  expect(await decryptAccountNote(cipher)).toBe('Existing detail\nInvoice received');
  locked = true;
  await expect(appendAccountNote('shop.example', 'Should not be written')).rejects.toThrow();
  expect((await loadAccountWorkspace()).notes['shop.example']).toBe(cipher);
});
const address = (id = 'replacement', email = 'new@inbox.example'): Address =>
  ({ id, address: email, expiresAt: 0 }) as Address;
const workflow = () => ({
  id: 'flow',
  name: 'Signup preparation',
  domain: 'shop.example',
  identityId: 'identity-1',
  provider: '',
  steps: ['open_site', 'select_identity', 'prepare_inbox', 'review_autofill'] as const,
  updatedAt: 1,
});
beforeEach(() => {
  for (const bag of [store, session]) for (const key of Object.keys(bag)) delete bag[key];
  store.loginInfo = [login()];
  store.addresses = [address()];
  store.identities = [{ id: 'identity-1', name: 'Test' }];
  locked = false;
  rejectWrite = false;
  rejectWorkflowProgress = false;
  writes.length = 0;
  sent.length = 0;
  createCount = 0;
  reviewSuccess = true;
  permitted = true;
  runtimeReady = true;
  openedTabs = 0;
  origins.length = 0;
  injections.length = 0;
  tabUrl = 'https://shop.example/signup';
  clearCachedMasterKey();
});

test('URL scopes reject credentials, non-HTTPS, sibling sites and shared-host neighbors', () => {
  expect(safeAccountUrl('shop.example')).toBe('https://shop.example/');
  for (const value of [
    'http://shop.example',
    'javascript:alert(1)',
    'https://u:p@shop.example',
    'https://shop.example.attacker.test',
    'https://*.example.com',
  ])
    expect(safeAccountUrl(value, 'shop.example')).toBeNull();
  expect(safeAccountUrl('https://other.github.io', 'account.github.io')).toBeNull();
});

test('workflow requests only the chosen host synchronously from the opening gesture', async () => {
  const result = runAccountWorkflowStep(
    { ...workflow(), steps: [...workflow().steps] },
    'open_site',
    {}
  );
  expect(origins).toEqual([['https://shop.example/*']]);
  await result;
  expect(openedTabs).toBe(1);
});
test('denied host access prevents opening, injection and filling', async () => {
  permitted = false;
  await expect(
    runAccountWorkflowStep({ ...workflow(), steps: [...workflow().steps] }, 'open_site', {})
  ).rejects.toThrow('account-site-access-denied');
  expect(openedTabs).toBe(0);
  expect(injections).toEqual([]);
  expect(sent).toEqual([]);
});
test('workflow review loads a missing top-document runtime only after access and scope validation', async () => {
  runtimeReady = false;
  await runAccountWorkflowStep({ ...workflow(), steps: [...workflow().steps] }, 'review_autofill', {
    tabId: 7,
  });
  expect(injections).toEqual([
    { target: { tabId: 7, frameIds: [0] }, files: ['content-runtime.js'] },
  ]);
  expect(origins).toEqual([['https://shop.example/*']]);
  expect(sent).toEqual([{ type: 'reviewSignup', domain: 'shop.example', email: undefined }]);
});
test('corrupt workspace data degrades safely and duplicated IDs do not reach keyed lists', () => {
  expect(normalizeWorkspace(null)).toEqual({ version: 1, changes: [], workflows: [], notes: {} });
  const valid = { ...workflow(), steps: [...workflow().steps] };
  const value = normalizeWorkspace({
    workflows: [null, valid, valid, { ...valid, id: 'bad', steps: ['review_autofill'] }],
    notes: { 'shop.example': 'plaintext' },
  });
  expect(value.workflows).toHaveLength(1);
  expect(value.notes).toEqual({});
});
test('workflow storage normalizes step order, preserves other workflows and enforces capacity', async () => {
  const first = await saveAccountWorkflow({
    ...workflow(),
    steps: ['review_autofill', 'open_site'],
  });
  await saveAccountWorkflow({ ...workflow(), name: 'Changed', steps: ['open_site'] }, first);
  expect((await loadAccountWorkspace()).workflows[0].name).toBe('Changed');
  expect((await loadAccountWorkspace()).workflows[0].steps).toEqual(['open_site']);
  store[ACCOUNT_WORKSPACE_KEY] = {
    workflows: Array.from({ length: ACCOUNT_WORKSPACE_LIMITS.workflows }, (_, i) => ({
      ...workflow(),
      id: `flow-${i}`,
      steps: ['open_site'],
    })),
  };
  await expect(saveAccountWorkflow({ ...workflow(), steps: ['open_site'] })).rejects.toThrow(
    'account-limit'
  );
  await deleteAccountWorkflow('flow-0');
  expect((await loadAccountWorkspace()).workflows).toHaveLength(24);
});
test('preparation does not alter the saved account or its encrypted password', async () => {
  const original = structuredClone(store.loginInfo);
  await prepareEmailChange('login-1', 'replacement');
  expect(store.loginInfo).toEqual(original);
  expect((await loadAccountWorkspace()).changes[0].status).toBe('prepared');
  await expect(prepareEmailChange('login-1', 'replacement')).rejects.toThrow(
    'account-change-pending'
  );
});

test('workspace status automation commits with a confirmed change for the exact target inbox', async () => {
  store.addresses = [{ ...address(), provider: 'guerrilla', createdAt: 1 }];
  store.addressTagRules = [
    {
      tag: 'Confirmed replacement',
      color: '#123456',
      terms: 'confirmed',
      trigger: 'workspace.changed',
      field: 'workspaceStatus',
    },
  ];
  await prepareEmailChange('login-1', 'replacement');
  expect((store.addresses as Address[])[0].tags).toBeUndefined();
  const [{ id }] = (await loadAccountWorkspace()).changes;
  await finishEmailChange(id, true);
  const paired = writes.find((patch) => patch[ACCOUNT_WORKSPACE_KEY] && patch.addresses);
  expect(paired?.[ACCOUNT_WORKSPACE_KEY]).toMatchObject({ changes: [{ status: 'confirmed' }] });
  expect(paired?.addresses).toMatchObject([{ tags: [{ name: 'Confirmed replacement' }] }]);
  expect(paired?.automationRuns).toMatchObject([
    { triggers: ['workspace.changed'], completedActions: 1 },
  ]);
});

test('workflow confirmation requires the reviewed change revision and exact workflow domain', async () => {
  await prepareEmailChange('login-1', 'replacement');
  const { id, domain, updatedAt } = (await loadAccountWorkspace()).changes[0];
  const flow = { ...workflow(), domain, steps: ['confirm_change' as const] };
  await expect(runAccountWorkflowStep(flow, 'confirm_change', {})).rejects.toThrow(
    'account-change-stale'
  );
  await expect(
    runAccountWorkflowStep(flow, 'confirm_change', {}, { id, updatedAt: updatedAt + 1 })
  ).rejects.toThrow('account-change-stale');
  await expect(
    runAccountWorkflowStep(
      { ...flow, domain: 'other.example' },
      'confirm_change',
      {},
      { id, updatedAt }
    )
  ).rejects.toThrow('account-change-stale');
  await runAccountWorkflowStep(flow, 'confirm_change', {}, { id, updatedAt });
  expect((await loadAccountWorkspace()).changes[0].status).toBe('confirmed');
  expect(store.loginInfo).toMatchObject([{ email: 'new@inbox.example' }]);
});
test('confirmation writes the login and task together, retaining historical email and untouched credentials', async () => {
  await prepareEmailChange('login-1', 'replacement');
  const id = (await loadAccountWorkspace()).changes[0].id;
  await finishEmailChange(id, true);
  expect(store.loginInfo).toEqual([
    {
      ...login(),
      email: 'new@inbox.example',
      addressId: 'replacement',
      previousEmails: ['old@inbox.example'],
      emailVerificationStatus: 'confirmed',
      emailVerifiedAt: expect.any(Number),
    },
  ]);
  expect(Object.keys(writes[writes.length - 1]).sort()).toEqual(
    [ACCOUNT_WORKSPACE_KEY, 'loginInfo'].sort()
  );
  expect((await loadAccountWorkspace()).changes[0].status).toBe('confirmed');
});
test('confirmation refuses a changed login, a changed target and an expired inbox', async () => {
  for (const mutate of [
    () => {
      (store.loginInfo as CredentialsHistoryItem[])[0].email = 'different@inbox.example';
    },
    () => {
      (store.addresses as Address[])[0].address = 'other@inbox.example';
    },
    () => {
      (store.addresses as Address[])[0].expiresAt = Date.now() - 1;
    },
  ]) {
    store.loginInfo = [login()];
    store.addresses = [address()];
    store[ACCOUNT_WORKSPACE_KEY] = {};
    await prepareEmailChange('login-1', 'replacement');
    const id = (await loadAccountWorkspace()).changes[0].id;
    mutate();
    await expect(finishEmailChange(id, true)).rejects.toThrow('account-change-stale');
    expect((await loadAccountWorkspace()).changes[0].status).toBe('prepared');
  }
});
test('cancellation leaves account data intact and cannot be confirmed afterward', async () => {
  await prepareEmailChange('login-1', 'replacement');
  const id = (await loadAccountWorkspace()).changes[0].id;
  await finishEmailChange(id, false);
  expect(store.loginInfo).toEqual([login()]);
  await expect(finishEmailChange(id, true)).rejects.toThrow('account-change-stale');
});
test('failed atomic storage writes do not leave a confirmed task or change the login', async () => {
  await prepareEmailChange('login-1', 'replacement');
  const id = (await loadAccountWorkspace()).changes[0].id;
  rejectWrite = true;
  await expect(finishEmailChange(id, true)).rejects.toThrow();
  expect(store.loginInfo).toEqual([login()]);
  expect((await loadAccountWorkspace()).changes[0].status).toBe('prepared');
});
test('private notes use marked ciphertext and reject stale edits', async () => {
  await saveAccountNote('shop.example', 'Keep this receipt', '');
  const first = (await loadAccountWorkspace()).notes['shop.example'];
  expect(first).toStartWith('_enc_:');
  expect(first).not.toContain('Keep this receipt');
  expect(await decryptAccountNote(first)).toBe('Keep this receipt');
  await expect(saveAccountNote('shop.example', 'Stale overwrite', '')).rejects.toThrow(
    'account-note-conflict'
  );
  await saveAccountNote('shop.example', '', first);
  expect((await loadAccountWorkspace()).notes).toEqual({});
});
test('locked vault prevents notes, email updates and workflow execution', async () => {
  locked = true;
  await expect(saveAccountNote('shop.example', 'secret')).rejects.toThrow('account-vault-locked');
  await expect(prepareEmailChange('login-1', 'replacement')).rejects.toThrow(
    'account-vault-locked'
  );
  await expect(
    runAccountWorkflowStep({ ...workflow(), steps: [...workflow().steps] }, 'open_site', {})
  ).rejects.toThrow('account-vault-locked');
  expect(sent).toEqual([]);
});
test('dependencies include historical logins, identity preferences, rules and pending changes without sibling leakage', () => {
  const result = addressDependencies(address('old', 'old@inbox.example'), {
    logins: [
      {
        ...login(),
        email: 'new@inbox.example',
        previousEmails: ['old@inbox.example'],
        signupStatus: 'submitted',
      },
    ],
    identities: [{ id: 'identity-1', preferredEmail: 'old@inbox.example' } as Identity],
    profiles: {},
    mailboxRules: [
      { id: 'global' },
      { id: 'scoped', recipientAllowlist: ['else@inbox.example'] },
    ] as never,
    siteRules: [
      { id: 'site', domainPattern: 'shop.example' },
      { id: 'sibling', domainPattern: 'other.example' },
    ] as never,
    changes: [],
  });
  expect(result.logins).toHaveLength(1);
  expect(result.pending).toHaveLength(1);
  expect(result.identities).toHaveLength(1);
  expect(result.mailboxRules.map((rule) => rule.id)).toEqual(['global']);
  expect(result.siteRules.map((rule) => rule.id)).toEqual(['site']);
});
test('workflow runs exactly one explicit step and reuses a previously created live inbox', async () => {
  const flow = { ...workflow(), steps: [...workflow().steps] };
  let state = await runAccountWorkflowStep(flow, 'open_site', {});
  expect(state.tabId).toBe(7);
  expect(sent).toEqual([]);
  await runAccountWorkflowStep(flow, 'select_identity', state);
  expect(store.selectedIdentityId).toBe('identity-1');
  state = await runAccountWorkflowStep(flow, 'prepare_inbox', state);
  expect(createCount).toBe(1);
  store.addresses = [address('new-inbox', 'new@inbox.example')];
  state = await runAccountWorkflowStep(flow, 'prepare_inbox', state);
  expect(createCount).toBe(1);
  await runAccountWorkflowStep(flow, 'review_autofill', state);
  expect(sent[sent.length - 1]).toEqual({
    type: 'reviewSignup',
    domain: 'shop.example',
    email: 'new@inbox.example',
  });
});
test('workflow refuses redirected tabs, missing identities, expired inboxes and unavailable review', async () => {
  const flow = { ...workflow(), steps: [...workflow().steps] };
  tabUrl = 'https://attacker.example';
  await expect(runAccountWorkflowStep(flow, 'review_autofill', { tabId: 7 })).rejects.toThrow(
    'account-tab-changed'
  );
  expect(sent).toEqual([]);
  store.identities = [];
  await expect(runAccountWorkflowStep(flow, 'select_identity', {})).rejects.toThrow(
    'account-identity-unavailable'
  );
  store.addresses = [{ ...address(), expiresAt: Date.now() - 1 }];
  await expect(
    runAccountWorkflowStep(flow, 'prepare_inbox', { addressId: 'replacement' })
  ).rejects.toThrow('account-inbox-unavailable');
  tabUrl = 'https://shop.example';
  reviewSuccess = false;
  await expect(runAccountWorkflowStep(flow, 'review_autofill', { tabId: 7 })).rejects.toThrow(
    'account-review-unavailable'
  );
});

async function savedWorkflow(steps: Parameters<typeof saveAccountWorkflow>[0]['steps']) {
  const id = await saveAccountWorkflow({ ...workflow(), steps });
  const current = (await loadAccountWorkspace()).workflows.find((row) => row.id === id);
  if (!current) throw new Error('Missing workflow fixture');
  return current;
}

test('a workflow resumes across surfaces and serializes duplicate clicks on the same step', async () => {
  const flow = await savedWorkflow(['select_identity', 'prepare_inbox', 'confirm_change']);
  const initial = await openAccountWorkflowRun(flow);
  const outcomes = await Promise.allSettled([
    advanceAccountWorkflowRun(flow, initial),
    advanceAccountWorkflowRun(flow, initial),
  ]);
  expect(outcomes.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected']);
  expect(writes.filter((patch) => patch.selectedIdentityId)).toHaveLength(1);
  const resumed = await openAccountWorkflowRun(flow);
  expect(resumed).toMatchObject({ id: initial.id, index: 1 });
  await advanceAccountWorkflowRun(flow, resumed);
  const waiting = await openAccountWorkflowRun(flow);
  expect(waiting).toMatchObject({ index: 2, state: { addressId: 'new-inbox' } });
  await expect(advanceAccountWorkflowRun(flow, waiting)).rejects.toThrow(
    'account-workflow-run-stale'
  );
  expect(createCount).toBe(1);
});

test.each(['site.visited', 'autofill.completed'] as const)(
  '%s queues one review for the exact workflow host and revision',
  async (trigger) => {
    store.featureMode = { mode: 'extended' };
    const { queueSiteWorkflow, upsertSiteRule } = await import(
      '@/features/intelligence/site-rules.js'
    );
    const {
      getAutomationWorkflowReviews,
      openAutomationWorkflowReview,
      dismissAutomationWorkflowReview,
    } = await import('@/features/automation/read-journal.js');
    const flow = await savedWorkflow(['open_site']);
    const rule = await upsertSiteRule({
      domainPattern: flow.domain,
      workflowId: flow.id,
      workflowTrigger: trigger,
    });
    const otherTrigger = trigger === 'site.visited' ? 'autofill.completed' : 'site.visited';
    expect(await queueSiteWorkflow(flow.domain, otherTrigger)).toBe(false);
    expect(await queueSiteWorkflow(`child.${flow.domain}`, trigger)).toBe(false);
    expect(await queueSiteWorkflow(`${flow.domain}.other.example`, trigger)).toBe(false);
    const results = await Promise.all([
      queueSiteWorkflow(flow.domain, trigger),
      queueSiteWorkflow(flow.domain, trigger),
    ]);
    expect(results.sort()).toEqual([false, true]);
    const [request] = await getAutomationWorkflowReviews();
    expect(request).toMatchObject({
      workflowId: flow.id,
      ruleId: rule.id,
      site: { host: flow.domain, workflowRevision: flow.updatedAt },
    });
    expect(writes.filter((patch) => patch.automationWorkflowReviews)).toHaveLength(1);
    expect(writes[writes.length - 1]?.automationActionBudget).toBeDefined();
    expect(await openAutomationWorkflowReview(request.id)).toBe(true);
    expect(await openAccountWorkflowRun(flow, request.id)).toMatchObject({ index: 0 });
    expect(openedTabs).toBe(0);
    const workspace = await loadAccountWorkspace();
    const updated = { ...flow, updatedAt: flow.updatedAt + 1 };
    store[ACCOUNT_WORKSPACE_KEY] = { ...workspace, workflows: [updated] };
    await expect(openAccountWorkflowRun(updated, request.id)).rejects.toThrow(
      'account-workflow-review-stale'
    );
    expect(await queueSiteWorkflow(flow.domain, trigger)).toBe(true);
    const current = (await getAutomationWorkflowReviews()).find(({ id }) => id !== request.id);
    if (!current) throw new Error('Missing revised workflow review');
    await dismissAutomationWorkflowReview(current.id);
    expect(await queueSiteWorkflow(flow.domain, trigger)).toBe(false);
    expect(await openAutomationWorkflowReview(current.id)).toBe(false);
  }
);

test('an address event queues a revision-bound playbook with the exact existing inbox', async () => {
  store.featureMode = { mode: 'extended' };
  const flow = await savedWorkflow(['prepare_inbox']);
  const target = { ...address(), createdAt: Date.now(), provider: 'guerrilla' } as Address;
  store.addresses = [target];
  const rule = {
    tag: 'Replacement',
    terms: 'inbox.example',
    color: '#123456',
    enabled: true,
    operation: 'keep',
    trigger: 'workspace.changed',
    workflowId: flow.id,
    updatedAt: Date.now(),
  } as const;
  store.addressTagRules = [rule];
  const { applyAddressAutomationEvent } = await import('@/features/address/address-automation.js');
  const { getAutomationWorkflowReviews, openAutomationWorkflowReview } = await import(
    '@/features/automation/workflow-reviews.js'
  );
  await applyAddressAutomationEvent('workspace.changed', new Set([target.id]), 'other.example');
  expect(await getAutomationWorkflowReviews()).toEqual([]);
  await applyAddressAutomationEvent('workspace.changed', new Set([target.id]), flow.domain);
  await applyAddressAutomationEvent('workspace.changed', new Set([target.id]), flow.domain);
  const requests = await getAutomationWorkflowReviews();
  expect(requests).toHaveLength(1);
  const [request] = requests;
  expect(await openAutomationWorkflowReview(request.id)).toBe(true);
  const run = await openAccountWorkflowRun(flow, request.id);
  expect(run.state).toMatchObject({ addressId: target.id, email: target.address });
  store.addresses = [{ ...target, createdAt: target.createdAt + 1 }];
  await expect(openAccountWorkflowRun(flow, request.id)).rejects.toThrow(
    'account-workflow-review-stale'
  );
  expect(createCount).toBe(0);
});

test('an inbox creation with a lost checkpoint cannot be replayed by reopening the workflow', async () => {
  const flow = await savedWorkflow(['prepare_inbox']);
  rejectWorkflowProgress = true;
  await expect(
    advanceAccountWorkflowRun(flow, await openAccountWorkflowRun(flow))
  ).rejects.toThrow();
  rejectWorkflowProgress = false;
  const interrupted = await openAccountWorkflowRun(flow);
  expect(interrupted).toMatchObject({ index: 0, attempt: { step: 'prepare_inbox' } });
  await expect(advanceAccountWorkflowRun(flow, interrupted)).rejects.toThrow(
    'account-workflow-run-interrupted'
  );
  expect(createCount).toBe(1);
  const restarted = await restartAccountWorkflowRun(interrupted);
  expect(restarted.id).not.toBe(interrupted.id);
  expect(restarted.attempt).toBeUndefined();
  expect(createCount).toBe(1);
});

test('playbook resume recognizes the exact inbox when provider creation committed before the reply was lost', async () => {
  const flow = await savedWorkflow(['prepare_inbox']);
  rejectWorkflowProgress = true;
  await expect(
    advanceAccountWorkflowRun(flow, await openAccountWorkflowRun(flow))
  ).rejects.toThrow();
  rejectWorkflowProgress = false;
  const [interrupted] = await readAccountWorkflowRuns();
  const expected = {
    ...address('new-inbox'),
    provider: 'guerrilla',
    createdAt: Date.now(),
  } as Address;
  store.addresses = [address('unrelated'), expected];
  const { claimAutomatedAddressCreation, commitAutomatedAddressCreation } = await import(
    '@/features/automation/address-creation-receipts.js'
  );
  const operationKey = JSON.stringify(['playbook', interrupted.attempt?.id]);
  expect(sent).toMatchObject([{ automationAttemptId: interrupted.attempt?.id }]);
  expect(await claimAutomatedAddressCreation(operationKey)).toBe(true);
  await commitAutomatedAddressCreation(operationKey, expected, async (patch) => {
    Object.assign(store, patch);
  });
  expect(await openAccountWorkflowRun(flow)).toMatchObject({
    index: 1,
    state: { addressId: expected.id, email: expected.address },
  });
  expect(createCount).toBe(1);
});

test('after a browser restart, reopening the site retains the prepared inbox', async () => {
  const flow = await savedWorkflow(['open_site', 'prepare_inbox', 'review_autofill']);
  const run = await openAccountWorkflowRun(flow);
  const opened = await advanceAccountWorkflowRun(flow, run);
  await advanceAccountWorkflowRun(flow, opened);
  store.addresses = [address('new-inbox')];
  for (const key of Object.keys(session)) delete session[key];
  const resumed = await openAccountWorkflowRun(flow);
  expect(resumed).toMatchObject({ index: 0, state: { addressId: 'new-inbox' } });
  expect(resumed.state.tabId).toBeUndefined();
  const next = await advanceAccountWorkflowRun(flow, resumed);
  await advanceAccountWorkflowRun(flow, next);
  expect(createCount).toBe(1);
  expect(openedTabs).toBe(2);
});

test('a successful review can checkpoint after the popup disappears, only from its bound website', async () => {
  const flow = await savedWorkflow(['open_site', 'review_autofill']);
  const opened = await advanceAccountWorkflowRun(flow, await openAccountWorkflowRun(flow));
  reviewSuccess = false;
  await expect(advanceAccountWorkflowRun(flow, opened)).rejects.toThrow(
    'account-review-unavailable'
  );
  const [waiting] = await readAccountWorkflowRuns();
  const token = { runId: waiting.id, attemptId: waiting.attempt?.id ?? '' };
  await expect(completeAccountWorkflowReview(token, { tabId: 8, url: tabUrl })).resolves.toBe(
    false
  );
  await expect(
    completeAccountWorkflowReview(token, { tabId: 7, url: 'https://other.example/' })
  ).resolves.toBe(false);
  await expect(completeAccountWorkflowReview(token, { tabId: 7, url: tabUrl })).resolves.toBe(true);
  await expect(completeAccountWorkflowReview(token, { tabId: 7, url: tabUrl })).resolves.toBe(
    false
  );
  expect(store[ACCOUNT_WORKFLOW_RUNS_KEY]).toMatchObject([{ id: waiting.id, index: 2 }]);
});

test('saved login confirmation is reconciled after the last progress write fails', async () => {
  const flow = await savedWorkflow(['confirm_change']);
  await prepareEmailChange('login-1', 'replacement');
  const [change] = (await loadAccountWorkspace()).changes;
  const run = await openAccountWorkflowRun(flow, undefined);
  rejectWorkflowProgress = true;
  await expect(advanceAccountWorkflowRun(flow, run, change)).rejects.toThrow();
  rejectWorkflowProgress = false;
  expect((await loadAccountWorkspace()).changes[0].status).toBe('confirmed');
  expect(await openAccountWorkflowRun(flow)).toMatchObject({ id: run.id, index: 1 });
});

test('changed workflow definitions cannot reuse an old checkpoint even with the same revision', async () => {
  const flow = await savedWorkflow(['select_identity']);
  const run = await openAccountWorkflowRun(flow);
  const workspace = await loadAccountWorkspace();
  store[ACCOUNT_WORKSPACE_KEY] = { ...workspace, workflows: [{ ...flow, identityId: 'changed' }] };
  await expect(advanceAccountWorkflowRun(flow, run)).rejects.toThrow('account-workflow-run-stale');
  expect(store.selectedIdentityId).toBeUndefined();
});

test('rule reviews keep their own workflow run and recheck the originating rule revision', async () => {
  const flow = await savedWorkflow(['select_identity']);
  const updatedAt = Date.now();
  store.mailboxRules = [
    {
      id: 'queue-workflow',
      name: 'Queue workflow',
      contains: 'invoice',
      field: 'subject',
      enabled: true,
      trigger: 'mail.read',
      workflowId: flow.id,
      createdAt: updatedAt,
      updatedAt,
    },
  ];
  store.automationWorkflowReviews = [
    {
      id: 'review-1',
      workflowId: flow.id,
      ruleId: 'queue-workflow',
      ruleUpdatedAt: updatedAt,
      addressId: 'replacement',
      emailId: 'invoice',
      time: updatedAt,
      openedAt: updatedAt,
    },
  ];
  const manual = await openAccountWorkflowRun(flow);
  const review = await openAccountWorkflowRun(flow, 'review-1');
  expect(review.id).not.toBe(manual.id);
  store.mailboxRules = (store.mailboxRules as object[]).map((rule) => ({
    ...rule,
    updatedAt: updatedAt + 1,
  }));
  await expect(advanceAccountWorkflowRun(flow, review)).rejects.toThrow(
    'account-workflow-review-stale'
  );
  await expect(advanceAccountWorkflowRun(flow, manual)).resolves.toMatchObject({ index: 1 });
});
