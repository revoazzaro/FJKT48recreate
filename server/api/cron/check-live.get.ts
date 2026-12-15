import { useRequestFetch } from 'nuxt/app'
import * as webpushPkg from 'web-push'
import type { PushSubscription } from 'web-push'

const webpush = (webpushPkg as any).default || webpushPkg

const KV_SUBS_KEY = 'subscriptions:all'
const BATCH_SIZE = 20

interface LiveStreamItem {
  platform: 'idn' | 'showroom'
  user: {
    id: string
    name: string
    username: string
    avatar: string
  }
  image: string
  stream_url: string
  title: string
  slug: string
  view_count: number
  live_at: string | null
}

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = []
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size))
  }
  return chunks
}

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig()
  const query = getQuery(event)
  const headerSecret = getHeader(event, 'x-cron-secret')

  if (
    config.cronSecret &&
    headerSecret !== config.cronSecret &&
    query.secret !== config.cronSecret
  ) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized Cron Request' })
  }

  try {
    const vapidSubject = String(config.vapidSubject || '').trim()
    const vapidPublicKey = String(config.public.vapidPublicKey || '').trim()
    const vapidPrivateKey = String(config.vapidPrivateKey || '').trim()

    if (!vapidSubject || !vapidPublicKey || !vapidPrivateKey) {
      throw new Error(
        `VAPID Keys belum terbaca di Cloudflare Pages (subject: ${Boolean(vapidSubject)}, pub: ${Boolean(vapidPublicKey)}, priv: ${Boolean(vapidPrivateKey)})`
      )
    }

    webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey)

    const storage = useStorage('kv')
    const requestFetch = useRequestFetch()

    const [idnRes, showroomRes] = await Promise.allSettled([
      requestFetch<{ status: boolean; live_count: number; data: LiveStreamItem[] }>('/api/idn-live'),
      requestFetch<{ status: boolean; live_count: number; data: LiveStreamItem[] }>('/api/showroom-live'),
    ])

    const idnLives = idnRes.status === 'fulfilled' ? idnRes.value?.data || [] : []
    const showroomLives = showroomRes.status === 'fulfilled' ? showroomRes.value?.data || [] : []
    const allActiveLives = [...idnLives, ...showroomLives]

    if (allActiveLives.length === 0) {
      return {
        status: true,
        message: 'Tidak ada member yang sedang live di IDN maupun Showroom',
      }
    }

    const newLives: Array<LiveStreamItem & { uniqueSessionKey: string }> = []

    for (const live of allActiveLives) {
      if (!live.slug) continue

      const sessionIdentifier =
        live.platform === 'showroom'
          ? `${live.slug}-${live.live_at || 'active'}`
          : live.slug

      const kvNotifiedKey = `notified:${live.platform}:${sessionIdentifier}`
      const isAlreadySent = await storage.getItem(kvNotifiedKey)

      if (!isAlreadySent) {
        newLives.push({
          ...live,
          uniqueSessionKey: kvNotifiedKey,
        })
      }
    }

    if (newLives.length === 0) {
      return {
        status: true,
        checked_idn: idnLives.length,
        checked_showroom: showroomLives.length,
        message: 'Semua sesi live aktif sudah dikirim notifikasinya sebelumnya',
      }
    }

    // 4. Baca daftar subscriber dari KV
    const subscriptions = (await storage.getItem<PushSubscription[]>(KV_SUBS_KEY)) || []
    if (subscriptions.length === 0) {
      return {
        status: true,
        new_lives_detected: newLives.map((l) => `${l.user.name} (${l.platform})`),
        message: 'Belum ada perangkat yang terdaftar di subscriptions:all',
      }
    }

    const batches = chunkArray(subscriptions, BATCH_SIZE)
    const expiredEndpoints = new Set<string>()
    let sentCount = 0
    const notifiedMembers: string[] = []

    for (const live of newLives) {
      const platformName = live.platform === 'idn' ? 'IDN Live' : 'Showroom'

      const payload = JSON.stringify({
        title: `🔴 ${live.user.name} Live di ${platformName}!`,
        body:
          live.title && live.title !== '-' && live.title !== live.user.name
            ? live.title
            : `Yuk tonton live ${platformName} ${live.user.name} sekarang!`,
        icon: live.user.avatar || '/favicon.ico',
        image: live.image || undefined,
        tag: `${live.platform}-${live.slug}`,
        url: '/live',
      })

      for (const batch of batches) {
        await Promise.allSettled(
          batch.map(async (sub) => {
            if (expiredEndpoints.has(sub.endpoint)) return
            try {
              await webpush.sendNotification(sub, payload)
              sentCount++
            } catch (err: any) {
              if (err.statusCode === 410 || err.statusCode === 404) {
                expiredEndpoints.add(sub.endpoint)
              }
            }
          })
        )
      }

      await storage.setItem(live.uniqueSessionKey, true, { ttl: 21600 })
      notifiedMembers.push(`${live.user.name} (${platformName})`)
    }

    if (expiredEndpoints.size > 0) {
      const validSubs = subscriptions.filter((sub) => !expiredEndpoints.has(sub.endpoint))
      await storage.setItem(KV_SUBS_KEY, validSubs)
    }

    return {
      status: true,
      checked_idn: idnLives.length,
      checked_showroom: showroomLives.length,
      notified_members: notifiedMembers,
      total_subscribers: subscriptions.length - expiredEndpoints.size,
      notifications_sent: sentCount,
      cleaned_expired: expiredEndpoints.size,
    }
  } catch (error: any) {
    console.error('Check Live Cron Error:', error)
    setResponseStatus(event, 500)
    return {
      status: false,
      error_detail: error?.message || String(error),
      stack: error?.stack?.split('\n').slice(0, 3),
    }
  }
})