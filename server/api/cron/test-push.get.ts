import { sendWebPush, WebPushSubscription } from "~~/server/utils/webpush"

const KV_SUBS_KEY = 'subscriptions:all'

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig()
  const query = getQuery(event)
  const headerSecret = getHeader(event, 'x-cron-secret')

  if (
    config.cronSecret &&
    headerSecret !== config.cronSecret &&
    query.secret !== config.cronSecret
  ) {
    throw createError({
      statusCode: 401,
      statusMessage: 'Unauthorized Test Push Request',
    })
  }

  try {
    const vapidSubject = String(config.vapidSubject || '').trim()
    const vapidPublicKey = String(config.public.vapidPublicKey || '').trim()
    const vapidPrivateKey = String(config.vapidPrivateKey || '').trim()

    if (!vapidSubject || !vapidPublicKey || !vapidPrivateKey) {
      throw new Error('VAPID Keys belum terbaca di environment variables.')
    }

    const storage = useStorage('kv')
    const subscriptions = (await storage.getItem<WebPushSubscription[]>(KV_SUBS_KEY)) || []

    if (subscriptions.length === 0) {
      return {
        status: false,
        message: 'Belum ada perangkat terdaftar di subscriptions:all.',
      }
    }

    const platformParam = String(query.platform || 'idn').toLowerCase()
    const customMember = query.member as string | undefined
    const customTitle = query.title as string | undefined
    const testPayloads: string[] = []

    if (platformParam === 'showroom' || platformParam === 'both') {
      const srMember = customMember || 'Marsha JKT48'
      testPayloads.push(
        JSON.stringify({
          title: `🔴 [TEST] ${srMember} Live di Showroom!`,
          body: customTitle || `Yuk tonton live Showroom ${srMember} sekarang!`,
          icon: '/favicon.ico',
          tag: `test-showroom-${Date.now()}`,
          url: '/live',
        })
      )
    }

    if (platformParam === 'idn' || platformParam === 'both') {
      const idnMember = customMember || 'Freya JKT48'
      testPayloads.push(
        JSON.stringify({
          title: `🔴 [TEST] ${idnMember} Live di IDN Live!`,
          body: customTitle || `Yuk tonton live IDN Live ${idnMember} sekarang!`,
          icon: '/favicon.ico',
          tag: `test-idn-${Date.now()}`,
          url: '/live',
        })
      )
    }

    let sentCount = 0
    const expiredEndpoints = new Set<string>()

    for (const payload of testPayloads) {
      await Promise.allSettled(
        subscriptions.map(async (sub) => {
          if (!sub || expiredEndpoints.has(sub.endpoint)) return
          try {
            await sendWebPush(sub, payload, {
              subject: vapidSubject,
              publicKey: vapidPublicKey,
              privateKey: vapidPrivateKey,
            })
            sentCount++
          } catch (err: any) {
            if (err.statusCode === 410 || err.statusCode === 404) {
              expiredEndpoints.add(sub.endpoint)
            }
          }
        })
      )
    }

    if (expiredEndpoints.size > 0) {
      const validSubs = subscriptions.filter((sub) => !expiredEndpoints.has(sub.endpoint))
      await storage.setItem(KV_SUBS_KEY, validSubs)
    }

    return {
      status: true,
      platform_tested: platformParam,
      total_subscribers: subscriptions.length - expiredEndpoints.size,
      sent: sentCount,
      cleaned_expired: expiredEndpoints.size,
    }
  } catch (error: any) {
    setResponseStatus(event, 500)
    return {
      status: false,
      error_detail: error?.message || String(error),
    }
  }
})