-- Post-repair test checklist ticked by the technician in QC (required before SIAP_DIAMBIL).
ALTER TABLE "Ticket" ADD COLUMN "qcChecklist" JSONB;
