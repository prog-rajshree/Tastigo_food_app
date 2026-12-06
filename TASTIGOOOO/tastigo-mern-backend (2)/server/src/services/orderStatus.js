const env = require('../config/env');

const STEPS = ['confirmed', 'preparing', 'out_for_delivery', 'delivered'];

/**
 * Demo delivery lifecycle derived from elapsed time, so there are no cron jobs
 * or websockets: status is a pure function of (createdAt, now). A real
 * restaurant/rider app would write status to the DB and this function would
 * simply read it.
 */
function computeStatus(order, now = Date.now()) {
  if (order.cancelledAt) return 'cancelled';
  const elapsed = (now - new Date(order.createdAt).getTime()) / 1000;
  const step = Math.min(STEPS.length - 1, Math.max(0, Math.floor(elapsed / env.orderStepSeconds)));
  return STEPS[step];
}

// Group orders can't be cancelled individually: that would change the delivery split for everyone else.
const canCancel = (order, now) => !order.group && computeStatus(order, now) === 'confirmed';

function serializeOrder(order, now = Date.now()) {
  const status = computeStatus(order, now);
  return {
    orderNo: order.orderNo,
    status,
    stepIndex: STEPS.indexOf(status), // -1 for cancelled
    steps: STEPS,
    canCancel: canCancel(order, now),
    items: order.items.map((i) => ({ id: i.foodId, name: i.name, restaurant: i.restaurant, price: i.price, qty: i.qty })),
    address: order.address,
    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus,
    couponCode: order.couponCode,
    groupKind: order.groupKind || null,
    pricing: order.pricing,
    createdAt: order.createdAt
  };
}

module.exports = { computeStatus, canCancel, serializeOrder, STEPS };
