import { browser } from 'wxt/browser';
import { queryAllDeep } from '@/features/intelligence/dom-pierce.js';
import { resumeSignupOutcome } from '@/features/intelligence/submit-action.js';
import { isDomainBlocked } from '@/utils/content/autofill-blocklist.js';
import {
  advanceWizardStepViaBg,
  completeAccountWorkflowReviewViaBg,
  completeOtpUseViaBg,
  detectWizardStepFromPage,
  getSitePrivacySettingsViaBg,
  getStorageViaBg,
  getWizardSessionViaBg,
  invalidateSitePrivacySettingsCache,
  isExtensionContextInvalidated,
  loadSmartAutofillSettingsViaBg,
  sendMessageViaBg,
} from '@/utils/content/content-bg-bridge.js';
import { isTrustedContentScriptMessage } from '@/utils/content/content-message-guard.js';
import {
  cacheSitePrivacySettings,
  getCachedSitePrivacySettingsOrDisabled,
  invalidateCachedSitePrivacySettings,
  type SitePrivacySettings,
} from '@/utils/content/site-privacy-settings.js';
import { logError } from '@/utils/logger.js';
import { Mutex } from '@/utils/mutex.js';
import { perfEnd, perfStart } from '@/utils/perf/perf-marks.js';
import { CONTENT_Z } from '@/utils/ui/portal-layers.js';
import { hostMatchesDomainScope } from '@/utils/validation.js';
import {
  injectAutoFillButtons,
  removeInjectedButtons,
  reviewSignupForm,
} from './autofill/autofill-buttons.js';
import { detectHumanVerification } from './autofill/challenge-detector.js';
import { watchSiteEmailDomainRejection } from './autofill/email-domain-recovery.js';
import { detectPageFormType, findSignupForm } from './autofill/form-detector.js';
import {
  fillInputValueForce,
  fillSignupForm,
  findUsernameField,
  showAutofillResultFeedback,
} from './autofill/form-filler.js';
import { getExternalSubmitDestination } from './autofill/submit-destination.js';
import { clearUsernameRecoveries, resumeUsernameRecovery } from './autofill/username-recovery.js';
import {
  AUTH_PROBE_DEEP_SCAN_INTERVAL,
  hasAuthOrFormSurface,
  hasAuthOrFormSurfaceDeep,
  hasAuthSurface,
  isFormSurfaceAttributeChange,
  isSameSiteAsTop,
  isTabRelatedToOtp,
  NO_SURFACE_REPLY_DELAY_MS,
  nodeHasFormSurface,
  nodeHasFormSurfaceShallow,
  restoreHistoryMethods,
} from './content-frame-gate.js';
import { attachDisposableHint } from './disposable/disposable-detector.js';
import { observeDocumentMutations } from './dom/document-mutations.js';
import {
  getOrCreateShadowRoot,
  protectShadowHost,
  removeAutofillShadowHost,
} from './dom/shadow-dom.js';
import { clearInjectedFeedback } from './dom/tooltip.js';
import { watchTypedAddresses } from './mail-signal.js';
import { stopMultiStepOtpWatch } from './otp/multi-step-otp.js';
import { fillOtp } from './otp/otp-handler.js';
import {
  dismissWaitOtpPanel,
  getActiveWaitOtpPanel,
  showWaitOtpPanel,
} from './otp/wait-otp-panel.js';
import {
  mountSitePrivacyControls,
  sitePrivacyControlsMounted,
} from './privacy/site-privacy-controls.js';
import { readAutofillFeatureEnabled, readOtpOptInList } from './shared/storage-reads.js';
import { watchWebsiteAutofillShutdown } from './shared/website-autofill-lifecycle.js';

const REFILL_MISMATCH_DELAY_MS = 1500;
const EMAIL_FIELD_SELECTOR =
  'input[type="email"], input[name*="email" i], input[id*="email" i], input[autocomplete="email"]';
/** How long the form watch leaves a blocked or switched-off page alone. */
const SUPPRESSED_RECHECK_MS = 60_000;
/** An unchanged page is rechecked every Nth watch tick (16 s), not every 4 s. */
const QUIET_TICK_EVERY = 4;

