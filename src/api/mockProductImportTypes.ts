export interface ImportRowIssue { row: number; field: string; message: string }

export interface ProductImportServiceReport {
  totalRows: number;
  created: number;
  updated: number;
  skipped: number;
  errors: ImportRowIssue[];
  warnings: ImportRowIssue[];
}
