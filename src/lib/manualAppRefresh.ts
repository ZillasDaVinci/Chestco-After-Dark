// A manual refresh must work even when release metadata or the network is unavailable.
type RefreshOptions = {
  online: boolean;
  updateServiceWorker: () => Promise<void>;
  reload: () => void;
  timeoutMs?: number;
};

export async function refreshCurrentApp({
  online,
  updateServiceWorker,
  reload,
  timeoutMs = 2500,
}: RefreshOptions): Promise<void> {
  if (online) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        updateServiceWorker(),
        new Promise<void>((resolve) => { timer = setTimeout(resolve, timeoutMs); }),
      ]);
    } catch {
      // A failed update check must not prevent an ordinary page refresh.
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  }
  reload();
}
