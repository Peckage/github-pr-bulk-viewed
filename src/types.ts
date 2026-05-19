// src/types.ts

export interface FileInfo {
  path: string;
  container: Element;
}

export interface ActionOptions {
  markViewed: boolean;
  collapse: boolean;
  unview: boolean;
}

export interface ActionResult {
  matched: number;
  viewed: number;
  collapsed: number;
  unviewed: number;
  skipped: number;
  failed: number;
}

export type BulkActionMode = 'viewedCollapse' | 'viewedOnly' | 'collapseOnly' | 'unview';
