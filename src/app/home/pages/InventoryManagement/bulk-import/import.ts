import { Component, EventEmitter, Output } from '@angular/core';
import { NotificationService } from 'src/app/services/notification.service';
import { SharedModule } from 'src/app/theme/shared/shared.module';
import { DetailedAssetImportResult, OimsCrudService } from 'src/app/services/oims-crud.service';
import { DETAILED_ASSET_IMPORT_COLUMNS, ImportColumn, resolveImportColumn } from './import-columns';

/** One column of the uploaded file, and the asset field it will import into. */
interface DetectedColumn {
  header: string;
  field: string | null;
}

@Component({
  selector: 'app-inventory-import',
  imports: [SharedModule],
  templateUrl: './import.html',
  styleUrl: './import.scss'
})
export class InventoryImport {
  /** Raised after a successful import so the hosting page can reload its asset list. */
  @Output() imported = new EventEmitter<DetailedAssetImportResult>();

  selectedFile?: File;
  fileValidationError?: string;
  resultMessage?: string;
  isUploading = false;
  errors: Array<{ row?: number; error: string }> = [];
  previewHeaders: string[] = [];
  previewRows: string[][] = [];
  previewLimit = 30;
  /** Set when rows carry more values than the header row declares. */
  rowWidthWarning?: string;

  /** Columns of the chosen file, paired with the field each one imports into. */
  detectedColumns: DetectedColumn[] = [];
  /** Template columns marked required that the chosen file does not provide. */
  missingRequiredColumns: ImportColumn[] = [];
  readonly expectedColumns = DETAILED_ASSET_IMPORT_COLUMNS;

  get ignoredColumns(): DetectedColumn[] {
    return this.detectedColumns.filter((column) => !column.field);
  }

  get hasHeaderProblems(): boolean {
    return this.missingRequiredColumns.length > 0 || this.ignoredColumns.length > 0;
  }

  constructor(private readonly crud: OimsCrudService, private readonly notify: NotificationService) {}

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.selectedFile = input.files && input.files.length ? input.files[0] : undefined;
    this.resultMessage = undefined;
    this.errors = [];
    this.previewHeaders = [];
    this.previewRows = [];
    this.detectedColumns = [];
    this.missingRequiredColumns = [];
    this.fileValidationError = undefined;
    this.rowWidthWarning = undefined;

    if (!this.selectedFile) {
      return;
    }

    const filename = this.selectedFile.name.toLowerCase();
    if (!filename.endsWith('.csv') && !filename.endsWith('.xlsx')) {
      this.fileValidationError = 'Only CSV or XLSX files are supported. Please select a valid inventory import file.';
      this.selectedFile = undefined;
      return;
    }

