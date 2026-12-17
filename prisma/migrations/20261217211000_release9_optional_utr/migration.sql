BEGIN;
SET LOCAL lock_timeout = '5s';
-- Existing references remain unchanged. An empty string represents an omitted UTR.
ALTER TABLE "public"."InvoicePayment"
  DROP CONSTRAINT "InvoicePayment_utr_check",
  ADD CONSTRAINT "InvoicePayment_utr_check" CHECK ("utr" = '' OR btrim("utr") <> '');
COMMIT;
