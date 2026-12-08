-- Этап 4. Разделы не удаляем. Услугу с тем же именем привязываем к листу.
-- Родитель с детьми не получает эту связь: иначе страница раздела увидит одну услугу
-- и существующий редирект спрячет поддерево. Так устроены «Имплантация» и «Хирургия».
-- Откат привязки — удаление строки service_category_links, не раздела.

UPDATE "services" AS s
SET "service_category_id" = matched.service_category_id
FROM (
    SELECT
        s2.service_id,
        min(sc.service_category_id) AS service_category_id,
        count(*) AS match_count
    FROM "services" s2
    JOIN "service_categories" sc
        ON lower(btrim(s2.title)) = lower(btrim(sc.name))
    WHERE s2.service_category_id IS NULL
      AND sc.is_active
      AND NOT EXISTS (
          SELECT 1
          FROM "service_categories" ch
          WHERE ch.parent_id = sc.service_category_id
      )
    GROUP BY s2.service_id
) AS matched
WHERE s.service_id = matched.service_id
  AND matched.match_count = 1;

INSERT INTO "service_category_links" ("service_id", "service_category_id")
SELECT s.service_id, sc.service_category_id
FROM "services" s
JOIN "service_categories" sc
    ON lower(btrim(s.title)) = lower(btrim(sc.name))
WHERE sc.is_active
  AND NOT EXISTS (
      SELECT 1
      FROM "service_categories" ch
      WHERE ch.parent_id = sc.service_category_id
  )
  AND NOT EXISTS (
      SELECT 1
      FROM "service_category_links" existing
      WHERE existing.service_id = s.service_id
        AND existing.service_category_id = sc.service_category_id
  );
