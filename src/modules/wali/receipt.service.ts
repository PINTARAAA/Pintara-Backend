import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { ApiException } from '../../common/errors';
import { monthStart } from '../../common/utils';

const rupiah = (value: number) =>
  `Rp${Math.round(value).toLocaleString('id-ID')}`;

const dateLabel = (value?: Date | null) =>
  value
    ? new Date(value).toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })
    : '-';

const monthLabel = (value: Date) =>
  new Date(value).toLocaleDateString('id-ID', {
    month: 'long',
    year: 'numeric',
  });

const paymentStatusLabel = (status: string) =>
  ({
    berhasil: 'Berhasil',
    menunggu: 'Menunggu',
    kedaluwarsa: 'Kedaluwarsa',
    gagal: 'Gagal',
  })[status] ?? status;

/**
 * Temuan #54 (opsional): kuitansi PDF satu transaksi pembayaran wali, memakai
 * generator PDF yang sudah dipakai laporan keuangan.
 */
@Injectable()
export class ReceiptService {
  constructor(private readonly prisma: PrismaService) {}

  async build(userId: string, trxId: string) {
    const payment = await this.prisma.paymentTransaction.findFirst({
      where: {
        OR: [{ id: trxId }, { externalId: trxId }],
        bill: { student: { parentId: userId } },
      },
      include: {
        bill: { include: { student: true, items: true, payments: true } },
      },
    });
    if (!payment) throw ApiException.notFound('Pembayaran tidak ditemukan');
    const number = payment.externalId ?? payment.id;
    const buffer = await this.render(payment, number);
    return {
      name: `Kuitansi_${number}.pdf`,
      size: buffer.length,
      url: null,
      buffer,
      mime: 'application/pdf',
    };
  }

  private render(payment: any, number: string) {
    return new Promise<Buffer>((resolve, reject) => {
      try {
        const doc = new PDFDocument({ size: 'A5', margin: 40 });
        const chunks: Buffer[] = [];
        doc.on('data', (chunk: Buffer) => chunks.push(chunk));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);

        const student = payment.bill?.student;
        doc.fontSize(16).text('PINTARA', { continued: false });
        doc
          .fontSize(9)
          .fillColor('#555555')
          .text('Lembaga Bimbingan Belajar Jelajah Ilmu')
          .moveDown(0.5);
        doc
          .moveTo(40, doc.y)
          .lineTo(doc.page.width - 40, doc.y)
          .strokeColor('#cccccc')
          .stroke()
          .moveDown(0.8);

        doc.fillColor('#000000').fontSize(13).text('Kuitansi Pembayaran');
        doc.moveDown(0.6);

        const rows: [string, string][] = [
          ['Nomor transaksi', number],
          ['Nama siswa', student?.name ?? '-'],
          ['Periode tagihan', monthLabel(monthStart(payment.billPeriod))],
          ['Tanggal bayar', dateLabel(payment.paidAt)],
          ['Metode', payment.method],
          ['Sumber', payment.source === 'pengelola' ? 'Dicatat pengelola' : 'Dibayar di aplikasi'],
          ['Status', paymentStatusLabel(payment.status)],
        ];
        doc.fontSize(10);
        for (const [label, value] of rows) {
          doc.fillColor('#555555').text(`${label}: `, { continued: true });
          doc.fillColor('#000000').text(value);
        }

        doc.moveDown(0.8);
        doc
          .moveTo(40, doc.y)
          .lineTo(doc.page.width - 40, doc.y)
          .strokeColor('#cccccc')
          .stroke()
          .moveDown(0.6);

        doc.fontSize(11).fillColor('#555555').text('Jumlah dibayar');
        doc.fontSize(18).fillColor('#000000').text(rupiah(payment.amount));
        doc.moveDown(0.4);
        doc
          .fontSize(9)
          .fillColor('#555555')
          .text(
            `Sisa tagihan setelah transaksi: ${rupiah(
              Math.max(
                Number(payment.bill?.total ?? 0) -
                  (payment.bill?.payments ?? [])
                    .filter(
                      (row: any) =>
                        row.status === 'berhasil' &&
                        (!payment.paidAt ||
                          !row.paidAt ||
                          new Date(row.paidAt).getTime() <=
                            new Date(payment.paidAt).getTime()),
                    )
                    .reduce((sum: number, row: any) => sum + row.amount, 0),
                0,
              ),
            )}`,
          );

        doc.moveDown(1.2);
        doc
          .fontSize(8)
          .fillColor('#888888')
          .text(
            'Kuitansi ini dibuat otomatis oleh PINTARA dan sah tanpa tanda tangan.',
            { align: 'center' },
          );
        doc.end();
      } catch (error) {
        reject(error as Error);
      }
    });
  }
}
