import { afterEach, expect, test, vi } from 'vitest'
import checksum from 'paytmchecksum'
import { gatewayReady, paymentForm, verified } from '../server/src/integrations/paytm'
const host = 'https://secure.paytmpayments.com'
const config: Record<string, string> = {
  PAYTM_HOST: host,
  PAYTM_MID: 'testmerchant',
  PAYTM_KEY: 'test-only-123456',
  PAYTM_WEBSITE: 'DEFAULT',
}
vi.mock('../server/src/config/env', () => ({
  production: true,
  cfg: { PAYMENT_MODE: 'paytm', PUBLIC_ORIGIN: 'https://studio.example' },
  get: (key: string) => config[key],
  ready: (...keys: string[]) => keys.every((k) => config[k]),
}))
vi.mock('../server/src/db', () => ({
  check: (ok: boolean, message: string) => {
    if (!ok) throw Error(message)
  },
}))
const order = { id: 'SP_001', booking_id: 'booking', amount: '500.00' } as Parameters<typeof paymentForm>[0]
async function signed(body: object) {
  return Response.json({
    body,
    head: { signature: await checksum.generateSignature(JSON.stringify(body), config.PAYTM_KEY) },
  })
}
afterEach(() => {
  vi.unstubAllGlobals()
  config.PAYTM_HOST = host
})
test('production rejects staging and unknown checkout hosts', () => {
  for (const url of ['https://securestage.paytmpayments.com', 'https://example.invalid']) {
    config.PAYTM_HOST = url
    expect(gatewayReady()).toBe(false)
  }
})
test('checkout signs the server amount and returns only hosted form fields', async () => {
  const send = vi
    .fn()
    .mockResolvedValue(await signed({ resultInfo: { resultStatus: 'S' }, txnToken: 'sample' }))
  vi.stubGlobal('fetch', send)
  const form = await paymentForm(order)
  const { body, head } = JSON.parse(send.mock.calls[0][1].body)
  expect(checksum.verifySignature(JSON.stringify(body), config.PAYTM_KEY, head.signature)).toBe(true)
  expect(body.txnAmount).toEqual({ value: '500.00', currency: 'INR' })
  expect(body.callbackUrl).toBe('https://studio.example/api/payments/paytm/callback')
  expect(form.paytmUrl).toBe(host + '/theia/api/v1/showPaymentPage?mid=testmerchant&orderId=SP_001')
  expect(form.params).toEqual({ mid: 'testmerchant', orderId: 'SP_001', txnToken: 'sample' })
})
test('unsigned checkout responses cannot open a payment form', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValue(
        Response.json({ body: { resultInfo: { resultStatus: 'S' }, txnToken: 'sample' } }),
      ),
  )
  await expect(paymentForm(order)).rejects.toThrow('Unable to verify')
})
test('a signed callback requires a matching signed status before capture', async () => {
  const data = {
    MID: config.PAYTM_MID,
    ORDERID: order.id,
    TXNID: 'tx',
    TXNAMOUNT: '500.00',
    CURRENCY: 'INR',
    STATUS: 'TXN_SUCCESS',
  }
  const receipt = { ...data, CHECKSUMHASH: await checksum.generateSignature(data, config.PAYTM_KEY) }
  const status = {
    mid: data.MID,
    orderId: order.id,
    txnId: 'tx',
    txnAmount: '500.00',
    resultInfo: { resultStatus: 'TXN_SUCCESS' },
  }
  const send = vi
    .fn()
    .mockResolvedValueOnce(await signed({ ...status, txnAmount: '1.00' }))
    .mockResolvedValueOnce(await signed(status))
  vi.stubGlobal('fetch', send)
  await expect(verified(order, receipt)).rejects.toThrow('Payment status needs verification')
  await expect(verified(order, receipt)).resolves.toBe(true)
})
