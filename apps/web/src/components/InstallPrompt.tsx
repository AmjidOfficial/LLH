import { useEffect, useState } from 'react';
import { Icon } from './Icons';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const DISMISS_KEY = 'llh-install-dismissed-at';
const SNOOZE_MS = 14 * 24 * 60 * 60 * 1000;

function dismissedRecently() {
  try {
    return Date.now() - Number(localStorage.getItem(DISMISS_KEY) ?? 0) < SNOOZE_MS;
  } catch {
    return false;
  }
}

export function InstallPrompt() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [iosHint, setIosHint] = useState(false);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    if (dismissedRecently()) {
      setHidden(true);
      return;
    }
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as unknown as { standalone?: boolean }).standalone === true;
    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
    if (isIos && !standalone) setIosHint(true);

    const onPrompt = (event: Event) => {
      event.preventDefault();
      setDeferred(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setDeferred(null);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (hidden || (!deferred && !iosHint)) return null;

  const dismiss = () => {
    setHidden(true);
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // storage may be unavailable in private mode; the bar still hides for this visit
    }
  };

  const install = async () => {
    if (!deferred) return;
    await deferred.prompt();
    const choice = await deferred.userChoice;
    setDeferred(null);
    if (choice.outcome === 'dismissed') dismiss();
  };

  return (
    <div className="install-bar" role="dialog" aria-label="Install the Legacy Leather House app">
      <img src="/brand/icon-192.jpg" alt="" width={40} height={40} />
      <div className="install-bar__copy">
        <strong>Install Legacy Leather House</strong>
        <span>
          {iosHint ? 'Tap Share, then “Add to Home Screen”.' : 'Keep the atelier one tap away on your home screen.'}
        </span>
      </div>
      {deferred && (
        <button type="button" className="btn btn--gold btn--sm" onClick={install}>
          Install
        </button>
      )}
      <button type="button" className="icon-btn" aria-label="Dismiss install prompt" onClick={dismiss}>
        <Icon name="close" />
      </button>
    </div>
  );
}
