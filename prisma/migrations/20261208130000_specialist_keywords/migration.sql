-- Слова для подбора врачей лежат на разделе. Пустой список значит «смотреть родителя».
-- Строки разделов не удаляем.

ALTER TABLE "service_categories"
ADD COLUMN "specialist_keywords" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

UPDATE "service_categories" SET "specialist_keywords" = ARRAY['стоматолог']::TEXT[] WHERE "slug" = 'dentistry';
UPDATE "service_categories" SET "specialist_keywords" = ARRAY['гинеколог']::TEXT[] WHERE "slug" = 'gynecology';
UPDATE "service_categories" SET "specialist_keywords" = ARRAY['невролог']::TEXT[] WHERE "slug" = 'neurology';
UPDATE "service_categories" SET "specialist_keywords" = ARRAY['уролог']::TEXT[] WHERE "slug" = 'urology';
UPDATE "service_categories" SET "specialist_keywords" = ARRAY['дерматов']::TEXT[] WHERE "slug" = 'dermatology';
UPDATE "service_categories" SET "specialist_keywords" = ARRAY['кардиолог']::TEXT[] WHERE "slug" = 'cardiology';
UPDATE "service_categories" SET "specialist_keywords" = ARRAY['ультразвуков']::TEXT[] WHERE "slug" = 'ultrasound';
UPDATE "service_categories" SET "specialist_keywords" = ARRAY['психолог']::TEXT[] WHERE "slug" = 'psihologicheskaya-pomosch';
