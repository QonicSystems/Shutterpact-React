import checksum from 'paytmchecksum'
import { cfg, get, ready, production } from '../config/env'
import { check, type Row } from '../db'
import Decimal from 'decimal.js'
const mode = cfg.PAYMENT_MODE
export const gatewayReady = () =>
  mode === 'simulator' ||
  mode === 'mock' ||
  (mode === 'paytm' &&
    ready('PAYTM_MID', 'PAYTM_KEY', 'PAYTM_WEBSITE') &&
    (get('PAYTM_HOST') === 'https://secure.paytmpayments.com' ||
      (!production && get('PAYTM_HOST') === 'https://securestage.paytmpayments.com')) &&
    (!production || get('PAYTM_WEBSITE') !== 'WEBSTAGING'))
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
  const identity = { mid: mid(), orderId: order.id }
  const query = '?' + new URLSearchParams(identity)
  const base = get('PAYTM_HOST') + '/theia/api/v1/'
  const body = {
    ...identity,
    requestType: 'Payment',
    websiteName: get('PAYTM_WEBSITE'),
    callbackUrl: cfg.PUBLIC_ORIGIN + '/api/payments/paytm/callback',
    txnAmount: { value: new Decimal(amount).toFixed(2), currency: 'INR' },
    userInfo: { custId: order.booking_id },
  }
  const head = { signature: await checksum.generateSignature(JSON.stringify(body), key()) }
  const response = await fetch(base + 'initiateTransaction' + query, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ body, head }),
    redirect: 'error',
    signal: AbortSignal.timeout(12000),
  })
  const result = (await response.json()) as {
    body?: { resultInfo?: { resultStatus?: string }; txnToken?: string }
    head?: { signature?: string }
  }
  check(
    response.ok &&
      result.body?.resultInfo?.resultStatus === 'S' &&
      typeof result.body.txnToken === 'string' &&
      result.body.txnToken &&
      result.head?.signature &&
      checksum.verifySignature(JSON.stringify(result.body), key(), result.head.signature),
    'Unable to verify Paytm checkout.',
    502,
  )
  return {
    amount,
    paytmUrl: base + 'showPaymentPage' + query,
    params: { ...identity, txnToken: result.body.txnToken },
  }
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
      redirect: 'error',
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
