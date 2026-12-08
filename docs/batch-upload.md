# Batch uploads

Batch uploads let you send data from your back-office systems to Navu as files. The first kind of data we accept is **product data**, which Navu uses to build and maintain your product catalog. More kinds (orders, invoices and others) will follow, using the same mechanism.

Each kind of data is a **feed**. Today there is one feed: `products`.

- [How it works](#how-it-works)
- [Before you start](#before-you-start)
- [Step 1: Post a manifest](#step-1-post-a-manifest)
- [Step 2: Upload each file](#step-2-upload-each-file)
- [Step 3: Mark the batch complete](#step-3-mark-the-batch-complete)
- [Checking a batch's status](#checking-a-batchs-status)
- [Retries and repeated deliveries](#retries-and-repeated-deliveries)
- [File format](#file-format)
- [Schemas](#schemas)
- [Errors](#errors)
- [Using the Node client](#using-the-node-client)
- [Product catalogs](#product-catalogs)

## How it works

A **delivery** is one export from your system: one or more files that belong together. You send a delivery in three steps:

1. **Post a manifest** to Navu. The manifest describes the delivery and lists every file in it, with each file's size and SHA-256 hash. Navu creates a **batch** and replies with an upload URL for each file.
2. **Upload each file** directly to its URL with an HTTP `PUT`. Files go straight to Navu's storage, not through the API server, so large files are fine.
3. **Mark the batch complete.** Navu checks that every file arrived with the size you declared, then accepts the batch for processing.

```
 your system                    Navu API                    Navu storage
      │                             │                             │
      │─── 1. POST /batch-upload ──>│                             │
      │<─ batch_id + upload URLs ───│                             │
      │                             │                             │
      │───── 2. PUT each file ──────┼────────────────────────────>│
      │                             │                             │
      │─── 3. POST .../complete ───>│                             │
      │<──── status: received ──────│                             │
      │                             │                             │
```

## Before you start

You need:

- **Your site code.** It appears in your Navu portal.
- **An API key.** In your Navu portal, under "More", click "API Keys" and create a key. Store it securely: you can't view it again after creating it. Keys start with `ak_`.

Every request to the Navu API goes to:

```
https://api.navu.co/<SITECODE>/v1/...
```

and carries your API key as a bearer token:

```
Authorization: Bearer ak_00A000000000000000000000000000000A00
```

Uploads to the presigned file URLs (step 2) do **not** use your API key; the URL itself carries the permission.

**Rate limits.** API requests are rate-limited per key. Each response includes `X-RateLimit-Limit`, `X-RateLimit-Remaining` and `X-RateLimit-Reset` headers. If you exceed the limit you get `429 Too Many Requests` with a `Retry-After` header: wait that many seconds, then retry. File uploads to storage don't count against this limit.

## Step 1: Post a manifest

```
POST https://api.navu.co/<SITECODE>/v1/batch-upload
Content-Type: application/json
Authorization: Bearer <API key>
```

The body is the manifest:

```json
{
  "feed": "products",
  "delivery_id": "products-2026-12-08-001",
  "mode": "incremental",
  "schema_version_id": "products-v3",
  "exported_at": "2026-12-08T08:00:00Z",
  "files": [
    {
      "file_id": "part-001",
      "filename": "products-001.json",
      "format": "json",
      "size_bytes": 18432,
      "sha256": "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08"
    },
    {
      "file_id": "part-002",
      "filename": "products-002.json",
      "format": "json",
      "size_bytes": 21056,
      "sha256": "60303ae22b998861bce3b28f33eec1be758a213c86c93c076dbe9f558c11c752"
    }
  ]
}
```

### Manifest fields

| Field | Required | Description |
|---|---|---|
| `feed` | Yes | The kind of data: `products`. |
| `delivery_id` | Yes | Your identifier for this delivery, up to 200 characters. Use something unique per delivery, such as a date and sequence number. It makes retries safe; see [Retries and repeated deliveries](#retries-and-repeated-deliveries). |
| `mode` | Yes | `full`: this delivery contains everything for the feed, and anything not in it should be removed. `incremental`: this delivery contains only changes. See [Full and incremental deliveries](#full-and-incremental-deliveries). |
| `schema_version_id` | No | Names the layout of the records in your files, for example `products-v3`. Required if you include `schema`. |
| `schema` | No | Describes the properties in your records. See [Schemas](#schemas). |
| `exported_at` | No | When the data was exported from your system, as an ISO-8601 date-time. |
| `files` | Yes | The files in the delivery: at least one, at most 1,000. |

Each entry in `files`:

| Field | Required | Description |
|---|---|---|
| `file_id` | Yes | Identifies the file within the delivery. 1 to 64 characters: letters, digits, `.`, `_` and `-`. Must be unique within the manifest. |
| `filename` | Yes | The file's name, up to 255 characters. Used for reference only. |
| `format` | Yes | `json` or `jsonl`. See [File format](#file-format). |
| `size_bytes` | Yes | The file's exact size in bytes. An upload of any other size is refused. At most 2 GiB per file. |
| `sha256` | Yes | The SHA-256 hash of the file's bytes, as 64 hexadecimal characters. |

The manifest request body itself must be under 1 MB.

### Response

```json
{
  "batch_id": "batch_6755d1f0c9e77b2a3f4e1a20",
  "status": "awaiting_uploads",
  "complete_url": "/<SITECODE>/v1/batch-upload/batch_6755d1f0c9e77b2a3f4e1a20/complete",
  "status_url": "/<SITECODE>/v1/batch-upload/batch_6755d1f0c9e77b2a3f4e1a20",
  "uploads": {
    "part-001": {
      "method": "PUT",
      "url": "https://<storage host>/...?X-Amz-Signature=...",
      "headers": {
        "Content-Type": "application/json",
        "x-amz-checksum-sha256": "n4bQgYhMfWWaL+qgxVrQFaO/TxsrC4Is0V1sFbDwCgg="
      },
      "expires_at": "2026-12-08T08:30:00.000Z"
    },
    "part-002": { "...": "..." }
  }
}
```

- `uploads` has one entry per `file_id` in your manifest.
- `complete_url` and `status_url` are paths on `https://api.navu.co`.
- Upload URLs are valid for 30 minutes. If they expire before you finish, post the same manifest again to get fresh ones (see [Retries](#retries-and-repeated-deliveries)).

## Step 2: Upload each file

For each file, send its bytes in a `PUT` to the `url` from `uploads`, with **exactly** the headers listed for it, and with no `Authorization` header.

```bash
curl -X PUT "$UPLOAD_URL" \
  -H "Content-Type: application/json" \
  -H "x-amz-checksum-sha256: n4bQgYhMfWWaL+qgxVrQFaO/TxsrC4Is0V1sFbDwCgg=" \
  --data-binary @products-001.json
```

- Send the file's bytes unchanged. Use `--data-binary` with curl, not `--data`, which strips newlines.
- The size must match `size_bytes` from the manifest, or storage refuses the upload.
- The `x-amz-checksum-sha256` header lets storage check the bytes against the hash in your manifest.
- A successful upload returns `200 OK`. You can upload files in parallel and in any order.
- Uploading the same file again before you complete the batch simply replaces it.

### Computing size and SHA-256

```bash
# macOS
stat -f %z products-001.json
shasum -a 256 products-001.json

# Linux
stat -c %s products-001.json
sha256sum products-001.json
```

```javascript
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const bytes = await readFile('products-001.json');
const size_bytes = bytes.length;
const sha256 = createHash('sha256').update(bytes).digest('hex');
```

For very large files, hash the file as a stream instead of reading it into memory.

## Step 3: Mark the batch complete

When every file is uploaded:

```
POST https://api.navu.co/<SITECODE>/v1/batch-upload/<batch_id>/complete
Authorization: Bearer <API key>
```

No request body is needed. Navu checks that every file is present with its declared size.

- **Success:** `200 OK` with the batch's status (see below), now `received`. Navu takes it from here.
- **Files missing or the wrong size:** `409 Conflict`, with a message naming the files, for example `Batch batch_... is not complete; not uploaded: part-002`. The batch stays open: upload the missing files and call `complete` again.
- **Already received:** completing again is harmless and returns the same `200` response.

## Checking a batch's status

```
GET https://api.navu.co/<SITECODE>/v1/batch-upload/<batch_id>
Authorization: Bearer <API key>
```

```json
{
  "batch_id": "batch_6755d1f0c9e77b2a3f4e1a20",
  "status": "received",
  "feed": "products",
  "delivery_id": "products-2026-12-08-001",
  "mode": "incremental",
  "schema_version_id": "products-v3",
  "schema_defined": true,
  "exported_at": "2026-12-08T08:00:00.000Z",
  "created_at": "2026-12-08T08:01:12.000Z",
  "completed_at": "2026-12-08T08:04:51.000Z",
  "uploads_expire_at": "2026-12-08T08:31:12.000Z",
  "files": [
    { "file_id": "part-001", "filename": "products-001.json", "format": "json", "size_bytes": 18432, "sha256": "9f86d0...", "uploaded": true },
    { "file_id": "part-002", "filename": "products-002.json", "format": "json", "size_bytes": 21056, "sha256": "60303a...", "uploaded": true }
  ]
}
```

| `status` | Meaning |
|---|---|
| `awaiting_uploads` | The batch is open. Upload its files, then mark it complete. |
| `received` | The batch was completed and every file was present. |
| `expired` | The batch was never completed. Open batches expire about a day after their upload URLs do. |

`schema_defined` tells you whether Navu holds a schema for the batch's `schema_version_id`.

## Retries and repeated deliveries

`delivery_id` makes it safe to retry. Navu keeps one batch per `feed` and `delivery_id`:

- **Batch still open, same files:** posting the manifest again returns the **same** batch, with fresh upload URLs. Use this to recover from expired URLs or a crash mid-upload.
- **Batch still open, different files** (different `file_id`s, sizes or hashes): `409 Conflict`. Use a new `delivery_id` for a different delivery.
- **Batch already received:** `409 Conflict`. The delivery has already been accepted; there is nothing to resend.
- **Batch expired:** posting the manifest again starts a new batch for that delivery.

## File format

Each file contains **record actions**: instructions to add, change or remove one record.

```json
[
  {
    "id": "P-123",
    "op": "upsert",
    "properties": {
      "name": "Industrial pump",
      "weight": 12.5,
      "voltages": [110, 230],
      "colors": ["red", "blue"],
      "in_stock": true
    }
  },
  {
    "id": "P-456",
    "op": "delete"
  }
]
```

| Field | Description |
|---|---|
| `id` | The record's identifier in your system. It must be stable: the same record always has the same `id`. |
| `op` | `upsert` adds the record, or replaces it if it exists. `delete` removes it. |
| `properties` | For `upsert`: the record's properties, as a JSON object. Not needed for `delete`. |

An `upsert` replaces the whole record, so include all of its properties every time, not just the ones that changed.

### Property values

Each property value must be one of:

| Type | Example |
|---|---|
| string | `"Industrial pump"` |
| number | `12.5` |
| boolean | `true` |
| array of strings | `["red", "blue"]` |
| array of numbers | `[110, 230]` |

- **Use arrays for lists.** Send `"colors": ["red", "blue"]`, not `"colors": "red, blue"` or `"red|blue"`. Delimited strings are ambiguous and may be misread.
- **Send numbers as numbers.** Send `"weight": 12.5`, not `"weight": "12.5"`, and give units separately (see [Schemas](#schemas)) rather than in the value (`"12.5 kg"`).
- **Send booleans as booleans:** `true` / `false`, not `"Y"`, `"yes"` or `1`.
- **Omit unknown values** rather than sending `null` or an empty string.
- Arrays must not mix types.

### `json` and `jsonl`

- **`json`:** the file is one JSON array of record actions, as above. Upload it with `Content-Type: application/json`.
- **`jsonl`** (JSON Lines): one record action per line, with no enclosing array. This suits very large files, because they can be written and read line by line. Upload it with `Content-Type: application/x-ndjson`.

```
{"id":"P-123","op":"upsert","properties":{"name":"Industrial pump","weight":12.5}}
{"id":"P-456","op":"delete"}
```

Files must be UTF-8 encoded.

### Full and incremental deliveries

- **`incremental`:** the delivery contains only changes. Records you don't mention are left as they are.
- **`full`:** the delivery contains every current record for the feed. Any record Navu holds that is **not** in a full delivery is removed. A full delivery normally contains only `upsert`s.

A common pattern is a daily incremental delivery plus a weekly full delivery, which guarantees Navu converges with your system even if an incremental delivery was missed.

## Schemas

A **schema** tells Navu what each property in your records means: its type, units and purpose. Schemas are **optional**. Without one, Navu infers each property's meaning from the data. With one, Navu doesn't have to guess, so the results are more accurate.

Include the schema in the manifest, together with a `schema_version_id`:

```json
{
  "feed": "products",
  "delivery_id": "products-2026-12-08-001",
  "mode": "full",
  "schema_version_id": "products-v3",
  "schema": {
    "properties": [
      { "name": "name", "datatype": "string", "mapping": "name" },
      { "name": "weight", "description": "Shipping weight", "datatype": "number", "units": "kg", "default_comparison_op": "lte" },
      { "name": "colors", "description": "Available colors", "datatype": "string[]" }
    ]
  },
  "files": [ "..." ]
}
```

Each schema property:

| Field | Required | Description |
|---|---|---|
| `name` | Yes | The property's key in your records' `properties`, exactly as it appears there. Up to 200 characters; unique within the schema. |
| `description` | No | What the property means, in plain language, up to 2,000 characters. Navu uses it when answering questions about your data. |
| `datatype` | Yes | One of the types below. |
| `units` | No | The units of a numeric property, such as `kg`, `mm`, `V`, `W` or `psi`. Up to 50 characters. |
| `default_comparison_op` | No | For `number` properties: how a bare value should usually be compared. See below. |
| `mapping` | No | Marks the property as one of the standard fields of the feed. See [Standard product fields](#standard-product-fields). |

### Datatypes

| `datatype` | Values | Use for |
|---|---|---|
| `string` | a string | Short values matched exactly: codes, model numbers, colors, categories. |
| `string[]` | array of strings | Lists of short values. |
| `number` | a number | Measurements, quantities, prices. |
| `number[]` | array of numbers | Lists of numbers, such as supported voltages. |
| `boolean` | `true` / `false` | Yes/no attributes. |
| `text` | a string | Longer free text, such as descriptions, which is searched rather than matched exactly. |

### `default_comparison_op`

When someone asks for a product by a numeric value without saying how to compare it ("a 50 psi pump"), this tells Navu what they most likely mean:

| Value | Meaning | Typical properties |
|---|---|---|
| `gte` | At least this value | Capacities and capabilities: flow rate, load rating, pressure rating. A 50 psi pump should handle *at least* 50 psi. |
| `lte` | At most this value | Limits and sizes that must fit: weight, maximum width, noise level. |
| `eq` | Exactly this value | Exact dimensions or counts: thread size, number of ports. |

It's only valid on `number` properties.

### Schema versions

A `schema_version_id` names one layout of your records.

- **A version can't change.** The first manifest that includes a schema for a version defines it. Sending the same version again with an identical schema is fine; sending it with a different schema returns `409 Conflict`. To change your layout (add, remove or redefine a property), use a new `schema_version_id`, such as `products-v4`.
- **Send the schema once.** After a version is defined, later manifests can give just the `schema_version_id` and leave `schema` out. Sending it every time is also fine.
- **A version without a schema** is allowed: Navu infers the meaning of its properties.

Schemas are kept separately for each feed.

## Errors

Error responses have a plain-text body explaining the problem.

| Status | Meaning | What to do |
|---|---|---|
| `400 Bad Request` | The manifest is invalid. The message names the field, for example `files[1].sha256 must be the 64-character hex SHA-256 of the file`. | Fix the manifest and post it again. |
| `401 Unauthorized` | The API key is missing, wrong or deleted. | Check the `Authorization` header and the key. |
| `404 Not Found` | The site code or `batch_id` is unknown, or the batch belongs to another site. | Check the URL. |
| `409 Conflict` | The request conflicts with the batch's state: files missing at completion, a `delivery_id` reused with different files or after it was received, an expired batch, or a schema version redefined. | Read the message; see [Retries](#retries-and-repeated-deliveries) and [Schema versions](#schema-versions). |
| `429 Too Many Requests` | You exceeded the rate limit. | Wait for the number of seconds in `Retry-After`, then retry. |
| `5xx` | A problem on Navu's side. | Retry with exponential backoff. Retrying is safe: see [Retries](#retries-and-repeated-deliveries). |

Errors from the upload URLs themselves (step 2) come from storage, typically `403` if the URL expired or a header doesn't match, or `400` if the size or checksum doesn't match.

## Using the Node client

The [`@navu-co/api-node`](../README.md) library wraps the three API calls. You do the uploads yourself with `fetch`.

```typescript
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { NavuApi, BatchUploadManifest } from '@navu-co/api-node';

const navuApi = new NavuApi(YOUR_SITE_CODE, YOUR_API_KEY);

const paths = ['products-001.json', 'products-002.json'];
const contents = await Promise.all(paths.map((path) => readFile(path)));

const manifest: BatchUploadManifest = {
  feed: 'products',
  delivery_id: `products-${new Date().toISOString().slice(0, 10)}-001`,
  mode: 'incremental',
  schema_version_id: 'products-v3',
  exported_at: new Date().toISOString(),
  files: paths.map((path, index) => ({
    file_id: `part-${String(index + 1).padStart(3, '0')}`,
    filename: path,
    format: 'json',
    size_bytes: contents[index].length,
    sha256: createHash('sha256').update(contents[index]).digest('hex'),
  })),
};

// Step 1: post the manifest.
const batch = await navuApi.createBatchUpload(manifest);

// Step 2: upload each file to its presigned URL.
await Promise.all(manifest.files.map(async (file, index) => {
  const upload = batch.uploads[file.file_id];
  const response = await fetch(upload.url, { method: upload.method, headers: upload.headers, body: contents[index] });
  if (!response.ok) {
    throw new Error(`Upload of ${file.filename} failed: ${response.status} ${await response.text()}`);
  }
}));

// Step 3: mark the batch complete.
const status = await navuApi.completeBatchUpload(batch.batch_id);
console.log(`Batch ${status.batch_id}: ${status.status}`);
```

`getBatchUpload(batchId)` returns a batch's status. The library retries `429` responses automatically; other errors are thrown.

The types `BatchUploadRecord` and `BatchUploadPropertyValue` describe the record actions, so you can type-check the files you generate.

## Product catalogs

The `products` feed delivers your product data. Navu uses it to build your product catalog, which lets visitors find products by their properties ("a stainless pump rated for at least 50 psi") and lets Navu answer questions about them.

### Products, variants and ids

Each record is one product, or one variant of a product.

- **Simple products:** one record per product, with your product id as the record's `id`.
- **Products with variants** (sizes, colors, configurations that each have their own SKU): one record per variant, with the variant's SKU as the record's `id`. Give each variant a property, mapped to `parent-product-id`, holding the id of the product it belongs to. Navu groups variants with the same parent into one product. Put shared information (name, description, images) on every variant; Navu combines them.

Keep ids stable. If an id changes, Navu sees a new product and, in a `full` delivery, removes the old one.

### Standard product fields

Every catalog needs certain information about each product, whatever else it holds: a name, a link to the product page, an image, a price. Your properties can be called anything; `mapping` tells Navu which of them carries each standard field. Map every standard field you have. If you don't, Navu tries to infer them from property names and values, but a mapping is always more reliable.

| `mapping` | Meaning | `datatype` |
|---|---|---|
| `product-id` | Your product identifier, if you also carry it in `properties`. | `string` |
| `parent-product-id` | For a variant: the id of the product it belongs to. | `string` |
| `sku` | Stock-keeping unit. | `string` |
| `part-number` | Your part number, if different from the SKU. | `string` |
| `name` | Product name, as shown to customers. | `string` |
| `description` | Product description. | `string` or `text` |
| `product-webpage-url` | The product's page on your website (absolute URL). | `string` |
| `product-image-url` | The product's main image (absolute HTTPS URL). | `string` |
| `additional-image-urls` | Further images. | `string[]` |
| `list-price` | List price, as a number. | `number` |
| `sale-price` | Current sale price, if different. | `number` |
| `currency` | ISO 4217 currency code of the prices, such as `USD` or `EUR`. | `string` |
| `available` | Whether the product can currently be ordered. | `boolean` |
| `quantity-available` | Quantity in stock. | `number` |
| `category` | Your category, or a list of categories (for example a path from general to specific). | `string` or `string[]` |
| `brand` | Brand name. | `string` |
| `manufacturer` | Manufacturer name, if different from the brand. | `string` |
| `manufacturer-part-number` | The manufacturer's part number. | `string` |
| `upc` | Universal Product Code. | `string` |
| `gtin` | Global Trade Item Number. | `string` |

Each mapping may be used by at most one property, and the property's `datatype` must be one of those listed. Send codes such as `upc`, `gtin` and part numbers as strings, so leading zeros are kept.

### Describing your other properties

Everything else about your products (dimensions, ratings, materials, compatibility) goes in further properties. These are what let visitors narrow down products, so they are worth describing well:

- **Give a `description`** whenever the name alone isn't self-explanatory. `"max_op_psi"` means little to a visitor; "Maximum operating pressure" does.
- **Use `number` with `units` for measurements.** Send `"weight": 12.5` with `"units": "kg"` in the schema. Use one unit per property: if you hold the same measurement in two units, either send one, or send both as separate properties.
- **Set `default_comparison_op`** on numeric properties where it's clear: `gte` for capabilities and ratings, `lte` for limits and sizes that must fit, `eq` for exact sizes and counts.
- **Use `string[]` and `number[]` for multi-valued properties** such as available colors, supported voltages or compatible models.
- **Use `boolean` for yes/no features,** for example `"waterproof": true`.
- **Use `text` only for long prose.** Short values that people filter on should be `string`.
- **Prices are numbers** without currency symbols, with the currency in a separate property mapped to `currency`.

### A complete example

The first delivery is a full delivery that defines schema version `products-v1`:

```json
{
  "feed": "products",
  "delivery_id": "products-2026-12-01-full",
  "mode": "full",
  "schema_version_id": "products-v1",
  "exported_at": "2026-12-01T02:00:00Z",
  "schema": {
    "properties": [
      { "name": "parent", "datatype": "string", "mapping": "parent-product-id" },
      { "name": "sku", "datatype": "string", "mapping": "sku" },
      { "name": "title", "datatype": "string", "mapping": "name" },
      { "name": "summary", "datatype": "text", "mapping": "description" },
      { "name": "url", "datatype": "string", "mapping": "product-webpage-url" },
      { "name": "image", "datatype": "string", "mapping": "product-image-url" },
      { "name": "price", "datatype": "number", "mapping": "list-price" },
      { "name": "currency", "datatype": "string", "mapping": "currency" },
      { "name": "in_stock", "datatype": "boolean", "mapping": "available" },
      { "name": "category", "datatype": "string[]", "mapping": "category" },
      { "name": "flow_rate", "description": "Maximum flow rate", "datatype": "number", "units": "L/min", "default_comparison_op": "gte" },
      { "name": "max_pressure", "description": "Maximum operating pressure", "datatype": "number", "units": "psi", "default_comparison_op": "gte" },
      { "name": "weight", "description": "Shipping weight", "datatype": "number", "units": "kg", "default_comparison_op": "lte" },
      { "name": "voltages", "description": "Supported supply voltages", "datatype": "number[]", "units": "V" },
      { "name": "material", "description": "Housing material", "datatype": "string" }
    ]
  },
  "files": [
    { "file_id": "part-001", "filename": "products-001.json", "format": "json", "size_bytes": 2817, "sha256": "<SHA-256 of products-001.json>" }
  ]
}
```

`products-001.json` holds two variants of one pump and a simple product:

```json
[
  {
    "id": "PX-100-SS",
    "op": "upsert",
    "properties": {
      "parent": "PX-100",
      "sku": "PX-100-SS",
      "title": "PX-100 Transfer Pump, Stainless Steel",
      "summary": "Self-priming transfer pump for clean water and light chemicals.",
      "url": "https://www.example.com/pumps/px-100?material=stainless",
      "image": "https://www.example.com/images/px-100-ss.jpg",
      "price": 849.0,
      "currency": "USD",
      "in_stock": true,
      "category": ["Pumps", "Transfer Pumps"],
      "flow_rate": 40,
      "max_pressure": 60,
      "weight": 12.5,
      "voltages": [115, 230],
      "material": "Stainless steel"
    }
  },
  {
    "id": "PX-100-CI",
    "op": "upsert",
    "properties": {
      "parent": "PX-100",
      "sku": "PX-100-CI",
      "title": "PX-100 Transfer Pump, Cast Iron",
      "summary": "Self-priming transfer pump for clean water and light chemicals.",
      "url": "https://www.example.com/pumps/px-100?material=cast-iron",
      "image": "https://www.example.com/images/px-100-ci.jpg",
      "price": 629.0,
      "currency": "USD",
      "in_stock": false,
      "category": ["Pumps", "Transfer Pumps"],
      "flow_rate": 40,
      "max_pressure": 50,
      "weight": 15.2,
      "voltages": [115, 230],
      "material": "Cast iron"
    }
  },
  {
    "id": "HK-7",
    "op": "upsert",
    "properties": {
      "sku": "HK-7",
      "title": "HK-7 Hose Kit",
      "url": "https://www.example.com/accessories/hk-7",
      "image": "https://www.example.com/images/hk-7.jpg",
      "price": 59.0,
      "currency": "USD",
      "in_stock": true,
      "category": ["Accessories"],
      "weight": 1.1
    }
  }
]
```

A later incremental delivery uses the same schema version, so it leaves `schema` out. It changes the cast-iron pump's price and stock, and removes the hose kit:

```json
{
  "feed": "products",
  "delivery_id": "products-2026-12-02-001",
  "mode": "incremental",
  "schema_version_id": "products-v1",
  "files": [
    { "file_id": "changes", "filename": "changes.jsonl", "format": "jsonl", "size_bytes": 612, "sha256": "<SHA-256 of changes.jsonl>" }
  ]
}
```

`changes.jsonl` (each line a complete record, as `upsert` replaces the whole record):

```
{"id":"PX-100-CI","op":"upsert","properties":{"parent":"PX-100","sku":"PX-100-CI","title":"PX-100 Transfer Pump, Cast Iron","summary":"Self-priming transfer pump for clean water and light chemicals.","url":"https://www.example.com/pumps/px-100?material=cast-iron","image":"https://www.example.com/images/px-100-ci.jpg","price":599.0,"currency":"USD","in_stock":true,"category":["Pumps","Transfer Pumps"],"flow_rate":40,"max_pressure":50,"weight":15.2,"voltages":[115,230],"material":"Cast iron"}}
{"id":"HK-7","op":"delete"}
```

### Without a schema

You can send product data without any schema. Navu then works out each property's type and units from the values, and looks for the standard fields by name (`price`, `image_url`, `sku` and so on). This works well for clearly named, consistently typed data. A schema is worth adding when:

- property names are abbreviations or codes,
- the standard fields have unusual names,
- numeric values need units that aren't obvious, or
- you want control over how values are compared.

You can start without a schema and add one later under a new `schema_version_id`.

### Tips

- **Keep ids stable** across deliveries; they are how Navu recognizes a product it already knows.
- **Send a `full` delivery periodically,** so that products removed from your system are removed from Navu even if a delete was missed.
- **Change `schema_version_id` whenever your layout changes,** and only then.
- **Map every standard field you have,** especially `name`, `product-webpage-url`, `product-image-url`, `list-price` and `available`.
- **Prefer more, well-described properties** over packing several facts into one string. `"voltages": [115, 230]` and `"material": "Cast iron"` are far more useful than `"specs": "115/230V, cast iron"`.
