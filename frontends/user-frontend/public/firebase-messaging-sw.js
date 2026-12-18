// Display only a generic message on the lock screen.
self.addEventListener("push", (event) => {
  event.waitUntil(
    self.registration.showNotification("CF TradeX", {
      body: "Open your workspace to review a notification.",
      icon: "/cx/CX-app-192.png",
    }),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow("/dashboard/notifications"));
});
