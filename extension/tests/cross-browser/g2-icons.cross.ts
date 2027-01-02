/**
 * Ported from icon-render: no rendered icon is blank, on every view and overlay of each entry
 * page. The original's header explains the probe.
 */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { TestExtensionHandle, TestExtensionPage } from 'extkitjs';
import en from '../../src/locales/en.json' with { type: 'json' };
import { click, front, gone, truthy } from './g2-kit';
import { BROWSER, launch, open } from './launch';

setDefaultTimeout(900_000);
let ext: TestExtensionHandle;
beforeAll(async () => {
  ext = await launch();
});
afterAll(async () => {
  await ext?.close();
});

const PROJECT_ROOT = fileURLToPath(new URL('../..', import.meta.url));
/** Narrow shell: the popup's own 360×600 frame plus its chrome. */
const POPUP_VIEWPORT = { width: 360, height: 640 } as const;
/** Narrow shell: fluid width, below `LAYOUT_WIDE_MIN` (800), so the island renders. */
const SIDEPANEL_VIEWPORT = { width: 420, height: 820 } as const;
/**
 * Wide shell: above `LAYOUT_SPLIT_MIN` (1280), so the rail AND the 3-column
 * list|detail split both render - the widest layout the app has.
 */
const APP_VIEWPORT = { width: 1440, height: 900 } as const;
const SETTLE_MS = 400;

/**
 * The three entrypoints, each with the viewport where its own chrome renders and
 * the overlay surfaces it actually offers. A shell that renders no floating
 * Footer (the wide app shell replaces it with the rail) declares no `more-menu`,
 * and each shell's expected surface count is derived from this table, so the walk
 * cannot quietly drop a surface it promised.
 */
const SHELLS = [
  {
    id: 'popup',
    file: 'popup.html',
    viewport: POPUP_VIEWPORT,
    overlays: ['more-menu', 'command-palette', 'tag-dialog'],
  },
  {
    id: 'sidepanel',
    file: 'sidepanel.html',
    viewport: SIDEPANEL_VIEWPORT,
    overlays: ['more-menu', 'command-palette', 'tag-dialog'],
  },
  {
    id: 'app',
    file: 'app.html',
    viewport: APP_VIEWPORT,
    overlays: ['command-palette', 'tag-dialog', 'rail-icon-only'],
  },
] as const;

type Shell = (typeof SHELLS)[number];
type ShellId = Shell['id'];
type OverlayId = 'more-menu' | 'command-palette' | 'tag-dialog' | 'rail-icon-only';

/** The two detail panes, walked per shell with a selection live. */
const DETAIL_SURFACES = [
  { surface: 'detail:mail', view: 'mailView' },
  { surface: 'detail:address', view: 'addressView' },
] as const;

