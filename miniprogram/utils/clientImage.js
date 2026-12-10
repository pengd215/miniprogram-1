const CDN_SUFFIX = '.tcb.qcloud.la'
const QUALITY = 78

function toCdnUrl(source) {
  if (!source || typeof source !== 'string') return source
  if (!source.startsWith('cloud://')) return source
  const match = source.match(/^cloud:\/\/([^/]+)\/(.+)$/)
  if (!match) return source
  const host = match[1]
  const dot = host.indexOf('.')
  if (dot < 0) return source
  const bucket = host.slice(dot + 1)
  return `https://${bucket}${CDN_SUFFIX}/${match[2]}`
}

function processImage(source, width) {
  const url = toCdnUrl(source)
  if (!url || typeof url !== 'string') return url
  if (!/^https?:\/\//.test(url)) return url
  if (!/tcb\.qcloud\.la|myqcloud\.com|cos\./i.test(url)) return url
  if (/imageMogr2/i.test(url)) return url
  const rule = `imageMogr2/thumbnail/${width}x/format/webp/rquality/${QUALITY}`
  return `${url}${url.includes('?') ? '&' : '?'}${rule}`
}

function forCard(source) {
  return processImage(source, 480)
}

function forThumb(source) {
  return processImage(source, 320)
}

function forDetail(source) {
  return processImage(source, 1080)
}

module.exports = { toCdnUrl, processImage, forCard, forThumb, forDetail }
