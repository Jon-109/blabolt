import { createHash } from 'crypto';

const PDF_HEADER = Buffer.from('%PDF-');
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const ZIP_SIGNATURE = Buffer.from([0x50, 0x4b, 0x03, 0x04]);

function startsWith(buffer: Buffer, signature: Buffer): boolean {
  return buffer.length >= signature.length && buffer.subarray(0, signature.length).equals(signature);
}

function isPdf(buffer: Buffer): boolean {
  return buffer.subarray(0, 1024).includes(PDF_HEADER);
}

function isZipContainer(buffer: Buffer): boolean {
  return startsWith(buffer, ZIP_SIGNATURE);
}

function zipContainsMarker(buffer: Buffer, marker: string): boolean {
  return buffer.includes(Buffer.from(marker));
}

function isUtf8TextWithoutControlBinary(buffer: Buffer): boolean {
  if (buffer.includes(0)) return false;
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    return true;
  } catch {
    return false;
  }
}

export function validateUploadFileContent(buffer: Buffer, mimeType: string): string | null {
  if (buffer.length === 0) {
    return 'The uploaded file is empty.';
  }

  switch (mimeType.toLowerCase()) {
    case 'application/pdf':
      return isPdf(buffer) ? null : 'The file contents do not match a PDF document.';
    case 'image/png':
      return startsWith(buffer, PNG_SIGNATURE) ? null : 'The file contents do not match a PNG image.';
    case 'image/jpeg':
      return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff
        ? null
        : 'The file contents do not match a JPEG image.';
    case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
      return isZipContainer(buffer) && zipContainsMarker(buffer, 'word/')
        ? null
        : 'The file contents do not match a DOCX document.';
    case 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':
      return isZipContainer(buffer) && zipContainsMarker(buffer, 'xl/')
        ? null
        : 'The file contents do not match an XLSX spreadsheet.';
    case 'text/plain':
    case 'text/csv':
      return isUtf8TextWithoutControlBinary(buffer) ? null : 'The file contents are not valid UTF-8 text.';
    default:
      return 'This file type is not supported for upload.';
  }
}

export function hashUploadFileContent(buffer: Buffer): string {
  return createHash('sha256').update(buffer).digest('hex');
}
