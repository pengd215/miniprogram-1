const clientCart = require('../../utils/clientCart')
const clientCache = require('../../utils/clientCache')
const clientImage = require('../../utils/clientImage')
const { clampQuantity } = require('../../utils/quantity')

const SHOWCASE_CACHE_KEY = 'showcase:v2'
const SHOWCASE_CACHE_TTL = 10 * 60 * 1000

function shuffle(list) {
  const items = list.slice()
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    const temp = items[i]
    items[i] = items[j]
    items[j] = temp
  }
  return items
}

function hasImage(item) {
  return Array.isArray(item.images) && item.images.some(image => typeof image === 'string' && image.trim())
}

Page({
  data: {
    products: [],
    isLoading: false,
    hasMore: true,
    hasLoaded: false,
    loadError: false,
    offset: 0,
    quantityModalVisible: false,
    quantityProduct: null,
    quantityDraft: '1',
    addingToCart: false
  },

  onLoad() {
    const cached = clientCache.get(SHOWCASE_CACHE_KEY)
    if (cached && Array.isArray(cached.products) && cached.products.length) {
      this.setData({
        products: shuffle(cached.products),
        offset: Number(cached.offset) || 0,
        hasMore: cached.hasMore !== false,
        hasLoaded: true
      })
      this.loadProducts(true, { keepProducts: true })
      return
    }
    this.loadProducts(true)
  },

  onShow() {
    if (this.data.hasLoaded && this.data.products.length > 1 && !this.data.isLoading) {
      this.setData({ products: shuffle(this.data.products) })
    }
  },

  onPullDownRefresh() {
    this.loadProducts(true, { keepProducts: this.data.products.length > 0 }).finally(() => wx.stopPullDownRefresh())
  },

  onReachBottom() {
    if (this.data.hasMore && !this.data.isLoading) this.loadProducts(false)
  },

  loadProducts(reset, options) {
    if (this.data.isLoading) return Promise.resolve()
    const keepProducts = Boolean(options && options.keepProducts)
    const offset = reset ? 0 : this.data.offset
    this.setData({
      isLoading: true,
      loadError: false,
      ...(reset && !keepProducts ? { products: [], offset: 0, hasMore: true, hasLoaded: false } : {})
    })

    return wx.cloud.callFunction({
      name: 'clientListProducts',
      data: { action: 'showcase', offset, pageSize: 8 }
    }).then(response => {
      const result = response && response.result
      if (!result || !result.success) throw new Error((result && result.message) || '商品加载失败')
      const mappedItems = result.items
        .filter(hasImage)
        .map(item => {
          const originalImage = item.images.find(image => typeof image === 'string' && image.trim())
          return {
            ...item,
            originalImage,
            coverImage: clientImage.forCard(originalImage)
          }
        })
      const products = reset ? shuffle(mappedItems) : this.data.products.concat(shuffle(mappedItems))
      this.setData({
        products,
        offset: result.nextOffset,
        hasMore: result.hasMore,
        hasLoaded: true,
        loadError: false
      })
      if (reset) {
        clientCache.set(SHOWCASE_CACHE_KEY, {
          products,
          offset: result.nextOffset,
          hasMore: result.hasMore
        }, SHOWCASE_CACHE_TTL)
      }
    }).catch(error => {
      console.error('[client/home] 加载商品失败:', error)
      this.setData({ loadError: !this.data.products.length, hasLoaded: true })
    }).finally(() => {
      this.setData({ isLoading: false })
    })
  },

  retryLoad() {
    this.loadProducts(true, { keepProducts: this.data.products.length > 0 })
  },

  loadMore() {
    this.loadProducts(false)
  },

  openDetail(event) {
    const productId = event.currentTarget.dataset.id
    if (!productId) return
    wx.navigateTo({ url: `/pages/client/detail?id=${encodeURIComponent(productId)}` })
  },

  addToCart(event) {
    const productId = event.currentTarget.dataset.id
    const product = this.data.products.find(item => item._id === productId)
    if (!product) return
    this.setData({
      quantityModalVisible: true,
      quantityProduct: {
        _id: product._id,
        car_model: product.car_model,
        price: product.price,
        coverImage: product.coverImage
      },
      quantityDraft: '1'
    })
  },

  closeQuantityModal() {
    if (this.data.addingToCart) return
    this.setData({ quantityModalVisible: false })
  },

  changeQuantityDraft(event) {
    const step = Number(event.currentTarget.dataset.step)
    const next = clampQuantity(this.data.quantityDraft) + step
    this.setData({ quantityDraft: String(clampQuantity(next)) })
  },

  onQuantityInput(event) {
    this.setData({ quantityDraft: event.detail.value })
  },

  onQuantityBlur(event) {
    this.setData({ quantityDraft: String(clampQuantity(event.detail.value)) })
  },

  confirmAddToCart() {
    const product = this.data.quantityProduct
    if (!product || this.data.addingToCart) return
    const quantity = clampQuantity(this.data.quantityDraft)
    this.setData({ quantityDraft: String(quantity), addingToCart: true })
    clientCart.addProduct(product._id, quantity).then(result => {
      const tabbar = this.selectComponent('#client-tabbar')
      if (tabbar) tabbar.setCartCount(result.count)
      this.setData({ quantityModalVisible: false })
      wx.showToast({ title: '已加入购物车', icon: 'success' })
    }).catch(error => {
      wx.showToast({ title: error.message || '加购失败', icon: 'none' })
    }).finally(() => {
      this.setData({ addingToCart: false })
    })
  },

  noop() {},

  onImageError(event) {
    const index = Number(event.currentTarget.dataset.index)
    const product = this.data.products[index]
    if (!product) return
    if (product.originalImage && product.coverImage !== product.originalImage) {
      this.setData({ [`products[${index}].coverImage`]: product.originalImage })
      return
    }
    this.setData({ [`products[${index}].coverImage`]: '/images/default-product.png' })
  }
})
