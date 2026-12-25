import {
  buildRequest,
  checkForErrors,
  extractPath,
  mapMessageItem,
  parseResponse,
  parseTimestamp,
} from '@/utils/dsl/email-fetcher.js';
import { getAllProviderConfigs, type ProviderConfig } from '@/utils/email/email-service.js';
import {
  extractHtmlPartFromRawSource,
  extractPlainTextPartFromRawSource,
} from '@/utils/email/mime-html.js';

type Row = Record<string, unknown>;
interface ProviderTarget {
  config: ProviderConfig;
  instance?: { id: string; apiUrl: string };
}
interface InboxCredentials {
  provider: string;
  instanceId?: string;
  addressId?: string;
  token: string;
}

function bundledTargets(provider?: string, instanceId?: string): ProviderTarget[] {
  return getAllProviderConfigs()
    .filter(
      (config) =>
        config.operations.createInbox &&
        config.emailFetching &&
        (!provider || config.id === provider)
    )
    .flatMap((config) => {
      if (config.multiInstance?.enabled) {
        return (config.multiInstance.instances ?? [])
          .filter((instance) => !instanceId || instance.id === instanceId)
          .map((instance) => ({ config, instance }));
      }
      return instanceId ? [] : [{ config }];
    });
}

export function createInboxClient(
  send: (url: URL, init?: RequestInit) => Promise<Response> = fetch
) {
  async function request(
    { config, instance }: ProviderTarget,
    operationName: string,
    variables: Row,
    token?: string
  ) {
    const operation = config.operations[operationName];
    if (!operation) throw new Error('missing-demo-mail-operation');
    const { url, options } = buildRequest(config, operation, {
      auth: token ? { token } : undefined,
      instanceUrl: instance?.apiUrl,
      forceNewSession: !token,
      variables,
    });
    const endpoint = new URL(url);
    const base = new URL(instance?.apiUrl ?? config.apiUrl);
    if (endpoint.origin !== base.origin || endpoint.protocol !== 'https:') {
      throw new Error('invalid-demo-mail-endpoint');
    }
    const headers = new Headers(options.headers);
    if (token && config.auth.type === 'cookie' && config.auth.cookieName) {
      headers.set('cookie', `${config.auth.cookieName}=${encodeURIComponent(token)}`);
    }
    const response = await send(endpoint, {
      ...options,
      headers,
      redirect: 'error',
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) throw new Error('inbox-provider-unavailable');
    const data: unknown = await response.json();
    checkForErrors(data, operation.errorHandling);
    if (operation.response.successPath && !extractPath(data, operation.response.successPath)) {
      throw new Error('inbox-provider-error');
    }
    return parseResponse(data, operation.response);
  }

  function message(
    item: unknown,
    mapping: NonNullable<ProviderConfig['emailFetching']>['responseMapping'],
    id?: string
  ) {
    const mapped = mapMessageItem(item, mapping, undefined);
    const timestamp = parseTimestamp(
      mapped.timestamp_field,
      mapped.date_field,
      mapped.fallback_timestamp_field,
      item && typeof item === 'object' ? (item as Row) : {}
    );
    return {
      id: id ?? String(mapped.id ?? ''),
      from: String(mapped.from ?? '').slice(0, 512),
      from_name: String(mapped.from_name ?? '').slice(0, 512),
      subject: String(mapped.subject ?? '').slice(0, 1024),
      body_html: String(mapped.body_html ?? '').slice(0, 64_000),
      body_plain: String(mapped.body_plain ?? '').slice(0, 4096),
      received_at: (timestamp ?? Date.now() / 1000) * 1000,
    };
  }

  return {
    async create(provider?: string, instanceId?: string) {
      for (const target of bundledTargets(provider, instanceId)) {
        const { config, instance } = target;
        try {
          const { address, token, id } = await request(target, 'createInbox', {});
          if (
            typeof address !== 'string' ||
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address) ||
            address.length > 254 ||
            (config.auth.type !== 'none' &&
              (typeof token !== 'string' || !token || token.length > 4096))
          ) {
            throw new Error('invalid-provider-inbox');
          }
          const credentials: InboxCredentials = {
            provider: config.id,
            instanceId: instance?.id,
            addressId: id == null ? undefined : String(id),
            token: typeof token === 'string' ? token : '',
          };
          return {
            address,
            token: JSON.stringify(credentials),
            provider: config.id,
            instanceId: instance?.id,
          };
        } catch {
          // Continue through the configured choices when an endpoint is down.
        }
      }
      throw new Error('inbox-provider-unavailable');
    },

    async read(storedToken: string, since = 0) {
      const credentials: InboxCredentials = storedToken.startsWith('{')
        ? JSON.parse(storedToken)
        : { provider: bundledTargets()[0]?.config.id ?? '', token: storedToken };
      const target = bundledTargets(credentials.provider, credentials.instanceId)[0];
      const fetching = target?.config.emailFetching;
      if (!target || !fetching) throw new Error('missing-demo-mail-provider');
      const variables = { addressId: credentials.addressId, seq: since };
      const get = (operation: string, extra: Row = {}) =>
        request(target, operation, { ...variables, ...extra }, credentials.token);

      if (fetching.type === 'single_step' && fetching.operation) {
        const data = await get(fetching.operation);
        const items = fetching.dataPath
          ? extractPath(data, fetching.dataPath)
          : Array.isArray(data)
            ? data
            : data.result;
        if (items == null) return [];
        if (!Array.isArray(items)) throw new Error('invalid-provider-message-list');
        return items
          .slice(0, 40)
          .map((item) => message(item, fetching.responseMapping))
          .filter((item) => item.id);
      }

      const { listOperation, listPath, listItemIdField, detailOperation, detailItemIdParam } =
        fetching;
      if (
        !listOperation ||
        !listPath ||
        !listItemIdField ||
        !detailOperation ||
        !detailItemIdParam
      ) {
        throw new Error('invalid-provider-fetch-configuration');
      }
      const list = extractPath(await get(listOperation), listPath);
      if (!Array.isArray(list)) throw new Error('invalid-provider-message-list');
      const sequence = fetching.sequenceTracking?.enabled;
      const ids = list
        .map((item) => String(extractPath(item, listItemIdField) ?? ''))
        .filter((id) => id && (!sequence || Number(id) > since));
      if (sequence) ids.sort((a, b) => Number(a) - Number(b));

      return Promise.all(
        ids.slice(0, 10).map(async (id) => {
          const detail = await get(detailOperation, { [detailItemIdParam]: id });
          const mail = message(detail, fetching.detailResponseMapping, id);
          const raw = fetching.rawSource;
          if (raw && !mail.body_plain.trim() && /^(?:\s|<\/?pre>)*$/i.test(mail.body_html)) {
            try {
              const data = await get(raw.operation, { [raw.itemIdParam]: id });
              const source = extractPath(data, raw.sourcePath);
              if (typeof source === 'string' && source.length <= 1_000_000) {
                mail.body_html =
                  extractHtmlPartFromRawSource(source)?.slice(0, 64_000) ?? mail.body_html;
                mail.body_plain =
                  extractPlainTextPartFromRawSource(source)?.slice(0, 4096) ?? mail.body_plain;
              }
            } catch {
              // Keep the provider's message even when optional MIME retrieval fails.
            }
          }
          return mail;
        })
      );
    },
  };
}
