const clientImage = require('../../utils/clientImage')

Page({
  data: { order: null, loading: true, errorMessage: '', submitted: false },

  onLoad(options) {
    this.setData({ submitted: options.submitted === '1', orderId: String(options.id || '') })
    this.loadOrder()
  },

  onPullDownRefresh() {
    this.loadOrder().finally(() => wx.stopPullDownRefresh())
  },

  loadOrder() {
    if (!this.data.orderId) {
      this.setData({ loading: false, errorMessage: '订单编号无效' })
      return Promise.resolve()
    }
    this.setData({ loading: true, errorMessage: '' })
    return wx.cloud.callFunction({ name: 'orderManage', data: { action: 'detail', orderId: this.data.orderId } }).then(response => {
      const result = response && response.result
      if (!result || !result.success) throw new Error((result && result.message) || '订单加载失败')
      const order = result.order || {}
      const items = (order.items || []).map(item => {
        const originalImage = item.image || ''
        return { ...item, originalImage, thumbImage: clientImage.forThumb(originalImage) }
      })
      this.setData({ order: { ...order, items } })
    }).catch(error => {
      this.setData({ errorMessage: error.message || '订单加载失败' })
    }).finally(() => this.setData({ loading: false }))
  },

  onImageError(event) {
    const index = Number(event.currentTarget.dataset.index)
    const order = this.data.order
    const item = order && order.items && order.items[index]
    if (!item) return
    if (item.originalImage && item.thumbImage !== item.originalImage) {
      this.setData({ [`order.items[${index}].thumbImage`]: item.originalImage })
      return
    }
    this.setData({ [`order.items[${index}].thumbImage`]: '/images/default-product.png' })
  },

  goOrders() { wx.redirectTo({ url: '/pages/client/orders' }) },
  goHome() { wx.reLaunch({ url: '/pages/client/home' }) }
})
