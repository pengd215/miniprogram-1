const clientCart = require('../../utils/clientCart')
const clientCache = require('../../utils/clientCache')
const clientImage = require('../../utils/clientImage')
const { clampQuantity } = require('../../utils/quantity')

const DETAIL_CACHE_TTL = 10 * 60 * 1000

function detailCacheKey(productId) {
  return `product:v3:${productId}`
}

function decorateProduct(product) {
  const originalImages = Array.isArray(product.originalImages) && product.originalImages.length
    ? product.originalImages
    : (Array.isArray(product.images) ? product.images : [])
  return {
    ...product,
    originalImages,
    images: originalImages.map(clientImage.forDetail)
  }
}

Page({
  data: {
    productId: '',
    product: null,
    currentImage: 0,
    isLoading: true,
    errorMessage: '',
    quantityModalVisible: false,
    quantityDraft: '1',
    addingToCart: false
  },

  onLoad(options) {
    const productId = String(options.id || '').trim()
    if (!productId) {
      this.setData({ isLoading: false, errorMessage: '商品信息无效' })
      return
    }
    this.setData({ productId })
    const cached = clientCache.get(detailCacheKey(productId))
    if (cached) {
      this.setData({ product: decorateProduct(cached), currentImage: 0, isLoading: false })
      this.loadDetail({ silent: true })
      return
    }
    this.loadDetail()
  },

  onPullDownRefresh() {
    this.loadDetail({ silent: Boolean(this.data.product) }).finally(() => wx.stopPullDownRefresh())
  },

  loadDetail(options) {
    const silent = Boolean(options && options.silent)
    if (!silent) this.setData({ isLoading: true, errorMessage: '' })
    return wx.cloud.callFunction({
      name: 'clientListProducts',
      data: { action: 'detail', productId: this.data.productId }
    }).then(response => {
      const result = response && response.result
      if (!result || !result.success) throw new Error((result && result.message) || '商品已下架或不存在')
      const product = decorateProduct(result.product)
      this.setData({ product, currentImage: 0, errorMessage: '' })
      clientCache.set(detailCacheKey(this.data.productId), product, DETAIL_CACHE_TTL)
    }).catch(error => {
      console.error('[client/detail] 加载详情失败:', error)
      const message = error.message || '商品详情加载失败'
      if (/下架|不存在/.test(message)) {
        clientCache.remove(detailCacheKey(this.data.productId))
        this.setData({ product: null, errorMessage: message })
      } else if (!this.data.product) {
        this.setData({ product: null, errorMessage: message })
      }
    }).finally(() => {
      this.setData({ isLoading: false })
    })
  },

  onImageChange(event) {
    this.setData({ currentImage: event.detail.current })
  },

  onImageError(event) {
    const index = Number(event.currentTarget.dataset.index)
    const product = this.data.product
    if (!product || !Number.isInteger(index) || !product.images[index]) return
    const original = product.originalImages && product.originalImages[index]
    if (original && product.images[index] !== original) {
      this.setData({ [`product.images[${index}]`]: original })
      return
    }
    this.setData({ [`product.images[${index}]`]: '/images/default-product.png' })
  },

  previewImages() {
    const product = this.data.product
    const images = product && product.originalImages
    if (!images || !images.length) return
    wx.previewImage({ current: images[this.data.currentImage] || images[0], urls: images })
  },

  addToCart() {
    if (!this.data.product) return
    this.setData({ quantityModalVisible: true, quantityDraft: '1' })
  },

  closeQuantityModal() {
    if (this.data.addingToCart) return
    this.setData({ quantityModalVisible: false })
  },

  changeQuantityDraft(event) {
    const step = Number(event.currentTarget.dataset.step)
    const next = clampQuantity(clampQuantity(this.data.quantityDraft) + step)
    this.setData({ quantityDraft: String(next) })
  },

  onQuantityInput(event) {
    this.setData({ quantityDraft: event.detail.value })
  },

  onQuantityBlur(event) {
    this.setData({ quantityDraft: String(clampQuantity(event.detail.value)) })
  },

  confirmAddToCart() {
    const product = this.data.product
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

  goBack() {
    const pages = getCurrentPages()
    if (pages.length > 1) {
      wx.navigateBack()
    } else {
      wx.reLaunch({ url: '/pages/client/home' })
    }
  }
})
