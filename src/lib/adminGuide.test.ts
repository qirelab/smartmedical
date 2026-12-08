import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  ADMIN_GUIDE_SECTIONS,
  adminGuideAt,
  adminGuideHrefs,
  adminGuidePath,
  adminGuidePlain,
} from "./adminGuide";

const root = process.cwd();

test("у справки девять устойчивых адресов, обзор без хвоста", () => {
  assert.deepEqual(
    ADMIN_GUIDE_SECTIONS.map((section) => section.slug),
    ["obzor", "kategorii", "uslugi", "menu", "specialisty", "kontent", "voprosy", "obrashcheniya", "ostorozhno"]
  );
  assert.equal(new Set(ADMIN_GUIDE_SECTIONS.map((section) => section.slug)).size, 9);
  assert.equal(adminGuidePath("obzor"), "/admin/guide");
  assert.equal(adminGuidePath("uslugi"), "/admin/guide/uslugi");
  assert.equal(adminGuidePath("netu"), "/admin/guide/netu");
});

test("чужой slug пустой, соседи идут по порядку оглавления", () => {
  assert.deepEqual(adminGuideAt("netu"), { section: null, prev: null, next: null });

  const first = adminGuideAt("obzor");
  assert.equal(first.prev, null);
  assert.equal(first.next?.slug, "kategorii");

  const middle = adminGuideAt("kategorii");
  assert.equal(middle.prev?.slug, "obzor");
  assert.equal(middle.next?.slug, "uslugi");

  const last = adminGuideAt("ostorozhno");
  assert.equal(last.next, null);
  assert.equal(last.prev?.slug, "obrashcheniya");
});

test("якорь в оглавлении совпадает с карточкой и не повторяется", () => {
  for (const section of ADMIN_GUIDE_SECTIONS) {
    const ids = section.cards.map((card) => card.id).filter((id): id is string => Boolean(id));
    assert.equal(new Set(ids).size, ids.length, section.slug);
    for (const part of section.parts ?? []) {
      const card = section.cards.find((item) => item.id === part.id);
      assert.ok(card?.title, `${section.slug}#${part.id}`);
    }
  }
});

test("внутренние ссылки справки ведут только в существующие главы", () => {
  const known = new Set(ADMIN_GUIDE_SECTIONS.map(adminGuidePathFromSection));
  for (const href of adminGuideHrefs()) {
    assert.ok(known.has(href), href);
  }
  assert.ok(adminGuideHrefs().includes("/admin/guide/specialisty"));
});

function adminGuidePathFromSection(section: { slug: string }) {
  return adminGuidePath(section.slug);
}

test("привязка услуги пишется только сохранением и не удаляет карточку", () => {
  const text = adminGuidePlain("kategorii");
  assert.match(text, /Новую услугу здесь создать нельзя/);
  assert.match(text, /«Сохранить» записывает привязку/);
  assert.match(text, /«Убрать» снимает её только с этого раздела/);
  assert.match(text, /Карточка услуги не удаляется/);
  assert.match(text, /«Отмена» забывает/);
});

test("одинаковое имя прячет пункт, одна буква и родитель с детьми оставляют список", () => {
  const text = adminGuidePlain("menu");
  assert.match(text, /буква в букву/);
  assert.match(text, /Дермоскопия кожи/);
  assert.match(text, /«вене», в другом «вено»/);
  assert.match(text, /Имплантация/);
  assert.match(text, /Хирургия/);
  assert.match(text, /только у раздела без подразделов/);
  assert.match(text, /не один и тот же «Стоматология»/);
});

test("пустые слова подраздела берутся у родителя, ручные врачи выше подбора", () => {
  const text = adminGuidePlain("specialisty");
  assert.match(text, /взять слова у родителя|возьмутся слова ближайшего родителя/);
  assert.match(text, /Свои слова у подраздела перекрывают родителя/);
  assert.match(text, /Сначала врачи, отмеченные галочками/);
  assert.match(text, /не лишает ручных врачей/);
});

test("книжки на страницах панели зовут ту же функцию, что и оглавление", () => {
  const services = fs.readFileSync(path.join(root, "src/app/admin/services/page.tsx"), "utf8");
  const categories = fs.readFileSync(path.join(root, "src/app/admin/service-categories/page.tsx"), "utf8");
  const overview = fs.readFileSync(path.join(root, "src/app/admin/guide/page.tsx"), "utf8");
  const chapter = fs.readFileSync(path.join(root, "src/app/admin/guide/[slug]/page.tsx"), "utf8");
  const view = fs.readFileSync(path.join(root, "src/components/SMAdmin/SMAdminGuideView.tsx"), "utf8");

  assert.match(services, /adminGuidePath\('uslugi'\)/);
  assert.match(categories, /adminGuidePath\('kategorii'\)/);
  assert.match(overview, /slug="obzor"/);
  assert.match(chapter, /AdminGuideView/);
  assert.match(view, /adminGuideAt\(slug\)/);
  assert.match(view, /Такого раздела нет/);
  assert.doesNotMatch(view, /const sections/);
});
