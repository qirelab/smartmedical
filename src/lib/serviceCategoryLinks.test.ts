import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  attachCategorySelection,
  mapMenuTree,
  menuServiceItems,
  orderCategoryIds,
  resolveServiceCategoryIds,
  sectionLabel,
  selectionFromLinks,
  serviceLookupOr,
  servicesFromCategoryLinks,
  shouldRedirectToOnlyService,
  specialistReplacement,
  toggleCategoryId,
  activeMenuId,
  diffCategoryServices,
  nextPrimaryCategory,
  doctorsMatchingKeywords,
  keywordsForService,
  mergeDoctors,
} from "./serviceCategoryLinks";

test("массив разделов важнее одиночного поля, первый id основной", () => {
  assert.deepEqual(
    resolveServiceCategoryIds({
      service_category_ids: ["12", 4, "12", 0, "нет", -3],
      service_category_id: 99,
    }),
    [12, 4]
  );
});

test("пустое поле массива откатывается к старому одному разделу", () => {
  assert.deepEqual(
    resolveServiceCategoryIds({ service_category_ids: [], service_category_id: "8" }),
    [8]
  );
  assert.deepEqual(resolveServiceCategoryIds({ service_category_id: "" }), []);
});

test("основной раздел встаёт первым и не теряется, если связи ещё нет", () => {
  assert.deepEqual(orderCategoryIds(4, [9, 4, 9]), [4, 9]);
  assert.deepEqual(selectionFromLinks(4, [9]), [4, 9]);
  assert.deepEqual(selectionFromLinks(null, []), []);
});

test("снятие галочки сохраняет порядок, новый раздел добавляется в конец", () => {
  assert.deepEqual(toggleCategoryId(["4", "9"], "9"), ["4"]);
  assert.deepEqual(toggleCategoryId(["4"], "4"), []);
  assert.deepEqual(toggleCategoryId(["4"], "9"), ["4", "9"]);
});

test("услуги раздела без повторов и по названию", () => {
  const services = servicesFromCategoryLinks([
    { service: { id: 2, title: "Яблоко" } },
    { service: { id: 2, title: "Яблоко" } },
    { service: { id: 1, title: "Арбуз" } },
  ]);
  assert.deepEqual(services.map((service) => service.id), [1, 2]);
});

test("поиск услуги идёт по связям, а не по одному service_category_id", () => {
  assert.deepEqual(serviceLookupOr({ serviceCategoryId: 15, legacyCategoryId: 3 }), [
    { category_id: 3 },
    { categoryLinks: { some: { service_category_id: 15 } } },
  ]);
  assert.deepEqual(serviceLookupOr({ serviceCategoryId: 15 }), [
    { categoryLinks: { some: { service_category_id: 15 } } },
  ]);
});

test("ответ админки отдаёт разделы, основной первый, сырую связь не тащит", () => {
  const presented = attachCategorySelection({
    id: 7,
    service_category_id: 4,
    categoryLinks: [
      { service_category_id: 9, serviceCategory: { id: 9, name: "Гинекология", slug: "gynecology" } },
      { service_category_id: 4, serviceCategory: { id: 4, name: "УЗИ", slug: "ultrasound" } },
    ],
  });
  assert.equal("categoryLinks" in presented, false);
  assert.deepEqual(presented.service_category_ids, [4, 9]);
  assert.deepEqual(presented.serviceCategories.map((category) => category.slug), ["ultrasound", "gynecology"]);
});

test("двойник не рисуется отдельным пунктом меню", () => {
  assert.deepEqual(
    menuServiceItems({
      name: "Временные коронки",
      services: [{ id: 277, title: "Временные коронки" }],
    }).map((service) => service.id),
    []
  );

  assert.deepEqual(
    menuServiceItems({
      name: "Ортопедия",
      services: [
        { id: 277, title: "Временные коронки" },
        { id: 281, title: "Коронки из диоксида циркония" },
      ],
      children: [{ name: "Временные коронки" }, { name: "Коронки из диоксида циркония" }],
    }).map((service) => service.id),
    []
  );

  assert.deepEqual(
    menuServiceItems({
      name: "Ортопедия",
      services: [
        { id: 277, title: "Временные коронки" },
        { id: 281, title: "Коронки из диоксида циркония" },
      ],
      children: [{ name: "Виниры" }],
    }).map((service) => service.id),
    [277, 281]
  );
});

