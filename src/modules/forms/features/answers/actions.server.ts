'use server';
import { prisma } from '@/shared/lib/prisma';
import { getActionContext } from '@/shared/lib/server-action-context';
import { getSession } from '@/shared/lib/session';
import { parseSignatureDataUrl } from '@/shared/lib/signature';
import {
  archiveSignatureInEmployeeFile,
  getSignatureRequestInfo,
  removeChecklistSignature,
  resolveSigningEmployee,
  uploadChecklistSignature,
} from './checklist-signature.server';

// Evidencia de la firma: queda en la base y no viaja al navegador.
const OMIT_SIGNATURE_EVIDENCE = { signature_ip: true, signature_user_agent: true } as const;

// --- Queries ---

export const fetchFormsAnswersByFormId = async (formId: string) => {
  const { companyId } = await getActionContext();

  const session = await getSession();
  const role = session.role;
  const userId = session.user?.id;

  if (role === 'Invitado') {
    try {
      const share_company_users = await prisma.share_company_users.findMany({
        where: {
          profile_id: userId || '',
          company_id: companyId || '',
        },
        include: {
          customer: {
            include: {
              contractor_equipment: {
                include: {
                  vehicle: {
                    include: {
                      brand_rel: true,
                      model_rel: true,
                      type_rel: true,
                      type_of_vehicle_rel: true,
                    },
                  },
                },
              },
            },
          },
        },
      });

      const equipments_id =
        (share_company_users)?.flatMap((uc) =>
          uc.customer?.contractor_equipment?.map((ce) => ce.vehicle?.id)
        ) || [];

      // Fetch all form answers and filter by JSON field in JS
      const allAnswers = await prisma.form_answers.findMany({
        where: { form_id: formId },
        omit: OMIT_SIGNATURE_EVIDENCE,
      });

      const data = allAnswers.filter((answer) =>
        equipments_id.includes((answer.answer as Record<string, unknown>)?.movil as string)
      );

      return data;
    } catch (error) {
      console.error('Error fetching form answers:', error);
      return [];
    }
  }

  // If not invitado, return all form answers
  try {
    const data = await prisma.form_answers.findMany({
      where: { form_id: formId },
      omit: OMIT_SIGNATURE_EVIDENCE,
    });
    return data;
  } catch (error) {
    console.error('Error fetching form answers:', error);
    return [];
  }
};

export const fetchAnswerById = async (answerId: string) => {
  try {
    const data = await prisma.form_answers.findMany({
      where: { id: answerId },
      omit: OMIT_SIGNATURE_EVIDENCE,
      include: { form: true },
      orderBy: { created_at: 'desc' },
    });
    return data ?? [];
  } catch (error) {
    console.error('Error fetching form answers:', error);
    return [];
  }
};

export const fetchFormAnswersByFormId = async (formId: string) => {
  try {
    const data = await prisma.form_answers.findMany({
      where: { form_id: formId },
      omit: OMIT_SIGNATURE_EVIDENCE,
      include: { form: true },
    });
    return data;
  } catch (error) {
    console.error('Error fetching form answers:', error);
    return [];
  }
};

// --- Mutations ---

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Guarda un checklist firmado. `signature` es el PNG del recuadro como data URL. */
export const CreateNewFormAnswer = async (formId: string, formAnswer: any, signature: string) => {
  // Devuelve { data, error } como insertFormAnswer: si el alta falla, el error
  // tiene que llegarle al formulario para que no navegue como si hubiera
  // guardado (y no pierda lo cargado). Los errores de server actions no
  // exponen el mensaje crudo al cliente en producción, por eso el retorno
  // estructurado.
  if (!formId || !UUID_RE.test(formId)) {
    console.error('CreateNewFormAnswer: formId inválido', { formId });
    return { data: null, error: 'No se identificó el formulario a guardar. Volvé a abrir el checklist e intentá de nuevo.' };
  }

  if (!formAnswer || typeof formAnswer !== 'object') {
    console.error('CreateNewFormAnswer: respuesta inválida', { formId });
    return { data: null, error: 'La respuesta del checklist está vacía. Completá el formulario e intentá de nuevo.' };
  }

  const parsedSignature = parseSignatureDataUrl(signature);
  if ('error' in parsedSignature) return { data: null, error: parsedSignature.error };

  let signaturePath: string | null = null;
  try {
    const form = await prisma.custom_form.findUnique({ where: { id: formId }, select: { company_id: true } });
    if (!form) {
      return { data: null, error: 'No se encontró el formulario a guardar. Volvé a abrir el checklist e intentá de nuevo.' };
    }

    const employee = await resolveSigningEmployee(form.company_id);
    const answerId = crypto.randomUUID();
    signaturePath = await uploadChecklistSignature(form.company_id, answerId, parsedSignature.bytes);

    const data = await prisma.form_answers.create({
      data: {
        id: answerId,
        form_id: formId,
        answer: formAnswer,
        employee_id: employee?.id ?? null,
        signature_path: signaturePath,
        signed_at: new Date(),
        signer_full_name: employee
          ? `${employee.firstname} ${employee.lastname}`
          : typeof formAnswer.chofer === 'string'
            ? formAnswer.chofer
            : null,
        ...(await getSignatureRequestInfo()),
      },
      select: { id: true },
    });

    if (employee) {
      await archiveSignatureInEmployeeFile(employee, form.company_id, answerId, parsedSignature.bytes);
    }

    return { data, error: null };
  } catch (error) {
    console.error('Error creating form answer:', error);
    if (signaturePath) await removeChecklistSignature(signaturePath);
    return {
      data: null,
      error: 'No se pudo guardar el checklist. Revisá tu conexión y tocá Guardar otra vez: no se sale de esta pantalla hasta que guarde.',
    };
  }
};

export const insertFormAnswer = async (formId: string, answer: any) => {
  try {
    const data = await prisma.form_answers.create({
      data: { form_id: formId, answer },
    });
    return { data, error: null };
  } catch (error) {
    console.error('Error inserting form answer:', error);
    return { data: null, error: String(error) };
  }
};
