import { describe, expect, test } from 'bun:test';
import { EmailService, loadProviderConfig } from '@/utils/email/provider-client';
import { buildRequest, checkForErrors, mapMessageItem } from '@/utils/email/provider-fetch';
import { validateProviderConfig } from '@/utils/provider/provider-validation';

const config = loadProviderConfig('maildrop');
const service = () => new EmailService(config, {} as ConstructorParameters<typeof EmailService>[1]);

describe('maildrop: addresses made on the device', () => {
  test('a new inbox gets a random lower-case name and needs no request', async () => {
    const first = await service().executeOperation('createInbox');
    const second = await service().executeOperation('createInbox');
    expect(first.address).toMatch(/^[a-z0-9]+@maildrop\.cc$/);
    expect(first.id).toBe(first.address);
    expect(`${first.token}@maildrop.cc`).toBe(first.address as string);
    expect(second.address).not.toBe(first.address);
  });

  test('a chosen name is used as typed, in lower case', async () => {
    const made = await service().executeOperation('setEmailUser', {
      variables: { emailUser: 'My.Name' },
    });
    expect(made).toEqual({
      address: 'my.name@maildrop.cc',
      id: 'my.name@maildrop.cc',
      token: 'my.name',
    });
  });
});

describe('maildrop: GraphQL requests', () => {
  test('values travel as variables, never inside the query text', () => {
    const operation = config.operations.getEmail;
    const { url, options } = buildRequest(config, operation, {
      auth: { token: 'box"){ x }' },
      variables: { messageId: 'abc' },
    });
    expect(url).toBe('https://api.maildrop.cc/graphql');
    expect(options.method).toBe('POST');
    expect(options.credentials).toBe('omit');
    expect((options.headers as Record<string, string>)['Content-Type']).toBe('application/json');
    expect(JSON.parse(options.body as string)).toEqual({
      query: operation.graphql?.query,
      variables: { mailbox: 'box"){ x }', id: 'abc' },
    });
  });

  test('a GraphQL error is a rejected request', () => {
    expect(() =>
      checkForErrors(
        { errors: [{ message: 'nope' }], data: null },
        config.operations.fetchEmails.errorHandling
      )
    ).toThrow();
  });

  test('a message response maps to the mail fields', () => {
    const message = {
      id: 'abc',
      headerfrom: 'Shop <no-reply@shop.example>',
      subject: 'Code 1234',
      date: '2026-12-31T10:00:00.000Z',
      html: '<p>1234</p>',
    };
    expect(
      mapMessageItem({ data: { message } }, config.emailFetching?.detailResponseMapping, undefined)
    ).toEqual({
      id: 'abc',
      from: message.headerfrom,
      subject: message.subject,
      body_html: message.html,
      date_field: message.date,
    });
  });
});

describe('maildrop: override validation', () => {
  const withCreate = (patch: Record<string, unknown>) => ({
    ...config,
    operations: {
      ...config.operations,
      createInbox: { ...config.operations.createInbox, ...patch },
    },
  });

  test.each([
    { graphql: { query: '' } },
    { graphql: { query: 'query { ping }' }, method: 'GET' },
    { generate: {} },
    { generate: { domain: 'evil.example/path' } },
  ])('rejects %p', (patch) => {
    expect(() => validateProviderConfig(withCreate(patch))).toThrow();
  });
});
