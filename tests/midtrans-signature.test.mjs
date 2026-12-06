/**
 * Unit test adapter Midtrans tanpa memanggil API eksternal.
 *
 * Memeriksa verifikasi `signature_key`, pemetaan status, dan deteksi metode.
 * Fixture dijalankan lewat tsx karena kode sumber memakai decorator Nest.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Midtrans: signature, status, metode, dan finish callback benar', () => {
  const output = execFileSync(
    path.join(ROOT, 'node_modules', '.bin', 'tsx'),
    [path.join('tests', 'fixtures', 'midtrans-signature.ts')],
    { cwd: ROOT, encoding: 'utf8' },
  );
  const result = JSON.parse(output.trim().split('\n').pop());

  assert.equal(result.rejected, true, 'signature salah harus ditolak 401');

  assert.equal(result.settled.status, 'berhasil');
  assert.equal(result.settled.orderId, 'TRX-20261206-0001');
  assert.equal(result.settled.amount, 1000);
  assert.equal(result.settled.method, 'QRIS');
  assert.equal(result.settled.channel, 'qris');
  assert.equal(result.settled.providerRef, 'midtrans-trx-1');

  assert.equal(result.challenged.status, 'menunggu');
  assert.equal(result.expired.status, 'kedaluwarsa');
  assert.equal(result.denied.status, 'gagal');

  assert.equal(result.charge.status, 'menunggu');
  assert.equal(result.charge.token, 'snap-token-1');
  assert.equal(
    result.charge.paymentUrl,
    'https://app.sandbox.midtrans.com/snap/v2/vtweb/snap-token-1',
  );
  assert.equal(
    result.finishUrl,
    'https://app.pintara.test/wali/pembayaran/selesai',
  );
  assert.deepEqual(result.snapBody.callbacks, {
    finish: 'https://app.pintara.test/wali/pembayaran/selesai',
    unfinish: 'https://app.pintara.test/wali/pembayaran/selesai',
    error: 'https://app.pintara.test/wali/pembayaran/selesai',
  });
  assert.equal(result.snapBody.transaction_details.order_id, 'TRX-20261206-0001');
  assert.equal(result.snapBody.transaction_details.gross_amount, 1000);
});
