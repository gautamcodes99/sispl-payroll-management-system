import type { Prisma } from '@prisma/client';

// An open removal is linked to its file. Restore closes the link while keeping
// the immutable document-level evidence (including the original file ID).
export const removal = {
  evidence: { path: ['action'], equals: 'PDF_ARCHIVED' },
} satisfies Prisma.ComplianceVerificationWhereInput;
export const visiblePdf = {
  reviews: { none: removal },
} satisfies Prisma.ComplianceDocumentFileWhereInput;
export const activePdf = {
  ...visiblePdf,
  revisions: { none: {} },
} satisfies Prisma.ComplianceDocumentFileWhereInput;