/** Content so every view renders its real icon set instead of an empty state. */
const PROBE_SEED = {
  demoMode: true,
  onboardingComplete: true,
  // The app shell's rail state, pinned so the wide walk starts from the LABELED
  // sidebar (whose collapse control then reaches the icon-only strip) rather
  // than from whatever density a previous run persisted.
  uiDensity: 'expanded',
  sidebarCollapsed: false,
  addresses: [
    {
      id: 'probe-inbox-1',
      address: 'probe.user@example.com',
      provider: 'demo',
      status: 'active',
      accountStatus: 'active',
      autoExtend: true,
      createdAt: Date.now() - 86_400_000,
      expiresAt: Date.now() + 86_400_000,
      token: 'probe-token-1',
      tags: [{ name: 'Shopping', color: '#7c4dff' }],
    },
    {
      id: 'probe-inbox-2',
      address: 'probe.checkout@example.com',
      provider: 'demo',
      status: 'active',
      accountStatus: 'active',
      autoExtend: false,
      createdAt: Date.now() - 172_800_000,
      expiresAt: Date.now() + 3_600_000,
      token: 'probe-token-2',
      tags: [{ name: 'Trials', color: '#0b8043' }],
    },
  ],
  emailStorageAddressIndex: {
    'probe-inbox-1': 'probe.user@example.com',
    'probe-inbox-2': 'probe.checkout@example.com',
  },
  'storedEmailsByAddress_probe-inbox-1': [
    {
      id: 'probe-mail-1',
      from: 'security@github.com',
      from_name: 'GitHub',
      subject: 'Your verification code',
      body_plain: 'Your verification code is 482901.',
      body_html: '<p>Your verification code is 482901.</p>',
      received_at: Date.now() - 60_000,
      unread: true,
      otp: '482901',
      isOtp: true,
      original_inbox: 'probe.user@example.com',
    },
  ],
  'storedEmailsByAddress_probe-inbox-2': [
    {
      id: 'probe-mail-2',
      from: 'noreply@shop.example',
      from_name: 'Shop',
      subject: 'Welcome code',
      body_plain: 'Welcome! Your code is WELCOME10.',
      body_html: '<p>Welcome! Your code is <b>WELCOME10</b>.</p>',
      received_at: Date.now() - 120_000,
      unread: false,
      original_inbox: 'probe.checkout@example.com',
    },
  ],
  emailStorageMetadata: {
    'probe-inbox-1': {
      messageCount: 1,
      unreadCount: 1,
      latestReceivedAt: Date.now() - 60_000,
      latestOtpAt: Date.now() - 60_000,
      hasMagicLink: false,
      revision: 2,
    },
    'probe-inbox-2': {
      messageCount: 1,
      unreadCount: 0,
      latestReceivedAt: Date.now() - 120_000,
      latestOtpAt: 0,
      hasMagicLink: false,
      revision: 1,
    },
  },
  readEmails: {},
  activeAddressId: 'probe-inbox-1',
  selectedEmail: 'probe.user@example.com',
  identities: [
    {
      id: 'probe-identity-1',
      firstName: 'Alex',
      lastName: 'Rivera',
      email: 'probe.user@example.com',
      phone: '+1 555 0100',
      address: { line1: '1 Example St', city: 'Seattle', region: 'WA', postalCode: '98101' },
      country: 'US',
      city: 'Seattle',
      isDefault: true,
      createdAt: Date.now() - 172_800_000,
    },
  ],
  selectedIdentityId: 'probe-identity-1',
  loginInfo: [
    {
      id: 'probe-login-1',
      domain: 'github.com',
      timestamp: Date.now() - 86_400_000,
      email: 'probe.user@example.com',
      username: 'alex.rivera92',
      password: 'ProbePass!234',
      website: 'https://github.com/signup',
      filledFields: ['email', 'password'],
      verified: true,
      verifiedAt: Date.now() - 86_000_000,
    },
  ],
  activityEvents: [
    {
      id: 'probe-act-1',
      type: 'address_created',
      timestamp: Date.now() - 3_600_000,
      data: { address: 'probe.user@example.com' },
    },
    {
      id: 'probe-act-2',
      type: 'otp_detected',
      timestamp: Date.now() - 60_000,
      data: { address: 'probe.user@example.com', otp: '482901' },
    },
  ],
  analytics: {
    createdAt: Date.now() - 604_800_000,
    accountsCreated: 2,
    emailsReceived: 2,
    otpsDetected: 1,
    notificationsSent: 1,
    extensionOpens: 5,
    emailsRead: 1,
    pageVisits: { mailbox: 4, addresses: 2 },
    performance: {
      emailFetchTimes: [180, 240],
      providerLatency: { demo: [320] },
      uiRenderTimes: [18, 22],
    },
  },
  mailboxTagCatalog: [
    { tag: 'Shopping', color: '#7c4dff' },
    { tag: 'Trials', color: '#0b8043' },
  ],
  mailboxRules: [
    {
      id: 'probe-rule-1',
      name: 'Silence store promos',
      enabled: true,
      field: 'sender',
      contains: 'shop.example',
      silenceNotifications: true,
      createdAt: Date.now() - 86_400_000,
      updatedAt: Date.now() - 86_400_000,
    },
  ],
  emailLabelCatalog: [{ name: 'Receipts', color: '#0b8043' }],
  savedSearchFilters: [
    {
      id: 'probe-filter-1',
      name: 'OTP only',
      searchQuery: '',
      hasOTP: true,
      senderDomain: '',
      selectedSenders: [],
      dateFrom: '',
      dateTo: '',
      createdAt: Date.now() - 86_400_000,
    },
  ],
  siteRules: [
    {
      id: 'probe-site-1',
      name: 'GitHub uses Alex Rivera',
      enabled: true,
      domainPattern: 'github.com',
      identityId: 'probe-identity-1',
      createdAt: Date.now() - 86_400_000,
      updatedAt: Date.now() - 86_400_000,
    },
  ],
};

/** A locally reported icon that rendered but paints nothing. */
interface IconProblem {
  surface: string;
  name: string;
  problems: string[];
}

