export interface CategoryLinkRow {
  service_category_id: number;
  serviceCategory: { id: number; name: string; slug: string } | null;
}

export function parseCategoryId(value: unknown): number | null {
  if (typeof value === "number" && Number.isInteger(value) && value > 0) {
    return value;
  }
  if (typeof value === "string" && /^[1-9]\d*$/.test(value.trim())) {
    return parseInt(value.trim(), 10);
  }
  return null;
}

export function parseCategoryIdList(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  const ids: number[] = [];
  const seen = new Set<number>();
  for (const item of value) {
    const id = parseCategoryId(item);
    if (id == null || seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  return ids;
}

/** Массив, если он непустой. Иначе одно старое поле. Первый id — основной раздел. */
export function resolveServiceCategoryIds(body: {
  service_category_ids?: unknown;
  service_category_id?: unknown;
}): number[] {
  const fromList = parseCategoryIdList(body.service_category_ids);
  if (fromList.length > 0) return fromList;
  const single = parseCategoryId(body.service_category_id);
  return single == null ? [] : [single];
}

export function orderCategoryIds(primaryId: number | null, linkIds: number[]): number[] {
  const unique: number[] = [];
  const seen = new Set<number>();
  for (const id of linkIds) {
    if (seen.has(id)) continue;
    seen.add(id);
    unique.push(id);
  }
  if (primaryId != null && seen.has(primaryId)) {
    return [primaryId, ...unique.filter((id) => id !== primaryId)];
  }
  return unique;
}

/** Основной раздел остаётся в списке, даже если строки связи ещё нет. */
export function selectionFromLinks(primaryId: number | null, linkIds: number[]): number[] {
  const withPrimary =
    primaryId != null && !linkIds.includes(primaryId) ? [primaryId, ...linkIds] : linkIds;
  return orderCategoryIds(primaryId, withPrimary);
}

export function toggleCategoryId(current: string[], id: string): string[] {
  if (current.includes(id)) return current.filter((item) => item !== id);
  return [...current, id];
}

function sameTitle(left: string, right: string): boolean {
  return left.trim().toLocaleLowerCase("ru") === right.trim().toLocaleLowerCase("ru");
}

/**
 * Услуга-двойник не становится отдельным пунктом.
 * Прячется, если она одна в разделе и имя совпало, либо если так же называется дочерний раздел:
 * в меню остаётся раздел, а страница раздела открывает услугу редиректом.
 */
export function menuServiceItems<T extends { id: number; title: string }>(category: {
  name: string;
  services?: T[];
  children?: { name: string }[];
}): T[] {
  const services = category.services ?? [];
  const childNames = (category.children ?? []).map((child) => child.name);
  return services.filter((service) => {
    const onlyMirror =
      services.length === 1 && sameTitle(service.title, category.name);
    const namedLikeChild = childNames.some((name) => sameTitle(name, service.title));
    return !onlyMirror && !namedLikeChild;
  });
}

export function shouldRedirectToOnlyService(serviceCount: number, childCategoryCount: number): boolean {
  return childCategoryCount === 0 && serviceCount === 1;
}

export function sectionLabel(service: {
  category: { name: string; slug: string };
  serviceCategory?: { name: string; slug: string } | null;
  viewedSection?: { name: string; slug: string } | null;
}): { name: string; slug: string } {
  return service.viewedSection ?? service.serviceCategory ?? service.category;
}

export interface MenuTreeItem {
  id: string;
  title: string;
  icon?: string;
  description?: string;
  children?: MenuTreeItem[];
}

export interface MenuTreeCategory {
  id: string;
  name: string;
  slug: string;
  icon: string | null;
  description: string | null;
  children?: MenuTreeCategory[];
}

export function mapMenuTree(item: MenuTreeItem): MenuTreeCategory {
  return {
    id: item.id,
    name: item.title,
    slug: item.id,
    icon: item.icon || null,
    description: item.description || null,
    children: item.children?.map(mapMenuTree),
  };
}

export function activeMenuId(pathname: string): string | null {
  const parts = pathname.split("/").filter(Boolean);
  if (parts[0] !== "services" || parts.length < 2) return null;
  if (parts.length >= 3) return `${parts[1]}/${parts[2]}`;
  return parts[1];
}

export function parseKeywordList(value: unknown): string[] {
  const raw = Array.isArray(value) ? value.map((item) => String(item)) : typeof value === "string" ? value.split(/[,;\n]/) : [];
  const seen = new Set<string>();
  const words: string[] = [];
  for (const item of raw) {
    const word = item.trim();
    const key = word.toLocaleLowerCase("ru");
    if (!word || seen.has(key)) continue;
    seen.add(key);
    words.push(word);
  }
  return words;
}

export interface KeywordCategory {
  parent_id: number | null;
  specialist_keywords: string[];
}

/** От каждого раздела вверх до первого непустого списка слов. */
export function keywordsForService(
  categoryIds: number[],
  categories: Map<number, KeywordCategory>
): string[] {
  const words: string[] = [];
  const seenWords = new Set<string>();
  for (const start of categoryIds) {
    let current: number | null = start;
    const seenNodes = new Set<number>();
    while (current != null && !seenNodes.has(current)) {
      seenNodes.add(current);
      const node = categories.get(current);
      if (!node) break;
      const list = node.specialist_keywords.map((word) => word.trim()).filter(Boolean);
      if (list.length > 0) {
        for (const word of list) {
          const key = word.toLocaleLowerCase("ru");
          if (seenWords.has(key)) continue;
          seenWords.add(key);
          words.push(word);
        }
        break;
      }
      current = node.parent_id;
    }
  }
  return words;
}

export function doctorsMatchingKeywords<T extends { specialization: string }>(
  doctors: T[],
  keywords: string[]
): T[] {
  const needles = keywords.map((word) => word.trim().toLocaleLowerCase("ru")).filter(Boolean);
  if (needles.length === 0) return [];
  return doctors.filter((doctor) => {
    const text = doctor.specialization.toLocaleLowerCase("ru");
    return needles.some((needle) => text.includes(needle));
  });
}

export function mergeDoctors<T extends { id: number }>(manual: T[], matched: T[]): T[] {
  const seen = new Set<number>();
  const merged: T[] = [];
  for (const doctor of [...manual, ...matched]) {
    if (seen.has(doctor.id)) continue;
    seen.add(doctor.id);
    merged.push(doctor);
  }
  return merged;
}

export function splitDoctorsByKeywords<T extends { id: number; specialization: string }>(
  doctors: T[],
  keywords: string[]
): { matching: T[]; rest: T[] } {
  const matching = doctorsMatchingKeywords(doctors, keywords);
  const ids = new Set(matching.map((doctor) => doctor.id));
  return {
    matching,
    rest: doctors.filter((doctor) => !ids.has(doctor.id)),
  };
}

/** Нет массива — связи врачей не трогаем. Пустой массив — явная очистка. */
export function specialistReplacement(ids: unknown): { deleteMany: Record<string, never>; create: { specialist_id: number }[] } | undefined {
  if (!Array.isArray(ids)) return undefined;
  const create = [];
  const seen = new Set<number>();
  for (const id of ids) {
    const parsed = typeof id === "number" ? id : parseInt(String(id), 10);
    if (!Number.isInteger(parsed) || parsed <= 0 || seen.has(parsed)) continue;
    seen.add(parsed);
    create.push({ specialist_id: parsed });
  }
  return { deleteMany: {}, create };
}

export function diffCategoryServices(currentIds: number[], desiredIds: number[]): { add: number[]; remove: number[] } {
  const desired: number[] = [];
  const wanted = new Set<number>();
  for (const id of desiredIds) {
    if (!Number.isInteger(id) || id <= 0 || wanted.has(id)) continue;
    wanted.add(id);
    desired.push(id);
  }
  const current = new Set(currentIds);
  return {
    add: desired.filter((id) => !current.has(id)),
    remove: currentIds.filter((id) => !wanted.has(id)),
  };
}

/** При добавлении пустой основной раздел становится этим. При снятии основного берётся другая связь. */
export function nextPrimaryCategory(
  primary: number | null,
  categoryId: number,
  otherCategoryIds: number[],
  removed: boolean
): number | null {
  if (!removed) {
    return primary == null ? categoryId : primary;
  }
  if (primary !== categoryId) return primary;
  return otherCategoryIds.find((id) => id !== categoryId) ?? null;
}

export function servicesFromCategoryLinks<T extends { id: number; title: string }>(
  links: { service: T }[]
): T[] {
  const seen = new Set<number>();
  const services: T[] = [];
  for (const link of links) {
    if (seen.has(link.service.id)) continue;
    seen.add(link.service.id);
    services.push(link.service);
  }
  return services.sort((a, b) => a.title.localeCompare(b.title, "ru"));
}

export function serviceLookupOr(args: {
  legacyCategoryId?: number;
  serviceCategoryId?: number;
}): Record<string, unknown>[] {
  const or: Record<string, unknown>[] = [];
  if (args.legacyCategoryId != null) {
    or.push({ category_id: args.legacyCategoryId });
  }
  if (args.serviceCategoryId != null) {
    or.push({
      categoryLinks: { some: { service_category_id: args.serviceCategoryId } },
    });
  }
  return or;
}

export function attachCategorySelection<T extends { service_category_id: number | null; categoryLinks?: CategoryLinkRow[] }>(
  service: T
) {
  const links = service.categoryLinks ?? [];
  const service_category_ids = selectionFromLinks(
    service.service_category_id,
    links.map((link) => link.service_category_id)
  );
  const byId = new Map<number, { id: number; name: string; slug: string }>();
  for (const link of links) {
    if (link.serviceCategory) byId.set(link.service_category_id, link.serviceCategory);
  }
  const serviceCategories = service_category_ids
    .map((id) => byId.get(id))
    .filter((category): category is { id: number; name: string; slug: string } => Boolean(category));
  const { categoryLinks: _links, ...rest } = service;
  return { ...rest, service_category_ids, serviceCategories };
}
