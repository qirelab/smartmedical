'use client';

import { useParams } from 'next/navigation';
import { AdminGuideView } from '@/components/SMAdmin/SMAdminGuideView';

export default function AdminGuideSectionPage() {
  const params = useParams<{ slug: string }>();
  const slug = Array.isArray(params.slug) ? params.slug[0] : params.slug;
  return <AdminGuideView slug={slug || ''} />;
}
