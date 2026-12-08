import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { diffCategoryServices, nextPrimaryCategory, parseKeywordList } from '@/lib/serviceCategoryLinks';

// GET - получить одну категорию по ID
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);

    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    // @ts-ignore - ServiceCategory будет доступна после npx prisma generate
    const category = await prisma.serviceCategory.findUnique({
      where: { id: parseInt(id) },
      include: {
        children: {
          orderBy: [
            { order: 'asc' },
            { name: 'asc' },
          ],
          include: {
            children: {
              orderBy: [
                { order: 'asc' },
                { name: 'asc' },
              ],
            },
          },
        },
        parent: true,
        serviceLinks: {
          include: {
            service: { select: { id: true, title: true } },
          },
        },
      },
    });

    if (!category) {
      return NextResponse.json(
        { error: 'Category not found' },
        { status: 404 }
      );
    }

    const { serviceLinks, ...rest } = category;
    return NextResponse.json({
      ...rest,
      linkedServices: (serviceLinks ?? [])
        .map((link: { service: { id: number; title: string } | null }) => link.service)
        .filter((service): service is { id: number; title: string } => service != null)
        .sort((a, b) => a.title.localeCompare(b.title, 'ru')),
    });
  } catch (error) {
    return NextResponse.json(
      { error: 'Failed to fetch service category' },
      { status: 500 }
    );
  }
}

// PUT - обновить категорию
export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);

    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { name, slug, icon, description, parent_id, order, is_active, specialist_keywords, service_ids } = body;

    const { id: idStr } = await params;
    const id = parseInt(idStr);

    // Проверяем существование категории
    // @ts-ignore - ServiceCategory будет доступна после npx prisma generate
    const existing = await prisma.serviceCategory.findUnique({
      where: { id },
    });

    if (!existing) {
      return NextResponse.json(
        { error: 'Category not found' },
        { status: 404 }
      );
    }

    // Если slug изменился, проверяем уникальность
    if (slug && slug !== existing.slug) {
      // @ts-ignore - ServiceCategory будет доступна после npx prisma generate
      const slugExists = await prisma.serviceCategory.findUnique({
        where: { slug },
      });

      if (slugExists) {
        return NextResponse.json(
          { error: 'Категория с таким slug уже существует' },
          { status: 400 }
        );
      }
    }

    // Проверяем уникальность order в пределах одного уровня (если order изменился)
    const newOrder = order !== undefined ? order : existing.order;
    const newParentId = parent_id !== undefined ? parent_id : existing.parent_id;

    if (newOrder !== existing.order || newParentId !== existing.parent_id) {
      // @ts-ignore - ServiceCategory будет доступна после npx prisma generate
      const orderExists = await prisma.serviceCategory.findFirst({
        where: {
          order: newOrder,
          parent_id: newParentId,
          id: { not: id }, // Исключаем текущую категорию
        },
      });

      if (orderExists) {
        return NextResponse.json(
          { error: `Порядок сортировки ${newOrder} уже занят другой категорией на этом уровне. Выберите другое значение.` },
          { status: 400 }
        );
      }
    }

    // Проверяем, чтобы категория не стала своим родителем
    if (parent_id === id) {
      return NextResponse.json(
        { error: 'Категория не может быть своим родителем' },
        { status: 400 }
      );
    }

    const desiredIds = Array.isArray(service_ids)
      ? service_ids.map((value: unknown) => parseInt(String(value), 10)).filter((value: number) => Number.isInteger(value) && value > 0)
      : null;

    try {
      const category = await prisma.$transaction(async (tx) => {
        const updated = await tx.serviceCategory.update({
          where: { id },
          data: {
            name: name || existing.name,
            slug: slug || existing.slug,
            icon: icon !== undefined ? icon : existing.icon,
            description: description !== undefined ? description : existing.description,
            parent_id: parent_id !== undefined ? parent_id : existing.parent_id,
            order: order !== undefined ? order : existing.order,
            is_active: is_active !== undefined ? is_active : existing.is_active,
            specialist_keywords: specialist_keywords !== undefined
              ? parseKeywordList(specialist_keywords)
              : existing.specialist_keywords,
          },
          include: {
            children: true,
            parent: true,
          },
        });

        if (desiredIds) {
          const currentLinks = await tx.serviceCategoryLink.findMany({
            where: { service_category_id: id },
            select: { service_id: true },
          });
          const { add, remove } = diffCategoryServices(
            currentLinks.map((link) => link.service_id),
            desiredIds
          );
          const involved = [...new Set([...add, ...remove])];
          const services = involved.length
            ? await tx.service.findMany({
                where: { id: { in: involved } },
                select: {
                  id: true,
                  service_category_id: true,
                  categoryLinks: { select: { service_category_id: true } },
                },
              })
            : [];
          if (services.length !== involved.length) {
            throw new Error('UNKNOWN_SERVICE');
          }
          const byId = new Map(services.map((service) => [service.id, service]));

          for (const serviceId of add) {
            await tx.serviceCategoryLink.create({
              data: { service_id: serviceId, service_category_id: id },
            });
            const service = byId.get(serviceId)!;
            const primary = nextPrimaryCategory(
              service.service_category_id,
              id,
              service.categoryLinks.map((link) => link.service_category_id),
              false
            );
            if (primary !== service.service_category_id) {
              await tx.service.update({
                where: { id: serviceId },
                data: { service_category_id: primary },
              });
            }
          }

          for (const serviceId of remove) {
            await tx.serviceCategoryLink.delete({
              where: {
                service_id_service_category_id: {
                  service_id: serviceId,
                  service_category_id: id,
                },
              },
            });
            const service = byId.get(serviceId)!;
            const primary = nextPrimaryCategory(
              service.service_category_id,
              id,
              service.categoryLinks.map((link) => link.service_category_id),
              true
            );
            if (primary !== service.service_category_id) {
              await tx.service.update({
                where: { id: serviceId },
                data: { service_category_id: primary },
              });
            }
          }
        }

        return updated;
      });

      return NextResponse.json(category);
    } catch (error) {
      if (error instanceof Error && error.message === 'UNKNOWN_SERVICE') {
        return NextResponse.json({ error: 'Услуга не найдена' }, { status: 400 });
      }
      throw error;
    }
  } catch (error) {
    return NextResponse.json(
      { error: 'Failed to update service category' },
      { status: 500 }
    );
  }
}

// DELETE - удалить категорию
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);

    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: idStr } = await params;
    const id = parseInt(idStr);

    // Проверяем существование категории
    // @ts-ignore - ServiceCategory будет доступна после npx prisma generate
    const category = await prisma.serviceCategory.findUnique({
      where: { id },
      include: {
        children: true,
      },
    });

    if (!category) {
      return NextResponse.json(
        { error: 'Category not found' },
        { status: 404 }
      );
    }

    // Удаляем категорию (каскадно удалятся и дочерние)
    // @ts-ignore - ServiceCategory будет доступна после npx prisma generate
    await prisma.serviceCategory.delete({
      where: { id },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      { error: 'Failed to delete service category' },
      { status: 500 }
    );
  }
}
