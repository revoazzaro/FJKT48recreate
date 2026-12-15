import type { PushSubscription } from 'web-push'

const KV_SUBS_KEY = 'subscriptions:all'

export default defineEventHandler(async (event) => {
  const body = await readBody<{ endpoint?: string }>(event)

  if (!body?.endpoint) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Endpoint wajib diisi',
    })
  }

  const storage = useStorage('kv')
  const existingSubs = (await storage.getItem<PushSubscription[]>(KV_SUBS_KEY)) || []
  const filteredSubs = existingSubs.filter((item) => item.endpoint !== body.endpoint)

  if (filteredSubs.length !== existingSubs.length) {
    await storage.setItem(KV_SUBS_KEY, filteredSubs)
  }

  return {
    status: true,
    total_subscribers: filteredSubs.length,
    message: 'Langganan notifikasi dihentikan',
  }
})