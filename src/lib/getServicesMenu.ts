import { prisma } from './prisma';
import { menuServiceItems, servicesFromCategoryLinks } from './serviceCategoryLinks';

interface ServiceCategory {
  id: number;
  name: string;
  slug: string;
  icon: string | null;
  parent_id: number | null;
  order: number;
  services?: Service[];
  children?: ServiceCategory[];
}

interface Service {
  id: number;
  title: string;
  subtitle: string;
  service_category_id: number | null;
}

interface MenuItem {
  id: string;
  title: string;
  icon?: string;
  description?: string;
  children?: MenuItem[];
}

/** Не показывать в меню услуг (требования клиента). Старые записи в БД скрываются без миграции. */
const HIDDEN_SERVICE_MENU_SLUGS = new Set([
  'pediatric-dentistry',
  'pediatric-urology',
  'endocrinology',
  'oncology',
  'day-hospital',
  'anesthesia-treatment',
  'microscope-treatment',
  // устаревшие пункты (до обновления сидов)
  'sinus-lift',
  'tooth-extraction',
  'crowns',
  'aligners',
  // старая структура гинекологии
  'cervical-conization',
  'tube-patency-check',
  'diagnostic-curettage',
  'culdocentesis',
  'polyp-removal',
  'holter-monitoring',
  'fetal-ultrasound',
  'gender-party',
]);

function menuItemRootSlug(id: string): string {
  const i = id.indexOf('/');
  return i === -1 ? id : id.slice(0, i);
}

function filterHiddenMenuItems(items: MenuItem[]): MenuItem[] {
  return items
    .filter((item) => !HIDDEN_SERVICE_MENU_SLUGS.has(menuItemRootSlug(item.id)))
    .map((item) => {
      const children = item.children?.length
        ? filterHiddenMenuItems(item.children)
        : undefined;
      const next: MenuItem = { ...item };
      if (children?.length) {
        next.children = children;
      } else {
        delete next.children;
      }
      return next;
    });
}

// Функция для построения меню с подкатегориями и услугами
function buildMenuWithServices(categories: ServiceCategory[]): MenuItem[] {
  return categories.map((category) => {
    const menuItem: MenuItem = {
      id: category.slug,
      title: category.name,
    };

    // Добавляем иконку для категории
    if (category.icon) {
      menuItem.icon = category.icon;
    }

    const children: MenuItem[] = [];

    // Сначала добавляем услуги, привязанные напрямую к категории
    const visibleServices = menuServiceItems(category);
    if (visibleServices.length > 0) {
      const serviceItems = visibleServices.map((service) => ({
        id: `${category.slug}/${service.id}`,
        title: service.title,
      }));
      children.push(...serviceItems);
    }

    // Затем добавляем подкатегории (рекурсивно)
    if (category.children && category.children.length > 0) {
      const subcategoryItems = buildMenuWithServices(category.children);
      children.push(...subcategoryItems);
    }

    // Добавляем children только если они есть
    if (children.length > 0) {
      menuItem.children = children;
    }

    return menuItem;
  });
}

// Рекурсивная функция для загрузки подкатегорий с услугами
async function loadCategoryTreeWithServices(parentId: number | null): Promise<ServiceCategory[]> {
  // @ts-ignore - ServiceCategory будет доступна после npx prisma generate
  const categories = await prisma.serviceCategory.findMany({
    where: {
      parent_id: parentId,
      is_active: true,
    },
    orderBy: [
      { order: 'asc' },
      { name: 'asc' },
    ],
    include: {
      serviceLinks: {
        include: {
          service: {
            select: {
              id: true,
              title: true,
              subtitle: true,
              service_category_id: true,
            },
          },
        },
      },
    },
  });

  // Загружаем подкатегории для каждой категории
  const categoriesWithChildren = await Promise.all(
    categories.map(async (cat: any) => {
      const children = await loadCategoryTreeWithServices(cat.id);
      return {
        ...cat,
        services: servicesFromCategoryLinks(cat.serviceLinks ?? []),
        children: children.length > 0 ? children : undefined,
      };
    })
  );

  return categoriesWithChildren;
}

// Получение меню услуг из БД (для использования на сервере)
export async function getServicesMenuFromDB(): Promise<MenuItem[]> {
  try {
    // Загружаем корневые категории с их подкатегориями и услугами
    const categories = await loadCategoryTreeWithServices(null);

    return filterHiddenMenuItems(
      buildMenuWithServices(categories as ServiceCategory[])
    );
  } catch (error) {
    console.error('Error fetching services menu from DB:', error);
    return [];
  }
}