/** One surface's verdict. */
interface Scan {
  /** `<shell>:<surface>`, e.g. `app:view:mailbox`. */
  surface: string;
  /** The entrypoint the surface was measured in, for the per-shell report. */
  shell: ShellId;
  /** The names seen on this surface, for the run's coverage report. */
  names: string[];
  /** Icons the probe tagged - 0 means the flag never reached the bundle. */
  tagged: number;
  /** Tagged icons that are rendered and paint ink. */
  painted: number;
  /**
   * Tagged icons the user cannot see on this surface: inside a not-rendered
   * subtree (inactive panel, closed menu) or painted over (a modal's scrim).
   */
  skipped: number;
  /** Names that resolved to no glyph at all - the blank-icon failure. */
  missing: string[];
  /**
   * Names inside an `opacity:0` subtree on this pass - neither painted nor
   * skipped, because the page cannot tell a hover-revealed control from a
   * regression. Empty on a surface whose second pass revealed them all.
   */
  blind: string[];
  /** Of `blind`, the ones something else is painted over - see `unproven`. */
  blocked: string[];
  /** How many faded icons the hover pass brought into view on this surface. */
  revealed: number;
  /**
   * Of `blind`, the ones left unjudged because a modal's scrim covers them: the
   * glyph is hidden by the same hover affordance as everywhere else, but the
   * thing that would prove it (a hover) cannot reach it. Not a failure - see the
   * header - and not silent either: every one is named in the run's report.
   */
  unproven: number;
  problems: IconProblem[];
}

const REVEAL_SETTLE_MS = 250;

/**
 * Every view id the union declares, read from the runtime registry rather than
 * hand-listed, so a view added to `VIEW_LIST` is walked by the next run.
 */
function declaredViews(): string[] {
  const source = readFileSync(join(PROJECT_ROOT, 'src/features/types/view-types.ts'), 'utf8');
  const block = /const VIEW_LIST = \[([\s\S]*?)\] as const satisfies/.exec(source)?.[1] ?? '';
  const views = [...block.matchAll(/'([A-Za-z0-9_]+)'/g)].map((match) => match[1] as string);
  // A silent parse failure would walk nothing and pass.
  expect(views.length).toBeGreaterThan(15);
  return views;
}

/** Every view id the walk opens, read once so the surfaces and counts agree. */
const VIEWS = declaredViews();

/**
 * Exactly how many surfaces a shell's walk must produce: every declared view plus
 * both detail panes, the cold shell, and that shell's own overlays. Derived from
 * the tables the walk itself iterates, so it cannot drift out of step with them -
 * a shell or a surface that silently stopped being walked fails this count
 * instead of quietly shrinking the run.
 */
function expectedSurfaces(shell: Shell): number {
  return VIEWS.length + DETAIL_SURFACES.length + 1 + shell.overlays.length;
}

/**
 * Non-vacuity floors, each far below what a shell measures today. A single
 * aggregate floor would pass while one entrypoint rendered the other shell's
 * chrome, which is the failure this walk was widened to catch.
 */
const PAINTED_FLOOR = 40;
const GLYPH_FLOOR = 15;

/**
 * Measure every icon the probe tagged on the page that is currently loaded.
 *
 * The label is `<shell>:<surface>` - the shell is part of the label so a failure
 * names the entrypoint, and it is carried back as its own field so the run can
 * report (and floor) coverage per shell instead of in one aggregate.
 */
