export const CUSTOM_UPLOAD_ALLOWED_MIME_TYPES = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
];

const byExtension: Record<string, string> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  txt: 'text/plain',
  csv: 'text/csv',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

export function getEffectiveMimeType(file: Pick<File, 'name' | 'type'>): string {
  const type = file.type.toLowerCase();
  if (type === 'image/x-png') return 'image/png';
  // Multipart parsers can turn an empty browser MIME type into octet-stream.
  if (type && type !== 'application/octet-stream') return type;
  const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
  return Object.hasOwn(byExtension, extension) ? byExtension[extension]! : 'application/octet-stream';
}

export function uploadIssue(
  file: Pick<File, 'name' | 'type' | 'size'>,
  requirement?: { allowed_mime_types?: string[]; max_size_mb: number },
) {
  if (!file.size) return 'Empty file';
  const allowed = requirement ? requirement.allowed_mime_types : CUSTOM_UPLOAD_ALLOWED_MIME_TYPES;
  if (allowed?.length && !allowed.includes(getEffectiveMimeType(file))) return 'File type not accepted';
  const limit = requirement ? requirement.max_size_mb ?? 25 : 50;
  return file.size > limit * 1024 * 1024 ? `Max ${limit} MB` : null;
}
