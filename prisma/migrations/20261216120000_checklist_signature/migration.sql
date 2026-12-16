-- Firma del chofer en los checklists: se dibuja en pantalla al guardar y queda en
-- la respuesta. Cada checklist conserva la suya; la primera se archiva además en
-- el legajo como documento de tipo "Firma".

-- AlterTable
ALTER TABLE "form_answers" ADD COLUMN     "employee_id" UUID,
ADD COLUMN     "signature_ip" TEXT,
ADD COLUMN     "signature_path" TEXT,
ADD COLUMN     "signature_user_agent" TEXT,
ADD COLUMN     "signed_at" TIMESTAMPTZ,
ADD COLUMN     "signer_full_name" TEXT;

-- CreateIndex
CREATE INDEX "form_answers_employee_id_idx" ON "form_answers"("employee_id");

-- AddForeignKey
ALTER TABLE "form_answers" ADD CONSTRAINT "form_answers_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- El trigger document_employee_changes_trigger copia documents_employees.user_id a
-- modified_by en cada alta. El chofer entra por QR con su CUIL, sin usuario: con
-- NOT NULL el alta de su firma en el legajo fallaba. Se registra el cambio sin autor.
-- AlterTable
ALTER TABLE "documents_employees_logs" ALTER COLUMN "modified_by" DROP NOT NULL;
