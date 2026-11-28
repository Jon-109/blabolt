import { describe, expect, it } from 'vitest';
import { hashUploadFileContent, validateUploadFileContent } from '@/lib/server/upload-validation';

describe('upload content validation', () => {
  it('accepts files whose contents match supported document types', () => {
    expect(validateUploadFileContent(Buffer.from('%PDF-1.7\nbody'), 'application/pdf')).toBeNull();
    expect(validateUploadFileContent(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]), 'image/png')).toBeNull();
    expect(validateUploadFileContent(Buffer.from([0xff, 0xd8, 0xff, 0x01]), 'image/jpeg')).toBeNull();
    expect(validateUploadFileContent(Buffer.from('revenue,100\n'), 'text/plain')).toBeNull();
  });

  it('accepts office containers only when the expected document family is present', () => {
    const docx = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from('zip-entry-word/document.xml')]);
    const xlsx = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from('zip-entry-xl/workbook.xml')]);

    expect(validateUploadFileContent(docx, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')).toBeNull();
    expect(validateUploadFileContent(xlsx, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')).toBeNull();
    expect(validateUploadFileContent(xlsx, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')).toContain('DOCX');
  });

  it('rejects empty, mismatched, executable, and binary-text uploads', () => {
    expect(validateUploadFileContent(Buffer.alloc(0), 'application/pdf')).toContain('empty');
    expect(validateUploadFileContent(Buffer.from('MZ executable'), 'application/pdf')).toContain('PDF');
    expect(validateUploadFileContent(Buffer.from('not a png'), 'image/png')).toContain('PNG');
    expect(validateUploadFileContent(Buffer.from([0x50, 0x4b, 0x03, 0x04]), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')).toContain('XLSX');
    expect(validateUploadFileContent(Buffer.from([0x00, 0x01]), 'text/plain')).toContain('UTF-8');
    expect(validateUploadFileContent(Buffer.from('%PDF-1.7\n'), 'application/octet-stream')).toContain('not supported');
  });

  it('produces stable SHA-256 integrity hashes for scan correlation', () => {
    expect(hashUploadFileContent(Buffer.from('revenue,100\n'))).toBe(
      '3f5eaa2db3e0df3df07f955f682a8de7c7af729e08bf7176bb66eb732010149f',
    );
  });
});
