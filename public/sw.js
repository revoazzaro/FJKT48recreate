self.addEventListener('push', (event) => {
  if (!event.data) return

  const data = event.data.json()

  event.waitUntil(
    self.registration.showNotification(data.title || 'JKT48 Live!', {
      body: data.body || 'Member sedang melakukan live streaming!',
      icon: data.icon || '/favicon.ico',
      badge: '/favicon.ico',
      image: data.image || undefined,
      tag: data.tag || 'jkt48-live',
      renotify: false,
      data: {
        url: data.url || '/live',
      },
    })
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const targetPath = event.notification.data?.url || '/live'
  const fullUrl = new URL(targetPath, self.location.origin).href

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url === fullUrl && 'focus' in client) {
          return client.focus()
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(fullUrl)
      }
    })
  )
})