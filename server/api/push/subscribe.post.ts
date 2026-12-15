import type { PushSubscription } from 'web-push'

const KV_SUBS_KEY = 'subscriptions:all'

export default defineEventHandler(async (event) => {
  const subscription = await readBody<PushSubscription>(event)

  if (!subscription || !subscription.endpoint || !subscription.keys?.p256dh || !subscription.keys?.auth) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Payload subscription tidak valid',
    })
  }

  const storage = useStorage('kv')
  const existingSubs = (await storage.getItem<PushSubscription[]>(KV_SUBS_KEY)) || []

  const index = existingSubs.findIndex((item) => item.endpoint === subscription.endpoint)
  if (index !== -1) {
    existingSubs[index] = subscription
  } else {
    existingSubs.push(subscription)
  }

  await storage.setItem(KV_SUBS_KEY, existingSubs)

  return {
    status: true,
    total_subscribers: existingSubs.length,
    message: 'Berhasil berlangganan notifikasi',
  }
})