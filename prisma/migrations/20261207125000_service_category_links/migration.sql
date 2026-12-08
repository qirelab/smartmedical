-- Услуга может состоять в нескольких разделах.
-- service_category_id на services не трогаем: это основной раздел.
-- Строки service_categories не удаляем и не меняем.

CREATE TABLE "service_category_links" (
    "service_id" INTEGER NOT NULL,
    "service_category_id" INTEGER NOT NULL,

    CONSTRAINT "service_category_links_pkey" PRIMARY KEY ("service_id", "service_category_id")
);

CREATE INDEX "service_category_links_service_category_id_idx" ON "service_category_links"("service_category_id");

ALTER TABLE "service_category_links" ADD CONSTRAINT "service_category_links_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("service_id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "service_category_links" ADD CONSTRAINT "service_category_links_service_category_id_fkey" FOREIGN KEY ("service_category_id") REFERENCES "service_categories"("service_category_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Заливка из текущего основного раздела. Услуги без service_category_id пропускаются.
INSERT INTO "service_category_links" ("service_id", "service_category_id")
SELECT "service_id", "service_category_id"
FROM "services"
WHERE "service_category_id" IS NOT NULL;
