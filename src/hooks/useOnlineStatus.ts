import {useCallback, useEffect, useState} from 'react';

export interface ServiceReadinessReport {
  isOnline: boolean;
  serviceWorkerReady: boolean;
  onlineApiReady: boolean;
  geminiConfigured: boolean;
  checkedAt: string | null;
}

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}

export function useOfflineReadiness() {
  const isOnline = useOnlineStatus();
  const [report, setReport] = useState<ServiceReadinessReport>({
    isOnline,
    serviceWorkerReady: false,
    onlineApiReady: false,
    geminiConfigured: false,
    checkedAt: null,
  });

  const refresh = useCallback(async () => {
    let swReady = false;
    if ('serviceWorker' in navigator) {
      try {
        const reg = await navigator.serviceWorker.getRegistration();
        swReady = Boolean(reg?.active || navigator.serviceWorker.controller);
      } catch {
        swReady = false;
      }
    }

    let onlineApiReady = false;
    let geminiConfigured = false;
    try {
      const res = await fetch('/api/health', {cache: 'no-store'});
      if (res.ok) {
        const data = (await res.json()) as {ok?: boolean; geminiConfigured?: boolean};
        onlineApiReady = Boolean(data.ok);
        geminiConfigured = Boolean(data.geminiConfigured);
      }
    } catch {
      onlineApiReady = false;
      geminiConfigured = false;
    }

    setReport({
      isOnline: navigator.onLine,
      serviceWorkerReady: swReady,
      onlineApiReady,
      geminiConfigured,
      checkedAt: new Date().toISOString(),
    });
  }, []);

  useEffect(() => {
    void refresh();
  }, [isOnline, refresh]);

  return {
    report: {...report, isOnline},
    refresh,
  };
}
