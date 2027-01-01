import PDFDocument from 'pdfkit';
import writeExcelFile from 'write-excel-file/node';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { fail } from './helpers.js';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const colors = {
  navy: '#041d3b',
  blue: '#086bd9',
  orange: '#ff8a00',
  ink: '#173355',
  muted: '#687f9d',
  line: '#dce6f3',
  pale: '#f1f6fd'
};
const fontDir = path.join(root, 'backend/assets/report-fonts');
const logo = [path.join(root, 'backend/assets/report-logo.png'), path.join(root, 'frontend/public/assets/shree-logo.png'), path.join(root, 'frontend/dist/assets/shree-logo.png')].find(file => fs.existsSync(file));
const require = createRequire(import.meta.url);
const platformBrands = {
  Facebook: ['facebook', '#1877f2', '#eaf3ff'],
  Instagram: ['instagram', '#c13584', '#fcecf5'],
  X: ['x-twitter', colors.navy, '#edf2f8'],
  YouTube: ['youtube', '#d72630', '#fff0eb']
};
const platformIconCache = new Map();
function platformReportIcon(platform) {
  if (!Object.hasOwn(platformBrands, platform)) return null;
  if (platformIconCache.has(platform)) return platformIconCache.get(platform);
  const [name, color, background] = platformBrands[platform];
  const packageDir = path.dirname(require.resolve('@fortawesome/fontawesome-free/package.json'));
  const svg = fs.readFileSync(path.join(packageDir, 'svgs', 'brands', name + '.svg'), 'utf8');
  const [, width, height] = svg.match(/viewBox="0 0 (\d+) (\d+)"/);
  const paths = [...svg.matchAll(/<path\b[^>]*\bd="([^"]+)"/g)].map(match => match[1]);
  const icon = {width: Number(width), height: Number(height), color, background, paths};
  platformIconCache.set(platform, icon);
  return icon;
}
const dateFormat = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: '2-digit',
  month: 'short',
  year: 'numeric'
});
const timeFormat = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  hour: '2-digit',
  minute: '2-digit',
  hour12: true
});
const numberFormat = new Intl.NumberFormat('en-IN', {
  maximumFractionDigits: 2
});
const tidy = value => String(value ?? '').replace(/[\u2010-\u2015\u2212]/g, '-').replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim();
const titleCase = value => tidy(value).replaceAll('_', ' ').replace(/\b\w/g, c => c.toUpperCase());
function formatValue(key, value) {
  if (value === null || value === undefined || value === '') return '-';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number') return Number.isFinite(value) ? (/INR|amount|salary|allowance|deduction|budget|balance|subtotal|net salary|^paid$|^tax$|^value$/i.test(key) ? 'INR ' : '') + numberFormat.format(value) : '-';
  if (Array.isArray(value)) return value.map(item => formatValue(key, item)).join(', ');
  if (typeof value === 'object') return Object.entries(value).map(([k, v]) => titleCase(k.replace(/([a-z])([A-Z])/g, '$1 $2')) + ': ' + formatValue(k, v)).join('\n');
  const text = tidy(value);
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:/.test(text) && !Number.isNaN(Date.parse(text))) {
    const date = new Date(text);
    return /check in|check out/i.test(key) ? timeFormat.format(date) : dateFormat.format(date) + '\n' + timeFormat.format(date) + ' IST';
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(Date.parse(text))) return dateFormat.format(new Date(text + 'T00:00:00+05:30'));
  if (/^\d{4}-\d{2}$/.test(text)) return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    month: 'long',
    year: 'numeric'
  }).format(new Date(text + '-01T00:00:00+05:30'));
  if (/status|^type$|channel|priority|category/i.test(key) && text.length < 60) return titleCase(text);
  if (text.startsWith('{')) {
    try {
      return formatValue(key, JSON.parse(text));
    } catch {/* Keep an ordinary description intact. */}
  }
  return text;
}
export async function exportRows(res, format, title, rows, options = {}) {
  if (!['pdf', 'excel'].includes(format)) throw fail(400, 'Choose PDF or Excel format.');
  const keys = [...new Set(rows.flatMap(Object.keys))],
    filename = title.toLowerCase().replace(/[^a-z0-9]+/g, '-');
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
    return res.send(buffer);
  }
  const attendance = /attendance/i.test(title);
  const table = attendance && keys.includes('Check in') || keys.length > 0 && keys.length <= 7 && rows.every(row => Object.values(row).every(value => tidy(value).length < 150));
  const doc = new PDFDocument({
    autoFirstPage: false,
    bufferPages: true,
    margin: 0,
    size: 'A4',
    layout: 'portrait',
    info: {
      Title: title,
      Author: 'Shreesarv Intelligence Tech Pvt. Ltd.',
      Subject: 'Shreesarv Office MIS report',
      Creator: 'Shreesarv Office MIS',
      ...(options.socialSummary && {Keywords: 'Platform icons by Fonticons, Inc. (Font Awesome Free), https://fontawesome.com/, CC BY 4.0 https://creativecommons.org/licenses/by/4.0/'})
    }
  });
  doc.registerFont('Body', path.join(fontDir, 'Poppins-Regular.ttf'));
  doc.registerFont('Strong', path.join(fontDir, 'Poppins-SemiBold.ttf'));
  // Resolve and validate fonts before beginning the response stream.
  doc.font('Body');
  doc.font('Strong');
  res.type('application/pdf');
  res.attachment(filename + '.pdf');
  doc.pipe(res);
  const generated = options.generatedAt ? new Date(options.generatedAt) : new Date();
  const generatedLabel = dateFormat.format(generated) + ' | ' + timeFormat.format(generated) + ' IST';
  const margin = 36;
  let y = 0,
    pageWidth = 0,
    pageHeight = 0,
    width = 0,
    bottom = 0,
    recordContext = '';
  function text(value, x, top, w, size = 9, color = colors.ink, font = 'Body') {
    doc.font(font).fontSize(size).fillColor(color).text(tidy(value), x, top, {
      width: w,
      height: size * 1.8,
      lineBreak: false
    });
  }
  function wrap(value, w, size = 9, font = 'Body') {
    doc.font(font).fontSize(size);
    const lines = [];
    for (const paragraph of tidy(value).split('\n')) {
      if (!paragraph) {
        lines.push('');
        continue;
      }
      let line = '';
      for (const word of paragraph.split(/\s+/)) {
        if (doc.widthOfString((line ? line + ' ' : '') + word) <= w) {
          line += (line ? ' ' : '') + word;
          continue;
        }
        if (line) {
          lines.push(line);
          line = '';
        }
        if (doc.widthOfString(word) <= w) {
          line = word;
          continue;
        }
        for (const {
          segment
        } of new Intl.Segmenter('en', {
          granularity: 'grapheme'
        }).segment(word)) {
          if (line && doc.widthOfString(line + segment) > w) {
            lines.push(line);
            line = '';
          }
          line += segment;
        }
      }
      if (line) lines.push(line);
    }
    return lines.length ? lines : ['-'];
  }
  function linesAt(lines, x, top, w, size = 9, color = colors.ink, font = 'Body', leading = size * 1.48) {
    lines.forEach((line, i) => text(line, x, top + i * leading, w, size, color, font));
  }
  function startPage(first = false) {
    doc.addPage({
      size: 'A4',
      layout: 'portrait',
      margin: 0
    });
    pageWidth = doc.page.width;
    pageHeight = doc.page.height;
    width = pageWidth - margin * 2;
    bottom = pageHeight - 54;
    doc.rect(0, 0, pageWidth, 82).fill(colors.navy);
    doc.rect(0, 82, pageWidth, 3).fill(colors.orange);
    if (logo) {
      doc.roundedRect(margin, 14, 88, 54, 9).fill('#ffffff');
      doc.image(logo, margin + 9, 18, {
        fit: [70, 46],
        align: 'center',
        valign: 'center'
      });
    }
    text('SHREESARV', logo ? margin + 104 : margin, 19, 300, 18, '#ffffff', 'Strong');
    text('INTELLIGENCE TECH PVT. LTD.', logo ? margin + 104 : margin, 46, 310, 8.4, '#c5d8ee', 'Strong');
    text('OFFICE MIS', pageWidth - 150, 23, 114, 10, '#ffffff', 'Strong');
    text(options.preview ? 'LAYOUT PREVIEW' : 'MANAGEMENT REPORT', pageWidth - 150, 44, 114, 7.3, '#a9c8e9');
    if (first) {
      const heading = wrap(title, width, 24, 'Strong');
      linesAt(heading, margin, 103, width, 24, colors.navy, 'Strong', 32);
      y = 103 + heading.length * 32 + 5;
      const subtitle = options.preview ? 'Preview of the report design. Sample records are illustrative.' : options.socialSummary ? 'Daily social activity by platform' : 'A clear view of your company operations.';
      text(subtitle, margin, y, width, 8.5, colors.muted);
      y += 26;
      const gap = 12,
        statWidth = (width - gap * 2) / 3;
      const period = options.period ? formatValue('Period', options.period) : 'Selected records';
      const stats = [['RECORDS', numberFormat.format(options.recordCount ?? rows.length)], [(options.periodLabel || 'Report Period').toUpperCase(), period], ['GENERATED', dateFormat.format(generated)]];
      stats.forEach(([label, value], i) => {
        const x = margin + i * (statWidth + gap);
        doc.roundedRect(x, y, statWidth, 52, 9).fill(colors.pale);
        text(label, x + 12, y + 9, statWidth - 24, 7.2, colors.muted, 'Strong');
        const valueWidth = statWidth - 24;
        if (options.socialSummary) linesAt(wrap(value, valueWidth, 9, 'Strong'), x + 12, y + 24, valueWidth, 9, colors.blue, 'Strong', 11);
        else text(value, x + 12, y + 26, valueWidth, 11, colors.blue, 'Strong');
      });
      y += 66;
      const details = [options.preparedBy ? 'Exported by ' + options.preparedBy : '', ...(options.filters || [])].filter(Boolean).join(' | ');
      if (details) {
        const lines = wrap(details, width, 7.5);
        linesAt(lines, margin, y, width, 7.5, colors.muted);
        y += lines.length * 11 + 13;
      }
    } else {
      const heading = wrap(title, width, 12, 'Strong');
      linesAt(heading, margin, 100, width, 12, colors.navy, 'Strong', 17);
      y = 100 + heading.length * 17 + 12;
      if (recordContext) {
        const context = wrap(recordContext + ' - continued', width, 8.2, 'Strong');
        linesAt(context, margin, y, width, 8.2, colors.blue, 'Strong');
        y += context.length * 12 + 10;
      }
    }
  }
  function ensure(height) {
    if (y + height > bottom) startPage();
  }
  function sectionLabel(label) {
    ensure(80);
    text(label.toUpperCase(), margin, y, width, 8, colors.blue, 'Strong');
    y += 20;
  }
  function narrative(label, value) {
    const lines = wrap(value, width - 24, 9.2);
    let offset = 0;
    while (offset < lines.length) {
      ensure(65);
      const capacity = Math.max(1, Math.floor((bottom - y - 36) / 14));
      const part = lines.slice(offset, offset + capacity),
        height = part.length * 14 + 32;
      doc.roundedRect(margin, y, width, height, 8).fill(colors.pale);
      doc.rect(margin, y + 8, 3, height - 16).fill(colors.orange);
      text(label + (offset ? ' (continued)' : ''), margin + 12, y + 9, width - 24, 7.6, colors.blue, 'Strong');
      linesAt(part, margin + 12, y + 25, width - 24, 9.2, colors.ink, 'Body', 14);
      y += height + 12;
      offset += part.length;
      if (offset < lines.length) startPage();
    }
  }
  function cards() {
    rows.forEach((row, index) => {
      const titleKey = keys.find(key => /^(Review title|Summary|Subject|Title|Invoice description|Company name|Video \/ project title|Payroll description|Name)$/i.test(key));
      const code = tidy(row.Code || row['Employee ID'] || 'Record ' + (index + 1));
      recordContext = '';
      const heading = formatValue(titleKey || 'Title', row[titleKey] || code),
        headingLines = wrap(heading, width - 95, 13, 'Strong');
      const headHeight = headingLines.length * 19 + 35;
      ensure(headHeight + 65);
      doc.roundedRect(margin, y, width, headHeight, 10).fill('#eaf2ff');
      doc.rect(margin, y + 10, 3, headHeight - 20).fill(colors.blue);
      text(code, margin + 14, y + 9, width - 95, 7.5, colors.blue, 'Strong');
      linesAt(headingLines, margin + 14, y + 27, width - 95, 13, colors.navy, 'Strong', 19);
      text(String(index + 1).padStart(2, '0'), pageWidth - margin - 52, y + 18, 40, 18, colors.blue, 'Strong');
      y += headHeight + 15;
      recordContext = code;
      const available = keys.filter(key => key !== titleKey && key !== 'Code');
      const numbers = available.filter(key => typeof row[key] === 'number');
      for (let offset = 0; offset < numbers.length; offset += 3) {
        const group = numbers.slice(offset, offset + 3),
          gap = 10,
          cellWidth = (width - gap * 2) / 3;
        const labels = group.map(key => wrap(key, cellWidth - 20, 7.4, 'Strong'));
        const values = group.map(key => wrap(formatValue(key, row[key]), cellWidth - 20, 13, 'Strong'));
        const labelHeight = Math.max(...labels.map(lines => lines.length)) * 11;
        const height = labelHeight + Math.max(...values.map(lines => lines.length)) * 20 + 24;
        ensure(height + 10);
        group.forEach((key, i) => {
          const x = margin + i * (cellWidth + gap);
          doc.roundedRect(x, y, cellWidth, height, 8).fill(colors.pale);
          linesAt(labels[i], x + 10, y + 9, cellWidth - 20, 7.4, colors.muted, 'Strong', 11);
          linesAt(values[i], x + 10, y + labelHeight + 16, cellWidth - 20, 13, colors.blue, 'Strong', 20);
        });
        y += height + 10;
      }
      const remaining = available.filter(key => !numbers.includes(key));
      const long = remaining.filter(key => /description|notes|details|blockers|next day|next plan|bio|resolution|coverage|social channels/i.test(key) || tidy(row[key]).length > 150);
      const details = remaining.filter(key => !long.includes(key));
      if (details.length) sectionLabel('Record details');
      for (let offset = 0; offset < details.length; offset += 2) {
        const pair = details.slice(offset, offset + 2),
          cellWidth = (width - 22) / 2;
        const values = pair.map(key => wrap(formatValue(key, row[key]), cellWidth, 9.2));
        const labels = pair.map(key => wrap(key, cellWidth, 7.4, 'Strong'));
        const height = Math.max(...values.map((lines, i) => lines.length * 14 + labels[i].length * 11)) + 18;
        if (height > bottom - 160) {
          pair.forEach(key => narrative(key, formatValue(key, row[key])));
          continue;
        }
        ensure(height);
        pair.forEach((key, i) => {
          const x = margin + i * (cellWidth + 22);
          linesAt(labels[i], x, y, cellWidth, 7.4, colors.muted, 'Strong', 11);
          linesAt(values[i], x, y + labels[i].length * 11 + 4, cellWidth, 9.2, colors.ink, 'Body', 14);
        });
        y += height;
      }
      long.forEach(key => narrative(key, formatValue(key, row[key])));
      if (index < rows.length - 1) {
        ensure(22);
        doc.moveTo(margin, y + 3).lineTo(pageWidth - margin, y + 3).strokeColor(colors.line).lineWidth(.7).stroke();
        y += 25;
      }
    });
    recordContext = '';
  }
  function tableRows() {
    let columns = keys;
    if (attendance && keys.includes('Check in')) columns = ['Employee ID', 'Name', 'Check in', 'Check out', 'Hours', 'Status'].filter(key => keys.includes(key));
    const extras = keys.filter(key => !columns.includes(key) && !(key === 'Late minutes' && columns.includes('Late duration')));
    const weights = columns.map(key => /name|employee$|manual entry by/i.test(key) ? 1.7 : /date|check in|check out|late|overtime/i.test(key) ? 1.2 : 1);
    const sum = weights.reduce((a, b) => a + b, 0),
      widths = weights.map(weight => width * weight / sum),
      positions = [];
    let x = margin;
    widths.forEach(w => {
      positions.push(x);
      x += w;
    });
    function tableHead() {
      const lines = columns.map((key, i) => wrap(/check in|check out/i.test(key) ? key + ' (IST)' : key, widths[i] - 14, 7.3, 'Strong'));
      const h = Math.max(...lines.map(value => value.length)) * 10 + 18;
      doc.roundedRect(margin, y, width, h, 6).fill(colors.navy);
      lines.forEach((value, i) => linesAt(value, positions[i] + 7, y + 9, widths[i] - 14, 7.3, '#ffffff', 'Strong', 10));
      y += h + 2;
    }
    function next() {
      recordContext = '';
      startPage();
      tableHead();
    }
    tableHead();
    rows.forEach((row, index) => {
      const cells = columns.map((key, i) => wrap(formatValue(key, row[key]), widths[i] - 14, 8.5));
      const total = Math.max(...cells.map(lines => lines.length));
      let offset = 0;
      if (y + Math.min(total * 12 + 18, 140) > bottom) next();
      while (offset < total) {
        if (y + 31 > bottom) next();
        const count = Math.min(total - offset, Math.max(1, Math.floor((bottom - y - 18) / 12))),
          height = count * 12 + 18;
        doc.rect(margin, y, width, height).fill(index % 2 ? '#f1f6fd' : '#ffffff');
        doc.rect(margin, y, 2, height).fill(colors.blue);
        cells.forEach((lines, i) => {
          const key = columns[i],
            content = lines.slice(offset, offset + count);
          const color = key === 'Status' ? /late|pending/i.test(String(row[key])) ? '#9b6500' : /absent|rejected/i.test(String(row[key])) ? '#b93246' : '#087e63' : colors.ink;
          linesAt(content, positions[i] + 7, y + 9, widths[i] - 14, 8.5, color, key === 'Status' ? 'Strong' : 'Body', 12);
        });
        doc.moveTo(margin, y + height).lineTo(pageWidth - margin, y + height).strokeColor(colors.line).lineWidth(.5).stroke();
        y += height;
        offset += count;
        if (offset < total) next();
      }
      const notes = extras.filter(key => row[key] !== '' && row[key] !== null && row[key] !== undefined).map(key => key + ': ' + formatValue(key, row[key]));
      if (notes.length) {
        const lines = wrap(notes.join(' | '), width - 22, 7.6);
        for (const line of lines) {
          if (y + 17 > bottom) {
            next();
            text(formatValue('Employee ID', row['Employee ID'] || row.Code || index + 1) + ' - additional details', margin + 10, y + 3, width - 20, 7.6, colors.blue, 'Strong');
            y += 17;
          }
          doc.rect(margin, y, width, 17).fill('#eaf2ff');
          text(line, margin + 10, y + 3, width - 20, 7.6, colors.muted);
          y += 17;
        }
      }
    });
  }
  function drawPlatformIcon(icon, x, y, size) {
    const scale = size / Math.max(icon.width, icon.height);
    const left = x + (size - icon.width * scale) / 2;
    const top = y + (size - icon.height * scale) / 2;
    doc.save().translate(left, top).scale(scale);
    for (const pathData of icon.paths) doc.path(pathData).fill(icon.color);
    doc.restore();
  }
  function socialPerformanceTable(totals) {
    const columns = ['Platform', 'Posts', 'Positive comments', 'Negative comments', 'Shares / Reposts', 'Likes', 'Stories'];
    const weights = [1.25, .85, 1.2, 1.2, 1.2, .9, .75];
    const weightTotal = weights.reduce((sum, w) => sum + w, 0);
    let x = margin;
    const cells = weights.map(weight => {
      const w = width * weight / weightTotal;
      const cell = {x, w};
      x += w;
      return cell;
    });
    function row(values, background, color, size, font, platformIcon) {
      const inset = index => index === 0 && platformIcon ? 24 : 7;
      const lines = values.map((value, index) => wrap(value, cells[index].w - inset(index) - 7, size, font));
      const leading = size * 1.45;
      const height = Math.max(42, Math.max(...lines.map(cell => cell.length)) * leading + 14);
      ensure(height);
      doc.rect(margin, y, width, height).fill(background);
      cells.forEach(({x, w}, index) => {
        doc.rect(x, y, w, height).strokeColor('#ffffff').lineWidth(.8).stroke();
        const top = y + (height - lines[index].length * leading) / 2;
        if (index === 0 && platformIcon) drawPlatformIcon(platformIcon, x + 7, y + (height - 12) / 2, 12);
        const left = inset(index);
        linesAt(lines[index], x + left, top, w - left - 7, size, color, font, leading);
      });
      if (platformIcon) doc.rect(margin, y, 3, height).fill(platformIcon.color);
      y += height;
    }
    row(columns, '#ffb74f', colors.navy, 8.4, 'Strong');
    rows.forEach(entry => {
      const icon = platformReportIcon(entry.Platform);
      row(columns.map(key => formatValue(key, entry[key])), icon?.background || colors.pale,
        colors.ink, 9.4, 'Strong', icon);
    });
    row(['Total', ...columns.slice(1).map(key => formatValue(key, totals[key]))], colors.navy, '#ffd59e', 9.4, 'Strong');
    y += 20;
    const highlights = ['Posts', 'Likes', 'Positive comments', 'Shares / Reposts'];
    const gap = 8;
    const tileWidth = (width - gap * (highlights.length - 1)) / highlights.length;
    ensure(77);
    highlights.forEach((key, index) => {
      const x = margin + (tileWidth + gap) * index;
      doc.roundedRect(x, y, tileWidth, 60, 8).fill(colors.pale);
      doc.roundedRect(x + 9, y + 9, 16, 3, 1.5).fill(colors.orange);
      const value = formatValue(key, totals[key]);
      const measured = doc.font('Strong').fontSize(13).widthOfString(value);
      const size = Math.min(13, 13 * (tileWidth - 18) / measured);
      text(value, x + 9, y + 20, tileWidth - 18, size, colors.blue, 'Strong');
      text(key, x + 9, y + 46, tileWidth - 18, 7.6, colors.muted, 'Strong');
    });
    y += 60;
  }
  function socialLinksPages(sections) {
    const headingHeight = 25;
    const emptyRowHeight = 24;
    const tableGap = 16;
    const urlSize = 8.4;
    const leading = 12;
    const numberWidth = 36;
    const urlWidth = width - numberWidth - 18;
    const continuation = [];

    function prepare(links) {
      return links.map(url => {
        const wrapped = wrap(url, urlWidth, urlSize);
        const lines = wrapped.length > 40 ? [...wrapped.slice(0, 39), '...'] : wrapped;
        return {url, lines, height: Math.max(emptyRowHeight, lines.length * leading + 12)};
      });
    }
    function pageHeading(platform, continued = false) {
      startPage();
      const brand = platformReportIcon(platform);
      doc.roundedRect(margin, y, width, 38, 7).fill(brand.background);
      drawPlatformIcon(brand, margin + 12, y + 10, 18);
      text(platform + (continued ? ' links - continued' : ' links'), margin + 39, y + 10, width - 51, 13, brand.color, 'Strong');
      y += 52;
    }
    function linkTable(label, items, offset, limit) {
      doc.roundedRect(margin, y, width, headingHeight, 4).fill(colors.blue);
      text('#', margin + 10, y + 6, numberWidth - 14, 8.4, '#ffffff', 'Strong');
      text(label, margin + numberWidth + 8, y + 6, urlWidth, 8.4, '#ffffff', 'Strong');
      y += headingHeight;
      let next = offset;
      while (next < items.length && y + items[next].height <= limit) {
        const {url, lines, height} = items[next];
        doc.rect(margin, y, width, height).fill(next % 2 ? colors.pale : '#ffffff');
        text(numberFormat.format(next + 1), margin + 10, y + 6, numberWidth - 14, 8, colors.muted);
        linesAt(lines, margin + numberWidth + 8, y + 6, urlWidth, urlSize, colors.blue, 'Body', leading);
        doc.link(margin + numberWidth, y, width - numberWidth, height, url);
        doc.moveTo(margin, y + height).lineTo(margin + width, y + height).strokeColor(colors.line).lineWidth(.5).stroke();
        y += height;
        next++;
      }
      if (next === offset) {
        doc.rect(margin, y, width, emptyRowHeight).fill(colors.pale);
        text(items.length ? 'See the continuation pages.' : 'No links for this selection.', margin + 10, y + 6, width - 20, 8.4, colors.muted);
        y += emptyRowHeight;
      }
      return next;
    }
    function fullHeight(items) {
      return headingHeight + Math.max(emptyRowHeight, items.reduce((sum, item) => sum + item.height, 0));
    }
    for (const [platform, groups] of Object.entries(sections)) {
      pageHeading(platform);
      const tables = groups.map(({label, links}) => ({label, items: prepare(links)}));
      tables.forEach(({label, items}, index) => {
        const remaining = tables.slice(index + 1);
        const available = bottom - y - remaining.length * tableGap;
        const share = available / (remaining.length + 1);
        const reserve = remaining.reduce((sum, table) => sum + Math.min(fullHeight(table.items), share), 0);
        const next = linkTable(label, items, 0, y + available - reserve);
        if (next < items.length) continuation.push({platform, label, items, offset: next});
        y += tableGap;
      });
    }
    for (const {platform, label, items, offset} of continuation) {
      let next = offset;
      while (next < items.length) {
        pageHeading(platform, true);
        next = linkTable(label, items, next, bottom);
      }
    }
  }
  startPage(true);
  if (!rows.length) {
    ensure(190);
    doc.roundedRect(margin, y + 6, width, 174, 12).fill(colors.pale);
    const center = pageWidth / 2;
    doc.roundedRect(center - 21, y + 29, 42, 42, 10).fill('#dceaff');
    doc.roundedRect(center - 9, y + 38, 18, 23, 2).strokeColor(colors.blue).lineWidth(1.5).stroke();
    doc.moveTo(center - 5, y + 44).lineTo(center + 5, y + 44).moveTo(center - 5, y + 49).lineTo(center + 5, y + 49).moveTo(center - 5, y + 54).lineTo(center + 2, y + 54).stroke();
    const heading = 'No records for this selection';
    doc.font('Strong').fontSize(13);
    text(heading, center - doc.widthOfString(heading) / 2, y + 87, width / 2, 13, colors.navy, 'Strong');
    const explanation = 'Try another reporting period or add records in your MIS.';
    doc.font('Body').fontSize(8.5);
    text(explanation, center - doc.widthOfString(explanation) / 2, y + 115, width / 2 + 35, 8.5, colors.muted);
  } else if (options.socialSummary) socialPerformanceTable(options.socialSummary);
  else if (table) tableRows();else cards();
  if (options.socialLinkSections) socialLinksPages(options.socialLinkSections);
  const pages = doc.bufferedPageRange();
  for (let i = 0; i < pages.count; i++) {
    doc.switchToPage(pages.start + i);
    const w = doc.page.width,
      h = doc.page.height;
    doc.moveTo(margin, h - 41).lineTo(w - margin, h - 41).strokeColor(colors.line).lineWidth(.7).stroke();
    text('Shreesarv Intelligence Tech Pvt. Ltd.', margin, h - 31, w - 190, 7.3, colors.navy, 'Strong');
    text('Internal report | ' + generatedLabel, margin, h - 19, w - 170, 6.4, colors.muted);
    text('Page ' + (i + 1) + ' of ' + pages.count, w - margin - 85, h - 28, 85, 7.5, colors.blue, 'Strong');
  }
  doc.end();
}
