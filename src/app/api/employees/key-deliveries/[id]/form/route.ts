import { NextRequest } from 'next/server';
import { getKeyDeliveryForm } from '@/modules/employees/features/keys/server/handlers';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const GET = async (_req: NextRequest, { params }: { params: Promise<{ id: string }> }) =>
  getKeyDeliveryForm((await params).id);
