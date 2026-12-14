import PDFDocument from 'pdfkit';
import writeExcelFile from 'write-excel-file/node';
import { fail } from './helpers.js';
export async function exportRows(res, format, title, rows) {
  if (!['pdf', 'excel'].includes(format)) throw fail(400, 'Choose PDF or Excel format.');
  const keys = [...new Set(rows.flatMap(Object.keys))];
  const filename = title.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  res.set('Cache-Control', 'no-store');
  if (format === 'excel') {
    const sheetData = [keys.map(k => ({
      value: k,
      fontWeight: 'bold',
      textColor: '#FFFFFF',
      backgroundColor: '#153D32'
    })), ...rows.map(row => keys.map(k => ({
      value: row[k] ?? '',
      type: typeof row[k] === 'number' ? Number : String
    })))];
    const buffer = await writeExcelFile(sheetData, {
      sheet: title.slice(0, 31),
      columns: keys.map(() => ({
        width: 25
      }))
    }).toBuffer();
    res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.attachment(filename + '.xlsx');
    res.send(buffer);
  } else {
    res.type('application/pdf');
    res.attachment(filename + '.pdf');
    const doc = new PDFDocument({
      margin: 40,
      size: 'A4'
    });
    doc.pipe(res);
    doc.fontSize(16).text('SHREESARV').fontSize(9).text('Shreesarv Intelligence Tech Pvt Ltd').moveDown().fontSize(14).text(title).fontSize(8).text(`Generated: ${new Date().toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata'
    })} IST | ${rows.length} records`).moveDown();
    if (!rows.length) doc.text('No records for this selection.');
    rows.forEach((row, i) => {
      if (doc.y > 680) doc.addPage();
      doc.fontSize(10).fillColor('#153d32').text(`${i + 1}. ${Object.values(row)[0] ?? ''}`);
      for (const [k, v] of Object.entries(row)) {
        doc.fontSize(8).fillColor('#333333').text(`${k}: ${String(v ?? '').replace(/₹/g, 'INR ').slice(0, 2000)}`);
      }
      doc.moveDown();
    });
    doc.end();
  }
}
