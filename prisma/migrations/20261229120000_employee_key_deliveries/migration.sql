-- Entregas de llaves de combustible y de tacógrafo en el legajo del empleado.

-- CreateEnum
CREATE TYPE "employee_key_kind" AS ENUM ('combustible', 'tacografo');

-- CreateTable
CREATE TABLE "employee_key_deliveries" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "company_id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "kind" "employee_key_kind" NOT NULL,
    "delivered_at" DATE NOT NULL,
    "key_number" TEXT,
    "pin_encrypted" TEXT,
    "returned_at" DATE,
    "signed_document_path" TEXT,
    "signed_document_at" TIMESTAMPTZ,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "employee_key_deliveries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "employee_key_deliveries_company_id_idx" ON "employee_key_deliveries"("company_id");

-- CreateIndex
CREATE INDEX "employee_key_deliveries_employee_id_kind_idx" ON "employee_key_deliveries"("employee_id", "kind");

-- AddForeignKey
ALTER TABLE "employee_key_deliveries" ADD CONSTRAINT "employee_key_deliveries_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_key_deliveries" ADD CONSTRAINT "employee_key_deliveries_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

