async function start() {
  const dictionaries = (await (await fetch('./copy.json')).json()) as Record<
    string,
    Record<string, string>
  >;
  const language =
    Object.keys(dictionaries).find((code) => navigator.language.startsWith(code)) ?? 'en';
  const copy = dictionaries[language];
  document.documentElement.lang = language;
  document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
  const button = document.querySelector('button');
  const result = document.querySelector('[role="status"]');
  if (!button || !result) return;
  const challenge = location.hash.slice(1);
  history.replaceState(null, '', location.pathname + location.search);
  button.textContent = copy.verify;
  if (!/^[a-f0-9-]{36}$/.test(challenge)) {
    result.textContent = copy.failed;
    return;
  }
  button.disabled = false;
  button.onclick = async () => {
    button.disabled = true;
    try {
      const response = await fetch('/api/demo-mail/magic', {
        method: 'POST',
        body: challenge,
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) throw new Error('demo-link-verification-failed');
      result.textContent = copy.verified;
      button.remove();
    } catch {
      result.textContent = copy.failed;
      button.disabled = false;
    }
  };
}
void start();
