import { createClient } from 'npm:@supabase/supabase-js@2';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const ANON_KEY =
  Deno.env.get('SUPABASE_ANON_KEY') ??
  Deno.env.get('SUPABASE_PUBLISHABLE_KEY')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const INFINITEPAY_API_KEY = Deno.env.get('INFINITEPAY_API_KEY')!;
const WEBHOOK_URL = `${SUPABASE_URL}/functions/v1/infinitepay-webhook`;
const CHECKOUT_LIFETIME_MS = 2 * 60 * 60 * 1000;
const RETRY_LOCK_MS = 5 * 60 * 1000;
const EXPIRY_SAFETY_MS = 60 * 1000;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function response(body: unknown, status = 200) {
  return Response.json(body, { status, headers: corsHeaders });
}

function newOrderNsu() {
  return `FIADO-${crypto.randomUUID()}`;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return response({ error: 'Método não permitido.' }, 405);
  }

  const adminClient = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
  let paymentId: string | null = null;
  let retryPaymentId: string | null = null;
  let retryLockClaimed = false;
  let retryProviderRequestStarted = false;
  let retryCheckoutExpiry: string | null = null;
  let currentStep = 'validando sessão';

  try {
    const authorization = req.headers.get('Authorization');
    if (!authorization) return response({ error: 'Não autenticado.' }, 401);

    const userClient = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: authorization } },
    });
    const {
      data: { user },
      error: authError,
    } = await userClient.auth.getUser();

    if (authError || !user) {
      return response({ error: 'Sessão inválida.' }, 401);
    }
    currentStep = 'validando os dados do pagamento';

    const body = await req.json();
    const requestedPaymentId =
      typeof body?.payment_id === 'string' ? body.payment_id.trim() : '';

    if (requestedPaymentId) {
      retryPaymentId = requestedPaymentId;

      const { data: payment, error: paymentError } = await adminClient
        .from('credit_payments')
        .select(
          'id, employee_id, amount, status, order_nsu, checkout_url, checkout_expires_at, created_at'
        )
        .eq('id', requestedPaymentId)
        .eq('employee_id', user.id)
        .maybeSingle();

      if (paymentError || !payment) {
        return response({ error: 'Pagamento pendente não encontrado.' }, 404);
      }
      if (payment.status !== 'pending') {
        return response(
          { error: 'Este pagamento não está mais pendente. Atualize seu fiado.' },
          409
        );
      }

      const storedExpiry = payment.checkout_expires_at
        ? new Date(payment.checkout_expires_at).getTime()
        : payment.created_at
          ? new Date(payment.created_at).getTime() + CHECKOUT_LIFETIME_MS
          : Number.NaN;
      const hasCheckoutUrl =
        typeof payment.checkout_url === 'string' &&
        payment.checkout_url.startsWith('https://');

      if (
        hasCheckoutUrl &&
        Number.isFinite(storedExpiry) &&
        storedExpiry + EXPIRY_SAFETY_MS > Date.now()
      ) {
        return response({
          success: true,
          payment_id: payment.id,
          order_nsu: payment.order_nsu,
          checkout_url: payment.checkout_url,
          total_amount: Number(payment.amount),
          reused: true,
        });
      }

      if (hasCheckoutUrl && !Number.isFinite(storedExpiry)) {
        return response({
          error:
            'Não foi possível confirmar a expiração deste link. Atualize a coluna checkout_expires_at antes de gerar outro checkout.',
        }, 409);
      }

      if (
        !payment.checkout_url &&
        Number.isFinite(storedExpiry) &&
        storedExpiry + EXPIRY_SAFETY_MS > Date.now()
      ) {
        return response(
          { error: 'O checkout está sendo atualizado. Aguarde alguns segundos e tente novamente.' },
          409
        );
      }

      const { data: allocations, error: allocationsError } = await adminClient
        .from('credit_payment_allocations')
        .select('credit_purchase_id, amount')
        .eq('payment_id', payment.id);

      if (allocationsError || !allocations?.length || allocations.length > 50) {
        return response({ error: 'Não foi possível recuperar as compras deste pagamento.' }, 400);
      }

      const normalizedAllocations = allocations.map((allocation) => ({
        credit_purchase_id: allocation.credit_purchase_id as string,
        amount: Number(allocation.amount),
      }));
      const totalAmount = normalizedAllocations.reduce(
        (sum, allocation) => sum + allocation.amount,
        0
      );

      if (
        normalizedAllocations.some((allocation) =>
          !allocation.credit_purchase_id ||
          !Number.isSafeInteger(allocation.amount) ||
          allocation.amount <= 0
        ) ||
        totalAmount !== Number(payment.amount) ||
        totalAmount < 100
      ) {
        return response({ error: 'As alocações do pagamento estão inválidas.' }, 409);
      }

      currentStep = 'consultando cadastro do usuário';
      const profileResult = await adminClient
        .from('profiles')
        .select(
          'full_name, phone, cep, endereco, numero, complemento, bairro, cidade, estado, is_active'
        )
        .eq('id', user.id)
        .single();

      const profile = profileResult.data;
      const requiredFields = [
        profile?.full_name,
        user.email,
        profile?.phone,
        profile?.cep,
        profile?.endereco,
        profile?.numero,
        profile?.bairro,
        profile?.cidade,
        profile?.estado,
      ];

      if (profileResult.error || !profile || !profile.is_active) {
        return response({ error: 'Usuário não encontrado ou inativo.' }, 403);
      }
      if (requiredFields.some((field) => !field?.toString().trim())) {
        return response(
          {
            error:
              'Seu cadastro está incompleto. Atualize seus dados pessoais e endereço antes de continuar.',
          },
          400
        );
      }

      const purchaseIds = normalizedAllocations.map(
        (allocation) => allocation.credit_purchase_id
      );
      const { data: purchases, error: purchasesError } = await adminClient
        .from('credit_purchases')
        .select('id')
        .in('id', purchaseIds)
        .eq('employee_id', user.id);

      if (purchasesError || !purchases || purchases.length !== new Set(purchaseIds).size) {
        return response({ error: 'Não foi possível validar as compras deste pagamento.' }, 403);
      }

      currentStep = 'reservando a atualização do checkout';
      const lockExpiry = new Date(Date.now() + RETRY_LOCK_MS).toISOString();
      let claimQuery = adminClient
        .from('credit_payments')
        .update({ checkout_url: null, checkout_expires_at: lockExpiry })
        .eq('id', payment.id)
        .eq('employee_id', user.id)
        .eq('status', 'pending');

      claimQuery = payment.checkout_expires_at
        ? claimQuery.eq('checkout_expires_at', payment.checkout_expires_at)
        : claimQuery.is('checkout_expires_at', null);

      const { data: claimedPayment, error: claimError } = await claimQuery
        .select('id')
        .maybeSingle();

      if (claimError) throw new Error('Não foi possível reservar a atualização do checkout.');
      if (!claimedPayment) {
        const { data: latestPayment } = await adminClient
          .from('credit_payments')
          .select('id, amount, status, order_nsu, checkout_url')
          .eq('id', payment.id)
          .eq('employee_id', user.id)
          .maybeSingle();

        if (latestPayment?.status === 'pending' && latestPayment.checkout_url) {
          return response({
            success: true,
            payment_id: latestPayment.id,
            order_nsu: latestPayment.order_nsu,
            checkout_url: latestPayment.checkout_url,
            total_amount: Number(latestPayment.amount),
            reused: true,
          });
        }

        return response(
          { error: 'O checkout está sendo atualizado. Aguarde alguns segundos e tente novamente.' },
          409
        );
      }

      paymentId = payment.id;
      retryLockClaimed = true;

      const description = `Pagamento de fiado - ${purchases.length} compra(s)`;
      const phoneDigits = String(profile.phone).replace(/\D/g, '');
      const customerPhone = phoneDigits.startsWith('55')
        ? `+${phoneDigits}`
        : `+55${phoneDigits}`;
      const customer = {
        name: profile.full_name.trim(),
        email: user.email!.trim(),
        phone_number: customerPhone,
      };
      const address = {
        cep: String(profile.cep).replace(/\D/g, ''),
        street: profile.endereco.trim(),
        number: profile.numero.trim(),
        neighborhood: profile.bairro.trim(),
        city: profile.cidade.trim(),
        state: profile.estado.trim().toUpperCase(),
        complement: profile.complemento?.trim() || '',
      };

      const orderNsu = newOrderNsu();
      const checkoutExpiresAt = new Date(Date.now() + CHECKOUT_LIFETIME_MS);
      retryCheckoutExpiry = checkoutExpiresAt.toISOString();
      const { data: extendedLock, error: extendLockError } = await adminClient
        .from('credit_payments')
        .update({ checkout_expires_at: retryCheckoutExpiry })
        .eq('id', payment.id)
        .eq('employee_id', user.id)
        .eq('status', 'pending')
        .is('checkout_url', null)
        .select('id')
        .maybeSingle();

      if (extendLockError || !extendedLock) {
        throw new Error('Não foi possível manter a reserva do checkout.');
      }

      currentStep = 'solicitando link à InfinitePay';
      retryProviderRequestStarted = true;
      const infinitePayResponse = await fetch(
        'https://api.checkout.infinitepay.io/links',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Api-Key': INFINITEPAY_API_KEY,
          },
          body: JSON.stringify({
            order_nsu: orderNsu,
            items: [{ description, quantity: 1, price: totalAmount }],
            customer,
            address,
            webhook_url: WEBHOOK_URL,
            options: {
              single_payment: true,
              payment_methods_enabled: ['pix'],
              require_delivery_address: false,
              valid_until: checkoutExpiresAt.toISOString(),
            },
          }),
        }
      );
      const checkoutResult = await infinitePayResponse.json();

      if (!infinitePayResponse.ok) {
        console.error('Erro retornado pela InfinitePay ao renovar checkout:', checkoutResult);
        retryProviderRequestStarted = false;
        throw new Error(`A InfinitePay recusou o checkout (HTTP ${infinitePayResponse.status}).`);
      }

      const checkoutUrl = checkoutResult.url ?? checkoutResult.checkout_url;
      if (typeof checkoutUrl !== 'string' || !checkoutUrl.startsWith('https://')) {
        console.error('Resposta inesperada da InfinitePay:', checkoutResult);
        throw new Error('A InfinitePay não retornou um link válido.');
      }

      currentStep = 'salvando o link de pagamento';
      const { data: updatedPayment, error: updateError } = await adminClient
        .from('credit_payments')
        .update({
          order_nsu: orderNsu,
          checkout_url: checkoutUrl,
          checkout_expires_at: checkoutExpiresAt.toISOString(),
        })
        .eq('id', payment.id)
        .eq('employee_id', user.id)
        .eq('status', 'pending')
        .is('checkout_url', null)
        .select('id')
        .maybeSingle();

      if (updateError || !updatedPayment) {
        throw new Error('O pagamento mudou de estado antes de salvar o novo checkout.');
      }

      retryLockClaimed = false;
      return response({
        success: true,
        payment_id: payment.id,
        order_nsu: orderNsu,
        checkout_url: checkoutUrl,
        total_amount: totalAmount,
        reused: false,
      });
    }

    if (
      !Array.isArray(body?.allocations) ||
      body.allocations.length === 0 ||
      body.allocations.length > 50
    ) {
      return response({ error: 'Informe entre 1 e 50 compras.' }, 400);
    }

    const normalizedAllocations = body.allocations.map((item: any) => {
      if (
        typeof item.credit_purchase_id !== 'string' ||
        !Number.isSafeInteger(item.amount) ||
        item.amount <= 0
      ) {
        throw new Error('Dados de pagamento inválidos.');
      }
      return {
        credit_purchase_id: item.credit_purchase_id,
        amount: item.amount,
      };
    });

    if (
      new Set(normalizedAllocations.map((item) => item.credit_purchase_id)).size !==
      normalizedAllocations.length
    ) {
      return response({ error: 'Não repita a mesma compra nas alocações.' }, 400);
    }

    currentStep = 'consultando cadastro do usuário';
    const profileResult = await adminClient
      .from('profiles')
      .select(
        'full_name, phone, cep, endereco, numero, complemento, bairro, cidade, estado, is_active'
      )
      .eq('id', user.id)
      .single();
    const profile = profileResult.data;
    const requiredFields = [
      profile?.full_name,
      user.email,
      profile?.phone,
      profile?.cep,
      profile?.endereco,
      profile?.numero,
      profile?.bairro,
      profile?.cidade,
      profile?.estado,
    ];

    if (profileResult.error || !profile || !profile.is_active) {
      return response({ error: 'Usuário não encontrado ou inativo.' }, 403);
    }
    if (requiredFields.some((field) => !field?.toString().trim())) {
      return response(
        {
          error:
            'Seu cadastro está incompleto. Atualize seus dados pessoais e endereço antes de continuar.',
        },
        400
      );
    }

    currentStep = 'reservando o pagamento';
    const orderNsu = newOrderNsu();
    const { data: reservation, error: reservationError } = await userClient.rpc(
      'reserve_credit_payment',
      {
        p_employee_id: user.id,
        p_order_nsu: orderNsu,
        p_allocations: normalizedAllocations,
      }
    );

    if (reservationError || !reservation?.length) {
      console.error('Erro ao reservar pagamento:', reservationError);
      return response(
        {
          error:
            reservationError?.message ??
            'Não foi possível reservar o pagamento.',
        },
        400
      );
    }

    paymentId = reservation[0].payment_id;
    const totalAmount = Number(reservation[0].total_amount);
    if (!Number.isSafeInteger(totalAmount) || totalAmount < 100) {
      await adminClient
        .from('credit_payments')
        .update({ status: 'failed' })
        .eq('id', paymentId)
        .eq('status', 'pending');
      return response({ error: 'O pagamento mínimo é de R$ 1,00.' }, 400);
    }

    const purchaseIds = normalizedAllocations.map(
      (item) => item.credit_purchase_id
    );
    const { data: purchases, error: purchasesError } = await adminClient
      .from('credit_purchases')
      .select('id')
      .in('id', purchaseIds)
      .eq('employee_id', user.id);

    if (purchasesError || !purchases || purchases.length !== purchaseIds.length) {
      throw new Error('Não foi possível consultar as compras.');
    }

    const description = `Pagamento de fiado - ${purchases.length} compra(s)`;
    const phoneDigits = String(profile.phone).replace(/\D/g, '');
    const customerPhone = phoneDigits.startsWith('55')
      ? `+${phoneDigits}`
      : `+55${phoneDigits}`;
    const customer = {
      name: profile.full_name.trim(),
      email: user.email!.trim(),
      phone_number: customerPhone,
    };
    const address = {
      cep: String(profile.cep).replace(/\D/g, ''),
      street: profile.endereco.trim(),
      number: profile.numero.trim(),
      neighborhood: profile.bairro.trim(),
      city: profile.cidade.trim(),
      state: profile.estado.trim().toUpperCase(),
      complement: profile.complemento?.trim() || '',
    };

    currentStep = 'solicitando link à InfinitePay';
    const checkoutExpiresAt = new Date(Date.now() + CHECKOUT_LIFETIME_MS);
    const infinitePayResponse = await fetch(
      'https://api.checkout.infinitepay.io/links',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Api-Key': INFINITEPAY_API_KEY,
        },
        body: JSON.stringify({
          order_nsu: orderNsu,
          items: [
            {
              description,
              quantity: 1,
              price: totalAmount,
            },
          ],
          customer,
          address,
          webhook_url: WEBHOOK_URL,
          options: {
            single_payment: true,
            payment_methods_enabled: ['pix'],
            require_delivery_address: false,
            valid_until: checkoutExpiresAt.toISOString(),
          },
        }),
      }
    );

    const checkoutResult = await infinitePayResponse.json();
    if (!infinitePayResponse.ok) {
      console.error('Erro retornado pela InfinitePay:', checkoutResult);
      throw new Error(`A InfinitePay recusou o checkout (HTTP ${infinitePayResponse.status}).`);
    }

    const checkoutUrl = checkoutResult.url ?? checkoutResult.checkout_url;
    if (typeof checkoutUrl !== 'string' || !checkoutUrl.startsWith('https://')) {
      console.error('Resposta inesperada da InfinitePay:', checkoutResult);
      throw new Error('A InfinitePay não retornou um link válido.');
    }

    currentStep = 'salvando o link de pagamento';
    const { data: updatedPayment, error: updateError } = await adminClient
      .from('credit_payments')
      .update({
        checkout_url: checkoutUrl,
        checkout_expires_at: checkoutExpiresAt.toISOString(),
      })
      .eq('id', paymentId)
      .eq('status', 'pending')
      .select('id')
      .maybeSingle();

    if (updateError || !updatedPayment) {
      throw new Error('Não foi possível salvar o link de pagamento.');
    }

    paymentId = null;
    return response({
      success: true,
      payment_id: reservation[0].payment_id,
      order_nsu: orderNsu,
      checkout_url: checkoutUrl,
      total_amount: totalAmount,
      reused: false,
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Falha interna inesperada.';
    console.error('Erro ao gerar checkout de fiado:', { step: currentStep, error });

    if (retryPaymentId && retryLockClaimed) {
      await adminClient
        .from('credit_payments')
        .update(retryProviderRequestStarted && retryCheckoutExpiry
          ? { checkout_url: null, checkout_expires_at: retryCheckoutExpiry }
          : {
            checkout_url: null,
            checkout_expires_at: new Date(Date.now() - EXPIRY_SAFETY_MS - 1_000).toISOString(),
          })
        .eq('id', retryPaymentId)
        .eq('status', 'pending')
        .is('checkout_url', null);
    } else if (paymentId) {
      await adminClient
        .from('credit_payments')
        .update({ status: 'failed' })
        .eq('id', paymentId)
        .eq('status', 'pending');
    }

    return response({ error: errorMessage, step: currentStep }, 500);
  }
});
