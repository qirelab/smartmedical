import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { servicesFromCategoryLinks } from '@/lib/serviceCategoryLinks';

const serviceInclude = {
  specialists: {
    include: {
      specialist: true,
    },
  },
  questions: {
    orderBy: { id: 'asc' as const },
  },
  feedbacks: {
    orderBy: { date: 'desc' as const },
  },
};

async function categoryIdsInSubtree(rootId: number): Promise<number[]> {
  const children = await prisma.serviceCategory.findMany({
    where: { parent_id: rootId, is_active: true },
    select: { id: true },
  });
  const nested = await Promise.all(
    children.map((child: { id: number }) => categoryIdsInSubtree(child.id))
  );
  return [rootId, ...nested.flat()];
}

// GET - получить категорию по slug с услугами и подкатегориями
export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params;

    // @ts-ignore - ServiceCategory будет доступна после npx prisma generate
    const category = await prisma.serviceCategory.findUnique({
      where: {
        slug: slug,
        is_active: true
      },
      include: {
        children: {
          where: { is_active: true },
          orderBy: [
            { order: 'asc' },
            { name: 'asc' },
          ],
          include: {
            children: {
              where: { is_active: true },
              orderBy: [
                { order: 'asc' },
                { name: 'asc' },
              ],
            },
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

    const ids = await categoryIdsInSubtree(category.id);
    const links = await prisma.serviceCategoryLink.findMany({
      where: { service_category_id: { in: ids } },
      include: {
        service: { include: serviceInclude },
      },
    });

    return NextResponse.json({
      ...category,
      services: servicesFromCategoryLinks(links),
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: 'Failed to fetch service category',
        details: error.message
      },
      { status: 500 }
    );
  }
}
