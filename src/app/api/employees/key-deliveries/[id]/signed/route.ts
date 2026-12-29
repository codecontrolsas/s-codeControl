import { NextRequest } from 'next/server';
import { getSignedKeyDocument, uploadSignedKeyDocument } from '@/modules/employees/features/keys/server/handlers';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type Context = { params: Promise<{ id: string }> };

export const GET = async (_req: NextRequest, { params }: Context) => getSignedKeyDocument((await params).id);
export const POST = async (req: NextRequest, { params }: Context) => uploadSignedKeyDocument((await params).id, req);
