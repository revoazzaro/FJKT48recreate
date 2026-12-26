export default defineEventHandler(async (event) => {
  const query = getQuery(event)
  const targetUrl = String(query.url || '').trim()

  if (!targetUrl || !targetUrl.startsWith('https://')) {
    throw createError({ statusCode: 400, statusMessage: 'URL stream tidak valid' })
  }

  const allowedHosts = ['playback.live-video.net', 'live-video.net', 'idn.app']
  const parsedUrl = new URL(targetUrl)
  const isAllowed = allowedHosts.some(
    (host) => parsedUrl.hostname === host || parsedUrl.hostname.endsWith(`.${host}`)
  )
  if (!isAllowed) {
    throw createError({ statusCode: 403, statusMessage: 'Domain tidak diizinkan' })
  }

  const upstream = await fetch(targetUrl, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      Referer: 'https://www.idn.app/',
      Origin: 'https://www.idn.app',
    },
  })

  if (!upstream.ok) {
    throw createError({
      statusCode: upstream.status,
      statusMessage: `Gagal memuat stream: ${upstream.statusText}`,
    })
  }

  setResponseHeaders(event, {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Cache-Control': 'no-cache, no-store, must-revalidate',
  })

  const contentType = upstream.headers.get('content-type') || ''
  const isPlaylist =
    targetUrl.includes('.m3u8') ||
    contentType.includes('mpegurl') ||
    contentType.includes('m3u8')

  if (isPlaylist) {
    const manifest = await upstream.text()
    const baseUrl = new URL('.', targetUrl)

    const rewritten = manifest
      .split('\n')
      .map((line) => {
        const trimmed = line.trim()
        if (!trimmed) return line

        if (trimmed.startsWith('#')) {
          return line.replace(/URI="([^"]+)"/g, (_, uri) => {
            const absUrl = new URL(uri, baseUrl).href
            return `URI="/api/hls-proxy?url=${encodeURIComponent(absUrl)}"`
          })
        }

        const absUrl = new URL(trimmed, baseUrl).href
        return `/api/hls-proxy?url=${encodeURIComponent(absUrl)}`
      })
      .join('\n')

    setResponseHeader(event, 'Content-Type', 'application/vnd.apple.mpegurl')
    return rewritten
  }

  setResponseHeader(
    event,
    'Content-Type',
    contentType || 'video/mp2t'
  )
  return new Uint8Array(await upstream.arrayBuffer())
})