    if (filename.endsWith('.csv')) {
      this.loadCsvPreview(this.selectedFile);
    }
  }

  private loadCsvPreview(file: File): void {
    const reader = new FileReader();
    reader.onload = () => {
      const text = reader.result as string;
      if (!text) {
        this.fileValidationError = 'CSV file appears to be empty or unreadable.';
        return;
      }

      const rows = this.parseCsv(text);
      if (!rows.length) {
        this.fileValidationError = 'CSV file appears to be empty.';
        return;
      }

      const width = this.columnCount(rows);
      const headers = Array.from({ length: width }, (_, index) => (rows[0][index] ?? '').trim());
      if (!headers.some((header) => header.length > 0)) {
        this.fileValidationError = 'CSV header row is missing or malformed.';
        return;
      }

      const dataRows = rows.slice(1);
      // A value past the last column means the row's values have landed in the wrong
      // fields - usually a value containing a comma that was not wrapped in quotes.
      // Blank trailing cells are ignored, as a file saved with trailing separators has
      // nothing wrong with it.
      const overflowing = dataRows.filter((row) => row.slice(width).some((cell) => cell.length > 0)).length;
      if (overflowing) {
        this.rowWidthWarning =
          `${overflowing} row(s) hold more values than the ${width} column(s) in the header row. ` +
          'Any value containing a comma - a JSON CustomValues cell, for example - must be wrapped in double quotes, ' +
          'otherwise it is read as several columns and the import will reject those rows.';
      }

      this.previewHeaders = headers.map((header, index) => header || `(column ${index + 1}, no header)`);
      this.checkHeaders(headers);
      this.previewRows = dataRows
        .slice(0, this.previewLimit)
        .map((values) => headers.map((_, index) => values[index] ?? ''));
    };
    reader.onerror = () => {
      this.fileValidationError = 'Unable to read the selected CSV file.';
    };
    reader.readAsText(file);
  }

  /**
   * Reads CSV the way the backend's csv module does: a value that opens with a double
   * quote may contain the delimiter, line breaks and escaped ("") quotes, while a quote
   * in the middle of a value is literal. Splitting on every comma instead mangled any
   * row that mixed such a value in - a JSON CustomValues cell, or a specification with
   * a comma - shifting every later value into the wrong field.
   */
  private parseCsv(text: string): string[][] {
    const delimiter = this.detectDelimiter(text);
    const rows: string[][] = [];
    let row: string[] = [];
    let value = '';
    let quoted = false;

    const endValue = () => {
      row.push(value.trim());
      value = '';
    };
    const endRow = () => {
      endValue();
      // Blank lines carry no record, so they must not become empty rows.
      if (row.some((cell) => cell.length > 0)) {
        rows.push(row);
      }
      row = [];
    };

    for (let index = 0; index < text.length; index += 1) {
      const char = text[index];
      if (quoted) {
        if (char !== '"') {
          value += char;
        } else if (text[index + 1] === '"') {
          value += '"';
          index += 1;
        } else {
          quoted = false;
        }
        continue;
      }
      if (char === '"' && !value.length) {
        quoted = true;
      } else if (char === delimiter) {
        endValue();
      } else if (char === '\n') {
        endRow();
      } else if (char === '\r') {
        if (text[index + 1] === '\n') {
          index += 1;
        }
        endRow();
      } else {
        value += char;
      }
    }
    if (value.length || row.length) {
      endRow();
    }
    return rows;
  }

  /** Spreadsheet exports use ';' or a tab in some locales - mirrors the backend sniff. */
  private detectDelimiter(text: string): string {
    const headerLine = text.split(/\r?\n/, 1)[0] ?? '';
    const unquoted = headerLine.replace(/"[^"]*"/g, '');
    const counts = [',', ';', '\t'].map((delimiter) => ({
      delimiter,
      hits: unquoted.split(delimiter).length - 1
    }));
    const best = counts.reduce((winner, candidate) => (candidate.hits > winner.hits ? candidate : winner));
    return best.hits ? best.delimiter : ',';
  }

  /**
   * Column count for the file, ignoring trailing columns that have neither a header nor
   * any value - a file saved with trailing separators would otherwise report phantom
   * columns as unrecognised.
   */
  private columnCount(rows: string[][]): number {
    let width = rows.reduce((max, row) => Math.max(max, row.length), 0);
    while (width > 0 && rows.every((row) => !(row[width - 1] ?? '').length)) {
      width -= 1;
    }
    return width;
  }

  /**
   * Resolves each header of the chosen file to the field it imports into, using the
   * same matching rules as the backend, so mistyped or renamed columns surface here
   * rather than as a wall of per-row errors after uploading.
   */
  private checkHeaders(headers: string[]): void {
    this.detectedColumns = headers.map((header, index) => {
      const column = resolveImportColumn(header);
      return { header: header || `(column ${index + 1}, no header)`, field: column ? column.field : null };
    });

    const matched = new Set(
      this.detectedColumns.map((column) => column.field).filter((field): field is string => !!field)
    );
    this.missingRequiredColumns = DETAILED_ASSET_IMPORT_COLUMNS.filter(
      (column) => column.required && !matched.has(column.field)
    );
  }

  upload(): void {
    if (!this.selectedFile) {
      this.notify.warn('Please select a file first.');
      return;
    }
    if (this.missingRequiredColumns.length) {
      const names = this.missingRequiredColumns.map((column) => column.header).join(', ');
      this.notify.error(`The file is missing required column(s): ${names}`);
      return;
    }
    if (this.fileValidationError) {
      this.notify.error(this.fileValidationError);
      return;
    }

    this.isUploading = true;
    this.crud.uploadDetailedAssets(this.selectedFile).subscribe({
      next: (response) => {
        this.isUploading = false;
        const failed = response.processed - response.created;
        this.resultMessage =
          `Imported ${response.created} of ${response.processed} row(s).` +
          (failed > 0 ? ` ${failed} row(s) were not imported - see the reasons below.` : '');
        this.errors = Array.isArray(response.errors) ? response.errors.map((e: any) => ({ row: e.row, error: e.error })) : [];
        if (response.created > 0) {
          this.notify.success(`${response.created} asset(s) imported.`);
          // The asset listing is rendered by the page hosting this component, so it has
          // to be told to reload - otherwise the imported rows only appear on refresh.
          this.imported.emit(response);
        }
      },
      error: (err) => {
        this.isUploading = false;
        this.resultMessage = undefined;
        const message = err?.error?.detail || err?.message || 'Upload failed.';
        this.errors = [{ error: String(message) }];
      }
    });
  }
}
