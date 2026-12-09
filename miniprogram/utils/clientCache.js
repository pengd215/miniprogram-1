const PREFIX = 'clientCache:'
const DEFAULT_TTL = 5 * 60 * 1000

function get(key) {
  try {
    const record = wx.getStorageSync(PREFIX + key)
    if (!record || !record.expireAt || record.expireAt <= Date.now()) {
      if (record) wx.removeStorageSync(PREFIX + key)
      return null
    }
    return record.value
  } catch (error) {
    console.warn('[clientCache] 读取缓存失败:', error)
    return null
  }
}

function set(key, value, ttl) {
  try {
    wx.setStorageSync(PREFIX + key, {
      value,
      expireAt: Date.now() + (ttl || DEFAULT_TTL)
    })
  } catch (error) {
    console.warn('[clientCache] 写入缓存失败:', error)
  }
}

function remove(key) {
  try {
    wx.removeStorageSync(PREFIX + key)
  } catch (error) {
    console.warn('[clientCache] 删除缓存失败:', error)
  }
}

module.exports = { get, set, remove }
