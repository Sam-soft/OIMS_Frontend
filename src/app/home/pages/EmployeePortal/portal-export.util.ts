/**
 * Export helpers shared by the employee portal pages.
 *
 * The portal PDFs use the same title band and table colours as the inventory exports
 * (see shared/pdf-export.util.ts), so a report an employee downloads looks like one an
 * administrator downloads.
 */
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  PDF_BRAND_FILL,
  PDF_BRAND_TEXT,
  PDF_HEADER_FILL,
  PDF_HEADER_TEXT,
  PDF_SECTION_FILL,
  PDF_ZEBRA_FILL,
  pdfText
} from 'src/app/shared/pdf-export.util';
import { parseApiDate } from 'src/app/shared/api-date.util';

/** Draws the title band and returns the Y position the first table should start at. */
export function drawPortalTitle(doc: jsPDF, title: string, subtitle?: string): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 28;
  doc.setFillColor(PDF_BRAND_FILL[0], PDF_BRAND_FILL[1], PDF_BRAND_FILL[2]);
  doc.rect(margin, 24, pageWidth - margin * 2, 32, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(PDF_BRAND_TEXT[0], PDF_BRAND_TEXT[1], PDF_BRAND_TEXT[2]);
  doc.text(pdfText(title), pageWidth / 2, 45, { align: 'center' });

  let nextY = 70;
  if (subtitle) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(100, 100, 100);
    doc.text(pdfText(subtitle), margin, nextY);
    nextY += 14;
  }
  doc.setTextColor(0, 0, 0);
  return nextY;
}

export function addPortalPageNumbers(doc: jsPDF): void {
  const pageCount = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  for (let page = 1; page <= pageCount; page += 1) {
    doc.setPage(page);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(130, 130, 130);
    doc.text(`Page ${page} of ${pageCount}`, pageWidth - 28, pageHeight - 16, { align: 'right' });
  }
  doc.setTextColor(0, 0, 0);
}

/** One-table PDF: title band, table, page numbers, saved under `filename`. */
export function savePortalTablePdf(options: {
  filename: string;
  title: string;
  subtitle?: string;
  headers: string[];
  rows: Array<Array<string | number | null | undefined>>;
  orientation?: 'portrait' | 'landscape';
}): void {
  const doc = new jsPDF({ orientation: options.orientation ?? 'landscape', unit: 'pt', format: 'a4' });
  const startY = drawPortalTitle(doc, options.title, options.subtitle);

  autoTable(doc, {
    startY,
    head: [options.headers.map((header) => pdfText(header))],
    body: options.rows.map((row) => row.map((cell) => pdfText(cell ?? '-'))),
    theme: 'grid',
    styles: { font: 'helvetica', fontSize: 8, cellPadding: 4, overflow: 'linebreak', valign: 'top' },
    headStyles: { fillColor: PDF_HEADER_FILL, textColor: PDF_HEADER_TEXT, fontStyle: 'bold', halign: 'center' },
    alternateRowStyles: { fillColor: PDF_ZEBRA_FILL },
    margin: { left: 28, right: 28 }
  });

  addPortalPageNumbers(doc);
  doc.save(options.filename);
}

/** One PDF holding several titled tables - used for the employee's full report pack. */
export function savePortalSectionsPdf(options: {
  filename: string;
  title: string;
  subtitle?: string;
  sections: Array<{
    heading: string;
    headers: string[];
    rows: Array<Array<string | number | null | undefined>>;
    emptyNote?: string;
  }>;
  orientation?: 'portrait' | 'landscape';
}): void {
  const doc = new jsPDF({ orientation: options.orientation ?? 'landscape', unit: 'pt', format: 'a4' });
  let cursorY = drawPortalTitle(doc, options.title, options.subtitle);
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 28;

  for (const section of options.sections) {
    // Start a new page when the heading plus a first row would not fit.
    if (cursorY + 70 > pageHeight - 40) {
      doc.addPage();
      cursorY = 40;
    }

    doc.setFillColor(PDF_SECTION_FILL[0], PDF_SECTION_FILL[1], PDF_SECTION_FILL[2]);
    doc.rect(margin, cursorY + 8, pageWidth - margin * 2, 20, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(22, 53, 92);
    doc.text(pdfText(section.heading), margin + 8, cursorY + 22);
    doc.setTextColor(0, 0, 0);
    cursorY += 28;

    if (!section.rows.length) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(9);
      doc.setTextColor(120, 120, 120);
      doc.text(pdfText(section.emptyNote || 'Nothing to report.'), margin + 8, cursorY + 14);
      doc.setTextColor(0, 0, 0);
      cursorY += 26;
      continue;
    }

    autoTable(doc, {
      startY: cursorY,
      head: [section.headers.map((header) => pdfText(header))],
      body: section.rows.map((row) => row.map((cell) => pdfText(cell ?? '-'))),
      theme: 'grid',
      styles: { font: 'helvetica', fontSize: 8, cellPadding: 4, overflow: 'linebreak', valign: 'top' },
      headStyles: { fillColor: PDF_HEADER_FILL, textColor: PDF_HEADER_TEXT, fontStyle: 'bold', halign: 'center' },
      alternateRowStyles: { fillColor: PDF_ZEBRA_FILL },
      margin: { left: margin, right: margin }
    });

    const lastTable = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable;
    cursorY = (lastTable?.finalY ?? cursorY) + 10;
  }

  addPortalPageNumbers(doc);
  doc.save(options.filename);
}

/** Saves the same rows as a spreadsheet-friendly CSV. */
export function savePortalCsv(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>
): void {
  // Wrap every value: a specification or justification may hold a comma, a quote or a
  // line break, and an unquoted one would shift the remaining columns.
  const escape = (value: string | number | null | undefined) => `"${String(value ?? '').replace(/"/g, '""')}"`;
  const csv = [headers, ...rows].map((row) => row.map(escape).join(',')).join('\r\n');
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/** `2026-08-11` style date for a table cell, with a dash for a missing value. */
export function formatPortalDate(value?: string | null): string {
  if (!value) return '-';
  // Naive API timestamps are UTC, so they are read as such and shown in local time.
  const date = parseApiDate(value);
  if (!date) return String(value);
  return date.toLocaleDateString('en-CA');
}

/** Bootstrap badge class for an asset, request or work order status. */
export function statusBadgeClass(status?: string | null): string {
  const normalized = (status || '').trim().toLowerCase();
  if (['available', 'good', 'new', 'completed', 'approved', 'delivered', 'closed', 'repaired'].includes(normalized)) {
    return 'bg-success';
  }
  if (['assigned', 'in progress', 'ordered'].includes(normalized)) {
    return 'bg-primary';
  }
  if (['pending', 'open', 'under maintenance', 'maintenance'].includes(normalized)) {
    return 'bg-warning text-dark';
  }
  if (normalized.includes('damag') || ['rejected', 'cancelled'].includes(normalized)) {
    return 'bg-danger';
  }
  if (normalized === 'sold') {
    return 'bg-dark';
  }
  return 'bg-secondary';
}

/** Days until a warranty ends; negative once it has expired, null when there is no date. */
export function daysUntil(value?: string | null): number | null {
  const target = parseApiDate(value);
  if (!target) return null;
  const today = new Date();
  const startOfDay = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.round((startOfDay(target) - startOfDay(today)) / 86400000);
}
