/**
 * Helpers shared by the inventory PDF exports (jsPDF + jspdf-autotable).
 */

/** Title band and table colours used across the inventory PDFs, as RGB triplets. */
export const PDF_BRAND_FILL: [number, number, number] = [11, 78, 179];
export const PDF_BRAND_TEXT: [number, number, number] = [255, 207, 63];
export const PDF_HEADER_FILL: [number, number, number] = [217, 226, 243];
export const PDF_HEADER_TEXT: [number, number, number] = [31, 31, 31];
export const PDF_ZEBRA_FILL: [number, number, number] = [250, 250, 250];
export const PDF_SECTION_FILL: [number, number, number] = [220, 230, 241];
export const PDF_SUBSECTION_FILL: [number, number, number] = [243, 246, 250];
export const PDF_FOOT_FILL: [number, number, number] = [232, 239, 249];
export const PDF_FOOT_TEXT: [number, number, number] = [22, 53, 92];

/** The company logo bundled with the app, in the form jsPDF's addImage() wants. */
export const PDF_BRAND_LOGO_PATH = 'assets/images/csv-logo.png';

export interface PdfImageAsset {
  dataUrl: string;
  width: number;
  height: number;
}

let brandLogoRequest: Promise<PdfImageAsset | null> | null = null;

/**
 * The company logo as a data URL, with its pixel size so callers can keep the aspect
 * ratio. Fetched once and reused: jsPDF de-duplicates identical image data, so stamping
 * it on a thousand rows still embeds the file only once. Resolves to null when the asset
 * cannot be read, which lets an export carry on without the logo rather than fail.
 */
export function loadPdfBrandLogo(): Promise<PdfImageAsset | null> {
  if (!brandLogoRequest) {
    brandLogoRequest = readBrandLogo().catch(() => {
      // Allow a later export to retry - a failed fetch is usually transient.
      brandLogoRequest = null;
      return null;
    });
  }
  return brandLogoRequest;
}

async function readBrandLogo(): Promise<PdfImageAsset | null> {
  const response = await fetch(PDF_BRAND_LOGO_PATH);
  if (!response.ok) {
    return null;
  }
  const blob = await response.blob();
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Unable to read logo.'));
    reader.readAsDataURL(blob);
  });
  const size = await new Promise<{ width: number; height: number }>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight });
    image.onerror = () => reject(new Error('Unable to decode logo.'));
    image.src = dataUrl;
  });
  if (!size.width || !size.height) {
    return null;
  }
  return { dataUrl, ...size };
}

/** Money as it reads in the PDFs: grouped thousands, two decimals, no currency symbol. */
export function pdfAmount(value: unknown): string {
  const amount = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(amount)) {
    return '-';
  }
  return amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/**
 * jsPDF's built-in fonts only cover the WinAnsi character set; anything outside it
 * (em dashes, curly quotes, non-Latin scripts) is silently dropped from the output.
 * Normalise the common cases and flag the rest so nothing disappears unnoticed.
 */
export function pdfText(value: unknown): string {
  return String(value ?? '')
    .replace(/[\u2010-\u2015]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, '...')
    // Keep tabs and line breaks; anything else outside WinAnsi becomes a visible marker.
    .replace(/[^\u0020-\u00FF]/g, (char) => ('\t\n\r'.includes(char) ? char : '?'));
}