async function scanIcons(page: TestExtensionPage, shell: ShellId, surface: string): Promise<Scan> {
  const label = `${shell}:${surface}`;
  return page.evaluate<Scan>(
    ({ label: surfaceLabel, shellId }: { label: string; shellId: ShellId }) => {
      const GEOMETRY = 'path,circle,rect,line,polygon,polyline,ellipse';

      /** A paint that shows: `none`, `transparent` and alpha 0 do not. */
      const paints = (color: string): boolean => {
        if (!color || color === 'none' || color === 'transparent') return false;
        const args = /rgba?\(([^)]+)\)/.exec(color)?.[1];
        if (!args) return true;
        const parts = args.split(',').map((part) => Number.parseFloat(part));
        return parts.length < 4 || (parts[3] ?? 1) > 0;
      };

      /** Is the icon rendered at all? An icon in a closed panel is not. */
      const rendered = (el: Element): boolean => {
        const box = el.getBoundingClientRect();
        if (box.width <= 0 || box.height <= 0) return false;
        const style = getComputedStyle(el);
        return style.visibility !== 'hidden' && style.visibility !== 'collapse';
      };

      /**
       * Is something else painted over the icon's own centre?
       *
       * The command palette's scrim covers the whole shell behind it, so the
       * split-pane chevron underneath is not an icon the user can see - it is a
       * glyph a layout sits on top of, which is a layout question, not a glyph
       * one (and the same chevron IS measured on the surfaces where nothing
       * covers it).
       *
       * The point resolving INTO the icon counts as visible, and so does an
       * ANCESTOR of it: a decorative glyph is routinely `pointer-events: none`,
       * so `elementFromPoint` answers with the button around it - still this
       * icon's own box being painted. Leniency in that direction is deliberate:
       * a wrongly-skipped icon is a hole in the walk, while a wrongly-measured
       * one is simply measured.
       */
      const obscured = (el: Element): boolean => {
        const box = el.getBoundingClientRect();
        const x = box.left + box.width / 2;
        const y = box.top + box.height / 2;
        // Off-viewport: there is nothing to hit-test. A row in a scrolled list is
        // still rendered content, and every icon there has to be measured once
        // (that list is the only surface that carries it), so it is NOT skipped.
        if (x < 0 || y < 0 || x > window.innerWidth || y > window.innerHeight) return false;
        const top = document.elementFromPoint(x, y);
        if (!top) return false;
        return !(top === el || el.contains(top) || top.contains(el));
      };

      const tagged = [...document.querySelectorAll('[data-icon]')];
      const missing = [...document.querySelectorAll('[data-icon-missing]')].map(
        (el) => el.getAttribute('data-icon-missing') ?? ''
      );
      const problems: IconProblem[] = [];
      // A previous measurement's markers are cleared first, so the markers always
      // describe THIS pass.
      for (const stale of document.querySelectorAll('[data-icon-blind]')) {
        stale.removeAttribute('data-icon-blind');
        stale.removeAttribute('data-icon-blocked');
      }
      const blind: string[] = [];
      const blocked: string[] = [];
      let painted = 0;
      let skipped = 0;

      for (const svg of tagged) {
        const name = svg.getAttribute('data-icon') ?? '';
        if (!rendered(svg)) {
          skipped += 1;
          continue;
        }

        const issues: string[] = [];
        const box = svg.getBoundingClientRect();
        const viewBox = (svg as SVGSVGElement).viewBox?.baseVal;
        if (!viewBox || viewBox.width <= 0 || viewBox.height <= 0) issues.push('no viewBox');

        const kids = [...svg.querySelectorAll(GEOMETRY)];
        if (kids.length === 0) issues.push('no geometry');
        // Drawn = has geometry IS drawn: an empty `d`, or a path whose bbox has no
        // extent, is the "catalog entry with no glyph" case.
        const drawn = kids.filter((kid) => {
          if (kid.tagName.toLowerCase() === 'path' && !(kid.getAttribute('d') ?? '').trim()) {
            return false;
          }
          const bbox = (kid as SVGGraphicsElement).getBBox();
          return bbox.width > 0 && bbox.height > 0;
        });
        if (kids.length > 0 && drawn.length === 0) issues.push('geometry has no extent');

        // Ink = the area a drawn child actually occupies inside the icon's own box
        // (an SVG clips to its viewport). Summed, with a 1px² floor: a glyph drawn
        // in the wrong coordinate space lands far below it.
        let inkPx = 0;
        for (const kid of drawn) {
          const style = getComputedStyle(kid);
          if (!paints(style.fill) && !paints(style.stroke)) continue;
          const child = kid.getBoundingClientRect();
          const width = Math.min(child.right, box.right) - Math.max(child.left, box.left);
          const height = Math.min(child.bottom, box.bottom) - Math.max(child.top, box.top);
          if (width > 0 && height > 0) inkPx += width * height;
        }
        if (drawn.length > 0 && inkPx < 1) {
          issues.push(`no ink inside the icon box (${inkPx.toFixed(2)}px²)`);
        }

        // Opacity does not change the box, so a faded-out ancestor needs its own
        // walk - and it is NOT judged here: this design language hides some
        // controls until hover (`.split-collapse-btn` in `SplitViewShell.svelte`
        // "appears on hover for discoverability"), so the page cannot tell a hover
        // affordance from a regression. It marks the element and reports the name;
        // the driver hovers its control and measures again.
        let faded = false;
        for (let node: Element | null = svg; node; node = node.parentElement) {
          if (Number(getComputedStyle(node).opacity) === 0) {
            faded = true;
            break;
          }
        }
        if (faded) {
          svg.setAttribute('data-icon-blind', name);
          // Only a FADED icon needs a hover to be judged, so only a faded icon is
          // hit-tested. Measuring every icon this way would drop the ones a
          // sticky header happens to cover as it scrolls - icons no other surface
          // carries - while for a faded one the answer decides whether proving it
          // is even possible.
          if (obscured(svg)) {
            svg.setAttribute('data-icon-blocked', '1');
            blocked.push(name);
          }
          blind.push(name);
          continue;
        }

        if (issues.length > 0) problems.push({ surface: surfaceLabel, name, problems: issues });
        else painted += 1;
      }

      return {
        surface: surfaceLabel,
        shell: shellId,
        names: tagged.map((svg) => svg.getAttribute('data-icon') ?? ''),
        tagged: tagged.length,
        painted,
        skipped,
        missing,
        blind,
        blocked,
        revealed: 0,
        unproven: 0,
        problems,
      };
    },
    { label, shellId: shell }
  );
}