test("привязка двойников не удаляет разделы и не вешает услугу на родителя с детьми", () => {
  const sql = fs.readFileSync(
    path.join(process.cwd(), "prisma/migrations/20261207131000_link_same_name_services/migration.sql"),
    "utf8"
  );
  const statements = sql
    .replace(/--[^\n]*/g, "")
    .replace(/ON DELETE CASCADE/gi, "")
    .replace(/ON UPDATE CASCADE/gi, "");
  assert.doesNotMatch(statements, /\b(DELETE|DROP|TRUNCATE)\b/i);
  assert.match(sql, /INSERT INTO "service_category_links"/);
  assert.match(sql, /NOT EXISTS \(\s*SELECT 1\s*FROM "service_categories" ch/);
  assert.match(sql, /s2\.service_category_id IS NULL/);
});

test("миграция не удаляет разделы и заливает только услуги с разделом", () => {
  const sql = fs.readFileSync(
    path.join(process.cwd(), "prisma/migrations/20261207125000_service_category_links/migration.sql"),
    "utf8"
  );
  const statements = sql
    .replace(/--[^\n]*/g, "")
    .replace(/ON DELETE CASCADE/gi, "")
    .replace(/ON UPDATE CASCADE/gi, "");
  assert.doesNotMatch(statements, /\b(DELETE|DROP|TRUNCATE|UPDATE)\b/i);
  assert.match(sql, /CREATE TABLE "service_category_links"/);
  assert.match(sql, /ON DELETE CASCADE/);
  assert.match(sql, /WHERE "service_category_id" IS NOT NULL/);
  assert.match(sql, /REFERENCES "services"\("service_id"\)/);
  assert.match(sql, /REFERENCES "service_categories"\("service_category_id"\)/);
});

test("лист с одной услугой уходит в описание, раздел с детьми остаётся", () => {
  assert.equal(shouldRedirectToOnlyService(1, 0), true);
  assert.equal(shouldRedirectToOnlyService(1, 2), false);
  assert.equal(shouldRedirectToOnlyService(4, 0), false);
});

test("дерево меню не обрезается на третьем уровне", () => {
  const mapped = mapMenuTree({
    id: "a",
    title: "A",
    children: [{
      id: "b",
      title: "B",
      children: [{
        id: "c",
        title: "C",
        children: [{ id: "d", title: "D" }],
      }],
    }],
  });
  assert.equal(mapped.children?.[0].children?.[0].children?.[0].slug, "d");
});

test("подпись раздела берёт адрес, на котором стоит посетитель, а не старую Стоматологию", () => {
  const section = sectionLabel({
    category: { name: "Стоматология", slug: "dentistry" },
    serviceCategory: { name: "УЗИ", slug: "ultrasound" },
    viewedSection: { name: "УЗИ молочных желез", slug: "breast-ultrasound" },
  });
  assert.deepEqual(section, { name: "УЗИ молочных желез", slug: "breast-ultrasound" });

  const primary = sectionLabel({
    category: { name: "Стоматология", slug: "dentistry" },
    serviceCategory: { name: "УЗИ", slug: "ultrasound" },
  });
  assert.equal(primary.name, "УЗИ");
});

test("открытая услуга подсвечивается по адресу из трёх частей", () => {
  assert.equal(activeMenuId("/services/ultrasound/308"), "ultrasound/308");
  assert.equal(activeMenuId("/services/ultrasound"), "ultrasound");
  assert.equal(activeMenuId("/services"), null);
});

test("слова берутся у ближайшего предка, врачи ручные идут первыми", () => {
  const categories = new Map([
    [1, { parent_id: null, specialist_keywords: ["стоматолог"] }],
    [2, { parent_id: 1, specialist_keywords: [] }],
  ]);
  assert.deepEqual(keywordsForService([2], categories), ["стоматолог"]);

  const doctors = [
    { id: 1, specialization: "Врач стоматолог-хирург  " },
    { id: 2, specialization: "Врач-невролог" },
    { id: 3, specialization: "Врач-дерматовенеролог" },
    { id: 4, specialization: "Психолог" },
  ];
  const matched = doctorsMatchingKeywords(doctors, ["стоматолог", "дерматов"]);
  assert.deepEqual(matched.map((doctor) => doctor.id), [1, 3]);

  const merged = mergeDoctors([{ id: 2, specialization: "Врач-невролог" }], matched);
  assert.deepEqual(merged.map((doctor) => doctor.id), [2, 1, 3]);
});

test("нет массива врачей — связи не переписываются", () => {
  assert.equal(specialistReplacement(undefined), undefined);
  assert.deepEqual(specialistReplacement([]), { deleteMany: {}, create: [] });
  assert.deepEqual(specialistReplacement(["4", 4, "нет"]), { deleteMany: {}, create: [{ specialist_id: 4 }] });
});

test("слова специализаций не удаляют разделы", () => {
  const sql = fs.readFileSync(
    path.join(process.cwd(), "prisma/migrations/20261208130000_specialist_keywords/migration.sql"),
    "utf8"
  );
  assert.doesNotMatch(sql.replace(/--[^\n]*/g, ""), /\b(DELETE|DROP|TRUNCATE)\b/i);
  assert.match(sql, /психолог/);
  assert.match(sql, /psihologicheskaya-pomosch/);
});

test("привязка услуги к разделу копится до сохранения и не создаёт услугу", () => {
  assert.deepEqual(diffCategoryServices([1, 2], [2, 3]), { add: [3], remove: [1] });
  assert.deepEqual(diffCategoryServices([1], []), { add: [], remove: [1] });
  assert.equal(nextPrimaryCategory(null, 10, [], false), 10);
  assert.equal(nextPrimaryCategory(4, 10, [4], false), 4);
  assert.equal(nextPrimaryCategory(10, 10, [10, 4], true), 4);
  assert.equal(nextPrimaryCategory(10, 10, [10], true), null);
});