export function startContentRuntime(): void {
  // Frame triage: ad/analytics sub-frames (no form, no fillable field) must
  // not wake the service worker. The lightweight content gate owns top-frame
  // session-credential cleanup; a form-bearing child frame keeps its cleanup
  // path in case the user granted access to that origin without its parent.
  const isTopFrame = window.self === window.top;
  const surfaceAtStart = hasAuthOrFormSurfaceDeep();
  if (!isTopFrame && surfaceAtStart) {
    sendMessageViaBg({ type: 'clearSessionCredentials' }).catch((error: Error) =>
      logError('Could not send child-frame clear session message', error)
    );
  }

  const autoFillButtonsInjected = { value: false };
  let signupInFlight = false;
  const formScanMutex = new Mutex();
  let autofillRoot: HTMLElement | null = null;
  const injectedButtons: HTMLElement[] = [];
  const updatePositionListeners: Array<() => void> = [];
  const disposableTrackers = new Set<{ cleanup: () => void }>();
  let initialScanTimer: ReturnType<typeof setTimeout> | null = null;
  let rescanTimer: ReturnType<typeof setTimeout> | null = null;
  let spaNavigationTimer: ReturnType<typeof setTimeout> | null = null;
  let deferredFormTimer: ReturnType<typeof setTimeout> | null = null;
  let mutationTimer: ReturnType<typeof setTimeout> | null = null;
  let pendingMutations: MutationRecord[] = [];
  let scanGeneration = 0;
  let currentUrl = window.location.href;
  let currentHost = window.location.hostname;
  // Set by the form-watch tick when its amortized deep scan finds a
  // shadow-hosted form the light-DOM probe cannot see - lets exactly one
  // scheduled scan past the idle gate to inject into it.
  let idleGateBypass = surfaceAtStart && !hasAuthOrFormSurface();
  let removeSitePrivacyControls: (() => void) | null = null;
  let reportedFormPresence: boolean | null = null;
  // Set when a scan ends at "blocked or off": nothing will be injected, so the
  // 4 s watch must not keep scheduling scans (each one wakes the worker).
  let suppressedUntil = 0;
  // The form watch backs off while neither of these moves.
  let domChanges = 0;
  let watchedChanges = -1;
  let quietTicks = 0;
  let observedForm = '';
  let privacyContext = '';

  function reportFormPresence(detected: boolean): void {
    if (reportedFormPresence === detected) return;
    sendFormPresence(detected);
  }

  /** Every presence ping goes through here so the dedupe cache stays true. */
  function sendFormPresence(detected: boolean): void {
    reportedFormPresence = detected;
    void sendMessageViaBg({ type: 'formPresence', formDetected: detected });
  }

  async function refreshSitePrivacySettings(): Promise<SitePrivacySettings> {
    const url = window.location.href;
    const previous = await getSitePrivacySettingsViaBg();
    if (!previous || url !== window.location.href)
      return { otpDetection: false, formScanning: false };
    if (!previous.formScanning) {
      cacheSitePrivacySettings(previous);
      return previous;
    }
    const formType = detectPageFormType();
    const key = JSON.stringify([url, formType]);
    if (privacyContext !== key) {
      privacyContext = key;
      invalidateCachedSitePrivacySettings();
    }
    const latest = await getSitePrivacySettingsViaBg(formType === 'checkout');
    if (privacyContext !== key || url !== window.location.href)
      return { otpDetection: false, formScanning: false };
    if (latest) {
      cacheSitePrivacySettings(latest);
      if (isTopFrame && latest.formScanning && formType !== 'unknown' && observedForm !== key) {
        observedForm = key;
        void sendMessageViaBg({ type: 'formPresence', formDetected: true, formType });
      }
    }
    return getCachedSitePrivacySettingsOrDisabled();
  }

  // Multi-step wizard resume + post-submit verify (best-effort)
  void (async () => {
    try {
      // Same frame triage as the startup clear above: wizard sessions are
      // keyed by domain+tab and step detection needs page inputs, so
      // surface-less sub-frames skip the session round-trip entirely.
      if (!isTopFrame && !surfaceAtStart) return;
      const domain = window.location.hostname;
      const privacy = await refreshSitePrivacySettings();
      if (privacy.formScanning) await resumeSignupOutcome();
      if (!privacy.otpDetection) return;
      const session = (await getWizardSessionViaBg(domain)) as {
        email?: string | null;
      } | null;
      if (!session) return;
      const step = detectWizardStepFromPage();

      if (step === 'otp') {
        await advanceWizardStepViaBg(domain, 'otp', { paths: [location.pathname] });
        const smart = (await loadSmartAutofillSettingsViaBg()) as {
          smartOtpAttach: boolean;
        } | null;
        if (smart?.smartOtpAttach && session.email) {
          void showWaitOtpPanel({
            email: session.email,
            autoFill: true,
            skipIfNotVerificationPage: true,
          });
        }
      } else if (step === 'profile') {
        await advanceWizardStepViaBg(domain, 'profile', { paths: [location.pathname] });
      }
    } catch (error) {
      logError('Could not resume signup tracking', error);
    }
  })();

  async function updateAndCopyCredentials(
    credentialsToUpdate: Record<string, string>
  ): Promise<void> {
    try {
      const response = (await sendMessageViaBg({
        type: 'updateSessionCredentials',
        credentials: credentialsToUpdate,
      })) as { success?: boolean; error?: string } | undefined;
      if (response?.success === false) {
        logError('Background rejected the session credential update', response.error);
      }
    } catch (error: unknown) {
      logError('Error sending update credentials message', error);
    }
  }

  async function scanForFormsAndInjectButtons(
    force = false,
    generation = scanGeneration
  ): Promise<void> {
    // Load, mutations and refresh requests can overlap while the background
    // lookup is pending. Serialize the complete injection, including forced
    // teardown, so two scans cannot append toolbars for the same form.
    try {
      await formScanMutex.runExclusive(() => scanAndInject(force, generation));
    } catch (error) {
      logError('Could not complete the queued form scan', error);
    }
  }

  async function scanAndInject(force: boolean, generation: number): Promise<void> {
    // Extension reloaded/updated while this tab stayed alive: every
    // background call is now a silent no-op, so stop doing scan work too.
    if (isExtensionContextInvalidated()) return;
    if (generation !== scanGeneration) return;
    // Frame triage: without a form or fillable field, the blocklist/feature
    // reads below cannot lead to an injection this pass - skip them (each
    // is a storage round-trip, and getStorageViaBg wakes the worker).
    // Shadow-hosted surfaces stay recoverable: the form-watch tick's
    // amortized deep scan sets idleGateBypass when it finds one, and
    // mutation-triggered rescans imply a real node arrived (probe passes).
    if (!hasAuthOrFormSurface() && !autoFillButtonsInjected.value && !idleGateBypass) {
      return;
    }
    // Only beside a sign-in/signup surface, not on every page with a search box.
    if (isTopFrame && hasAuthSurface() && !sitePrivacyControlsMounted()) {
      removeSitePrivacyControls?.();
      removeSitePrivacyControls = mountSitePrivacyControls();
    }
    idleGateBypass = false;
    const scanStart = perfStart('content.scan');
    try {
      const currentDomain = window.location.hostname;
      const [sitePrivacy, autofillEnabled, domainBlocked] = await Promise.all([
        refreshSitePrivacySettings(),
        readAutofillFeatureEnabled(),
        isDomainBlocked(currentDomain),
      ]);
      if (generation !== scanGeneration) return;
      suppressedUntil =
        !sitePrivacy.formScanning || !autofillEnabled || domainBlocked
          ? Date.now() + SUPPRESSED_RECHECK_MS
          : 0;
      if (!sitePrivacy.formScanning) {
        clearInjectedUi();
        reportFormPresence(false);
        return;
      }
      // Guarded reader (shared/storage-reads.ts): only an explicit `false`
      // disables autofill, and it cannot throw (a dead bridge context resolves
      // to "unset"), so no try/catch is needed here.
      if (!autofillEnabled) {
        clearInjectedUi();
        reportFormPresence(false);
        return;
      }
      // Check if current domain is blocked from autofill
      if (domainBlocked) {
        if (generation !== scanGeneration) return;
        // A blocklist change can arrive after buttons were injected. Clear
        // stale controls before returning so a newly blocked SPA page never
        // keeps actionable autofill UI visible.
        clearInjectedUi();
        reportFormPresence(false);
        return;
      }

      // Keep shadow host alive against SPA DOM rewrites
      getOrCreateShadowRoot();
      protectShadowHost();

      // Field icons: lower bar; Autofill All uses score gate inside inject
      // Progressive SPA steps (email-only) need low minScore
      const form = await findSignupForm(30);
      if (generation !== scanGeneration) return;
      // The popup can react before replay lookup and control construction finish.
      reportFormPresence(!!form);
      if (form) {
        // Force re-inject when SPA replaced form or buttons were detached
        if (force || !autoFillButtonsInjected.value || autofillRoot !== form) {
          if (force || autofillRoot !== form) {
            clearInjectedUi();
          }
          autofillRoot = form;
          await resumeSignupOutcome(form);
          if (generation !== scanGeneration) return;
          await injectAutoFillButtons(
            form,
            injectedButtons,
            updatePositionListeners,
            autoFillButtonsInjected,
            updateAndCopyCredentials,
            () => generation === scanGeneration
          );
          if (generation !== scanGeneration) {
            clearInjectedUi();
            if (!isExtensionActive) removeAutofillShadowHost();
            return;
          }
          const username = await findUsernameField(form);
          if (generation !== scanGeneration) return;
          updatePositionListeners.push(watchSiteEmailDomainRejection(form));
          await resumeUsernameRecovery(form, username, fillInputValueForce);
        } else {
          // Buttons exist - re-assert host + visibility only
          try {
            protectShadowHost();
            for (const el of injectedButtons) {
              if (el?.style) {
                el.style.setProperty('opacity', '0.95', 'important');
                el.style.setProperty('visibility', 'visible', 'important');
                el.style.setProperty(
                  'display',
                  el.style.display === 'none' ? 'flex' : el.style.display || 'flex',
                  'important'
                );
                el.style.setProperty('pointer-events', 'auto', 'important');
                el.style.setProperty('z-index', String(CONTENT_Z.tooltip), 'important');
              }
            }
          } catch {
            /* ignore */
          }
        }
      } else if (autoFillButtonsInjected.value) {
        clearInjectedUi();
        sendFormPresence(false);
      }
    } catch (error: unknown) {
      logError('Error scanning for forms', error);
    } finally {
      perfEnd('content.scan', scanStart, { force });
    }
  }

  let idleCallbackId: number | null = null;
  let disposableIdleId: number | null = null;
  let disposableTimerId: ReturnType<typeof setTimeout> | null = null;

  function cancelSpaScheduledWork(): void {
    if (initialScanTimer) {
      clearTimeout(initialScanTimer);
      initialScanTimer = null;
    }
    if (rescanTimer) {
      clearTimeout(rescanTimer);
      rescanTimer = null;
    }
    if (spaNavigationTimer) {
      clearTimeout(spaNavigationTimer);
      spaNavigationTimer = null;
    }
    if (deferredFormTimer) {
      clearTimeout(deferredFormTimer);
      deferredFormTimer = null;
    }
    if (mutationTimer) {
      clearTimeout(mutationTimer);
      mutationTimer = null;
    }
    pendingMutations = [];
    clearInjectedFeedback();
  }

  function scheduleScan(delay = 0, priority = false): void {
    const generation = scanGeneration;
    if (rescanTimer) clearTimeout(rescanTimer);
    rescanTimer = null;
    if (idleCallbackId !== null) {
      if ('cancelIdleCallback' in window) {
        window.cancelIdleCallback(idleCallbackId);
      }
      idleCallbackId = null;
    }

    if (delay > 0) {
      rescanTimer = setTimeout(() => {
        rescanTimer = null;
        if (generation !== scanGeneration) return;
        triggerScan(generation, priority);
      }, delay);
    } else {
      triggerScan(generation, priority);
    }
  }

  function triggerScan(generation = scanGeneration, priority = false): void {
    if (generation !== scanGeneration) return;
    if (priority) {
      void scanForFormsAndInjectButtons(false, generation);
      return;
    }
    if ('requestIdleCallback' in window) {
      idleCallbackId = window.requestIdleCallback(
        () => {
          idleCallbackId = null;
          if (generation !== scanGeneration) return;
          void scanForFormsAndInjectButtons(false, generation);
        },
        { timeout: 500 }
      );
    } else {
      void scanForFormsAndInjectButtons(false, generation);
    }
  }

  function clearInjectedUi(): void {
    clearUsernameRecoveries();
    clearInjectedFeedback();
    removeInjectedButtons(injectedButtons, updatePositionListeners);
    autoFillButtonsInjected.value = false;
    autofillRoot = null;
    disposableTrackers.forEach((t) => {
      try {
        t.cleanup();
      } catch (error: unknown) {
        logError('Failed to clean up disposable tracker', error);
      }
    });
    disposableTrackers.clear();
  }

  function scheduleDisposableScan(): void {
    const generation = scanGeneration;
    if (disposableIdleId !== null) {
      if ('cancelIdleCallback' in window) {
        window.cancelIdleCallback(disposableIdleId);
      }
      disposableIdleId = null;
    }

    // Not restarted per batch: a page mutating more often than the delay would
    // never be scanned.
    if (disposableTimerId) return;
    disposableTimerId = setTimeout(() => {
      disposableTimerId = null;
      if (generation !== scanGeneration) return;
      if ('requestIdleCallback' in window) {
        disposableIdleId = window.requestIdleCallback(
          () => {
            disposableIdleId = null;
            if (generation !== scanGeneration) return;
            scanForDisposableHints(generation);
          },
          { timeout: 500 }
        );
      } else {
        scanForDisposableHints(generation);
      }
    }, 100);
  }

  function scanForDisposableHints(generation = scanGeneration): void {
    if (isExtensionContextInvalidated()) return;
    if (generation !== scanGeneration) return;
    void (async () => {
      if (generation !== scanGeneration) return;
      const privacy = await refreshSitePrivacySettings();
      if (!privacy.formScanning || generation !== scanGeneration) {
        disposableTrackers.forEach((tracker) => {
          tracker.cleanup();
        });
        disposableTrackers.clear();
        return;
      }
      const emailFields = queryAllDeep<HTMLInputElement>(document, EMAIL_FIELD_SELECTOR);
      // Drop trackers of removed fields so they do not use up the cap.
      disposableTrackers.forEach((tracker) => {
        if ((tracker as { field?: HTMLElement }).field?.isConnected === false) {
          tracker.cleanup();
          disposableTrackers.delete(tracker);
        }
      });
      emailFields.forEach((field: HTMLInputElement) => {
        if (disposableTrackers.size >= 50) return;
        void (async () => {
          if (generation !== scanGeneration) return;
          const tracker = attachDisposableHint(field, updatePositionListeners);
          if (tracker) disposableTrackers.add(tracker);
        })();
      });
    })();
  }

  // Re-inject translated UI when user changes extension language;
  // also re-scan when addresses become available (create on another tab).

  function handlePageLoad(): void {
    scheduleScan(0, true);
  }

  function stopPageScopedFlows(): void {
    stopMultiStepOtpWatch();
    dismissWaitOtpPanel();
  }

  function handleSpaNavigation(): void {
    if (window.location.href === currentUrl) return;
    currentUrl = window.location.href;
    const hostChanged = window.location.hostname !== currentHost;
    if (hostChanged) {
      currentHost = window.location.hostname;
      invalidateSitePrivacySettingsCache();
      invalidateCachedSitePrivacySettings();
    }
    scanGeneration += 1;
    cancelSpaScheduledWork();
    // The multi-step OTP watcher and wait panel exist to survive a same-site
    // step such as pushState('/verify').
    if (hostChanged) stopPageScopedFlows();
    clearInjectedUi();
    removeSitePrivacyControls?.();
    removeSitePrivacyControls = null;
    if (hostChanged && isTopFrame && hasAuthSurface()) {
      removeSitePrivacyControls = mountSitePrivacyControls();
    }
    missingFormTicks = 0;
    missingSurfaceTicks = 0;
    scheduleScan(50, true);
    scheduleDisposableScan();
    // Tell extension UI the form may have gone. Best-effort ping -
    // sendMessageViaBg logs failures internally and never rejects, so no
    // local guard is needed. Surface-less frames (ads) never advertised
    // presence, so pinging them would only wake the worker.
    if (reportedFormPresence !== null || hasAuthOrFormSurface()) sendFormPresence(false);
  }

  let isExtensionActive = true;
  const originalPushState = history.pushState;
  const originalReplaceState = history.replaceState;
  history.pushState = function (...args) {
    const result = originalPushState.apply(this, args);
    if (isExtensionActive) handleSpaNavigation();
    return result;
  };
  history.replaceState = function (...args) {
    const result = originalReplaceState.apply(this, args);
    if (isExtensionActive) handleSpaNavigation();
    return result;
  };

  window.addEventListener('load', handlePageLoad);
  window.addEventListener('popstate', handleSpaNavigation);
  window.addEventListener('hashchange', handleSpaNavigation);

  const navListener = () => {
    if (spaNavigationTimer) clearTimeout(spaNavigationTimer);
    spaNavigationTimer = setTimeout(() => {
      spaNavigationTimer = null;
      handleSpaNavigation();
    }, 0);
  };
  try {
    const nav = (window as unknown as { navigation?: EventTarget }).navigation;
    nav?.addEventListener?.('navigate', navListener);
  } catch {
    /* Navigation API optional */
  }
  function handleVisibilityChange() {
    if (document.visibilityState === 'visible') scheduleScan(0, true);
  }
  document.addEventListener('visibilitychange', handleVisibilityChange);

  function handleFieldFocus(event: FocusEvent): void {
    // Someone is using the page: let the next watch tick run.
    watchedChanges = -1;
    if (autoFillButtonsInjected.value) return;
    if (
      !event
        .composedPath()
        .some((target) => target instanceof Element && target.matches('input, select, textarea'))
    )
      return;
    idleGateBypass = true;
    scheduleScan(0, true);
  }
  document.addEventListener('focusin', handleFieldFocus);

  scheduleScan(0, true);
  scheduleDisposableScan();
  const initialGeneration = scanGeneration;
  initialScanTimer = setTimeout(() => {
    initialScanTimer = null;
    if (initialGeneration !== scanGeneration) return;
    scheduleScan(0);
    scheduleDisposableScan();
  }, 1000);

  // Soft re-check: keep UI alive on SPA; only clear if no auth form for a while
  let missingFormTicks = 0;
  let missingSurfaceTicks = 0;
  let formWatchTimer: ReturnType<typeof setInterval> | null = setInterval(() => {
    // Self-retire after extension-context invalidation: the bridge is
    // dead, so stop the periodic loop and the DOM observers that feed it
    // (they would otherwise keep scanning forever on long-lived tabs).
    if (isExtensionContextInvalidated()) {
      if (formWatchTimer) {
        clearInterval(formWatchTimer);
        formWatchTimer = null;
      }
      unobserveMutations();
      unobserveAddedNodes();
      return;
    }
    // Content scripts run in an isolated world, so the history patch above
    // never sees page calls; without the Navigation API this is the fallback.
    handleSpaNavigation();
    // Nobody sees a hidden tab; becoming visible rescans at once.
    if (document.visibilityState === 'hidden' || Date.now() < suppressedUntil) return;
    const generation = scanGeneration;
    // Idle bail: with no form and no fillable field in the light DOM,
    // findSignupForm(30)'s input-based fallbacks cannot match, and any
    // real surface it could find is shadow-hosted - handled by the
    // amortized deep scan below. Injected-UI/OTP-keeper duties are
    // checked first so live flows are never starved by the bail.
    const surfacePresent = hasAuthOrFormSurface();
    if (
      !autoFillButtonsInjected.value &&
      !getActiveWaitOtpPanel() &&
      !surfacePresent &&
      ++missingSurfaceTicks < AUTH_PROBE_DEEP_SCAN_INTERVAL
    ) {
      return;
    }
    // Nothing changed since the last full tick. A CSS-only reveal or a change
    // inside a shadow root is still caught by the slower pass. A pending
    // removal and a live code panel keep the full pace.
    if (
      domChanges === watchedChanges &&
      missingFormTicks === 0 &&
      !getActiveWaitOtpPanel() &&
      ++quietTicks < QUIET_TICK_EVERY
    ) {
      return;
    }
    watchedChanges = domChanges;
    quietTicks = 0;
    void (async () => {
      const tickStart = perfStart('content.formWatchTick');
      try {
        if (!surfacePresent) {
          // Amortized deep pass: shadow-hosted auth surfaces are invisible
          // to the light-DOM probe, so scan through shadow roots/frames at
          // the amortized cadence to stay recoverable.
          missingSurfaceTicks = 0;
        }
        getOrCreateShadowRoot();
        protectShadowHost();
        const form = await findSignupForm(30);
        if (generation !== scanGeneration) return;
        if (!form) {
          missingFormTicks += 1;
          // Multi-step SPA may briefly have no form between steps - wait ~12s
          if (autoFillButtonsInjected.value && missingFormTicks >= 3) {
            clearInjectedUi();
            missingFormTicks = 0;
            // Best-effort presence ping - the bridge logs and swallows failures.
            sendFormPresence(false);
          }
          return;
        }
        missingFormTicks = 0;
        missingSurfaceTicks = 0;
        // Form present but buttons lost (host removed) → force re-inject
        if (
          !autoFillButtonsInjected.value ||
          autofillRoot !== form ||
          injectedButtons.some((b) => !b.isConnected)
        ) {
          clearInjectedUi();
          // The form may be shadow-hosted (light probe false) - let the
          // scheduled scan past its idle gate.
          idleGateBypass = true;
          scheduleScan(50);
        }
      } finally {
        perfEnd('content.formWatchTick', tickStart);
      }
    })();
  }, 4000);

  const handleDocumentMutations = (mutations: MutationRecord[]): void => {
    domChanges += 1;
    pendingMutations.push(...mutations);
    if (mutationTimer) return;
    const generation = scanGeneration;
    mutationTimer = setTimeout(() => {
      mutationTimer = null;
      if (generation !== scanGeneration) {
        pendingMutations = [];
        return;
      }
      const muts = pendingMutations;
      pendingMutations = [];
      let mightHaveAddedForm = false;
      let mightHaveRemovedForm = false;
      // With controls injected, only changes to their own form force a rebuild
      // (which discards the Reset snapshot and open prompts).
      let changedInjectedForm = false;
      const touchesInjectedForm = (target: Node): boolean =>
        !!autofillRoot && (!autofillRoot.isConnected || autofillRoot.contains(target));
      for (const mutation of muts) {
        // Once controls exist their position trackers handle visibility.
        // Framework validation classes during a fill must not rebuild the
        // toolbar and discard its Reset snapshot or open identity review.
        if (!autoFillButtonsInjected.value && isFormSurfaceAttributeChange(mutation)) {
          mightHaveAddedForm = true;
        }
        if (mutation.addedNodes.length > 0) {
          for (const node of Array.from(mutation.addedNodes)) {
            if (node.nodeType !== 1) continue;
            const el = node as Element;
            if (
              el.classList?.contains('oneclick-autofill-btn') ||
              el.id?.includes('oneclick') ||
              el.hasAttribute?.('data-oneclick-injected')
            ) {
              continue;
            }
            // Cheap probe only: the deep shadow walk is per added node and a
            // framework that appends a container per frame paid it every frame.
            // Forms nested in a shadow root deeper than the node's own are left
            // to the scheduled scan.
            if (nodeHasFormSurfaceShallow(el)) {
              mightHaveAddedForm = true;
              if (touchesInjectedForm(mutation.target)) changedInjectedForm = true;
            }
          }
        }
        if (mutation.removedNodes.length > 0 && autoFillButtonsInjected.value) {
          for (const node of Array.from(mutation.removedNodes)) {
            if (node.nodeType !== 1) continue;
            const el = node as Element;
            if (touchesInjectedForm(mutation.target) && nodeHasFormSurface(el)) {
              mightHaveRemovedForm = true;
            }
          }
        }
      }
      if (mightHaveAddedForm) {
        idleGateBypass = true;
        // SPA step change (email → name → OTP): force re-inject on new fields
        if (autoFillButtonsInjected.value && mightHaveRemovedForm) {
          clearInjectedUi();
        }
        // Force scan so multi-step containers get Autofill All again. Changes
        // elsewhere rescan without forcing: a different form still replaces
        // the current one.
        if (rescanTimer) clearTimeout(rescanTimer);
        const generation = scanGeneration;
        const force = changedInjectedForm || mightHaveRemovedForm;
        rescanTimer = setTimeout(() => {
          rescanTimer = null;
          if (generation !== scanGeneration) return;
          void scanForFormsAndInjectButtons(force, generation);
        }, 0);
      } else if (mightHaveRemovedForm) {
        void (async () => {
          const form = await findSignupForm(30);
          if (generation !== scanGeneration) return;
          if (!form) {
            // Early disconnect to prevent event spam while waiting
            updatePositionListeners.forEach((fn) => {
              try {
                fn();
              } catch {
                /* intentional: position listener teardown */
              }
            });
            updatePositionListeners.length = 0;
            // Defer clear - multi-step transition may be mid-flight
            const generation = scanGeneration;
            if (deferredFormTimer) clearTimeout(deferredFormTimer);
            deferredFormTimer = setTimeout(() => {
              deferredFormTimer = null;
              if (generation !== scanGeneration) return;
              void (async () => {
                const f2 = await findSignupForm(30);
                if (generation !== scanGeneration) return;
                if (!f2) clearInjectedUi();
                else {
                  // Same as above: confirmed form may be shadow-hosted.
                  idleGateBypass = true;
                  clearInjectedUi();
                  void scanForFormsAndInjectButtons(true, generation);
                }
              })();
            }, 400);
          } else {
            if (generation !== scanGeneration) return;
            // findSignupForm just confirmed a form - possibly shadow-hosted,
            // hence invisible to the scan's light-DOM gate.
            idleGateBypass = true;
            clearInjectedUi();
            void scanForFormsAndInjectButtons(true, generation);
          }
        })();
      }
    }, 50);
  };

  /** Added page nodes worth re-scanning for disposable-email hints. */
  const handleDocumentAddedNodes = (mutations: MutationRecord[]): void => {
    const shouldRescan = mutations.some(
      (mutation: MutationRecord) =>
        mutation.addedNodes.length > 0 &&
        Array.from(mutation.addedNodes).some((node: Node) => {
          if (node.nodeType !== 1) return false;
          const el = node as Element;
          if (el.classList?.contains('oneclick-autofill-btn')) return false;
          // Only a node that can hold an email field is worth a page-wide walk.
          // Custom elements may attach their shadow root after insertion.
          return (
            el.matches(EMAIL_FIELD_SELECTOR) ||
            el.querySelector(EMAIL_FIELD_SELECTOR) !== null ||
            el.shadowRoot !== null ||
            el.tagName.includes('-')
          );
        })
    );
    if (shouldRescan) {
      scheduleDisposableScan();
    }
  };
  // One shared document-wide observer (dom/document-mutations.ts): the surface
  // scan, the disposable-hint scan and the shadow-host guard all watch the same
  // subtree, so separate MutationObservers queued and delivered every page
  // batch once each - three times the callbacks for the same records.
  const unobserveMutations = observeDocumentMutations(handleDocumentMutations, {
    attributes: true,
  });
  const unobserveAddedNodes = observeDocumentMutations(handleDocumentAddedNodes);

  function teardown(): void {
    if (!isExtensionActive) return;
    isExtensionActive = false;
    scanGeneration += 1;
    unwatchWebsiteAutofill();
    stopRuntimeMessages();
    stopWatchingAddresses();
    cancelSpaScheduledWork();
    if (disposableTimerId) {
      clearTimeout(disposableTimerId);
      disposableTimerId = null;
    }
    if (formWatchTimer) {
      clearInterval(formWatchTimer);
      formWatchTimer = null;
    }

    if (idleCallbackId !== null && 'cancelIdleCallback' in window) {
      window.cancelIdleCallback(idleCallbackId);
      idleCallbackId = null;
    }
    if (disposableIdleId !== null && 'cancelIdleCallback' in window) {
      window.cancelIdleCallback(disposableIdleId);
      disposableIdleId = null;
    }

    unobserveMutations();
    unobserveAddedNodes();
    stopPageScopedFlows();
    clearInjectedUi();
    removeSitePrivacyControls?.();
    removeSitePrivacyControls = null;
    removeAutofillShadowHost();
    window.removeEventListener('load', handlePageLoad);
    window.removeEventListener('popstate', handleSpaNavigation);
    window.removeEventListener('hashchange', handleSpaNavigation);
    try {
      const nav = (window as unknown as { navigation?: EventTarget }).navigation;
      nav?.removeEventListener?.('navigate', navListener);
    } catch {
      /* intentional: navigation API teardown */
    }

    restoreHistoryMethods(history, originalPushState, originalReplaceState);

    window.removeEventListener('pagehide', handlePageHide);

    document.removeEventListener('visibilitychange', handleVisibilityChange);
    document.removeEventListener('focusin', handleFieldFocus);
  }

  // A page kept for Back/Forward is restored without re-injecting scripts, so
  // only a real unload may tear the runtime down.
  function handlePageHide(event: PageTransitionEvent) {
    if (!event.persisted) teardown();
  }
  window.addEventListener('pagehide', handlePageHide);

  function subscribeRuntimeMessages() {
    function handleRuntimeMessage(
      message: unknown,
      // Only `id` is needed for the same-extension guard; the full wxt
      // MessageSender (with `tab`) is intentionally not referenced here.
      sender: { id?: string; url?: string },
      sendResponse: (r: unknown) => void
    ) {
      // Content-script spoofing guard: same-extension sender check + an
      // allowlist of the message types this script actually handles. Other
      // extensions can message this content script directly (web pages
      // cannot); without both checks any of them could trigger the
      // signup/autofill flows here - or feed attacker-controlled
      // credentials / OTPs into forms - in every tab this script runs on.
      if (!isTrustedContentScriptMessage(message, sender.id, browser.runtime.id)) {
        return false;
      }
      const runtimeMessage = message as Record<string, unknown>;
      if (runtimeMessage.type === 'startSignup' || runtimeMessage.type === 'reviewSignup') {
        // Light-DOM type probe, or controls already injected (shadow-hosted or
        // text-type email forms).
        if (!hasAuthSurface() && !autoFillButtonsInjected.value) return false;
        // startSignup is broadcast to every frame of the tab.
        if (runtimeMessage.type === 'startSignup' && !isSameSiteAsTop()) return false;
        // A repeated shortcut must not start a second, interleaved fill.
        if (signupInFlight) {
          sendResponse({ success: false, error: 'fill_failed' });
          return false;
        }
        signupInFlight = true;
        (async () => {
          try {
            // Check if current domain is blocked from autofill
            const currentDomain = window.location.hostname;
            if (
              runtimeMessage.type === 'reviewSignup' &&
              (typeof runtimeMessage.domain !== 'string' ||
                !hostMatchesDomainScope(currentDomain, runtimeMessage.domain))
            ) {
              sendResponse({ success: false, error: 'credential_domain_mismatch' });
              return;
            }
            const privacy = await refreshSitePrivacySettings();
            if (!privacy.formScanning || (await isDomainBlocked(currentDomain))) {
              const result = {
                success: false,
                filledFields: [],
                skippedFields: [],
                reason: 'blocked' as const,
              };
              await showAutofillResultFeedback(document.body, result);
              sendResponse({ ...result, error: 'autofill_blocked' });
              return;
            }

            const challenge = detectHumanVerification();
            if (challenge.detected) {
              const result = {
                success: false,
                filledFields: [],
                skippedFields: [],
                reason: 'verification_required' as const,
              };
              await showAutofillResultFeedback(document.body, result);
              sendResponse({ ...result, error: 'verification_required' });
              return;
            }

            // Same threshold as the injected field icons so the shortcut,
            // badge and on-page controls agree on autofillability.
            const form = await findSignupForm(30);
            if (!form) {
              const result = {
                success: false,
                filledFields: [],
                skippedFields: [],
                reason: 'no_form' as const,
              };
              await showAutofillResultFeedback(document.body, result);
              sendResponse({ ...result, error: 'no_form' });
              return;
            }

            // Load selected identity from storage
            const { identities = [], selectedIdentityId } = (await getStorageViaBg([
              'identities',
              'selectedIdentityId',
            ])) as {
              identities?: Array<{
                id: string;
                firstNames: string;
                lastNames: string;
                useRandomPassword: boolean;
                customPassword?: string;
                phone?: string;
                pin?: string;
                preferredEmail?: string | null;
                gender?: string | null;
                dateOfBirth?: string | null;
                country?: string | null;
              }>;
              selectedIdentityId?: string;
            };

            const reviewIdentity =
              runtimeMessage.type === 'reviewSignup' &&
              typeof runtimeMessage.identityId === 'string'
                ? runtimeMessage.identityId
                : undefined;
            const selectedIdentity = identities.find(
              (i) => i.id === (reviewIdentity ?? selectedIdentityId)
            );
            if (reviewIdentity && !selectedIdentity) {
              sendResponse({ success: false, error: 'identity_unavailable' });
              return;
            }

            // "Fill with this email" (extension UI) - when provided it takes
            // precedence over the identity profile's preferredEmail; without
            // it the fill falls back to the selected identity as before.
            const requestedEmail =
              typeof runtimeMessage.email === 'string' ? runtimeMessage.email.trim() : '';
            if (runtimeMessage.type === 'reviewSignup') {
              const success = await reviewSignupForm(
                form,
                updateAndCopyCredentials,
                selectedIdentity,
                updatePositionListeners,
                requestedEmail || undefined
              );
              const checkpoint = runtimeMessage.checkpoint;
              if (
                success &&
                checkpoint &&
                typeof checkpoint === 'object' &&
                'runId' in checkpoint &&
                typeof checkpoint.runId === 'string' &&
                'attemptId' in checkpoint &&
                typeof checkpoint.attemptId === 'string'
              )
                await completeAccountWorkflowReviewViaBg(checkpoint.runId, checkpoint.attemptId);
              sendResponse({ success });
              return;
            }
            // The external-destination warning and dry-run preview apply to
            // the shortcut too: both need the reviewed fill path.
            const smart = (await loadSmartAutofillSettingsViaBg()) as {
              dryRunPreview?: boolean;
            } | null;
            if (smart?.dryRunPreview === true || getExternalSubmitDestination(form)) {
              const success = await reviewSignupForm(
                form,
                updateAndCopyCredentials,
                selectedIdentity,
                updatePositionListeners,
                requestedEmail || undefined
              );
              sendResponse({ success, error: success ? undefined : 'fill_failed' });
              return;
            }
            const result = await fillSignupForm(
              form,
              updateAndCopyCredentials,
              selectedIdentity,
              undefined,
              { email: requestedEmail || undefined }
            );
            await showAutofillResultFeedback(form, result);
            sendResponse({
              ...result,
              error: result.success ? undefined : result.reason || 'fill_failed',
            });
          } catch (error: unknown) {
            logError('Error during signup process', error);
            sendResponse({ success: false, error: 'fill_error' });
          } finally {
            signupInFlight = false;
          }
        })();
        // The fill operation is asynchronous; keep the message channel open
        // until one of the branches above reports its actual result.
        return true;
      }

      if (runtimeMessage.type === 'fillOTP') {
        (async () => {
          try {
            const currentDomain = window.location.hostname;
            const privacy = await refreshSitePrivacySettings();
            if (!privacy.otpDetection) {
              sendResponse({ success: true, handled: false, reason: 'site_disabled' });
              return;
            }
            if (await isDomainBlocked(currentDomain)) {
              sendResponse({ success: true, handled: false, reason: 'blocked' });
              return;
            }

            let otp = typeof runtimeMessage.otp === 'string' ? runtimeMessage.otp : '';
            const offerId =
              typeof runtimeMessage.offerId === 'string' ? runtimeMessage.offerId : '';
            if (!otp && !offerId) {
              sendResponse({ success: false, handled: false, reason: 'invalid_otp' });
              return;
            }
            const sender = typeof runtimeMessage.sender === 'string' ? runtimeMessage.sender : '';
            let subject = typeof runtimeMessage.subject === 'string' ? runtimeMessage.subject : '';
            let recipient =
              typeof runtimeMessage.recipient === 'string' ? runtimeMessage.recipient : '';
            // Called only once this frame has passed every gate.
            const claimOffer = async (): Promise<boolean> => {
              if (otp) return true;
              const offer = await sendMessageViaBg<{
                otp?: string;
                subject?: string;
                recipient?: string;
              }>({ type: 'claimOtp', offerId });
              otp = offer?.otp ?? '';
              subject = offer?.subject ?? subject;
              recipient = offer?.recipient ?? recipient;
              if (!otp) sendResponse({ success: true, handled: false, reason: 'not_claimed' });
              return !!otp;
            };

            // An open wait panel is a one-shot request, but its recipient check
            // alone cannot prove that the code belongs to this page's service.
            const waitPanel = getActiveWaitOtpPanel();
            const tabRelated = isTabRelatedToOtp(currentDomain, sender);
            if (waitPanel) {
              if (!tabRelated) {
                sendResponse({ success: true, handled: false, reason: 'unrelated_tab' });
                return;
              }
              if (!(await claimOffer())) return;
              const handled = await waitPanel.notifyOtp(otp, { sender, subject, recipient });
              sendResponse({
                success: true,
                handled,
                reason: handled ? undefined : 'panel_rejected',
              });
              return;
            }

            // Verify the current site is opted-in for OTP auto-fill (defaults to off).
            // Guarded reader: a corrupt list degrades to NOT opted in - the default
            // - rather than throwing inside the fillOTP handler (a throw here was
            // caught upstream and misreported as 'fill_error'), and non-string
            // entries never survive it.
            const optInEntries = await readOtpOptInList();
            // Same normalizer + directional suffix rule as the background
            // otpOptIn gate (message-handler isOtpOptedInForContentSender):
            // an opt-in for example.com covers its subdomains; a subdomain
            // never authorizes the parent. The old exact-equality compare
            // with a broken /^www\\./ literal never stripped www at all.
            const isOptedIn = optInEntries.some((entry) =>
              hostMatchesDomainScope(currentDomain, entry)
            );
            if (!isOptedIn) {
              sendResponse({ success: true, handled: false, reason: 'not_opted_in' });
              return;
            }

            if (!tabRelated) {
              sendResponse({ success: true, handled: false, reason: 'unrelated_tab' });
              return;
            }

            if (!(await claimOffer())) return;
            const formType = detectPageFormType();
            const filled = await fillOtp(otp);
            if (filled) void completeOtpUseViaBg(otp, recipient, 'otp.filled', formType);
            sendResponse({ success: true, handled: filled });
          } catch (error: unknown) {
            logError('Error filling OTP', error);
            sendResponse({ success: false, handled: false, reason: 'fill_failed' });
          }
        })();
        return true;
      }

      if (runtimeMessage.type === 'ping') {
        sendResponse({ ok: true });
        return true;
      }

      // Diagnostics (dev builds): hand the tab's perf marks to the SW so the
      // report can merge every context into one view.
      if (runtimeMessage.type === 'collectPerfMarks') {
        void (async () => {
          try {
            const { getPerfReport, getMessageCountReport } = await import(
              '@/utils/perf/perf-marks.js'
            );
            sendResponse({ ok: true, marks: getPerfReport(), counts: getMessageCountReport() });
          } catch {
            sendResponse({ ok: false });
          }
        })();
        return true;
      }

      if (runtimeMessage.type === 'checkFormDetected') {
        if (!hasAuthSurface() && !autoFillButtonsInjected.value) {
          // The first reply wins for the whole tab: child frames without a
          // surface stay silent and the top frame answers late.
          if (!isTopFrame) return false;
          setTimeout(() => {
            sendResponse({
              formDetected: false,
              verificationRequired: detectHumanVerification().detected,
            });
          }, NO_SURFACE_REPLY_DELAY_MS);
          return true;
        }
        (async () => {
          try {
            const privacy = await refreshSitePrivacySettings();
            if (!privacy.formScanning) {
              sendResponse({ formDetected: false, disabled: true });
              sendFormPresence(false);
              return;
            }
            // A blocked site must not advertise autofill availability through
            // the background AF badge or diagnostics form check.
            if (await isDomainBlocked(window.location.hostname)) {
              sendResponse({ formDetected: false, blocked: true });
              return;
            }
            // Align with the injected controls (field icons use minScore 30).
            const form = await findSignupForm(30);
            const detected = !!form;
            sendResponse({
              formDetected: detected,
              verificationRequired: detectHumanVerification().detected,
            });
            // Best-effort presence ping - the bridge logs and swallows failures.
            sendFormPresence(detected);
          } catch (error: unknown) {
            logError('Error checking whether a signup form is present', error);
            sendResponse({ formDetected: false });
          }
        })();
        return true;
      }

      if (runtimeMessage.type === 'rescanForms') {
        if (!hasAuthSurface() && !autoFillButtonsInjected.value) return false;
        (async () => {
          try {
            clearInjectedUi();
            const privacy = await refreshSitePrivacySettings();
            if (!privacy.formScanning) {
              sendResponse({ ok: true, formDetected: false, disabled: true });
              sendFormPresence(false);
              return;
            }
            if (await isDomainBlocked(window.location.hostname)) {
              sendResponse({ ok: true, formDetected: false, blocked: true });
              return;
            }
            await scanForFormsAndInjectButtons();
            const form = await findSignupForm(30);
            sendResponse({ ok: true, formDetected: !!form });
            // Best-effort presence ping - the bridge logs and swallows failures.
            sendFormPresence(!!form);
          } catch (error: unknown) {
            logError('rescanForms failed', error);
            sendResponse({ ok: false, formDetected: false });
          }
        })();
        return true;
      }

      if (runtimeMessage.type === 'refillSavedLogin') {
        // Child frames of another site, or without a form, stay silent so they
        // cannot report failure for the frame that fills.
        const target = (runtimeMessage as { credential?: { domain?: unknown } }).credential?.domain;
        if (
          !isTopFrame &&
          (!hasAuthOrFormSurface() ||
            typeof target !== 'string' ||
            !hostMatchesDomainScope(window.location.hostname, target))
        ) {
          return false;
        }
        (async () => {
          try {
            const cred = (
              runtimeMessage as { credential?: Record<string, string | null | undefined> }
            ).credential;
            if (!cred) {
              sendResponse({ success: false });
              return;
            }
            if (
              typeof cred.domain !== 'string' ||
              !hostMatchesDomainScope(window.location.hostname, cred.domain)
            ) {
              // Broadcast message: do not beat a matching child frame's answer.
              if (window.frames.length > 0) {
                await new Promise((resolve) => setTimeout(resolve, REFILL_MISMATCH_DELAY_MS));
              }
              sendResponse({ success: false, error: 'credential_domain_mismatch' });
              return;
            }
            const privacy = await refreshSitePrivacySettings();
            if (!privacy.formScanning || (await isDomainBlocked(window.location.hostname))) {
              sendResponse({ success: false, error: 'autofill_blocked' });
              return;
            }
            const form = await findSignupForm(30);
            if (!form) {
              sendResponse({ success: false, error: 'no_form' });
              return;
            }
            const result = await fillSignupForm(form, async () => {}, undefined, {
              email: String(cred.email || ''),
              password: String(cred.password || ''),
              username: (cred.username as string | null | undefined) ?? null,
              name: (cred.name as string | null | undefined) ?? null,
              phone: (cred.phone as string | null | undefined) ?? null,
              website: (cred.website as string | null | undefined) ?? null,
            });
            await showAutofillResultFeedback(form, result);
            sendResponse({
              ...result,
              error: result.success ? undefined : result.reason || 'fill_failed',
            });
          } catch (e) {
            logError('refillSavedLogin error', e);
            sendResponse({ success: false });
          }
        })();
        return true;
      }

      if (runtimeMessage.type === 'autofillBlocklistChanged') {
        window.dispatchEvent(new CustomEvent('autofill-blocklist-changed'));
        void (async () => {
          try {
            const currentDomain = window.location.hostname;
            const blocked = await isDomainBlocked(currentDomain);
            if (blocked) {
              // Remove any injected buttons if domain was just blocked
              clearInjectedUi();
            } else {
              // Re-scan and inject buttons if domain was just unblocked
              clearInjectedUi();
              scheduleScan(0);
            }
          } catch (error: unknown) {
            logError('Failed to apply autofill blocklist update', error);
          }
        })();
        // Fire-and-forget: no response is produced, so do NOT return true
        // (keeps the channel open and hangs the background's awaited
        // tabs.sendMessage while the tab stays alive).
        return false;
      }

      if (runtimeMessage.type === 'sitePrivacySettingsChanged') {
        invalidateSitePrivacySettingsCache();
        invalidateCachedSitePrivacySettings();
        window.dispatchEvent(new CustomEvent('site-privacy-settings-changed'));
        void (async () => {
          const privacy = await refreshSitePrivacySettings();
          if (!privacy.otpDetection) {
            stopMultiStepOtpWatch();
            dismissWaitOtpPanel();
          }
          if (!privacy.formScanning) {
            clearInjectedUi();
            scanForDisposableHints();
            sendFormPresence(false);
          } else {
            scheduleScan(0);
            scheduleDisposableScan();
          }
        })();
        return false;
      }
    }
    browser.runtime.onMessage.addListener(handleRuntimeMessage);
    return () => browser.runtime.onMessage.removeListener(handleRuntimeMessage);
  }

  const stopRuntimeMessages = subscribeRuntimeMessages();
  const stopWatchingAddresses = watchTypedAddresses();
  const unwatchWebsiteAutofill = watchWebsiteAutofillShutdown(() => {
    reportFormPresence(false);
    teardown();
  });
}