async function walkShell(shell: Shell) {
  const scans: Scan[] = [];
  const unreached: string[] = [];
  await open(ext, shell.file, { ...shell.viewport, settings: PROBE_SEED }).then((p) => p.close());
  await ext.storage.clear();
  await ext.storage.set(PROBE_SEED);
  await ext.storage.set({ productTourCompleted: true });

  const openPage = async (path: string) => {
    const page = await ext.openPage(path);
    await page.setViewportSize(shell.viewport.width, shell.viewport.height);
    await front(page);
    return page;
  };
  const settle = async (page: TestExtensionPage) => {
    await truthy(
      page,
      `!!document.querySelector('#app > *') && !!document.querySelector('.view-crossfade')
        && !document.querySelector('.view-crossfade [aria-busy="true"]') && !!document.querySelector('#app svg')`,
      'the view'
    );
    await Bun.sleep(SETTLE_MS);
  };

  // The probe trace must not exist where nobody asked for it.
  let page = await openPage(shell.file);
  await settle(page);
  const productionTrace = await page.evaluate<number>(
    "document.querySelectorAll('[data-icon], [data-icon-missing], [data-icon-blind]').length"
  );
  await page.close();

  // Init scripts reach pages opened after this, so the walk runs in a new page.
  // Errors are kept in sessionStorage because each navigation replaces the page.
  await ext.addInitScript(() => {
    (globalThis as { __ICON_PROBE__?: boolean }).__ICON_PROBE__ = true;
    const keep = (message: string) => {
      const seen = JSON.parse(sessionStorage.getItem('g2errors') ?? '[]');
      sessionStorage.setItem('g2errors', JSON.stringify([...seen, message]));
    };
    addEventListener('error', (e) => keep(String((e as ErrorEvent).message)));
    addEventListener('unhandledrejection', (e) =>
      keep(
        String((e as PromiseRejectionEvent).reason?.message ?? (e as PromiseRejectionEvent).reason)
      )
    );
  });
  page = await openPage(shell.file);
  const go = async (path: string) => {
    await front(page);
    await page.goto(path);
    await settle(page);
  };

  const measure = async (surface: string): Promise<Scan> => {
    const first = await scanIcons(page, shell.id, surface);
    if (first.blind.length === 0) return first;
    // Hover each faded icon's own control, then measure again.
    const faded = await page.evaluate<number>(`(() => {
      const icons = [...document.querySelectorAll('[data-icon-blind]:not([data-icon-blocked])')];
      icons.forEach((icon, i) => (icon.closest('button') ?? icon).setAttribute('data-g2-hover', String(i)));
      return icons.length;
    })()`);
    const stuck: string[] = [];
    for (let i = 0; i < faded; i++) {
      try {
        await page.hover({ css: `[data-g2-hover="${i}"]`, nth: 0, hidden: true });
      } catch (error) {
        stuck.push(String(error));
      }
    }
    if (faded > 0) await Bun.sleep(REVEAL_SETTLE_MS);
    const second = await scanIcons(page, shell.id, surface);
    const provable = (scan: Scan) => scan.blind.length - scan.blocked.length;
    second.revealed = provable(first) - provable(second);
    second.unproven = second.blocked.length;
    for (const name of second.blind) {
      if (second.blocked.includes(name)) continue;
      second.problems.push({
        surface: second.surface,
        name,
        problems: [`invisible after hover ${stuck.join(' ')}`],
      });
    }
    return second;
  };
  const show = async (surface: string, path: string) => {
    await go(path);
    scans.push(await measure(surface));
  };

  const overlay = async (id: OverlayId) => {
    const moreMenu = `[role="group"][aria-label="${en.nav.moreMenu}"]`;
    const walk: Record<
      OverlayId,
      { open: () => Promise<unknown>; close?: () => Promise<unknown> }
    > = {
      'more-menu': {
        open: async () => {
          await page.evaluate(`[...document.querySelectorAll('[aria-label="${en.nav.mainNav}"] button')]
              .find((b) => (b.getAttribute('aria-label') ?? b.textContent).includes('${en.nav.more}')).focus()`);
          await page.keyboard.press('Enter');
          await page.expect(moreMenu).toBeVisible();
        },
        close: () => page.keyboard.press('Escape'),
      },
      'command-palette': {
        open: async () => {
          await page.keyboard.press('Control+k');
          await page
            .expect({ css: 'input', within: { role: 'dialog', name: en.commandPalette.title } })
            .toBeVisible();
        },
        close: () => page.keyboard.press('Escape'),
      },
      'tag-dialog': {
        open: async () => {
          await go(`${shell.file}?view=organize`);
          const label = en.tagManagement.editTag.replace('{name}', 'Shopping');
          await click(page, { css: `[aria-label="${label}"]`, nth: 0 });
          await page.expect({ css: '[role="dialog"]', nth: 0 }).toBeVisible();
        },
        close: async () => {
          await page.keyboard.press('Escape');
          await gone(page, '[role="dialog"]');
        },
      },
      'rail-icon-only': {
        open: async () => {
          await click(page, { role: 'button', name: en.common.collapseSidebar, nth: 0 });
          await page
            .expect({ role: 'button', name: en.common.expandSidebar, nth: 0 })
            .toBeVisible();
        },
        close: () => click(page, { role: 'button', name: en.common.expandSidebar, nth: 0 }),
      },
    };
    try {
      await walk[id].open();
      await Bun.sleep(SETTLE_MS);
      scans.push(await measure(`overlay:${id}`));
      await walk[id].close?.();
      await Bun.sleep(SETTLE_MS);
    } catch (error) {
      unreached.push(`${shell.id}:overlay:${id}: ${String(error)}`);
    }
  };

  if (shell.id === 'app') {
    await go(shell.file);
    expect(
      await page.evaluate<number>("document.querySelectorAll('aside.sidebar-nav').length")
    ).toBe(1);
  }
  for (const view of VIEWS) await show(`view:${view}`, `${shell.file}?view=${view}`);
  for (const detail of DETAIL_SURFACES)
    await show(detail.surface, `${shell.file}?view=${detail.view}`);
  await show('shell:home', shell.file);
  for (const id of shell.overlays) await overlay(id);
  const pageErrors = await page.evaluate<string[]>(
    "JSON.parse(sessionStorage.getItem('g2errors') ?? '[]')"
  );
  await page.close();
  await ext.clearInitScripts();
  return { scans, unreached, pageErrors, productionTrace };
}

