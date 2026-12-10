const clientCart = require('../../utils/clientCart')
const clientImage = require('../../utils/clientImage')

function withEditState(items) {
  return items.map(item => ({ ...item, editChecked: false }))
}

Page({
  data: {
    items: [],
    loading: true,
    errorMessage: '',
    selectedTotal: '0.00',
    selectedCount: 0,
    allSelected: false,
    editing: false,
    editSelectedCount: 0,
    editAllSelected: false,
    deleting: false,
    selectingAll: false,
    quantityModalVisible: false,
    quantityItems: []
  },

  onShow() { this.loadCart() },

  onPullDownRefresh() {
    this.loadCart().finally(() => wx.stopPullDownRefresh())
  },

  loadCart() {
    this.setData({ loading: true, errorMessage: '' })
    return clientCart.callCart('list').then(result => {
      const items = withEditState(result.items.map(item => {
        const displayProduct = item.product || item.snapshot
        const images = Array.isArray(displayProduct.images) ? displayProduct.images : []
        const originalThumb = images[0]
        return {
          ...item,
          displayProduct: {
            ...displayProduct,
            originalThumb,
            thumbImage: clientImage.forThumb(originalThumb)
          }
        }
      }))
      this.setData({
        items,
        editing: false,
        editSelectedCount: 0,
        editAllSelected: false
      }, () => this.updateSummary())
    }).catch(error => {
      console.error('[client/cart] 加载购物车失败:', error)
      this.setData({ errorMessage: error.message || '购物车加载失败' })
    }).finally(() => this.setData({ loading: false }))
  },

  updateSummary() {
    const availableItems = this.data.items.filter(item => item.available)
    const selected = availableItems.filter(item => item.selected)
    const selectedTotal = selected.reduce((sum, item) => sum + Number(item.product.price || 0) * item.quantity, 0)
    this.setData({
      selectedCount: selected.reduce((sum, item) => sum + item.quantity, 0),
      selectedTotal: selectedTotal.toFixed(2),
      allSelected: availableItems.length > 0 && availableItems.every(item => item.selected)
    })
  },

  syncCartBadge(result) {
    if (!result || result.count === undefined) return
    const tabbar = this.selectComponent('#client-tabbar')
    if (tabbar) tabbar.setCartCount(result.count)
  },

  perform(action, data) {
    return clientCart.callCart(action, data).then(result => {
      this.syncCartBadge(result)
      return this.loadCart()
    }).catch(error => {
      wx.showToast({ title: error.message || '操作失败', icon: 'none' })
    })
  },

  changeQuantity(event) {
    const item = this.data.items[Number(event.currentTarget.dataset.index)]
    if (!item) return
    const next = item.quantity + Number(event.currentTarget.dataset.step)
    if (next < 1 || next > 99) return
    this.perform('quantity', { cartId: item._id, quantity: next })
  },

  removeItem(event) {
    const cartId = event.currentTarget.dataset.id
    wx.showModal({ title: '移出购物车', content: '确定移除这件商品吗？', success: result => {
      if (result.confirm) this.perform('remove', { cartId })
    } })
  },

  toggleItem(event) {
    const index = Number(event.currentTarget.dataset.index)
    const item = this.data.items[index]
    if (!item) return

    if (this.data.editing) {
      const items = this.data.items.map((row, rowIndex) => (
        rowIndex === index ? { ...row, editChecked: !row.editChecked } : row
      ))
      this.setData({ items }, () => this.updateEditSelection())
      return
    }

    if (!item.available) return
    this.perform('select', { cartId: item._id, selected: !item.selected })
  },

  updateEditSelection() {
    const count = this.data.items.filter(item => item.editChecked).length
    this.setData({
      editSelectedCount: count,
      editAllSelected: this.data.items.length > 0 && count === this.data.items.length
    })
  },

  toggleEdit() {
    this.setData({
      editing: !this.data.editing,
      items: withEditState(this.data.items),
      editSelectedCount: 0,
      editAllSelected: false
    })
  },

  toggleEditSelectAll() {
    const checked = !this.data.editAllSelected
    this.setData({
      items: this.data.items.map(item => ({ ...item, editChecked: checked }))
    }, () => this.updateEditSelection())
  },

  toggleSelectAll() {
    if (this.data.selectingAll || !this.data.items.length) return
    const selected = !this.data.allSelected
    const cartIds = selected ? this.data.items.filter(item => item.available).map(item => item._id) : []
    this.setData({ selectingAll: true })
    clientCart.callCart('selectMany', { selected, cartIds }).then(result => {
      this.syncCartBadge(result)
      return this.loadCart()
    }).catch(error => {
      wx.showToast({ title: error.message || '操作失败', icon: 'none' })
    }).finally(() => this.setData({ selectingAll: false }))
  },

  deleteSelected() {
    const ids = this.data.items.filter(item => item.editChecked).map(item => item._id)
    if (!ids.length) {
      wx.showToast({ title: '请先选择要删除的商品', icon: 'none' })
      return
    }
    wx.showModal({
      title: '删除商品',
      content: `确定删除选中的 ${ids.length} 件商品吗？`,
      confirmText: '删除',
      confirmColor: '#b34237',
      success: result => {
        if (!result.confirm) return
        this.setData({ deleting: true })
        clientCart.callCart('removeMany', { cartIds: ids }).then(result => {
          this.syncCartBadge(result)
          wx.showToast({ title: '已删除', icon: 'success' })
          return this.loadCart()
        }).catch(error => {
          wx.showToast({ title: error.message || '删除失败', icon: 'none' })
        }).finally(() => this.setData({ deleting: false }))
      }
    })
  },

  checkout() {
    const selected = this.data.items.filter(item => item.selected && item.available)
    if (!selected.length) {
      wx.showToast({ title: '请先勾选可提交的商品', icon: 'none' })
      return
    }
    const quantityItems = selected.map(item => ({
      _id: item._id,
      car_model: item.displayProduct.car_model || '车型信息待补充',
      quantity: item.quantity,
      line_total: (Number(item.product.price || 0) * item.quantity).toFixed(2)
    }))
    this.setData({ quantityModalVisible: true, quantityItems })
  },

  closeQuantityModal() {
    this.setData({ quantityModalVisible: false })
  },

  confirmCheckout() {
    this.setData({ quantityModalVisible: false })
    wx.navigateTo({ url: '/pages/client/checkout' })
  },

  noop() {},

  onImageError(event) {
    const index = Number(event.currentTarget.dataset.index)
    const item = this.data.items[index]
    if (!item) return
    const display = item.displayProduct || {}
    if (display.originalThumb && display.thumbImage !== display.originalThumb) {
      this.setData({ [`items[${index}].displayProduct.thumbImage`]: display.originalThumb })
      return
    }
    this.setData({ [`items[${index}].displayProduct.thumbImage`]: '/images/default-product.png' })
  },

  retryLoad() { this.loadCart() }
})
