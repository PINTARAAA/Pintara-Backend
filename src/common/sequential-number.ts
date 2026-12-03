import { Prisma } from '@prisma/client';

/**
 * Nomor urut harian/tahunan yang aman dari balapan (temuan #14 & #33).
 *
 * Mengambil nomor terbesar yang sudah dipakai lewat `like`, lalu mencoba
 * membuat baris dengan `create(nomorBaru)`. Bila dua permintaan bersamaan
 * mendapat nomor yang sama, kolom `@unique` menolak dengan `P2002` dan
 * percobaan diulang dari nomor terbaru.
 */
export async function withSequentialNumber<T>(
  prefix: string,
  digits: number,
  findByNumber: (number: string) => Promise<{ number: string } | null>,
  create: (number: string) => Promise<T>,
): Promise<T> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const last = await findByNumber(prefix);
    const next = (last ? Number(last.number.slice(prefix.length)) : 0) + 1;
    const number = `${prefix}${String(next).padStart(digits, '0')}`;
    try {
      return await create(number);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        continue;
      }
      throw error;
    }
  }
  throw new Error(`Gagal membuat nomor unik untuk ${prefix}`);
}
