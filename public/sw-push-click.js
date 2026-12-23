// Handles immediate SW activation on iOS/desktop updates and native OS/PWA push notification clicks.
self.addEventListener('message', function (event) {
  if (event && event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  var data = (event.notification && event.notification.data) || {};
  var campaignId = typeof data.campaignId === 'string' ? data.campaignId : '';
  var targetPath = campaignId
    ? '/?openNotifications=1&campaignId=' + encodeURIComponent(campaignId)
    : '/?openNotifications=1';
  var targetUrl = new URL(targetPath, self.location.origin).href;

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then(function (clientList) {
        for (var i = 0; i < clientList.length; i++) {
          var client = clientList[i];
          if (client && 'focus' in client) {
            try {
              client.postMessage({
                type: 'CHESTCO_OPEN_NOTIFICATION_CENTER',
                campaignId: campaignId,
              });
            } catch (_) {
              // ignore postMessage restrictions
            }
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      })
  );
});
