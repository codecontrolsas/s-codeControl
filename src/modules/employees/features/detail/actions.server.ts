'use server';
import { prisma } from '@/shared/lib/prisma';
import { getEmbeddedImage } from '@/shared/lib/embedded-image.server';
import { getActionContext } from '@/shared/lib/server-action-context';

/** Firma cargada en el legajo, lista para el PDF, o null si no tiene una que el PDF pueda dibujar. */
export const fetchSingEmployee = async (employeesId: string): Promise<string | null> => {
  //Traer el tipo de documento que se llame firma
  const { companyId } = await getActionContext();
  if (!companyId) return null;

  try {
    const docType = await prisma.document_types.findFirst({
      where: { name: 'Firma', is_active: true },
      select: { id: true },
    });

    const employeeSingDocument = await prisma.documents_employees.findMany({
      where: {
        id_document_types: docType?.id || '',
        applies: employeesId,
        document_path: { not: null },
        is_active: true,
      },
      orderBy: { created_at: 'desc' },
    });

    // @react-pdf/renderer solo dibuja PNG y JPG, y el legajo acepta también PDF.
    const signaturePath = employeeSingDocument.find((document) =>
      /\.(png|jpe?g)$/i.test(document.document_path ?? '')
    )?.document_path;

    return signaturePath ? await getEmbeddedImage('document_files', signaturePath) : null;
  } catch (error) {
    console.error('Error fetching document type:', error);
    return null;
  }
};
