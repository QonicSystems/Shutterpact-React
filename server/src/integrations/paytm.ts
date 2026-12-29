import checksum from 'paytmchecksum'
import { cfg, get, ready } from '../config/env'
import { check, type Row } from '../db'
import Decimal from 'decimal.js'
const mode = cfg.PAYMENT_MODE
export const gatewayReady = () =>
  mode === 'simulator' ||
  mode === 'mock' ||
  (mode === 'paytm' &&
    ready('PAYTM_MID', 'PAYTM_KEY', 'PAYTM_WEBSITE') &&
    /^https:\/\/securegw(-stage)?\.paytm\.in$/.test(get('PAYTM_HOST')))
const key = () => (mode === 'simulator' ? cfg.JWT_SECRET.slice(0, 16) : get('PAYTM_KEY'))
const mid = () => (mode === 'simulator' ? 'LocalStudio' : get('PAYTM_MID'))
export async function paymentForm(order: Row<'orders'>) {
  const amount = order.amount
  if (mode === 'simulator')
    return {
      amount,
      redirect: '/payment/paytm-sim?orderId=' + encodeURIComponent(order.id) + '&amount=' + amount,
    }
  check(mode === 'paytm' && gatewayReady(), 'Payments are unavailable.', 503)
  const params: Record<string, string> = {
    MID: mid(),
    ORDER_ID: order.id,
    CUST_ID: order.booking_id,
    TXN_AMOUNT: amount,
    CHANNEL_ID: get('PAYTM_CHANNEL_ID') || 'WEB',
    WEBSITE: get('PAYTM_WEBSITE'),
    INDUSTRY_TYPE_ID: get('PAYTM_INDUSTRY_TYPE') || 'Retail',
    CALLBACK_URL: cfg.PUBLIC_ORIGIN + '/api/payments/paytm/callback',
  }
  params.CHECKSUMHASH = await checksum.generateSignature(params, key())
  return { amount, paytmUrl: get('PAYTM_HOST') + '/order/process', params }
}
export async function simulated(order: Row<'orders'>, ok: boolean) {
  check(mode === 'simulator')
  const data = {
    MID: mid(),
    ORDERID: order.id,
    TXNAMOUNT: order.amount,
    CURRENCY: 'INR',
    STATUS: ok ? 'TXN_SUCCESS' : 'TXN_FAILURE',
    TXNID: 'SIM' + order.id,
  }
  return { ...data, CHECKSUMHASH: await checksum.generateSignature(data, key()) }
}
export async function verified(order: Row<'orders'>, input: Record<string, string>) {
  const { CHECKSUMHASH, ...values } = input
  check(
    gatewayReady() &&
      ['simulator', 'paytm'].includes(mode) &&
      values.MID === mid() &&
      values.ORDERID === order.id &&
      CHECKSUMHASH &&
      checksum.verifySignature(values, key(), CHECKSUMHASH),
    'Invalid signature',
    400,
  )
  if (values.STATUS !== 'TXN_SUCCESS') return false
  check(
    values.TXNID && values.CURRENCY === 'INR' && new Decimal(values.TXNAMOUNT).eq(order.amount),
    'Invalid receipt',
    400,
  )
  if (mode === 'paytm') {
    const body = { mid: mid(), orderId: order.id }
    const head = { signature: await checksum.generateSignature(JSON.stringify(body), key()) }
    const response = await fetch(get('PAYTM_HOST') + '/v3/order/status', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ body, head }),
      signal: AbortSignal.timeout(12000),
    })
    const result = (await response.json()) as {
      body: {
        orderId: string
        txnId: string
        txnAmount: string
        mid: string
        resultInfo: { resultStatus: string }
      }
      head: { signature: string }
    }
    check(
      response.ok &&
        checksum.verifySignature(JSON.stringify(result.body), key(), result.head.signature) &&
        result.body.mid === mid() &&
        result.body.orderId === order.id &&
        result.body.txnId === values.TXNID &&
        new Decimal(result.body.txnAmount).eq(order.amount) &&
        result.body.resultInfo.resultStatus === 'TXN_SUCCESS',
      'Payment status needs verification.',
      409,
    )
  }
  return true
}
