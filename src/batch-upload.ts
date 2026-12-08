/**
 * Batch uploads of back-office data (for example product data).
 *
 * 1. POST a manifest to /<sitecode>/v1/batch-upload. The response holds one presigned upload URL per file.
 * 2. PUT each file's bytes to its URL, sending exactly the headers given for it.
 * 3. POST to the batch's complete_url once every file is uploaded.
 */

/** One file in a batch-upload manifest. */
export interface BatchUploadManifestFile {
  /** Identifies the file within the batch. Letters, digits, '.', '_' and '-', at most 64 characters. */
  file_id: string;
  filename: string;
  /** 'json', 'jsonl' or 'csv'. */
  format: string;
  /** Exact size of the file in bytes; an upload of any other size is refused. */
  size_bytes: number;
  /** Hex SHA-256 of the file's bytes (64 characters). */
  sha256: string;
}

/** The manifest posted to /<sitecode>/v1/batch-upload. */
export interface BatchUploadManifest {
  /** The kind of data delivered, for example 'products'. */
  feed: string;
  /** Your identifier for this delivery. Posting it again while the batch awaits uploads returns the same batch with fresh URLs. */
  delivery_id: string;
  /** 'full' (replaces earlier deliveries for the feed) or 'incremental'. */
  mode: string;
  /** Identifies the layout of the records in the files. */
  schema_version_id?: string;
  /** ISO-8601 time the data was exported from your system. */
  exported_at?: string;
  files: BatchUploadManifestFile[];
}

/** Where and how to upload one file. */
export interface BatchUploadTarget {
  method: 'PUT';
  url: string;
  /** Headers to send with the upload, exactly as given. */
  headers: Record<string, string>;
  /** ISO-8601 time after which the URL no longer works. */
  expires_at: string;
}

/** The response to posting a manifest. */
export interface BatchUploadResponse {
  batch_id: string;
  /** 'awaiting_uploads', 'received' or 'expired'. */
  status: string;
  /** Path (relative to the API host) to POST once every file is uploaded. */
  complete_url: string;
  /** Path (relative to the API host) to GET for the batch's status. */
  status_url: string;
  /** Upload targets keyed by file_id. */
  uploads: Record<string, BatchUploadTarget>;
}

/** The state of one file in a batch. */
export interface BatchUploadFileStatus {
  file_id: string;
  filename: string;
  format: string;
  size_bytes: number;
  sha256: string;
  /** True once the batch has been completed and the file was found with the declared size. */
  uploaded: boolean;
}

/** The state of a batch, returned by the status and complete endpoints. */
export interface BatchUploadStatusResponse {
  batch_id: string;
  /** 'awaiting_uploads', 'received' or 'expired'. */
  status: string;
  feed: string;
  delivery_id: string;
  mode: string;
  schema_version_id?: string;
  exported_at?: string;
  /** ISO-8601 time the batch was created. */
  created_at: string;
  /** ISO-8601 time the batch was completed, when it has been. */
  completed_at?: string;
  /** ISO-8601 time the upload URLs expire. */
  uploads_expire_at: string;
  files: BatchUploadFileStatus[];
}
