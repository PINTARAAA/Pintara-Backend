/**
 * Fixture unit test Midtrans.
 *
 * Dijalankan oleh `tests/midtrans-signature.test.mjs` lewat tsx karena
 * MidtransGateway memakai decorator Nest dan tidak bisa diimpor langsung oleh
 * Node test runner tanpa transformasi.
 */
process.env.MIDTRANS_SERVER_KEY = 'test-server-key';
process.env.MIDTRANS_IS_PRODUCTION = 'false';
process.env.PAYMENT_FINISH_URL =
  'https://app.pintara.test/wali/pembayaran/selesai';

async function main() {
  const { createHash } = await import('node:crypto');
  const { MidtransGateway } = await import(
    '../../src/modules/payments/midtrans.gateway'
  );
  const { env } = await import('../../src/config/env');

  const gateway = new MidtransGateway();
  const orderId = 'TRX-20261206-0001';
  const statusCode = '200';
  const grossAmount = '1000.00';
  const signature = createHash('sha512')
    .update(`${orderId}${statusCode}${grossAmount}test-server-key`)
    .digest('hex');

  const base = {
    order_id: orderId,
    status_code: statusCode,
    gross_amount: grossAmount,
    transaction_id: 'midtrans-trx-1',
    payment_type: 'qris',
    transaction_time: '2026-12-06T08:00:00+07:00',
  };

  const settled = await gateway.parseWebhook({
    ...base,
    transaction_status: 'settlement',
    signature_key: signature,
  });

  const challenged = await gateway.parseWebhook({
    ...base,
    transaction_status: 'capture',
    fraud_status: 'challenge',
    signature_key: signature,
  });

  const expired = await gateway.parseWebhook({
    ...base,
    transaction_status: 'expire',
    signature_key: signature,
  });

  const denied = await gateway.parseWebhook({
    ...base,
    transaction_status: 'deny',
    signature_key: signature,
  });

  let rejected = false;
  try {
    await gateway.parseWebhook({
      ...base,
      transaction_status: 'settlement',
      signature_key: '0'.repeat(128),
    });
  } catch (error: any) {
    rejected = error?.getStatus?.() === 401;
  }

  // createCharge diuji tanpa memanggil Midtrans: fetch diganti stub dan body
  // permintaan diperiksa untuk memastikan callback redirect ikut terkirim.
  const originalFetch = globalThis.fetch;
  let snapBody: any = null;
  globalThis.fetch = (async (_url: any, init: any) => {
    snapBody = JSON.parse(String(init?.body ?? '{}'));
    return new Response(
      JSON.stringify({
        token: 'snap-token-1',
        redirect_url:
          'https://app.sandbox.midtrans.com/snap/v2/vtweb/snap-token-1',
        transaction_id: 'midtrans-trx-1',
      }),
      { status: 201, headers: { 'Content-Type': 'application/json' } },
    );
  }) as typeof fetch;

  const charge = await gateway.createCharge({
    orderId,
    amount: 1000,
    customer: {
      name: 'Sari Wulandari',
      email: 'sari.wulandari@example.test',
      phone: '081234567890',
    },
    items: [{ name: 'Bahasa Inggris', price: 1000, quantity: 1 }],
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    returnUrl: env.payment.finishUrl,
    isFullPayment: true,
  });
  globalThis.fetch = originalFetch;

  console.log(
    JSON.stringify({
      settled,
      challenged,
      expired,
      denied,
      rejected,
      charge,
      snapBody,
      finishUrl: env.payment.finishUrl,
    }),
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
