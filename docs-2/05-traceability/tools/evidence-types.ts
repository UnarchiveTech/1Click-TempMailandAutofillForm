/** Shapes consumed by documentation tools; not application runtime schemas. */
export interface IndexedFile {
  path: string;
  sha256: string;
  bytes: number;
  functions?: Array<{ name: string; line: number; endLine: number; exported: boolean }>;
}

export interface RepositoryInventory {
  capturedAt: string;
  files: IndexedFile[];
}

export interface ReviewBindings {
  sourceInventorySha256: string;
  qualification: string;
  groups: Array<{ owner: string; sectionPrefix: string; sources: string[] }>;
}

export interface OwnershipReport {
  sourceInventorySha256: string;
  rows: Array<{ source: string; primary: { document: string } }>;
}

export interface Diagnostic {
  kind: string;
  [key: string]: unknown;
}

export interface SourceDrift {
  path: string;
  change: string;
  initialHash?: string;
  currentHash?: string;
}
