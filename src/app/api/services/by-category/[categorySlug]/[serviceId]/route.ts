import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getServiceTitleByServiceId, getServiceKeywords } from '@/utils/serviceMapping';
import {
  doctorsMatchingKeywords,
  keywordsForService,
  mergeDoctors,
  serviceLookupOr,
} from '@/lib/serviceCategoryLinks';

async function withMatchedDoctors<T extends { id: number; service_category_id?: number | null; specialists?: { id: number }[] }>(
  service: T
): Promise<T> {
  const [links, categories, doctors] = await Promise.all([
    prisma.serviceCategoryLink.findMany({
      where: { service_id: service.id },
      select: { service_category_id: true },
    }),
    prisma.serviceCategory.findMany({
      select: { id: true, parent_id: true, specialist_keywords: true },
    }),
    prisma.specialist.findMany({
      include: { category: true },
    }),
  ]);
  const categoryIds = [
    ...links.map((link: { service_category_id: number }) => link.service_category_id),
    ...(service.service_category_id ? [service.service_category_id] : []),
  ];
  const keywords = keywordsForService(
    categoryIds,
    new Map(categories.map((category: { id: number; parent_id: number | null; specialist_keywords: string[] }) => [
      category.id,
      { parent_id: category.parent_id, specialist_keywords: category.specialist_keywords },
    ]))
  );
  return {
    ...service,
    specialists: mergeDoctors(service.specialists ?? [], doctorsMatchingKeywords(doctors, keywords)),
  };
}