for (const shell of SHELLS) {
  test(`${BROWSER} ${shell.id}: every icon the built extension renders paints`, async () => {
    const walk = await walkShell(shell);
    const blanks = walk.scans.flatMap((scan) => scan.problems);
    const missing = walk.scans.flatMap((scan) => scan.missing.map((n) => `${scan.surface}: ${n}`));
    const vacuous = walk.scans.filter((scan) => scan.tagged === 0).map((scan) => scan.surface);
    const painted = walk.scans.reduce((total, scan) => total + scan.painted, 0);
    const glyphs = new Set(walk.scans.flatMap((scan) => scan.names));
    console.log(
      `[icon-render] ${shell.id}: ${walk.scans.length} surfaces, ${painted} painted, ${glyphs.size} glyphs`
    );
    expect(walk.productionTrace).toBe(0);
    expect(walk.unreached).toEqual([]);
    expect(walk.scans.length).toBe(expectedSurfaces(shell));
    expect(vacuous).toEqual([]);
    expect(missing).toEqual([]);
    expect(blanks).toEqual([]);
    expect(painted).toBeGreaterThan(PAINTED_FLOOR);
    expect(glyphs.size).toBeGreaterThan(GLYPH_FLOOR);
    // Firefox reports a lazy chunk it was still loading when the walk moved on. A screen that truly
    // failed to load is caught above, as unreached or blank.
    expect(
      walk.pageErrors.filter(
        (error) => !error.includes('error loading dynamically imported module')
      )
    ).toEqual([]);
  });
}
