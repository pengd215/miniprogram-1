const MIN_QUANTITY = 1
const MAX_QUANTITY = 99

function clampQuantity(value) {
  const quantity = Number.parseInt(value, 10)
  if (!Number.isFinite(quantity)) return MIN_QUANTITY
  return Math.min(Math.max(quantity, MIN_QUANTITY), MAX_QUANTITY)
}

module.exports = { clampQuantity, MIN_QUANTITY, MAX_QUANTITY }