function withViewedSection<T extends object>(
  service: T,
  section: { name: string; slug: string } | null
) {
  if (!section) return service;
  return { ...service, viewedSection: { name: section.name, slug: section.slug } };
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ categorySlug: string; serviceId: string }> }
) {
  try {
    const { categorySlug, serviceId } = await params;

    // Сначала пытаемся найти в новой структуре ServiceCategory
    // @ts-ignore
    const serviceCategory = await prisma.serviceCategory.findUnique({
      where: { slug: categorySlug },
    });

    // Если не нашли в ServiceCategory, ищем в старой структуре Category
    const category = serviceCategory ? null : await prisma.category.findUnique({
      where: { slug: categorySlug },
    });

    const viewedSection = serviceCategory
      ? { name: serviceCategory.name, slug: serviceCategory.slug }
      : category
        ? { name: category.name, slug: category.slug }
        : null;

    if (!serviceCategory && !category) {
      return NextResponse.json(
        { error: 'Category not found' },
        { status: 404 }
      );
    }

    // Пытаемся определить, является ли serviceId числом (id) или строкой (название)
    const serviceIdNumber = parseInt(serviceId);
    const isNumericId = !isNaN(serviceIdNumber);

    let service: any = null;

    if (isNumericId) {
      // Если serviceId - число, ищем по id
      // Ищем либо по category_id (старая структура) либо по service_category_id (новая структура)
      const lookupOr = serviceLookupOr({
        legacyCategoryId: category?.id,
        serviceCategoryId: serviceCategory?.id,
      });
      service = lookupOr.length === 0 ? null : await prisma.service.findFirst({
        where: {
          id: serviceIdNumber,
          OR: lookupOr,
        },
        include: {
          category: true,
          serviceCategory: true,
          specialists: {
            include: {
              specialist: {
                include: {
                  category: true,
                },
              },
            },
          },
          questions: true,
          feedbacks: {
            orderBy: {
              date: 'desc',
            },
          },
        },
      });

      // Transform data
      if (service) {
        service = {
          ...service,
          specialists: service.specialists.map((ss: (typeof service.specialists)[number]) => ss.specialist),
        };
      }
    } else {
      // Если serviceId - строка, сначала пытаемся получить точное название из маппинга
      const serviceTitle = getServiceTitleByServiceId(categorySlug, serviceId);

      // Получаем все услуги категории
      const lookupOr = serviceLookupOr({
        legacyCategoryId: category?.id,
        serviceCategoryId: serviceCategory?.id,
      });
      const servicesRaw = lookupOr.length === 0 ? [] : await prisma.service.findMany({
        where: {
          OR: lookupOr,
        },
        include: {
          category: true,
          serviceCategory: true,
          specialists: {
            include: {
              specialist: {
                include: {
                  category: true,
                },
              },
            },
          },
          questions: true,
          feedbacks: {
            orderBy: {
              date: 'desc',
            },
          },
        },
      });

      // Transform data
      const services = servicesRaw.map((s: (typeof servicesRaw)[number]) => ({
        ...s,
        specialists: s.specialists.map((ss: (typeof s.specialists)[number]) => ss.specialist),
      }));

      // Если есть маппинг, ищем по точному названию (это самый надежный способ)
      if (serviceTitle) {
        service = services.find(
          (s: typeof services[0]) => s.title === serviceTitle
        );
        
        // Если найдено через маппинг, сразу возвращаем результат
        if (service) {
          return NextResponse.json(withViewedSection(await withMatchedDoctors(service), viewedSection));
        }
      }

      // Если не найдено через маппинг, пытаемся найти по title или subtitle
      if (!service) {
        // Точное совпадение (без учета регистра)
        service = services.find(
          (s: typeof services[0]) =>
            s.title.toLowerCase() === serviceId.toLowerCase() ||
            s.subtitle.toLowerCase() === serviceId.toLowerCase()
        );
      }

      // Если точного совпадения нет, ищем по ключевым словам
      if (!service) {
        // Получаем ключевые слова для поиска
        const keywords = getServiceKeywords(serviceId);
        const normalizedServiceId = serviceId.toLowerCase().replace(/-/g, ' ').replace(/\s+/g, ' ').trim();
        const serviceIdWords = normalizedServiceId.split(' ').filter((w: string) => w.length > 2); // Игнорируем короткие слова
        
        // Добавляем ключевые слова из маппинга
        const allSearchWords = [...serviceIdWords, ...keywords];
        
        // Ищем услугу по ключевым словам
        let bestMatch: typeof services[0] | null = null;
        let bestMatchScore = 0;
        
        for (const s of services) {
          const normalizedTitle = s.title.toLowerCase().replace(/\s+/g, ' ').trim();
          const normalizedSubtitle = s.subtitle.toLowerCase().replace(/\s+/g, ' ').trim();
          const titleWords = normalizedTitle.split(' ');
          const subtitleWords = normalizedSubtitle.split(' ');
          
          // Подсчитываем количество совпадений слов
          let matchScore = 0;
          
          // Приоритет: ключевые слова из маппинга (они наиболее важны)
          if (keywords.length > 0) {
            const keywordMatches = keywords.filter((keyword: string) =>
              normalizedTitle.includes(keyword) || normalizedSubtitle.includes(keyword)
            ).length;
            // Если все ключевые слова найдены - это очень хорошее совпадение
            if (keywordMatches === keywords.length && keywords.length > 0) {
              matchScore += 50; // Очень большой бонус за полное совпадение всех ключевых слов
            } else {
              matchScore += keywordMatches * 10; // Большой бонус за совпадение ключевых слов
            }
          }
          
          // Проверяем совпадения обычных слов
          for (const word of serviceIdWords) {
            // Проверяем совпадения в title
            if (titleWords.some((tw: string) => tw.includes(word) || word.includes(tw))) {
              matchScore += 3; // Больший вес для совпадений в title
            }
            // Проверяем совпадения в subtitle
            if (subtitleWords.some((sw: string) => sw.includes(word) || word.includes(sw))) {
              matchScore += 1; // Меньший вес для совпадений в subtitle
            }
          }
          
          // Также проверяем полное вхождение
          if (normalizedTitle.includes(normalizedServiceId) || normalizedServiceId.includes(normalizedTitle)) {
            matchScore += 10; // Большой бонус за полное совпадение
          }
          
          // Штраф за несовпадение ключевых слов (чтобы избежать неправильных совпадений)
          if (keywords.length > 0) {
            // Проверяем, нет ли в названии слов, которые противоречат ключевым словам
            const conflictingWords: Record<string, string[]> = {
              'breast-ultrasound': ['малого', 'таза', 'щитовидной'],
              'pelvic-ultrasound': ['молочных', 'желез', 'щитовидной'],
              'thyroid-ultrasound': ['молочных', 'желез', 'малого', 'таза'],
            };
            
            const conflicting = conflictingWords[serviceId] || [];
            const hasConflict = conflicting.some((conflictWord: string) =>
              normalizedTitle.includes(conflictWord) || normalizedSubtitle.includes(conflictWord)
            );
            
            if (hasConflict) {
              matchScore -= 20; // Большой штраф за противоречивые слова
            }
          }
          
          if (matchScore > bestMatchScore) {
            bestMatchScore = matchScore;
            bestMatch = s;
          }
        }
        
        // Если найдено хорошее совпадение (минимум 5 очков для более точного поиска), используем его
        // Это гарантирует, что мы не вернем неправильную услугу
        if (bestMatch && bestMatchScore >= 5) {
          service = bestMatch;
        }
      }

      // Если все еще не найдено, НЕ возвращаем первую услугу - возвращаем 404
      // Это предотвращает показ неправильной услуги
    }

    if (!service) {
      return NextResponse.json(
        { error: 'Service not found' },
        { status: 404 }
      );
    }

    return NextResponse.json(withViewedSection(await withMatchedDoctors(service), viewedSection));
  } catch (error) {
    return NextResponse.json(
      { error: 'Failed to fetch service' },
      { status: 500 }
    );
  }
}

