'use server';
import { prisma } from '@/shared/lib/prisma';
import { getActionContext } from '@/shared/lib/server-action-context';
import { getSession } from '@/shared/lib/session';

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

export const CreateNewFormAnswer = async (formId: string, formAnswer: any) => {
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

  try {
    const data = await prisma.form_answers.create({
      data: {
        form_id: formId,
        answer: formAnswer,
      },
    });
    return { data, error: null };
  } catch (error) {
    console.error('Error creating form answer:', error);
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
