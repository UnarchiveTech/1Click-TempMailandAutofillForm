import { expect, test } from './fixtures';

// Listens for requests on the context, which would outlive the test.
test.use({ freshBrowser: true });

test('consumer mailboxes use sender names and branded senders retain website names', async ({
  extensionPage: page,
}, info) => {
  await page.setViewportSize({ width: 360, height: 600 });
  await page.evaluate(async () => {
    await chrome.storage.local.set({
      threadGrouping: false,
      stripsEdgeCollapsed: true,
      'storedEmailsByAddress_demo-inbox-1': [
        {
          id: 'gmail-person',
          from: 'mary@gmail.com',
          from_name: 'Mary Smith',
          subject: 'Lunch tomorrow',
        },
        {
          id: 'outlook-person',
          from: 'alex@outlook.com',
          from_name: 'Alex',
          subject: 'Project update',
        },
        { id: 'hotmail-person', from: 'sam@hotmail.com', subject: 'Meeting notes' },
        {
          id: 'brand',
          from: 'offers@flipkart.com',
          from_name: 'Flipkart',
          subject: 'New arrivals',
        },
      ].map((mail, index) => ({
        ...mail,
        body: 'A message.',
        received_at: Date.now() - index * 1000,
        original_inbox: 'demo.user@example.com',
      })),
    });
  });
  await page.reload();
  for (const [id, sender, subject] of [
    ['gmail-person', 'Mary Smith', 'Lunch tomorrow'],
    ['outlook-person', 'Alex', 'Project update'],
    ['hotmail-person', 'sam@hotmail.com', 'Meeting notes'],
    ['brand', 'Flipkart', 'New arrivals'],
  ]) {
    const row = page.locator(`#email-button-${id}`);
    await expect(row.locator('[data-mail-brand]')).toHaveText(sender);
    await expect(row.locator('[data-mail-subject]')).toHaveText(subject);
  }
  await page.screenshot({
    path: info.outputPath('personal-senders-360x600.png'),
    animations: 'disabled',
  });
});

test('live native favicon fallback resolves the Fox News sender subdomain', async ({
  extensionPage: page,
  context,
}, info) => {
  test.skip(
    info.project.metadata.preview === true || process.env.LIVE_FAVICON !== '1',
    'Explicit native network probe; deterministic fallback coverage is in favicon-image.test.ts.'
  );
  test.setTimeout(90000);
  context.on('requestfailed', (request) => {
    const host = new URL(request.url()).hostname;
    if (host.endsWith('foxnews.com') || host === 'dns.google' || host === 't0.gstatic.com')
      console.log('FAVICON_NETWORK_FAILURE', host, request.failure()?.errorText);
  });
  await page.setViewportSize({ width: 360, height: 600 });
  await page.evaluate(async () => {
    await chrome.storage.local.set({
      threadGrouping: false,
      stripsEdgeCollapsed: true,
      showFavicons: true,
      favicon_success_cache: {},
      favicon_error_cache: {},
      'storedEmailsByAddress_demo-inbox-1': [
        {
          id: 'fox-icon',
          from: 'email@inbox2.foxnews.com',
          from_name: 'Fox News',
          subject: 'News update',
          body: 'Fox News update.',
          received_at: Date.now(),
          original_inbox: 'demo.user@example.com',
        },
      ],
    });
  });
  await page.reload();
  const row = page.locator('#email-button-fox-icon');
  await expect(row).toBeVisible();
  await expect(row.locator('img').first()).toHaveAttribute('src', /^data:image\//, {
    timeout: 75000,
  });
  const icon = row.locator('img').first();
  await expect
    .poll(() => icon.evaluate((node) => (node as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);
  const cache = await page.evaluate(
    async () => (await chrome.storage.local.get('favicon_success_cache')).favicon_success_cache
  );
  expect(cache['inbox2.foxnews.com']).toBeDefined();
  await page.screenshot({
    path: info.outputPath('fox-news-favicon-360x600.png'),
    animations: 'disabled',
  });
});
