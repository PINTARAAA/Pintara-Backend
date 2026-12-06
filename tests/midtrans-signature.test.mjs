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

test('Midtrans: signature, status, dan metode dipetakan dengan benar', () => {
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
});
