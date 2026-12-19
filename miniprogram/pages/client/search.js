const clientCart = require('../../utils/clientCart')
const clientCache = require('../../utils/clientCache')
const clientImage = require('../../utils/clientImage')
const { clampQuantity } = require('../../utils/quantity')

const SEARCH_CACHE_KEY = 'searchResults:v2'
const SEARCH_CACHE_TTL = 3 * 60 * 1000
const SEARCH_CACHE_MAX = 8

function normalizeKeyword(value) {
  return String(value || '').trim().toLowerCase()
}

function readSearchCache(keyword) {
  const store = clientCache.get(SEARCH_CACHE_KEY)
  const entry = store && store[keyword]
  if (!entry || !Array.isArray(entry.items) || entry.expireAt <= Date.now()) return null
  return entry.items
}

function writeSearchCache(keyword, items) {
  const store = clientCache.get(SEARCH_CACHE_KEY) || {}
  const now = Date.now()
  const next = {}
  Object.keys(store).forEach(key => {
    if (key !== keyword && store[key] && store[key].expireAt > now) next[key] = store[key]
  })
  next[keyword] = { items, expireAt: now + SEARCH_CACHE_TTL }
  const keys = Object.keys(next)
  while (keys.length > SEARCH_CACHE_MAX) delete next[keys.shift()]
  clientCache.set(SEARCH_CACHE_KEY, next, SEARCH_CACHE_TTL * 2)
}

Page({
  data: {
    keyword: '',
    results: [],
    hasSearched: false,
    isLoading: false,
    errorMessage: ''
  },

  onInput(event) {
    this.setData({ keyword: event.detail.value })
  },

  clearKeyword() {
    this.setData({ keyword: '' })
  },

  doSearch() {
    const keyword = String(this.data.keyword || '').trim()
    if (!keyword) {
      wx.showToast({ title: '请输入查询关键词', icon: 'none' })
      return
    }
    if (this.data.isLoading) return

    const cacheKey = normalizeKeyword(keyword)
    const cached = readSearchCache(cacheKey)
    const cachedResults = cached ? cached.map(item => ({ ...item, quantity: 1 })) : null

    this.setData({
      isLoading: true,
      hasSearched: true,
      errorMessage: '',
      results: cachedResults || []
    })
    wx.cloud.callFunction({
      name: 'clientSearchQuote',
      data: { keyword }
    }).then(response => {
      const result = response && response.result
      if (!result || result.code !== 200) {
        throw new Error((result && result.msg) || '查询失败')
      }
      const list = (result.data || []).map(item => {
        const rawOe = Array.isArray(item.oe_list) && item.oe_list.length
          ? item.oe_list
          : (item.oe_no || [])
        const oeList = Array.isArray(rawOe)
          ? rawOe.map(value => String(value).trim()).filter(Boolean)
          : String(rawOe).split(/[,，\s]+/).filter(Boolean)
        const images = Array.isArray(item.images) ? item.images : []
        const originalCover = images[0] || '/images/default-product.png'
        return {
          ...item,
          oeList,
          visibleOeList: oeList.slice(0, 3),
          moreOeCount: Math.max(oeList.length - 3, 0),
          originalCover,
          coverImage: clientImage.forThumb(originalCover),
          quantity: 1
        }
      })
      this.setData({ results: list })
      writeSearchCache(cacheKey, list)
      if (!list.length) wx.showToast({ title: '未找到相关配件', icon: 'none' })
    }).catch(error => {
      console.error('[client/search] 查询失败:', error)
      if (cachedResults && cachedResults.length) {
        wx.showToast({ title: '已展示缓存结果，请稍后刷新', icon: 'none' })
      } else {
        this.setData({ results: [], errorMessage: error.message || '查询失败' })
      }
    }).finally(() => {
      this.setData({ isLoading: false })
    })
  },

  openDetail(event) {
    const productId = event.currentTarget.dataset.id
    if (!productId) return
    wx.navigateTo({ url: `/pages/client/detail?id=${encodeURIComponent(productId)}` })
  },

  changeQuantity(event) {
    const index = Number(event.currentTarget.dataset.index)
    const step = Number(event.currentTarget.dataset.step)
    const item = this.data.results[index]
    if (!item) return
    const next = clampQuantity(clampQuantity(item.quantity) + step)
    this.setData({ [`results[${index}].quantity`]: next })
  },

  onQuantityInput(event) {
    const index = Number(event.currentTarget.dataset.index)
    if (!this.data.results[index]) return
    this.setData({ [`results[${index}].quantity`]: event.detail.value })
  },

  onQuantityBlur(event) {
    const index = Number(event.currentTarget.dataset.index)
    if (!this.data.results[index]) return
    this.setData({ [`results[${index}].quantity`]: clampQuantity(event.detail.value) })
  },

  addToCart(event) {
    const index = Number(event.currentTarget.dataset.index)
    const item = this.data.results[index]
    if (!item || this.addingProductId) return
    this.addingProductId = item._id
    const quantity = clampQuantity(item.quantity)
    clientCart.addProduct(item._id, quantity).then(result => {
      const tabbar = this.selectComponent('#client-tabbar')
      if (tabbar) tabbar.setCartCount(result.count)
      this.setData({ [`results[${index}].quantity`]: 1 })
      wx.showToast({ title: '已加入购物车', icon: 'success' })
    }).catch(error => {
      wx.showToast({ title: error.message || '加购失败', icon: 'none' })
    }).finally(() => { this.addingProductId = '' })
  },

  noop() {},

  previewImage(event) {
    const index = Number(event.currentTarget.dataset.index)
    const item = this.data.results[index]
    if (!item) return
    const images = Array.isArray(item.images) ? item.images : []
    if (!images.length) return
    wx.previewImage({ current: images[0], urls: images })
  },

  onImageError(event) {
    const index = Number(event.currentTarget.dataset.index)
    const item = this.data.results[index]
    if (!item) return
    if (item.originalCover && item.coverImage !== item.originalCover) {
      this.setData({ [`results[${index}].coverImage`]: item.originalCover })
      return
    }
    this.setData({ [`results[${index}].coverImage`]: '/images/default-product.png' })
  }
})
